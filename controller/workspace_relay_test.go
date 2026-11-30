package controller

import (
	"context"
	"encoding/binary"
	"io"
	"net/http"
	"net/http/httptest"
	"sync"
	"sync/atomic"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/i18n"
	"github.com/QuantumNous/new-api/internal/mowan/agentkit"
	"github.com/QuantumNous/new-api/internal/mowan/workspace"
	"github.com/QuantumNous/new-api/model"
	relayconstant "github.com/QuantumNous/new-api/relay/constant"
	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting"
	"github.com/QuantumNous/new-api/setting/ratio_setting"
	"github.com/QuantumNous/new-api/setting/system_setting"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func makeTestWAVClip() []byte {
	buf := make([]byte, 44+160)
	copy(buf[0:4], "RIFF")
	binary.LittleEndian.PutUint32(buf[4:8], uint32(len(buf)-8))
	copy(buf[8:12], "WAVE")
	copy(buf[12:16], "fmt ")
	binary.LittleEndian.PutUint32(buf[16:20], 16)
	binary.LittleEndian.PutUint16(buf[20:22], 1)
	binary.LittleEndian.PutUint16(buf[22:24], 1)
	binary.LittleEndian.PutUint32(buf[24:28], 16000)
	binary.LittleEndian.PutUint32(buf[28:32], 32000)
	binary.LittleEndian.PutUint16(buf[32:34], 2)
	binary.LittleEndian.PutUint16(buf[34:36], 16)
	copy(buf[36:40], "data")
	binary.LittleEndian.PutUint32(buf[40:44], 160)
	return buf
}

// TestExecuteWorkspaceAudioTranscribeRealDistributeAndRelay verifies A7-CRITICAL-1 without mocks:
// executeWorkspaceAudioTranscribe dispatches to /v1/audio/transcriptions through real
// middleware.Distribute() + Relay(c, types.RelayFormatOpenAIAudio) against a live httptest.Server.
func TestExecuteWorkspaceAudioTranscribeRealDistributeAndRelay(t *testing.T) {
	require.Equal(t, relayconstant.RelayModeAudioTranscription, relayconstant.Path2RelayMode("/v1/audio/transcriptions"))

	require.NoError(t, i18n.Init())
	db := modelManagementDB(t, "sqlite", "")
	require.NoError(t, db.AutoMigrate(
		&model.Option{},
		&model.Token{},
		&model.Log{},
		&model.QuotaData{},
		&model.UserSubscription{},
		&model.SubscriptionPlan{},
		&model.SubscriptionPreConsumeRecord{},
	))
	prevLogDB := model.LOG_DB
	model.LOG_DB = db
	previousGroups := setting.UserUsableGroups2JSONString()
	previousModelRatios := ratio_setting.ModelRatio2JSONString()
	previousGroupRatios := ratio_setting.GroupRatio2JSONString()
	fetchSettings := system_setting.GetFetchSetting()
	previousFetchSettings := *fetchSettings
	fetchSettings.AllowPrivateIp = true
	fetchSettings.AllowedPorts = []string{"1-65535"}
	t.Cleanup(func() {
		model.LOG_DB = prevLogDB
		*fetchSettings = previousFetchSettings
		_ = setting.UpdateUserUsableGroupsByJSONString(previousGroups)
		_ = ratio_setting.UpdateModelRatioByJSONString(previousModelRatios)
		_ = ratio_setting.UpdateGroupRatioByJSONString(previousGroupRatios)
		service.InitHttpClient()
	})
	service.InitHttpClient()
	require.NoError(t, setting.UpdateUserUsableGroupsByJSONString(`{"default":"Default"}`))
	require.NoError(t, ratio_setting.UpdateGroupRatioByJSONString(`{"default":1}`))
	require.NoError(t, ratio_setting.UpdateModelRatioByJSONString(`{"whisper-1":15,"gpt-4o-mini-transcribe":15}`))

	var (
		mu             sync.Mutex
		gotPath        string
		gotContentType string
		gotModel       string
		gotLanguage    string
		gotFileName    string
		gotFileBytes   []byte
	)
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		require.NoError(t, r.ParseMultipartForm(10<<20))
		f, hdr, err := r.FormFile("file")
		require.NoError(t, err)
		defer f.Close()
		raw, readErr := io.ReadAll(f)
		require.NoError(t, readErr)

		mu.Lock()
		gotPath = r.URL.Path
		gotContentType = r.Header.Get("Content-Type")
		gotModel = r.FormValue("model")
		gotLanguage = r.FormValue("language")
		gotFileName = hdr.Filename
		gotFileBytes = raw
		mu.Unlock()

		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = io.WriteString(w, `{"text":"Hello from real Whisper relay"}`)
	}))
	defer upstream.Close()

	user := model.User{
		Id:       771,
		Username: "stt_real_user",
		AffCode:  "STT771",
		Group:    "default",
		Status:   common.UserStatusEnabled,
		Role:     common.RoleCommonUser,
		Quota:    1000000,
	}
	require.NoError(t, db.Create(&user).Error)

	baseURL := upstream.URL
	ch := model.Channel{
		Id:       901,
		Name:     "local-whisper-upstream",
		Type:     constant.ChannelTypeOpenAI,
		Key:      "sk-test-whisper",
		BaseURL:  &baseURL,
		Status:   common.ChannelStatusEnabled,
		Models:   "whisper-1,gpt-4o-mini-transcribe",
		Group:    "default",
		Priority: common.GetPointer(int64(10)),
		Weight:   common.GetPointer(uint(1)),
	}
	require.NoError(t, db.Create(&ch).Error)
	require.NoError(t, ch.AddAbilities(db))
	model.InitChannelCache()

	wav := makeTestWAVClip()
	res, err := executeWorkspaceAudioTranscribe(context.Background(), workspace.InternalAudioTranscribeRequest{
		UserID:      user.Id,
		ModelName:   "gpt-4o-mini-transcribe",
		Filename:    "voice.wav",
		ContentType: "audio/wav",
		AudioBytes:  wav,
		Language:    "en",
	})
	require.NoError(t, err)
	require.NotNil(t, res)

	assert.Equal(t, "Hello from real Whisper relay", res.Text)
	assert.Equal(t, ch.Id, res.ChannelID)
	assert.Equal(t, ch.Name, res.ChannelName)

	mu.Lock()
	defer mu.Unlock()
	assert.Equal(t, "/v1/audio/transcriptions", gotPath)
	assert.Contains(t, gotContentType, "multipart/form-data")
	assert.Equal(t, "gpt-4o-mini-transcribe", gotModel)
	assert.Equal(t, "en", gotLanguage)
	assert.Equal(t, "voice.wav", gotFileName)
	assert.Equal(t, wav, gotFileBytes)
}

func TestResolveWorkspaceRelayEndpoint_FourProtocols(t *testing.T) {
	route, uri, format, hdrs := resolveWorkspaceRelayEndpoint(workspace.ChatProtocolClaudeMessages, "claude-sonnet-4-6")
	assert.Equal(t, "/v1/messages", route)
	assert.Equal(t, "/v1/messages", uri)
	assert.Equal(t, types.RelayFormat(types.RelayFormatClaude), format)
	assert.Equal(t, "2023-06-01", hdrs["anthropic-version"])

	route, uri, format, hdrs = resolveWorkspaceRelayEndpoint(workspace.ChatProtocolOpenAIResponses, "gpt-5.6-sol")
	assert.Equal(t, "/v1/responses", route)
	assert.Equal(t, "/v1/responses", uri)
	assert.Equal(t, types.RelayFormat(types.RelayFormatOpenAIResponses), format)
	assert.Empty(t, hdrs)

	route, uri, format, hdrs = resolveWorkspaceRelayEndpoint(workspace.ChatProtocolGeminiNative, "gemini-2.5-pro")
	assert.Equal(t, "/v1beta/models/*path", route)
	assert.Equal(t, "/v1beta/models/gemini-2.5-pro:streamGenerateContent?alt=sse", uri)
	assert.Equal(t, types.RelayFormat(types.RelayFormatGemini), format)
	assert.Empty(t, hdrs)

	route, uri, format, hdrs = resolveWorkspaceRelayEndpoint(workspace.ChatProtocolOpenAIChat, "DeepSeek-V4.1-Flash")
	assert.Equal(t, "/v1/chat/completions", route)
	assert.Equal(t, "/v1/chat/completions", uri)
	assert.Equal(t, types.RelayFormat(types.RelayFormatOpenAI), format)
	assert.Empty(t, hdrs)
}

// TestExecuteWorkspaceChatRelay_FailoverStickyAffinityManualPinAndCacheTokens verifies real
// end-to-end workspace chat relay behavior with local httptest upstreams:
// 1. Even when global common.RetryTimes == 0, workspace FailoverRetries=2 fails over from broken 503 channel to healthy channel.
// 2. Settled prompt cache read tokens are returned read-only in InternalChatRelayResult.CacheReadTokens.
// 3. Second request with same SessionKey reuses the healthy channel via prefer affinity (broken channel is NOT hit again).
// 4. Manual channel lock on broken channel performs 0 failover retries.
// 5. SQLite existing-table upgrade + repeat AutoMigrate preserves default failover_retries = -1.
func TestExecuteWorkspaceChatRelay_FailoverStickyAffinityManualPinAndCacheTokens(t *testing.T) {
	require.NoError(t, i18n.Init())
	db := modelManagementDB(t, "sqlite", "")
	require.NoError(t, db.AutoMigrate(
		&model.Option{},
		&model.Token{},
		&model.TokenRouting{},
		&model.Log{},
		&model.QuotaData{},
		&model.UserSubscription{},
		&model.SubscriptionPlan{},
		&model.SubscriptionPreConsumeRecord{},
	))
	require.NoError(t, model.MigrateRoutingMetrics(db))

	// Verify SQLite existing-table upgrade (pre-Plan-B table lacking failover_retries)
	// and idempotent repeat startup migration preserve default failover_retries = -1.
	require.NoError(t, agentkit.Migrate(db))
	seedRow := agentkit.DefaultUserAdvancedSettings(772)
	require.NoError(t, db.Create(&seedRow).Error)
	require.NoError(t, db.Exec(`ALTER TABLE mowan_user_advanced_settings DROP COLUMN failover_retries`).Error)
	require.NoError(t, agentkit.Migrate(db))
	require.NoError(t, agentkit.Migrate(db)) // idempotent repeat start
	var migrated agentkit.UserAdvancedSettings
	require.NoError(t, db.Where("user_id = ?", 772).First(&migrated).Error)
	assert.Equal(t, agentkit.FailoverRetriesFollowDefault, migrated.FailoverRetries)

	prevLogDB := model.LOG_DB
	prevRetryTimes := common.RetryTimes
	prevMemCache := common.MemoryCacheEnabled
	prevStreamingTimeout := constant.StreamingTimeout
	model.LOG_DB = db
	common.RetryTimes = 0 // Global external API retry is 0; workspace failover must work independently!
	common.MemoryCacheEnabled = true
	constant.StreamingTimeout = 30
	previousGroups := setting.UserUsableGroups2JSONString()
	previousModelRatios := ratio_setting.ModelRatio2JSONString()
	previousGroupRatios := ratio_setting.GroupRatio2JSONString()
	fetchSettings := system_setting.GetFetchSetting()
	previousFetchSettings := *fetchSettings
	fetchSettings.AllowPrivateIp = true
	fetchSettings.AllowedPorts = []string{"1-65535"}
	t.Cleanup(func() {
		model.LOG_DB = prevLogDB
		common.RetryTimes = prevRetryTimes
		common.MemoryCacheEnabled = prevMemCache
		constant.StreamingTimeout = prevStreamingTimeout
		*fetchSettings = previousFetchSettings
		_ = setting.UpdateUserUsableGroupsByJSONString(previousGroups)
		_ = ratio_setting.UpdateModelRatioByJSONString(previousModelRatios)
		_ = ratio_setting.UpdateGroupRatioByJSONString(previousGroupRatios)
		service.InitHttpClient()
	})
	service.InitHttpClient()
	require.NoError(t, setting.UpdateUserUsableGroupsByJSONString(`{"default":"Default","backup":"Backup"}`))
	require.NoError(t, ratio_setting.UpdateGroupRatioByJSONString(`{"default":0.5,"backup":2}`))
	require.NoError(t, ratio_setting.UpdateModelRatioByJSONString(`{"deepseek-chat":1}`))

	var brokenHits atomic.Int32
	brokenUpstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		brokenHits.Add(1)
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusServiceUnavailable)
		_, _ = io.WriteString(w, `{"error":{"message":"broken channel 503","type":"server_error"}}`)
	}))
	defer brokenUpstream.Close()

	var healthyHits atomic.Int32
	healthyUpstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		healthyHits.Add(1)
		w.Header().Set("Content-Type", "text/event-stream")
		w.WriteHeader(http.StatusOK)
		_, _ = io.WriteString(w, "data: {\"id\":\"chatcmpl-1\",\"object\":\"chat.completion.chunk\",\"model\":\"deepseek-chat\",\"choices\":[{\"index\":0,\"delta\":{\"role\":\"assistant\",\"content\":\"hello cached\"},\"finish_reason\":null}]}\n\n")
		_, _ = io.WriteString(w, "data: {\"id\":\"chatcmpl-1\",\"object\":\"chat.completion.chunk\",\"model\":\"deepseek-chat\",\"choices\":[{\"index\":0,\"delta\":{},\"finish_reason\":\"stop\"}],\"usage\":{\"prompt_tokens\":1000,\"completion_tokens\":20,\"total_tokens\":1020,\"prompt_tokens_details\":{\"cached_tokens\":800}}}\n\n")
		_, _ = io.WriteString(w, "data: [DONE]\n\n")
	}))
	defer healthyUpstream.Close()

	user := model.User{
		Id:       772,
		Username: "ws_failover_user",
		AffCode:  "WSF772",
		Group:    "default",
		Status:   common.UserStatusEnabled,
		Role:     common.RoleCommonUser,
		Quota:    1000000,
	}
	require.NoError(t, db.Create(&user).Error)

	brokenURL := brokenUpstream.URL
	healthyURL := healthyUpstream.URL
	chBroken := model.Channel{
		Id:       911,
		Name:     "broken-deepseek",
		Type:     constant.ChannelTypeOpenAI,
		Key:      "sk-broken",
		BaseURL:  &brokenURL,
		Status:   common.ChannelStatusEnabled,
		Models:   "deepseek-chat",
		Group:    "default",
		Priority: common.GetPointer(int64(100)),
		Weight:   common.GetPointer(uint(10)),
	}
	chHealthy := model.Channel{
		Id:       912,
		Name:     "healthy-deepseek",
		Type:     constant.ChannelTypeOpenAI,
		Key:      "sk-healthy",
		BaseURL:  &healthyURL,
		Status:   common.ChannelStatusEnabled,
		Models:   "deepseek-chat",
		Group:    "backup",
		Priority: common.GetPointer(int64(10)),
		Weight:   common.GetPointer(uint(1)),
	}
	require.NoError(t, db.Create(&chBroken).Error)
	require.NoError(t, chBroken.AddAbilities(db))
	require.NoError(t, db.Create(&chHealthy).Error)
	require.NoError(t, chHealthy.AddAbilities(db))
	model.InitChannelCache()

	payload := []byte(`{"model":"deepseek-chat","stream":true,"stream_options":{"include_usage":true},"messages":[{"role":"user","content":"hi"}]}`)
	retries := 2
	sessionKey := "conv:ws_sticky_e2e_1"

	// Round 1: price strategy picks cheaper "default" group (broken 503) first -> automatically fails over to "backup" group (healthy 200)
	var sseCount1 int
	res1, err := executeWorkspaceChatRelay(context.Background(), workspace.InternalChatRelayRequest{
		UserID:          user.Id,
		ModelName:       "deepseek-chat",
		Protocol:        workspace.ChatProtocolOpenAIChat,
		RoutingStrategy: "price",
		OrderedGroups:   []string{"default", "backup"},
		SessionKey:      sessionKey,
		FailoverRetries: &retries,
		PayloadJSON:     payload,
		OnRawSSELine: func(_ []byte) error {
			sseCount1++
			return nil
		},
	})
	require.NoError(t, err)
	require.NotNil(t, res1)
	assert.Equal(t, chHealthy.Id, res1.ChannelID, "must fail over to healthy channel")
	assert.Equal(t, "healthy-deepseek", res1.ChannelName)
	assert.Equal(t, 800, res1.CacheReadTokens, "must expose settled cache_read_tokens read-only")
	assert.Equal(t, 1020, res1.TotalTokens, "OpenAI prompt_tokens already includes cached_tokens; total_tokens must not double-count")
	assert.GreaterOrEqual(t, sseCount1, 2)
	brokenAfterRound1 := brokenHits.Load()
	assert.GreaterOrEqual(t, brokenAfterRound1, int32(1))
	assert.Equal(t, int32(1), healthyHits.Load())

	// Round 2: same SessionKey sticks directly to healthy channel via prefer affinity (zero hit on broken channel!)
	res2, err := executeWorkspaceChatRelay(context.Background(), workspace.InternalChatRelayRequest{
		UserID:          user.Id,
		ModelName:       "deepseek-chat",
		Protocol:        workspace.ChatProtocolOpenAIChat,
		RoutingStrategy: "price",
		OrderedGroups:   []string{"default", "backup"},
		SessionKey:      sessionKey,
		FailoverRetries: &retries,
		PayloadJSON:     payload,
	})
	require.NoError(t, err)
	require.NotNil(t, res2)
	assert.Equal(t, chHealthy.Id, res2.ChannelID, "second turn must stick to healthy channel")
	assert.Equal(t, brokenAfterRound1, brokenHits.Load(), "sticky prefer affinity must NOT re-hit broken channel")
	assert.Equal(t, int32(2), healthyHits.Load())

	// Round 3: Manual channel pin on broken channel -> strict 0 retry, must NOT fail over to healthy channel
	manualID := chBroken.Id
	res3, err3 := executeWorkspaceChatRelay(context.Background(), workspace.InternalChatRelayRequest{
		UserID:          user.Id,
		ModelName:       "deepseek-chat",
		Protocol:        workspace.ChatProtocolOpenAIChat,
		RoutingStrategy: "manual",
		ManualChannelID: &manualID,
		OrderedGroups:   []string{"default", "backup"},
		SessionKey:      sessionKey,
		FailoverRetries: &retries, // must be ignored under manual pin!
		PayloadJSON:     payload,
	})
	require.Error(t, err3)
	require.NotNil(t, res3)
	assert.Equal(t, int32(2), healthyHits.Load(), "manual channel pin must NEVER fail over to another channel")
}

// TestExecuteWorkspaceChatRelay_ClaudeSettledTotalTokensIncludesCache verifies that for
// Anthropic/Claude native relay semantics (where input_tokens excludes cache_read and
// cache_creation tokens), mowan_settled_total_tokens surfaces the full processed token
// count (input + output + cache_read + cache_creation) without altering billing settlement.
func TestExecuteWorkspaceChatRelay_ClaudeSettledTotalTokensIncludesCache(t *testing.T) {
	require.NoError(t, i18n.Init())
	db := modelManagementDB(t, "sqlite", "")
	require.NoError(t, db.AutoMigrate(
		&model.Option{},
		&model.Token{},
		&model.TokenRouting{},
		&model.Log{},
		&model.QuotaData{},
		&model.UserSubscription{},
		&model.SubscriptionPlan{},
		&model.SubscriptionPreConsumeRecord{},
	))
	require.NoError(t, model.MigrateRoutingMetrics(db))

	prevLogDB := model.LOG_DB
	prevMemCache := common.MemoryCacheEnabled
	prevStreamingTimeout := constant.StreamingTimeout
	model.LOG_DB = db
	common.MemoryCacheEnabled = true
	constant.StreamingTimeout = 30
	previousGroups := setting.UserUsableGroups2JSONString()
	previousModelRatios := ratio_setting.ModelRatio2JSONString()
	previousGroupRatios := ratio_setting.GroupRatio2JSONString()
	fetchSettings := system_setting.GetFetchSetting()
	previousFetchSettings := *fetchSettings
	fetchSettings.AllowPrivateIp = true
	fetchSettings.AllowedPorts = []string{"1-65535"}
	t.Cleanup(func() {
		model.LOG_DB = prevLogDB
		common.MemoryCacheEnabled = prevMemCache
		constant.StreamingTimeout = prevStreamingTimeout
		*fetchSettings = previousFetchSettings
		_ = setting.UpdateUserUsableGroupsByJSONString(previousGroups)
		_ = ratio_setting.UpdateModelRatioByJSONString(previousModelRatios)
		_ = ratio_setting.UpdateGroupRatioByJSONString(previousGroupRatios)
		service.InitHttpClient()
	})
	service.InitHttpClient()
	require.NoError(t, setting.UpdateUserUsableGroupsByJSONString(`{"default":"Default"}`))
	require.NoError(t, ratio_setting.UpdateGroupRatioByJSONString(`{"default":1}`))
	require.NoError(t, ratio_setting.UpdateModelRatioByJSONString(`{"claude-opus-5":7.5}`))

	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		require.Equal(t, "/v1/messages", r.URL.Path)
		w.Header().Set("Content-Type", "text/event-stream")
		w.WriteHeader(http.StatusOK)
		_, _ = io.WriteString(w, "event: message_start\ndata: {\"type\":\"message_start\",\"message\":{\"id\":\"msg_claude_cache\",\"type\":\"message\",\"role\":\"assistant\",\"model\":\"claude-opus-5\",\"content\":[],\"usage\":{\"input_tokens\":18,\"cache_creation_input_tokens\":12000,\"cache_read_input_tokens\":95000,\"output_tokens\":10}}}\n\n")
		_, _ = io.WriteString(w, "event: content_block_start\ndata: {\"type\":\"content_block_start\",\"index\":0,\"content_block\":{\"type\":\"text\",\"text\":\"\"}}\n\n")
		_, _ = io.WriteString(w, "event: content_block_delta\ndata: {\"type\":\"content_block_delta\",\"index\":0,\"delta\":{\"type\":\"text_delta\",\"text\":\"cached reply\"}}\n\n")
		_, _ = io.WriteString(w, "event: content_block_stop\ndata: {\"type\":\"content_block_stop\",\"index\":0}\n\n")
		_, _ = io.WriteString(w, "event: message_delta\ndata: {\"type\":\"message_delta\",\"delta\":{\"stop_reason\":\"end_turn\"},\"usage\":{\"output_tokens\":2705}}\n\n")
		_, _ = io.WriteString(w, "event: message_stop\ndata: {\"type\":\"message_stop\"}\n\n")
	}))
	defer upstream.Close()

	user := model.User{
		Id:       773,
		Username: "ws_claude_cache_user",
		AffCode:  "WSC773",
		Group:    "default",
		Status:   common.UserStatusEnabled,
		Role:     common.RoleCommonUser,
		Quota:    5000000,
	}
	require.NoError(t, db.Create(&user).Error)

	baseURL := upstream.URL
	ch := model.Channel{
		Id:       913,
		Name:     "local-claude-upstream",
		Type:     constant.ChannelTypeAnthropic,
		Key:      "sk-ant-test",
		BaseURL:  &baseURL,
		Status:   common.ChannelStatusEnabled,
		Models:   "claude-opus-5",
		Group:    "default",
		Priority: common.GetPointer(int64(10)),
		Weight:   common.GetPointer(uint(1)),
	}
	require.NoError(t, db.Create(&ch).Error)
	require.NoError(t, ch.AddAbilities(db))
	model.InitChannelCache()

	payload := []byte(`{"model":"claude-opus-5","max_tokens":1024,"stream":true,"messages":[{"role":"user","content":"hi"}]}`)
	res, err := executeWorkspaceChatRelay(context.Background(), workspace.InternalChatRelayRequest{
		UserID:      user.Id,
		ModelName:   "claude-opus-5",
		Protocol:    workspace.ChatProtocolClaudeMessages,
		PayloadJSON: payload,
	})
	require.NoError(t, err)
	require.NotNil(t, res)
	assert.Equal(t, 18, res.PromptTokens)
	assert.Equal(t, 2705, res.CompletionTokens)
	assert.Equal(t, 95000, res.CacheReadTokens)
	assert.Equal(t, 12000, res.CacheCreationTokens)
	assert.Equal(t, 18+2705+95000+12000, res.TotalTokens, "Claude workspace total_tokens must include cache_read and cache_creation tokens")
	assert.Greater(t, res.QuotaCost, int64(0), "billing settlement must remain intact")
}
