package workspace

import (
	"bufio"
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"math"
	"net/http"
	"slices"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/middleware"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/tokenkit"
	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

const (
	DefaultMaxChatSubmitTokens = 500_000
	HardMaxChatSubmitTokens    = math.MaxInt32 / 2 // aligns with relay/helper/valid_request.go maxTokensLimit
	maxInlineImageBytes        = MaxAssetImageBytes
	maxInlineTextDocBytes      = 512 * 1024 // 512 KB inline text excerpt when Wave-2 docproc is not attached
)

// InternalChatRelayRequest carries a fully validated chat request into the real gateway Relay.
type InternalChatRelayRequest struct {
	UserID           int
	ModelName        string
	Protocol         string // openai_chat | claude_messages | openai_responses | gemini_native (empty defaults to openai_chat)
	SessionKey       string // stable conversation session key for prefer channel affinity
	FailoverRetries  *int   // optional bounded workspace failover retries (0..5); ignored when ManualChannelID is set
	Headers          map[string]string
	RoutingStrategy  string
	ManualChannelID  *int
	ParticipatingIDs []int
	OrderedGroups    []string
	SpeedTier        string
	PayloadJSON      []byte
	OnRawSSELine     func(data []byte) error
}

// InternalChatRelayResult returns real channel attribution and settled billing/usage from gateway Relay.
type InternalChatRelayResult struct {
	ChannelID           int
	ChannelName         string
	UsingGroup          string
	PromptTokens        int
	CompletionTokens    int
	ReasoningTokens     int
	CacheReadTokens     int
	CacheCreationTokens int
	TotalTokens         int
	QuotaCost           int64
	ErrorMessage        string
	StatusCode          int
}

type InternalChatRelayFunc func(ctx context.Context, req InternalChatRelayRequest) (*InternalChatRelayResult, error)

// InternalAudioTranscribeRequest carries an audio clip to the internal gateway /v1/audio/transcriptions Relay.
type InternalAudioTranscribeRequest struct {
	UserID      int
	ModelName   string
	Filename    string
	ContentType string
	AudioBytes  []byte
	Language    string
	Prompt      string
}

type InternalAudioTranscribeResult struct {
	Text             string
	ModelName        string
	ChannelID        int
	ChannelName      string
	QuotaCost        int64
	PromptTokens     int
	CompletionTokens int
}

type InternalAudioTranscribeFunc func(ctx context.Context, req InternalAudioTranscribeRequest) (*InternalAudioTranscribeResult, error)

var (
	relayExecutorsMu        sync.RWMutex
	chatRelayExecutor       InternalChatRelayFunc
	audioTranscribeExecutor InternalAudioTranscribeFunc
)

// SetChatRelayExecutor wires the real gateway Relay executor (registered by controller at startup).
func SetChatRelayExecutor(fn InternalChatRelayFunc) {
	relayExecutorsMu.Lock()
	defer relayExecutorsMu.Unlock()
	chatRelayExecutor = fn
}

func getChatRelayExecutor() InternalChatRelayFunc {
	relayExecutorsMu.RLock()
	defer relayExecutorsMu.RUnlock()
	return chatRelayExecutor
}

// SetAudioTranscribeExecutor wires the real gateway Audio Transcription Relay executor.
func SetAudioTranscribeExecutor(fn InternalAudioTranscribeFunc) {
	relayExecutorsMu.Lock()
	defer relayExecutorsMu.Unlock()
	audioTranscribeExecutor = fn
}

func getAudioTranscribeExecutor() InternalAudioTranscribeFunc {
	relayExecutorsMu.RLock()
	defer relayExecutorsMu.RUnlock()
	return audioTranscribeExecutor
}

// ============================================================================
// Wave 3 Extension Seams (ChatExecutionHooks + ListConversationMessages)
// ============================================================================

type ChatSSEEvent struct {
	Event string
	Data  map[string]any
}

type ChatHookContext struct {
	UserID           int
	Conversation     *WorkspaceConversation
	UserMessage      *WorkspaceMessage
	AssistantMessage *WorkspaceMessage
	ModelItem        WorkspaceModelItem
	HistoryMessages  []WorkspaceMessage
	Attachments      []MessageAttachmentRef
	SystemPrompt     string
	SpeedTier        string
	Routing          *ResolvedUserRouting
	OpenAIMessages   []map[string]any
	ExtraParams      map[string]any
}

type ChatHookResult struct {
	Content             string
	ReasoningContent    string
	PromptTokens        int
	CompletionTokens    int
	ReasoningTokens     int
	CacheReadTokens     int
	CacheCreationTokens int
	RelayProtocol       string
	TotalTokens         int
	QuotaCost           int64
	ChannelID           int
	ChannelName         string
	Status              string
	ErrorMessage        string
	ExtraMeta           map[string]any
}

// ChatExecutionHooks enables Wave 3 (chat-agent-enhancements / eino agentkit) to plug
// pre-prompt memory/skill assembly, ReAct tool loops, and post-turn memory extraction
// directly into SendMessageStream without rewriting SSE transport or idempotency.
type ChatExecutionHooks struct {
	Name                 string
	BeforePromptBuild    func(ctx context.Context, hctx *ChatHookContext) error
	CustomStreamExecutor func(ctx context.Context, hctx *ChatHookContext, emit func(ChatSSEEvent) error) (*ChatHookResult, bool, error)
	AfterTurnComplete    func(ctx context.Context, hctx *ChatHookContext, assistantMsg *WorkspaceMessage) error
}

var (
	chatHooksMu sync.RWMutex
	chatHooks   []ChatExecutionHooks
)

func RegisterChatExecutionHooks(hooks ChatExecutionHooks) {
	chatHooksMu.Lock()
	defer chatHooksMu.Unlock()
	for i := range chatHooks {
		if hooks.Name != "" && chatHooks[i].Name == hooks.Name {
			chatHooks[i] = hooks
			return
		}
	}
	chatHooks = append(chatHooks, hooks)
}

func snapshotChatHooks() []ChatExecutionHooks {
	chatHooksMu.RLock()
	defer chatHooksMu.RUnlock()
	return append([]ChatExecutionHooks(nil), chatHooks...)
}

const workspaceMessageOrderSQL = "turn_index asc, CASE role WHEN 'system' THEN 0 WHEN 'user' THEN 1 ELSE 2 END asc, created_at asc, id asc"

// ListConversationMessages is an exported seam for Wave 3 memory/retrieval/agentkit.
func ListConversationMessages(ctx context.Context, db *gorm.DB, userID int, conversationID string) ([]WorkspaceMessage, error) {
	if db == nil {
		return nil, errors.New("workspace database unavailable")
	}
	var conv WorkspaceConversation
	if err := db.WithContext(ctx).First(&conv, "id = ? AND user_id = ?", conversationID, userID).Error; err != nil {
		return nil, err
	}
	var msgs []WorkspaceMessage
	if err := db.WithContext(ctx).
		Where("conversation_id = ? AND user_id = ?", conversationID, userID).
		Order(workspaceMessageOrderSQL).
		Find(&msgs).Error; err != nil {
		return nil, err
	}
	return msgs, nil
}

// ============================================================================
// Active Run Registry (for immediate stop/interrupt)
// ============================================================================

type activeRunEntry struct {
	userID         int
	conversationID string
	cancel         context.CancelFunc
}

var (
	activeRunsMu sync.Mutex
	activeRuns   = map[string]activeRunEntry{}
)

func registerActiveRun(runID string, userID int, conversationID string, cancel context.CancelFunc) {
	activeRunsMu.Lock()
	defer activeRunsMu.Unlock()
	activeRuns[runID] = activeRunEntry{
		userID:         userID,
		conversationID: conversationID,
		cancel:         cancel,
	}
}

func unregisterActiveRun(runID string) {
	activeRunsMu.Lock()
	defer activeRunsMu.Unlock()
	delete(activeRuns, runID)
}

func cancelActiveRun(runID string, userID int) bool {
	activeRunsMu.Lock()
	entry, ok := activeRuns[runID]
	activeRunsMu.Unlock()
	if !ok || entry.userID != userID {
		return false
	}
	entry.cancel()
	return true
}

func listActiveRunIDsForConversation(conversationID string, userID int) []string {
	activeRunsMu.Lock()
	defer activeRunsMu.Unlock()
	out := make([]string, 0)
	for id, entry := range activeRuns {
		if entry.userID == userID && entry.conversationID == conversationID {
			out = append(out, id)
		}
	}
	return out
}

// ============================================================================
// ThinkTagSplitter — splits inline <think>...</think> across arbitrary chunk boundaries
// ============================================================================

const (
	thinkOpenTag  = "<think>"
	thinkCloseTag = "</think>"
)

type ThinkTagSplitter struct {
	inThink bool
	pending string
}

func longestTagPrefixSuffix(s, tag string) int {
	maxLen := min(len(s), len(tag)-1)
	lowerS := strings.ToLower(s)
	for n := maxLen; n > 0; n-- {
		if strings.HasSuffix(lowerS, tag[:n]) {
			return n
		}
	}
	return 0
}

// Feed consumes an incoming text delta and returns separated (reasoningDelta, contentDelta).
func (t *ThinkTagSplitter) Feed(chunk string) (reasoning string, content string) {
	if chunk == "" {
		return "", ""
	}
	data := t.pending + chunk
	t.pending = ""

	var rBuf, cBuf strings.Builder
	for len(data) > 0 {
		lower := strings.ToLower(data)
		if !t.inThink {
			idx := strings.Index(lower, thinkOpenTag)
			if idx >= 0 {
				if idx > 0 {
					cBuf.WriteString(data[:idx])
				}
				data = data[idx+len(thinkOpenTag):]
				t.inThink = true
				continue
			}
			keep := longestTagPrefixSuffix(data, thinkOpenTag)
			if keep > 0 {
				cBuf.WriteString(data[:len(data)-keep])
				t.pending = data[len(data)-keep:]
			} else {
				cBuf.WriteString(data)
			}
			break
		} else {
			idx := strings.Index(lower, thinkCloseTag)
			if idx >= 0 {
				if idx > 0 {
					rBuf.WriteString(data[:idx])
				}
				data = data[idx+len(thinkCloseTag):]
				t.inThink = false
				continue
			}
			keep := longestTagPrefixSuffix(data, thinkCloseTag)
			if keep > 0 {
				rBuf.WriteString(data[:len(data)-keep])
				t.pending = data[len(data)-keep:]
			} else {
				rBuf.WriteString(data)
			}
			break
		}
	}
	return rBuf.String(), cBuf.String()
}

// Flush drains any buffered partial tag fragment at stream end.
func (t *ThinkTagSplitter) Flush() (reasoning string, content string) {
	if t.pending == "" {
		return "", ""
	}
	rem := t.pending
	t.pending = ""
	if t.inThink {
		return rem, ""
	}
	return "", rem
}

// ============================================================================
// Model, Attachment, and Token Validation Helpers
// ============================================================================

func findPermittedModel(ctx context.Context, db *gorm.DB, userID int, modelName string) (*WorkspaceModelItem, error) {
	return GetPermittedWorkspaceModel(ctx, db, userID, modelName)
}

// deriveDeterministicConversationID produces a stable per-(user, client_message_id) conversation
// primary key so concurrent double-clicks or retries on the atomic create+stream endpoint
// collide cleanly on mowan_conversations.id without creating duplicate sessions.
func deriveDeterministicConversationID(userID int, clientMessageID string) string {
	sum := sha256.Sum256([]byte(fmt.Sprintf("mowan-conv:%d:%s", userID, clientMessageID)))
	return "conv_" + hex.EncodeToString(sum[:16])
}

func validateMessageAttachments(ctx context.Context, db *gorm.DB, userID int, limits AttachmentLimits, assetIDs []string) ([]WorkspaceAsset, []MessageAttachmentRef, error) {
	if len(assetIDs) == 0 {
		return nil, []MessageAttachmentRef{}, nil
	}
	maxCount := limits.MaxCount
	if maxCount <= 0 {
		maxCount = 10
	}
	if len(assetIDs) > maxCount {
		return nil, nil, common.NewMessage("Attachment count exceeds model limit ({{limit}})", map[string]any{"limit": maxCount})
	}
	// Deduplicate preserving order.
	uniqueIDs := make([]string, 0, len(assetIDs))
	seen := make(map[string]bool, len(assetIDs))
	for _, id := range assetIDs {
		trimmed := strings.TrimSpace(id)
		if trimmed == "" || seen[trimmed] {
			continue
		}
		seen[trimmed] = true
		uniqueIDs = append(uniqueIDs, trimmed)
	}
	var rows []WorkspaceAsset
	if err := db.WithContext(ctx).Where("user_id = ? AND id IN ?", userID, uniqueIDs).Find(&rows).Error; err != nil {
		return nil, nil, err
	}
	byID := make(map[string]WorkspaceAsset, len(rows))
	for _, r := range rows {
		byID[r.ID] = r
	}

	maxSingleBytes := int64(limits.MaxSingleMB) * 1024 * 1024
	if maxSingleBytes <= 0 {
		maxSingleBytes = MaxAssetDocumentBytes
	}
	maxTotalBytes := int64(limits.MaxTotalMB) * 1024 * 1024
	if maxTotalBytes <= 0 {
		maxTotalBytes = MaxAssetVideoBytes
	}

	var imageCount, docCount int
	var totalBytes int64
	orderedAssets := make([]WorkspaceAsset, 0, len(uniqueIDs))
	refs := make([]MessageAttachmentRef, 0, len(uniqueIDs))

	for _, id := range uniqueIDs {
		asset, ok := byID[id]
		if !ok {
			return nil, nil, common.NewMessage("Referenced asset does not exist or belongs to another user")
		}
		if len(limits.SupportedTypes) > 0 && !slices.Contains(limits.SupportedTypes, asset.Kind) {
			return nil, nil, common.NewMessage("Current model does not support {{kind}} attachments", map[string]any{"kind": asset.Kind})
		}
		if asset.Kind == "image" {
			imageCount++
			if limits.MaxImageCount > 0 && imageCount > limits.MaxImageCount {
				return nil, nil, common.NewMessage("Image attachment count exceeds model limit ({{limit}})", map[string]any{"limit": limits.MaxImageCount})
			}
		}
		if asset.Kind == "document" {
			docCount++
			if limits.MaxDocCount > 0 && docCount > limits.MaxDocCount {
				return nil, nil, common.NewMessage("Document attachment count exceeds model limit ({{limit}})", map[string]any{"limit": limits.MaxDocCount})
			}
		}
		kindLimit := AssetLimitForKind(asset.Kind)
		effectiveSingle := min(maxSingleBytes, kindLimit)
		if asset.Kind == "video" && maxSingleBytes < kindLimit {
			// Videos may be up to 300 MB if the model explicitly supports video and total allows it.
			effectiveSingle = min(maxTotalBytes, kindLimit)
		}
		if asset.Kind != "text" && asset.SizeBytes > effectiveSingle {
			return nil, nil, common.NewMessage("Attachment {{name}} exceeds single-file size limit", map[string]any{"name": asset.Name})
		}
		totalBytes += asset.SizeBytes
		if totalBytes > maxTotalBytes {
			return nil, nil, common.NewMessage("Total attachment size exceeds {{limit}} MB limit", map[string]any{"limit": maxTotalBytes / (1024 * 1024)})
		}
		orderedAssets = append(orderedAssets, asset)
		urlStr := ""
		if asset.Kind != "text" {
			urlStr = middleware.SignWorkspaceMediaURL(AssetContentURL(asset.ID), userID)
		}
		refs = append(refs, MessageAttachmentRef{
			AssetID:     asset.ID,
			Kind:        asset.Kind,
			SemanticTag: asset.SemanticTag,
			Name:        asset.Name,
			MimeType:    asset.MimeType,
			FileExt:     asset.FileExt,
			SizeBytes:   asset.SizeBytes,
			URL:         urlStr,
		})
	}
	return orderedAssets, refs, nil
}

func buildOpenAIUserContent(ctx context.Context, db *gorm.DB, userID int, prompt string, quotedPreview string, assets []WorkspaceAsset) (any, string) {
	var textBuilder strings.Builder
	if strings.TrimSpace(quotedPreview) != "" {
		textBuilder.WriteString("> ")
		textBuilder.WriteString(strings.ReplaceAll(strings.TrimSpace(quotedPreview), "\n", "\n> "))
		textBuilder.WriteString("\n\n")
	}
	textBuilder.WriteString(prompt)

	imageParts := make([]map[string]any, 0)
	store := DefaultBlobStore()
	for _, asset := range assets {
		switch asset.Kind {
		case "text":
			textBuilder.WriteString("\n\n[Text Asset: ")
			textBuilder.WriteString(asset.Name)
			textBuilder.WriteString("]\n")
			textBuilder.WriteString(asset.TextContent)
		case "image":
			if asset.MimeType == "image/svg+xml" {
				_, raw, err := ReadAssetBytes(ctx, db, store, userID, asset.ID, maxInlineTextDocBytes)
				if err == nil && len(raw) > 0 {
					textBuilder.WriteString("\n\n[SVG Image: " + asset.Name + "]\n```svg\n" + string(raw) + "\n```")
				}
				continue
			}
			_, raw, err := ReadAssetBytes(ctx, db, store, userID, asset.ID, maxInlineImageBytes)
			if err == nil && len(raw) > 0 {
				dataURI := fmt.Sprintf("data:%s;base64,%s", asset.MimeType, base64.StdEncoding.EncodeToString(raw))
				imageParts = append(imageParts, map[string]any{
					"type": "image_url",
					"image_url": map[string]any{
						"url": dataURI,
					},
				})
			}
		case "document":
			if strings.HasPrefix(asset.MimeType, "text/") || asset.MimeType == "application/json" || asset.MimeType == "application/xml" {
				_, raw, err := ReadAssetBytes(ctx, db, store, userID, asset.ID, maxInlineTextDocBytes)
				if err == nil && len(raw) > 0 && utf8.Valid(raw) {
					textBuilder.WriteString("\n\n[Document: " + asset.Name + "]\n")
					textBuilder.WriteString(string(raw))
					continue
				}
			}
			textBuilder.WriteString(fmt.Sprintf("\n\n[Attached Document: %s (%s, %d bytes)]", asset.Name, asset.MimeType, asset.SizeBytes))
		default:
			textBuilder.WriteString(fmt.Sprintf("\n\n[Attached %s: %s (%s, %d bytes)]", asset.Kind, asset.Name, asset.MimeType, asset.SizeBytes))
		}
	}

	combinedText := textBuilder.String()
	if len(imageParts) == 0 {
		return combinedText, combinedText
	}
	parts := make([]map[string]any, 0, 1+len(imageParts))
	parts = append(parts, map[string]any{
		"type": "text",
		"text": combinedText,
	})
	parts = append(parts, imageParts...)
	return parts, combinedText
}

// ============================================================================
// OpenAI SSE Chunk Parser + SSE Writer Helpers
// ============================================================================

type openAIStreamChunk struct {
	Choices []struct {
		Delta struct {
			Content          string `json:"content"`
			ReasoningContent string `json:"reasoning_content"`
			Reasoning        string `json:"reasoning"`
		} `json:"delta"`
		Message struct {
			Content          string `json:"content"`
			ReasoningContent string `json:"reasoning_content"`
		} `json:"message"`
		FinishReason string `json:"finish_reason"`
	} `json:"choices"`
	Usage *struct {
		PromptTokens         int `json:"prompt_tokens"`
		CompletionTokens     int `json:"completion_tokens"`
		TotalTokens          int `json:"total_tokens"`
		PromptCacheHitTokens int `json:"prompt_cache_hit_tokens"`
		PromptTokensDetails  *struct {
			CachedTokens int `json:"cached_tokens"`
		} `json:"prompt_tokens_details"`
		CompletionTokensDetails *struct {
			ReasoningTokens int `json:"reasoning_tokens"`
		} `json:"completion_tokens_details"`
	} `json:"usage"`
	Error *struct {
		Message string `json:"message"`
		Code    any    `json:"code"`
		Type    string `json:"type"`
	} `json:"error"`
}

func writeSSEEvent(w gin.ResponseWriter, event string, data map[string]any) error {
	payload, err := common.Marshal(data)
	if err != nil {
		return err
	}
	if _, err := fmt.Fprintf(w, "event: %s\ndata: %s\n\n", event, string(payload)); err != nil {
		return err
	}
	w.Flush()
	return nil
}

// sseStreamBridge serializes SSE writes and detaches cleanly when the HTTP client disconnects,
// allowing in-flight paid generations to finish persisting to DB without touching a closed ResponseWriter.
type sseStreamBridge struct {
	mu       sync.Mutex
	w        gin.ResponseWriter
	detached bool
}

func (b *sseStreamBridge) detach() {
	b.mu.Lock()
	b.detached = true
	b.mu.Unlock()
}

func (b *sseStreamBridge) writeEvent(event string, data map[string]any) error {
	b.mu.Lock()
	defer b.mu.Unlock()
	if b.detached || b.w == nil {
		return nil
	}
	return writeSSEEvent(b.w, event, data)
}

func (b *sseStreamBridge) writeComment(comment string) error {
	b.mu.Lock()
	defer b.mu.Unlock()
	if b.detached || b.w == nil {
		return nil
	}
	if _, err := fmt.Fprintf(b.w, ": %s\n\n", comment); err != nil {
		return err
	}
	b.w.Flush()
	return nil
}

const (
	chatRunMaxDuration              = 15 * time.Minute
	sseKeepAliveInterval            = 12 * time.Second
	streamCheckpointPeriod          = 500 * time.Millisecond
	staleStreamingReconcileGraceSec = 30
)

func setupSSEHeaders(c *gin.Context) {
	c.Header("Content-Type", "text/event-stream; charset=utf-8")
	c.Header("Cache-Control", "no-cache, no-transform")
	c.Header("Connection", "keep-alive")
	c.Header("X-Accel-Buffering", "no")
	c.Status(http.StatusOK)
	c.Writer.Flush()
}

// ============================================================================
// Core Streaming Execution Endpoint (A6 + A7)
// ============================================================================

type SendMessageStreamRequest struct {
	ModelName           string         `json:"model_name,omitempty"`
	Title               string         `json:"title,omitempty"`
	Prompt              string         `json:"prompt"`
	ClientMessageID     string         `json:"client_message_id"`
	AttachmentIDs       []string       `json:"attachment_ids"`
	QuotedMessageID     string         `json:"quoted_message_id"`
	SpeedTier           string         `json:"speed_tier"`
	SystemPrompt        *string        `json:"system_prompt"`
	EditMessageID       string         `json:"edit_message_id"`
	RegenerateMessageID string         `json:"regenerate_message_id"`
	MaxSubmitTokens     int            `json:"max_submit_tokens"`
	ExtraParams         map[string]any `json:"extra_params"`
}

func persistWorkspaceMessageUpdate(db *gorm.DB, ctx context.Context, msg *WorkspaceMessage) {
	if db == nil || msg == nil || msg.ID == "" {
		return
	}
	metaRaw, _ := msg.Meta.Value()
	_ = db.WithContext(ctx).Model(&WorkspaceMessage{}).
		Where("id = ? AND user_id = ?", msg.ID, msg.UserID).
		Updates(map[string]any{
			"status":            msg.Status,
			"content":           msg.Content,
			"reasoning_content": msg.ReasoningContent,
			"meta_json":         metaRaw,
			"prompt_tokens":     msg.PromptTokens,
			"completion_tokens": msg.CompletionTokens,
			"reasoning_tokens":  msg.ReasoningTokens,
			"total_tokens":      msg.TotalTokens,
			"quota_cost":        msg.QuotaCost,
			"channel_id":        msg.ChannelID,
			"channel_name":      msg.ChannelName,
			"latency_ms":        msg.LatencyMS,
			"updated_at":        msg.UpdatedAt,
		}).Error
}

func persistWorkspaceGenerationUpdate(db *gorm.DB, ctx context.Context, gen *WorkspaceGeneration) {
	if db == nil || gen == nil || gen.ID == "" {
		return
	}
	_ = db.WithContext(ctx).Model(&WorkspaceGeneration{}).
		Where("id = ? AND user_id = ?", gen.ID, gen.UserID).
		Updates(map[string]any{
			"channel_id":        gen.ChannelID,
			"strategy":          gen.Strategy,
			"status":            gen.Status,
			"prompt_tokens":     gen.PromptTokens,
			"completion_tokens": gen.CompletionTokens,
			"total_tokens":      gen.TotalTokens,
			"quota_cost":        gen.QuotaCost,
			"error_message":     gen.ErrorMessage,
			"finished_at":       gen.FinishedAt,
		}).Error
}

func writeIdempotentReplaySSE(c *gin.Context, conv *WorkspaceConversation, existingUser WorkspaceMessage, existingAsst WorkspaceMessage, clientMsgID string) {
	alreadyStreaming := false
	if existingAsst.ID != "" && (existingAsst.Status == "streaming" || existingAsst.Status == "pending") {
		activeIDs := listActiveRunIDsForConversation(conv.ID, existingUser.UserID)
		if slices.Contains(activeIDs, existingAsst.ID) {
			alreadyStreaming = true
		} else if model.DB != nil {
			// Re-read the row from DB before reconciling to prevent a TOCTOU race where the
			// live run just persisted `complete` and unregistered right before our check.
			var latest WorkspaceMessage
			if err := model.DB.WithContext(c.Request.Context()).
				First(&latest, "id = ? AND user_id = ?", existingAsst.ID, existingUser.UserID).Error; err == nil {
				existingAsst = latest
			}
			if existingAsst.Status == "streaming" || existingAsst.Status == "pending" {
				nowSec := time.Now().Unix()
				// In multi-instance deployments, a recently updated streaming row may belong to a sibling node;
				// wait for the grace period before declaring it stale.
				if existingAsst.UpdatedAt > 0 && nowSec-existingAsst.UpdatedAt < staleStreamingReconcileGraceSec {
					alreadyStreaming = true
				} else {
					res := model.DB.WithContext(c.Request.Context()).Model(&WorkspaceMessage{}).
						Where("id = ? AND user_id = ? AND status IN ?", existingAsst.ID, existingUser.UserID, []string{"streaming", "pending"}).
						Updates(map[string]any{"status": "interrupted", "updated_at": nowSec})
					if res.Error == nil && res.RowsAffected > 0 {
						existingAsst.Status = "interrupted"
						existingAsst.UpdatedAt = nowSec
						_ = model.DB.WithContext(c.Request.Context()).Model(&WorkspaceGeneration{}).
							Where("message_id = ? AND user_id = ? AND status IN ?", existingAsst.ID, existingUser.UserID, []string{"streaming", "pending"}).
							Updates(map[string]any{"status": "interrupted", "finished_at": nowSec}).Error
					} else {
						var refreshed WorkspaceMessage
						if err := model.DB.WithContext(c.Request.Context()).
							First(&refreshed, "id = ? AND user_id = ?", existingAsst.ID, existingUser.UserID).Error; err == nil {
							existingAsst = refreshed
						}
						if c.Request.Context().Err() != nil {
							return
						}
						if existingAsst.Status == "streaming" || existingAsst.Status == "pending" {
							alreadyStreaming = true
						}
					}
				}
			}
		}
	}

	SignMessageMediaURLs(&existingUser, existingUser.UserID)
	if existingAsst.ID != "" {
		SignMessageMediaURLs(&existingAsst, existingAsst.UserID)
	}

	setupSSEHeaders(c)
	turnPayload := map[string]any{
		"conversation":         conv,
		"conversation_id":      conv.ID,
		"conversation_title":   conv.Title,
		"user_message":         existingUser,
		"idempotent_replay":    true,
		"already_streaming":    alreadyStreaming,
		"client_message_id":    clientMsgID,
		"assistant_message_id": existingAsst.ID,
	}
	if existingAsst.ID != "" {
		// Emit empty Content/ReasoningContent in turn_started so subsequent replay delta
		// events populate the bubble exactly once without duplicating text.
		turnAsst := existingAsst
		turnAsst.Content = ""
		turnAsst.ReasoningContent = ""
		turnPayload["assistant_message"] = turnAsst
	}
	_ = writeSSEEvent(c.Writer, "turn_started", turnPayload)
	if existingAsst.ID == "" {
		_ = writeSSEEvent(c.Writer, "done", map[string]any{
			"conversation_id":   conv.ID,
			"idempotent_replay": true,
		})
		return
	}
	if existingAsst.ReasoningContent != "" {
		_ = writeSSEEvent(c.Writer, "reasoning_delta", map[string]any{
			"message_id": existingAsst.ID,
			"delta":      existingAsst.ReasoningContent,
		})
	}
	if existingAsst.Content != "" {
		_ = writeSSEEvent(c.Writer, "content_delta", map[string]any{
			"message_id": existingAsst.ID,
			"delta":      existingAsst.Content,
		})
	}
	// When the original turn is still actively streaming in the background, NEVER emit a
	// premature terminal `done` event; the client transitions to live recovery polling cleanly.
	if alreadyStreaming {
		return
	}
	_ = writeSSEEvent(c.Writer, "usage", buildUsageSSEPayload(&existingAsst))
	termEvent := "done"
	switch existingAsst.Status {
	case "interrupted":
		termEvent = "interrupted"
	case "error":
		termEvent = "error"
	}
	termPayload := map[string]any{
		"conversation_id":   conv.ID,
		"message":           existingAsst,
		"idempotent_replay": true,
	}
	if existingAsst.Status == "error" && existingAsst.Meta != nil {
		if errMsg, ok := existingAsst.Meta["error_message"].(string); ok && errMsg != "" {
			termPayload["error"] = errMsg
		}
	}
	_ = writeSSEEvent(c.Writer, termEvent, termPayload)
}

func lookupIdempotentTurn(db *gorm.DB, convID string, userID int, clientMsgID string) (*WorkspaceConversation, *WorkspaceMessage, WorkspaceMessage, bool, error) {
	if convID == "" || clientMsgID == "" {
		return nil, nil, WorkspaceMessage{}, false, nil
	}
	var conv WorkspaceConversation
	if err := db.First(&conv, "id = ? AND user_id = ?", convID, userID).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, nil, WorkspaceMessage{}, false, nil
		}
		return nil, nil, WorkspaceMessage{}, false, err
	}
	var existingUser WorkspaceMessage
	if err := db.First(&existingUser, "conversation_id = ? AND user_id = ? AND client_message_id = ?", conv.ID, userID, clientMsgID).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return &conv, nil, WorkspaceMessage{}, false, nil
		}
		return nil, nil, WorkspaceMessage{}, false, err
	}
	var existingAsst WorkspaceMessage
	if err := db.Where("conversation_id = ? AND user_id = ? AND turn_index = ? AND role = ?", conv.ID, userID, existingUser.TurnIndex, "assistant").
		Order("created_at desc").First(&existingAsst).Error; err != nil && !errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, nil, WorkspaceMessage{}, false, err
	}
	return &conv, &existingUser, existingAsst, true, nil
}

// CreateAndSendMessageStream atomically creates a new conversation and starts streaming its
// first turn in a single HTTP round-trip, using a deterministic per-(user, client_message_id)
// conversation ID to guarantee zero duplicate sessions on concurrent double-clicks or retries.
func CreateAndSendMessageStream(c *gin.Context) {
	handleMessageStream(c, true)
}

func SendMessageStream(c *gin.Context) {
	handleMessageStream(c, false)
}

func handleMessageStream(c *gin.Context, createNew bool) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}

	var req SendMessageStreamRequest
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		writeWorkspaceBadRequest(c, common.NewMessage("Invalid message payload"))
		return
	}
	req.ModelName = strings.TrimSpace(req.ModelName)
	req.Title = strings.TrimSpace(req.Title)
	req.Prompt = strings.TrimSpace(req.Prompt)
	req.ClientMessageID = strings.TrimSpace(req.ClientMessageID)
	req.QuotedMessageID = strings.TrimSpace(req.QuotedMessageID)
	req.EditMessageID = strings.TrimSpace(req.EditMessageID)
	req.RegenerateMessageID = strings.TrimSpace(req.RegenerateMessageID)
	req.SpeedTier = strings.TrimSpace(req.SpeedTier)
	if len(req.AttachmentIDs) > 0 {
		filtered := make([]string, 0, len(req.AttachmentIDs))
		for _, id := range req.AttachmentIDs {
			if trimmed := strings.TrimSpace(id); trimmed != "" {
				filtered = append(filtered, trimmed)
			}
		}
		req.AttachmentIDs = filtered
	}
	if len(req.ClientMessageID) > 120 {
		writeWorkspaceBadRequest(c, common.NewMessage("client_message_id is too long"))
		return
	}
	if len(req.SpeedTier) > 64 {
		writeWorkspaceBadRequest(c, common.NewMessage("Invalid speed tier"))
		return
	}
	if utf8.RuneCountInString(req.Title) > 120 {
		req.Title = truncateRunes(req.Title, 120)
	}

	ctx := c.Request.Context()
	db := model.DB.WithContext(ctx)

	var conv WorkspaceConversation
	isNewConv := false
	if createNew {
		if req.ModelName == "" {
			writeWorkspaceBadRequest(c, common.NewMessage("Model name is required"))
			return
		}
		if req.EditMessageID != "" || req.RegenerateMessageID != "" {
			writeWorkspaceBadRequest(c, common.NewMessage("Edit or regenerate requires an existing conversation"))
			return
		}
		if req.Prompt == "" && len(req.AttachmentIDs) == 0 {
			writeWorkspaceBadRequest(c, common.NewMessage("Message prompt or attachment is required"))
			return
		}
		if ctx.Err() != nil {
			return
		}
		convID := "conv_" + strings.ReplaceAll(common.GetUUID(), "-", "")
		if req.ClientMessageID != "" {
			convID = deriveDeterministicConversationID(userID, req.ClientMessageID)
			existingConv, existingUser, existingAsst, ok, lookupErr := lookupIdempotentTurn(db, convID, userID, req.ClientMessageID)
			if lookupErr != nil {
				if ctx.Err() != nil {
					return
				}
				common.ApiErrorStatus(c, http.StatusInternalServerError, common.NewMessage("Failed to load conversation"))
				return
			}
			if ok {
				writeIdempotentReplaySSE(c, existingConv, *existingUser, existingAsst, req.ClientMessageID)
				return
			}
			// If conv_det exists without the original client_message_id (e.g. user deleted the first turn),
			// allocate a fresh random convID so this "create new conversation" endpoint NEVER appends into old history.
			if existingConv != nil {
				convID = "conv_" + strings.ReplaceAll(common.GetUUID(), "-", "")
			}
		}
		now := time.Now().Unix()
		sysPromptInit := ""
		if req.SystemPrompt != nil {
			sysPromptInit = strings.TrimSpace(*req.SystemPrompt)
		}
		conv = WorkspaceConversation{
			ID:            convID,
			UserID:        userID,
			ModelName:     req.ModelName,
			Title:         req.Title,
			SystemPrompt:  sysPromptInit,
			SpeedTier:     req.SpeedTier,
			Meta:          JSONAnyMap{},
			LastMessageAt: now,
			CreatedAt:     now,
			UpdatedAt:     now,
		}
		isNewConv = true
	} else {
		convID := strings.TrimSpace(c.Param("id"))
		if convID == "" {
			writeWorkspaceBadRequest(c, common.NewMessage("Conversation ID is required"))
			return
		}
		if ctx.Err() != nil {
			return
		}
		if err := db.First(&conv, "id = ? AND user_id = ?", convID, userID).Error; err != nil {
			if ctx.Err() != nil {
				return
			}
			if !errors.Is(err, gorm.ErrRecordNotFound) {
				common.ApiErrorStatus(c, http.StatusInternalServerError, common.NewMessage("Failed to load conversation"))
				return
			}
			common.ApiErrorStatus(c, http.StatusNotFound, common.NewMessage("Conversation not found"))
			return
		}
		// Idempotency fast-path: if client_message_id already exists in this conversation for this user,
		// NEVER invoke upstream again and NEVER double-bill!
		if req.ClientMessageID != "" && req.EditMessageID == "" && req.RegenerateMessageID == "" {
			existingConv, existingUser, existingAsst, ok, lookupErr := lookupIdempotentTurn(db, conv.ID, userID, req.ClientMessageID)
			if lookupErr != nil {
				if ctx.Err() != nil {
					return
				}
				common.ApiErrorStatus(c, http.StatusInternalServerError, common.NewMessage("Failed to load conversation"))
				return
			}
			if ok {
				writeIdempotentReplaySSE(c, existingConv, *existingUser, existingAsst, req.ClientMessageID)
				return
			}
		}
	}

	modelItem, err := findPermittedModel(ctx, model.DB, userID, conv.ModelName)
	if err != nil {
		writeWorkspaceBadRequest(c, err)
		return
	}
	if modelItem.Category != "chat" {
		writeWorkspaceBadRequest(c, common.NewMessage("Selected model is not a chat model"))
		return
	}

	// Load existing history only when appending/editing/regenerating on an existing conversation.
	var existingMsgs []WorkspaceMessage
	if !isNewConv {
		if err := db.Where("conversation_id = ? AND user_id = ?", conv.ID, userID).
			Order(workspaceMessageOrderSQL).
			Find(&existingMsgs).Error; err != nil {
			common.ApiErrorStatus(c, http.StatusInternalServerError, common.NewMessage("Failed to load conversation history"))
			return
		}
	}

	var userMsg WorkspaceMessage
	var targetEditUser *WorkspaceMessage
	var historyForPrompt []WorkspaceMessage
	var assets []WorkspaceAsset
	var attachmentRefs []MessageAttachmentRef
	var quotedPreview string
	turnIndex := 1

	switch {
	case req.RegenerateMessageID != "":
		var targetAsst *WorkspaceMessage
		for i := range existingMsgs {
			if existingMsgs[i].ID == req.RegenerateMessageID && existingMsgs[i].Role == "assistant" {
				targetAsst = &existingMsgs[i]
				break
			}
		}
		if targetAsst == nil {
			writeWorkspaceBadRequest(c, common.NewMessage("Target assistant message not found"))
			return
		}
		turnIndex = targetAsst.TurnIndex
		var pairedUser *WorkspaceMessage
		for i := range existingMsgs {
			if existingMsgs[i].TurnIndex < turnIndex {
				historyForPrompt = append(historyForPrompt, existingMsgs[i])
			} else if existingMsgs[i].TurnIndex == turnIndex && existingMsgs[i].Role == "user" {
				pairedUser = &existingMsgs[i]
			}
		}
		if pairedUser == nil {
			writeWorkspaceBadRequest(c, common.NewMessage("Cannot regenerate turn without a user prompt"))
			return
		}
		userMsg = *pairedUser
		req.Prompt = userMsg.Content
		if qPrev, ok := userMsg.Meta["quoted_message_preview"].(string); ok {
			quotedPreview = qPrev
		}
		ids := make([]string, 0, len(userMsg.Attachments))
		for _, a := range userMsg.Attachments {
			ids = append(ids, a.AssetID)
		}
		if len(ids) > 0 {
			assets, attachmentRefs, err = validateMessageAttachments(ctx, model.DB, userID, modelItem.AttachmentLimits, ids)
			if err != nil {
				writeWorkspaceBadRequest(c, err)
				return
			}
		}

	case req.EditMessageID != "":
		if req.Prompt == "" && len(req.AttachmentIDs) == 0 {
			writeWorkspaceBadRequest(c, common.NewMessage("Message prompt or attachment is required"))
			return
		}
		for i := range existingMsgs {
			if existingMsgs[i].ID == req.EditMessageID && existingMsgs[i].Role == "user" {
				targetEditUser = &existingMsgs[i]
				break
			}
		}
		if targetEditUser == nil {
			writeWorkspaceBadRequest(c, common.NewMessage("Target user message not found"))
			return
		}
		assets, attachmentRefs, err = validateMessageAttachments(ctx, model.DB, userID, modelItem.AttachmentLimits, req.AttachmentIDs)
		if err != nil {
			writeWorkspaceBadRequest(c, err)
			return
		}
		turnIndex = targetEditUser.TurnIndex
		for i := range existingMsgs {
			if existingMsgs[i].TurnIndex < turnIndex {
				historyForPrompt = append(historyForPrompt, existingMsgs[i])
			}
		}
		targetEditUser.Content = req.Prompt
		targetEditUser.Attachments = JSONAssetRefSlice(attachmentRefs)
		targetEditUser.UpdatedAt = time.Now().Unix()
		userMsg = *targetEditUser

	default:
		if req.Prompt == "" && len(req.AttachmentIDs) == 0 {
			writeWorkspaceBadRequest(c, common.NewMessage("Message prompt or attachment is required"))
			return
		}
		assets, attachmentRefs, err = validateMessageAttachments(ctx, model.DB, userID, modelItem.AttachmentLimits, req.AttachmentIDs)
		if err != nil {
			writeWorkspaceBadRequest(c, err)
			return
		}
		for _, m := range existingMsgs {
			if m.TurnIndex >= turnIndex {
				turnIndex = m.TurnIndex + 1
			}
			historyForPrompt = append(historyForPrompt, m)
		}
		if req.QuotedMessageID != "" {
			for _, m := range existingMsgs {
				if m.ID == req.QuotedMessageID {
					quotedPreview = truncateRunes(strings.TrimSpace(m.Content), 300)
					break
				}
			}
		}
		var clientIDPtr *string
		if req.ClientMessageID != "" {
			idCopy := req.ClientMessageID
			clientIDPtr = &idCopy
		}
		userMsgID := "msg_" + strings.ReplaceAll(common.GetUUID(), "-", "")
		userMeta := JSONAnyMap{}
		if req.QuotedMessageID != "" {
			userMeta["quoted_message_id"] = req.QuotedMessageID
			userMeta["quoted_message_preview"] = quotedPreview
		}
		if req.SpeedTier != "" {
			userMeta["speed_tier"] = req.SpeedTier
		}
		userMsg = WorkspaceMessage{
			ID:              userMsgID,
			ConversationID:  conv.ID,
			UserID:          userID,
			TurnIndex:       turnIndex,
			Role:            "user",
			Status:          "complete",
			ClientMessageID: clientIDPtr,
			OriginMessageID: userMsgID,
			Content:         req.Prompt,
			Attachments:     JSONAssetRefSlice(attachmentRefs),
			Meta:            userMeta,
			ModelName:       conv.ModelName,
		}
	}

	// Fast in-memory token pre-check (ZERO disk I/O) so oversized prompts reject immediately
	// with HTTP 400 before creating any conversation/message rows or flushing SSE headers.
	sysPrompt := conv.SystemPrompt
	if req.SystemPrompt != nil {
		sysPrompt = strings.TrimSpace(*req.SystemPrompt)
		conv.SystemPrompt = sysPrompt
	}
	if req.SpeedTier != "" {
		conv.SpeedTier = req.SpeedTier
	}

	var preTokenBuf strings.Builder
	if sysPrompt != "" {
		preTokenBuf.WriteString(sysPrompt)
		preTokenBuf.WriteByte('\n')
	}
	for _, hm := range historyForPrompt {
		if (hm.Role != "user" && hm.Role != "assistant") || strings.TrimSpace(hm.Content) == "" {
			continue
		}
		preTokenBuf.WriteString(hm.Content)
		preTokenBuf.WriteByte('\n')
	}
	if strings.TrimSpace(quotedPreview) != "" {
		preTokenBuf.WriteString(quotedPreview)
		preTokenBuf.WriteByte('\n')
	}
	preTokenBuf.WriteString(req.Prompt)
	for _, asset := range assets {
		if asset.Kind == "text" && asset.TextContent != "" {
			preTokenBuf.WriteByte('\n')
			preTokenBuf.WriteString(asset.TextContent)
		}
	}

	maxSubmitTokens := DefaultMaxChatSubmitTokens
	if req.MaxSubmitTokens > 0 {
		maxSubmitTokens = min(req.MaxSubmitTokens, HardMaxChatSubmitTokens)
	}
	preEstimatedTokens := tokenkit.Count(conv.ModelName, preTokenBuf.String())
	if preEstimatedTokens > maxSubmitTokens {
		writeWorkspaceBadRequest(c, common.NewMessage("Input exceeds single-message token limit ({{tokens}} / {{limit}})", map[string]any{
			"tokens": preEstimatedTokens,
			"limit":  maxSubmitTokens,
		}))
		return
	}

	now := time.Now().Unix()
	// Auto-title empty/default conversations from first user message.
	if strings.TrimSpace(conv.Title) == "" || conv.Title == "New Chat" || conv.Title == "新对话" {
		if req.Prompt != "" {
			conv.Title = truncateRunes(strings.ReplaceAll(req.Prompt, "\n", " "), 40)
		} else if len(attachmentRefs) > 0 {
			conv.Title = truncateRunes(attachmentRefs[0].Name, 40)
		}
	}
	conv.LastMessageAt = now
	conv.UpdatedAt = now

	asstMsgID := "msg_" + strings.ReplaceAll(common.GetUUID(), "-", "")
	asstMeta := JSONAnyMap{}
	if conv.SpeedTier != "" {
		asstMeta["speed_tier"] = conv.SpeedTier
	}
	asstMsg := WorkspaceMessage{
		ID:              asstMsgID,
		ConversationID:  conv.ID,
		UserID:          userID,
		TurnIndex:       turnIndex,
		Role:            "assistant",
		Status:          "streaming",
		OriginMessageID: asstMsgID,
		Attachments:     JSONAssetRefSlice{},
		Meta:            asstMeta,
		ModelName:       conv.ModelName,
		PromptTokens:    preEstimatedTokens,
	}
	gen := WorkspaceGeneration{
		ID:             "gen_" + strings.ReplaceAll(common.GetUUID(), "-", ""),
		ConversationID: conv.ID,
		MessageID:      asstMsg.ID,
		UserID:         userID,
		ModelName:      conv.ModelName,
		Strategy:       conv.RoutingStrategy,
		Status:         "streaming",
		PromptTokens:   preEstimatedTokens,
		StartedAt:      now,
	}

	// If the client already aborted (e.g. early Stop click) before persistence begins,
	// bail out cleanly with zero DB writes and zero upstream invocation.
	if ctx.Err() != nil {
		return
	}

	// Register the active run BEFORE committing the DB transaction so concurrent idempotent
	// replay requests that observe the committed `streaming` row ALWAYS see it in activeRuns
	// and never falsely reconcile an in-flight turn as stale/interrupted.
	runCtx, cancelRun := context.WithTimeout(context.Background(), chatRunMaxDuration)
	registerActiveRun(asstMsg.ID, userID, conv.ID, cancelRun)

	// Persist conversation (when new), user message, assistant placeholder, and generation row
	// in a single short DB transaction so turn_started flushes in milliseconds and concurrent
	// duplicate client_message_id requests cleanly roll back into the idempotent replay path.
	txErr := db.Transaction(func(tx *gorm.DB) error {
		if isNewConv {
			if err := tx.Create(&conv).Error; err != nil {
				return err
			}
		}
		switch {
		case req.RegenerateMessageID != "":
			if err := tx.Where("conversation_id = ? AND user_id = ? AND (turn_index > ? OR (turn_index = ? AND role = ?))",
				conv.ID, userID, turnIndex, turnIndex, "assistant").Delete(&WorkspaceMessage{}).Error; err != nil {
				return err
			}
		case req.EditMessageID != "":
			if err := tx.Save(targetEditUser).Error; err != nil {
				return err
			}
			if err := tx.Where("conversation_id = ? AND user_id = ? AND (turn_index > ? OR (turn_index = ? AND role = ?))",
				conv.ID, userID, turnIndex, turnIndex, "assistant").Delete(&WorkspaceMessage{}).Error; err != nil {
				return err
			}
		default:
			if err := tx.Create(&userMsg).Error; err != nil {
				return err
			}
		}
		if err := tx.Create(&asstMsg).Error; err != nil {
			return err
		}
		if err := tx.Create(&gen).Error; err != nil {
			return err
		}
		if !isNewConv {
			if err := tx.Save(&conv).Error; err != nil {
				return err
			}
		}
		return nil
	})
	if txErr != nil {
		unregisterActiveRun(asstMsg.ID)
		cancelRun()
		if ctx.Err() != nil {
			return
		}
		// Handle concurrent duplicate client_message_id or deterministic convID race without double-billing!
		if req.ClientMessageID != "" && req.EditMessageID == "" && req.RegenerateMessageID == "" {
			for attempt := 0; attempt < 8; attempt++ {
				if existingConv, existingUser, existingAsst, ok, lookupErr := lookupIdempotentTurn(model.DB.WithContext(ctx), conv.ID, userID, req.ClientMessageID); lookupErr == nil && ok {
					writeIdempotentReplaySSE(c, existingConv, *existingUser, existingAsst, req.ClientMessageID)
					return
				}
				select {
				case <-time.After(25 * time.Millisecond):
				case <-ctx.Done():
					return
				}
			}
		}
		common.SysError(common.LogText("workspace chat turn init failed (conv=%s user=%d): %v", conv.ID, userID, txErr))
		common.ApiErrorStatus(c, http.StatusInternalServerError, common.NewMessage("Failed to initialize chat turn"))
		return
	}

	markInterruptedBeforeUpstream := func() {
		nowStop := time.Now().Unix()
		asstMsg.Status = "interrupted"
		asstMsg.PromptTokens = 0
		asstMsg.TotalTokens = 0
		asstMsg.UpdatedAt = nowStop
		gen.Status = "interrupted"
		gen.PromptTokens = 0
		gen.TotalTokens = 0
		gen.FinishedAt = nowStop
		saveCtx, cancelSave := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancelSave()
		persistWorkspaceMessageUpdate(model.DB, saveCtx, &asstMsg)
		persistWorkspaceGenerationUpdate(model.DB, saveCtx, &gen)
	}

	// If the client disconnected before turn_started could be flushed, it never received
	// the server message ID and cannot call /stop — abort before invoking paid upstream!
	// Persist terminal state BEFORE unregistering activeRun so concurrent replays/GETs never see a stale window.
	if ctx.Err() != nil {
		markInterruptedBeforeUpstream()
		unregisterActiveRun(asstMsg.ID)
		cancelRun()
		return
	}

	SignMessageMediaURLs(&userMsg, userID)

	// Detach execution context from the HTTP request AFTER turn_started is delivered so browser
	// reloads, HMR, or transient proxy disconnects NEVER kill an in-flight paid generation;
	// ONLY explicit /stop or the 15-minute ceiling cancels runCtx.
	setupSSEHeaders(c)
	bridge := &sseStreamBridge{w: c.Writer}
	if turnWriteErr := bridge.writeEvent("turn_started", map[string]any{
		"conversation":         conv,
		"conversation_id":      conv.ID,
		"conversation_title":   conv.Title,
		"user_message":         userMsg,
		"assistant_message":    asstMsg,
		"assistant_message_id": asstMsg.ID,
		"generation_id":        gen.ID,
		"idempotent_replay":    false,
	}); turnWriteErr != nil || ctx.Err() != nil {
		markInterruptedBeforeUpstream()
		unregisterActiveRun(asstMsg.ID)
		cancelRun()
		return
	}

	hooks := snapshotChatHooks()
	startedAt := time.Now()
	execDone := make(chan struct{})

	go func() {
		defer close(execDone)
		defer func() {
			unregisterActiveRun(asstMsg.ID)
			cancelRun()
		}()

		abortAsInterrupted := func() {
			nowStop := time.Now().Unix()
			asstMsg.Status = "interrupted"
			asstMsg.PromptTokens = 0
			asstMsg.TotalTokens = 0
			asstMsg.LatencyMS = time.Since(startedAt).Milliseconds()
			asstMsg.UpdatedAt = nowStop
			gen.Status = "interrupted"
			gen.PromptTokens = 0
			gen.TotalTokens = 0
			gen.FinishedAt = nowStop
			saveCtx, cancelSave := context.WithTimeout(context.Background(), 5*time.Second)
			defer cancelSave()
			persistWorkspaceMessageUpdate(model.DB, saveCtx, &asstMsg)
			persistWorkspaceGenerationUpdate(model.DB, saveCtx, &gen)
			unregisterActiveRun(asstMsg.ID)
			_ = bridge.writeEvent("usage", buildUsageSSEPayload(&asstMsg))
			_ = bridge.writeEvent("interrupted", map[string]any{
				"conversation_id": conv.ID,
				"message":         asstMsg,
			})
		}

		emitPreUpstreamError := func(errMsg string) {
			persistAssistantError(&asstMsg, &gen, errMsg, time.Since(startedAt))
			unregisterActiveRun(asstMsg.ID)
			_ = bridge.writeEvent("error", map[string]any{
				"conversation_id": conv.ID,
				"message_id":      asstMsg.ID,
				"error":           errMsg,
				"message":         asstMsg,
			})
		}

		if runCtx.Err() != nil {
			abortAsInterrupted()
			return
		}

		// Heavy Phase 1 (post-turn_started): disk attachment reads + base64 encoding + OpenAI message assembly.
		hasDiskAssets := false
		for _, a := range assets {
			if a.Kind != "text" {
				hasDiskAssets = true
				break
			}
		}
		if hasDiskAssets {
			_ = bridge.writeEvent("status", map[string]any{
				"message_id": asstMsg.ID,
				"phase":      "preparing_attachments",
			})
		}

		relayDefaults, _ := LoadChatRelayDefaults(model.DB.WithContext(runCtx))
		effectiveSysPrompt := sysPrompt
		if relayDefaults.ShouldInjectModelIdentity() {
			effectiveSysPrompt = PrependRuntimeIdentity(sysPrompt, BuildRuntimeIdentityPrompt(*modelItem, time.Now()))
		}

		openAIMsgs := make([]map[string]any, 0, len(historyForPrompt)+2)
		var tokenCheckBuf strings.Builder
		if effectiveSysPrompt != "" {
			openAIMsgs = append(openAIMsgs, map[string]any{
				"role":    "system",
				"content": effectiveSysPrompt,
			})
			tokenCheckBuf.WriteString(effectiveSysPrompt)
			tokenCheckBuf.WriteByte('\n')
		}
		for _, hm := range historyForPrompt {
			if hm.Role != "user" && hm.Role != "assistant" {
				continue
			}
			if strings.TrimSpace(hm.Content) == "" {
				continue
			}
			openAIMsgs = append(openAIMsgs, map[string]any{
				"role":    hm.Role,
				"content": hm.Content,
			})
			tokenCheckBuf.WriteString(hm.Content)
			tokenCheckBuf.WriteByte('\n')
		}
		userContent, currentTextForTokens := buildOpenAIUserContent(runCtx, model.DB, userID, req.Prompt, quotedPreview, assets)
		openAIMsgs = append(openAIMsgs, map[string]any{
			"role":    "user",
			"content": userContent,
		})
		tokenCheckBuf.WriteString(currentTextForTokens)

		estimatedInputTokens := preEstimatedTokens
		if hasDiskAssets {
			estimatedInputTokens = tokenkit.Count(conv.ModelName, tokenCheckBuf.String())
			if estimatedInputTokens > maxSubmitTokens {
				errMsg := fmt.Sprintf("Input exceeds single-message token limit (%d / %d)", estimatedInputTokens, maxSubmitTokens)
				emitPreUpstreamError(errMsg)
				return
			}
			asstMsg.PromptTokens = estimatedInputTokens
			gen.PromptTokens = estimatedInputTokens
		}

		if runCtx.Err() != nil {
			abortAsInterrupted()
			return
		}

		// Heavy Phase 2 (post-turn_started): resolve smart routing preferences and channel ranking.
		_ = bridge.writeEvent("status", map[string]any{
			"message_id": asstMsg.ID,
			"phase":      "routing",
		})
		routing, routeErr := ResolveUserModelRouting(runCtx, model.DB, userID, conv.ModelName)
		if routeErr != nil {
			if runCtx.Err() != nil {
				abortAsInterrupted()
				return
			}
			emitPreUpstreamError(routeErr.Error())
			return
		}

		gen.Strategy = routing.Strategy
		conv.RoutingStrategy = routing.Strategy
		convUpdate := map[string]any{
			"routing_strategy": routing.Strategy,
		}
		if routing.ManualChannelID != nil {
			conv.ChannelID = *routing.ManualChannelID
			convUpdate["channel_id"] = *routing.ManualChannelID
		}
		{
			updCtx, cancelUpd := context.WithTimeout(context.Background(), 3*time.Second)
			_ = model.DB.WithContext(updCtx).Model(&WorkspaceConversation{}).
				Where("id = ?", conv.ID).
				Updates(convUpdate).Error
			cancelUpd()
		}

		if runCtx.Err() != nil {
			abortAsInterrupted()
			return
		}

		// Run Wave 3 BeforePromptBuild hooks if registered.
		hookCtx := &ChatHookContext{
			UserID:           userID,
			Conversation:     &conv,
			UserMessage:      &userMsg,
			AssistantMessage: &asstMsg,
			ModelItem:        *modelItem,
			HistoryMessages:  historyForPrompt,
			Attachments:      attachmentRefs,
			SystemPrompt:     sysPrompt,
			SpeedTier:        conv.SpeedTier,
			Routing:          routing,
			OpenAIMessages:   openAIMsgs,
			ExtraParams:      req.ExtraParams,
		}

		for _, h := range hooks {
			if h.BeforePromptBuild != nil {
				if hookErr := h.BeforePromptBuild(runCtx, hookCtx); hookErr != nil {
					if runCtx.Err() != nil {
						abortAsInterrupted()
						return
					}
					emitPreUpstreamError(hookErr.Error())
					return
				}
			}
		}
		if runCtx.Err() != nil {
			abortAsInterrupted()
			return
		}

		// Allow Wave 3 custom stream executor (e.g. eino agentkit) to take over execution if registered.
		for _, h := range hooks {
			if h.CustomStreamExecutor != nil {
				var (
					hookContentBuf   strings.Builder
					hookReasoningBuf strings.Builder
					hookLiveTool     map[string]any
					hookArtifacts    []any
					hookToolEvents   []map[string]any
					hookLastSavedAt  = time.Now()
					hookLastSavedLen = 0
					hookDirtyMeta    = false
				)
				checkpointHookDB := func(force bool) {
					curLen := hookContentBuf.Len() + hookReasoningBuf.Len()
					if !force && !hookDirtyMeta && curLen-hookLastSavedLen < 2048 && time.Since(hookLastSavedAt) < streamCheckpointPeriod {
						return
					}
					metaCopy := JSONAnyMap{}
					for k, v := range asstMsg.Meta {
						metaCopy[k] = v
					}
					if hookLiveTool != nil {
						metaCopy["active_tool"] = hookLiveTool
					} else {
						delete(metaCopy, "active_tool")
					}
					if len(hookArtifacts) > 0 {
						metaCopy["artifacts"] = hookArtifacts
					}
					if len(hookToolEvents) > 0 {
						metaCopy["tool_events"] = hookToolEvents
					}
					metaRaw, _ := metaCopy.Value()
					saveCtx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
					defer cancel()
					if model.DB != nil {
						_ = model.DB.WithContext(saveCtx).Model(&WorkspaceMessage{}).
							Where("id = ?", asstMsg.ID).
							Updates(map[string]any{
								"content":           hookContentBuf.String(),
								"reasoning_content": hookReasoningBuf.String(),
								"meta_json":         metaRaw,
								"updated_at":        time.Now().Unix(),
							}).Error
					}
					hookLastSavedAt = time.Now()
					hookLastSavedLen = curLen
					hookDirtyMeta = false
				}

				res, handled, execErr := h.CustomStreamExecutor(runCtx, hookCtx, func(ev ChatSSEEvent) error {
					switch ev.Event {
					case "content_delta":
						if delta, ok := ev.Data["delta"].(string); ok && delta != "" {
							hookContentBuf.WriteString(delta)
							hookLiveTool = nil
							checkpointHookDB(false)
						}
					case "reasoning_delta":
						if delta, ok := ev.Data["delta"].(string); ok && delta != "" {
							hookReasoningBuf.WriteString(delta)
							checkpointHookDB(false)
						}
					case "tool_call_progress":
						hookLiveTool = map[string]any{
							"id":     ev.Data["tool_id"],
							"name":   ev.Data["name"],
							"bytes":  ev.Data["bytes"],
							"status": "generating",
						}
						hookDirtyMeta = true
						checkpointHookDB(false)
					case "tool_call":
						hookLiveTool = map[string]any{
							"id":           ev.Data["tool_id"],
							"name":         ev.Data["name"],
							"display_args": ev.Data["display_args"],
							"status":       "running",
						}
						hookDirtyMeta = true
						checkpointHookDB(true)
					case "tool_result":
						hookLiveTool = nil
						hookToolEvents = append(hookToolEvents, map[string]any{
							"id":           ev.Data["tool_id"],
							"name":         ev.Data["name"],
							"summary":      ev.Data["summary"],
							"display_args": ev.Data["display_args"],
							"item_count":   ev.Data["item_count"],
							"sources":      ev.Data["sources"],
							"error":        ev.Data["error"],
						})
						hookDirtyMeta = true
						checkpointHookDB(true)
					case "artifact":
						if art, ok := ev.Data["artifact"]; ok && art != nil {
							hookArtifacts = append(hookArtifacts, art)
							hookDirtyMeta = true
							checkpointHookDB(true)
						}
					}
					return bridge.writeEvent(ev.Event, ev.Data)
				})
				if handled {
					finalizeHookExecution(model.DB, runCtx, bridge, &asstMsg, &gen, res, execErr, startedAt, hooks, hookCtx)
					return
				}
			}
		}

		executor := getChatRelayExecutor()
		if executor == nil {
			emitPreUpstreamError("Gateway chat relay executor is not initialized")
			return
		}

		// Build real OpenAI chat completions payload.
		payloadMap := map[string]any{
			"model":    conv.ModelName,
			"messages": hookCtx.OpenAIMessages,
			"stream":   true,
			"stream_options": map[string]any{
				"include_usage": true,
			},
		}
		if conv.SpeedTier != "" {
			if conv.SpeedTier == "turbo" || conv.SpeedTier == "fast" || conv.SpeedTier == "priority" {
				payloadMap["service_tier"] = "priority"
			} else if conv.SpeedTier == "flex" {
				payloadMap["service_tier"] = "flex"
			}
		}
		payloadBytes, err := common.Marshal(payloadMap)
		if err != nil {
			emitPreUpstreamError("Failed to encode upstream payload")
			return
		}

		var (
			contentBuf       strings.Builder
			reasoningBuf     strings.Builder
			splitter         ThinkTagSplitter
			lastSavedAt      = time.Now()
			lastSavedLen     = 0
			promptTok        = estimatedInputTokens
			compTok          = 0
			reasonTok        = 0
			cacheReadTok     = 0
			cacheWriteTok    = 0
			totalTok         = 0
			hasUpstreamUsage = false
			streamErrMsg     = ""
		)

		checkpointDB := func() {
			saveCtx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
			defer cancel()
			if model.DB != nil {
				_ = model.DB.WithContext(saveCtx).Model(&WorkspaceMessage{}).
					Where("id = ?", asstMsg.ID).
					Updates(map[string]any{
						"content":           contentBuf.String(),
						"reasoning_content": reasoningBuf.String(),
						"updated_at":        time.Now().Unix(),
					}).Error
			}
			lastSavedAt = time.Now()
			lastSavedLen = contentBuf.Len() + reasoningBuf.Len()
		}

		emitReasoning := func(delta string) {
			if delta == "" {
				return
			}
			reasoningBuf.WriteString(delta)
			_ = bridge.writeEvent("reasoning_delta", map[string]any{
				"message_id": asstMsg.ID,
				"delta":      delta,
			})
		}
		emitContent := func(delta string) {
			if delta == "" {
				return
			}
			contentBuf.WriteString(delta)
			_ = bridge.writeEvent("content_delta", map[string]any{
				"message_id": asstMsg.ID,
				"delta":      delta,
			})
		}

		failoverRetries := relayDefaults.DefaultFailoverRetries
		relayResult, relayErr := executor(runCtx, InternalChatRelayRequest{
			UserID:           userID,
			ModelName:        conv.ModelName,
			Protocol:         ChatProtocolOpenAIChat,
			SessionKey:       "conv:" + conv.ID,
			FailoverRetries:  &failoverRetries,
			RoutingStrategy:  routing.Strategy,
			ManualChannelID:  routing.ManualChannelID,
			ParticipatingIDs: routing.ParticipatingChannels,
			OrderedGroups:    routing.OrderedCandidateGroups,
			SpeedTier:        conv.SpeedTier,
			PayloadJSON:      payloadBytes,
			OnRawSSELine: func(rawLine []byte) error {
				trimmed := bytes.TrimSpace(rawLine)
				if len(trimmed) == 0 || bytes.Equal(trimmed, []byte("[DONE]")) {
					return nil
				}
				var chunk openAIStreamChunk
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
						hasUpstreamUsage = true
					}
					if chunk.Usage.CompletionTokens > 0 {
						compTok = chunk.Usage.CompletionTokens
						hasUpstreamUsage = true
					}
					if chunk.Usage.TotalTokens > 0 {
						totalTok = chunk.Usage.TotalTokens
						hasUpstreamUsage = true
					}
					if chunk.Usage.CompletionTokensDetails != nil && chunk.Usage.CompletionTokensDetails.ReasoningTokens > 0 {
						reasonTok = chunk.Usage.CompletionTokensDetails.ReasoningTokens
						hasUpstreamUsage = true
					}
					if chunk.Usage.PromptTokensDetails != nil && chunk.Usage.PromptTokensDetails.CachedTokens > 0 {
						cacheReadTok = chunk.Usage.PromptTokensDetails.CachedTokens
					} else if chunk.Usage.PromptCacheHitTokens > 0 {
						cacheReadTok = chunk.Usage.PromptCacheHitTokens
					}
				}
				for _, choice := range chunk.Choices {
					if choice.Delta.ReasoningContent != "" {
						emitReasoning(choice.Delta.ReasoningContent)
					} else if choice.Delta.Reasoning != "" {
						emitReasoning(choice.Delta.Reasoning)
					}
					if choice.Delta.Content != "" {
						rDelta, cDelta := splitter.Feed(choice.Delta.Content)
						emitReasoning(rDelta)
						emitContent(cDelta)
					} else if choice.Message.Content != "" || choice.Message.ReasoningContent != "" {
						// Non-streaming fallback response from upstream
						if choice.Message.ReasoningContent != "" {
							emitReasoning(choice.Message.ReasoningContent)
						}
						if choice.Message.Content != "" {
							rDelta, cDelta := splitter.Feed(choice.Message.Content)
							emitReasoning(rDelta)
							emitContent(cDelta)
						}
					}
				}
				curLen := contentBuf.Len() + reasoningBuf.Len()
				if curLen-lastSavedLen >= 2048 || time.Since(lastSavedAt) >= 400*time.Millisecond {
					checkpointDB()
				}
				return nil
			},
		})

		// Flush any partial <think> fragment.
		remR, remC := splitter.Flush()
		emitReasoning(remR)
		emitContent(remC)

		latencyMS := time.Since(startedAt).Milliseconds()
		asstMsg.Content = contentBuf.String()
		asstMsg.ReasoningContent = reasoningBuf.String()
		asstMsg.LatencyMS = latencyMS

		if relayResult != nil {
			if relayResult.ChannelID > 0 {
				asstMsg.ChannelID = relayResult.ChannelID
				gen.ChannelID = relayResult.ChannelID
			}
			if relayResult.ChannelName != "" {
				asstMsg.ChannelName = relayResult.ChannelName
			}
			if relayResult.PromptTokens > 0 {
				promptTok = relayResult.PromptTokens
				hasUpstreamUsage = true
			}
			if relayResult.CompletionTokens > 0 {
				compTok = relayResult.CompletionTokens
				hasUpstreamUsage = true
			}
			if relayResult.ReasoningTokens > 0 {
				reasonTok = relayResult.ReasoningTokens
				hasUpstreamUsage = true
			}
			if relayResult.CacheReadTokens > 0 {
				cacheReadTok = relayResult.CacheReadTokens
			}
			if relayResult.CacheCreationTokens > 0 {
				cacheWriteTok = relayResult.CacheCreationTokens
			}
			if relayResult.TotalTokens > 0 {
				totalTok = relayResult.TotalTokens
				hasUpstreamUsage = true
			}
			if relayResult.QuotaCost > 0 {
				asstMsg.QuotaCost = relayResult.QuotaCost
				gen.QuotaCost = relayResult.QuotaCost
				hasUpstreamUsage = true
			}
			if streamErrMsg == "" && relayResult.ErrorMessage != "" {
				streamErrMsg = relayResult.ErrorMessage
			}
		}

		// Estimate completion/reasoning tokens locally only when upstream did not report them.
		if compTok == 0 && (asstMsg.Content != "" || asstMsg.ReasoningContent != "") {
			compTok = tokenkit.Count(conv.ModelName, asstMsg.Content+asstMsg.ReasoningContent)
		}
		if reasonTok == 0 && asstMsg.ReasoningContent != "" {
			reasonTok = tokenkit.Count(conv.ModelName, asstMsg.ReasoningContent)
		}
		if totalTok == 0 {
			totalTok = promptTok + compTok
		}

		asstMsg.PromptTokens = promptTok
		asstMsg.CompletionTokens = compTok
		asstMsg.ReasoningTokens = reasonTok
		asstMsg.TotalTokens = totalTok
		if asstMsg.Meta == nil {
			asstMsg.Meta = JSONAnyMap{}
		}
		asstMsg.Meta["relay_protocol"] = ChatProtocolOpenAIChat
		if cacheReadTok > 0 {
			asstMsg.Meta["cache_read_tokens"] = cacheReadTok
		}
		if cacheWriteTok > 0 {
			asstMsg.Meta["cache_creation_tokens"] = cacheWriteTok
		}
		asstMsg.UpdatedAt = time.Now().Unix()

		gen.PromptTokens = promptTok
		gen.CompletionTokens = compTok
		gen.TotalTokens = totalTok
		gen.FinishedAt = time.Now().Unix()

		wasCancelled := runCtx.Err() != nil || errors.Is(relayErr, context.Canceled) || errors.Is(relayErr, context.DeadlineExceeded)
		terminalEvent := "done"
		switch {
		case wasCancelled:
			asstMsg.Status = "interrupted"
			gen.Status = "interrupted"
			terminalEvent = "interrupted"
		case relayErr != nil || streamErrMsg != "":
			errText := streamErrMsg
			if errText == "" && relayErr != nil {
				errText = relayErr.Error()
			}
			if asstMsg.Content != "" || asstMsg.ReasoningContent != "" {
				asstMsg.Status = "interrupted"
				gen.Status = "interrupted"
				terminalEvent = "interrupted"
			} else {
				asstMsg.Status = "error"
				gen.Status = "error"
				terminalEvent = "error"
			}
			if asstMsg.Meta == nil {
				asstMsg.Meta = JSONAnyMap{}
			}
			asstMsg.Meta["error_message"] = errText
			gen.ErrorMessage = errText
		default:
			asstMsg.Status = "complete"
			gen.Status = "complete"
			terminalEvent = "done"
		}
		if !hasUpstreamUsage && (asstMsg.Status == "error" || asstMsg.Status == "interrupted") && asstMsg.Content == "" && asstMsg.ReasoningContent == "" {
			asstMsg.PromptTokens = 0
			asstMsg.CompletionTokens = 0
			asstMsg.ReasoningTokens = 0
			asstMsg.TotalTokens = 0
			asstMsg.QuotaCost = 0
			gen.PromptTokens = 0
			gen.CompletionTokens = 0
			gen.TotalTokens = 0
			gen.QuotaCost = 0
		}

		// Always persist final state with a fresh background context so stop/disconnect NEVER drops generated text!
		saveCtx, cancelSave := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancelSave()
		if model.DB != nil {
			persistWorkspaceGenerationUpdate(model.DB, saveCtx, &gen)
			_ = model.DB.WithContext(saveCtx).Model(&WorkspaceConversation{}).
				Where("id = ? AND user_id = ?", conv.ID, userID).
				Updates(map[string]any{
					"last_message_at": time.Now().Unix(),
					"updated_at":      time.Now().Unix(),
				}).Error
			persistWorkspaceMessageUpdate(model.DB, saveCtx, &asstMsg)
		}
		unregisterActiveRun(asstMsg.ID)

		for _, h := range hooks {
			if h.AfterTurnComplete != nil {
				_ = h.AfterTurnComplete(saveCtx, hookCtx, &asstMsg)
			}
		}

		_ = bridge.writeEvent("usage", buildUsageSSEPayload(&asstMsg))
		payload := map[string]any{
			"conversation_id": conv.ID,
			"message":         asstMsg,
		}
		if gen.ErrorMessage != "" {
			payload["error"] = gen.ErrorMessage
		}
		_ = bridge.writeEvent(terminalEvent, payload)
	}()

	// Stream keep-alive heartbeats while the client stays connected; if the client disconnects,
	// detach the writer immediately and let the paid generation finish persisting in the background.
	keepAlive := time.NewTicker(sseKeepAliveInterval)
	defer keepAlive.Stop()
	defer bridge.detach()
	reqDone := c.Request.Context().Done()
	for {
		select {
		case <-execDone:
			return
		case <-reqDone:
			bridge.detach()
			return
		case <-keepAlive.C:
			if err := bridge.writeComment("keep-alive"); err != nil {
				bridge.detach()
				return
			}
		}
	}
}

func finalizeHookExecution(
	db *gorm.DB,
	runCtx context.Context,
	bridge *sseStreamBridge,
	asstMsg *WorkspaceMessage,
	gen *WorkspaceGeneration,
	res *ChatHookResult,
	execErr error,
	startedAt time.Time,
	hooks []ChatExecutionHooks,
	hookCtx *ChatHookContext,
) {
	asstMsg.LatencyMS = time.Since(startedAt).Milliseconds()
	if asstMsg.Meta != nil {
		delete(asstMsg.Meta, "active_tool")
	}
	hasUpstreamUsage := false
	if res != nil {
		asstMsg.Content = res.Content
		asstMsg.ReasoningContent = res.ReasoningContent
		if res.PromptTokens > 0 || res.CompletionTokens > 0 || res.ReasoningTokens > 0 || res.TotalTokens > 0 || res.QuotaCost > 0 {
			hasUpstreamUsage = true
			asstMsg.PromptTokens = res.PromptTokens
			asstMsg.CompletionTokens = res.CompletionTokens
			asstMsg.ReasoningTokens = res.ReasoningTokens
			totalTok := res.TotalTokens
			if totalTok == 0 {
				totalTok = res.PromptTokens + res.CompletionTokens
			}
			asstMsg.TotalTokens = totalTok
			asstMsg.QuotaCost = res.QuotaCost
		}
		if res.ChannelID > 0 {
			asstMsg.ChannelID = res.ChannelID
			gen.ChannelID = res.ChannelID
		}
		if res.ChannelName != "" {
			asstMsg.ChannelName = res.ChannelName
		}
		if res.Status != "" {
			asstMsg.Status = res.Status
		} else {
			asstMsg.Status = "complete"
		}
		for k, v := range res.ExtraMeta {
			if asstMsg.Meta == nil {
				asstMsg.Meta = JSONAnyMap{}
			}
			asstMsg.Meta[k] = v
		}
		if res.CacheReadTokens > 0 {
			if asstMsg.Meta == nil {
				asstMsg.Meta = JSONAnyMap{}
			}
			asstMsg.Meta["cache_read_tokens"] = res.CacheReadTokens
		}
		if res.CacheCreationTokens > 0 {
			if asstMsg.Meta == nil {
				asstMsg.Meta = JSONAnyMap{}
			}
			asstMsg.Meta["cache_creation_tokens"] = res.CacheCreationTokens
		}
		if strings.TrimSpace(res.RelayProtocol) != "" {
			if asstMsg.Meta == nil {
				asstMsg.Meta = JSONAnyMap{}
			}
			asstMsg.Meta["relay_protocol"] = strings.TrimSpace(res.RelayProtocol)
		}
		if res.ErrorMessage != "" {
			gen.ErrorMessage = strings.TrimSpace(res.ErrorMessage)
		}
	}
	isUserStop := errors.Is(execErr, context.Canceled) ||
		(runCtx != nil && errors.Is(runCtx.Err(), context.Canceled)) ||
		strings.Contains(strings.ToLower(gen.ErrorMessage), "context canceled") ||
		(execErr != nil && strings.Contains(strings.ToLower(execErr.Error()), "context canceled"))
	if isUserStop {
		asstMsg.Status = "interrupted"
		gen.ErrorMessage = ""
	} else if execErr != nil {
		if asstMsg.Content != "" || asstMsg.ReasoningContent != "" {
			asstMsg.Status = "interrupted"
		} else {
			asstMsg.Status = "error"
		}
		if gen.ErrorMessage == "" {
			gen.ErrorMessage = strings.TrimSpace(execErr.Error())
		}
	}
	if !hasUpstreamUsage && (asstMsg.Status == "error" || asstMsg.Status == "interrupted") && asstMsg.Content == "" && asstMsg.ReasoningContent == "" {
		// No upstream request succeeded or billed tokens; clear pre-call prompt estimate
		// so total_tokens and prompt_tokens stay consistent (both 0).
		asstMsg.PromptTokens = 0
		asstMsg.CompletionTokens = 0
		asstMsg.ReasoningTokens = 0
		asstMsg.TotalTokens = 0
		asstMsg.QuotaCost = 0
	} else if asstMsg.TotalTokens == 0 && (asstMsg.PromptTokens > 0 || asstMsg.CompletionTokens > 0) {
		asstMsg.TotalTokens = asstMsg.PromptTokens + asstMsg.CompletionTokens
	}
	if gen.ErrorMessage != "" {
		if asstMsg.Meta == nil {
			asstMsg.Meta = JSONAnyMap{}
		}
		asstMsg.Meta["error_message"] = gen.ErrorMessage
	}

	gen.PromptTokens = asstMsg.PromptTokens
	gen.CompletionTokens = asstMsg.CompletionTokens
	gen.TotalTokens = asstMsg.TotalTokens
	gen.QuotaCost = asstMsg.QuotaCost
	gen.Status = asstMsg.Status
	gen.FinishedAt = time.Now().Unix()
	asstMsg.UpdatedAt = gen.FinishedAt

	saveCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	if db == nil {
		db = model.DB
	}
	if db != nil {
		persistWorkspaceGenerationUpdate(db, saveCtx, gen)
		_ = db.WithContext(saveCtx).Model(&WorkspaceConversation{}).
			Where("id = ? AND user_id = ?", asstMsg.ConversationID, asstMsg.UserID).
			Updates(map[string]any{
				"last_message_at": gen.FinishedAt,
				"updated_at":      gen.FinishedAt,
			}).Error
		persistWorkspaceMessageUpdate(db, saveCtx, asstMsg)
	}
	unregisterActiveRun(asstMsg.ID)

	for _, h := range hooks {
		if h.AfterTurnComplete != nil {
			_ = h.AfterTurnComplete(saveCtx, hookCtx, asstMsg)
		}
	}
	if bridge != nil {
		_ = bridge.writeEvent("usage", buildUsageSSEPayload(asstMsg))
		SignMessageMediaURLs(asstMsg, asstMsg.UserID)
		ev := "done"
		if asstMsg.Status == "interrupted" {
			ev = "interrupted"
		} else if asstMsg.Status == "error" {
			ev = "error"
		}
		payload := map[string]any{
			"conversation_id": asstMsg.ConversationID,
			"message":         asstMsg,
		}
		if gen.ErrorMessage != "" {
			payload["error"] = gen.ErrorMessage
		}
		_ = bridge.writeEvent(ev, payload)
	}
}

func metaIntValue(meta JSONAnyMap, key string) int {
	if meta == nil {
		return 0
	}
	raw, ok := meta[key]
	if !ok || raw == nil {
		return 0
	}
	switch v := raw.(type) {
	case int:
		return v
	case int64:
		return int(v)
	case float64:
		return int(v)
	default:
		return 0
	}
}

func buildUsageSSEPayload(msg *WorkspaceMessage) map[string]any {
	out := map[string]any{
		"message_id":        msg.ID,
		"prompt_tokens":     msg.PromptTokens,
		"completion_tokens": msg.CompletionTokens,
		"reasoning_tokens":  msg.ReasoningTokens,
		"total_tokens":      msg.TotalTokens,
		"quota_cost":        msg.QuotaCost,
		"channel_id":        msg.ChannelID,
		"channel_name":      msg.ChannelName,
		"latency_ms":        msg.LatencyMS,
	}
	if v := metaIntValue(msg.Meta, "cache_read_tokens"); v > 0 {
		out["cache_read_tokens"] = v
	}
	if v := metaIntValue(msg.Meta, "cache_creation_tokens"); v > 0 {
		out["cache_creation_tokens"] = v
	}
	if proto, ok := msg.Meta["relay_protocol"].(string); ok && strings.TrimSpace(proto) != "" {
		out["relay_protocol"] = strings.TrimSpace(proto)
	}
	return out
}

func persistAssistantError(asstMsg *WorkspaceMessage, gen *WorkspaceGeneration, msg string, elapsed time.Duration) {
	now := time.Now().Unix()
	asstMsg.Status = "error"
	asstMsg.LatencyMS = elapsed.Milliseconds()
	asstMsg.UpdatedAt = now
	if asstMsg.Content == "" && asstMsg.ReasoningContent == "" && asstMsg.CompletionTokens == 0 && asstMsg.QuotaCost == 0 {
		asstMsg.PromptTokens = 0
		asstMsg.TotalTokens = 0
		gen.PromptTokens = 0
		gen.TotalTokens = 0
	}
	if asstMsg.Meta == nil {
		asstMsg.Meta = JSONAnyMap{}
	}
	asstMsg.Meta["error_message"] = msg
	gen.Status = "error"
	gen.ErrorMessage = msg
	gen.FinishedAt = now

	saveCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	persistWorkspaceMessageUpdate(model.DB, saveCtx, asstMsg)
	persistWorkspaceGenerationUpdate(model.DB, saveCtx, gen)
}

func StopMessageStream(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	convID := strings.TrimSpace(c.Param("id"))
	msgID := strings.TrimSpace(c.Param("msgId"))
	if convID == "" || msgID == "" {
		writeWorkspaceBadRequest(c, common.NewMessage("Conversation ID and message ID are required"))
		return
	}
	var msg WorkspaceMessage
	if err := model.DB.WithContext(c.Request.Context()).First(&msg, "id = ? AND conversation_id = ? AND user_id = ?", msgID, convID, userID).Error; err != nil {
		common.ApiErrorStatus(c, http.StatusNotFound, common.NewMessage("Message not found"))
		return
	}
	cancelled := cancelActiveRun(msgID, userID)
	if !cancelled && (msg.Status == "streaming" || msg.Status == "pending") {
		_ = model.DB.WithContext(c.Request.Context()).Model(&WorkspaceMessage{}).
			Where("id = ? AND user_id = ?", msgID, userID).
			Updates(map[string]any{"status": "interrupted", "updated_at": time.Now().Unix()}).Error
		cancelled = true
	}
	common.ApiSuccess(c, gin.H{"stopped": cancelled, "message_id": msgID})
}

// ParseSSEStreamReader reads an OpenAI text/event-stream body line-by-line and invokes onData for each `data:` payload.
func ParseSSEStreamReader(r *bufio.Scanner, onData func([]byte) error) error {
	for r.Scan() {
		line := strings.TrimSpace(r.Text())
		if line == "" || strings.HasPrefix(line, ":") {
			continue
		}
		if payload, ok := strings.CutPrefix(line, "data:"); ok {
			trimmed := strings.TrimSpace(payload)
			if trimmed == "" {
				continue
			}
			if err := onData([]byte(trimmed)); err != nil {
				return err
			}
		}
	}
	return r.Err()
}
