package agentkit

import (
	"bytes"
	"encoding/json"
	"fmt"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/cloudwego/eino/schema"
)

func shouldEnableGeminiIncludeThoughts(modelName string) bool {
	lower := strings.ToLower(strings.TrimSpace(modelName))
	return strings.Contains(lower, "2.5") ||
		strings.Contains(lower, "gemini-3") ||
		strings.Contains(lower, "thinking")
}

// sanitizeSchemaForGemini strips JSON Schema metadata keys rejected by Gemini functionDeclarations
// while preserving type, properties, required, items, enum, and description recursively.
func sanitizeSchemaForGemini(raw any) any {
	switch v := raw.(type) {
	case map[string]any:
		out := make(map[string]any, len(v))
		for k, val := range v {
			switch k {
			case "$schema", "additionalProperties", "$defs", "definitions", "title", "default":
				continue
			case "properties":
				if props, ok := val.(map[string]any); ok {
					cleanProps := make(map[string]any, len(props))
					for pk, pv := range props {
						cleanProps[pk] = sanitizeSchemaForGemini(pv)
					}
					out[k] = cleanProps
				}
			case "items":
				out[k] = sanitizeSchemaForGemini(val)
			default:
				out[k] = sanitizeSchemaForGemini(val)
			}
		}
		return out
	case []any:
		out := make([]any, 0, len(v))
		for _, item := range v {
			out = append(out, sanitizeSchemaForGemini(item))
		}
		return out
	default:
		return raw
	}
}

// buildGeminiNativePayload constructs a native Gemini v1beta generateContent/streamGenerateContent
// payload preserving thought & thoughtSignature parts verbatim across ReAct tool loops.
func buildGeminiNativePayload(req protocolBuildRequest) ([]byte, error) {
	staticSys, dynamicMem, conv := splitSystemAndConversation(req.Messages)

	type geminiContent struct {
		Role  string
		Parts []map[string]any
	}
	var contents []geminiContent
	appendContent := func(role string, parts []map[string]any) {
		if len(parts) == 0 {
			return
		}
		if len(contents) > 0 && contents[len(contents)-1].Role == role {
			contents[len(contents)-1].Parts = append(contents[len(contents)-1].Parts, parts...)
			return
		}
		contents = append(contents, geminiContent{Role: role, Parts: parts})
	}

	// Build a lookup from tool_call_id -> tool_name for functionResponse turns.
	toolNameByCallID := map[string]string{}
	for _, m := range conv {
		if m == nil {
			continue
		}
		for _, tc := range m.ToolCalls {
			if tc.ID != "" && tc.Function.Name != "" {
				toolNameByCallID[tc.ID] = tc.Function.Name
			}
		}
	}

	lastUserIdx := lastNonToolUserIndex(conv)
	for i, m := range conv {
		if m == nil {
			continue
		}
		switch m.Role {
		case schema.System:
			if trimmed := strings.TrimSpace(m.Content); trimmed != "" {
				appendContent("user", []map[string]any{{
					"text": "[System Instruction]\n" + trimmed,
				}})
			}

		case schema.User:
			var parts []map[string]any
			if dynamicMem != "" && i == lastUserIdx {
				parts = append(parts, map[string]any{"text": dynamicMem})
			}
			for _, part := range extractNormalizedUserParts(m) {
				switch part.Kind {
				case "text":
					if part.Text != "" {
						parts = append(parts, map[string]any{"text": part.Text})
					}
				case "image_data":
					parts = append(parts, map[string]any{
						"inlineData": map[string]any{
							"mimeType": part.MediaType,
							"data":     part.Data,
						},
					})
				case "image_url":
					parts = append(parts, map[string]any{
						"fileData": map[string]any{
							"fileUri": part.URL,
						},
					})
				}
			}
			if len(parts) == 0 {
				parts = append(parts, map[string]any{"text": " "})
			}
			appendContent("user", parts)

		case schema.Assistant:
			if m.Extra != nil {
				if rawParts, ok := m.Extra[extraKeyGeminiModelParts].([]map[string]any); ok && len(rawParts) > 0 {
					appendContent("model", rawParts)
					continue
				}
			}
			var parts []map[string]any
			if m.Content != "" {
				parts = append(parts, map[string]any{"text": m.Content})
			}
			for _, tc := range m.ToolCalls {
				parts = append(parts, map[string]any{
					"functionCall": map[string]any{
						"name": tc.Function.Name,
						"args": parseJSONObjectOrEmpty(tc.Function.Arguments),
					},
				})
			}
			appendContent("model", parts)

		case schema.Tool:
			fnName := strings.TrimSpace(m.ToolName)
			if fnName == "" {
				fnName = toolNameByCallID[m.ToolCallID]
			}
			if fnName == "" {
				fnName = "tool"
			}
			var respObj map[string]any
			if err := common.UnmarshalJsonStr(strings.TrimSpace(m.Content), &respObj); err != nil || respObj == nil {
				respObj = map[string]any{"result": m.Content}
			}
			fnResp := map[string]any{
				"name":     fnName,
				"response": respObj,
			}
			if callID := strings.TrimSpace(m.ToolCallID); callID != "" && !strings.HasPrefix(callID, "gemini_call_") {
				fnResp["id"] = callID
			}
			appendContent("user", []map[string]any{{
				"functionResponse": fnResp,
			}})
		}
	}

	if dynamicMem != "" && lastUserIdx < 0 {
		appendContent("user", []map[string]any{{"text": dynamicMem}})
	}
	if len(contents) == 0 {
		contents = append(contents, geminiContent{
			Role:  "user",
			Parts: []map[string]any{{"text": " "}},
		})
	}

	encodedContents := make([]map[string]any, 0, len(contents))
	for _, c := range contents {
		encodedContents = append(encodedContents, map[string]any{
			"role":  c.Role,
			"parts": c.Parts,
		})
	}

	payload := map[string]any{
		"contents": encodedContents,
	}
	if staticSys != "" {
		payload["systemInstruction"] = map[string]any{
			"parts": []map[string]any{{"text": staticSys}},
		}
	}
	if len(req.Tools) > 0 {
		decls := make([]map[string]any, 0, len(req.Tools))
		for _, ti := range req.Tools {
			if ti == nil {
				continue
			}
			decls = append(decls, map[string]any{
				"name":        ti.Name,
				"description": ti.Desc,
				"parameters":  sanitizeSchemaForGemini(toolInfoToJSONSchema(ti)),
			})
		}
		if len(decls) > 0 {
			payload["tools"] = []map[string]any{{
				"functionDeclarations": decls,
			}}
		}
	}

	genCfg := map[string]any{}
	if req.MaxTokens > 0 {
		genCfg["maxOutputTokens"] = req.MaxTokens
	}
	if shouldEnableGeminiIncludeThoughts(req.ModelName) {
		genCfg["thinkingConfig"] = map[string]any{
			"includeThoughts": true,
		}
	}
	if len(genCfg) > 0 {
		payload["generationConfig"] = genCfg
	}

	return common.Marshal(payload)
}

type geminiStreamParser struct {
	cb          protocolStreamCallbacks
	modelParts  []map[string]any
	nextToolIdx int
}

func newGeminiStreamParser(cb protocolStreamCallbacks) protocolStreamParser {
	return &geminiStreamParser{cb: cb}
}

func (p *geminiStreamParser) emitModelParts() {
	if len(p.modelParts) > 0 && p.cb.OnNativeState != nil {
		cp := make([]map[string]any, len(p.modelParts))
		copy(cp, p.modelParts)
		p.cb.OnNativeState(extraKeyGeminiModelParts, cp)
	}
}

func (p *geminiStreamParser) appendModelPart(part map[string]any) {
	if len(part) == 0 {
		return
	}
	// Merge adjacent plain text / plain thought parts ONLY when neither carries a thoughtSignature
	// or functionCall, keeping thoughtSignature boundaries 100% lossless for ReAct replay.
	_, hasSig := part["thoughtSignature"]
	_, hasFn := part["functionCall"]
	txt, isText := part["text"].(string)
	isThought, _ := part["thought"].(bool)

	if !hasSig && !hasFn && isText && len(p.modelParts) > 0 {
		last := p.modelParts[len(p.modelParts)-1]
		_, lastHasSig := last["thoughtSignature"]
		_, lastHasFn := last["functionCall"]
		lastTxt, lastIsText := last["text"].(string)
		lastThought, _ := last["thought"].(bool)
		if !lastHasSig && !lastHasFn && lastIsText && lastThought == isThought {
			last["text"] = lastTxt + txt
			p.emitModelParts()
			return
		}
	}
	p.modelParts = append(p.modelParts, part)
	p.emitModelParts()
}

type geminiWireChunk struct {
	Candidates []struct {
		Content struct {
			Role  string `json:"role"`
			Parts []struct {
				Text             string          `json:"text"`
				Thought          bool            `json:"thought"`
				ThoughtSignature json.RawMessage `json:"thoughtSignature"`
				FunctionCall     *struct {
					ID   string         `json:"id"`
					Name string         `json:"name"`
					Args map[string]any `json:"args"`
				} `json:"functionCall"`
			} `json:"parts"`
		} `json:"content"`
		FinishReason string `json:"finishReason"`
	} `json:"candidates"`
	UsageMetadata *struct {
		PromptTokenCount        int `json:"promptTokenCount"`
		CandidatesTokenCount    int `json:"candidatesTokenCount"`
		ThoughtsTokenCount      int `json:"thoughtsTokenCount"`
		CachedContentTokenCount int `json:"cachedContentTokenCount"`
		TotalTokenCount         int `json:"totalTokenCount"`
	} `json:"usageMetadata"`
	Error *struct {
		Message string `json:"message"`
	} `json:"error"`
}

func (p *geminiStreamParser) processChunk(chunk geminiWireChunk) {
	if chunk.Error != nil && chunk.Error.Message != "" {
		if p.cb.OnError != nil {
			p.cb.OnError(chunk.Error.Message)
		}
		return
	}
	if chunk.UsageMetadata != nil && p.cb.OnUsage != nil {
		um := chunk.UsageMetadata
		compTok := um.CandidatesTokenCount
		if um.ThoughtsTokenCount > 0 && um.TotalTokenCount > 0 && um.PromptTokenCount+compTok < um.TotalTokenCount {
			compTok += um.ThoughtsTokenCount
		}
		p.cb.OnUsage(protocolUsage{
			PromptTokens:     um.PromptTokenCount,
			CompletionTokens: compTok,
			ReasoningTokens:  um.ThoughtsTokenCount,
			CacheReadTokens:  um.CachedContentTokenCount,
			TotalTokens:      um.TotalTokenCount,
		})
	}
	for _, cand := range chunk.Candidates {
		if cand.FinishReason != "" && p.cb.OnFinishReason != nil {
			p.cb.OnFinishReason(cand.FinishReason)
		}
		for _, part := range cand.Content.Parts {
			rawPart := map[string]any{}
			if len(part.ThoughtSignature) > 0 && !bytes.Equal(bytes.TrimSpace(part.ThoughtSignature), []byte("null")) {
				var sigVal any
				if err := common.Unmarshal(part.ThoughtSignature, &sigVal); err == nil && sigVal != nil {
					rawPart["thoughtSignature"] = sigVal
				}
			}
			if part.Thought {
				rawPart["thought"] = true
			}
			if part.Text != "" {
				rawPart["text"] = part.Text
				if part.Thought {
					if p.cb.OnReasoningDelta != nil {
						p.cb.OnReasoningDelta(part.Text)
					}
				} else {
					if p.cb.OnContentDelta != nil {
						p.cb.OnContentDelta(part.Text)
					}
				}
			}
			if part.FunctionCall != nil && part.FunctionCall.Name != "" {
				fnArgs := part.FunctionCall.Args
				if fnArgs == nil {
					fnArgs = map[string]any{}
				}
				fnCallMap := map[string]any{
					"name": part.FunctionCall.Name,
					"args": fnArgs,
				}
				if rawID := strings.TrimSpace(part.FunctionCall.ID); rawID != "" {
					fnCallMap["id"] = rawID
				}
				rawPart["functionCall"] = fnCallMap
				idx := p.nextToolIdx
				p.nextToolIdx++
				idxCopy := idx
				callID := strings.TrimSpace(part.FunctionCall.ID)
				if callID == "" {
					callID = fmt.Sprintf("gemini_call_%d", idx+1)
				}
				argsJSON := "{}"
				if rawArgs, mErr := common.Marshal(fnArgs); mErr == nil {
					argsJSON = string(rawArgs)
				}
				if p.cb.OnToolCallDelta != nil {
					p.cb.OnToolCallDelta(schema.ToolCall{
						Index: &idxCopy,
						ID:    callID,
						Type:  "function",
						Function: schema.FunctionCall{
							Name:      part.FunctionCall.Name,
							Arguments: argsJSON,
						},
					})
				}
			}
			if len(rawPart) > 0 {
				p.appendModelPart(rawPart)
			}
		}
	}
}

func (p *geminiStreamParser) Feed(rawLine []byte) {
	trimmed := bytes.TrimSpace(rawLine)
	if len(trimmed) == 0 || bytes.Equal(trimmed, []byte("[DONE]")) {
		return
	}
	if trimmed[0] == '[' {
		var list []geminiWireChunk
		if err := common.Unmarshal(trimmed, &list); err == nil {
			for _, item := range list {
				p.processChunk(item)
			}
		}
		return
	}
	var chunk geminiWireChunk
	if err := common.Unmarshal(trimmed, &chunk); err != nil {
		return
	}
	p.processChunk(chunk)
}

func (p *geminiStreamParser) Flush() {
	p.emitModelParts()
}
