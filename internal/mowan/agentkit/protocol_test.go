package agentkit

import (
	"context"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/cloudwego/eino/schema"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestResolveChatProtocol_FourProtocolMatrix(t *testing.T) {
	cases := []struct {
		model string
		want  string
	}{
		// Claude -> /v1/messages
		{"claude-sonnet-4-6", ChatProtocolClaudeMessages},
		{"claude-opus-4-7", ChatProtocolClaudeMessages},
		{"anthropic/claude-haiku-4-5", ChatProtocolClaudeMessages},
		{"CLAUDE-SONNET-5", ChatProtocolClaudeMessages},

		// OpenAI modern chat/reasoning -> /v1/responses
		{"gpt-4o", ChatProtocolOpenAIResponses},
		{"gpt-4o-mini", ChatProtocolOpenAIResponses},
		{"gpt-4.1", ChatProtocolOpenAIResponses},
		{"gpt-5.4", ChatProtocolOpenAIResponses},
		{"gpt-5.6-sol", ChatProtocolOpenAIResponses},
		{"gpt-6.1-sol", ChatProtocolOpenAIResponses},
		{"openai/gpt-5.5", ChatProtocolOpenAIResponses},
		{"o1", ChatProtocolOpenAIResponses},
		{"o3-mini", ChatProtocolOpenAIResponses},
		{"o4-mini", ChatProtocolOpenAIResponses},
		{"codex-mini-latest", ChatProtocolOpenAIResponses},
		{"gpt-5.3-codex", ChatProtocolOpenAIResponses},

		// Gemini -> /v1beta/models/*
		{"gemini-2.5-pro", ChatProtocolGeminiNative},
		{"gemini-2.5-flash", ChatProtocolGeminiNative},
		{"google/gemini-3-pro", ChatProtocolGeminiNative},
		{"GEMINI-2.0-FLASH", ChatProtocolGeminiNative},

		// OpenAI Chat Completions fallback (DeepSeek/Qwen/Kimi/GLM/MiniMax/legacy/OSS/non-chat)
		{"DeepSeek-V4.1-Flash", ChatProtocolOpenAIChat},
		{"deepseek-v4-pro-ga-260813", ChatProtocolOpenAIChat},
		{"qwen3.8-max", ChatProtocolOpenAIChat},
		{"kimi-k3", ChatProtocolOpenAIChat},
		{"glm-5.3", ChatProtocolOpenAIChat},
		{"minimax-m3", ChatProtocolOpenAIChat},
		{"gpt-3.5-turbo", ChatProtocolOpenAIChat},
		{"gpt-4", ChatProtocolOpenAIChat},
		{"gpt-4-turbo", ChatProtocolOpenAIChat},
		{"gpt-oss-120b", ChatProtocolOpenAIChat},
		{"gpt-image-2.5-flare", ChatProtocolOpenAIChat},
		{"gemini-embedding-001", ChatProtocolOpenAIChat},
		{"", ChatProtocolOpenAIChat},
	}

	for _, tc := range cases {
		assert.Equal(t, tc.want, ResolveChatProtocol(tc.model), "model=%q", tc.model)
	}
}

func TestClaudeProtocol_CacheBreakpointsAndThinkingSignatureRoundTrip(t *testing.T) {
	tools := []*schema.ToolInfo{
		{
			Name: "web_search",
			Desc: "Search web",
			ParamsOneOf: schema.NewParamsOneOfByParams(map[string]*schema.ParameterInfo{
				"query": {Type: schema.String, Required: true},
			}),
		},
		{
			Name: "generate_document",
			Desc: "Generate PPTX",
			ParamsOneOf: schema.NewParamsOneOfByParams(map[string]*schema.ParameterInfo{
				"format": {Type: schema.String, Required: true},
			}),
		},
	}

	sysMsg := &schema.Message{
		Role:    schema.System,
		Content: "Static workspace rules\n\n[Recalled Long-Term Memory]\n- User prefers concise Chinese.",
		Extra: map[string]any{
			extraKeyStaticSystem:  "Static workspace rules",
			extraKeyDynamicSystem: "[Recalled Long-Term Memory]\n- User prefers concise Chinese.",
		},
	}

	// Simulate Round 1 streaming response from Anthropic /v1/messages with thinking + signature + redacted_thinking + tool_use.
	var round1Calls []InternalToolChatRelayRequest
	var callNum int
	gw := NewGatewayChatModel(GatewayChatModelConfig{
		UserID:         42,
		ConversationID: "conv_claude_1",
		ModelName:      "claude-sonnet-4-6",
		RelayFunc: func(_ context.Context, req InternalToolChatRelayRequest) (*InternalToolChatRelayResult, error) {
			callNum++
			round1Calls = append(round1Calls, req)
			if callNum == 1 {
				events := []string{
					`{"type":"message_start","message":{"usage":{"input_tokens":120,"cache_creation_input_tokens":2000,"cache_read_input_tokens":0,"output_tokens":1}}}`,
					`{"type":"content_block_start","index":0,"content_block":{"type":"thinking","thinking":""}}`,
					`{"type":"content_block_delta","index":0,"delta":{"type":"thinking_delta","thinking":"Plan PPTX slides first."}}`,
					`{"type":"content_block_delta","index":0,"delta":{"type":"signature_delta","signature":"sig_abc_123"}}`,
					`{"type":"content_block_stop","index":0}`,
					`{"type":"content_block_start","index":1,"content_block":{"type":"redacted_thinking","data":"enc_redacted_blob"}}`,
					`{"type":"content_block_stop","index":1}`,
					`{"type":"content_block_start","index":2,"content_block":{"type":"tool_use","id":"toolu_01","name":"generate_document","input":{}}}`,
					`{"type":"content_block_delta","index":2,"delta":{"type":"input_json_delta","partial_json":"{\"format\":\"pptx\"}"}}`,
					`{"type":"content_block_stop","index":2}`,
					`{"type":"message_delta","delta":{"stop_reason":"tool_use"},"usage":{"output_tokens":45}}`,
					`{"type":"message_stop"}`,
				}
				for _, ev := range events {
					require.NoError(t, req.OnRawSSELine([]byte(ev)))
				}
				return &InternalToolChatRelayResult{
					ChannelID:           14,
					ChannelName:         "Anthropic",
					PromptTokens:        120,
					CompletionTokens:    45,
					CacheCreationTokens: 2000,
					TotalTokens:         2165,
					QuotaCost:           500,
				}, nil
			}
			// Round 2: verify cache read hit & final answer
			events := []string{
				`{"type":"message_start","message":{"usage":{"input_tokens":80,"cache_read_input_tokens":2120,"cache_creation_input_tokens":0,"output_tokens":1}}}`,
				`{"type":"content_block_start","index":0,"content_block":{"type":"text","text":""}}`,
				`{"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"PPTX spec retrieved and deck created."}}`,
				`{"type":"content_block_stop","index":0}`,
				`{"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":18}}`,
				`{"type":"message_stop"}`,
			}
			for _, ev := range events {
				require.NoError(t, req.OnRawSSELine([]byte(ev)))
			}
			return &InternalToolChatRelayResult{
				ChannelID:        14,
				ChannelName:      "Anthropic",
				PromptTokens:     80,
				CompletionTokens: 18,
				CacheReadTokens:  2120,
				TotalTokens:      2218,
				QuotaCost:        120,
			}, nil
		},
	})
	bound, err := gw.WithTools(tools)
	require.NoError(t, err)

	// Round 1
	msg1, err := bound.Generate(context.Background(), []*schema.Message{
		sysMsg,
		{Role: schema.User, Content: "Make a 3-slide PPT"},
	})
	require.NoError(t, err)
	assert.Equal(t, "Plan PPTX slides first.", msg1.ReasoningContent)
	require.Len(t, msg1.ToolCalls, 1)
	assert.Equal(t, "toolu_01", msg1.ToolCalls[0].ID)
	assert.Equal(t, "generate_document", msg1.ToolCalls[0].Function.Name)
	assert.Equal(t, `{"format":"pptx"}`, msg1.ToolCalls[0].Function.Arguments)

	// Verify Round 1 wire payload: protocol, headers, metadata.user_id, <= 3 ephemeral breakpoints, static/dynamic split
	require.Len(t, round1Calls, 1)
	assert.Equal(t, ChatProtocolClaudeMessages, round1Calls[0].Protocol)
	assert.Equal(t, "conv:conv_claude_1", round1Calls[0].SessionKey)
	assert.Equal(t, "2023-06-01", round1Calls[0].Headers["anthropic-version"])

	var wire1 map[string]any
	require.NoError(t, common.Unmarshal(round1Calls[0].PayloadJSON, &wire1))
	meta1, _ := wire1["metadata"].(map[string]any)
	assert.NotEmpty(t, meta1["user_id"])

	// Static system has cache_control, dynamic memory NOT inside static system!
	sysArr, ok := wire1["system"].([]any)
	require.True(t, ok)
	require.Len(t, sysArr, 1)
	sysBlock := sysArr[0].(map[string]any)
	assert.Equal(t, "Static workspace rules", sysBlock["text"])
	assert.Equal(t, map[string]any{"type": "ephemeral"}, sysBlock["cache_control"])

	// Last tool has cache_control; first tool does not
	toolsArr := wire1["tools"].([]any)
	require.Len(t, toolsArr, 2)
	assert.Nil(t, toolsArr[0].(map[string]any)["cache_control"])
	assert.Equal(t, map[string]any{"type": "ephemeral"}, toolsArr[1].(map[string]any)["cache_control"])

	// Round 2: pass msg1 (with Extra thinking blocks) + tool result back into bound.Generate!
	msg2, err := bound.Generate(context.Background(), []*schema.Message{
		sysMsg,
		{Role: schema.User, Content: "Make a 3-slide PPT"},
		msg1,
		{Role: schema.Tool, ToolCallID: "toolu_01", ToolName: "generate_document", Content: `{"spec_loaded":true}`},
	})
	require.NoError(t, err)
	assert.Equal(t, "PPTX spec retrieved and deck created.", msg2.Content)

	// Verify Round 2 payload replays thinking (with signature) + redacted_thinking BEFORE tool_use, and places breakpoint on tool_result!
	var wire2 map[string]any
	require.NoError(t, common.Unmarshal(round1Calls[1].PayloadJSON, &wire2))
	msgs2 := wire2["messages"].([]any)
	require.Len(t, msgs2, 3) // user, assistant, user(tool_result)
	asstBlocks := msgs2[1].(map[string]any)["content"].([]any)
	require.Len(t, asstBlocks, 3)
	assert.Equal(t, "thinking", asstBlocks[0].(map[string]any)["type"])
	assert.Equal(t, "sig_abc_123", asstBlocks[0].(map[string]any)["signature"])
	assert.Equal(t, "Plan PPTX slides first.", asstBlocks[0].(map[string]any)["thinking"])
	assert.Equal(t, "redacted_thinking", asstBlocks[1].(map[string]any)["type"])
	assert.Equal(t, "enc_redacted_blob", asstBlocks[1].(map[string]any)["data"])
	assert.Equal(t, "tool_use", asstBlocks[2].(map[string]any)["type"])

	toolResBlocks := msgs2[2].(map[string]any)["content"].([]any)
	require.Len(t, toolResBlocks, 1)
	assert.Equal(t, "tool_result", toolResBlocks[0].(map[string]any)["type"])
	assert.Equal(t, map[string]any{"type": "ephemeral"}, toolResBlocks[0].(map[string]any)["cache_control"])
}

func TestOpenAIResponsesProtocol_PromptCacheKeyAndReasoningRoundTrip(t *testing.T) {
	tools := []*schema.ToolInfo{
		{
			Name: "web_search",
			Desc: "Search web",
			ParamsOneOf: schema.NewParamsOneOfByParams(map[string]*schema.ParameterInfo{
				"query": {Type: schema.String, Required: true},
			}),
		},
	}

	var captured []InternalToolChatRelayRequest
	var usages []GatewayCallUsage
	callNum := 0
	gw := NewGatewayChatModel(GatewayChatModelConfig{
		UserID:         7,
		ConversationID: "conv_resp_1",
		ModelName:      "gpt-5.6-sol",
		SpeedTier:      "turbo",
		OnUsageEvent:   func(u GatewayCallUsage) { usages = append(usages, u) },
		RelayFunc: func(_ context.Context, req InternalToolChatRelayRequest) (*InternalToolChatRelayResult, error) {
			callNum++
			captured = append(captured, req)
			if callNum == 1 {
				events := []string{
					`{"type":"response.reasoning_summary_text.delta","delta":"Checking latest benchmarks."}`,
					`{"type":"response.output_item.done","output_index":0,"item":{"id":"rs_001","type":"reasoning","summary":[{"type":"summary_text","text":"Checking latest benchmarks."}],"encrypted_content":"gAAAAAB_encrypted_reasoning"}}`,
					`{"type":"response.output_item.added","output_index":1,"item":{"id":"fc_001","type":"function_call","call_id":"call_oai_1","name":"web_search","arguments":""}}`,
					`{"type":"response.function_call_arguments.delta","item_id":"fc_001","output_index":1,"delta":"{\"query\":\"gpt-5\"}"}`,
					`{"type":"response.completed","response":{"status":"completed","usage":{"input_tokens":1500,"output_tokens":90,"total_tokens":1590,"input_tokens_details":{"cached_tokens":1024},"output_tokens_details":{"reasoning_tokens":60}}}}`,
				}
				for _, ev := range events {
					require.NoError(t, req.OnRawSSELine([]byte(ev)))
				}
				return &InternalToolChatRelayResult{
					ChannelID:        1,
					ChannelName:      "OpenAI",
					PromptTokens:     1500,
					CompletionTokens: 90,
					ReasoningTokens:  60,
					CacheReadTokens:  1024,
					TotalTokens:      1590,
				}, nil
			}
			// Round 2 synchronous JSON fallback test
			syncResp := `{"object":"response","status":"completed","output":[{"type":"message","role":"assistant","content":[{"type":"output_text","text":"Benchmarks verified."}]}],"usage":{"input_tokens":1800,"output_tokens":20,"total_tokens":1820,"input_tokens_details":{"cached_tokens":1400}}}`
			require.NoError(t, req.OnRawSSELine([]byte(syncResp)))
			return &InternalToolChatRelayResult{
				ChannelID:        1,
				ChannelName:      "OpenAI",
				PromptTokens:     1800,
				CompletionTokens: 20,
				CacheReadTokens:  1400,
				TotalTokens:      1820,
			}, nil
		},
	})
	bound, err := gw.WithTools(tools)
	require.NoError(t, err)

	msg1, err := bound.Generate(context.Background(), []*schema.Message{
		{Role: schema.System, Content: "Be accurate."},
		{Role: schema.User, Content: "Search GPT-5 benchmarks"},
	})
	require.NoError(t, err)
	assert.Equal(t, "Checking latest benchmarks.", msg1.ReasoningContent)
	require.Len(t, msg1.ToolCalls, 1)
	assert.Equal(t, "call_oai_1", msg1.ToolCalls[0].ID)
	assert.Equal(t, `{"query":"gpt-5"}`, msg1.ToolCalls[0].Function.Arguments)

	// Verify Round 1 payload
	require.Len(t, captured, 1)
	assert.Equal(t, ChatProtocolOpenAIResponses, captured[0].Protocol)
	assert.Equal(t, "conv:conv_resp_1", captured[0].SessionKey)
	var wire1 map[string]any
	require.NoError(t, common.Unmarshal(captured[0].PayloadJSON, &wire1))
	assert.Equal(t, false, wire1["store"])
	assert.Equal(t, "priority", wire1["service_tier"])
	assert.Equal(t, []any{"reasoning.encrypted_content"}, wire1["include"])
	assert.Equal(t, BuildOpenAIPromptCacheKey(7, "conv_resp_1", "gpt-5.6-sol"), wire1["prompt_cache_key"])
	assert.Equal(t, "Be accurate.", wire1["instructions"])

	// Round 2: verify encrypted reasoning item is replayed before function_call
	msg2, err := bound.Generate(context.Background(), []*schema.Message{
		{Role: schema.System, Content: "Be accurate."},
		{Role: schema.User, Content: "Search GPT-5 benchmarks"},
		msg1,
		{Role: schema.Tool, ToolCallID: "call_oai_1", ToolName: "web_search", Content: `{"results":["fast"]}`},
	})
	require.NoError(t, err)
	assert.Equal(t, "Benchmarks verified.", msg2.Content)

	var wire2 map[string]any
	require.NoError(t, common.Unmarshal(captured[1].PayloadJSON, &wire2))
	in2 := wire2["input"].([]any)
	require.Len(t, in2, 4) // user message, reasoning, function_call, function_call_output
	assert.Equal(t, "reasoning", in2[1].(map[string]any)["type"])
	assert.Equal(t, "gAAAAAB_encrypted_reasoning", in2[1].(map[string]any)["encrypted_content"])
	assert.Equal(t, "function_call", in2[2].(map[string]any)["type"])
	assert.Equal(t, "call_oai_1", in2[2].(map[string]any)["call_id"])
	assert.Equal(t, "function_call_output", in2[3].(map[string]any)["type"])

	require.Len(t, usages, 2)
	assert.Equal(t, 1024, usages[0].CacheReadTokens)
	assert.Equal(t, ChatProtocolOpenAIResponses, usages[0].RelayProtocol)
	assert.Equal(t, 1400, usages[1].CacheReadTokens)
}

func TestGeminiNativeProtocol_ThoughtSignatureRoundTripAndCacheUsage(t *testing.T) {
	tools := []*schema.ToolInfo{
		{
			Name: "web_fetch",
			Desc: "Fetch URL",
			ParamsOneOf: schema.NewParamsOneOfByParams(map[string]*schema.ParameterInfo{
				"url": {Type: schema.String, Required: true},
			}),
		},
	}

	var captured []InternalToolChatRelayRequest
	var usages []GatewayCallUsage
	callNum := 0
	gw := NewGatewayChatModel(GatewayChatModelConfig{
		UserID:         9,
		ConversationID: "conv_gem_1",
		ModelName:      "gemini-2.5-pro",
		OnUsageEvent:   func(u GatewayCallUsage) { usages = append(usages, u) },
		RelayFunc: func(_ context.Context, req InternalToolChatRelayRequest) (*InternalToolChatRelayResult, error) {
			callNum++
			captured = append(captured, req)
			if callNum == 1 {
				events := []string{
					`{"candidates":[{"content":{"role":"model","parts":[{"thought":true,"text":"Need to fetch the URL first."}]}}]}`,
					`{"candidates":[{"content":{"role":"model","parts":[{"functionCall":{"name":"web_fetch","args":{"url":"https://example.com"}},"thoughtSignature":"sig_gem_xyz"}]},"finishReason":"STOP"}],"usageMetadata":{"promptTokenCount":1200,"candidatesTokenCount":30,"thoughtsTokenCount":50,"cachedContentTokenCount":800,"totalTokenCount":1280}}`,
				}
				for _, ev := range events {
					require.NoError(t, req.OnRawSSELine([]byte(ev)))
				}
				return &InternalToolChatRelayResult{ChannelID: 24, ChannelName: "Gemini"}, nil
			}
			require.NoError(t, req.OnRawSSELine([]byte(`{"candidates":[{"content":{"role":"model","parts":[{"text":"Fetched summary complete."}]},"finishReason":"STOP"}],"usageMetadata":{"promptTokenCount":1400,"candidatesTokenCount":20,"cachedContentTokenCount":1100,"totalTokenCount":1420}}`)))
			return &InternalToolChatRelayResult{ChannelID: 24, ChannelName: "Gemini"}, nil
		},
	})
	bound, err := gw.WithTools(tools)
	require.NoError(t, err)

	msg1, err := bound.Generate(context.Background(), []*schema.Message{
		{Role: schema.System, Content: "Summarize accurately."},
		{Role: schema.User, Content: "Read https://example.com"},
	})
	require.NoError(t, err)
	assert.Equal(t, "Need to fetch the URL first.", msg1.ReasoningContent)
	require.Len(t, msg1.ToolCalls, 1)
	assert.Equal(t, "web_fetch", msg1.ToolCalls[0].Function.Name)
	assert.Equal(t, `{"url":"https://example.com"}`, msg1.ToolCalls[0].Function.Arguments)

	// Verify Round 1 payload
	assert.Equal(t, ChatProtocolGeminiNative, captured[0].Protocol)
	var wire1 map[string]any
	require.NoError(t, common.Unmarshal(captured[0].PayloadJSON, &wire1))
	genCfg := wire1["generationConfig"].(map[string]any)
	assert.Equal(t, map[string]any{"includeThoughts": true}, genCfg["thinkingConfig"])

	// Round 2: verify thoughtSignature is preserved verbatim in model turn and functionResponse uses structured object
	msg2, err := bound.Generate(context.Background(), []*schema.Message{
		{Role: schema.System, Content: "Summarize accurately."},
		{Role: schema.User, Content: "Read https://example.com"},
		msg1,
		{Role: schema.Tool, ToolCallID: msg1.ToolCalls[0].ID, ToolName: "web_fetch", Content: "Example Domain body text"},
	})
	require.NoError(t, err)
	assert.Equal(t, "Fetched summary complete.", msg2.Content)

	var wire2 map[string]any
	require.NoError(t, common.Unmarshal(captured[1].PayloadJSON, &wire2))
	contents2 := wire2["contents"].([]any)
	require.Len(t, contents2, 3) // user, model, user(functionResponse)
	modelParts := contents2[1].(map[string]any)["parts"].([]any)
	require.Len(t, modelParts, 2)
	assert.Equal(t, true, modelParts[0].(map[string]any)["thought"])
	assert.Equal(t, "sig_gem_xyz", modelParts[1].(map[string]any)["thoughtSignature"])
	fnRespPart := contents2[2].(map[string]any)["parts"].([]any)[0].(map[string]any)
	fnResp := fnRespPart["functionResponse"].(map[string]any)
	assert.Equal(t, "web_fetch", fnResp["name"])
	assert.Equal(t, map[string]any{"result": "Example Domain body text"}, fnResp["response"])

	require.Len(t, usages, 2)
	assert.Equal(t, 800, usages[0].CacheReadTokens)
	assert.Equal(t, 50, usages[0].ReasoningTokens)
	assert.Equal(t, 1100, usages[1].CacheReadTokens)
}

func TestOpenAIChatProtocol_PrefixStabilitySeparatesDynamicMemory(t *testing.T) {
	sysMsg := &schema.Message{
		Role:    schema.System,
		Content: "Static Prompt\n\n[Recalled Long-Term Memory]\n- Likes Go",
		Extra: map[string]any{
			extraKeyStaticSystem:  "Static Prompt",
			extraKeyDynamicSystem: "[Recalled Long-Term Memory]\n- Likes Go",
		},
	}
	payloadBytes, err := buildOpenAIChatPayload(protocolBuildRequest{
		UserID:         1,
		ConversationID: "conv_ds_1",
		ModelName:      "DeepSeek-V4.1-Flash",
		Messages: []*schema.Message{
			sysMsg,
			{Role: schema.User, Content: "Turn 1 question"},
			{Role: schema.Assistant, Content: "Turn 1 answer"},
			{Role: schema.User, Content: "Turn 2 question"},
		},
	})
	require.NoError(t, err)
	var wire map[string]any
	require.NoError(t, common.Unmarshal(payloadBytes, &wire))
	msgs := wire["messages"].([]any)
	require.Len(t, msgs, 5)
	// Prefix messages 0..2 (static system + turn 1 user + turn 1 assistant) remain untouched by turn 2 dynamic memory!
	assert.Equal(t, "Static Prompt", msgs[0].(map[string]any)["content"])
	assert.Equal(t, "Turn 1 question", msgs[1].(map[string]any)["content"])
	assert.Equal(t, "Turn 1 answer", msgs[2].(map[string]any)["content"])
	// Dynamic memory is injected right before Turn 2 user message
	assert.Equal(t, "system", msgs[3].(map[string]any)["role"])
	assert.Contains(t, msgs[3].(map[string]any)["content"], "Likes Go")
	assert.Equal(t, "Turn 2 question", msgs[4].(map[string]any)["content"])
}

func TestAdvancedSettings_FailoverRetriesAdminDefaultAndOverride(t *testing.T) {
	s := DefaultUserAdvancedSettings(101)
	assert.Equal(t, FailoverRetriesFollowDefault, s.FailoverRetries)

	effFollow := ComputeEffectiveSettingsWithAdminDefault(s, false, 3)
	assert.Equal(t, 3, effFollow.AdminDefaultFailoverRetries)
	assert.Equal(t, 3, effFollow.EffectiveFailoverRetries)

	// User explicitly disables failover (0) -> overrides admin default (3)
	s.FailoverRetries = 0
	require.NoError(t, NormalizeAndValidateSettings(&s))
	effOff := ComputeEffectiveSettingsWithAdminDefault(s, false, 3)
	assert.Equal(t, 0, effOff.EffectiveFailoverRetries)

	// User sets out-of-range high -> clamped to MaxFailoverRetries (5)
	s.FailoverRetries = 99
	require.NoError(t, NormalizeAndValidateSettings(&s))
	assert.Equal(t, MaxFailoverRetries, s.FailoverRetries)

	// User sets negative -> normalized to -1 (follow default)
	s.FailoverRetries = -5
	require.NoError(t, NormalizeAndValidateSettings(&s))
	assert.Equal(t, FailoverRetriesFollowDefault, s.FailoverRetries)
}

func TestProtocolAuditEdgeCases_InlineToolInputResponsesCompletedTextAndGeminiCallID(t *testing.T) {
	// 1. Claude: inline content_block.input without input_json_delta must still emit arguments on content_block_stop.
	var claudeArgs string
	cParser := newClaudeStreamParser(protocolStreamCallbacks{
		OnToolCallDelta: func(tc schema.ToolCall) {
			claudeArgs += tc.Function.Arguments
		},
	})
	cParser.Feed([]byte(`{"type":"content_block_start","index":0,"content_block":{"type":"tool_use","id":"toolu_inline","name":"get_time","input":{"tz":"UTC"}}}`))
	cParser.Feed([]byte(`{"type":"content_block_stop","index":0}`))
	assert.JSONEq(t, `{"tz":"UTC"}`, claudeArgs)

	// 2. OpenAI Responses: when proxy skips output_text.delta and returns text only in response.completed, emit once without dropping.
	var respText string
	rParser := newResponsesStreamParser(protocolStreamCallbacks{
		OnContentDelta: func(delta string) { respText += delta },
	})
	rParser.Feed([]byte(`{"type":"response.completed","response":{"status":"completed","output":[{"type":"message","role":"assistant","content":[{"type":"output_text","text":"Final proxy reply"}]}]}}`))
	assert.Equal(t, "Final proxy reply", respText)

	// And when output_text.delta WAS streamed, output_item.done + response.completed must NOT duplicate it.
	var respDedup string
	rParser2 := newResponsesStreamParser(protocolStreamCallbacks{
		OnContentDelta: func(delta string) { respDedup += delta },
	})
	rParser2.Feed([]byte(`{"type":"response.output_text.delta","delta":"Streamed once"}`))
	rParser2.Feed([]byte(`{"type":"response.output_item.done","output_index":0,"item":{"type":"message","role":"assistant","content":[{"type":"output_text","text":"Streamed once"}]}}`))
	rParser2.Feed([]byte(`{"type":"response.completed","response":{"status":"completed","output":[{"type":"message","role":"assistant","content":[{"type":"output_text","text":"Streamed once"}]}]}}`))
	assert.Equal(t, "Streamed once", respDedup)

	// 3. Gemini 2.5/3: preserve functionCall.id and echo it on functionResponse.id.
	var gemParts []map[string]any
	var gemCallID string
	gParser := newGeminiStreamParser(protocolStreamCallbacks{
		OnToolCallDelta: func(tc schema.ToolCall) { gemCallID = tc.ID },
		OnNativeState: func(key string, val any) {
			if key == extraKeyGeminiModelParts {
				gemParts = val.([]map[string]any)
			}
		},
	})
	gParser.Feed([]byte(`{"candidates":[{"content":{"role":"model","parts":[{"functionCall":{"id":"fc_gem_99","name":"web_search","args":{"query":"go"}}}]}}]}`))
	assert.Equal(t, "fc_gem_99", gemCallID)
	payloadBytes, err := buildGeminiNativePayload(protocolBuildRequest{
		UserID:         1,
		ConversationID: "conv_gem_id",
		ModelName:      "gemini-2.5-pro",
		Messages: []*schema.Message{
			{Role: schema.User, Content: "search go"},
			{Role: schema.Assistant, Extra: map[string]any{extraKeyGeminiModelParts: gemParts}, ToolCalls: []schema.ToolCall{{ID: "fc_gem_99", Function: schema.FunctionCall{Name: "web_search", Arguments: `{"query":"go"}`}}}},
			{Role: schema.Tool, ToolCallID: "fc_gem_99", ToolName: "web_search", Content: `{"ok":true}`},
		},
	})
	require.NoError(t, err)
	var wire map[string]any
	require.NoError(t, common.Unmarshal(payloadBytes, &wire))
	contents := wire["contents"].([]any)
	modelPart := contents[1].(map[string]any)["parts"].([]any)[0].(map[string]any)
	assert.Equal(t, "fc_gem_99", modelPart["functionCall"].(map[string]any)["id"])
	toolPart := contents[2].(map[string]any)["parts"].([]any)[0].(map[string]any)
	assert.Equal(t, "fc_gem_99", toolPart["functionResponse"].(map[string]any)["id"])
}
