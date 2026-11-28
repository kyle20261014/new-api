package controller

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"mime/multipart"
	"net/http"
	"net/textproto"
	"net/url"
	"strings"
	"sync"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	hostdto "github.com/QuantumNous/new-api/dto"
	"github.com/QuantumNous/new-api/internal/mowan/smartrouting"
	"github.com/QuantumNous/new-api/internal/mowan/workspace"
	"github.com/QuantumNous/new-api/middleware"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/QuantumNous/new-api/service"
	"github.com/gin-gonic/gin"
)

var registerWorkspaceRelayOnce sync.Once

// RegisterWorkspaceRelayExecutors binds the workspace chat and audio transcription seams
// to the real in-process gateway Relay, smart routing, channel constraints, and billing engine.
func RegisterWorkspaceRelayExecutors() {
	registerWorkspaceRelayOnce.Do(func() {
		workspace.SetChatRelayExecutor(executeWorkspaceChatRelay)
		workspace.SetAudioTranscribeExecutor(executeWorkspaceAudioTranscribe)
	})
}

// streamingRelayWriter implements http.ResponseWriter + http.Flusher, forwarding OpenAI SSE
// lines incrementally to onData while capturing non-SSE JSON error payloads cleanly.
type streamingRelayWriter struct {
	header   http.Header
	status   int
	wroteHdr bool
	isSSE    bool
	lineBuf  bytes.Buffer
	jsonBuf  bytes.Buffer
	onData   func([]byte) error
}

func newStreamingRelayWriter(onData func([]byte) error) *streamingRelayWriter {
	return &streamingRelayWriter{
		header: http.Header{},
		status: http.StatusOK,
		onData: onData,
	}
}

func (w *streamingRelayWriter) Header() http.Header { return w.header }

func (w *streamingRelayWriter) WriteHeader(code int) {
	if w.wroteHdr {
		return
	}
	w.status = code
	w.wroteHdr = true
	ct := strings.ToLower(w.header.Get("Content-Type"))
	w.isSSE = strings.Contains(ct, "text/event-stream")
}

func (w *streamingRelayWriter) Write(p []byte) (int, error) {
	if !w.wroteHdr {
		w.WriteHeader(http.StatusOK)
	}
	if !w.isSSE {
		// Re-check in case upstream wrote SSE framing without Content-Type header yet.
		trimmed := bytes.TrimSpace(p)
		if bytes.HasPrefix(trimmed, []byte("data:")) || bytes.HasPrefix(trimmed, []byte("event:")) {
			w.isSSE = true
		}
	}
	if !w.isSSE {
		_, _ = w.jsonBuf.Write(p)
		return len(p), nil
	}
	_, _ = w.lineBuf.Write(p)
	for {
		data := w.lineBuf.Bytes()
		idx := bytes.IndexByte(data, '\n')
		if idx < 0 {
			break
		}
		line := strings.TrimSpace(string(data[:idx]))
		w.lineBuf.Next(idx + 1)
		if line == "" || strings.HasPrefix(line, ":") {
			continue
		}
		if payload, ok := strings.CutPrefix(line, "data:"); ok {
			trimmed := strings.TrimSpace(payload)
			if trimmed != "" && w.onData != nil {
				if err := w.onData([]byte(trimmed)); err != nil {
					return len(p), err
				}
			}
		}
	}
	return len(p), nil
}

func (w *streamingRelayWriter) Flush() {}

func (w *streamingRelayWriter) flushRemaining() {
	if w.isSSE && w.lineBuf.Len() > 0 {
		line := strings.TrimSpace(w.lineBuf.String())
		w.lineBuf.Reset()
		if payload, ok := strings.CutPrefix(line, "data:"); ok && w.onData != nil {
			trimmed := strings.TrimSpace(payload)
			if trimmed != "" {
				_ = w.onData([]byte(trimmed))
			}
		}
	} else if !w.isSSE && w.status < 400 && w.jsonBuf.Len() > 0 && w.onData != nil {
		// Upstream returned a synchronous JSON chat completion payload instead of SSE.
		_ = w.onData(w.jsonBuf.Bytes())
	}
}

func extractRelayErrorMessage(raw []byte, fallbackStatus int) string {
	var parsed struct {
		Error struct {
			Message string `json:"message"`
		} `json:"error"`
		Message string `json:"message"`
	}
	if common.Unmarshal(raw, &parsed) == nil {
		if parsed.Error.Message != "" {
			return parsed.Error.Message
		}
		if parsed.Message != "" {
			return parsed.Message
		}
	}
	trimmed := strings.TrimSpace(string(raw))
	if trimmed != "" && len(trimmed) < 300 {
		return trimmed
	}
	return fmt.Sprintf("upstream gateway error (HTTP %d)", fallbackStatus)
}

func resolveWorkspaceRelayEndpoint(protocol, modelName string) (routePattern string, requestURI string, format types.RelayFormat, defaultHeaders map[string]string) {
	switch strings.TrimSpace(protocol) {
	case workspace.ChatProtocolClaudeMessages:
		return "/v1/messages", "/v1/messages", types.RelayFormatClaude, map[string]string{
			"anthropic-version": "2023-06-01",
		}
	case workspace.ChatProtocolOpenAIResponses:
		return "/v1/responses", "/v1/responses", types.RelayFormatOpenAIResponses, nil
	case workspace.ChatProtocolGeminiNative:
		escaped := url.PathEscape(strings.TrimSpace(modelName))
		reqURI := fmt.Sprintf("/v1beta/models/%s:streamGenerateContent?alt=sse", escaped)
		return "/v1beta/models/*path", reqURI, types.RelayFormatGemini, nil
	default:
		return "/v1/chat/completions", "/v1/chat/completions", types.RelayFormatOpenAI, nil
	}
}

func executeWorkspaceChatRelay(ctx context.Context, req workspace.InternalChatRelayRequest) (*workspace.InternalChatRelayResult, error) {
	user, err := model.GetUserById(req.UserID, false)
	if err != nil {
		return nil, fmt.Errorf("load workspace user: %w", err)
	}
	if user.Status != common.UserStatusEnabled {
		return nil, errors.New("user account is disabled")
	}

	routePattern, requestURI, relayFormat, defaultHeaders := resolveWorkspaceRelayEndpoint(req.Protocol, req.ModelName)
	httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, requestURI, bytes.NewReader(req.PayloadJSON))
	if err != nil {
		return nil, err
	}
	httpReq.RequestURI = requestURI
	httpReq.Header.Set("Content-Type", "application/json")
	for k, v := range defaultHeaders {
		if strings.TrimSpace(v) != "" {
			httpReq.Header.Set(k, v)
		}
	}
	for k, v := range req.Headers {
		if strings.TrimSpace(k) != "" && strings.TrimSpace(v) != "" {
			httpReq.Header.Set(k, v)
		}
	}
	httpReq.RemoteAddr = "127.0.0.1:0"

	// Build temporary smart routing policy matching user's saved model routing preferences (A3/A6).
	var routingRow *model.TokenRouting
	if req.RoutingStrategy != "manual" && len(req.OrderedGroups) > 0 {
		strat := req.RoutingStrategy
		switch strat {
		case "balanced", "price", "speed", "success":
		default:
			strat = "balanced"
		}
		policy := smartrouting.Policy{
			SchemaVersion: 1,
			Mode:          "smart",
			Strategy:      "custom",
			Models: map[string]smartrouting.ModelPolicy{
				req.ModelName: {
					Strategy: strat,
					Groups:   req.OrderedGroups,
				},
			},
		}
		if canonical, pErr := policy.CanonicalJSON(); pErr == nil {
			routingRow = &model.TokenRouting{
				SchemaVersion: 1,
				Mode:          "smart",
				PolicyJSON:    canonical,
				Version:       1,
			}
		}
	}

	res := &workspace.InternalChatRelayResult{StatusCode: http.StatusOK}
	writer := newStreamingRelayWriter(req.OnRawSSELine)

	engine := gin.New()
	engine.POST(routePattern,
		middleware.BodyStorageCleanup(),
		func(c *gin.Context) {
			c.Set("id", user.Id)
			c.Set("role", user.Role)
			c.Set(service.WorkspaceInternalRelayKey, true)
			if req.ManualChannelID == nil || *req.ManualChannelID <= 0 {
				if sessKey := strings.TrimSpace(req.SessionKey); sessKey != "" {
					c.Set(service.WorkspaceSessionKeyCtxKey, sessKey)
				}
			}
			c.Set(common.RequestIdKey, common.GetUUID())
			user.ToBaseUser().WriteContext(c)
			_ = middleware.SetupContextForToken(c, &model.Token{
				UserId:         user.Id,
				Name:           "workspace-chat",
				Group:          user.Group,
				Status:         common.TokenStatusEnabled,
				ExpiredTime:    -1,
				UnlimitedQuota: true,
			})
			usingGroup := user.Group
			if len(req.OrderedGroups) > 0 {
				usingGroup = req.OrderedGroups[0]
			}
			common.SetContextKey(c, constant.ContextKeyUsingGroup, usingGroup)

			constraints := service.GetChannelConstraints(c)
			if req.ManualChannelID != nil && *req.ManualChannelID > 0 {
				// Manual lock: single attempt on chosen channel with zero failover (A3).
				c.Set(service.WorkspaceRetryLimitCtxKey, 0)
				constraints.AddPin(hostdto.ChannelPin{
					ChannelId: *req.ManualChannelID,
					Source:    hostdto.PinSourceToken,
					Rank:      hostdto.PinRankToken,
					RetryMode: hostdto.PinRetrySingleAttempt,
				})
			} else {
				if req.FailoverRetries != nil {
					c.Set(service.WorkspaceRetryLimitCtxKey, *req.FailoverRetries)
				}
				if len(req.ParticipatingIDs) > 0 {
					// Enforce user-configured participating channel subset!
					constraints.AddFilter(hostdto.ChannelFilter{
						Kind:              hostdto.FilterAllowedChannelIDs,
						AllowedChannelIDs: req.ParticipatingIDs,
					})
				}
			}

			if routingRow != nil && (req.ManualChannelID == nil || *req.ManualChannelID <= 0) {
				c.Set("mowan_routing_playground", true)
				c.Set(smartrouting.ContextKey, routingRow)
			}

			c.Next()

			res.ChannelID = c.GetInt("channel_id")
			res.ChannelName = c.GetString("channel_name")
			res.UsingGroup = common.GetContextKeyString(c, constant.ContextKeyUsingGroup)
			res.QuotaCost = int64(c.GetInt("mowan_settled_quota"))
			if v := c.GetInt("mowan_settled_prompt_tokens"); v > 0 {
				res.PromptTokens = v
			}
			if v := c.GetInt("mowan_settled_completion_tokens"); v > 0 {
				res.CompletionTokens = v
			}
			if v := c.GetInt("mowan_settled_total_tokens"); v > 0 {
				res.TotalTokens = v
			}
			if v := c.GetInt("mowan_settled_reasoning_tokens"); v > 0 {
				res.ReasoningTokens = v
			}
			if v := c.GetInt("mowan_settled_cache_read_tokens"); v > 0 {
				res.CacheReadTokens = v
			}
			if v := c.GetInt("mowan_settled_cache_creation_tokens"); v > 0 {
				res.CacheCreationTokens = v
			}
		},
		middleware.SystemPerformanceCheck(),
		middleware.RoutingModelRequestRateLimit(),
		middleware.Distribute(),
		func(c *gin.Context) {
			Relay(c, relayFormat)
		},
	)

	engine.ServeHTTP(writer, httpReq)
	writer.flushRemaining()
	res.StatusCode = writer.status

	if writer.status >= 400 {
		res.ErrorMessage = extractRelayErrorMessage(writer.jsonBuf.Bytes(), writer.status)
		return res, errors.New(res.ErrorMessage)
	}
	return res, nil
}

func executeWorkspaceAudioTranscribe(ctx context.Context, req workspace.InternalAudioTranscribeRequest) (*workspace.InternalAudioTranscribeResult, error) {
	user, err := model.GetUserById(req.UserID, false)
	if err != nil {
		return nil, fmt.Errorf("load workspace user: %w", err)
	}
	if user.Status != common.UserStatusEnabled {
		return nil, errors.New("user account is disabled")
	}

	var body bytes.Buffer
	mw := multipart.NewWriter(&body)
	h := make(textproto.MIMEHeader)
	h.Set("Content-Disposition", fmt.Sprintf(`form-data; name="file"; filename="%s"`, strings.ReplaceAll(req.Filename, `"`, "")))
	ct := strings.TrimSpace(req.ContentType)
	if ct == "" {
		ct = "audio/webm"
	}
	h.Set("Content-Type", ct)
	part, err := mw.CreatePart(h)
	if err != nil {
		return nil, err
	}
	if _, err := part.Write(req.AudioBytes); err != nil {
		return nil, err
	}
	_ = mw.WriteField("model", req.ModelName)
	_ = mw.WriteField("response_format", "json")
	if req.Language != "" {
		_ = mw.WriteField("language", req.Language)
	}
	if req.Prompt != "" {
		_ = mw.WriteField("prompt", req.Prompt)
	}
	if err := mw.Close(); err != nil {
		return nil, err
	}

	httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, "/v1/audio/transcriptions", bytes.NewReader(body.Bytes()))
	if err != nil {
		return nil, err
	}
	httpReq.RequestURI = "/v1/audio/transcriptions"
	httpReq.Header.Set("Content-Type", mw.FormDataContentType())
	httpReq.RemoteAddr = "127.0.0.1:0"

	result := &workspace.InternalAudioTranscribeResult{ModelName: req.ModelName}
	rec := newStreamingRelayWriter(nil)

	engine := gin.New()
	engine.POST("/v1/audio/transcriptions",
		middleware.BodyStorageCleanup(),
		func(c *gin.Context) {
			c.Set("id", user.Id)
			c.Set("role", user.Role)
			c.Set("mowan_workspace_internal_relay", true)
			c.Set(common.RequestIdKey, common.GetUUID())
			user.ToBaseUser().WriteContext(c)
			_ = middleware.SetupContextForToken(c, &model.Token{
				UserId:         user.Id,
				Name:           "workspace-audio-stt",
				Group:          user.Group,
				Status:         common.TokenStatusEnabled,
				ExpiredTime:    -1,
				UnlimitedQuota: true,
			})
			common.SetContextKey(c, constant.ContextKeyUsingGroup, user.Group)
			c.Next()
			result.ChannelID = c.GetInt("channel_id")
			result.ChannelName = c.GetString("channel_name")
			result.QuotaCost = int64(c.GetInt("mowan_settled_quota"))
		},
		middleware.SystemPerformanceCheck(),
		middleware.RoutingModelRequestRateLimit(),
		middleware.Distribute(),
		func(c *gin.Context) {
			Relay(c, types.RelayFormatOpenAIAudio)
		},
	)

	engine.ServeHTTP(rec, httpReq)
	rawResp := rec.jsonBuf.Bytes()
	if rec.status >= 400 {
		return nil, errors.New(extractRelayErrorMessage(rawResp, rec.status))
	}

	var parsed struct {
		Text string `json:"text"`
	}
	if err := common.Unmarshal(rawResp, &parsed); err == nil && strings.TrimSpace(parsed.Text) != "" {
		result.Text = strings.TrimSpace(parsed.Text)
		return result, nil
	}
	// Some OpenAI-compatible STT providers return plain text when response_format is ignored.
	trimmed := strings.TrimSpace(string(rawResp))
	if trimmed != "" && !strings.HasPrefix(trimmed, "{") {
		result.Text = trimmed
		return result, nil
	}
	result.Text = strings.TrimSpace(parsed.Text)
	return result, nil
}
