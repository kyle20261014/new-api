package agentkit

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/internal/mowan/workspace"
	einomodel "github.com/cloudwego/eino/components/model"
	"github.com/cloudwego/eino/schema"
)

// ============================================================================
// Gateway Internal Bridge Contracts (Wired by controller/workspace_agentkit_relay.go)
// ============================================================================

type InternalToolChatRelayRequest struct {
	UserID           int
	ModelName        string
	RoutingStrategy  string
	ManualChannelID  *int
	ParticipatingIDs []int
	OrderedGroups    []string
	SpeedTier        string
	PayloadJSON      []byte
	OnRawSSELine     func(data []byte) error
}

type InternalToolChatRelayResult struct {
	ChannelID        int
	ChannelName      string
	UsingGroup       string
	PromptTokens     int
	CompletionTokens int
	ReasoningTokens  int
	TotalTokens      int
	QuotaCost        int64
	ErrorMessage     string
	StatusCode       int
}

type InternalToolChatRelayFunc func(ctx context.Context, req InternalToolChatRelayRequest) (*InternalToolChatRelayResult, error)

type WebSearchRequest struct {
	UserID int
	Query  string
	Count  int
}

type WebSearchResult struct {
	RawJSON   string `json:"raw_json"`
	QuotaCost int64  `json:"quota_cost"`
}

type WebSearchFunc func(ctx context.Context, req WebSearchRequest) (*WebSearchResult, error)

type WebFetchRequest struct {
	UserID int
	URL    string
}

type WebFetchResult struct {
	Title     string `json:"title"`
	Content   string `json:"content"`
	RawJSON   string `json:"raw_json"`
	QuotaCost int64  `json:"quota_cost"`
}

type WebFetchFunc func(ctx context.Context, req WebFetchRequest) (*WebFetchResult, error)

type MediaGenerationRequest struct {
	UserID         int
	ConversationID string
	Kind           string // image | video | audio
	ModelName      string
	Prompt         string
	Count          int
	Size           string
	DurationSec    int
	Voice          string
}

type MediaGenerationItem struct {
	URL          string `json:"url"`
	AssetID      string `json:"asset_id,omitempty"`
	StudioTaskID string `json:"studio_task_id,omitempty"`
	MimeType     string `json:"mime_type,omitempty"`
	Filename     string `json:"filename,omitempty"`
	TaskID       string `json:"task_id,omitempty"`
	Status       string `json:"status,omitempty"`
	ModelName    string `json:"model_name,omitempty"`
}

type MediaGenerationResult struct {
	Kind         string                `json:"kind"`
	ModelName    string                `json:"model_name"`
	TaskID       string                `json:"task_id,omitempty"`
	StudioTaskID string                `json:"studio_task_id,omitempty"`
	Status       string                `json:"status"`
	Items        []MediaGenerationItem `json:"items"`
	QuotaCost    int64                 `json:"quota_cost"`
	Message      string                `json:"message,omitempty"`
}

type MediaGenerationFunc func(ctx context.Context, req MediaGenerationRequest) (*MediaGenerationResult, error)

var (
	bridgeMu            sync.RWMutex
	toolChatRelayExec   InternalToolChatRelayFunc
	webSearchExec       WebSearchFunc
	webFetchExec        WebFetchFunc
	mediaGenerationExec MediaGenerationFunc
)

func SetToolChatRelayExecutor(fn InternalToolChatRelayFunc) {
	bridgeMu.Lock()
	defer bridgeMu.Unlock()
	toolChatRelayExec = fn
}

func getToolChatRelayExecutor() InternalToolChatRelayFunc {
	bridgeMu.RLock()
	defer bridgeMu.RUnlock()
	return toolChatRelayExec
}

func SetWebSearchExecutor(fn WebSearchFunc) {
	bridgeMu.Lock()
	defer bridgeMu.Unlock()
	webSearchExec = fn
}

func getWebSearchExecutor() WebSearchFunc {
	bridgeMu.RLock()
	defer bridgeMu.RUnlock()
	return webSearchExec
}

func SetWebFetchExecutor(fn WebFetchFunc) {
	bridgeMu.Lock()
	defer bridgeMu.Unlock()
	webFetchExec = fn
}

func getWebFetchExecutor() WebFetchFunc {
	bridgeMu.RLock()
	defer bridgeMu.RUnlock()
	return webFetchExec
}

func SetMediaGenerationExecutor(fn MediaGenerationFunc) {
	bridgeMu.Lock()
	defer bridgeMu.Unlock()
	mediaGenerationExec = fn
}

func getMediaGenerationExecutor() MediaGenerationFunc {
	bridgeMu.RLock()
	defer bridgeMu.RUnlock()
	return mediaGenerationExec
}

// ============================================================================
// OpenAI Streaming Chunk Parser (Supports Content + Reasoning + ToolCalls + Usage)
// ============================================================================

type openAIToolCallDelta struct {
	Index    *int   `json:"index"`
	ID       string `json:"id"`
	Type     string `json:"type"`
	Function struct {
		Name      string `json:"name"`
		Arguments string `json:"arguments"`
	} `json:"function"`
}

type openAIToolStreamChunk struct {
	Choices []struct {
		Delta struct {
			Content          string                `json:"content"`
			ReasoningContent string                `json:"reasoning_content"`
			Reasoning        string                `json:"reasoning"`
			ToolCalls        []openAIToolCallDelta `json:"tool_calls"`
		} `json:"delta"`
		Message struct {
			Content          string                `json:"content"`
			ReasoningContent string                `json:"reasoning_content"`
			ToolCalls        []openAIToolCallDelta `json:"tool_calls"`
		} `json:"message"`
		FinishReason string `json:"finish_reason"`
	} `json:"choices"`
	Usage *struct {
		PromptTokens            int `json:"prompt_tokens"`
		CompletionTokens        int `json:"completion_tokens"`
		TotalTokens             int `json:"total_tokens"`
		CompletionTokensDetails *struct {
			ReasoningTokens int `json:"reasoning_tokens"`
		} `json:"completion_tokens_details"`
	} `json:"usage"`
	Error *struct {
		Message string `json:"message"`
	} `json:"error"`
}

// ============================================================================
// GatewayChatModel — implements cloudwego/eino ToolCallingChatModel over real Gateway Relay
// ============================================================================

type GatewayChatModelConfig struct {
	UserID       int
	ModelName    string
	SpeedTier    string
	Routing      *workspace.ResolvedUserRouting
	RelayFunc    InternalToolChatRelayFunc
	OnUsageEvent func(usage GatewayCallUsage)
}

type GatewayCallUsage struct {
	PromptTokens     int
	CompletionTokens int
	ReasoningTokens  int
	TotalTokens      int
	QuotaCost        int64
	ChannelID        int
	ChannelName      string
}

type GatewayChatModel struct {
	cfg        GatewayChatModelConfig
	tools      []*schema.ToolInfo
	inFlightWG *sync.WaitGroup
}

var _ einomodel.ToolCallingChatModel = (*GatewayChatModel)(nil)

func NewGatewayChatModel(cfg GatewayChatModelConfig) *GatewayChatModel {
	if cfg.RelayFunc == nil {
		cfg.RelayFunc = getToolChatRelayExecutor()
	}
	return &GatewayChatModel{
		cfg:        cfg,
		inFlightWG: &sync.WaitGroup{},
	}
}

func (m *GatewayChatModel) WithTools(tools []*schema.ToolInfo) (einomodel.ToolCallingChatModel, error) {
	cloned := make([]*schema.ToolInfo, len(tools))
	copy(cloned, tools)
	return &GatewayChatModel{
		cfg:        m.cfg,
		tools:      cloned,
		inFlightWG: m.inFlightWG,
	}, nil
}

// WaitInFlight waits up to timeout for any in-flight relay goroutines started by Stream
// to finish billing settlement and invoke OnUsageEvent before callers snapshot usage.
func (m *GatewayChatModel) WaitInFlight(timeout time.Duration) {
	if m == nil || m.inFlightWG == nil {
		return
	}
	done := make(chan struct{})
	go func() {
		m.inFlightWG.Wait()
		close(done)
	}()
	if timeout <= 0 {
		<-done
		return
	}
	select {
	case <-done:
	case <-time.After(timeout):
	}
}

func (m *GatewayChatModel) Generate(ctx context.Context, input []*schema.Message, opts ...einomodel.Option) (*schema.Message, error) {
	sr, err := m.Stream(ctx, input, opts...)
	if err != nil {
		return nil, err
	}
	defer sr.Close()

	var (
		contentBuf   strings.Builder
		reasoningBuf strings.Builder
		toolByIdx    = map[int]*schema.ToolCall{}
		finishReason string
		usageMeta    *schema.TokenUsage
	)
	for {
		chunk, rErr := sr.Recv()
		if errors.Is(rErr, io.EOF) {
			break
		}
		if rErr != nil {
			return nil, rErr
		}
		if chunk == nil {
			continue
		}
		contentBuf.WriteString(chunk.Content)
		reasoningBuf.WriteString(chunk.ReasoningContent)
		for _, tc := range chunk.ToolCalls {
			idx := 0
			if tc.Index != nil {
				idx = *tc.Index
			} else {
				idx = len(toolByIdx)
			}
			cur, ok := toolByIdx[idx]
			if !ok {
				idxCopy := idx
				cur = &schema.ToolCall{Index: &idxCopy, Type: "function"}
				toolByIdx[idx] = cur
			}
			if tc.ID != "" {
				cur.ID = tc.ID
			}
			if tc.Type != "" {
				cur.Type = tc.Type
			}
			if tc.Function.Name != "" {
				cur.Function.Name += tc.Function.Name
			}
			if tc.Function.Arguments != "" {
				cur.Function.Arguments += tc.Function.Arguments
			}
		}
		if chunk.ResponseMeta != nil {
			if chunk.ResponseMeta.FinishReason != "" {
				finishReason = chunk.ResponseMeta.FinishReason
			}
			if chunk.ResponseMeta.Usage != nil {
				usageMeta = chunk.ResponseMeta.Usage
			}
		}
	}

	indices := make([]int, 0, len(toolByIdx))
	for idx := range toolByIdx {
		indices = append(indices, idx)
	}
	sort.Ints(indices)
	toolCalls := make([]schema.ToolCall, 0, len(indices))
	for _, idx := range indices {
		tc := *toolByIdx[idx]
		if tc.ID == "" {
			tc.ID = fmt.Sprintf("call_%d", idx+1)
		}
		toolCalls = append(toolCalls, tc)
	}

	return &schema.Message{
		Role:             schema.Assistant,
		Content:          contentBuf.String(),
		ReasoningContent: reasoningBuf.String(),
		ToolCalls:        toolCalls,
		ResponseMeta: &schema.ResponseMeta{
			FinishReason: finishReason,
			Usage:        usageMeta,
		},
	}, nil
}

func (m *GatewayChatModel) Stream(ctx context.Context, input []*schema.Message, opts ...einomodel.Option) (*schema.StreamReader[*schema.Message], error) {
	relayFn := m.cfg.RelayFunc
	if relayFn == nil {
		relayFn = getToolChatRelayExecutor()
	}
	if relayFn == nil {
		return nil, errors.New("gateway chat relay executor is not initialized")
	}

	commonOpts := einomodel.GetCommonOptions(&einomodel.Options{
		Model: &m.cfg.ModelName,
		Tools: m.tools,
	}, opts...)

	modelName := m.cfg.ModelName
	if commonOpts.Model != nil && strings.TrimSpace(*commonOpts.Model) != "" {
		modelName = strings.TrimSpace(*commonOpts.Model)
	}
	activeTools := m.tools
	if commonOpts.Tools != nil {
		activeTools = commonOpts.Tools
	}

	payloadMap := map[string]any{
		"model":    modelName,
		"messages": einoMessagesToOpenAI(input),
		"stream":   true,
		"stream_options": map[string]any{
			"include_usage": true,
		},
	}
	if len(activeTools) > 0 {
		payloadMap["tools"] = einoToolsToOpenAI(activeTools)
		payloadMap["tool_choice"] = "auto"
	}
	if m.cfg.SpeedTier == "turbo" || m.cfg.SpeedTier == "fast" || m.cfg.SpeedTier == "priority" {
		payloadMap["service_tier"] = "priority"
	} else if m.cfg.SpeedTier == "flex" {
		payloadMap["service_tier"] = "flex"
	}
	if commonOpts.MaxTokens != nil && *commonOpts.MaxTokens > 0 {
		payloadMap["max_tokens"] = *commonOpts.MaxTokens
	}

	payloadBytes, err := common.Marshal(payloadMap)
	if err != nil {
		return nil, fmt.Errorf("marshal gateway relay payload: %w", err)
	}

	sr, sw := schema.Pipe[*schema.Message](32)
	if m.inFlightWG != nil {
		m.inFlightWG.Add(1)
	}
	go func() {
		if m.inFlightWG != nil {
			defer m.inFlightWG.Done()
		}
		defer sw.Close()

		var (
			splitter     workspace.ThinkTagSplitter
			promptTok    int
			compTok      int
			reasonTok    int
			totalTok     int
			streamErrMsg string
			finishReason string
		)

		var strat string
		var manualID *int
		var partIDs []int
		var orderedGroups []string
		if m.cfg.Routing != nil {
			strat = m.cfg.Routing.Strategy
			manualID = m.cfg.Routing.ManualChannelID
			partIDs = m.cfg.Routing.ParticipatingChannels
			orderedGroups = m.cfg.Routing.OrderedCandidateGroups
		}

		res, relayErr := relayFn(ctx, InternalToolChatRelayRequest{
			UserID:           m.cfg.UserID,
			ModelName:        modelName,
			RoutingStrategy:  strat,
			ManualChannelID:  manualID,
			ParticipatingIDs: partIDs,
			OrderedGroups:    orderedGroups,
			SpeedTier:        m.cfg.SpeedTier,
			PayloadJSON:      payloadBytes,
			OnRawSSELine: func(rawLine []byte) error {
				trimmed := bytes.TrimSpace(rawLine)
				if len(trimmed) == 0 || bytes.Equal(trimmed, []byte("[DONE]")) {
					return nil
				}
				var chunk openAIToolStreamChunk
				if uErr := common.Unmarshal(trimmed, &chunk); uErr != nil {
					return nil
				}
				if chunk.Error != nil && chunk.Error.Message != "" {
					streamErrMsg = chunk.Error.Message
					return nil
				}
				if chunk.Usage != nil {
					if chunk.Usage.PromptTokens > 0 {
						promptTok = chunk.Usage.PromptTokens
					}
					if chunk.Usage.CompletionTokens > 0 {
						compTok = chunk.Usage.CompletionTokens
					}
					if chunk.Usage.TotalTokens > 0 {
						totalTok = chunk.Usage.TotalTokens
					}
					if chunk.Usage.CompletionTokensDetails != nil && chunk.Usage.CompletionTokensDetails.ReasoningTokens > 0 {
						reasonTok = chunk.Usage.CompletionTokensDetails.ReasoningTokens
					}
				}
				for _, choice := range chunk.Choices {
					if choice.FinishReason != "" {
						finishReason = choice.FinishReason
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
						rSplit, cSplit = splitter.Feed(cRaw)
					}
					combinedReasoning := rText + rSplit

					rawCalls := choice.Delta.ToolCalls
					if len(rawCalls) == 0 {
						rawCalls = choice.Message.ToolCalls
					}
					var einoCalls []schema.ToolCall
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
						einoCalls = append(einoCalls, schema.ToolCall{
							Index: &idxCopy,
							ID:    tc.ID,
							Type:  tType,
							Function: schema.FunctionCall{
								Name:      tc.Function.Name,
								Arguments: tc.Function.Arguments,
							},
						})
					}
					if combinedReasoning != "" || cSplit != "" || len(einoCalls) > 0 {
						sw.Send(&schema.Message{
							Role:             schema.Assistant,
							Content:          cSplit,
							ReasoningContent: combinedReasoning,
							ToolCalls:        einoCalls,
						}, nil)
					}
				}
				return nil
			},
		})

		remR, remC := splitter.Flush()
		if remR != "" || remC != "" {
			sw.Send(&schema.Message{
				Role:             schema.Assistant,
				Content:          remC,
				ReasoningContent: remR,
			}, nil)
		}

		usage := GatewayCallUsage{
			PromptTokens:     promptTok,
			CompletionTokens: compTok,
			ReasoningTokens:  reasonTok,
			TotalTokens:      totalTok,
		}
		if res != nil {
			if res.PromptTokens > 0 {
				usage.PromptTokens = res.PromptTokens
			}
			if res.CompletionTokens > 0 {
				usage.CompletionTokens = res.CompletionTokens
			}
			if res.ReasoningTokens > 0 {
				usage.ReasoningTokens = res.ReasoningTokens
			}
			if res.TotalTokens > 0 {
				usage.TotalTokens = res.TotalTokens
			}
			usage.QuotaCost = res.QuotaCost
			usage.ChannelID = res.ChannelID
			usage.ChannelName = res.ChannelName
		}
		if usage.TotalTokens == 0 {
			usage.TotalTokens = usage.PromptTokens + usage.CompletionTokens
		}
		if m.cfg.OnUsageEvent != nil {
			m.cfg.OnUsageEvent(usage)
		}

		sw.Send(&schema.Message{
			Role: schema.Assistant,
			ResponseMeta: &schema.ResponseMeta{
				FinishReason: finishReason,
				Usage: &schema.TokenUsage{
					PromptTokens:     usage.PromptTokens,
					CompletionTokens: usage.CompletionTokens,
					TotalTokens:      usage.TotalTokens,
				},
			},
		}, nil)

		if relayErr != nil {
			sw.Send(nil, relayErr)
			return
		}
		if streamErrMsg != "" {
			sw.Send(nil, errors.New(streamErrMsg))
			return
		}
	}()

	return sr, nil
}

func einoMessagesToOpenAI(msgs []*schema.Message) []map[string]any {
	out := make([]map[string]any, 0, len(msgs))
	for _, m := range msgs {
		if m == nil {
			continue
		}
		item := map[string]any{
			"role": string(m.Role),
		}
		if m.Extra != nil {
			if rawContent, ok := m.Extra["openai_content"]; ok {
				item["content"] = rawContent
			} else {
				item["content"] = m.Content
			}
		} else {
			item["content"] = m.Content
		}
		if m.Role == schema.Tool {
			item["tool_call_id"] = m.ToolCallID
			if m.ToolName != "" {
				item["name"] = m.ToolName
			}
		}
		if len(m.ToolCalls) > 0 {
			// DeepSeek thinking models (e.g. deepseek-flash, deepseek-v4-pro) require
			// assistant tool-call turns to pass reasoning_content back verbatim.
			if m.Role == schema.Assistant && m.ReasoningContent != "" {
				item["reasoning_content"] = m.ReasoningContent
			}
			calls := make([]map[string]any, 0, len(m.ToolCalls))
			for _, tc := range m.ToolCalls {
				tType := tc.Type
				if tType == "" {
					tType = "function"
				}
				calls = append(calls, map[string]any{
					"id":   tc.ID,
					"type": tType,
					"function": map[string]any{
						"name":      tc.Function.Name,
						"arguments": tc.Function.Arguments,
					},
				})
			}
			item["tool_calls"] = calls
		}
		out = append(out, item)
	}
	return out
}

func einoToolsToOpenAI(tools []*schema.ToolInfo) []map[string]any {
	out := make([]map[string]any, 0, len(tools))
	for _, ti := range tools {
		if ti == nil {
			continue
		}
		params := map[string]any{
			"type":       "object",
			"properties": map[string]any{},
		}
		if ti.ParamsOneOf != nil {
			if js, err := ti.ParamsOneOf.ToJSONSchema(); err == nil && js != nil {
				if raw, mErr := common.Marshal(js); mErr == nil {
					var parsed map[string]any
					if uErr := common.Unmarshal(raw, &parsed); uErr == nil && len(parsed) > 0 {
						params = parsed
					}
				}
			}
		}
		out = append(out, map[string]any{
			"type": "function",
			"function": map[string]any{
				"name":        ti.Name,
				"description": ti.Desc,
				"parameters":  params,
			},
		})
	}
	return out
}
