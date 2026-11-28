package agentkit

import (
	"bytes"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/cloudwego/eino/schema"
)

// claudeThinkingBlock preserves Anthropic extended thinking / redacted_thinking blocks
// verbatim (including cryptographic signatures) across multi-round ReAct tool loops.
type claudeThinkingBlock struct {
	Type      string `json:"type"` // "thinking" | "redacted_thinking"
	Thinking  string `json:"thinking,omitempty"`
	Signature string `json:"signature,omitempty"`
	Data      string `json:"data,omitempty"`
}

func defaultClaudeMaxTokens(modelName string) int {
	lower := strings.ToLower(strings.TrimSpace(modelName))
	if strings.Contains(lower, "claude-3-5") || strings.Contains(lower, "claude-3-opus") || strings.Contains(lower, "claude-3-sonnet") || strings.Contains(lower, "claude-3-haiku") {
		return 8192
	}
	return 16384
}

func claudeEphemeralCacheControl() map[string]any {
	return map[string]any{"type": "ephemeral"}
}

// buildClaudeMessagesPayload builds a native Anthropic /v1/messages request with:
//   - up to 3 automatic 5m ephemeral cache_control breakpoints (tools tail, static system block, final message tail)
//   - static/dynamic prefix separation (dynamic auto-recalled memory placed after static prefix)
//   - lossless thinking/signature/redacted_thinking round-trip before tool_use blocks
//   - strict alternating user/assistant role merging and native base64 image blocks
func buildClaudeMessagesPayload(req protocolBuildRequest) ([]byte, error) {
	staticSys, dynamicMem, conv := splitSystemAndConversation(req.Messages)

	maxTokens := req.MaxTokens
	if maxTokens <= 0 {
		maxTokens = defaultClaudeMaxTokens(req.ModelName)
	}

	// Collect any mid-loop system directives (e.g. budget wrap-up / max tool loop notice)
	// and keep Anthropic messages strictly alternating user/assistant.
	var trailingSysNotes []string

	type claudeMsg struct {
		Role    string
		Content []map[string]any
	}
	var messages []claudeMsg
	appendMsg := func(role string, blocks []map[string]any) {
		if len(blocks) == 0 {
			return
		}
		if len(messages) > 0 && messages[len(messages)-1].Role == role {
			messages[len(messages)-1].Content = append(messages[len(messages)-1].Content, blocks...)
			return
		}
		messages = append(messages, claudeMsg{Role: role, Content: blocks})
	}

	lastUserIdx := lastNonToolUserIndex(conv)
	for i, m := range conv {
		if m == nil {
			continue
		}
		switch m.Role {
		case schema.System:
			if trimmed := strings.TrimSpace(m.Content); trimmed != "" {
				trailingSysNotes = append(trailingSysNotes, trimmed)
			}
		case schema.User:
			var blocks []map[string]any
			if dynamicMem != "" && i == lastUserIdx {
				blocks = append(blocks, map[string]any{
					"type": "text",
					"text": dynamicMem,
				})
			}
			for _, part := range extractNormalizedUserParts(m) {
				switch part.Kind {
				case "text":
					if part.Text != "" {
						blocks = append(blocks, map[string]any{
							"type": "text",
							"text": part.Text,
						})
					}
				case "image_data":
					blocks = append(blocks, map[string]any{
						"type": "image",
						"source": map[string]any{
							"type":       "base64",
							"media_type": part.MediaType,
							"data":       part.Data,
						},
					})
				case "image_url":
					blocks = append(blocks, map[string]any{
						"type": "image",
						"source": map[string]any{
							"type": "url",
							"url":  part.URL,
						},
					})
				}
			}
			if len(blocks) == 0 {
				blocks = append(blocks, map[string]any{"type": "text", "text": " "})
			}
			appendMsg("user", blocks)

		case schema.Assistant:
			var blocks []map[string]any
			// Preserve thinking / redacted_thinking blocks verbatim BEFORE text & tool_use.
			if m.Extra != nil {
				if tb, ok := m.Extra[extraKeyClaudeThinkingBlocks].([]claudeThinkingBlock); ok {
					for _, b := range tb {
						if b.Type == "redacted_thinking" && b.Data != "" {
							blocks = append(blocks, map[string]any{
								"type": "redacted_thinking",
								"data": b.Data,
							})
						} else if b.Type == "thinking" && b.Signature != "" {
							blocks = append(blocks, map[string]any{
								"type":      "thinking",
								"thinking":  b.Thinking,
								"signature": b.Signature,
							})
						}
					}
				}
			}
			if m.Content != "" {
				blocks = append(blocks, map[string]any{
					"type": "text",
					"text": m.Content,
				})
			}
			for _, tc := range m.ToolCalls {
				blocks = append(blocks, map[string]any{
					"type":  "tool_use",
					"id":    tc.ID,
					"name":  tc.Function.Name,
					"input": parseJSONObjectOrEmpty(tc.Function.Arguments),
				})
			}
			appendMsg("assistant", blocks)

		case schema.Tool:
			contentStr := m.Content
			if contentStr == "" {
				contentStr = "{}"
			}
			appendMsg("user", []map[string]any{{
				"type":        "tool_result",
				"tool_use_id": m.ToolCallID,
				"content":     contentStr,
			}})
		}
	}

	if len(messages) == 0 {
		messages = append(messages, claudeMsg{
			Role:    "user",
			Content: []map[string]any{{"type": "text", "text": " "}},
		})
	} else if messages[0].Role != "user" {
		messages = append([]claudeMsg{{
			Role:    "user",
			Content: []map[string]any{{"type": "text", "text": "Continue."}},
		}}, messages...)
	}

	// Breakpoint #3 (of max 3): mark the last cacheable content block of the latest message
	// so both multi-turn chats and ReAct tool loops read & advance the cached prefix.
	attachClaudeMessageBreakpoint := func(msg *claudeMsg) {
		for idx := len(msg.Content) - 1; idx >= 0; idx-- {
			bType, _ := msg.Content[idx]["type"].(string)
			if bType == "thinking" || bType == "redacted_thinking" {
				continue
			}
			if bType == "text" {
				if txt, _ := msg.Content[idx]["text"].(string); strings.TrimSpace(txt) == "" {
					continue
				}
			}
			msg.Content[idx]["cache_control"] = claudeEphemeralCacheControl()
			return
		}
	}
	attachClaudeMessageBreakpoint(&messages[len(messages)-1])

	encodedMsgs := make([]map[string]any, 0, len(messages))
	for _, m := range messages {
		encodedMsgs = append(encodedMsgs, map[string]any{
			"role":    m.Role,
			"content": m.Content,
		})
	}

	payload := map[string]any{
		"model":      req.ModelName,
		"max_tokens": maxTokens,
		"stream":     true,
		"messages":   encodedMsgs,
	}

	// Breakpoint #2: static system prompt block (separated from dynamic recalled memory & trailing notes).
	var systemBlocks []map[string]any
	if staticSys != "" {
		systemBlocks = append(systemBlocks, map[string]any{
			"type":          "text",
			"text":          staticSys,
			"cache_control": claudeEphemeralCacheControl(),
		})
	}
	if dynamicMem != "" && lastUserIdx < 0 {
		systemBlocks = append(systemBlocks, map[string]any{
			"type": "text",
			"text": dynamicMem,
		})
	}
	for _, note := range trailingSysNotes {
		systemBlocks = append(systemBlocks, map[string]any{
			"type": "text",
			"text": note,
		})
	}
	if len(systemBlocks) > 0 {
		payload["system"] = systemBlocks
	}

	// Breakpoint #1: last tool definition caches the full tool schema prefix.
	if len(req.Tools) > 0 {
		claudeTools := make([]map[string]any, 0, len(req.Tools))
		for _, ti := range req.Tools {
			if ti == nil {
				continue
			}
			claudeTools = append(claudeTools, map[string]any{
				"name":         ti.Name,
				"description":  ti.Desc,
				"input_schema": toolInfoToJSONSchema(ti),
			})
		}
		if len(claudeTools) > 0 {
			claudeTools[len(claudeTools)-1]["cache_control"] = claudeEphemeralCacheControl()
			payload["tools"] = claudeTools
		}
	}

	if metaUserID := BuildClaudeMetadataUserID(req.UserID, req.ConversationID); metaUserID != "" {
		payload["metadata"] = map[string]any{
			"user_id": metaUserID,
		}
	}

	return common.Marshal(payload)
}

type claudeBlockState struct {
	blockType    string
	toolIdx      int
	toolID       string
	toolName     string
	initialInput map[string]any
	hasArgsDelta bool
	thinkingBuf  strings.Builder
	signatureBuf strings.Builder
	redactedData string
}

type claudeStreamParser struct {
	cb             protocolStreamCallbacks
	blocks         map[int]*claudeBlockState
	thinkingBlocks []claudeThinkingBlock
	nextToolIdx    int
	usage          protocolUsage
}

func newClaudeStreamParser(cb protocolStreamCallbacks) protocolStreamParser {
	return &claudeStreamParser{
		cb:     cb,
		blocks: map[int]*claudeBlockState{},
	}
}

func (p *claudeStreamParser) emitThinkingBlocks() {
	if len(p.thinkingBlocks) > 0 && p.cb.OnNativeState != nil {
		cp := make([]claudeThinkingBlock, len(p.thinkingBlocks))
		copy(cp, p.thinkingBlocks)
		p.cb.OnNativeState(extraKeyClaudeThinkingBlocks, cp)
	}
}

func (p *claudeStreamParser) Feed(rawLine []byte) {
	trimmed := bytes.TrimSpace(rawLine)
	if len(trimmed) == 0 || bytes.Equal(trimmed, []byte("[DONE]")) {
		return
	}
	var ev struct {
		Type    string `json:"type"`
		Index   int    `json:"index"`
		Message *struct {
			Usage *struct {
				InputTokens              int `json:"input_tokens"`
				OutputTokens             int `json:"output_tokens"`
				CacheReadInputTokens     int `json:"cache_read_input_tokens"`
				CacheCreationInputTokens int `json:"cache_creation_input_tokens"`
			} `json:"usage"`
		} `json:"message"`
		ContentBlock *struct {
			Type      string         `json:"type"`
			Text      string         `json:"text"`
			Thinking  string         `json:"thinking"`
			Signature string         `json:"signature"`
			Data      string         `json:"data"`
			ID        string         `json:"id"`
			Name      string         `json:"name"`
			Input     map[string]any `json:"input"`
		} `json:"content_block"`
		Delta *struct {
			Type        string `json:"type"`
			Text        string `json:"text"`
			Thinking    string `json:"thinking"`
			Signature   string `json:"signature"`
			PartialJSON string `json:"partial_json"`
			StopReason  string `json:"stop_reason"`
		} `json:"delta"`
		Usage *struct {
			InputTokens              int `json:"input_tokens"`
			OutputTokens             int `json:"output_tokens"`
			CacheReadInputTokens     int `json:"cache_read_input_tokens"`
			CacheCreationInputTokens int `json:"cache_creation_input_tokens"`
		} `json:"usage"`
		// Synchronous non-SSE message payload fields
		Content []struct {
			Type      string         `json:"type"`
			Text      string         `json:"text"`
			Thinking  string         `json:"thinking"`
			Signature string         `json:"signature"`
			Data      string         `json:"data"`
			ID        string         `json:"id"`
			Name      string         `json:"name"`
			Input     map[string]any `json:"input"`
		} `json:"content"`
		StopReason string `json:"stop_reason"`
		Error      *struct {
			Type    string `json:"type"`
			Message string `json:"message"`
		} `json:"error"`
	}
	if err := common.Unmarshal(trimmed, &ev); err != nil {
		return
	}

	switch ev.Type {
	case "ping", "message_stop":
		return
	case "error":
		if ev.Error != nil && ev.Error.Message != "" && p.cb.OnError != nil {
			p.cb.OnError(ev.Error.Message)
		}
		return
	case "message_start":
		if ev.Message != nil && ev.Message.Usage != nil {
			u := ev.Message.Usage
			if u.InputTokens > 0 {
				p.usage.PromptTokens = u.InputTokens
			}
			if u.OutputTokens > 0 {
				p.usage.CompletionTokens = u.OutputTokens
			}
			if u.CacheReadInputTokens > 0 {
				p.usage.CacheReadTokens = u.CacheReadInputTokens
			}
			if u.CacheCreationInputTokens > 0 {
				p.usage.CacheCreationTokens = u.CacheCreationInputTokens
			}
			p.usage.TotalTokens = p.usage.PromptTokens + p.usage.CompletionTokens + p.usage.CacheReadTokens + p.usage.CacheCreationTokens
			if p.cb.OnUsage != nil {
				p.cb.OnUsage(p.usage)
			}
		}
	case "content_block_start":
		if ev.ContentBlock == nil {
			return
		}
		b := &claudeBlockState{blockType: ev.ContentBlock.Type}
		switch ev.ContentBlock.Type {
		case "text":
			if ev.ContentBlock.Text != "" && p.cb.OnContentDelta != nil {
				p.cb.OnContentDelta(ev.ContentBlock.Text)
			}
		case "thinking":
			if ev.ContentBlock.Thinking != "" {
				b.thinkingBuf.WriteString(ev.ContentBlock.Thinking)
				if p.cb.OnReasoningDelta != nil {
					p.cb.OnReasoningDelta(ev.ContentBlock.Thinking)
				}
			}
			if ev.ContentBlock.Signature != "" {
				b.signatureBuf.WriteString(ev.ContentBlock.Signature)
			}
		case "redacted_thinking":
			b.redactedData = ev.ContentBlock.Data
		case "tool_use":
			idx := p.nextToolIdx
			p.nextToolIdx++
			b.toolIdx = idx
			b.toolID = ev.ContentBlock.ID
			b.toolName = ev.ContentBlock.Name
			b.initialInput = ev.ContentBlock.Input
			idxCopy := idx
			if p.cb.OnToolCallDelta != nil {
				p.cb.OnToolCallDelta(schema.ToolCall{
					Index: &idxCopy,
					ID:    b.toolID,
					Type:  "function",
					Function: schema.FunctionCall{
						Name: b.toolName,
					},
				})
			}
		}
		p.blocks[ev.Index] = b

	case "content_block_delta":
		if ev.Delta == nil {
			return
		}
		b := p.blocks[ev.Index]
		switch ev.Delta.Type {
		case "text_delta":
			if ev.Delta.Text != "" && p.cb.OnContentDelta != nil {
				p.cb.OnContentDelta(ev.Delta.Text)
			}
		case "thinking_delta":
			if ev.Delta.Thinking != "" {
				if b != nil {
					b.thinkingBuf.WriteString(ev.Delta.Thinking)
				}
				if p.cb.OnReasoningDelta != nil {
					p.cb.OnReasoningDelta(ev.Delta.Thinking)
				}
			}
		case "signature_delta":
			if b != nil && ev.Delta.Signature != "" {
				b.signatureBuf.WriteString(ev.Delta.Signature)
			}
		case "input_json_delta":
			if b != nil && ev.Delta.PartialJSON != "" && p.cb.OnToolCallDelta != nil {
				b.hasArgsDelta = true
				idxCopy := b.toolIdx
				p.cb.OnToolCallDelta(schema.ToolCall{
					Index: &idxCopy,
					ID:    b.toolID,
					Type:  "function",
					Function: schema.FunctionCall{
						Arguments: ev.Delta.PartialJSON,
					},
				})
			}
		}

	case "content_block_stop":
		b, ok := p.blocks[ev.Index]
		if !ok || b == nil {
			return
		}
		switch b.blockType {
		case "tool_use":
			if !b.hasArgsDelta && len(b.initialInput) > 0 && p.cb.OnToolCallDelta != nil {
				if rawArgs, mErr := common.Marshal(b.initialInput); mErr == nil {
					idxCopy := b.toolIdx
					p.cb.OnToolCallDelta(schema.ToolCall{
						Index: &idxCopy,
						ID:    b.toolID,
						Type:  "function",
						Function: schema.FunctionCall{
							Arguments: string(rawArgs),
						},
					})
				}
			}
		case "thinking":
			if b.signatureBuf.Len() > 0 || b.thinkingBuf.Len() > 0 {
				p.thinkingBlocks = append(p.thinkingBlocks, claudeThinkingBlock{
					Type:      "thinking",
					Thinking:  b.thinkingBuf.String(),
					Signature: b.signatureBuf.String(),
				})
				p.emitThinkingBlocks()
			}
		case "redacted_thinking":
			if b.redactedData != "" {
				p.thinkingBlocks = append(p.thinkingBlocks, claudeThinkingBlock{
					Type: "redacted_thinking",
					Data: b.redactedData,
				})
				p.emitThinkingBlocks()
			}
		}
		delete(p.blocks, ev.Index)

	case "message_delta":
		if ev.Delta != nil && ev.Delta.StopReason != "" && p.cb.OnFinishReason != nil {
			p.cb.OnFinishReason(ev.Delta.StopReason)
		}
		if ev.Usage != nil {
			if ev.Usage.InputTokens > 0 {
				p.usage.PromptTokens = ev.Usage.InputTokens
			}
			if ev.Usage.OutputTokens > 0 {
				p.usage.CompletionTokens = ev.Usage.OutputTokens
			}
			if ev.Usage.CacheReadInputTokens > 0 {
				p.usage.CacheReadTokens = ev.Usage.CacheReadInputTokens
			}
			if ev.Usage.CacheCreationInputTokens > 0 {
				p.usage.CacheCreationTokens = ev.Usage.CacheCreationInputTokens
			}
			p.usage.TotalTokens = p.usage.PromptTokens + p.usage.CompletionTokens + p.usage.CacheReadTokens + p.usage.CacheCreationTokens
			if p.cb.OnUsage != nil {
				p.cb.OnUsage(p.usage)
			}
		}

	case "message":
		// Synchronous non-SSE Anthropic response fallback.
		for _, block := range ev.Content {
			switch block.Type {
			case "text":
				if block.Text != "" && p.cb.OnContentDelta != nil {
					p.cb.OnContentDelta(block.Text)
				}
			case "thinking":
				if block.Thinking != "" && p.cb.OnReasoningDelta != nil {
					p.cb.OnReasoningDelta(block.Thinking)
				}
				p.thinkingBlocks = append(p.thinkingBlocks, claudeThinkingBlock{
					Type:      "thinking",
					Thinking:  block.Thinking,
					Signature: block.Signature,
				})
			case "redacted_thinking":
				if block.Data != "" {
					p.thinkingBlocks = append(p.thinkingBlocks, claudeThinkingBlock{
						Type: "redacted_thinking",
						Data: block.Data,
					})
				}
			case "tool_use":
				idx := p.nextToolIdx
				p.nextToolIdx++
				idxCopy := idx
				argsJSON := "{}"
				if block.Input != nil {
					if raw, mErr := common.Marshal(block.Input); mErr == nil {
						argsJSON = string(raw)
					}
				}
				if p.cb.OnToolCallDelta != nil {
					p.cb.OnToolCallDelta(schema.ToolCall{
						Index: &idxCopy,
						ID:    block.ID,
						Type:  "function",
						Function: schema.FunctionCall{
							Name:      block.Name,
							Arguments: argsJSON,
						},
					})
				}
			}
		}
		p.emitThinkingBlocks()
		if ev.StopReason != "" && p.cb.OnFinishReason != nil {
			p.cb.OnFinishReason(ev.StopReason)
		}
		if ev.Usage != nil {
			p.usage = protocolUsage{
				PromptTokens:        ev.Usage.InputTokens,
				CompletionTokens:    ev.Usage.OutputTokens,
				CacheReadTokens:     ev.Usage.CacheReadInputTokens,
				CacheCreationTokens: ev.Usage.CacheCreationInputTokens,
				TotalTokens:         ev.Usage.InputTokens + ev.Usage.OutputTokens + ev.Usage.CacheReadInputTokens + ev.Usage.CacheCreationInputTokens,
			}
			if p.cb.OnUsage != nil {
				p.cb.OnUsage(p.usage)
			}
		}
	}
}

func (p *claudeStreamParser) Flush() {
	p.emitThinkingBlocks()
}
