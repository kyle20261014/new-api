package workspace

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"image"
	"image/png"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	hostdto "github.com/QuantumNous/new-api/dto"
	"github.com/QuantumNous/new-api/model"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func seedChatTestUserAndModels(t *testing.T, db *gorm.DB) model.User {
	t.Helper()
	user := model.User{
		Id:       301,
		Username: "chat_tester",
		Group:    "default",
		Status:   common.UserStatusEnabled,
		Role:     common.RoleCommonUser,
		Quota:    5000000,
	}
	require.NoError(t, db.Create(&user).Error)

	ch := model.Channel{
		Id:     501,
		Name:   "Primary Chat Channel",
		Type:   constant.ChannelTypeOpenAI,
		Status: common.ChannelStatusEnabled,
		Models: "gpt-4o,claude-sonnet-4,deepseek-r1,whisper-1,flux-pro",
		Key:    "sk-test-channel-key",
	}
	require.NoError(t, db.Create(&ch).Error)

	for _, m := range []string{"gpt-4o", "claude-sonnet-4", "deepseek-r1", "whisper-1", "flux-pro"} {
		require.NoError(t, db.Create(&model.Ability{
			Group:     "default",
			Model:     m,
			ChannelId: ch.Id,
			Enabled:   true,
			Priority:  common.GetPointer(int64(1)),
			Weight:    1,
		}).Error)
	}
	return user
}

func TestThinkTagSplitterAcrossChunkBoundaries(t *testing.T) {
	var s ThinkTagSplitter
	chunks := []string{
		"Intro ",
		"<th",
		"ink>step 1 ",
		"and step 2</th",
		"ink>Final ",
		"answer!",
	}
	var reasoning, content strings.Builder
	for _, c := range chunks {
		r, body := s.Feed(c)
		reasoning.WriteString(r)
		content.WriteString(body)
	}
	r, body := s.Flush()
	reasoning.WriteString(r)
	content.WriteString(body)

	assert.Equal(t, "step 1 and step 2", reasoning.String())
	assert.Equal(t, "Intro Final answer!", content.String())
}

func TestChatStreamingIdempotencyReasoningSplitAndInterruptRecovery(t *testing.T) {
	db := setupWorkspaceTestEnv(t)
	blobStore, err := NewLocalFSBlobStore(filepath.Join(t.TempDir(), "chat-blobs"))
	require.NoError(t, err)
	prevStore := DefaultBlobStore()
	SetDefaultBlobStore(blobStore)
	t.Cleanup(func() { SetDefaultBlobStore(prevStore) })

	user := seedChatTestUserAndModels(t, db)
	engine := newTestChatAssetsEngine(user.Id, user.Role)

	var execCalls atomic.Int32
	var lastSpeedTier atomic.Value
	prevExec := getChatRelayExecutor()
	SetChatRelayExecutor(func(ctx context.Context, req InternalChatRelayRequest) (*InternalChatRelayResult, error) {
		execCalls.Add(1)
		lastSpeedTier.Store(req.SpeedTier)
		// Emit both structured reasoning_content AND inline <think> tags across chunks + usage.
		lines := []string{
			`{"choices":[{"delta":{"reasoning_content":"Step A. "}}]}`,
			`{"choices":[{"delta":{"content":"<thi"}}]}`,
			`{"choices":[{"delta":{"content":"nk>Step B.</think>Hello "}}]}`,
			`{"choices":[{"delta":{"content":"world!"}}]}`,
			`{"choices":[],"usage":{"prompt_tokens":42,"completion_tokens":18,"total_tokens":60,"completion_tokens_details":{"reasoning_tokens":7}}}`,
		}
		for _, line := range lines {
			require.NoError(t, req.OnRawSSELine([]byte(line)))
		}
		return &InternalChatRelayResult{
			ChannelID:   501,
			ChannelName: "Primary Chat Channel",
			QuotaCost:   1250,
		}, nil
	})
	t.Cleanup(func() { SetChatRelayExecutor(prevExec) })

	// 1. Create conversation
	createRec := performJSONRequest(t, engine, http.MethodPost, "/api/mowan/workspace/conversations", map[string]any{
		"model_name": "deepseek-r1",
		"title":      "New Chat",
	})
	require.Equal(t, http.StatusOK, createRec.Code, createRec.Body.String())
	var createResp struct {
		Success bool                  `json:"success"`
		Data    WorkspaceConversation `json:"data"`
	}
	require.NoError(t, common.Unmarshal(createRec.Body.Bytes(), &createResp))
	convID := createResp.Data.ID
	require.NotEmpty(t, convID)

	// 2. First streaming request with client_message_id + speed_tier
	streamRec := performJSONRequest(t, engine, http.MethodPost, "/api/mowan/workspace/conversations/"+convID+"/messages/stream", map[string]any{
		"prompt":            "Explain quantum tunneling",
		"client_message_id": "idem-key-001",
		"speed_tier":        "turbo",
	})
	require.Equal(t, http.StatusOK, streamRec.Code, streamRec.Body.String())
	bodyText := streamRec.Body.String()
	assert.Contains(t, bodyText, "event: turn_started")
	assert.Contains(t, bodyText, "event: reasoning_delta")
	assert.Contains(t, bodyText, "event: content_delta")
	assert.Contains(t, bodyText, "event: usage")
	assert.Contains(t, bodyText, "event: done")
	assert.Equal(t, int32(1), execCalls.Load())
	assert.Equal(t, "turbo", lastSpeedTier.Load())

	// Verify DB persisted separated reasoning_content, content, real quota_cost, and generation row.
	msgs, err := ListConversationMessages(context.Background(), db, user.Id, convID)
	require.NoError(t, err)
	require.Len(t, msgs, 2)
	assert.Equal(t, "user", msgs[0].Role)
	assert.Equal(t, "assistant", msgs[1].Role)
	assert.Equal(t, "complete", msgs[1].Status)
	assert.Equal(t, "Step A. Step B.", msgs[1].ReasoningContent)
	assert.Equal(t, "Hello world!", msgs[1].Content)
	assert.Equal(t, int64(1250), msgs[1].QuotaCost)
	assert.Equal(t, 42, msgs[1].PromptTokens)
	assert.Equal(t, 18, msgs[1].CompletionTokens)
	assert.Equal(t, 7, msgs[1].ReasoningTokens)

	// 3. Re-submitting SAME client_message_id MUST NOT invoke upstream again or double-bill!
	replayRec := performJSONRequest(t, engine, http.MethodPost, "/api/mowan/workspace/conversations/"+convID+"/messages/stream", map[string]any{
		"prompt":            "Explain quantum tunneling",
		"client_message_id": "idem-key-001",
	})
	require.Equal(t, http.StatusOK, replayRec.Code)
	assert.Contains(t, replayRec.Body.String(), `"idempotent_replay":true`)
	assert.Equal(t, int32(1), execCalls.Load(), "idempotent replay must not invoke upstream twice")

	// 4. Interrupt / Stop persistence: block mid-stream and invoke POST .../stop
	startedCh := make(chan string, 1)
	SetChatRelayExecutor(func(ctx context.Context, req InternalChatRelayRequest) (*InternalChatRelayResult, error) {
		_ = req.OnRawSSELine([]byte(`{"choices":[{"delta":{"reasoning_content":"Partial thought..."}}]}`))
		_ = req.OnRawSSELine([]byte(`{"choices":[{"delta":{"content":"Partial answer so far"}}]}`))
		// Notify test to hit /stop
		ids := listActiveRunIDsForConversation(convID, user.Id)
		if len(ids) > 0 {
			startedCh <- ids[0]
		}
		<-ctx.Done()
		return &InternalChatRelayResult{ChannelID: 501, ChannelName: "Primary Chat Channel", QuotaCost: 300}, ctx.Err()
	})

	doneWG := sync.WaitGroup{}
	doneWG.Add(1)
	var stopStreamRec *httptest.ResponseRecorder
	go func() {
		defer doneWG.Done()
		stopStreamRec = performJSONRequest(t, engine, http.MethodPost, "/api/mowan/workspace/conversations/"+convID+"/messages/stream", map[string]any{
			"prompt":            "Write a long essay",
			"client_message_id": "idem-key-002",
		})
	}()

	var activeMsgID string
	select {
	case activeMsgID = <-startedCh:
	case <-time.After(3 * time.Second):
		t.Fatal("timed out waiting for streaming run to start")
	}

	stopRec := performJSONRequest(t, engine, http.MethodPost, "/api/mowan/workspace/conversations/"+convID+"/messages/"+activeMsgID+"/stop", nil)
	require.Equal(t, http.StatusOK, stopRec.Code)
	doneWG.Wait()
	require.NotNil(t, stopStreamRec)
	assert.Contains(t, stopStreamRec.Body.String(), "event: interrupted")

	// Refresh recovery: GET /conversations/:id returns persisted interrupted partial content!
	getReq := httptest.NewRequest(http.MethodGet, "/api/mowan/workspace/conversations/"+convID, nil)
	getRec := httptest.NewRecorder()
	engine.ServeHTTP(getRec, getReq)
	require.Equal(t, http.StatusOK, getRec.Code)
	var getResp struct {
		Success bool `json:"success"`
		Data    struct {
			Conversation WorkspaceConversation `json:"conversation"`
			Messages     []WorkspaceMessage    `json:"messages"`
		} `json:"data"`
	}
	require.NoError(t, common.Unmarshal(getRec.Body.Bytes(), &getResp))
	require.Len(t, getResp.Data.Messages, 4)
	interruptedMsg := getResp.Data.Messages[3]
	assert.Equal(t, "interrupted", interruptedMsg.Status)
	assert.Equal(t, "Partial thought...", interruptedMsg.ReasoningContent)
	assert.Equal(t, "Partial answer so far", interruptedMsg.Content)
	assert.Equal(t, int64(300), interruptedMsg.QuotaCost)
}

func TestAttachmentCapabilityValidationAndAudioSTT(t *testing.T) {
	db := setupWorkspaceTestEnv(t)
	blobStore, err := NewLocalFSBlobStore(filepath.Join(t.TempDir(), "att-blobs"))
	require.NoError(t, err)
	prevStore := DefaultBlobStore()
	SetDefaultBlobStore(blobStore)
	t.Cleanup(func() { SetDefaultBlobStore(prevStore) })

	user := seedChatTestUserAndModels(t, db)
	engine := newTestChatAssetsEngine(user.Id, user.Role)

	// Upload a WAV audio asset
	wavBytes := makeValidWAVBytes()
	audioRec := performMultipartAssetUpload(t, engine, "/api/mowan/workspace/assets/upload", "clip.wav", "audio/wav", wavBytes, nil)
	require.Equal(t, http.StatusOK, audioRec.Code)
	var audioResp struct {
		Data AssetDTO `json:"data"`
	}
	require.NoError(t, common.Unmarshal(audioRec.Body.Bytes(), &audioResp))

	// Create conversation on deepseek-r1 (defaultAttachmentLimits for non-omni chat only allows image/document/text, NOT audio!)
	convRec := performJSONRequest(t, engine, http.MethodPost, "/api/mowan/workspace/conversations", map[string]any{
		"model_name": "deepseek-r1",
	})
	require.Equal(t, http.StatusOK, convRec.Code)
	var convResp struct {
		Data WorkspaceConversation `json:"data"`
	}
	require.NoError(t, common.Unmarshal(convRec.Body.Bytes(), &convResp))

	// Attempting to attach audio to deepseek-r1 MUST be blocked with 400!
	badAttRec := performJSONRequest(t, engine, http.MethodPost, "/api/mowan/workspace/conversations/"+convResp.Data.ID+"/messages/stream", map[string]any{
		"prompt":         "Listen to this",
		"attachment_ids": []string{audioResp.Data.ID},
	})
	assert.Equal(t, http.StatusBadRequest, badAttRec.Code)

	// Exceeding max_submit_tokens MUST be rejected with 400!
	tooLongPrompt := strings.Repeat("token ", 200)
	overLimitRec := performJSONRequest(t, engine, http.MethodPost, "/api/mowan/workspace/conversations/"+convResp.Data.ID+"/messages/stream", map[string]any{
		"prompt":            tooLongPrompt,
		"max_submit_tokens": 10,
	})
	assert.Equal(t, http.StatusBadRequest, overLimitRec.Code)

	// Voice STT endpoint calls audio transcribe executor and returns text
	prevAudioExec := getAudioTranscribeExecutor()
	SetAudioTranscribeExecutor(func(ctx context.Context, req InternalAudioTranscribeRequest) (*InternalAudioTranscribeResult, error) {
		assert.Equal(t, "whisper-1", req.ModelName)
		assert.NotEmpty(t, req.AudioBytes)
		return &InternalAudioTranscribeResult{
			Text:        "你好，请帮我总结这份文档。",
			ModelName:   req.ModelName,
			ChannelID:   501,
			ChannelName: "Primary Chat Channel",
			QuotaCost:   200,
		}, nil
	})
	t.Cleanup(func() { SetAudioTranscribeExecutor(prevAudioExec) })

	sttRec := performMultipartAssetUpload(t, engine, "/api/mowan/workspace/audio/transcriptions", "mic.wav", "audio/wav", wavBytes, nil)
	require.Equal(t, http.StatusOK, sttRec.Code, sttRec.Body.String())
	var sttResp struct {
		Success bool `json:"success"`
		Data    struct {
			Text      string `json:"text"`
			ModelName string `json:"model_name"`
			QuotaCost int64  `json:"quota_cost"`
		} `json:"data"`
	}
	require.NoError(t, common.Unmarshal(sttRec.Body.Bytes(), &sttResp))
	assert.True(t, sttResp.Success)
	assert.Equal(t, "你好，请帮我总结这份文档。", sttResp.Data.Text)
	assert.Equal(t, "whisper-1", sttResp.Data.ModelName)

	// Spoofed audio file for STT rejected with 400
	badSttRec := performMultipartAssetUpload(t, engine, "/api/mowan/workspace/audio/transcriptions", "fake.wav", "audio/wav", []byte("not audio"), nil)
	assert.Equal(t, http.StatusBadRequest, badSttRec.Code)
}

func TestHistoryTransferOriginDedupMergeBatchTurnDeleteAnd4FormatExport(t *testing.T) {
	db := setupWorkspaceTestEnv(t)
	user := seedChatTestUserAndModels(t, db)
	engine := newTestChatAssetsEngine(user.Id, user.Role)

	// Seed two conversations with overlapping origin_message_id and distinct chronological timestamps.
	convA := WorkspaceConversation{ID: "conv_a", UserID: user.Id, ModelName: "gpt-4o", Title: "Alpha Chat", LastMessageAt: 1000, CreatedAt: 1000, UpdatedAt: 1000}
	convB := WorkspaceConversation{ID: "conv_b", UserID: user.Id, ModelName: "claude-sonnet-4", Title: "Beta Chat", LastMessageAt: 2000, CreatedAt: 2000, UpdatedAt: 2000}
	require.NoError(t, db.Create(&convA).Error)
	require.NoError(t, db.Create(&convB).Error)

	require.NoError(t, db.Create(&WorkspaceMessage{
		ID: "msg_a1", ConversationID: "conv_a", UserID: user.Id, TurnIndex: 1, Role: "user", Status: "complete",
		OriginMessageID: "orig_1", Content: "First question <script>alert(1)</script>", CreatedAt: 1000,
	}).Error)
	require.NoError(t, db.Create(&WorkspaceMessage{
		ID: "msg_a2", ConversationID: "conv_a", UserID: user.Id, TurnIndex: 1, Role: "assistant", Status: "complete",
		OriginMessageID: "orig_2", ReasoningContent: "Think 1", Content: "First answer", CreatedAt: 1005,
	}).Error)
	// Duplicate origin_message_id in convB (e.g. from prior merge/branch) + a newer turn
	require.NoError(t, db.Create(&WorkspaceMessage{
		ID: "msg_b1_dup", ConversationID: "conv_b", UserID: user.Id, TurnIndex: 1, Role: "user", Status: "complete",
		OriginMessageID: "orig_1", Content: "First question <script>alert(1)</script>", CreatedAt: 1000,
	}).Error)
	require.NoError(t, db.Create(&WorkspaceMessage{
		ID: "msg_b2", ConversationID: "conv_b", UserID: user.Id, TurnIndex: 2, Role: "user", Status: "complete",
		OriginMessageID: "orig_3", Content: "Second question", CreatedAt: 2000,
	}).Error)
	require.NoError(t, db.Create(&WorkspaceMessage{
		ID: "msg_b3", ConversationID: "conv_b", UserID: user.Id, TurnIndex: 2, Role: "assistant", Status: "complete",
		OriginMessageID: "orig_4", Content: "Second answer", CreatedAt: 2010,
	}).Error)

	// 1. Transfer convA from gpt-4o to deepseek-r1
	trRec := performJSONRequest(t, engine, http.MethodPost, "/api/mowan/workspace/conversations/conv_a/transfer", map[string]any{
		"target_model_name": "deepseek-r1",
	})
	require.Equal(t, http.StatusOK, trRec.Code, trRec.Body.String())
	// Transfer to non-chat image model flux-pro MUST fail with 400!
	badTrRec := performJSONRequest(t, engine, http.MethodPost, "/api/mowan/workspace/conversations/conv_a/transfer", map[string]any{
		"target_model_name": "flux-pro",
	})
	assert.Equal(t, http.StatusBadRequest, badTrRec.Code)

	// 2. Merge convA + convB -> chronological + deduped by origin_message_id (4 unique messages, 1 deduped out!)
	mergeRec := performJSONRequest(t, engine, http.MethodPost, "/api/mowan/workspace/conversations/merge", map[string]any{
		"conversation_ids":  []string{"conv_b", "conv_a"},
		"target_model_name": "gpt-4o",
	})
	require.Equal(t, http.StatusOK, mergeRec.Code, mergeRec.Body.String())
	var mergeResp struct {
		Success bool `json:"success"`
		Data    struct {
			Conversation WorkspaceConversation `json:"conversation"`
			Messages     []WorkspaceMessage    `json:"messages"`
			MergedCount  int                   `json:"merged_count"`
			DedupedOut   int                   `json:"deduped_out"`
		} `json:"data"`
	}
	require.NoError(t, common.Unmarshal(mergeRec.Body.Bytes(), &mergeResp))
	assert.Equal(t, 4, mergeResp.Data.MergedCount)
	assert.Equal(t, 1, mergeResp.Data.DedupedOut)
	assert.Equal(t, "orig_1", mergeResp.Data.Messages[0].OriginMessageID)
	assert.Equal(t, "orig_2", mergeResp.Data.Messages[1].OriginMessageID)
	assert.Equal(t, "orig_3", mergeResp.Data.Messages[2].OriginMessageID)
	assert.Equal(t, "orig_4", mergeResp.Data.Messages[3].OriginMessageID)

	// Re-merging the merged conversation with convA MUST STILL produce exactly 4 messages (ZERO duplicates)!
	reMergeRec := performJSONRequest(t, engine, http.MethodPost, "/api/mowan/workspace/conversations/merge", map[string]any{
		"conversation_ids":  []string{mergeResp.Data.Conversation.ID, "conv_a"},
		"target_model_name": "gpt-4o",
	})
	require.Equal(t, http.StatusOK, reMergeRec.Code)
	var reMergeResp struct {
		Data struct {
			MergedCount int `json:"merged_count"`
			DedupedOut  int `json:"deduped_out"`
		} `json:"data"`
	}
	require.NoError(t, common.Unmarshal(reMergeRec.Body.Bytes(), &reMergeResp))
	assert.Equal(t, 4, reMergeResp.Data.MergedCount)
	assert.Equal(t, 2, reMergeResp.Data.DedupedOut)

	// 3. Export in all 4 formats (md, json, txt, html) + selected turns filtering + HTML XSS escaping!
	mergedID := mergeResp.Data.Conversation.ID
	for _, format := range []string{"md", "json", "txt", "html"} {
		req := httptest.NewRequest(http.MethodGet, "/api/mowan/workspace/conversations/"+mergedID+"/export?format="+format+"&turns=1", nil)
		rec := httptest.NewRecorder()
		engine.ServeHTTP(rec, req)
		require.Equal(t, http.StatusOK, rec.Code, "format=%s", format)
		out := rec.Body.String()
		assert.Contains(t, out, "First answer")
		assert.NotContains(t, out, "Second answer", "turns=1 filter must exclude turn 2")
		if format == "html" {
			assert.NotContains(t, out, "<script>alert(1)</script>")
			assert.Contains(t, out, "&lt;script&gt;alert(1)&lt;/script&gt;")
		}
		if format == "json" {
			var probe map[string]any
			assert.NoError(t, json.Unmarshal(rec.Body.Bytes(), &probe))
		}
	}

	// 4. Batch delete turn 1 -> only turn 2 remains!
	delTurnsRec := performJSONRequest(t, engine, http.MethodPost, "/api/mowan/workspace/conversations/"+mergedID+"/turns/batch-delete", map[string]any{
		"turn_indices": []int{1},
	})
	require.Equal(t, http.StatusOK, delTurnsRec.Code)
	remaining, err := ListConversationMessages(context.Background(), db, user.Id, mergedID)
	require.NoError(t, err)
	require.Len(t, remaining, 2)
	assert.Equal(t, 2, remaining[0].TurnIndex)
}

func TestMultiModelCompareConcurrentStreamsAndChannelFilterConstraint(t *testing.T) {
	db := setupWorkspaceTestEnv(t)
	user := seedChatTestUserAndModels(t, db)
	engine := newTestChatAssetsEngine(user.Id, user.Role)

	// Verify FilterAllowedChannelIDs constraint enforces participating channels in model.ChannelSatisfiesFilters.
	ok, _ := model.ChannelSatisfiesFilters(&model.Channel{Id: 11}, "gpt-4o", []hostdto.ChannelFilter{
		{Kind: hostdto.FilterAllowedChannelIDs, AllowedChannelIDs: []int{11, 12}},
	})
	assert.True(t, ok)
	ok, failedKind := model.ChannelSatisfiesFilters(&model.Channel{Id: 13}, "gpt-4o", []hostdto.ChannelFilter{
		{Kind: hostdto.FilterAllowedChannelIDs, AllowedChannelIDs: []int{11, 12}},
	})
	assert.False(t, ok)
	assert.Equal(t, hostdto.FilterAllowedChannelIDs, failedKind)

	// Deep Research MUST be blocked in compare mode!
	drRec := performJSONRequest(t, engine, http.MethodPost, "/api/mowan/workspace/compare/stream", map[string]any{
		"models":        []string{"gpt-4o", "claude-sonnet-4"},
		"prompt":        "Compare Go and Rust",
		"deep_research": true,
	})
	assert.Equal(t, http.StatusBadRequest, drRec.Code)

	// Fewer than 2 models rejected with 400
	oneModelRec := performJSONRequest(t, engine, http.MethodPost, "/api/mowan/workspace/compare/stream", map[string]any{
		"models": []string{"gpt-4o"},
		"prompt": "Compare",
	})
	assert.Equal(t, http.StatusBadRequest, oneModelRec.Code)

	// Mock concurrent relay across 3 models
	prevExec := getChatRelayExecutor()
	SetChatRelayExecutor(func(ctx context.Context, req InternalChatRelayRequest) (*InternalChatRelayResult, error) {
		_ = req.OnRawSSELine([]byte(`{"choices":[{"delta":{"content":"Answer from ` + req.ModelName + `"}}]}`))
		return &InternalChatRelayResult{ChannelID: 501, ChannelName: "Primary Chat Channel", PromptTokens: 10, CompletionTokens: 8, TotalTokens: 18, QuotaCost: 100}, nil
	})
	t.Cleanup(func() { SetChatRelayExecutor(prevExec) })

	cmpRec := performJSONRequest(t, engine, http.MethodPost, "/api/mowan/workspace/compare/stream", map[string]any{
		"models": []string{"gpt-4o", "claude-sonnet-4", "deepseek-r1"},
		"prompt": "Compare Go and Rust",
	})
	require.Equal(t, http.StatusOK, cmpRec.Code, cmpRec.Body.String())
	out := cmpRec.Body.String()
	assert.Contains(t, out, "Answer from gpt-4o")
	assert.Contains(t, out, "Answer from claude-sonnet-4")
	assert.Contains(t, out, "Answer from deepseek-r1")
	assert.Contains(t, out, "event: compare_done")

	// Wave 3 ChatExecutionHooks seam works cleanly end-to-end
	hookFired := false
	RegisterChatExecutionHooks(ChatExecutionHooks{
		Name: "test-wave3-seam",
		CustomStreamExecutor: func(ctx context.Context, hctx *ChatHookContext, emit func(ChatSSEEvent) error) (*ChatHookResult, bool, error) {
			hookFired = true
			_ = emit(ChatSSEEvent{Event: "content_delta", Data: map[string]any{"message_id": hctx.AssistantMessage.ID, "delta": "from-eino-hook"}})
			return &ChatHookResult{Content: "from-eino-hook", Status: "complete", PromptTokens: 5, CompletionTokens: 3, TotalTokens: 8}, true, nil
		},
	})
	t.Cleanup(func() {
		chatHooksMu.Lock()
		filtered := chatHooks[:0]
		for _, h := range chatHooks {
			if h.Name != "test-wave3-seam" {
				filtered = append(filtered, h)
			}
		}
		chatHooks = filtered
		chatHooksMu.Unlock()
	})

	convRec := performJSONRequest(t, engine, http.MethodPost, "/api/mowan/workspace/conversations", map[string]any{
		"model_name": "gpt-4o",
	})
	require.Equal(t, http.StatusOK, convRec.Code)
	var convResp struct {
		Data WorkspaceConversation `json:"data"`
	}
	require.NoError(t, common.Unmarshal(convRec.Body.Bytes(), &convResp))

	hookRec := performJSONRequest(t, engine, http.MethodPost, "/api/mowan/workspace/conversations/"+convResp.Data.ID+"/messages/stream", map[string]any{
		"prompt": "Test hook",
	})
	require.Equal(t, http.StatusOK, hookRec.Code)
	assert.True(t, hookFired)
	assert.Contains(t, hookRec.Body.String(), "from-eino-hook")
}

func TestFinalizeHookExecutionPersistsErrorMessageAndUsage(t *testing.T) {
	db := setupWorkspaceTestEnv(t)
	user := seedChatTestUserAndModels(t, db)
	engine := newTestChatAssetsEngine(user.Id, user.Role)

	convRec := performJSONRequest(t, engine, http.MethodPost, "/api/mowan/workspace/conversations", map[string]any{
		"model_name": "gpt-4o",
	})
	require.Equal(t, http.StatusOK, convRec.Code)
	var convResp struct {
		Data WorkspaceConversation `json:"data"`
	}
	require.NoError(t, common.Unmarshal(convRec.Body.Bytes(), &convResp))

	// Case 1: Mid-loop error after Turn 1 consumed tokens & emitted tool_events
	RegisterChatExecutionHooks(ChatExecutionHooks{
		Name: "test-hook-partial-error",
		CustomStreamExecutor: func(_ context.Context, _ *ChatHookContext, _ func(ChatSSEEvent) error) (*ChatHookResult, bool, error) {
			return &ChatHookResult{
				PromptTokens:     2044,
				CompletionTokens: 144,
				TotalTokens:      2188,
				QuotaCost:        1310,
				ChannelID:        10,
				ChannelName:      "xrtc deepseek",
				Status:           "error",
				ErrorMessage:     "upstream error: do request failed (request id: req-1)",
				ExtraMeta: map[string]any{
					"tool_events": []map[string]any{{"id": "tc1", "name": "web_search", "error": "no search channel"}},
				},
			}, true, errors.New("[NodeRunError] upstream error: do request failed (request id: req-1)")
		},
	})
	t.Cleanup(func() {
		chatHooksMu.Lock()
		filtered := chatHooks[:0]
		for _, h := range chatHooks {
			if h.Name != "test-hook-partial-error" && h.Name != "test-hook-zero-error" {
				filtered = append(filtered, h)
			}
		}
		chatHooks = filtered
		chatHooksMu.Unlock()
	})

	rec1 := performJSONRequest(t, engine, http.MethodPost, "/api/mowan/workspace/conversations/"+convResp.Data.ID+"/messages/stream", map[string]any{
		"prompt": "Trigger mid-loop failure",
	})
	require.Equal(t, http.StatusOK, rec1.Code)
	body1 := rec1.Body.String()
	assert.Contains(t, body1, "event: error")
	assert.Contains(t, body1, `"error_message":"upstream error: do request failed (request id: req-1)"`)

	var persisted1 WorkspaceMessage
	require.NoError(t, db.Where("conversation_id = ? AND role = ?", convResp.Data.ID, "assistant").Order("created_at desc").First(&persisted1).Error)
	assert.Equal(t, "error", persisted1.Status)
	assert.Equal(t, 2044, persisted1.PromptTokens)
	assert.Equal(t, 144, persisted1.CompletionTokens)
	assert.Equal(t, 2188, persisted1.TotalTokens)
	assert.Equal(t, int64(1310), persisted1.QuotaCost)
	assert.Equal(t, 10, persisted1.ChannelID)
	assert.Equal(t, "xrtc deepseek", persisted1.ChannelName)
	assert.Equal(t, "upstream error: do request failed (request id: req-1)", persisted1.Meta["error_message"])
	assert.NotNil(t, persisted1.Meta["tool_events"])

	// Case 2: First-turn error before any upstream call (nil result) -> clears pre-call prompt estimate & records error_message
	chatHooksMu.Lock()
	chatHooks = chatHooks[:0]
	chatHooksMu.Unlock()
	RegisterChatExecutionHooks(ChatExecutionHooks{
		Name: "test-hook-zero-error",
		CustomStreamExecutor: func(_ context.Context, _ *ChatHookContext, _ func(ChatSSEEvent) error) (*ChatHookResult, bool, error) {
			return nil, true, errors.New("upstream unreachable")
		},
	})

	rec2 := performJSONRequest(t, engine, http.MethodPost, "/api/mowan/workspace/conversations/"+convResp.Data.ID+"/messages/stream", map[string]any{
		"prompt": "Trigger immediate failure",
	})
	require.Equal(t, http.StatusOK, rec2.Code)
	var persisted2 WorkspaceMessage
	require.NoError(t, db.Where("conversation_id = ? AND role = ? AND id <> ?", convResp.Data.ID, "assistant", persisted1.ID).Order("created_at desc").First(&persisted2).Error)
	assert.Equal(t, "error", persisted2.Status)
	assert.Equal(t, 0, persisted2.PromptTokens)
	assert.Equal(t, 0, persisted2.TotalTokens)
	assert.Equal(t, int64(0), persisted2.QuotaCost)
	assert.Equal(t, "upstream unreachable", persisted2.Meta["error_message"])
}

func TestSendMessageStreamSurvivesClientDisconnectAndStopCancels(t *testing.T) {
	db := setupWorkspaceTestEnv(t)
	user := seedChatTestUserAndModels(t, db)
	engine := newTestChatAssetsEngine(user.Id, user.Role)

	convRec := performJSONRequest(t, engine, http.MethodPost, "/api/mowan/workspace/conversations", map[string]any{
		"model_name": "gpt-4o",
	})
	require.Equal(t, http.StatusOK, convRec.Code)
	var convResp struct {
		Data WorkspaceConversation `json:"data"`
	}
	require.NoError(t, common.Unmarshal(convRec.Body.Bytes(), &convResp))
	convID := convResp.Data.ID

	chatHooksMu.Lock()
	prevHooks := append([]ChatExecutionHooks(nil), chatHooks...)
	chatHooks = nil
	chatHooksMu.Unlock()
	t.Cleanup(func() {
		chatHooksMu.Lock()
		chatHooks = prevHooks
		chatHooksMu.Unlock()
	})

	// Case 1: Client disconnects (browser reload / HMR) WITHOUT clicking /stop -> run MUST finish in background and persist!
	firstChunkSent := make(chan struct{}, 1)
	bgCompleted := make(chan struct{}, 1)
	RegisterChatExecutionHooks(ChatExecutionHooks{
		Name: "test-disconnect-resilience",
		CustomStreamExecutor: func(ctx context.Context, hctx *ChatHookContext, emit func(ChatSSEEvent) error) (*ChatHookResult, bool, error) {
			_ = emit(ChatSSEEvent{Event: "content_delta", Data: map[string]any{"message_id": hctx.AssistantMessage.ID, "delta": "Part 1 "}})
			select {
			case firstChunkSent <- struct{}{}:
			default:
			}
			select {
			case <-ctx.Done():
				return &ChatHookResult{
					Content: "Part 1 ",
					Status:  "interrupted",
				}, true, ctx.Err()
			case <-time.After(120 * time.Millisecond):
			}
			_ = emit(ChatSSEEvent{Event: "content_delta", Data: map[string]any{"message_id": hctx.AssistantMessage.ID, "delta": "Part 2 complete!"}})
			close(bgCompleted)
			return &ChatHookResult{
				Content:          "Part 1 Part 2 complete!",
				PromptTokens:     100,
				CompletionTokens: 200,
				TotalTokens:      300,
				QuotaCost:        999,
				ChannelID:        501,
				ChannelName:      "Primary Chat Channel",
				Status:           "complete",
			}, true, nil
		},
	})

	reqCtx, cancelReq := context.WithCancel(context.Background())
	reqBody := `{"prompt":"Generate long SVG animation","client_message_id":"disconnect-survive-001"}`
	req := httptest.NewRequest(http.MethodPost, "/api/mowan/workspace/conversations/"+convID+"/messages/stream", strings.NewReader(reqBody)).WithContext(reqCtx)
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()

	handlerDone := make(chan struct{})
	go func() {
		defer close(handlerDone)
		engine.ServeHTTP(rec, req)
	}()

	select {
	case <-firstChunkSent:
	case <-time.After(2 * time.Second):
		t.Fatal("timed out waiting for first chunk")
	}

	// Simulate browser F5 reload closing the HTTP connection WITHOUT calling /stop
	cancelReq()

	select {
	case <-handlerDone:
	case <-time.After(2 * time.Second):
		t.Fatal("HTTP handler should return cleanly after client disconnect")
	}

	select {
	case <-bgCompleted:
	case <-time.After(2 * time.Second):
		t.Fatal("background generation should NOT have been canceled by client disconnect")
	}

	// Poll DB / GET endpoint until background goroutine finishes saving final state and clears active_stream_ids
	var persisted WorkspaceMessage
	require.Eventually(t, func() bool {
		err := db.Where("conversation_id = ? AND role = ?", convID, "assistant").Order("created_at desc").First(&persisted).Error
		return err == nil && persisted.Status == "complete" && len(listActiveRunIDsForConversation(convID, user.Id)) == 0
	}, 2*time.Second, 20*time.Millisecond, "disconnected generation must finish and persist status=complete, got status=%q error=%v", persisted.Status, persisted.Meta["error_message"])
	assert.Equal(t, "Part 1 Part 2 complete!", persisted.Content)
	assert.Equal(t, 300, persisted.TotalTokens)
	assert.Equal(t, int64(999), persisted.QuotaCost)
	assert.Empty(t, persisted.Meta["error_message"])
	assert.Empty(t, listActiveRunIDsForConversation(convID, user.Id))
}

func TestSignMessageMediaURLsSignsArtifactAndAttachmentURLs(t *testing.T) {
	msg := WorkspaceMessage{
		ID:     "msg_sign_1",
		UserID: 42,
		Attachments: JSONAssetRefSlice{
			{AssetID: "ast_att1", URL: "/api/mowan/workspace/assets/ast_att1/content"},
		},
		Meta: JSONAnyMap{
			"artifacts": []any{
				map[string]any{
					"kind": "media",
					"items": []any{
						map[string]any{
							"asset_id": "ast_img1",
							"url":      "/api/mowan/workspace/assets/ast_img1/content",
						},
					},
				},
				map[string]any{
					"kind": "document",
					"file": map[string]any{
						"asset_id": "ast_doc1",
						"url":      "/api/mowan/workspace/assets/ast_doc1/content",
					},
				},
			},
		},
	}

	SignMessageMediaURLs(&msg, 42)
	assert.Contains(t, msg.Attachments[0].URL, "wssig=")
	assert.Contains(t, msg.Attachments[0].URL, "wsuid=42")

	arts, ok := msg.Meta["artifacts"].([]any)
	require.True(t, ok)
	require.Len(t, arts, 2)
	mediaArt := arts[0].(map[string]any)
	items := mediaArt["items"].([]any)
	imgURL := items[0].(map[string]any)["url"].(string)
	assert.Contains(t, imgURL, "wssig=")
	assert.Contains(t, imgURL, "wsuid=42")

	docArt := arts[1].(map[string]any)
	docURL := docArt["file"].(map[string]any)["url"].(string)
	assert.Contains(t, docURL, "wssig=")
	assert.Contains(t, docURL, "wsuid=42")
}

func TestGetPermittedWorkspaceModelParityAndRejection(t *testing.T) {
	db := setupWorkspaceTestEnv(t)
	user := seedChatTestUserAndModels(t, db)

	// Seed a hidden DeepSeek tool model and a disabled custom-meta model to confirm parity with ListPermittedWorkspaceModels.
	require.NoError(t, db.Create(&model.Ability{
		Group:     "default",
		Model:     constant.DeepSeekSearchModel,
		ChannelId: 501,
		Enabled:   true,
		Priority:  common.GetPointer(int64(1)),
		Weight:    1,
	}).Error)
	require.NoError(t, db.Create(&ModelWorkspaceMeta{
		ModelName:   "gpt-4o",
		Category:    "chat",
		DisplayName: "GPT-4o Custom",
		Vendor:      "OpenAI",
		Enabled:     true,
	}).Error)
	disabledMeta := ModelWorkspaceMeta{
		ModelName: "claude-sonnet-4",
		Category:  "chat",
		Enabled:   false,
	}
	require.NoError(t, db.Create(&disabledMeta).Error)
	require.NoError(t, db.Model(&disabledMeta).Update("enabled", false).Error)

	// Seed a non-keyword image model declared ONLY via models.endpoints JSON and a disabled gateway model (status=0).
	require.NoError(t, db.Create(&model.Ability{
		Group:     "default",
		Model:     "custom-canvas-v1",
		ChannelId: 501,
		Enabled:   true,
		Priority:  common.GetPointer(int64(1)),
		Weight:    1,
	}).Error)
	require.NoError(t, db.Create(&model.Model{
		ModelName: "custom-canvas-v1",
		NameRule:  model.NameRuleExact,
		Status:    1,
		Endpoints: `{"image-generation":"/v1/images/generations"}`,
	}).Error)
	require.NoError(t, db.Create(&model.Ability{
		Group:     "default",
		Model:     "gateway-disabled-model",
		ChannelId: 501,
		Enabled:   true,
		Priority:  common.GetPointer(int64(1)),
		Weight:    1,
	}).Error)
	disabledGatewayModel := model.Model{
		ModelName: "gateway-disabled-model",
		NameRule:  model.NameRuleExact,
		Status:    0,
	}
	require.NoError(t, db.Create(&disabledGatewayModel).Error)
	require.NoError(t, db.Model(&disabledGatewayModel).Update("status", 0).Error)

	listItems, _, err := ListPermittedWorkspaceModels(context.Background(), db, user.Id)
	require.NoError(t, err)
	listByName := make(map[string]WorkspaceModelItem, len(listItems))
	for _, it := range listItems {
		listByName[it.ModelName] = it
	}

	for _, name := range []string{"gpt-4o", "deepseek-r1", "flux-pro", "whisper-1", "custom-canvas-v1"} {
		expected, ok := listByName[name]
		require.True(t, ok, "expected %s in ListPermittedWorkspaceModels", name)

		single, err := GetPermittedWorkspaceModel(context.Background(), db, user.Id, name)
		require.NoError(t, err)
		assert.Equal(t, expected.ModelName, single.ModelName)
		assert.Equal(t, expected.DisplayName, single.DisplayName)
		assert.Equal(t, expected.Category, single.Category)
		assert.Equal(t, expected.Vendor, single.Vendor)
		assert.Equal(t, expected.AttachmentLimits, single.AttachmentLimits)
		assert.Equal(t, expected.SelectableChannelCount, single.SelectableChannelCount)
	}
	canvasModel, err := GetPermittedWorkspaceModel(context.Background(), db, user.Id, "custom-canvas-v1")
	require.NoError(t, err)
	assert.Equal(t, "image", canvasModel.Category)

	// Disabled custom meta, disabled gateway model, hidden tool model, and unknown model must all be rejected.
	_, err = GetPermittedWorkspaceModel(context.Background(), db, user.Id, "claude-sonnet-4")
	assert.Error(t, err)
	_, err = GetPermittedWorkspaceModel(context.Background(), db, user.Id, "gateway-disabled-model")
	assert.Error(t, err)
	_, err = GetPermittedWorkspaceModel(context.Background(), db, user.Id, constant.DeepSeekSearchModel)
	assert.Error(t, err)
	_, err = GetPermittedWorkspaceModel(context.Background(), db, user.Id, "non-existent-model")
	assert.Error(t, err)
}

func TestCreateAndSendMessageStreamAtomicAndConcurrentDoubleClickIdempotency(t *testing.T) {
	db := setupWorkspaceTestEnv(t)
	blobStore, err := NewLocalFSBlobStore(filepath.Join(t.TempDir(), "atomic-stream-blobs"))
	require.NoError(t, err)
	prevStore := DefaultBlobStore()
	SetDefaultBlobStore(blobStore)
	t.Cleanup(func() { SetDefaultBlobStore(prevStore) })

	user := seedChatTestUserAndModels(t, db)
	engine := newTestChatAssetsEngine(user.Id, user.Role)

	// Per-user deterministic conversation ID isolation check
	assert.NotEqual(t,
		deriveDeterministicConversationID(user.Id, "same-client-msg"),
		deriveDeterministicConversationID(user.Id+1, "same-client-msg"),
	)

	var execCalls atomic.Int32
	prevExec := getChatRelayExecutor()
	SetChatRelayExecutor(func(ctx context.Context, req InternalChatRelayRequest) (*InternalChatRelayResult, error) {
		execCalls.Add(1)
		time.Sleep(40 * time.Millisecond)
		_ = req.OnRawSSELine([]byte(`{"choices":[{"delta":{"content":"Atomic reply"}}]}`))
		return &InternalChatRelayResult{
			ChannelID:        501,
			ChannelName:      "Primary Chat Channel",
			PromptTokens:     12,
			CompletionTokens: 6,
			TotalTokens:      18,
			QuotaCost:        50,
		}, nil
	})
	t.Cleanup(func() { SetChatRelayExecutor(prevExec) })

	// 1. Validation failure (oversized prompt) on atomic endpoint MUST return 400 and create ZERO orphan conversations!
	badRec := performJSONRequest(t, engine, http.MethodPost, "/api/mowan/workspace/conversations/stream", map[string]any{
		"model_name":        "gpt-4o",
		"prompt":            strings.Repeat("word ", 200),
		"client_message_id": "atomic-too-long-001",
		"max_submit_tokens": 5,
	})
	assert.Equal(t, http.StatusBadRequest, badRec.Code)
	var orphanCount int64
	require.NoError(t, db.Model(&WorkspaceConversation{}).Count(&orphanCount).Error)
	assert.Equal(t, int64(0), orphanCount, "rejected atomic send must not leave orphan conversations")

	// 2. 5 concurrent requests with the EXACT SAME client_message_id -> strictly 1 conversation, 2 messages, 1 upstream call!
	const raceKey = "atomic-race-key-001"
	expectedConvID := deriveDeterministicConversationID(user.Id, raceKey)
	const workers = 5
	startGate := make(chan struct{})
	recs := make([]*httptest.ResponseRecorder, workers)
	var wg sync.WaitGroup
	racePayloadBytes, err := common.Marshal(map[string]any{
		"model_name":        "gpt-4o",
		"prompt":            "Hello atomic world",
		"client_message_id": raceKey,
		"speed_tier":        "turbo",
	})
	require.NoError(t, err)
	for i := 0; i < workers; i++ {
		idx := i
		wg.Add(1)
		go func() {
			defer wg.Done()
			<-startGate
			req := httptest.NewRequest(http.MethodPost, "/api/mowan/workspace/conversations/stream", bytes.NewReader(racePayloadBytes))
			req.Header.Set("Content-Type", "application/json")
			rec := httptest.NewRecorder()
			engine.ServeHTTP(rec, req)
			recs[idx] = rec
		}()
	}
	close(startGate)
	wg.Wait()

	for i, rec := range recs {
		require.NotNil(t, rec)
		assert.Equal(t, http.StatusOK, rec.Code, "worker %d body=%s", i, rec.Body.String())
		assert.Contains(t, rec.Body.String(), "event: turn_started")
		assert.Contains(t, rec.Body.String(), expectedConvID)
		assert.NotContains(t, rec.Body.String(), "event: interrupted", "concurrent replay must never falsely reconcile live turn as interrupted")
	}
	assert.Equal(t, int32(1), execCalls.Load(), "concurrent double-clicks with same client_message_id must invoke upstream strictly once")

	var convCount int64
	require.NoError(t, db.Model(&WorkspaceConversation{}).Where("user_id = ?", user.Id).Count(&convCount).Error)
	assert.Equal(t, int64(1), convCount, "must create strictly 1 conversation")

	msgs, err := ListConversationMessages(context.Background(), db, user.Id, expectedConvID)
	require.NoError(t, err)
	require.Len(t, msgs, 2)
	assert.Equal(t, "Hello atomic world", msgs[0].Content)
	assert.Equal(t, "complete", msgs[1].Status, "persisted assistant message must stay complete after concurrent double-clicks")
	assert.Equal(t, "Atomic reply", msgs[1].Content)

	// 3. Atomic send with an image attachment flushes turn_started BEFORE preparing_attachments & routing status phases!
	var pngBuf bytes.Buffer
	require.NoError(t, png.Encode(&pngBuf, image.NewRGBA(image.Rect(0, 0, 2, 2))))
	imgRec := performMultipartAssetUpload(t, engine, "/api/mowan/workspace/assets/upload", "tiny.png", "image/png", pngBuf.Bytes(), nil)
	require.Equal(t, http.StatusOK, imgRec.Code, imgRec.Body.String())
	var imgResp struct {
		Data AssetDTO `json:"data"`
	}
	require.NoError(t, common.Unmarshal(imgRec.Body.Bytes(), &imgResp))

	attStreamRec := performJSONRequest(t, engine, http.MethodPost, "/api/mowan/workspace/conversations/stream", map[string]any{
		"model_name":        "gpt-4o",
		"prompt":            "Describe this image",
		"client_message_id": "atomic-img-002",
		"attachment_ids":    []string{imgResp.Data.ID},
	})
	require.Equal(t, http.StatusOK, attStreamRec.Code, attStreamRec.Body.String())
	attBody := attStreamRec.Body.String()
	turnIdx := strings.Index(attBody, "event: turn_started")
	prepIdx := strings.Index(attBody, `"phase":"preparing_attachments"`)
	routeIdx := strings.Index(attBody, `"phase":"routing"`)
	assert.GreaterOrEqual(t, turnIdx, 0)
	assert.Greater(t, prepIdx, turnIdx, "preparing_attachments status must run after turn_started")
	assert.Greater(t, routeIdx, prepIdx, "routing status must run after preparing_attachments")
	assert.Contains(t, attBody, "event: done")
}

type failingSSEWriter struct {
	*httptest.ResponseRecorder
}

func (w *failingSSEWriter) Write(p []byte) (int, error) {
	return 0, errors.New("client socket closed before turn_started")
}

func TestIdempotentReplayActiveStreamAndPreTurnStartedDisconnect(t *testing.T) {
	db := setupWorkspaceTestEnv(t)
	user := seedChatTestUserAndModels(t, db)
	engine := newTestChatAssetsEngine(user.Id, user.Role)

	// 1. Pre-canceled client context & turn_started write failure must NOT invoke upstream or return 500.
	var execCalls atomic.Int32
	prevExec := getChatRelayExecutor()
	releaseUpstream := make(chan struct{})
	var releaseOnce sync.Once
	release := func() { releaseOnce.Do(func() { close(releaseUpstream) }) }
	t.Cleanup(release)
	upstreamEntered := make(chan struct{}, 1)
	SetChatRelayExecutor(func(ctx context.Context, req InternalChatRelayRequest) (*InternalChatRelayResult, error) {
		execCalls.Add(1)
		select {
		case upstreamEntered <- struct{}{}:
		default:
		}
		<-releaseUpstream
		_ = req.OnRawSSELine([]byte(`{"choices":[{"delta":{"content":"Finished active reply"}}]}`))
		return &InternalChatRelayResult{
			ChannelID:        501,
			ChannelName:      "Primary Chat Channel",
			PromptTokens:     10,
			CompletionTokens: 5,
			TotalTokens:      15,
			QuotaCost:        25,
		}, nil
	})
	t.Cleanup(func() { SetChatRelayExecutor(prevExec) })

	canceledCtx, cancelNow := context.WithCancel(context.Background())
	cancelNow()
	earlyReq := httptest.NewRequest(
		http.MethodPost,
		"/api/mowan/workspace/conversations/stream",
		strings.NewReader(`{"model_name":"gpt-4o","prompt":"Already canceled","client_message_id":"pre-cancel-001"}`),
	).WithContext(canceledCtx)
	earlyReq.Header.Set("Content-Type", "application/json")
	earlyRec := httptest.NewRecorder()
	engine.ServeHTTP(earlyRec, earlyReq)
	assert.NotEqual(t, http.StatusInternalServerError, earlyRec.Code, "pre-canceled request must not emit 500")
	assert.Equal(t, int32(0), execCalls.Load(), "aborted request before turn_started must not invoke upstream")
	var preCancelConvs int64
	require.NoError(t, db.Model(&WorkspaceConversation{}).Count(&preCancelConvs).Error)
	assert.Equal(t, int64(0), preCancelConvs, "pre-canceled request must leave zero orphan conversations")

	// Simulate client socket failing right when writing turn_started after DB tx commits -> marks interrupted & zero upstream!
	failWriterReq := httptest.NewRequest(
		http.MethodPost,
		"/api/mowan/workspace/conversations/stream",
		strings.NewReader(`{"model_name":"gpt-4o","prompt":"Disconnect on turn_started","client_message_id":"write-fail-001"}`),
	)
	failWriterReq.Header.Set("Content-Type", "application/json")
	failWriter := &failingSSEWriter{ResponseRecorder: httptest.NewRecorder()}
	engine.ServeHTTP(failWriter, failWriterReq)
	assert.Equal(t, int32(0), execCalls.Load(), "turn_started write failure must abort before invoking upstream")
	failConvID := deriveDeterministicConversationID(user.Id, "write-fail-001")
	failMsgs, err := ListConversationMessages(context.Background(), db, user.Id, failConvID)
	require.NoError(t, err)
	require.Len(t, failMsgs, 2)
	assert.Equal(t, "interrupted", failMsgs[1].Status)
	assert.Equal(t, 0, failMsgs[1].PromptTokens)
	assert.Empty(t, listActiveRunIDsForConversation(failConvID, user.Id))

	// 2. Active-stream idempotent replay must emit already_streaming=true WITHOUT a premature `event: done`.
	const activeKey = "active-replay-001"
	activePayloadBytes, err := common.Marshal(map[string]any{
		"model_name":        "gpt-4o",
		"prompt":            "Long running prompt",
		"client_message_id": activeKey,
	})
	require.NoError(t, err)
	firstDone := make(chan *httptest.ResponseRecorder, 1)
	go func() {
		req := httptest.NewRequest(http.MethodPost, "/api/mowan/workspace/conversations/stream", bytes.NewReader(activePayloadBytes))
		req.Header.Set("Content-Type", "application/json")
		rec := httptest.NewRecorder()
		engine.ServeHTTP(rec, req)
		firstDone <- rec
	}()

	select {
	case <-upstreamEntered:
	case <-time.After(2 * time.Second):
		t.Fatal("timed out waiting for first request to enter upstream")
	}

	midReplayRec := performJSONRequest(t, engine, http.MethodPost, "/api/mowan/workspace/conversations/stream", map[string]any{
		"model_name":        "gpt-4o",
		"prompt":            "Long running prompt",
		"client_message_id": activeKey,
	})
	require.Equal(t, http.StatusOK, midReplayRec.Code)
	midBody := midReplayRec.Body.String()
	assert.Contains(t, midBody, `"idempotent_replay":true`)
	assert.Contains(t, midBody, `"already_streaming":true`)
	assert.NotContains(t, midBody, "event: done", "active-stream idempotent replay must not emit premature done")
	assert.NotContains(t, midBody, "event: interrupted")
	assert.Equal(t, int32(1), execCalls.Load())

	release()
	firstRec := <-firstDone
	require.Equal(t, http.StatusOK, firstRec.Code)
	assert.Contains(t, firstRec.Body.String(), "event: done")

	// 3. Replay after completion emits already_streaming=false, empty turn_started content + single content_delta + event: done!
	afterReplayRec := performJSONRequest(t, engine, http.MethodPost, "/api/mowan/workspace/conversations/stream", map[string]any{
		"model_name":        "gpt-4o",
		"prompt":            "Long running prompt",
		"client_message_id": activeKey,
	})
	require.Equal(t, http.StatusOK, afterReplayRec.Code)
	afterBody := afterReplayRec.Body.String()
	assert.Contains(t, afterBody, `"already_streaming":false`)
	assert.Contains(t, afterBody, `"delta":"Finished active reply"`)
	assert.Contains(t, afterBody, "event: done")
	// Verify turn_started assistant_message clears Content so clients never duplicate replay text with content_delta.
	firstBlock := strings.Split(afterBody, "\n\n")[0]
	assert.NotContains(t, firstBlock, `"content":"Finished active reply"`)
	assert.Equal(t, int32(1), execCalls.Load())

	// 4. Deleting the assistant message alone and replaying must emit already_streaming=false + event: done (never hang).
	activeConvID := deriveDeterministicConversationID(user.Id, activeKey)
	activeMsgs, err := ListConversationMessages(context.Background(), db, user.Id, activeConvID)
	require.NoError(t, err)
	require.Len(t, activeMsgs, 2)
	require.NoError(t, db.Delete(&WorkspaceMessage{}, "id = ?", activeMsgs[1].ID).Error)
	deletedAsstReplay := performJSONRequest(t, engine, http.MethodPost, "/api/mowan/workspace/conversations/"+activeConvID+"/messages/stream", map[string]any{
		"prompt":            "Long running prompt",
		"client_message_id": activeKey,
	})
	require.Equal(t, http.StatusOK, deletedAsstReplay.Code)
	assert.Contains(t, deletedAsstReplay.Body.String(), `"already_streaming":false`)
	assert.Contains(t, deletedAsstReplay.Body.String(), "event: done")

	// 5. Deleting the first user turn and calling POST /conversations/stream with same client_message_id & same model
	// MUST allocate a fresh conversation instead of appending into the old conversation!
	require.NoError(t, db.Delete(&WorkspaceMessage{}, "id = ?", activeMsgs[0].ID).Error)
	freshRec := performJSONRequest(t, engine, http.MethodPost, "/api/mowan/workspace/conversations/stream", map[string]any{
		"model_name":        "gpt-4o",
		"prompt":            "Brand new conversation",
		"client_message_id": activeKey,
	})
	require.Equal(t, http.StatusOK, freshRec.Code)
	assert.NotContains(t, freshRec.Body.String(), activeConvID, "atomic create must allocate a fresh conversation when original turn was deleted")
	assert.Equal(t, int32(2), execCalls.Load())

	// 6. Cancel during BeforePromptBuild (even if hook swallows error and returns nil) must abort without invoking executor & clear tokens!
	chatHooksMu.Lock()
	prevHooks := append([]ChatExecutionHooks(nil), chatHooks...)
	chatHooks = nil
	chatHooksMu.Unlock()
	t.Cleanup(func() {
		chatHooksMu.Lock()
		chatHooks = prevHooks
		chatHooksMu.Unlock()
	})
	RegisterChatExecutionHooks(ChatExecutionHooks{
		Name: "test-cancel-before-prompt-build",
		BeforePromptBuild: func(ctx context.Context, hctx *ChatHookContext) error {
			cancelActiveRun(hctx.AssistantMessage.ID, hctx.UserID)
			return nil
		},
	})
	callsBeforeHook := execCalls.Load()
	hookCancelRec := performJSONRequest(t, engine, http.MethodPost, "/api/mowan/workspace/conversations/stream", map[string]any{
		"model_name":        "gpt-4o",
		"prompt":            "Stop during BeforePromptBuild",
		"client_message_id": "hook-cancel-001",
	})
	require.Equal(t, http.StatusOK, hookCancelRec.Code)
	assert.Contains(t, hookCancelRec.Body.String(), "event: interrupted")
	assert.Equal(t, callsBeforeHook, execCalls.Load(), "canceled BeforePromptBuild must not enter upstream executor")
	hookCancelConvID := deriveDeterministicConversationID(user.Id, "hook-cancel-001")
	hookMsgs, err := ListConversationMessages(context.Background(), db, user.Id, hookCancelConvID)
	require.NoError(t, err)
	require.Len(t, hookMsgs, 2)
	assert.Equal(t, "interrupted", hookMsgs[1].Status)
	assert.Equal(t, 0, hookMsgs[1].PromptTokens)
	assert.Equal(t, 0, hookMsgs[1].TotalTokens)

	// 7. Pre-upstream failure (executor nil) clears estimated PromptTokens so prompt_tokens & total_tokens stay 0.
	chatHooksMu.Lock()
	chatHooks = nil
	chatHooksMu.Unlock()
	SetChatRelayExecutor(nil)
	errRec := performJSONRequest(t, engine, http.MethodPost, "/api/mowan/workspace/conversations/stream", map[string]any{
		"model_name":        "gpt-4o",
		"prompt":            "Trigger missing executor error",
		"client_message_id": "pre-upstream-err-001",
	})
	require.Equal(t, http.StatusOK, errRec.Code)
	assert.Contains(t, errRec.Body.String(), "event: error")
	errConvID := deriveDeterministicConversationID(user.Id, "pre-upstream-err-001")
	errMsgs, err := ListConversationMessages(context.Background(), db, user.Id, errConvID)
	require.NoError(t, err)
	require.Len(t, errMsgs, 2)
	assert.Equal(t, "error", errMsgs[1].Status)
	assert.Equal(t, 0, errMsgs[1].PromptTokens)
	assert.Equal(t, 0, errMsgs[1].TotalTokens)
}

func TestCompareColumnStreamDeferredRoutingAndUnauthorizedRejection(t *testing.T) {
	db := setupWorkspaceTestEnv(t)
	user := seedChatTestUserAndModels(t, db)
	engine := newTestChatAssetsEngine(user.Id, user.Role)

	prevExec := getChatRelayExecutor()
	SetChatRelayExecutor(func(ctx context.Context, req InternalChatRelayRequest) (*InternalChatRelayResult, error) {
		require.NotEmpty(t, req.RoutingStrategy, "deferred routing must resolve before upstream relay")
		_ = req.OnRawSSELine([]byte(`{"choices":[{"delta":{"content":"Compared answer"}}]}`))
		return &InternalChatRelayResult{ChannelID: 1, ChannelName: "Primary"}, nil
	})
	t.Cleanup(func() { SetChatRelayExecutor(prevExec) })

	// 1. Unauthorized model is rejected synchronously with HTTP 400 before SSE headers.
	badRec := performJSONRequest(t, engine, http.MethodPost, "/api/mowan/workspace/compare/column/stream", map[string]any{
		"model_name":   "nonexistent-chat-model",
		"column_index": 0,
		"prompt":       "Hello",
	})
	require.Equal(t, http.StatusBadRequest, badRec.Code)

	// 2. Permitted chat model flushes column_started, resolves routing inside column, and streams content.
	okRec := performJSONRequest(t, engine, http.MethodPost, "/api/mowan/workspace/compare/column/stream", map[string]any{
		"model_name":   "gpt-4o",
		"column_index": 1,
		"prompt":       "Compare hello",
	})
	require.Equal(t, http.StatusOK, okRec.Code)
	body := okRec.Body.String()
	assert.Contains(t, body, "event: column_started")
	assert.Contains(t, body, `"delta":"Compared answer"`)
	assert.Contains(t, body, "event: done")
}

func TestCompareColumnMultiTurnAdvancedSettingsAndTelemetryW27(t *testing.T) {
	db := setupWorkspaceTestEnv(t)
	user := seedChatTestUserAndModels(t, db)
	engine := newTestChatAssetsEngine(user.Id, user.Role)
	// 1. Deep Research MUST still be rejected in multi-model compare mode (400)
	drRec := performJSONRequest(t, engine, http.MethodPost, "/api/mowan/workspace/compare/column/stream", map[string]any{
		"model_name":            "gpt-4o",
		"column_index":          0,
		"prompt":                "Research topic",
		"deep_research":         true,
		"use_advanced_settings": true,
	})
	assert.Equal(t, http.StatusBadRequest, drRec.Code)

	// 2. Multi-turn messages (with trailing duplicate prompt dedup) + <think> reasoning token estimation + done telemetry
	var capturedMsgs []map[string]any
	prevExec := getChatRelayExecutor()
	SetChatRelayExecutor(func(ctx context.Context, req InternalChatRelayRequest) (*InternalChatRelayResult, error) {
		var payload struct {
			Messages []map[string]any `json:"messages"`
		}
		require.NoError(t, common.Unmarshal(req.PayloadJSON, &payload))
		capturedMsgs = payload.Messages
		_ = req.OnRawSSELine([]byte(`{"choices":[{"delta":{"content":"<think>step one reasoning</think>Final compare answer"}}]}`))
		return &InternalChatRelayResult{
			ChannelID:        501,
			ChannelName:      "Primary Chat Channel",
			PromptTokens:     42,
			CompletionTokens: 18,
			TotalTokens:      60,
			QuotaCost:        99,
		}, nil
	})
	t.Cleanup(func() { SetChatRelayExecutor(prevExec) })

	mtRec := performJSONRequest(t, engine, http.MethodPost, "/api/mowan/workspace/compare/column/stream", map[string]any{
		"model_name":   "gpt-4o",
		"column_index": 1,
		"prompt":       "Follow-up question",
		"messages": []map[string]any{
			{"role": "user", "content": "First question"},
			{"role": "assistant", "content": "First answer"},
			{"role": "user", "content": "Follow-up question"},
		},
	})
	require.Equal(t, http.StatusOK, mtRec.Code, mtRec.Body.String())
	require.Len(t, capturedMsgs, 4, "runtime identity system prompt + deduplicated multi-turn messages")
	assert.Equal(t, "system", capturedMsgs[0]["role"])
	assert.Contains(t, capturedMsgs[0]["content"], RuntimeIdentityPrefix)
	assert.Contains(t, capturedMsgs[0]["content"], `"gpt-4o"`)
	assert.Equal(t, "First question", capturedMsgs[1]["content"])
	assert.Equal(t, "First answer", capturedMsgs[2]["content"])
	assert.Equal(t, "Follow-up question", capturedMsgs[3]["content"])

	body := mtRec.Body.String()
	assert.Contains(t, body, "event: usage")
	assert.Contains(t, body, "event: done")
	assert.Contains(t, body, `"latency_ms":`)
	assert.Contains(t, body, `"reasoning_tokens":`)
	assert.Contains(t, body, `"channel_name":"Primary Chat Channel"`)

	// 3. use_advanced_settings=true executes registered hooks with multi_model=true and streams artifacts
	chatHooksMu.Lock()
	prevHooks := append([]ChatExecutionHooks(nil), chatHooks...)
	chatHooks = nil
	chatHooksMu.Unlock()
	t.Cleanup(func() {
		chatHooksMu.Lock()
		chatHooks = prevHooks
		chatHooksMu.Unlock()
	})

	var sawMultiModel bool
	var sawHistoryCount int
	RegisterChatExecutionHooks(ChatExecutionHooks{
		Name: "test-compare-advanced-settings",
		BeforePromptBuild: func(ctx context.Context, hctx *ChatHookContext) error {
			sawMultiModel, _ = hctx.ExtraParams["multi_model"].(bool)
			sawHistoryCount = len(hctx.HistoryMessages)
			hctx.ExtraParams["_agentkit_max_submit_tokens"] = 250_000
			hctx.ExtraParams["_agentkit_failover_retries"] = 2
			return nil
		},
		CustomStreamExecutor: func(ctx context.Context, hctx *ChatHookContext, emit func(ChatSSEEvent) error) (*ChatHookResult, bool, error) {
			_ = emit(ChatSSEEvent{Event: "content_delta", Data: map[string]any{"delta": "Chart ready"}})
			_ = emit(ChatSSEEvent{Event: "artifact", Data: map[string]any{"id": "art_1", "kind": "vchart", "title": "Revenue"}})
			return &ChatHookResult{
				Content:          "Chart ready",
				ReasoningContent: "Analyzed revenue data",
				PromptTokens:     55,
				CompletionTokens: 25,
				ReasoningTokens:  12,
				TotalTokens:      80,
				QuotaCost:        120,
				ChannelID:        77,
				ChannelName:      "Compare Hook Channel",
				Status:           "complete",
				ExtraMeta: map[string]any{
					"artifacts": []map[string]any{{"id": "art_1", "kind": "vchart", "title": "Revenue"}},
				},
			}, true, nil
		},
	})

	advRec := performJSONRequest(t, engine, http.MethodPost, "/api/mowan/workspace/compare/column/stream", map[string]any{
		"model_name":            "gpt-4o",
		"column_index":          0,
		"prompt":                "Plot Q1 revenue",
		"use_advanced_settings": true,
		"messages": []map[string]any{
			{"role": "user", "content": "Prior context"},
			{"role": "assistant", "content": "Noted"},
		},
	})
	require.Equal(t, http.StatusOK, advRec.Code, advRec.Body.String())
	assert.True(t, sawMultiModel, "compare mode MUST pass multi_model=true to disable deep_research")
	assert.Equal(t, 2, sawHistoryCount)
	advBody := advRec.Body.String()
	assert.Contains(t, advBody, "event: artifact")
	assert.Contains(t, advBody, `"reasoning_tokens":12`)
	assert.Contains(t, advBody, `"channel_name":"Compare Hook Channel"`)
}
