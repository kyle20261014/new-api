package workspace

import (
	"context"
	"encoding/json"
	"errors"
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
