package agentkit

import (
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/internal/mowan/workspace"
	"github.com/cloudwego/eino/schema"
)

const (
	ChatProtocolOpenAIChat      = workspace.ChatProtocolOpenAIChat
	ChatProtocolClaudeMessages  = workspace.ChatProtocolClaudeMessages
	ChatProtocolOpenAIResponses = workspace.ChatProtocolOpenAIResponses
	ChatProtocolGeminiNative    = workspace.ChatProtocolGeminiNative

	extraKeyStaticSystem         = "mowan_static_system"
	extraKeyDynamicSystem        = "mowan_dynamic_system"
	extraKeyClaudeThinkingBlocks = "claude_thinking_blocks"
	extraKeyResponsesReasoning   = "responses_reasoning_items"
	extraKeyGeminiModelParts     = "gemini_model_parts"
)

// ResolveChatProtocol maps a workspace chat model name to its native gateway protocol.
// Normalization is case-insensitive and supports vendor-prefixed names (e.g. "anthropic/claude-sonnet-4-6").
func ResolveChatProtocol(modelName string) string {
	raw := strings.ToLower(strings.TrimSpace(modelName))
	if raw == "" {
		return ChatProtocolOpenAIChat
	}
	base := raw
	if idx := strings.LastIndex(base, "/"); idx >= 0 {
		base = base[idx+1:]
	}

	// 1. Anthropic Claude -> /v1/messages
	if base == "claude" || strings.HasPrefix(base, "claude-") {
		return ChatProtocolClaudeMessages
	}

	// 2. Google Gemini -> /v1beta/models/{model}:streamGenerateContent?alt=sse
	if (base == "gemini" || strings.HasPrefix(base, "gemini-")) &&
		!strings.Contains(base, "embedding") &&
		!strings.Contains(base, "imagen") &&
		!strings.Contains(base, "veo") {
		return ChatProtocolGeminiNative
	}

	// 3. OpenAI modern chat/reasoning/codex -> /v1/responses
	if !strings.HasPrefix(base, "gpt-oss") &&
		!strings.Contains(base, "image") &&
		!strings.Contains(base, "audio") &&
		!strings.Contains(base, "realtime") &&
		!strings.Contains(base, "tts") &&
		!strings.Contains(base, "whisper") &&
		!strings.Contains(base, "transcribe") &&
		!strings.Contains(base, "embedding") &&
		!strings.Contains(base, "moderation") {
		if strings.HasPrefix(base, "gpt-4o") ||
			strings.HasPrefix(base, "gpt-4.1") ||
			strings.HasPrefix(base, "gpt-5") ||
			strings.HasPrefix(base, "gpt-6") ||
			base == "o1" || strings.HasPrefix(base, "o1-") ||
			base == "o3" || strings.HasPrefix(base, "o3-") ||
			base == "o4" || strings.HasPrefix(base, "o4-") ||
			strings.HasPrefix(base, "codex") || strings.Contains(base, "-codex") {
			return ChatProtocolOpenAIResponses
		}
	}

	// 4. DeepSeek / Qwen / Kimi / GLM / MiniMax / legacy GPT / others -> /v1/chat/completions
	return ChatProtocolOpenAIChat
}

func shortSHA256Hex(raw string, hexLen int) string {
	sum := sha256.Sum256([]byte(raw))
	full := hex.EncodeToString(sum[:])
	if hexLen <= 0 || hexLen >= len(full) {
		return full
	}
	return full[:hexLen]
}

// BuildWorkspaceSessionKey builds the canonical conversation-scoped session key for gateway affinity.
func BuildWorkspaceSessionKey(conversationID string) string {
	conv := strings.TrimSpace(conversationID)
	if conv == "" {
		return ""
	}
	return "conv:" + conv
}

// BuildClaudeMetadataUserID builds an opaque, stable, non-PII user_id for Anthropic metadata.
func BuildClaudeMetadataUserID(userID int, conversationID string) string {
	conv := strings.TrimSpace(conversationID)
	if conv == "" && userID <= 0 {
		return ""
	}
	return fmt.Sprintf("mowan_ws_u%d_%s", userID, shortSHA256Hex(conv, 24))
}

// BuildOpenAIPromptCacheKey builds a stable <=64-char prompt_cache_key for OpenAI Responses caching.
func BuildOpenAIPromptCacheKey(userID int, conversationID, modelName string) string {
	conv := strings.TrimSpace(conversationID)
	if conv == "" {
		return ""
	}
	seed := fmt.Sprintf("%d:%s:%s", userID, conv, strings.ToLower(strings.TrimSpace(modelName)))
	return "mowan_ws_" + shortSHA256Hex(seed, 32)
}

type protocolBuildRequest struct {
	UserID         int
	ConversationID string
	ModelName      string
	SpeedTier      string
	MaxTokens      int
	Messages       []*schema.Message
	Tools          []*schema.ToolInfo
}

type protocolUsage struct {
	PromptTokens        int
	CompletionTokens    int
	ReasoningTokens     int
	CacheReadTokens     int
	CacheCreationTokens int
	TotalTokens         int
}

type protocolStreamCallbacks struct {
	OnReasoningDelta func(delta string)
	OnContentDelta   func(delta string)
	OnToolCallDelta  func(tc schema.ToolCall)
	OnNativeState    func(key string, value any)
	OnFinishReason   func(reason string)
	OnUsage          func(u protocolUsage)
	OnError          func(msg string)
}

type protocolStreamParser interface {
	Feed(rawLine []byte)
	Flush()
}

func buildProtocolPayload(protocol string, req protocolBuildRequest) ([]byte, error) {
	switch protocol {
	case ChatProtocolClaudeMessages:
		return buildClaudeMessagesPayload(req)
	case ChatProtocolOpenAIResponses:
		return buildOpenAIResponsesPayload(req)
	case ChatProtocolGeminiNative:
		return buildGeminiNativePayload(req)
	default:
		return buildOpenAIChatPayload(req)
	}
}

func newProtocolStreamParser(protocol string, cb protocolStreamCallbacks) protocolStreamParser {
	switch protocol {
	case ChatProtocolClaudeMessages:
		return newClaudeStreamParser(cb)
	case ChatProtocolOpenAIResponses:
		return newResponsesStreamParser(cb)
	case ChatProtocolGeminiNative:
		return newGeminiStreamParser(cb)
	default:
		return newOpenAIChatStreamParser(cb)
	}
}

// splitSystemAndConversation separates static system prompt, per-turn dynamic memory recall,
// trailing mid-loop system directives (e.g. budget wrap-up), and conversational messages so
// static prefixes stay byte-identical across turns and ReAct rounds for maximum prompt caching.
func splitSystemAndConversation(msgs []*schema.Message) (staticSys string, dynamicMem string, conversation []*schema.Message) {
	var staticParts []string
	var dynamicParts []string
	seenNonSystem := false

	for _, m := range msgs {
		if m == nil {
			continue
		}
		if m.Role == schema.System && !seenNonSystem {
			if m.Extra != nil {
				st, hasSt := m.Extra[extraKeyStaticSystem].(string)
				dyn, hasDyn := m.Extra[extraKeyDynamicSystem].(string)
				if hasSt || hasDyn {
					if trimmed := strings.TrimSpace(st); trimmed != "" {
						staticParts = append(staticParts, trimmed)
					}
					if trimmed := strings.TrimSpace(dyn); trimmed != "" {
						dynamicParts = append(dynamicParts, trimmed)
					}
					continue
				}
			}
			if trimmed := strings.TrimSpace(m.Content); trimmed != "" {
				staticParts = append(staticParts, trimmed)
			}
			continue
		}
		seenNonSystem = true
		conversation = append(conversation, m)
	}
	return strings.Join(staticParts, "\n\n"), strings.Join(dynamicParts, "\n\n"), conversation
}

// lastNonToolUserIndex returns the index of the latest user message in conversation
// so per-turn dynamic memory recall can be positioned right before it without
// invalidating earlier cached conversation history.
func lastNonToolUserIndex(msgs []*schema.Message) int {
	for i := len(msgs) - 1; i >= 0; i-- {
		if msgs[i] != nil && msgs[i].Role == schema.User {
			return i
		}
	}
	return -1
}

// parseBase64DataURI parses "data:<mime>;base64,<payload>" into (mime, payload, true).
func parseBase64DataURI(uri string) (string, string, bool) {
	trimmed := strings.TrimSpace(uri)
	if !strings.HasPrefix(strings.ToLower(trimmed), "data:") {
		return "", "", false
	}
	rest := trimmed[5:]
	comma := strings.IndexByte(rest, ',')
	if comma < 0 {
		return "", "", false
	}
	meta := rest[:comma]
	data := strings.TrimSpace(rest[comma+1:])
	if data == "" {
		return "", "", false
	}
	lowerMeta := strings.ToLower(meta)
	if !strings.Contains(lowerMeta, ";base64") {
		return "", "", false
	}
	mime := strings.TrimSpace(strings.Split(meta, ";")[0])
	if mime == "" {
		mime = "application/octet-stream"
	}
	return mime, data, true
}

// extractMultimodalParts extracts normalized text and image/file items from a schema.Message.
type normalizedContentPart struct {
	Kind      string // "text" | "image_data" | "image_url" | "file_data"
	Text      string
	MediaType string
	Data      string
	URL       string
}

func extractNormalizedUserParts(m *schema.Message) []normalizedContentPart {
	if m == nil {
		return nil
	}
	var rawParts []map[string]any
	if m.Extra != nil {
		switch v := m.Extra["openai_content"].(type) {
		case []map[string]any:
			rawParts = v
		case []any:
			for _, item := range v {
				if mp, ok := item.(map[string]any); ok {
					rawParts = append(rawParts, mp)
				}
			}
		}
	}
	if len(rawParts) == 0 {
		if m.Content == "" {
			return nil
		}
		return []normalizedContentPart{{Kind: "text", Text: m.Content}}
	}

	out := make([]normalizedContentPart, 0, len(rawParts))
	for _, p := range rawParts {
		pType, _ := p["type"].(string)
		switch pType {
		case "text":
			if txt, ok := p["text"].(string); ok && txt != "" {
				out = append(out, normalizedContentPart{Kind: "text", Text: txt})
			}
		case "image_url":
			var urlStr string
			if imgObj, ok := p["image_url"].(map[string]any); ok {
				urlStr, _ = imgObj["url"].(string)
			} else if s, ok := p["image_url"].(string); ok {
				urlStr = s
			}
			urlStr = strings.TrimSpace(urlStr)
			if urlStr == "" {
				continue
			}
			if mime, data, ok := parseBase64DataURI(urlStr); ok {
				out = append(out, normalizedContentPart{Kind: "image_data", MediaType: mime, Data: data, URL: urlStr})
			} else {
				out = append(out, normalizedContentPart{Kind: "image_url", URL: urlStr})
			}
		default:
			if txt, ok := p["text"].(string); ok && txt != "" {
				out = append(out, normalizedContentPart{Kind: "text", Text: txt})
			}
		}
	}
	if len(out) == 0 && m.Content != "" {
		out = append(out, normalizedContentPart{Kind: "text", Text: m.Content})
	}
	return out
}

func toolInfoToJSONSchema(ti *schema.ToolInfo) map[string]any {
	params := map[string]any{
		"type":       "object",
		"properties": map[string]any{},
	}
	if ti != nil && ti.ParamsOneOf != nil {
		if js, err := ti.ParamsOneOf.ToJSONSchema(); err == nil && js != nil {
			if raw, mErr := common.Marshal(js); mErr == nil {
				var parsed map[string]any
				if uErr := common.Unmarshal(raw, &parsed); uErr == nil && len(parsed) > 0 {
					params = parsed
				}
			}
		}
	}
	return params
}

func parseJSONObjectOrEmpty(raw string) map[string]any {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return map[string]any{}
	}
	var parsed map[string]any
	if err := common.UnmarshalJsonStr(trimmed, &parsed); err == nil && parsed != nil {
		return parsed
	}
	return map[string]any{}
}

// buildOpenAIChatPayload encodes an OpenAI Chat Completions request with static/dynamic prefix separation
// so DeepSeek, Qwen, Kimi, GLM, and other Chat-native providers maximize automatic prefix caching.
func buildOpenAIChatPayload(req protocolBuildRequest) ([]byte, error) {
	staticSys, dynamicMem, conv := splitSystemAndConversation(req.Messages)
	msgs := make([]map[string]any, 0, len(req.Messages)+2)
	if staticSys != "" {
		msgs = append(msgs, map[string]any{
			"role":    "system",
			"content": staticSys,
		})
	}
	lastUserIdx := lastNonToolUserIndex(conv)
	for i, m := range conv {
		if dynamicMem != "" && i == lastUserIdx {
			msgs = append(msgs, map[string]any{
				"role":    "system",
				"content": dynamicMem,
			})
		}
		item := einoMessageToOpenAIItem(m)
		if item != nil {
			msgs = append(msgs, item)
		}
	}
	if dynamicMem != "" && lastUserIdx < 0 {
		msgs = append(msgs, map[string]any{
			"role":    "system",
			"content": dynamicMem,
		})
	}

	payloadMap := map[string]any{
		"model":    req.ModelName,
		"messages": msgs,
		"stream":   true,
		"stream_options": map[string]any{
			"include_usage": true,
		},
	}
	if len(req.Tools) > 0 {
		payloadMap["tools"] = einoToolsToOpenAI(req.Tools)
		payloadMap["tool_choice"] = "auto"
	}
	if req.SpeedTier == "turbo" || req.SpeedTier == "fast" || req.SpeedTier == "priority" {
		payloadMap["service_tier"] = "priority"
	} else if req.SpeedTier == "flex" {
		payloadMap["service_tier"] = "flex"
	}
	if req.MaxTokens > 0 {
		payloadMap["max_tokens"] = req.MaxTokens
	}
	return common.Marshal(payloadMap)
}

type openAIChatStreamParser struct {
	cb       protocolStreamCallbacks
	splitter workspace.ThinkTagSplitter
}

func newOpenAIChatStreamParser(cb protocolStreamCallbacks) protocolStreamParser {
	return &openAIChatStreamParser{cb: cb}
}

func (p *openAIChatStreamParser) Feed(rawLine []byte) {
	trimmed := strings.TrimSpace(string(rawLine))
	if trimmed == "" || trimmed == "[DONE]" {
		return
	}
	var chunk openAIToolStreamChunk
	if err := common.Unmarshal([]byte(trimmed), &chunk); err != nil {
		return
	}
	if chunk.Error != nil && chunk.Error.Message != "" {
		if p.cb.OnError != nil {
			p.cb.OnError(chunk.Error.Message)
		}
		return
	}
	if chunk.Usage != nil && p.cb.OnUsage != nil {
		u := protocolUsage{
			PromptTokens:     chunk.Usage.PromptTokens,
			CompletionTokens: chunk.Usage.CompletionTokens,
			TotalTokens:      chunk.Usage.TotalTokens,
		}
		if chunk.Usage.CompletionTokensDetails != nil && chunk.Usage.CompletionTokensDetails.ReasoningTokens > 0 {
			u.ReasoningTokens = chunk.Usage.CompletionTokensDetails.ReasoningTokens
		}
		if chunk.Usage.PromptTokensDetails != nil && chunk.Usage.PromptTokensDetails.CachedTokens > 0 {
			u.CacheReadTokens = chunk.Usage.PromptTokensDetails.CachedTokens
		} else if chunk.Usage.PromptCacheHitTokens > 0 {
			u.CacheReadTokens = chunk.Usage.PromptCacheHitTokens
		}
		p.cb.OnUsage(u)
	}
	for _, choice := range chunk.Choices {
		if choice.FinishReason != "" && p.cb.OnFinishReason != nil {
			p.cb.OnFinishReason(choice.FinishReason)
		}
		rText := choice.Delta.ReasoningContent
		if rText == "" {
			rText = choice.Delta.Reasoning
		}
		if rText == "" {
			rText = choice.Message.ReasoningContent
		}
		cRaw := choice.Delta.Content
		if cRaw == "" {
			cRaw = choice.Message.Content
		}
		var rSplit, cSplit string
		if cRaw != "" {
			rSplit, cSplit = p.splitter.Feed(cRaw)
		}
		if combinedR := rText + rSplit; combinedR != "" && p.cb.OnReasoningDelta != nil {
			p.cb.OnReasoningDelta(combinedR)
		}
		if cSplit != "" && p.cb.OnContentDelta != nil {
			p.cb.OnContentDelta(cSplit)
		}
		rawCalls := choice.Delta.ToolCalls
		if len(rawCalls) == 0 {
			rawCalls = choice.Message.ToolCalls
		}
		for i, tc := range rawCalls {
			idx := i
			if tc.Index != nil {
				idx = *tc.Index
			}
			idxCopy := idx
			tType := tc.Type
			if tType == "" {
				tType = "function"
			}
			if p.cb.OnToolCallDelta != nil {
				p.cb.OnToolCallDelta(schema.ToolCall{
					Index: &idxCopy,
					ID:    tc.ID,
					Type:  tType,
					Function: schema.FunctionCall{
						Name:      tc.Function.Name,
						Arguments: tc.Function.Arguments,
					},
				})
			}
		}
	}
}

func (p *openAIChatStreamParser) Flush() {
	remR, remC := p.splitter.Flush()
	if remR != "" && p.cb.OnReasoningDelta != nil {
		p.cb.OnReasoningDelta(remR)
	}
	if remC != "" && p.cb.OnContentDelta != nil {
		p.cb.OnContentDelta(remC)
	}
}
