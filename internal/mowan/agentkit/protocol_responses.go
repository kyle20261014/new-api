package agentkit

import (
	"bytes"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/cloudwego/eino/schema"
)

// buildOpenAIResponsesPayload constructs a stateless native /v1/responses request with:
//   - static system prompt in `instructions`, dynamic recalled memory positioned right before the latest user turn
//   - stable prompt_cache_key scoped to user + conversation + model
//   - store: false and include: ["reasoning.encrypted_content"] for stateless multi-channel safety
//   - lossless replay of reasoning items (with encrypted_content) before function_call items across ReAct loops
func buildOpenAIResponsesPayload(req protocolBuildRequest) ([]byte, error) {
	staticSys, dynamicMem, conv := splitSystemAndConversation(req.Messages)

	inputItems := make([]any, 0, len(conv)+4)
	lastUserIdx := lastNonToolUserIndex(conv)

	for i, m := range conv {
		if m == nil {
			continue
		}
		if dynamicMem != "" && i == lastUserIdx {
			inputItems = append(inputItems, map[string]any{
				"type": "message",
				"role": "developer",
				"content": []map[string]any{{
					"type": "input_text",
					"text": dynamicMem,
				}},
			})
		}

		switch m.Role {
		case schema.System:
			if trimmed := strings.TrimSpace(m.Content); trimmed != "" {
				inputItems = append(inputItems, map[string]any{
					"type": "message",
					"role": "developer",
					"content": []map[string]any{{
						"type": "input_text",
						"text": trimmed,
					}},
				})
			}

		case schema.User:
			var contentParts []map[string]any
			for _, part := range extractNormalizedUserParts(m) {
				switch part.Kind {
				case "text":
					if part.Text != "" {
						contentParts = append(contentParts, map[string]any{
							"type": "input_text",
							"text": part.Text,
						})
					}
				case "image_data", "image_url":
					if part.URL != "" {
						contentParts = append(contentParts, map[string]any{
							"type":      "input_image",
							"image_url": part.URL,
						})
					}
				}
			}
			if len(contentParts) == 0 {
				contentParts = append(contentParts, map[string]any{
					"type": "input_text",
					"text": m.Content,
				})
			}
			inputItems = append(inputItems, map[string]any{
				"type":    "message",
				"role":    "user",
				"content": contentParts,
			})

		case schema.Assistant:
			// Replay preserved native reasoning items (including encrypted_content) verbatim.
			if m.Extra != nil {
				if rItems, ok := m.Extra[extraKeyResponsesReasoning].([]map[string]any); ok {
					for _, item := range rItems {
						if len(item) > 0 {
							inputItems = append(inputItems, item)
						}
					}
				}
			}
			if m.Content != "" {
				inputItems = append(inputItems, map[string]any{
					"type": "message",
					"role": "assistant",
					"content": []map[string]any{{
						"type": "output_text",
						"text": m.Content,
					}},
				})
			}
			for _, tc := range m.ToolCalls {
				args := tc.Function.Arguments
				if strings.TrimSpace(args) == "" {
					args = "{}"
				}
				inputItems = append(inputItems, map[string]any{
					"type":      "function_call",
					"call_id":   tc.ID,
					"name":      tc.Function.Name,
					"arguments": args,
				})
			}

		case schema.Tool:
			inputItems = append(inputItems, map[string]any{
				"type":    "function_call_output",
				"call_id": m.ToolCallID,
				"output":  m.Content,
			})
		}
	}

	if dynamicMem != "" && lastUserIdx < 0 {
		inputItems = append(inputItems, map[string]any{
			"type": "message",
			"role": "developer",
			"content": []map[string]any{{
				"type": "input_text",
				"text": dynamicMem,
			}},
		})
	}

	payload := map[string]any{
		"model":   req.ModelName,
		"input":   inputItems,
		"stream":  true,
		"store":   false,
		"include": []string{"reasoning.encrypted_content"},
	}
	if staticSys != "" {
		payload["instructions"] = staticSys
	}
	if cacheKey := BuildOpenAIPromptCacheKey(req.UserID, req.ConversationID, req.ModelName); cacheKey != "" {
		payload["prompt_cache_key"] = cacheKey
	}
	if len(req.Tools) > 0 {
		respTools := make([]map[string]any, 0, len(req.Tools))
		for _, ti := range req.Tools {
			if ti == nil {
				continue
			}
			respTools = append(respTools, map[string]any{
				"type":        "function",
				"name":        ti.Name,
				"description": ti.Desc,
				"parameters":  toolInfoToJSONSchema(ti),
			})
		}
		if len(respTools) > 0 {
			payload["tools"] = respTools
			payload["tool_choice"] = "auto"
		}
	}
	if req.SpeedTier == "turbo" || req.SpeedTier == "fast" || req.SpeedTier == "priority" {
		payload["service_tier"] = "priority"
	} else if req.SpeedTier == "flex" {
		payload["service_tier"] = "flex"
	}
	if req.MaxTokens > 0 {
		payload["max_output_tokens"] = req.MaxTokens
	}
	return common.Marshal(payload)
}

type responsesCallState struct {
	toolIdx      int
	callID       string
	name         string
	emittedArgs  bool
	emittedStart bool
}

type responsesStreamParser struct {
	cb               protocolStreamCallbacks
	callByItemID     map[string]*responsesCallState
	callByOutputIdx  map[int]*responsesCallState
	reasoningItems   []map[string]any
	seenReasoningIDs map[string]bool
	streamedText     bool
	streamedReason   bool
	nextToolIdx      int
}

func newResponsesStreamParser(cb protocolStreamCallbacks) protocolStreamParser {
	return &responsesStreamParser{
		cb:               cb,
		callByItemID:     map[string]*responsesCallState{},
		callByOutputIdx:  map[int]*responsesCallState{},
		seenReasoningIDs: map[string]bool{},
	}
}

func (p *responsesStreamParser) emitReasoningItems() {
	if len(p.reasoningItems) > 0 && p.cb.OnNativeState != nil {
		cp := make([]map[string]any, len(p.reasoningItems))
		copy(cp, p.reasoningItems)
		p.cb.OnNativeState(extraKeyResponsesReasoning, cp)
	}
}

func (p *responsesStreamParser) captureReasoningItem(item map[string]any) {
	if item == nil {
		return
	}
	id, _ := item["id"].(string)
	if id != "" && p.seenReasoningIDs[id] {
		return
	}
	cleaned := map[string]any{
		"type": "reasoning",
	}
	if id != "" {
		cleaned["id"] = id
		p.seenReasoningIDs[id] = true
	}
	if summary, ok := item["summary"]; ok && summary != nil {
		cleaned["summary"] = summary
		// If upstream did not stream summary deltas, emit summary text once.
		if !p.streamedReason && p.cb.OnReasoningDelta != nil {
			if arr, ok := summary.([]any); ok {
				for _, entry := range arr {
					if mp, ok := entry.(map[string]any); ok {
						if txt, ok := mp["text"].(string); ok && txt != "" {
							p.cb.OnReasoningDelta(txt)
						}
					}
				}
			}
		}
	} else {
		cleaned["summary"] = []any{}
	}
	if enc, ok := item["encrypted_content"].(string); ok && enc != "" {
		cleaned["encrypted_content"] = enc
	}
	if content, ok := item["content"]; ok && content != nil {
		cleaned["content"] = content
	}
	p.reasoningItems = append(p.reasoningItems, cleaned)
	p.emitReasoningItems()
}

func (p *responsesStreamParser) getOrCreateCall(itemID string, outputIdx int, callID, name string) *responsesCallState {
	if itemID != "" {
		if st, ok := p.callByItemID[itemID]; ok {
			if callID != "" && st.callID == "" {
				st.callID = callID
			}
			if name != "" && st.name == "" {
				st.name = name
			}
			return st
		}
	}
	if st, ok := p.callByOutputIdx[outputIdx]; ok {
		if itemID != "" {
			p.callByItemID[itemID] = st
		}
		if callID != "" && st.callID == "" {
			st.callID = callID
		}
		if name != "" && st.name == "" {
			st.name = name
		}
		return st
	}
	idx := p.nextToolIdx
	p.nextToolIdx++
	st := &responsesCallState{
		toolIdx: idx,
		callID:  callID,
		name:    name,
	}
	if itemID != "" {
		p.callByItemID[itemID] = st
	}
	p.callByOutputIdx[outputIdx] = st
	return st
}

func (p *responsesStreamParser) Feed(rawLine []byte) {
	trimmed := bytes.TrimSpace(rawLine)
	if len(trimmed) == 0 || bytes.Equal(trimmed, []byte("[DONE]")) {
		return
	}

	var ev struct {
		Type        string         `json:"type"`
		Object      string         `json:"object"`
		Delta       string         `json:"delta"`
		ItemID      string         `json:"item_id"`
		OutputIndex int            `json:"output_index"`
		Arguments   string         `json:"arguments"`
		Item        map[string]any `json:"item"`
		Response    *struct {
			Status string           `json:"status"`
			Output []map[string]any `json:"output"`
			Error  *struct {
				Message string `json:"message"`
			} `json:"error"`
			Usage *struct {
				InputTokens        int `json:"input_tokens"`
				OutputTokens       int `json:"output_tokens"`
				TotalTokens        int `json:"total_tokens"`
				InputTokensDetails *struct {
					CachedTokens int `json:"cached_tokens"`
				} `json:"input_tokens_details"`
				OutputTokensDetails *struct {
					ReasoningTokens int `json:"reasoning_tokens"`
				} `json:"output_tokens_details"`
			} `json:"usage"`
		} `json:"response"`
		// Synchronous non-SSE response fields (object == "response")
		Status string           `json:"status"`
		Output []map[string]any `json:"output"`
		Usage  *struct {
			InputTokens        int `json:"input_tokens"`
			OutputTokens       int `json:"output_tokens"`
			TotalTokens        int `json:"total_tokens"`
			InputTokensDetails *struct {
				CachedTokens int `json:"cached_tokens"`
			} `json:"input_tokens_details"`
			OutputTokensDetails *struct {
				ReasoningTokens int `json:"reasoning_tokens"`
			} `json:"output_tokens_details"`
		} `json:"usage"`
		Error *struct {
			Message string `json:"message"`
		} `json:"error"`
	}
	if err := common.Unmarshal(trimmed, &ev); err != nil {
		return
	}

	if ev.Type == "" && ev.Object == "response" {
		// Synchronous JSON response fallback.
		for idx, item := range ev.Output {
			p.handleCompletedOutputItem(idx, item, true)
		}
		if ev.Usage != nil && p.cb.OnUsage != nil {
			u := protocolUsage{
				PromptTokens:     ev.Usage.InputTokens,
				CompletionTokens: ev.Usage.OutputTokens,
				TotalTokens:      ev.Usage.TotalTokens,
			}
			if ev.Usage.InputTokensDetails != nil {
				u.CacheReadTokens = ev.Usage.InputTokensDetails.CachedTokens
			}
			if ev.Usage.OutputTokensDetails != nil {
				u.ReasoningTokens = ev.Usage.OutputTokensDetails.ReasoningTokens
			}
			p.cb.OnUsage(u)
		}
		if ev.Status != "" && p.cb.OnFinishReason != nil {
			p.cb.OnFinishReason(ev.Status)
		}
		return
	}

	switch ev.Type {
	case "error":
		if ev.Error != nil && ev.Error.Message != "" && p.cb.OnError != nil {
			p.cb.OnError(ev.Error.Message)
		}
	case "response.failed":
		msg := "OpenAI Responses generation failed"
		if ev.Response != nil && ev.Response.Error != nil && ev.Response.Error.Message != "" {
			msg = ev.Response.Error.Message
		} else if ev.Error != nil && ev.Error.Message != "" {
			msg = ev.Error.Message
		}
		if p.cb.OnError != nil {
			p.cb.OnError(msg)
		}
	case "response.output_text.delta":
		if ev.Delta != "" && p.cb.OnContentDelta != nil {
			p.streamedText = true
			p.cb.OnContentDelta(ev.Delta)
		}
	case "response.reasoning_summary_text.delta", "response.reasoning_text.delta":
		if ev.Delta != "" && p.cb.OnReasoningDelta != nil {
			p.streamedReason = true
			p.cb.OnReasoningDelta(ev.Delta)
		}
	case "response.output_item.added":
		if ev.Item == nil {
			return
		}
		iType, _ := ev.Item["type"].(string)
		if iType == "function_call" {
			itemID, _ := ev.Item["id"].(string)
			callID, _ := ev.Item["call_id"].(string)
			if callID == "" {
				callID = itemID
			}
			name, _ := ev.Item["name"].(string)
			st := p.getOrCreateCall(itemID, ev.OutputIndex, callID, name)
			if !st.emittedStart && p.cb.OnToolCallDelta != nil {
				st.emittedStart = true
				idxCopy := st.toolIdx
				p.cb.OnToolCallDelta(schema.ToolCall{
					Index: &idxCopy,
					ID:    st.callID,
					Type:  "function",
					Function: schema.FunctionCall{
						Name: st.name,
					},
				})
			}
		}
	case "response.function_call_arguments.delta":
		if ev.Delta == "" {
			return
		}
		st := p.getOrCreateCall(ev.ItemID, ev.OutputIndex, "", "")
		st.emittedArgs = true
		if p.cb.OnToolCallDelta != nil {
			idxCopy := st.toolIdx
			p.cb.OnToolCallDelta(schema.ToolCall{
				Index: &idxCopy,
				ID:    st.callID,
				Type:  "function",
				Function: schema.FunctionCall{
					Arguments: ev.Delta,
				},
			})
		}
	case "response.function_call_arguments.done":
		if ev.Arguments == "" {
			return
		}
		st := p.getOrCreateCall(ev.ItemID, ev.OutputIndex, "", "")
		if !st.emittedArgs && p.cb.OnToolCallDelta != nil {
			st.emittedArgs = true
			idxCopy := st.toolIdx
			p.cb.OnToolCallDelta(schema.ToolCall{
				Index: &idxCopy,
				ID:    st.callID,
				Type:  "function",
				Function: schema.FunctionCall{
					Arguments: ev.Arguments,
				},
			})
		}
	case "response.output_item.done":
		if ev.Item != nil {
			p.handleCompletedOutputItem(ev.OutputIndex, ev.Item, !p.streamedText)
		}
	case "response.completed", "response.done":
		if ev.Response != nil {
			for idx, item := range ev.Response.Output {
				if iType, _ := item["type"].(string); iType == "reasoning" {
					p.captureReasoningItem(item)
				} else if iType == "function_call" {
					p.handleCompletedOutputItem(idx, item, false)
				} else if iType == "message" && !p.streamedText {
					p.handleCompletedOutputItem(idx, item, true)
				}
			}
			if ev.Response.Usage != nil && p.cb.OnUsage != nil {
				u := protocolUsage{
					PromptTokens:     ev.Response.Usage.InputTokens,
					CompletionTokens: ev.Response.Usage.OutputTokens,
					TotalTokens:      ev.Response.Usage.TotalTokens,
				}
				if ev.Response.Usage.InputTokensDetails != nil {
					u.CacheReadTokens = ev.Response.Usage.InputTokensDetails.CachedTokens
				}
				if ev.Response.Usage.OutputTokensDetails != nil {
					u.ReasoningTokens = ev.Response.Usage.OutputTokensDetails.ReasoningTokens
				}
				p.cb.OnUsage(u)
			}
			if ev.Response.Status != "" && p.cb.OnFinishReason != nil {
				p.cb.OnFinishReason(ev.Response.Status)
			}
		}
	}
}

func (p *responsesStreamParser) handleCompletedOutputItem(outputIdx int, item map[string]any, emitText bool) {
	iType, _ := item["type"].(string)
	switch iType {
	case "reasoning":
		p.captureReasoningItem(item)
	case "message":
		if !emitText {
			return
		}
		if contentArr, ok := item["content"].([]any); ok && p.cb.OnContentDelta != nil {
			for _, rawPart := range contentArr {
				if mp, ok := rawPart.(map[string]any); ok {
					if txt, ok := mp["text"].(string); ok && txt != "" {
						p.streamedText = true
						p.cb.OnContentDelta(txt)
					}
				}
			}
		}
	case "function_call":
		itemID, _ := item["id"].(string)
		callID, _ := item["call_id"].(string)
		if callID == "" {
			callID = itemID
		}
		name, _ := item["name"].(string)
		args, _ := item["arguments"].(string)
		st := p.getOrCreateCall(itemID, outputIdx, callID, name)
		if !st.emittedStart && p.cb.OnToolCallDelta != nil {
			st.emittedStart = true
			idxCopy := st.toolIdx
			p.cb.OnToolCallDelta(schema.ToolCall{
				Index: &idxCopy,
				ID:    st.callID,
				Type:  "function",
				Function: schema.FunctionCall{
					Name: st.name,
				},
			})
		}
		if !st.emittedArgs && args != "" && p.cb.OnToolCallDelta != nil {
			st.emittedArgs = true
			idxCopy := st.toolIdx
			p.cb.OnToolCallDelta(schema.ToolCall{
				Index: &idxCopy,
				ID:    st.callID,
				Type:  "function",
				Function: schema.FunctionCall{
					Arguments: args,
				},
			})
		}
	}
}

func (p *responsesStreamParser) Flush() {
	p.emitReasoningItems()
}
