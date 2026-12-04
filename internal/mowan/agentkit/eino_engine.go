package agentkit

import (
	"bytes"
	"context"
	"encoding/base64"
	"errors"
	"fmt"
	"image/png"
	"io"
	"net/url"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/internal/mowan/docproc"
	"github.com/QuantumNous/new-api/internal/mowan/mediaworker"
	"github.com/QuantumNous/new-api/internal/mowan/workspace"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/tokenkit"
	einomodel "github.com/cloudwego/eino/components/model"
	einotool "github.com/cloudwego/eino/components/tool"
	"github.com/cloudwego/eino/compose"
	"github.com/cloudwego/eino/schema"
	"golang.org/x/image/webp"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// ============================================================================
// Persistent CheckPointStore for cloudwego/eino Interrupt & Resume (A16)
// ============================================================================

type DBCheckPointStore struct {
	db  *gorm.DB
	mu  sync.RWMutex
	mem map[string][]byte
}

var _ compose.CheckPointStore = (*DBCheckPointStore)(nil)

func NewDBCheckPointStore(db *gorm.DB) *DBCheckPointStore {
	return &DBCheckPointStore{
		db:  db,
		mem: map[string][]byte{},
	}
}

func (s *DBCheckPointStore) Get(ctx context.Context, checkPointID string) ([]byte, bool, error) {
	if s.db != nil {
		var row AgentCheckpoint
		err := s.db.WithContext(ctx).First(&row, "id = ?", checkPointID).Error
		if err == nil {
			return row.Data, true, nil
		}
		if !errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, false, err
		}
		return nil, false, nil
	}
	s.mu.RLock()
	defer s.mu.RUnlock()
	b, ok := s.mem[checkPointID]
	if !ok {
		return nil, false, nil
	}
	cp := make([]byte, len(b))
	copy(cp, b)
	return cp, true, nil
}

func (s *DBCheckPointStore) Set(ctx context.Context, checkPointID string, checkPoint []byte) error {
	cp := make([]byte, len(checkPoint))
	copy(cp, checkPoint)
	if s.db != nil {
		row := AgentCheckpoint{
			ID:        checkPointID,
			Data:      cp,
			UpdatedAt: time.Now().Unix(),
		}
		return s.db.WithContext(ctx).Clauses(clause.OnConflict{
			Columns:   []clause.Column{{Name: "id"}},
			DoUpdates: clause.AssignmentColumns([]string{"data_blob", "updated_at"}),
		}).Create(&row).Error
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	s.mem[checkPointID] = cp
	return nil
}

// ============================================================================
// Reusable Staged Human-in-the-Loop Workflow Kernel (Eino compose + Interrupt/Resume)
// Exported for future v2 46-agent multi-stage approval workflows!
// ============================================================================

type StagedWorkflowInput struct {
	RunID         string
	StageName     string
	DraftPayload  string
	RequireReview bool
}

type StagedWorkflowOutput struct {
	RunID         string
	Approved      bool
	FinalPayload  string
	ReviewerNotes string
}

type StagedWorkflowInterruptInfo struct {
	StageName    string `json:"stage_name"`
	DraftPayload string `json:"draft_payload"`
	Prompt       string `json:"prompt"`
}

type StagedWorkflowResumeDecision struct {
	Approved      bool   `json:"approved"`
	EditedPayload string `json:"edited_payload,omitempty"`
	Notes         string `json:"notes,omitempty"`
}

// BuildStagedApprovalGraph compiles a reusable cloudwego/eino compose Graph backed by
// CheckPointStore + StatefulInterrupt + ResumeWithData so multi-stage workflows can pause
// cleanly at human approval gates and resume without losing state.
func BuildStagedApprovalGraph(ctx context.Context, store compose.CheckPointStore, finalizer func(ctx context.Context, payload string, approved bool, notes string) (string, error)) (compose.Runnable[StagedWorkflowInput, StagedWorkflowOutput], error) {
	g := compose.NewGraph[StagedWorkflowInput, StagedWorkflowOutput]()

	gateNode := compose.InvokableLambda(func(ctx context.Context, in StagedWorkflowInput) (StagedWorkflowOutput, error) {
		wasInterrupted, hasState, savedJSON := compose.GetInterruptState[string](ctx)
		if !wasInterrupted {
			if !in.RequireReview {
				return StagedWorkflowOutput{
					RunID:        in.RunID,
					Approved:     true,
					FinalPayload: in.DraftPayload,
				}, nil
			}
			encodedState, _ := common.Marshal(in)
			infoJSON, _ := common.Marshal(StagedWorkflowInterruptInfo{
				StageName:    in.StageName,
				DraftPayload: in.DraftPayload,
				Prompt:       "Awaiting user confirmation to proceed",
			})
			return StagedWorkflowOutput{}, compose.StatefulInterrupt(ctx, string(infoJSON), string(encodedState))
		}

		var restored StagedWorkflowInput
		if hasState && savedJSON != "" {
			_ = common.UnmarshalJsonStr(savedJSON, &restored)
		} else {
			restored = in
		}

		isTarget, hasData, resumeJSON := compose.GetResumeContext[string](ctx)
		if !isTarget {
			return StagedWorkflowOutput{}, compose.StatefulInterrupt(ctx, savedJSON, savedJSON)
		}
		var dec StagedWorkflowResumeDecision
		if hasData && resumeJSON != "" {
			_ = common.UnmarshalJsonStr(resumeJSON, &dec)
		} else {
			dec.Approved = true
		}
		payload := restored.DraftPayload
		if strings.TrimSpace(dec.EditedPayload) != "" {
			payload = dec.EditedPayload
		}
		return StagedWorkflowOutput{
			RunID:         restored.RunID,
			Approved:      dec.Approved,
			FinalPayload:  payload,
			ReviewerNotes: dec.Notes,
		}, nil
	})

	finalizeNode := compose.InvokableLambda(func(ctx context.Context, out StagedWorkflowOutput) (StagedWorkflowOutput, error) {
		if finalizer != nil {
			res, err := finalizer(ctx, out.FinalPayload, out.Approved, out.ReviewerNotes)
			if err != nil {
				return out, err
			}
			out.FinalPayload = res
		}
		return out, nil
	})

	if err := g.AddLambdaNode("human_gate", gateNode); err != nil {
		return nil, err
	}
	if err := g.AddLambdaNode("finalize", finalizeNode); err != nil {
		return nil, err
	}
	if err := g.AddEdge(compose.START, "human_gate"); err != nil {
		return nil, err
	}
	if err := g.AddEdge("human_gate", "finalize"); err != nil {
		return nil, err
	}
	if err := g.AddEdge("finalize", compose.END); err != nil {
		return nil, err
	}
	return g.Compile(ctx, compose.WithCheckPointStore(store))
}

// ============================================================================
// Structured Artifacts & Shared Per-Message Quotas
// ============================================================================

var AllowedVChartTypes = []string{
	"line", "bar", "horizontal_bar", "pie", "scatter", "radar",
	"funnel", "gauge", "heatmap", "treemap", "sankey", "candlestick",
}

type StructuredArtifact struct {
	ID        string         `json:"id"`
	Kind      string         `json:"kind"` // markmap | vchart | html_sandbox | document | media | generated_media
	Title     string         `json:"title"`
	ChartType string         `json:"chart_type,omitempty"`
	Markdown  string         `json:"markdown,omitempty"`
	HTML      string         `json:"html,omitempty"`
	Spec      map[string]any `json:"spec,omitempty"`
	File      *ArtifactFile  `json:"file,omitempty"`
	Media     map[string]any `json:"media,omitempty"`
}

type ArtifactFile struct {
	Filename   string `json:"filename"`
	Format     string `json:"format"`
	MimeType   string `json:"mime_type"`
	SizeBytes  int64  `json:"size_bytes"`
	SlideCount int    `json:"slide_count,omitempty"`
	AssetID    string `json:"asset_id,omitempty"`
	URL        string `json:"url,omitempty"`
	DataBase64 string `json:"data_base64,omitempty"`
}

type ToolCallSource struct {
	Title   string `json:"title,omitempty"`
	URL     string `json:"url,omitempty"`
	Snippet string `json:"snippet,omitempty"`
	Domain  string `json:"domain,omitempty"`
}

type ToolCallRecord struct {
	ID          string           `json:"id"`
	Name        string           `json:"name"`
	ArgsJSON    string           `json:"args_json,omitempty"`
	Summary     string           `json:"summary,omitempty"`
	Error       string           `json:"error,omitempty"`
	DisplayArgs string           `json:"display_args,omitempty"`
	ItemCount   int              `json:"item_count,omitempty"`
	Sources     []ToolCallSource `json:"sources,omitempty"`
}

// SharedMessageQuotas tracks per-user-message shared counters across all tool calls in
// an Eino ReAct loop so splitting calls cannot bypass max_search_count / max_image_gen /
// max_video_gen / max_audio_gen (A16).
type SharedMessageQuotas struct {
	mu         sync.Mutex
	searchUsed int
	imageUsed  int
	videoUsed  int
	audioUsed  int
	maxSearch  int
	maxImage   int
	maxVideo   int
	maxAudio   int
}

func NewSharedMessageQuotas(eff EffectiveSettings) *SharedMessageQuotas {
	return &SharedMessageQuotas{
		maxSearch: eff.MaxSearchCount,
		maxImage:  eff.MaxImageGen,
		maxVideo:  eff.MaxVideoGen,
		maxAudio:  eff.MaxAudioGen,
	}
}

func (q *SharedMessageQuotas) ReserveSearch() (remaining int, ok bool) {
	q.mu.Lock()
	defer q.mu.Unlock()
	if q.searchUsed >= q.maxSearch {
		return 0, false
	}
	q.searchUsed++
	return q.maxSearch - q.searchUsed, true
}

// ReserveMedia reserves `requested` units from the shared per-message quota for kind
// (image|video|audio). Returns granted count (<= requested) or (0, false) if exhausted.
func (q *SharedMessageQuotas) ReserveMedia(kind string, requested int) (granted int, remaining int, ok bool) {
	if requested <= 0 {
		requested = 1
	}
	q.mu.Lock()
	defer q.mu.Unlock()
	switch kind {
	case "image":
		avail := q.maxImage - q.imageUsed
		if avail <= 0 {
			return 0, 0, false
		}
		granted = min(requested, avail)
		q.imageUsed += granted
		return granted, q.maxImage - q.imageUsed, true
	case "video":
		avail := q.maxVideo - q.videoUsed
		if avail <= 0 {
			return 0, 0, false
		}
		granted = min(requested, avail)
		q.videoUsed += granted
		return granted, q.maxVideo - q.videoUsed, true
	case "audio":
		avail := q.maxAudio - q.audioUsed
		if avail <= 0 {
			return 0, 0, false
		}
		granted = min(requested, avail)
		q.audioUsed += granted
		return granted, q.maxAudio - q.audioUsed, true
	default:
		return 0, 0, false
	}
}

func (q *SharedMessageQuotas) Counts() (searchUsed, imageUsed, videoUsed, audioUsed int) {
	q.mu.Lock()
	defer q.mu.Unlock()
	return q.searchUsed, q.imageUsed, q.videoUsed, q.audioUsed
}

// ============================================================================
// Eino ReAct Graph Execution Engine (A16 + A17 + A18 + A19)
// ============================================================================

type AgentRunInput struct {
	UserID            int
	ConversationID    string
	AssistantMsgID    string
	ModelName         string
	ModelContextWin   int
	SpeedTier         string
	Routing           *workspace.ResolvedUserRouting
	Settings          EffectiveSettings
	InitialMessages   []*schema.Message
	OnDemandSkills    []WorkspaceSkill
	ConversationMedia []mediaworker.ChatMediaTarget
	ChatModel         einomodel.ToolCallingChatModel
	EmitSSE           func(ev workspace.ChatSSEEvent) error
	DB                *gorm.DB
	CheckPointStore   compose.CheckPointStore
}

type AgentRunResult struct {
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
	ToolLoopsUsed       int
	BudgetWrapUp        bool
	Artifacts           []StructuredArtifact
	ToolEvents          []ToolCallRecord
}

type reactGraphState struct {
	messages            []*schema.Message
	lastAssistant       *schema.Message
	contentBuf          strings.Builder
	reasoningBuf        strings.Builder
	toolLoopsUsed       int
	budgetExhausted     bool
	wrapUpDone          bool
	promptTokens        int
	completionTokens    int
	reasoningTokens     int
	cacheReadTokens     int
	cacheCreationTokens int
	relayProtocol       string
	totalTokens         int
	quotaCost           int64
	channelID           int
	channelName         string
	artifacts           []StructuredArtifact
	toolEvents          []ToolCallRecord
	mu                  sync.Mutex
}

func (st *reactGraphState) recordUsage(u GatewayCallUsage) {
	st.mu.Lock()
	defer st.mu.Unlock()
	st.promptTokens += u.PromptTokens
	st.completionTokens += u.CompletionTokens
	st.reasoningTokens += u.ReasoningTokens
	st.cacheReadTokens += u.CacheReadTokens
	st.cacheCreationTokens += u.CacheCreationTokens
	if u.RelayProtocol != "" {
		st.relayProtocol = u.RelayProtocol
	}
	if u.TotalTokens > 0 {
		st.totalTokens += u.TotalTokens
	} else {
		add := u.PromptTokens + u.CompletionTokens
		if u.RelayProtocol == ChatProtocolClaudeMessages {
			add += u.CacheReadTokens + u.CacheCreationTokens
		}
		st.totalTokens += add
	}
	st.quotaCost += u.QuotaCost
	if u.ChannelID > 0 {
		st.channelID = u.ChannelID
	}
	if u.ChannelName != "" {
		st.channelName = u.ChannelName
	}
}

func (st *reactGraphState) currentTotalTokens() int {
	st.mu.Lock()
	defer st.mu.Unlock()
	return st.totalTokens
}

func (st *reactGraphState) addArtifact(art StructuredArtifact) {
	st.mu.Lock()
	defer st.mu.Unlock()
	st.artifacts = append(st.artifacts, art)
}

func (st *reactGraphState) resolveGeneratedImageAssetID(rawRef string) string {
	ref := strings.TrimSpace(rawRef)
	if st == nil || ref == "" {
		return ""
	}
	st.mu.Lock()
	defer st.mu.Unlock()
	for i := len(st.artifacts) - 1; i >= 0; i-- {
		art := st.artifacts[i]
		if art.Kind != "generated_media" || art.Media == nil {
			continue
		}
		if mKind, _ := art.Media["kind"].(string); mKind != "" && mKind != "image" {
			continue
		}
		parentTaskID, _ := art.Media["task_id"].(string)
		parentStudioID, _ := art.Media["studio_task_id"].(string)
		parentMatch := (parentTaskID != "" && ref == strings.TrimSpace(parentTaskID)) ||
			(parentStudioID != "" && ref == strings.TrimSpace(parentStudioID))

		switch items := art.Media["items"].(type) {
		case []MediaGenerationItem:
			for _, it := range items {
				aid := strings.TrimSpace(it.AssetID)
				if aid == "" {
					continue
				}
				if parentMatch ||
					ref == aid ||
					(it.TaskID != "" && ref == strings.TrimSpace(it.TaskID)) ||
					(it.StudioTaskID != "" && ref == strings.TrimSpace(it.StudioTaskID)) ||
					(it.URL != "" && ref == strings.TrimSpace(it.URL)) {
					return aid
				}
			}
		case []any:
			for _, rawIt := range items {
				im, ok := rawIt.(map[string]any)
				if !ok {
					continue
				}
				aid := strings.TrimSpace(fmt.Sprint(im["asset_id"]))
				if aid == "" || aid == "<nil>" {
					continue
				}
				itemTaskID, _ := im["task_id"].(string)
				itemStudioID, _ := im["studio_task_id"].(string)
				itemURL, _ := im["url"].(string)
				if parentMatch ||
					ref == aid ||
					(itemTaskID != "" && ref == strings.TrimSpace(itemTaskID)) ||
					(itemStudioID != "" && ref == strings.TrimSpace(itemStudioID)) ||
					(itemURL != "" && ref == strings.TrimSpace(itemURL)) {
					return aid
				}
			}
		}
	}
	return ""
}

func (st *reactGraphState) addToolEvent(ev ToolCallRecord) {
	st.mu.Lock()
	defer st.mu.Unlock()
	st.toolEvents = append(st.toolEvents, ev)
}

func (st *reactGraphState) snapshotResult() *AgentRunResult {
	st.mu.Lock()
	defer st.mu.Unlock()
	return &AgentRunResult{
		Content:             st.contentBuf.String(),
		ReasoningContent:    st.reasoningBuf.String(),
		PromptTokens:        st.promptTokens,
		CompletionTokens:    st.completionTokens,
		ReasoningTokens:     st.reasoningTokens,
		CacheReadTokens:     st.cacheReadTokens,
		CacheCreationTokens: st.cacheCreationTokens,
		RelayProtocol:       st.relayProtocol,
		TotalTokens:         st.totalTokens,
		QuotaCost:           st.quotaCost,
		ChannelID:           st.channelID,
		ChannelName:         st.channelName,
		ToolLoopsUsed:       st.toolLoopsUsed,
		BudgetWrapUp:        st.budgetExhausted,
		Artifacts:           append([]StructuredArtifact(nil), st.artifacts...),
		ToolEvents:          append([]ToolCallRecord(nil), st.toolEvents...),
	}
}

const maxParallelToolCalls = 3

// crossLoopParagraphSeparator returns the minimal newline separator needed to place a
// clean blank-line paragraph break between text emitted in an earlier ReAct loop and
// the first text chunk of a new ReAct loop.
func crossLoopParagraphSeparator(existing, next string) string {
	if existing == "" || next == "" {
		return ""
	}
	trailing := 0
	for i := len(existing) - 1; i >= 0 && existing[i] == '\n'; i-- {
		trailing++
	}
	leading := 0
	for i := 0; i < len(next) && next[i] == '\n'; i++ {
		leading++
	}
	if trailing+leading >= 2 {
		return ""
	}
	if trailing+leading == 1 {
		return "\n"
	}
	return "\n\n"
}

// isParallelSafeToolCall reports whether a tool invocation is independent and safe to
// execute concurrently alongside other parallel-safe tool calls in the same ReAct turn.
// Mutating or stateful tools (e.g. generate_document generation, save_long_term_memory,
// process_media) act as sequential barriers.
func isParallelSafeToolCall(canonicalName, argsJSON string) bool {
	switch canonicalName {
	case "web_search", "web_fetch",
		"fetch_memory_chunk", "search_conversation_history",
		"search_cross_conversation_history", "search_long_term_memory",
		"load_skill",
		"generate_image", "generate_video", "generate_audio":
		return true
	case "generate_document":
		// Stage-1 progressive-disclosure format manual lookup is pure read-only and
		// frequently emitted alongside generate_image / web_search in the same turn.
		req, err := docproc.UnmarshalGenerateDocRequest(argsJSON)
		if err != nil {
			return false
		}
		hasContent := len(req.Slides) > 0 ||
			len(req.Sections) > 0 ||
			len(req.Sheets) > 0 ||
			strings.TrimSpace(req.PlainText) != "" ||
			strings.TrimSpace(req.TemplateBase64) != ""
		return strings.EqualFold(strings.TrimSpace(req.Action), "get_spec") || !hasContent
	default:
		return false
	}
}

// RunAgentReActGraph compiles and executes a strongly-typed cloudwego/eino compose Graph
// driving the controllable ReAct tool loop, 3-layer token budget enforcement, shared
// generation quotas, 4-target smart chunking, and graceful task_token_budget wrap-up (A16-A19).
func RunAgentReActGraph(ctx context.Context, in AgentRunInput) (*AgentRunResult, error) {
	if in.ModelContextWin <= 0 {
		in.ModelContextWin = ModelContextWindow(in.ModelName)
	}
	if in.CheckPointStore == nil {
		in.CheckPointStore = NewDBCheckPointStore(in.DB)
	}

	state := &reactGraphState{
		messages: append([]*schema.Message(nil), in.InitialMessages...),
	}
	quotas := NewSharedMessageQuotas(in.Settings)
	var emitMu sync.Mutex
	emit := func(ev workspace.ChatSSEEvent) {
		if in.EmitSSE != nil {
			emitMu.Lock()
			_ = in.EmitSSE(ev)
			emitMu.Unlock()
		}
	}

	// Build Eino InvokableTools gated by EffectiveSettings & Active On-Demand Skills.
	toolsList, toolMap := buildAgentTools(in, state, quotas, emit)
	normalizedToolNames := buildNormalizedToolNameIndex(toolMap)
	toolInfos := make([]*schema.ToolInfo, 0, len(toolsList))
	for _, t := range toolsList {
		info, err := t.Info(ctx)
		if err == nil && info != nil {
			toolInfos = append(toolInfos, info)
		}
	}

	baseChatModel := in.ChatModel
	var gwModel *GatewayChatModel
	if baseChatModel == nil {
		effRetries := in.Settings.EffectiveFailoverRetries
		if in.Settings.FailoverRetries < 0 && in.Settings.AdminDefaultFailoverRetries == 0 && effRetries == 0 {
			relayDefaults, _ := workspace.LoadChatRelayDefaults(in.DB)
			effRetries = ResolveEffectiveFailoverRetries(in.Settings.FailoverRetries, relayDefaults.DefaultFailoverRetries)
		}
		gwModel = NewGatewayChatModel(GatewayChatModelConfig{
			UserID:          in.UserID,
			ConversationID:  in.ConversationID,
			ModelName:       in.ModelName,
			SpeedTier:       in.SpeedTier,
			FailoverRetries: &effRetries,
			Routing:         in.Routing,
			OnUsageEvent:    state.recordUsage,
		})
		baseChatModel = gwModel
	} else if gm, ok := baseChatModel.(*GatewayChatModel); ok {
		gwModel = gm
	}
	modelWithTools := baseChatModel
	if len(toolInfos) > 0 {
		if bound, err := baseChatModel.WithTools(toolInfos); err == nil && bound != nil {
			modelWithTools = bound
		}
	}

	// Build Eino compose Graph: START -> prepare -> model -> branch -> (tools -> prepare | finalize -> END)
	g := compose.NewGraph[*reactGraphState, *AgentRunResult]()

	prepareNode := compose.InvokableLambda(func(ctx context.Context, st *reactGraphState) (*reactGraphState, error) {
		// Layer-3 Task Token Budget Check: if cumulative tokens hit TaskTokenBudget,
		// halt further tool calls and instruct model to gracefully synthesize & conclude (NOT an error!).
		if in.Settings.TaskTokenBudget > 0 && st.currentTotalTokens() >= in.Settings.TaskTokenBudget && !st.budgetExhausted {
			st.budgetExhausted = true
			st.messages = append(st.messages, &schema.Message{
				Role: schema.System,
				Content: fmt.Sprintf(
					"Task cumulative token budget (%d tokens) has been reached. Do NOT call any more tools. "+
						"Synthesize all gathered evidence and deliver a clear, complete, graceful final answer now.",
					in.Settings.TaskTokenBudget,
				),
			})
			emit(workspace.ChatSSEEvent{
				Event: "budget_wrapup",
				Data: map[string]any{
					"message_id":        in.AssistantMsgID,
					"total_tokens":      st.currentTotalTokens(),
					"task_token_budget": in.Settings.TaskTokenBudget,
				},
			})
		}

		// Layer-2 Context Window Safety Margin (30% reserve + MaxSubmitTokens clamp via tokenkit).
		rawOpenAI := einoMessagesToOpenAI(st.messages)
		keptRaw, _, _ := ApplyContextWindowBudget(in.ModelName, rawOpenAI, in.Settings.MaxSubmitTokens, in.ModelContextWin)
		if len(keptRaw) < len(st.messages) {
			// Retain leading system messages at the front (protecting static cache prefix)
			// and any trailing mid-loop system directives at the end while preserving ToolCalls metadata.
			var leadingSys, nonSys, trailingSys []*schema.Message
			seenNonSys := false
			for _, m := range st.messages {
				if m.Role == schema.System && !seenNonSys {
					leadingSys = append(leadingSys, m)
				} else if m.Role == schema.System {
					trailingSys = append(trailingSys, m)
				} else {
					seenNonSys = true
					nonSys = append(nonSys, m)
				}
			}
			keepNonSys := max(1, len(keptRaw)-len(leadingSys)-len(trailingSys))
			if keepNonSys < len(nonSys) {
				nonSys = nonSys[len(nonSys)-keepNonSys:]
			}
			// Prevent leaving orphaned leading role="tool" messages separated from their assistant(tool_calls) turn.
			for len(nonSys) > 1 && nonSys[0].Role == schema.Tool {
				nonSys = nonSys[1:]
			}
			st.messages = append(append(leadingSys, nonSys...), trailingSys...)
		}
		return st, nil
	})

	modelNode := compose.InvokableLambda(func(ctx context.Context, st *reactGraphState) (*reactGraphState, error) {
		activeModel := modelWithTools
		if st.budgetExhausted || st.toolLoopsUsed >= in.Settings.MaxToolLoops {
			// Force tool-less final wrap-up turn!
			activeModel = baseChatModel
			if !st.wrapUpDone && st.toolLoopsUsed >= in.Settings.MaxToolLoops && !st.budgetExhausted {
				st.messages = append(st.messages, &schema.Message{
					Role:    schema.System,
					Content: "Maximum tool call rounds reached. Stop calling tools and provide your final answer based on all findings so far.",
				})
			}
			st.wrapUpDone = true
		}

		sr, err := activeModel.Stream(ctx, st.messages)
		if err != nil {
			return st, err
		}
		defer sr.Close()

		type toolProgressTrack struct {
			emitted       bool
			lastName      string
			lastEmitAt    time.Time
			lastEmitBytes int
		}
		var (
			turnContent   strings.Builder
			turnReasoning strings.Builder
			toolByIdx     = map[int]*schema.ToolCall{}
			toolProgress  = map[int]*toolProgressTrack{}
			turnUsage     *schema.TokenUsage
			turnExtra     map[string]any
		)
		for {
			chunk, rErr := sr.Recv()
			if errors.Is(rErr, io.EOF) {
				break
			}
			if rErr != nil {
				return st, rErr
			}
			if chunk == nil {
				continue
			}
			if len(chunk.Extra) > 0 {
				if turnExtra == nil {
					turnExtra = map[string]any{}
				}
				for k, v := range chunk.Extra {
					turnExtra[k] = v
				}
			}
			if chunk.ReasoningContent != "" {
				var sep string
				st.mu.Lock()
				if turnReasoning.Len() == 0 && st.reasoningBuf.Len() > 0 {
					sep = crossLoopParagraphSeparator(st.reasoningBuf.String(), chunk.ReasoningContent)
					if sep != "" {
						st.reasoningBuf.WriteString(sep)
					}
				}
				st.reasoningBuf.WriteString(chunk.ReasoningContent)
				st.mu.Unlock()
				turnReasoning.WriteString(chunk.ReasoningContent)
				if sep != "" {
					emit(workspace.ChatSSEEvent{
						Event: "reasoning_delta",
						Data: map[string]any{
							"message_id": in.AssistantMsgID,
							"delta":      sep,
						},
					})
				}
				emit(workspace.ChatSSEEvent{
					Event: "reasoning_delta",
					Data: map[string]any{
						"message_id": in.AssistantMsgID,
						"delta":      chunk.ReasoningContent,
					},
				})
			}
			if chunk.Content != "" {
				var sep string
				st.mu.Lock()
				if turnContent.Len() == 0 && st.contentBuf.Len() > 0 {
					sep = crossLoopParagraphSeparator(st.contentBuf.String(), chunk.Content)
					if sep != "" {
						st.contentBuf.WriteString(sep)
					}
				}
				st.contentBuf.WriteString(chunk.Content)
				st.mu.Unlock()
				turnContent.WriteString(chunk.Content)
				if sep != "" {
					emit(workspace.ChatSSEEvent{
						Event: "content_delta",
						Data: map[string]any{
							"message_id": in.AssistantMsgID,
							"delta":      sep,
						},
					})
				}
				emit(workspace.ChatSSEEvent{
					Event: "content_delta",
					Data: map[string]any{
						"message_id": in.AssistantMsgID,
						"delta":      chunk.Content,
					},
				})
			}
			for i, tc := range chunk.ToolCalls {
				idx := i
				if tc.Index != nil {
					idx = *tc.Index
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
				if tc.Function.Name != "" {
					cur.Function.Name += tc.Function.Name
				}
				if tc.Function.Arguments != "" {
					cur.Function.Arguments += tc.Function.Arguments
				}
				toolName, _, _ := resolveAgentTool(cur.Function.Name, toolMap, normalizedToolNames)
				if toolName != "" {
					tr := toolProgress[idx]
					if tr == nil {
						tr = &toolProgressTrack{}
						toolProgress[idx] = tr
					}
					argBytes := len(cur.Function.Arguments)
					now := time.Now()
					if !tr.emitted || tr.lastName != toolName || argBytes-tr.lastEmitBytes >= 512 || now.Sub(tr.lastEmitAt) >= 600*time.Millisecond {
						toolID := cur.ID
						if toolID == "" {
							toolID = fmt.Sprintf("call_%d_%d", st.toolLoopsUsed+1, idx+1)
						}
						emit(workspace.ChatSSEEvent{
							Event: "tool_call_progress",
							Data: map[string]any{
								"message_id": in.AssistantMsgID,
								"tool_id":    toolID,
								"name":       toolName,
								"bytes":      argBytes,
								"status":     "generating",
							},
						})
						tr.emitted = true
						tr.lastName = toolName
						tr.lastEmitAt = now
						tr.lastEmitBytes = argBytes
					}
				}
			}
			if chunk.ResponseMeta != nil && chunk.ResponseMeta.Usage != nil {
				turnUsage = chunk.ResponseMeta.Usage
			}
		}

		// When a custom ChatModel (e.g. unit test double) supplies ResponseMeta.Usage without
		// GatewayChatModel's OnUsageEvent callback, account those tokens into state too!
		if in.ChatModel != nil && turnUsage != nil {
			state.recordUsage(GatewayCallUsage{
				PromptTokens:     turnUsage.PromptTokens,
				CompletionTokens: turnUsage.CompletionTokens,
				TotalTokens:      turnUsage.TotalTokens,
			})
		} else if st.currentTotalTokens() == 0 && (turnContent.Len() > 0 || turnReasoning.Len() > 0) {
			estOut := tokenkit.Count(in.ModelName, turnContent.String()+turnReasoning.String())
			state.recordUsage(GatewayCallUsage{CompletionTokens: estOut, TotalTokens: estOut})
		}

		var toolCalls []schema.ToolCall
		if len(toolByIdx) > 0 && !st.wrapUpDone {
			for idx := 0; idx < len(toolByIdx)+8; idx++ {
				if tc, ok := toolByIdx[idx]; ok {
					if tc.ID == "" {
						tc.ID = fmt.Sprintf("call_%d_%d", st.toolLoopsUsed+1, idx+1)
					}
					if canonicalName, _, matched := resolveAgentTool(tc.Function.Name, toolMap, normalizedToolNames); matched {
						tc.Function.Name = canonicalName
					}
					toolCalls = append(toolCalls, *tc)
				}
			}
		}

		asst := &schema.Message{
			Role:             schema.Assistant,
			Content:          turnContent.String(),
			ReasoningContent: turnReasoning.String(),
			ToolCalls:        toolCalls,
			Extra:            turnExtra,
		}
		st.lastAssistant = asst
		st.messages = append(st.messages, asst)
		return st, nil
	})

	toolsNode := compose.InvokableLambda(func(ctx context.Context, st *reactGraphState) (*reactGraphState, error) {
		st.toolLoopsUsed++
		if st.lastAssistant == nil || len(st.lastAssistant.ToolCalls) == 0 {
			return st, nil
		}

		type preparedToolCall struct {
			tc           schema.ToolCall
			name         string
			impl         einotool.InvokableTool
			exists       bool
			argsJSON     string
			displayArgs  string
			parallelSafe bool
		}
		type toolExecOutcome struct {
			prep         preparedToolCall
			rawResultStr string
			toolErrStr   string
			rec          ToolCallRecord
		}

		// Partition tool calls into contiguous parallel-safe waves separated by any
		// stateful/mutating barrier tool so read/search/media batches execute concurrently
		// while preserving deterministic result ordering and barrier semantics.
		var waves [][]preparedToolCall
		for _, tc := range st.lastAssistant.ToolCalls {
			name, impl, exists := resolveAgentTool(tc.Function.Name, toolMap, normalizedToolNames)
			argsJSON := strings.TrimSpace(tc.Function.Arguments)
			if argsJSON == "" {
				argsJSON = "{}"
			}
			prep := preparedToolCall{
				tc:           tc,
				name:         name,
				impl:         impl,
				exists:       exists,
				argsJSON:     argsJSON,
				displayArgs:  extractToolDisplayArgs(name, argsJSON),
				parallelSafe: exists && isParallelSafeToolCall(name, argsJSON),
			}
			if prep.parallelSafe && len(waves) > 0 && len(waves[len(waves)-1]) > 0 && waves[len(waves)-1][0].parallelSafe {
				waves[len(waves)-1] = append(waves[len(waves)-1], prep)
			} else {
				waves = append(waves, []preparedToolCall{prep})
			}
		}

		emitToolCall := func(p preparedToolCall) {
			emit(workspace.ChatSSEEvent{
				Event: "tool_call",
				Data: map[string]any{
					"message_id":   in.AssistantMsgID,
					"tool_id":      p.tc.ID,
					"name":         p.name,
					"arguments":    p.argsJSON,
					"display_args": p.displayArgs,
					"loop":         st.toolLoopsUsed,
				},
			})
		}

		execOne := func(p preparedToolCall) toolExecOutcome {
			var resultStr string
			var toolErrStr string
			if !p.exists {
				toolErrStr = fmt.Sprintf("Tool %q is disabled in Advanced Settings or unavailable", p.name)
				resultStr = fmt.Sprintf(`{"error":%q}`, toolErrStr)
			} else {
				out, execErr := p.impl.InvokableRun(ctx, p.argsJSON)
				if execErr != nil {
					toolErrStr = execErr.Error()
					resultStr = fmt.Sprintf(`{"error":%q}`, toolErrStr)
				} else {
					resultStr = out
				}
			}
			rec := buildToolCallRecord(p.tc.ID, p.name, p.argsJSON, resultStr, toolErrStr)
			emit(workspace.ChatSSEEvent{
				Event: "tool_result",
				Data: map[string]any{
					"message_id":   in.AssistantMsgID,
					"tool_id":      p.tc.ID,
					"name":         p.name,
					"summary":      rec.Summary,
					"display_args": rec.DisplayArgs,
					"item_count":   rec.ItemCount,
					"sources":      rec.Sources,
					"error":        rec.Error,
				},
			})
			return toolExecOutcome{
				prep:         p,
				rawResultStr: resultStr,
				toolErrStr:   toolErrStr,
				rec:          rec,
			}
		}

		commitOutcome := func(out toolExecOutcome) {
			resultStr := out.rawResultStr
			// Target #4 Smart Context Optimization: chunk oversized tool payloads automatically (A17)!
			// Executed sequentially after wave completion to avoid concurrent SQLite write contention.
			if in.Settings.SmartContextOpt && in.DB != nil {
				toolSourceID := fmt.Sprintf("tool_%s_%s", out.prep.name, out.prep.tc.ID)
				if indexed, idxErr := IndexOversizedContent(ctx, in.DB, IndexContentInput{
					UserID:         in.UserID,
					ConversationID: in.ConversationID,
					ModelName:      in.ModelName,
					SourceType:     ChunkSourceToolResult,
					SourceID:       toolSourceID,
					SourceTitle:    "Tool result: " + out.prep.name,
					FullText:       resultStr,
					ChunkThreshold: in.Settings.EffectiveToolChunkThreshold,
				}); idxErr == nil && indexed != nil && indexed.Chunked {
					resultStr = fmt.Sprintf(
						"[Oversized tool result from `%s` externalized into %d chunks (~%d tokens > effective threshold %d). "+
							"Call `fetch_memory_chunk` with source_id=%q and chunk_index to read full parts.]\nHead excerpt:\n%s\n\nChunks:\n%s",
						out.prep.name, indexed.ChunkCount, indexed.TotalTokens, in.Settings.EffectiveToolChunkThreshold,
						toolSourceID, indexed.HeadPreview, strings.Join(indexed.DirectoryLines, "\n"),
					)
				}
			}

			st.addToolEvent(out.rec)
			st.messages = append(st.messages, &schema.Message{
				Role:       schema.Tool,
				ToolCallID: out.prep.tc.ID,
				ToolName:   out.prep.name,
				Content:    resultStr,
			})
		}

		for _, wave := range waves {
			if ctx.Err() != nil {
				return st, ctx.Err()
			}
			if len(wave) == 1 {
				emitToolCall(wave[0])
				commitOutcome(execOne(wave[0]))
				continue
			}

			// Emit all tool_call events for this parallel wave upfront so the UI shows all
			// concurrent tasks running simultaneously.
			for _, p := range wave {
				emitToolCall(p)
			}

			outcomes := make([]toolExecOutcome, len(wave))
			sem := make(chan struct{}, min(maxParallelToolCalls, len(wave)))
			var wg sync.WaitGroup
			for idx, p := range wave {
				wg.Add(1)
				go func(slot int, item preparedToolCall) {
					defer wg.Done()
					select {
					case sem <- struct{}{}:
						defer func() { <-sem }()
					case <-ctx.Done():
						return
					}
					if ctx.Err() != nil {
						return
					}
					outcomes[slot] = execOne(item)
				}(idx, p)
			}
			wg.Wait()
			if ctx.Err() != nil {
				return st, ctx.Err()
			}
			for _, out := range outcomes {
				commitOutcome(out)
			}
		}
		return st, nil
	})

	finalizeNode := compose.InvokableLambda(func(ctx context.Context, st *reactGraphState) (*AgentRunResult, error) {
		return st.snapshotResult(), nil
	})

	if err := g.AddLambdaNode("prepare", prepareNode); err != nil {
		return nil, err
	}
	if err := g.AddLambdaNode("model", modelNode); err != nil {
		return nil, err
	}
	if err := g.AddLambdaNode("tools", toolsNode); err != nil {
		return nil, err
	}
	if err := g.AddLambdaNode("finalize", finalizeNode); err != nil {
		return nil, err
	}

	if err := g.AddEdge(compose.START, "prepare"); err != nil {
		return nil, err
	}
	if err := g.AddEdge("prepare", "model"); err != nil {
		return nil, err
	}
	branch := compose.NewGraphBranch(func(ctx context.Context, st *reactGraphState) (string, error) {
		if st.wrapUpDone || st.lastAssistant == nil || len(st.lastAssistant.ToolCalls) == 0 {
			return "finalize", nil
		}
		// If cumulative token budget is already hit, route back to prepare -> model for graceful tool-less wrap-up!
		if in.Settings.TaskTokenBudget > 0 && st.currentTotalTokens() >= in.Settings.TaskTokenBudget {
			return "prepare", nil
		}
		if st.toolLoopsUsed >= in.Settings.MaxToolLoops {
			return "prepare", nil
		}
		return "tools", nil
	}, map[string]bool{
		"tools":    true,
		"prepare":  true,
		"finalize": true,
	})
	if err := g.AddBranch("model", branch); err != nil {
		return nil, err
	}
	if err := g.AddEdge("tools", "prepare"); err != nil {
		return nil, err
	}
	if err := g.AddEdge("finalize", compose.END); err != nil {
		return nil, err
	}

	maxSteps := max(16, (in.Settings.MaxToolLoops+3)*4)
	runnable, err := g.Compile(ctx, compose.WithMaxRunSteps(maxSteps), compose.WithCheckPointStore(in.CheckPointStore))
	if err != nil {
		return nil, fmt.Errorf("compile eino agent graph: %w", err)
	}
	res, err := runnable.Invoke(ctx, state)
	if err != nil {
		// Wait briefly for in-flight GatewayChatModel stream goroutines to complete settlement
		// and record billed tokens/quota before snapshotting partial results.
		if gwModel != nil {
			gwModel.WaitInFlight(5 * time.Second)
		}
		// Always return accumulated partial result (tokens, quota, channel, tool_events,
		// artifacts, partial content) so later-turn failures never drop prior-turn usage or diagnostics.
		return state.snapshotResult(), err
	}
	return res, nil
}

// ============================================================================
// Eino InvokableTool Implementations (Strictly Gated by EffectiveSettings)
// ============================================================================

type simpleTool struct {
	info *schema.ToolInfo
	run  func(ctx context.Context, argsJSON string) (string, error)
}

func (t *simpleTool) Info(_ context.Context) (*schema.ToolInfo, error) { return t.info, nil }
func (t *simpleTool) InvokableRun(ctx context.Context, argumentsInJSON string, _ ...einotool.Option) (string, error) {
	return t.run(ctx, argumentsInJSON)
}

func normalizeToolLookupKey(raw string) string {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return ""
	}
	var b strings.Builder
	b.Grow(len(trimmed))
	for i := 0; i < len(trimmed); i++ {
		ch := trimmed[i]
		switch {
		case ch >= 'A' && ch <= 'Z':
			b.WriteByte(ch + ('a' - 'A'))
		case (ch >= 'a' && ch <= 'z') || (ch >= '0' && ch <= '9'):
			b.WriteByte(ch)
		case ch == '_' || ch == '-' || ch == ' ' || ch == '\t':
			continue
		default:
			b.WriteByte(ch)
		}
	}
	return b.String()
}

func buildNormalizedToolNameIndex(toolMap map[string]einotool.InvokableTool) map[string]string {
	idx := make(map[string]string, len(toolMap))
	names := make([]string, 0, len(toolMap))
	for name := range toolMap {
		names = append(names, name)
	}
	slices.Sort(names)
	for _, name := range names {
		if key := normalizeToolLookupKey(name); key != "" {
			if _, exists := idx[key]; !exists {
				idx[key] = name
			}
		}
	}
	return idx
}

func resolveAgentTool(rawName string, toolMap map[string]einotool.InvokableTool, normalizedIdx map[string]string) (string, einotool.InvokableTool, bool) {
	trimmed := strings.TrimSpace(rawName)
	if trimmed == "" {
		return "", nil, false
	}
	if impl, ok := toolMap[trimmed]; ok {
		return trimmed, impl, true
	}
	if canon, ok := normalizedIdx[normalizeToolLookupKey(trimmed)]; ok {
		if impl, exists := toolMap[canon]; exists {
			return canon, impl, true
		}
	}
	return trimmed, nil, false
}

func buildAgentTools(
	in AgentRunInput,
	state *reactGraphState,
	quotas *SharedMessageQuotas,
	emit func(workspace.ChatSSEEvent),
) ([]einotool.InvokableTool, map[string]einotool.InvokableTool) {
	eff := in.Settings
	var list []einotool.InvokableTool
	byName := map[string]einotool.InvokableTool{}

	register := func(t einotool.InvokableTool) {
		info, _ := t.Info(context.Background())
		list = append(list, t)
		byName[info.Name] = t
	}

	// 1. Web Search (/v1/tools/search)
	if eff.WebSearch {
		register(&simpleTool{
			info: &schema.ToolInfo{
				Name: "web_search",
				Desc: "Search the live web for recent facts, news, documentation, or citations.",
				ParamsOneOf: schema.NewParamsOneOfByParams(map[string]*schema.ParameterInfo{
					"query": {Type: schema.String, Desc: "Search query text", Required: true},
					"count": {Type: schema.Integer, Desc: "Number of results (1-10)"},
				}),
			},
			run: func(ctx context.Context, argsJSON string) (string, error) {
				var args struct {
					Query string `json:"query"`
					Count int    `json:"count"`
				}
				if err := common.UnmarshalJsonStr(argsJSON, &args); err != nil || strings.TrimSpace(args.Query) == "" {
					return "", errors.New("web_search requires a non-empty query")
				}
				if _, ok := quotas.ReserveSearch(); !ok {
					return "", fmt.Errorf("web_search quota reached (%d searches per message)", eff.MaxSearchCount)
				}
				fn := getWebSearchExecutor()
				if fn == nil {
					return "", errors.New("web search tool channel is not configured on gateway")
				}
				searchCount := args.Count
				if searchCount <= 0 {
					searchCount = 5
				} else {
					searchCount = clampInt(searchCount, 1, 10)
				}
				res, err := fn(ctx, WebSearchRequest{UserID: in.UserID, Query: args.Query, Count: searchCount})
				if err != nil {
					return "", err
				}
				if res.QuotaCost > 0 {
					state.recordUsage(GatewayCallUsage{QuotaCost: res.QuotaCost})
				}
				return res.RawJSON, nil
			},
		})
	}

	// 2. Web Fetch (/v1/tools/fetch — independent switch from web_search)
	if eff.WebFetch {
		register(&simpleTool{
			info: &schema.ToolInfo{
				Name: "web_fetch",
				Desc: "Fetch and read the full readable content of a specific web page URL.",
				ParamsOneOf: schema.NewParamsOneOfByParams(map[string]*schema.ParameterInfo{
					"url": {Type: schema.String, Desc: "HTTP/HTTPS URL to fetch", Required: true},
				}),
			},
			run: func(ctx context.Context, argsJSON string) (string, error) {
				var args struct {
					URL string `json:"url"`
				}
				if err := common.UnmarshalJsonStr(argsJSON, &args); err != nil || strings.TrimSpace(args.URL) == "" {
					return "", errors.New("web_fetch requires a valid URL")
				}
				fn := getWebFetchExecutor()
				if fn == nil {
					return "", errors.New("web fetch tool channel is not configured on gateway")
				}
				res, err := fn(ctx, WebFetchRequest{UserID: in.UserID, URL: strings.TrimSpace(args.URL)})
				if err != nil {
					return "", err
				}
				if res.QuotaCost > 0 {
					state.recordUsage(GatewayCallUsage{QuotaCost: res.QuotaCost})
				}
				if res.Content != "" {
					return fmt.Sprintf("Title: %s\n\n%s", res.Title, res.Content), nil
				}
				return res.RawJSON, nil
			},
		})
	}

	// 3. History Recall & External Memory Chunk Fetch
	if eff.HistoryRecall || eff.SmartContextOpt {
		register(&simpleTool{
			info: &schema.ToolInfo{
				Name: "fetch_memory_chunk",
				Desc: "Read an exact externalized memory chunk from an uploaded large document, pasted long text, conversation history, or oversized tool result.",
				ParamsOneOf: schema.NewParamsOneOfByParams(map[string]*schema.ParameterInfo{
					"source_id":   {Type: schema.String, Desc: "Source identifier from the chunk directory", Required: true},
					"chunk_index": {Type: schema.Integer, Desc: "Zero-based chunk index to fetch", Required: true},
				}),
			},
			run: func(ctx context.Context, argsJSON string) (string, error) {
				var args struct {
					SourceID   string `json:"source_id"`
					ChunkIndex int    `json:"chunk_index"`
				}
				if err := common.UnmarshalJsonStr(argsJSON, &args); err != nil || strings.TrimSpace(args.SourceID) == "" {
					return "", errors.New("fetch_memory_chunk requires source_id and chunk_index")
				}
				ch, err := FetchMemoryChunk(ctx, in.DB, in.UserID, in.ConversationID, args.SourceID, args.ChunkIndex)
				if err != nil {
					return "", err
				}
				return fmt.Sprintf("[%s | chunk #%d | heading=%s]\n%s", ch.SourceTitle, ch.ChunkIndex, ch.Heading, ch.Content), nil
			},
		})
	}

	if eff.HistoryRecall {
		register(&simpleTool{
			info: &schema.ToolInfo{
				Name: "search_conversation_history",
				Desc: "Search earlier turns, externalized documents, and media references inside the current conversation.",
				ParamsOneOf: schema.NewParamsOneOfByParams(map[string]*schema.ParameterInfo{
					"query": {Type: schema.String, Desc: "Search keywords or semantic query", Required: true},
					"limit": {Type: schema.Integer, Desc: "Max matches (1-10)"},
				}),
			},
			run: func(ctx context.Context, argsJSON string) (string, error) {
				var args struct {
					Query string `json:"query"`
					Limit int    `json:"limit"`
				}
				if err := common.UnmarshalJsonStr(argsJSON, &args); err != nil || strings.TrimSpace(args.Query) == "" {
					return "", errors.New("query is required")
				}
				hits, _, err := SearchChunksHybrid(ctx, in.DB, in.UserID, in.ConversationID, false, args.Query, clampInt(args.Limit, 1, 10))
				if err != nil {
					return "", err
				}
				raw, _ := common.Marshal(map[string]any{"hits": hits})
				return string(raw), nil
			},
		})
	}

	// 4. Cross-Conversation Recall (strictly gated on HistoryRecall && CrossChatRecall!)
	if eff.HistoryRecall && eff.CrossChatRecall {
		register(&simpleTool{
			info: &schema.ToolInfo{
				Name: "search_cross_conversation_history",
				Desc: "Search across all of the user's past conversations and externalized chunks. Each result includes its source conversation title and ID.",
				ParamsOneOf: schema.NewParamsOneOfByParams(map[string]*schema.ParameterInfo{
					"query": {Type: schema.String, Desc: "Search query", Required: true},
					"limit": {Type: schema.Integer, Desc: "Max matches (1-10)"},
				}),
			},
			run: func(ctx context.Context, argsJSON string) (string, error) {
				var args struct {
					Query string `json:"query"`
					Limit int    `json:"limit"`
				}
				if err := common.UnmarshalJsonStr(argsJSON, &args); err != nil || strings.TrimSpace(args.Query) == "" {
					return "", errors.New("query is required")
				}
				hits, _, err := SearchChunksHybrid(ctx, in.DB, in.UserID, in.ConversationID, true, args.Query, clampInt(args.Limit, 1, 10))
				if err != nil {
					return "", err
				}
				raw, _ := common.Marshal(map[string]any{"hits": hits})
				return string(raw), nil
			},
		})
	}

	// 5. Long-Term Memory Lookup & Save
	if eff.LongTermMemory {
		register(&simpleTool{
			info: &schema.ToolInfo{
				Name: "search_long_term_memory",
				Desc: "Look up facts from the user's persistent long-term memory.",
				ParamsOneOf: schema.NewParamsOneOfByParams(map[string]*schema.ParameterInfo{
					"query": {Type: schema.String, Desc: "Search query", Required: true},
				}),
			},
			run: func(ctx context.Context, argsJSON string) (string, error) {
				var args struct {
					Query string `json:"query"`
				}
				_ = common.UnmarshalJsonStr(argsJSON, &args)
				rec, err := RecallMemoriesForPrompt(ctx, in.DB, in.UserID, in.ModelName, args.Query, AutoRecallMaxTokens)
				if err != nil {
					return "", err
				}
				raw, _ := common.Marshal(map[string]any{"memories": rec.Items, "tokens": rec.TokenCount})
				return string(raw), nil
			},
		})
		register(&simpleTool{
			info: &schema.ToolInfo{
				Name: "save_long_term_memory",
				Desc: "Persist a durable user preference or profile fact into long-term memory.",
				ParamsOneOf: schema.NewParamsOneOfByParams(map[string]*schema.ParameterInfo{
					"category": {Type: schema.String, Desc: "Short category label (e.g. profile, preference, work, hobbies)"},
					"content":  {Type: schema.String, Desc: "Concise factual memory statement", Required: true},
					"source":   {Type: schema.String, Desc: "auto or interview"},
				}),
			},
			run: func(ctx context.Context, argsJSON string) (string, error) {
				var args struct {
					Category string `json:"category"`
					Content  string `json:"content"`
					Source   string `json:"source"`
				}
				if err := common.UnmarshalJsonStr(argsJSON, &args); err != nil || strings.TrimSpace(args.Content) == "" {
					return "", errors.New("content is required")
				}
				src := MemorySourceAuto
				if args.Source == MemorySourceInterview {
					src = MemorySourceInterview
				}
				mem, err := CreateMemory(ctx, in.DB, CreateMemoryInput{
					UserID:   in.UserID,
					Category: args.Category,
					Content:  args.Content,
					Source:   src,
				})
				if err != nil {
					return "", err
				}
				raw, _ := common.Marshal(map[string]any{"saved": true, "memory": mem})
				return string(raw), nil
			},
		})
	}

	// 6. In-Chat Image / Video / Audio Generation (Shared Per-Message Quotas + Authorized Model Allowlist!)
	registerMediaGenTool := func(kind, toolName, desc string, allowedModels []string) {
		register(&simpleTool{
			info: &schema.ToolInfo{
				Name: toolName,
				Desc: fmt.Sprintf("%s Authorized models: %s.", desc, strings.Join(allowedModels, ", ")),
				ParamsOneOf: schema.NewParamsOneOfByParams(map[string]*schema.ParameterInfo{
					"prompt": {Type: schema.String, Desc: "Detailed generation prompt", Required: true},
					"model":  {Type: schema.String, Desc: "One of the authorized models", Enum: allowedModels},
					"count":  {Type: schema.Integer, Desc: "Number of outputs to generate (default 1)"},
					"size":   {Type: schema.String, Desc: "Optional image size or aspect ratio"},
				}),
			},
			run: func(ctx context.Context, argsJSON string) (string, error) {
				var args struct {
					Prompt      string `json:"prompt"`
					Model       string `json:"model"`
					Count       int    `json:"count"`
					Size        string `json:"size"`
					DurationSec int    `json:"duration_sec"`
					Voice       string `json:"voice"`
				}
				if err := common.UnmarshalJsonStr(argsJSON, &args); err != nil || strings.TrimSpace(args.Prompt) == "" {
					return "", errors.New("prompt is required")
				}
				chosenModel := strings.TrimSpace(args.Model)
				if chosenModel == "" {
					chosenModel = allowedModels[0]
				}
				if !slices.Contains(allowedModels, chosenModel) {
					return "", fmt.Errorf("model %q is not in user's authorized %s models", chosenModel, kind)
				}
				reqCount := args.Count
				if reqCount <= 0 {
					reqCount = 1
				}
				granted, remaining, ok := quotas.ReserveMedia(kind, reqCount)
				if !ok {
					return "", fmt.Errorf("shared per-message %s generation quota exhausted", kind)
				}
				fn := getMediaGenerationExecutor()
				if fn == nil {
					return "", fmt.Errorf("%s generation relay is not initialized", kind)
				}
				res, err := fn(ctx, MediaGenerationRequest{
					UserID:         in.UserID,
					ConversationID: in.ConversationID,
					Kind:           kind,
					ModelName:      chosenModel,
					Prompt:         args.Prompt,
					Count:          granted,
					Size:           args.Size,
					DurationSec:    args.DurationSec,
					Voice:          args.Voice,
				})
				if err != nil {
					return "", err
				}
				if res.QuotaCost > 0 {
					state.recordUsage(GatewayCallUsage{QuotaCost: res.QuotaCost})
				}
				art := StructuredArtifact{
					ID:    "art_" + strings.ReplaceAll(common.GetUUID(), "-", ""),
					Kind:  "generated_media",
					Title: fmt.Sprintf("%s (%s)", chosenModel, kind),
					Media: map[string]any{
						"kind":           kind,
						"model_name":     chosenModel,
						"task_id":        res.TaskID,
						"studio_task_id": res.StudioTaskID,
						"status":         res.Status,
						"items":          res.Items,
					},
				}
				state.addArtifact(art)
				emit(workspace.ChatSSEEvent{
					Event: "artifact",
					Data:  map[string]any{"message_id": in.AssistantMsgID, "artifact": art},
				})
				toolResult := map[string]any{
					"result":          res,
					"granted_count":   granted,
					"remaining_quota": remaining,
				}
				if kind == "image" {
					assetIDs := make([]string, 0, len(res.Items))
					for _, it := range res.Items {
						if aid := strings.TrimSpace(it.AssetID); aid != "" {
							assetIDs = append(assetIDs, aid)
						}
					}
					if len(assetIDs) > 0 {
						toolResult["asset_ids"] = assetIDs
					}
					if len(res.Items) > 0 && len(assetIDs) < len(res.Items) {
						toolResult["warning"] = "One or more generated images could not be persisted as workspace assets (missing asset_id) and cannot be embedded into PPTX slides via image_asset_id; share the image URLs separately or use non-image slide layouts."
					}
				}
				raw, _ := common.Marshal(toolResult)
				return string(raw), nil
			},
		})
	}
	disabledModelsCfg, _ := workspace.LoadDisabledModelsConfig(in.DB)
	allowedImageModels := workspace.FilterOutDisabledModels(disabledModelsCfg.Patterns, eff.ImageGenModels)
	allowedVideoModels := workspace.FilterOutDisabledModels(disabledModelsCfg.Patterns, eff.VideoGenModels)
	allowedAudioModels := workspace.FilterOutDisabledModels(disabledModelsCfg.Patterns, eff.AudioGenModels)
	if eff.ImageGen && len(allowedImageModels) > 0 {
		registerMediaGenTool("image", "generate_image", "Generate images using user-authorized models. Persisted workspace image asset_ids (asset_ids / result.items[].asset_id) can be embedded directly into generate_document PPTX image slides (image-right, image-left, hero-image, split-bleed, image-text) as well as title/section visual covers via image_asset_id.", allowedImageModels)
	}
	if eff.VideoGen && len(allowedVideoModels) > 0 {
		registerMediaGenTool("video", "generate_video", "Generate one short text-to-video clip (about 5 seconds) from a text prompt using user-authorized models. Reference images or first/last frames cannot be supplied; size is ignored.", allowedVideoModels)
	}
	if eff.AudioGen && len(allowedAudioModels) > 0 {
		registerMediaGenTool("audio", "generate_audio", "Synthesize speech (text-to-speech, mp3) that reads the prompt text aloud using user-authorized models. It cannot compose or sing music; for songs, direct the user to the workspace AI music studio.", allowedAudioModels)
	}

	// 7. Document Generation (`docproc` — Two-Stage Progressive Disclosure + PptxGenJS Multi-Layout Engine)
	if eff.DocGen {
		tableParamInfo := &schema.ParameterInfo{
			Type: schema.Object,
			Desc: "Optional structured table",
			SubParams: map[string]*schema.ParameterInfo{
				"headers": {Type: schema.Array, ElemInfo: &schema.ParameterInfo{Type: schema.String}, Desc: "Header cells"},
				"rows": {
					Type:     schema.Array,
					ElemInfo: &schema.ParameterInfo{Type: schema.Array, ElemInfo: &schema.ParameterInfo{Type: schema.String}},
					Desc:     "Data rows",
				},
			},
		}
		cardParamInfo := &schema.ParameterInfo{
			Type: schema.Object,
			SubParams: map[string]*schema.ParameterInfo{
				"badge":       {Type: schema.String, Desc: "Short index badge e.g. 01, 02"},
				"tag":         {Type: schema.String, Desc: "Short pill tag e.g. 成立, +38%"},
				"title":       {Type: schema.String, Desc: "Card title"},
				"value":       {Type: schema.String, Desc: "Optional hero stat value e.g. 4.0亿"},
				"label":       {Type: schema.String, Desc: "KPI label (for kpi-metrics)"},
				"delta":       {Type: schema.String, Desc: "KPI delta badge (for kpi-metrics)"},
				"description": {Type: schema.String, Desc: "Concise 1-2 line insight"},
				"accent":      {Type: schema.String, Enum: []string{"primary", "accent"}, Desc: "Optional accent tone"},
			},
		}
		register(&simpleTool{
			info: &schema.ToolInfo{
				Name: "generate_document",
				Desc: "Generate a downloadable office document (.pptx, .docx, .xlsx, .txt, .md) and attach a download + save-to-assets card. IMPORTANT for .pptx (and recommended for .docx/.xlsx): FIRST call generate_document with ONLY {\"format\":\"pptx\"} (omitting slides/content) to retrieve the complete formatting manual, layouts, and themes; THEN call generate_document a second time with the full structured payload.",
				ParamsOneOf: schema.NewParamsOneOfByParams(map[string]*schema.ParameterInfo{
					"format":           {Type: schema.String, Desc: "Document format", Enum: []string{"pptx", "docx", "xlsx", "txt", "md"}, Required: true},
					"action":           {Type: schema.String, Desc: "Use get_spec (or omit content) on step 1 to retrieve the format manual; use generate on step 2.", Enum: []string{"get_spec", "generate"}},
					"filename":         {Type: schema.String, Desc: "Optional output filename without extension (e.g. Demo演示_三页样张)"},
					"title":            {Type: schema.String, Desc: "Document or presentation title (required when generating)"},
					"subtitle":         {Type: schema.String, Desc: "Optional subtitle or tagline"},
					"author":           {Type: schema.String, Desc: "Optional author or presenter"},
					"footer_text":      {Type: schema.String, Desc: "Optional PPTX slide footer text (e.g. Demo Deck · 3 Pages)"},
					"theme_preset":     {Type: schema.String, Desc: "PPTX design system (each has distinct visual skeleton, header, cover, and card language; choose based on topic/brand rather than reusing one default)", Enum: []string{"minimal_light", "consulting_clean", "navy_teal", "dark_tech", "editorial_warm", "pitch_bold", "gov_red"}},
					"style_preset":     {Type: schema.String, Desc: "DOCX style preset", Enum: []string{"standard", "business", "official"}},
					"primary_color":    {Type: schema.String, Desc: "Optional 6-digit hex primary color override (e.g. 2F5D50)"},
					"accent_color":     {Type: schema.String, Desc: "Optional 6-digit hex accent color override (e.g. C86D3B)"},
					"background_color": {Type: schema.String, Desc: "Optional 6-digit hex slide background override (auto-adapts light/dark surfaces)"},
					"font_face":        {Type: schema.String, Desc: "Optional body font face override (e.g. Microsoft YaHei, PingFang SC, Calibri)"},
					"heading_font":     {Type: schema.String, Desc: "Optional heading font face override for typography pairing (e.g. SimSun, SimHei, Georgia, Cambria)"},
					"cover_variant":    {Type: schema.String, Desc: "Optional cover slide composition override", Enum: []string{"asymmetric", "centered", "split-image", "full-bleed"}},
					"slides": {
						Type: schema.Array,
						Desc: "Ordered PPTX slides array. Exact length equals requested page count (start with layout=title, end with layout=closing).",
						ElemInfo: &schema.ParameterInfo{
							Type: schema.Object,
							SubParams: map[string]*schema.ParameterInfo{
								"layout": {
									Type: schema.String,
									Desc: "Semantic slide layout",
									Enum: []string{"title", "agenda", "section", "cards-grid", "kpi-metrics", "two-column", "comparison", "bullets", "timeline", "table", "chart", "image-right", "image-left", "hero-image", "split-bleed", "image-text", "quote", "closing"},
								},
								"variant":    {Type: schema.String, Desc: "Optional per-slide composition variant (e.g. split-image, full-bleed, half-bleed, framed, clean, centered, asymmetric)"},
								"surface":    {Type: schema.String, Desc: "Optional per-slide light/dark surface override", Enum: []string{"light", "dark"}},
								"kicker":     {Type: schema.String, Desc: "Short uppercase kicker label above title"},
								"title":      {Type: schema.String, Desc: "Slide headline"},
								"subtitle":   {Type: schema.String, Desc: "Slide subtitle or lead sentence"},
								"meta":       {Type: schema.String, Desc: "Optional cover metadata line"},
								"bullets":    {Type: schema.Array, ElemInfo: &schema.ParameterInfo{Type: schema.String}, Desc: "Concise bullet items"},
								"paragraphs": {Type: schema.Array, ElemInfo: &schema.ParameterInfo{Type: schema.String}, Desc: "Short narrative paragraphs or summary callout"},
								"cards":      {Type: schema.Array, ElemInfo: cardParamInfo, Desc: "Cards for cards-grid layout (2/3/4/6 cards)"},
								"metrics":    {Type: schema.Array, ElemInfo: cardParamInfo, Desc: "Hero KPI metrics for kpi-metrics layout (2-4 metrics)"},
								"columns": {
									Type: schema.Array,
									Desc: "Comparison columns for two-column layout (2-3 columns)",
									ElemInfo: &schema.ParameterInfo{
										Type: schema.Object,
										SubParams: map[string]*schema.ParameterInfo{
											"title":     {Type: schema.String, Desc: "Column heading"},
											"tag":       {Type: schema.String, Desc: "Optional column subtitle/tag"},
											"items":     {Type: schema.Array, ElemInfo: &schema.ParameterInfo{Type: schema.String}, Desc: "Column bullet items"},
											"highlight": {Type: schema.Boolean, Desc: "Accent border highlight"},
										},
									},
								},
								"steps": {
									Type: schema.Array,
									Desc: "Ordered steps for timeline layout (3-5 steps)",
									ElemInfo: &schema.ParameterInfo{
										Type: schema.Object,
										SubParams: map[string]*schema.ParameterInfo{
											"step":        {Type: schema.String, Desc: "Step badge e.g. 01"},
											"date":        {Type: schema.String, Desc: "Date or stage label"},
											"title":       {Type: schema.String, Desc: "Step title"},
											"description": {Type: schema.String, Desc: "Step detail"},
										},
									},
								},
								"table": tableParamInfo,
								"chart": {
									Type: schema.Object,
									Desc: "Native editable PowerPoint chart for chart layout",
									SubParams: map[string]*schema.ParameterInfo{
										"chart_type": {Type: schema.String, Enum: []string{"col", "bar", "line", "pie", "doughnut"}, Desc: "Chart type"},
										"title":      {Type: schema.String, Desc: "Chart title"},
										"categories": {Type: schema.Array, ElemInfo: &schema.ParameterInfo{Type: schema.String}, Desc: "X-axis or slice labels"},
										"series": {
											Type: schema.Array,
											ElemInfo: &schema.ParameterInfo{
												Type: schema.Object,
												SubParams: map[string]*schema.ParameterInfo{
													"name":   {Type: schema.String, Desc: "Series name"},
													"values": {Type: schema.Array, ElemInfo: &schema.ParameterInfo{Type: schema.Number}, Desc: "Numeric values"},
												},
											},
											Desc: "Data series",
										},
										"takeaway": {Type: schema.String, Desc: "Key chart takeaway"},
									},
								},
								"quote": {
									Type: schema.Object,
									Desc: "Statement for quote layout",
									SubParams: map[string]*schema.ParameterInfo{
										"text":   {Type: schema.String, Desc: "Quote statement"},
										"author": {Type: schema.String, Desc: "Speaker / source"},
										"role":   {Type: schema.String, Desc: "Role / context"},
									},
								},
								"image_asset_id": {Type: schema.String, Desc: "Optional workspace image asset_id to embed on image-right/image-left/hero-image/split-bleed/image-text, or as cover/section artwork on title/section slides"},
								"image_caption":  {Type: schema.String, Desc: "Caption beneath embedded image"},
								"notes":          {Type: schema.String, Desc: "Presenter speaker notes for this slide"},
							},
						},
					},
					"sections": {
						Type: schema.Array,
						Desc: "Structured sections for .docx generation",
						ElemInfo: &schema.ParameterInfo{
							Type: schema.Object,
							SubParams: map[string]*schema.ParameterInfo{
								"heading":    {Type: schema.String, Desc: "Section heading"},
								"level":      {Type: schema.Integer, Desc: "Heading level 1-4"},
								"paragraphs": {Type: schema.Array, ElemInfo: &schema.ParameterInfo{Type: schema.String}},
								"bullets":    {Type: schema.Array, ElemInfo: &schema.ParameterInfo{Type: schema.String}},
								"table":      tableParamInfo,
							},
						},
					},
					"sheets": {
						Type: schema.Array,
						Desc: "Structured worksheets for .xlsx generation",
						ElemInfo: &schema.ParameterInfo{
							Type: schema.Object,
							SubParams: map[string]*schema.ParameterInfo{
								"name":    {Type: schema.String, Desc: "Worksheet name"},
								"headers": {Type: schema.Array, ElemInfo: &schema.ParameterInfo{Type: schema.String}},
								"rows": {
									Type:     schema.Array,
									ElemInfo: &schema.ParameterInfo{Type: schema.Array, ElemInfo: &schema.ParameterInfo{Type: schema.String}},
								},
							},
						},
					},
					"plain_text": {Type: schema.String, Desc: "Document body content for .txt/.md (or Markdown fallback)"},
				}),
			},
			run: func(ctx context.Context, argsJSON string) (string, error) {
				req, err := docproc.UnmarshalGenerateDocRequest(argsJSON)
				if err != nil {
					return "", fmt.Errorf("invalid generate_document arguments: %v", err)
				}
				format := strings.ToLower(strings.TrimSpace(req.Format))
				if format == "" {
					return "", errors.New("format is required (pptx, docx, xlsx, txt, md)")
				}
				req.Format = format

				// Stage 1 (Progressive Disclosure): return format manual when action=get_spec or no content was supplied.
				hasContent := len(req.Slides) > 0 ||
					len(req.Sections) > 0 ||
					len(req.Sheets) > 0 ||
					strings.TrimSpace(req.PlainText) != "" ||
					strings.TrimSpace(req.TemplateBase64) != ""
				if strings.EqualFold(strings.TrimSpace(req.Action), "get_spec") || !hasContent {
					raw, _ := common.Marshal(map[string]any{
						"spec_loaded": true,
						"format":      format,
						"manual":      docproc.DocumentFormatManual(format),
					})
					return string(raw), nil
				}

				// Resolve any slide image_asset_id references owned by this user into base64 payloads for PptxGenJS,
				// tracking embedded image counts and explicit warnings so failures are never silently hidden.
				embeddedImages := 0
				var imageWarnings []string
				if format == "pptx" {
					for i := range req.Slides {
						slideNum := i + 1
						aid := strings.TrimSpace(req.Slides[i].ImageAssetID)
						hasInlineBase64 := strings.TrimSpace(req.Slides[i].ImageBase64) != ""
						if aid != "" && !hasInlineBase64 {
							dataURI, warnReason := resolvePptxSlideImageDataURI(ctx, in.DB, in.UserID, aid, state)
							if dataURI != "" {
								req.Slides[i].ImageBase64 = dataURI
								embeddedImages++
							} else {
								imageWarnings = append(imageWarnings, fmt.Sprintf("slide %d: image_asset_id %q could not be embedded (%s); slide fell back to non-image layout", slideNum, aid, warnReason))
							}
							continue
						}
						if hasInlineBase64 {
							embeddedImages++
							continue
						}
						normLayout := strings.ToLower(strings.ReplaceAll(strings.TrimSpace(req.Slides[i].Layout), "_", "-"))
						switch normLayout {
						case "image-text", "image", "image-right", "image-left", "hero-image", "full-image", "split-bleed":
							imageWarnings = append(imageWarnings, fmt.Sprintf("slide %d: layout %q had no image_asset_id; rendered as bullets layout", slideNum, req.Slides[i].Layout))
						}
					}
				}
				var healthReport docproc.PptxHealthReport
				if format == "pptx" {
					healthReport = docproc.EvaluatePptxHealth(req)
				}

				generated, err := docproc.DefaultEngine().GenerateDocument(ctx, req)
				if err != nil {
					return "", err
				}
				var assetID, assetURL string
				if in.DB != nil {
					saved, sErr := workspace.SaveAssetRecord(ctx, in.DB, workspace.DefaultBlobStore(), workspace.SaveAssetInput{
						UserID:              in.UserID,
						Filename:            generated.Filename,
						DeclaredContentType: generated.MimeType,
						Name:                generated.Filename,
						Data:                generated.Data,
					})
					if sErr == nil && saved != nil {
						assetID = saved.ID
						assetURL = workspace.SignedAssetContentURL(saved.ID, in.UserID)
					}
				}
				art := StructuredArtifact{
					ID:    "art_" + strings.ReplaceAll(common.GetUUID(), "-", ""),
					Kind:  "document",
					Title: generated.Filename,
					File: &ArtifactFile{
						Filename:   generated.Filename,
						Format:     generated.Format,
						MimeType:   generated.MimeType,
						SizeBytes:  generated.SizeBytes,
						SlideCount: generated.SlideCount,
						AssetID:    assetID,
						URL:        assetURL,
					},
				}
				state.addArtifact(art)
				emit(workspace.ChatSSEEvent{
					Event: "artifact",
					Data:  map[string]any{"message_id": in.AssistantMsgID, "artifact": art},
				})
				docResp := map[string]any{
					"generated":   true,
					"filename":    generated.Filename,
					"format":      generated.Format,
					"size":        generated.SizeBytes,
					"slide_count": generated.SlideCount,
					"engine":      generated.EngineUsed,
					"asset_id":    assetID,
					"url":         assetURL,
				}
				if format == "pptx" {
					docResp["embedded_images"] = embeddedImages
					docResp["health_check"] = healthReport
					if len(imageWarnings) > 0 {
						docResp["warnings"] = imageWarnings
					}
				}
				raw, _ := common.Marshal(docResp)
				return string(raw), nil
			},
		})
	}

	// 8. Bidirectional Media Processing (`mediaworker.ExecuteChatMediaCommand`)
	if eff.MediaProcess {
		register(&simpleTool{
			info: &schema.ToolInfo{
				Name: "process_media",
				Desc: "Process user-uploaded attachments OR AI-generated images/videos/audio from this conversation using 18 ffmpeg/image operations.",
				ParamsOneOf: schema.NewParamsOneOfByParams(map[string]*schema.ParameterInfo{
					"operation":        {Type: schema.String, Desc: "Media operation id (query, convert, compress, resize, crop, rotate, flip, trim, gif, extract, mute, dub, bgm, speed, join, screenshot, reverse, volume)", Required: true},
					"preferred_origin": {Type: schema.String, Desc: "chat_attachment or chat_generated"},
				}),
			},
			run: func(ctx context.Context, argsJSON string) (string, error) {
				var args struct {
					Operation       string                      `json:"operation"`
					PreferredOrigin string                      `json:"preferred_origin"`
					TargetIDs       []string                    `json:"target_ids"`
					Params          mediaworker.OperationParams `json:"params"`
				}
				if err := common.UnmarshalJsonStr(argsJSON, &args); err != nil || strings.TrimSpace(args.Operation) == "" {
					return "", errors.New("operation is required")
				}
				res, err := mediaworker.ExecuteChatMediaCommand(ctx, in.DB, in.UserID, mediaworker.ChatMediaCommandRequest{
					ConversationID: in.ConversationID,
					Operation:      args.Operation,
					Params:         args.Params,
					Targets:        in.ConversationMedia,
					Selector: mediaworker.ChatTargetSelector{
						TargetIDs:       args.TargetIDs,
						PreferredOrigin: args.PreferredOrigin,
					},
				})
				if err != nil {
					return "", err
				}
				art := StructuredArtifact{
					ID:    "art_" + strings.ReplaceAll(common.GetUUID(), "-", ""),
					Kind:  "media",
					Title: res.Job.OutputFilename,
					Media: map[string]any{
						"job":             res.Job,
						"bound_targets":   res.BoundTargets,
						"source_origin":   res.SourceOrigin,
						"output_url":      res.OutputURL,
						"download_url":    res.DownloadURL,
						"output_mime":     res.OutputMime,
						"output_meta":     res.OutputMeta,
						"conversation_id": res.ConversationID,
					},
				}
				state.addArtifact(art)
				emit(workspace.ChatSSEEvent{
					Event: "artifact",
					Data:  map[string]any{"message_id": in.AssistantMsgID, "artifact": art},
				})
				raw, _ := common.Marshal(res)
				return string(raw), nil
			},
		})
	}

	// 9. Mindmap Artifact (`markmap`)
	if eff.Mindmap {
		register(&simpleTool{
			info: &schema.ToolInfo{
				Name: "render_mindmap",
				Desc: "Render an interactive collapsible Markmap mind map from Markdown headings.",
				ParamsOneOf: schema.NewParamsOneOfByParams(map[string]*schema.ParameterInfo{
					"title":    {Type: schema.String, Desc: "Mind map title", Required: true},
					"markdown": {Type: schema.String, Desc: "Hierarchical Markdown outline (# / ## / - )", Required: true},
				}),
			},
			run: func(ctx context.Context, argsJSON string) (string, error) {
				var args struct {
					Title    string `json:"title"`
					Markdown string `json:"markdown"`
				}
				if err := common.UnmarshalJsonStr(argsJSON, &args); err != nil || strings.TrimSpace(args.Markdown) == "" {
					return "", errors.New("render_mindmap requires markdown content")
				}
				art := StructuredArtifact{
					ID:       "art_" + strings.ReplaceAll(common.GetUUID(), "-", ""),
					Kind:     "markmap",
					Title:    strings.TrimSpace(args.Title),
					Markdown: args.Markdown,
				}
				state.addArtifact(art)
				emit(workspace.ChatSSEEvent{
					Event: "artifact",
					Data:  map[string]any{"message_id": in.AssistantMsgID, "artifact": art},
				})
				return `{"rendered":true,"kind":"markmap"}`, nil
			},
		})
	}

	// 10. 12-Type Interactive VChart Artifact
	if eff.Chart {
		register(&simpleTool{
			info: &schema.ToolInfo{
				Name: "render_chart",
				Desc: "Render an interactive VChart visualization supporting 12 chart types: line, bar, horizontal_bar, pie, scatter, radar, funnel, gauge, heatmap, treemap, sankey, candlestick.",
				ParamsOneOf: schema.NewParamsOneOfByParams(map[string]*schema.ParameterInfo{
					"title":      {Type: schema.String, Desc: "Chart title", Required: true},
					"chart_type": {Type: schema.String, Desc: "One of the 12 supported chart types", Enum: AllowedVChartTypes, Required: true},
					"spec":       {Type: schema.Object, Desc: "Chart spec/data payload", Required: true},
				}),
			},
			run: func(ctx context.Context, argsJSON string) (string, error) {
				var args struct {
					Title     string         `json:"title"`
					ChartType string         `json:"chart_type"`
					Spec      map[string]any `json:"spec"`
				}
				if err := common.UnmarshalJsonStr(argsJSON, &args); err != nil || args.Spec == nil {
					return "", errors.New("render_chart requires chart_type and spec")
				}
				ct := strings.ToLower(strings.TrimSpace(args.ChartType))
				if !slices.Contains(AllowedVChartTypes, ct) {
					return "", fmt.Errorf("unsupported chart_type %q", args.ChartType)
				}
				art := StructuredArtifact{
					ID:        "art_" + strings.ReplaceAll(common.GetUUID(), "-", ""),
					Kind:      "vchart",
					Title:     strings.TrimSpace(args.Title),
					ChartType: ct,
					Spec:      args.Spec,
				}
				state.addArtifact(art)
				emit(workspace.ChatSSEEvent{
					Event: "artifact",
					Data:  map[string]any{"message_id": in.AssistantMsgID, "artifact": art},
				})
				return fmt.Sprintf(`{"rendered":true,"kind":"vchart","chart_type":%q}`, ct), nil
			},
		})
	}

	// 11. Stoppable Isolated HTML Sandbox Artifact
	if eff.Webpage {
		register(&simpleTool{
			info: &schema.ToolInfo{
				Name: "render_webpage",
				Desc: "Deliver a self-contained single-file HTML page rendered in a user-controlled isolated sandbox with Run/Stop Preview and HTML download.",
				ParamsOneOf: schema.NewParamsOneOfByParams(map[string]*schema.ParameterInfo{
					"title": {Type: schema.String, Desc: "Webpage title", Required: true},
					"html":  {Type: schema.String, Desc: "Complete self-contained HTML document", Required: true},
				}),
			},
			run: func(ctx context.Context, argsJSON string) (string, error) {
				var args struct {
					Title string `json:"title"`
					HTML  string `json:"html"`
				}
				if err := common.UnmarshalJsonStr(argsJSON, &args); err != nil || strings.TrimSpace(args.HTML) == "" {
					return "", errors.New("render_webpage requires html content")
				}
				art := StructuredArtifact{
					ID:    "art_" + strings.ReplaceAll(common.GetUUID(), "-", ""),
					Kind:  "html_sandbox",
					Title: strings.TrimSpace(args.Title),
					HTML:  args.HTML,
				}
				state.addArtifact(art)
				emit(workspace.ChatSSEEvent{
					Event: "artifact",
					Data:  map[string]any{"message_id": in.AssistantMsgID, "artifact": art},
				})
				return `{"rendered":true,"kind":"html_sandbox"}`, nil
			},
		})
	}

	// 12. On-Demand Skill Loader
	if len(in.OnDemandSkills) > 0 {
		skillByID := make(map[string]WorkspaceSkill, len(in.OnDemandSkills))
		ids := make([]string, 0, len(in.OnDemandSkills))
		for _, sk := range in.OnDemandSkills {
			skillByID[sk.ID] = sk
			ids = append(ids, sk.ID)
		}
		register(&simpleTool{
			info: &schema.ToolInfo{
				Name: "load_skill",
				Desc: "Load the full specialized instructions for one of the user's activated on-demand skills.",
				ParamsOneOf: schema.NewParamsOneOfByParams(map[string]*schema.ParameterInfo{
					"skill_id": {Type: schema.String, Desc: "Activated skill ID", Enum: ids, Required: true},
				}),
			},
			run: func(ctx context.Context, argsJSON string) (string, error) {
				var args struct {
					SkillID string `json:"skill_id"`
				}
				if err := common.UnmarshalJsonStr(argsJSON, &args); err != nil {
					return "", errors.New("skill_id is required")
				}
				sk, ok := skillByID[strings.TrimSpace(args.SkillID)]
				if !ok {
					return "", errors.New("requested skill is not activated")
				}
				IncrementSkillUseCount(ctx, in.DB, sk.ID)
				return fmt.Sprintf("[Skill Loaded: %s]\n%s", sk.Name, sk.Content), nil
			},
		})
	}

	return list, byName
}

// ============================================================================
// Wave-2 ChatExecutionHooks Integration (A16 + A17 + A18 + A19)
// ============================================================================

// RegisterWorkspaceChatHooks plugs the Eino orchestration kernel, 29 advanced settings,
// 4-target smart chunking, long-term memory auto-recall, and active skills directly into
// Wave-2's `workspace.RegisterChatExecutionHooks`.
func RegisterWorkspaceChatHooks() {
	workspace.RegisterChatExecutionHooks(workspace.ChatExecutionHooks{
		Name:                 "mowan-agentkit-eino",
		BeforePromptBuild:    beforePromptBuildHook,
		CustomStreamExecutor: customStreamExecutorHook,
		AfterTurnComplete:    afterTurnCompleteHook,
	})
}

func buildCapabilityDirectives(eff EffectiveSettings, resident *WorkspaceSkill, onDemand []WorkspaceSkill, recalledMemoryText string) string {
	var b strings.Builder
	if eff.DeepResearchActive {
		b.WriteString("[Deep Research Mode ACTIVE]: Conduct multi-step investigation using web search and web fetch, cross-check sources carefully, and deliver a thorough structured report with citations.\n")
	}
	if !eff.DocGen {
		b.WriteString("[Capability Rule]: Document file generation is OFF — deliver content as plain text/Markdown instead of calling document generators.\n")
	} else {
		b.WriteString("[Document Generation Protocol]: When creating a .pptx, .docx, or .xlsx file, FIRST call `generate_document` with ONLY {\"format\":\"<ext>\"} (no content) to retrieve the formatting manual, THEN call `generate_document` a second time with full structured content (never use placeholders; for PPTX match the exact requested slide count, vary visual layouts, and include speaker notes).\n")
	}
	if !eff.Mindmap {
		b.WriteString("[Capability Rule]: Mind map rendering is OFF — present hierarchical outlines as plain Markdown bullet text instead of mindmap artifacts.\n")
	}
	if !eff.Chart {
		b.WriteString("[Capability Rule]: Chart rendering is OFF — present numerical comparisons as plain Markdown text tables instead of chart artifacts.\n")
	}
	if !eff.Webpage {
		b.WriteString("[Capability Rule]: Interactive webpage rendering is OFF — output HTML/CSS/JS strictly as standard fenced source code blocks.\n")
	}
	if resident != nil {
		if strings.TrimSpace(resident.Description) != "" {
			b.WriteString(fmt.Sprintf("\n[Resident Skill: %s — %s]\n%s\n", resident.Name, strings.TrimSpace(resident.Description), truncateRunesClean(resident.Content, MaxResidentSkillRunes)))
		} else {
			b.WriteString(fmt.Sprintf("\n[Resident Skill: %s]\n%s\n", resident.Name, truncateRunesClean(resident.Content, MaxResidentSkillRunes)))
		}
	}
	if len(onDemand) > 0 {
		b.WriteString("\n[Available On-Demand Skills — call `load_skill` when the user's request matches]:\n")
		for _, sk := range onDemand {
			b.WriteString(fmt.Sprintf("- id=%q name=%q: %s\n", sk.ID, sk.Name, sk.Description))
		}
	}
	if resident != nil || len(onDemand) > 0 {
		b.WriteString("\n[Skill Self-Awareness]: When the user asks which skills are currently enabled or available, answer directly from the Resident and On-Demand Skills listed above without calling web_search.\n")
	}
	if strings.TrimSpace(recalledMemoryText) != "" {
		b.WriteString("\n")
		b.WriteString(recalledMemoryText)
		b.WriteByte('\n')
	}
	return strings.TrimSpace(b.String())
}

func beforePromptBuildHook(ctx context.Context, hctx *workspace.ChatHookContext) error {
	if hctx == nil || hctx.Conversation == nil || model.DB == nil {
		return nil
	}
	saved, err := GetOrDefaultAdvancedSettings(model.DB, hctx.UserID)
	if err != nil {
		return nil
	}
	multiModel := false
	if hctx.ExtraParams != nil {
		if mm, ok := hctx.ExtraParams["multi_model"].(bool); ok {
			multiModel = mm
		}
	}
	relayDefaults, _ := workspace.LoadChatRelayDefaults(model.DB)
	eff := ComputeEffectiveSettingsWithAdminDefault(saved, multiModel, relayDefaults.DefaultFailoverRetries)

	// 1. Load active skills (1 resident + up to 30 on-demand).
	resident, onDemand, _ := GetActiveSkillsRawForExecution(ctx, model.DB, hctx.UserID)
	if resident != nil {
		IncrementSkillUseCount(ctx, model.DB, resident.ID)
	}

	// 2. Auto-Recall long-term memories (strictly <= 2,500 tokens via tokenkit!).
	var recalledText string
	if eff.LongTermMemory && eff.AutoRecall && hctx.UserMessage != nil {
		if rec, rErr := RecallMemoriesForPrompt(ctx, model.DB, hctx.UserID, hctx.Conversation.ModelName, hctx.UserMessage.Content, AutoRecallMaxTokens); rErr == nil && rec != nil {
			recalledText = rec.FormattedText
		}
	}

	// 3. Reconstruct history obeying:
	//    - CarryHistory ON/OFF & `自动` dual-branch (4 turns w/ recall vs 10 turns w/o recall)
	//    - Media Rule: NEVER auto-resend historical images/media every turn (text + ref stub only!)
	//    - Target #3 Smart Chunking: externalize long conversation history when > effectiveDocThreshold!
	historyMsgs := hctx.HistoryMessages
	if eff.SmartContextOpt && len(historyMsgs) > 0 {
		var histText strings.Builder
		for _, hm := range historyMsgs {
			if hm.Role == "user" || hm.Role == "assistant" {
				histText.WriteString(fmt.Sprintf("[Turn %d %s]: %s\n", hm.TurnIndex, hm.Role, hm.Content))
			}
		}
		_, _ = IndexOversizedContent(ctx, model.DB, IndexContentInput{
			UserID:         hctx.UserID,
			ConversationID: hctx.Conversation.ID,
			ModelName:      hctx.Conversation.ModelName,
			SourceType:     ChunkSourceHistory,
			SourceID:       "history_" + hctx.Conversation.ID,
			SourceTitle:    hctx.Conversation.Title,
			FullText:       histText.String(),
			ChunkThreshold: eff.EffectiveDocChunkThreshold,
		})
	}

	selectedHistory := selectHistoryByTurns(historyMsgs, eff.EffectiveHistoryTurns)

	// 4. Handle Target #1 (Oversized document attachments + DocAutoSummary ON/OFF Outline fallback)
	//    and Target #2 (Directly pasted long user text > effectiveDocThreshold).
	currentUserMsg := map[string]any{"role": "user", "content": ""}
	if len(hctx.OpenAIMessages) > 0 {
		currentUserMsg = cloneUserMessageMap(hctx.OpenAIMessages[len(hctx.OpenAIMessages)-1])
	}
	userText, mediaParts := splitUserMessageTextAndMedia(currentUserMsg)

	var docSummarizer DocSummarizerFunc
	if eff.DocAutoSummary && getToolChatRelayExecutor() != nil {
		effRetries := eff.EffectiveFailoverRetries
		docSummarizer = buildGatewayDocSummarizer(hctx.UserID, hctx.Conversation.ModelName, hctx.Routing, &effRetries)
	}

	var docInjections []string
	if len(hctx.Attachments) > 0 {
		for _, att := range hctx.Attachments {
			if att.Kind == "image" && strings.TrimSpace(att.AssetID) != "" && (eff.DocGen || eff.MediaProcess) {
				docInjections = append(docInjections, fmt.Sprintf("[Attached image: %s (asset_id=%s) — can be embedded in generate_document PPTX slides (image-right/image-left/hero-image/split-bleed/title/section) via image_asset_id]", att.Name, att.AssetID))
				continue
			}
			if att.Kind != "document" {
				continue
			}
			asset, raw, rErr := workspace.ReadAssetBytes(ctx, model.DB, workspace.DefaultBlobStore(), hctx.UserID, att.AssetID, workspace.MaxAssetDocumentBytes)
			if rErr != nil || asset == nil || len(raw) == 0 {
				continue
			}
			docRes, dErr := PrepareDocumentForContext(ctx, model.DB, hctx.UserID, hctx.Conversation.ID, hctx.Conversation.ModelName, *asset, raw, eff, docSummarizer)
			if dErr == nil && docRes != nil && docRes.PromptInjection != "" {
				// Strip Wave-2 buildOpenAIUserContent's raw inlined document text (up to 512 KB)
				// or stub marker so oversized text docs are genuinely replaced by compact summary/Outline!
				userText = stripInlinedDocumentBlock(userText, *asset, raw)
				docInjections = append(docInjections, docRes.PromptInjection)
			}
		}
	}

	if eff.SmartContextOpt && hctx.UserMessage != nil && strings.TrimSpace(hctx.UserMessage.Content) != "" {
		if pastedRes, pErr := IndexOversizedContent(ctx, model.DB, IndexContentInput{
			UserID:         hctx.UserID,
			ConversationID: hctx.Conversation.ID,
			ModelName:      hctx.Conversation.ModelName,
			SourceType:     ChunkSourcePastedText,
			SourceID:       "paste_" + hctx.UserMessage.ID,
			SourceTitle:    "Pasted user text",
			FullText:       hctx.UserMessage.Content,
			ChunkThreshold: eff.EffectiveDocChunkThreshold,
		}); pErr == nil && pastedRes != nil && pastedRes.Chunked {
			replacement := fmt.Sprintf(
				"[Long Pasted Text Externalized | source_id=%q | %d tokens | %d chunks]\nHead excerpt:\n%s\n\nChunk Directory (use `fetch_memory_chunk` to read exact sections):\n%s",
				pastedRes.SourceID, pastedRes.TotalTokens, pastedRes.ChunkCount, pastedRes.HeadPreview, strings.Join(pastedRes.DirectoryLines, "\n"),
			)
			// Replace ONLY the oversized pasted user text while preserving non-document snippets
			// AND all multimodal parts (such as image_url attachments in the same turn)!
			if strings.Contains(userText, hctx.UserMessage.Content) {
				userText = strings.Replace(userText, hctx.UserMessage.Content, replacement, 1)
			} else {
				userText = replacement
			}
		}
	}
	if len(docInjections) > 0 {
		userText = strings.TrimSpace(userText + "\n\n" + strings.Join(docInjections, "\n\n"))
	} else {
		userText = strings.TrimSpace(userText)
	}
	currentUserMsg = assembleUserMessageWithMedia(currentUserMsg, userText, mediaParts)

	// Assemble final system + filtered history (text only!) + current user message.
	// Keep static system prompt separated from per-turn dynamic recalled memory in ExtraParams
	// so native protocol builders can keep the static prefix cache-stable across turns.
	rebuilt := make([]map[string]any, 0, len(selectedHistory)+3)
	userSysPrompt := strings.TrimSpace(hctx.SystemPrompt)
	if relayDefaults.ShouldInjectModelIdentity() {
		idModel := hctx.ModelItem
		if strings.TrimSpace(idModel.ModelName) == "" {
			idModel.ModelName = hctx.Conversation.ModelName
		}
		userSysPrompt = workspace.PrependRuntimeIdentity(userSysPrompt, workspace.BuildRuntimeIdentityPrompt(idModel, time.Now()))
	}
	staticSys := strings.TrimSpace(strings.Join([]string{
		userSysPrompt,
		buildCapabilityDirectives(eff, resident, onDemand, ""),
	}, "\n\n"))
	dynamicMem := strings.TrimSpace(recalledText)
	sysCombined := strings.TrimSpace(strings.Join([]string{staticSys, dynamicMem}, "\n\n"))
	if sysCombined != "" {
		rebuilt = append(rebuilt, map[string]any{"role": "system", "content": sysCombined})
	}
	// Exclude prior turns whose assistant response failed with empty output so stale unanswered
	// prompts do not bleed into subsequent unrelated turns.
	failedEmptyTurns := map[int]bool{}
	for _, hm := range selectedHistory {
		if hm.Role == "assistant" && hm.Status == "error" && strings.TrimSpace(hm.Content) == "" && strings.TrimSpace(hm.ReasoningContent) == "" {
			failedEmptyTurns[hm.TurnIndex] = true
		}
	}
	for _, hm := range selectedHistory {
		if failedEmptyTurns[hm.TurnIndex] {
			continue
		}
		text := hm.Content
		// History media rule: NEVER auto-resend historical media binaries; provide reference IDs only.
		var refs []string
		if len(hm.Attachments) > 0 {
			for _, a := range hm.Attachments {
				refs = append(refs, fmt.Sprintf("[Prior %s attachment: %s (asset_id=%s)]", a.Kind, a.Name, a.AssetID))
			}
		}
		if hm.Role == "assistant" && hm.Meta != nil {
			refs = append(refs, extractPriorGeneratedImageRefs(hm.Meta)...)
		}
		if len(refs) > 0 {
			text = strings.TrimSpace(text + "\n" + strings.Join(refs, " "))
		}
		if text != "" {
			rebuilt = append(rebuilt, map[string]any{"role": hm.Role, "content": text})
		}
	}
	rebuilt = append(rebuilt, currentUserMsg)

	// Layer-2 Context Window Safety Margin (30% reserve + MaxSubmitTokens via tokenkit).
	kept, _, _ := ApplyContextWindowBudget(hctx.Conversation.ModelName, rebuilt, eff.MaxSubmitTokens, ModelContextWindow(hctx.Conversation.ModelName))
	hctx.OpenAIMessages = kept

	if hctx.ExtraParams == nil {
		hctx.ExtraParams = map[string]any{}
	}
	hctx.ExtraParams["_agentkit_effective_settings"] = eff
	hctx.ExtraParams["_agentkit_on_demand_skills"] = onDemand
	hctx.ExtraParams["_agentkit_static_system"] = staticSys
	hctx.ExtraParams["_agentkit_dynamic_memory"] = dynamicMem
	hctx.ExtraParams["_agentkit_max_submit_tokens"] = eff.MaxSubmitTokens
	hctx.ExtraParams["_agentkit_failover_retries"] = eff.EffectiveFailoverRetries
	return nil
}

func buildGatewayDocSummarizer(userID int, modelName string, routing *workspace.ResolvedUserRouting, failoverRetries ...*int) DocSummarizerFunc {
	var retries *int
	if len(failoverRetries) > 0 {
		retries = failoverRetries[0]
	}
	return func(ctx context.Context, filename string, docText string) (string, error) {
		chatModel := NewGatewayChatModel(GatewayChatModelConfig{
			UserID:          userID,
			ModelName:       modelName,
			FailoverRetries: retries,
			Routing:         routing,
		})
		resp, err := chatModel.Generate(ctx, []*schema.Message{
			schema.SystemMessage("You summarize uploaded documents concisely for downstream context retrieval. Produce a clear, factual 3-6 bullet summary capturing key topics, entities, metrics, and structure."),
			schema.UserMessage(fmt.Sprintf("Document filename: %s\n\nExcerpt:\n%s", filename, docText)),
		})
		if err != nil {
			return "", err
		}
		if resp == nil || strings.TrimSpace(resp.Content) == "" {
			return "", errors.New("empty document summary response")
		}
		return strings.TrimSpace(resp.Content), nil
	}
}

func cloneUserMessageMap(msg map[string]any) map[string]any {
	out := make(map[string]any, len(msg))
	for k, v := range msg {
		out[k] = v
	}
	if _, ok := out["role"]; !ok {
		out["role"] = "user"
	}
	return out
}

func splitUserMessageTextAndMedia(msg map[string]any) (string, []map[string]any) {
	switch c := msg["content"].(type) {
	case string:
		return c, nil
	case []map[string]any:
		var textParts []string
		var mediaParts []map[string]any
		for _, p := range c {
			pType, _ := p["type"].(string)
			if pType == "text" {
				if txt, ok := p["text"].(string); ok {
					textParts = append(textParts, txt)
				}
			} else {
				cp := make(map[string]any, len(p))
				for k, v := range p {
					cp[k] = v
				}
				mediaParts = append(mediaParts, cp)
			}
		}
		return strings.Join(textParts, "\n"), mediaParts
	case []any:
		var textParts []string
		var mediaParts []map[string]any
		for _, item := range c {
			p, ok := item.(map[string]any)
			if !ok {
				continue
			}
			pType, _ := p["type"].(string)
			if pType == "text" {
				if txt, ok := p["text"].(string); ok {
					textParts = append(textParts, txt)
				}
			} else {
				cp := make(map[string]any, len(p))
				for k, v := range p {
					cp[k] = v
				}
				mediaParts = append(mediaParts, cp)
			}
		}
		return strings.Join(textParts, "\n"), mediaParts
	default:
		return "", nil
	}
}

func assembleUserMessageWithMedia(base map[string]any, text string, mediaParts []map[string]any) map[string]any {
	out := cloneUserMessageMap(base)
	if len(mediaParts) == 0 {
		out["content"] = text
		return out
	}
	parts := make([]map[string]any, 0, 1+len(mediaParts))
	parts = append(parts, map[string]any{
		"type": "text",
		"text": text,
	})
	parts = append(parts, mediaParts...)
	out["content"] = parts
	return out
}

// stripInlinedDocumentBlock removes Wave-2 buildOpenAIUserContent's raw inlined document
// content (up to 512 KB for text/*, application/json, application/xml) or stub line so
// oversized documents are replaced cleanly by the compact summary/Outline + chunk index.
func stripInlinedDocumentBlock(userText string, asset workspace.WorkspaceAsset, raw []byte) string {
	// 1. Remove exact raw inline block emitted by workspace.buildOpenAIUserContent
	const maxWave2InlineBytes = 512 * 1024
	inlineSlice := raw
	if len(inlineSlice) > maxWave2InlineBytes {
		inlineSlice = inlineSlice[:maxWave2InlineBytes]
	}
	header := "[Document: " + asset.Name + "]\n"
	exactBlock := "\n\n" + header + string(inlineSlice)
	if strings.Contains(userText, exactBlock) {
		userText = strings.Replace(userText, exactBlock, "", 1)
	} else if trimmedBlock := header + string(inlineSlice); strings.Contains(userText, trimmedBlock) {
		userText = strings.Replace(userText, trimmedBlock, "", 1)
	} else if fullBlock := "\n\n" + header + string(raw); strings.Contains(userText, fullBlock) {
		userText = strings.Replace(userText, fullBlock, "", 1)
	} else if idx := strings.Index(userText, header); idx >= 0 {
		// Fallback if raw bytes differed slightly (e.g. BOM/newline normalization): remove from header to next marker or end.
		start := idx
		if start >= 2 && userText[start-2:start] == "\n\n" {
			start -= 2
		}
		rest := userText[idx+len(header):]
		endOffset := len(rest)
		for _, marker := range []string{"\n\n[Document: ", "\n\n[Attached ", "\n\n[Text Asset: ", "\n\n[SVG Image: "} {
			if mIdx := strings.Index(rest, marker); mIdx >= 0 && mIdx < endOffset {
				endOffset = mIdx
			}
		}
		userText = userText[:start] + rest[endOffset:]
	}

	// 2. Remove Wave-2 non-text document stub if present
	stub := fmt.Sprintf("[Attached Document: %s (%s, %d bytes)]", asset.Name, asset.MimeType, asset.SizeBytes)
	userText = strings.Replace(userText, "\n\n"+stub, "", 1)
	userText = strings.Replace(userText, stub, "", 1)
	return strings.TrimSpace(userText)
}

func selectHistoryByTurns(msgs []workspace.WorkspaceMessage, maxTurns int) []workspace.WorkspaceMessage {
	if maxTurns <= 0 || len(msgs) == 0 {
		return nil
	}
	// Collect distinct turn indices in order and keep the last maxTurns.
	var turns []int
	seen := map[int]bool{}
	for _, m := range msgs {
		if m.Role != "user" && m.Role != "assistant" {
			continue
		}
		if !seen[m.TurnIndex] {
			seen[m.TurnIndex] = true
			turns = append(turns, m.TurnIndex)
		}
	}
	if len(turns) <= maxTurns {
		return msgs
	}
	cutoffTurn := turns[len(turns)-maxTurns]
	out := make([]workspace.WorkspaceMessage, 0, len(msgs))
	for _, m := range msgs {
		if (m.Role == "user" || m.Role == "assistant") && m.TurnIndex >= cutoffTurn {
			out = append(out, m)
		}
	}
	return out
}

func collectConversationMediaTargets(hctx *workspace.ChatHookContext) []mediaworker.ChatMediaTarget {
	var targets []mediaworker.ChatMediaTarget
	addAttachment := func(m workspace.WorkspaceMessage) {
		for _, a := range m.Attachments {
			if a.Kind != "image" && a.Kind != "video" && a.Kind != "audio" {
				continue
			}
			targets = append(targets, mediaworker.ChatMediaTarget{
				ID:           a.AssetID,
				SourceOrigin: mediaworker.SourceOriginChatAttachment,
				MessageID:    m.ID,
				MediaType:    a.Kind,
				FileName:     a.Name,
				MimeType:     a.MimeType,
				URL:          a.URL,
				RefKind:      "asset",
				RefID:        a.AssetID,
				CreatedAt:    m.CreatedAt,
			})
		}
		// Also extract AI-generated media cards from earlier assistant turns (`chat_generated`).
		if m.Role == "assistant" && m.Meta != nil {
			if rawArts, ok := m.Meta["artifacts"].([]any); ok {
				for _, ra := range rawArts {
					am, ok := ra.(map[string]any)
					if !ok {
						continue
					}
					if kind, _ := am["kind"].(string); kind == "generated_media" {
						if med, ok := am["media"].(map[string]any); ok {
							mKind, _ := med["kind"].(string)
							parentStudioTaskID, _ := med["studio_task_id"].(string)
							if items, ok := med["items"].([]any); ok {
								for idx, it := range items {
									im, ok := it.(map[string]any)
									if !ok {
										continue
									}
									aid, _ := im["asset_id"].(string)
									studioTaskID, _ := im["studio_task_id"].(string)
									if strings.TrimSpace(studioTaskID) == "" {
										studioTaskID = parentStudioTaskID
									}
									urlStr, _ := im["url"].(string)
									fname, _ := im["filename"].(string)
									mimeStr, _ := im["mime_type"].(string)
									if strings.TrimSpace(aid) != "" {
										targets = append(targets, mediaworker.ChatMediaTarget{
											ID:           aid,
											SourceOrigin: mediaworker.SourceOriginChatGenerated,
											MessageID:    m.ID,
											MediaType:    mKind,
											FileName:     fname,
											MimeType:     mimeStr,
											URL:          urlStr,
											RefKind:      "asset",
											RefID:        aid,
											CreatedAt:    m.CreatedAt,
										})
									} else if strings.TrimSpace(studioTaskID) != "" {
										refID := fmt.Sprintf("studio_task:%s:%d", strings.TrimSpace(studioTaskID), idx)
										targets = append(targets, mediaworker.ChatMediaTarget{
											ID:           refID,
											SourceOrigin: mediaworker.SourceOriginChatGenerated,
											MessageID:    m.ID,
											MediaType:    mKind,
											FileName:     fname,
											MimeType:     mimeStr,
											URL:          urlStr,
											RefKind:      "studio_task",
											RefID:        refID,
											CreatedAt:    m.CreatedAt,
										})
									}
								}
							}
						}
					}
				}
			}
		}
	}
	for _, hm := range hctx.HistoryMessages {
		addAttachment(hm)
	}
	if hctx.UserMessage != nil {
		addAttachment(*hctx.UserMessage)
	}
	return targets
}

func customStreamExecutorHook(ctx context.Context, hctx *workspace.ChatHookContext, emit func(workspace.ChatSSEEvent) error) (*workspace.ChatHookResult, bool, error) {
	if hctx == nil || hctx.Conversation == nil || getToolChatRelayExecutor() == nil {
		return nil, false, nil
	}
	eff, ok := hctx.ExtraParams["_agentkit_effective_settings"].(EffectiveSettings)
	if !ok {
		saved, err := GetOrDefaultAdvancedSettings(model.DB, hctx.UserID)
		if err != nil {
			return nil, false, nil
		}
		multiModel := false
		if hctx.ExtraParams != nil {
			if mm, mmOK := hctx.ExtraParams["multi_model"].(bool); mmOK {
				multiModel = mm
			}
		}
		relayDefaults, _ := workspace.LoadChatRelayDefaults(model.DB)
		eff = ComputeEffectiveSettingsWithAdminDefault(saved, multiModel, relayDefaults.DefaultFailoverRetries)
	}
	onDemand, _ := hctx.ExtraParams["_agentkit_on_demand_skills"].([]WorkspaceSkill)
	staticSys, _ := hctx.ExtraParams["_agentkit_static_system"].(string)
	dynamicMem, _ := hctx.ExtraParams["_agentkit_dynamic_memory"].(string)

	// Convert prepared OpenAI messages into Eino schema.Messages (preserving multimodal user parts
	// and static/dynamic system prefix split in Extra).
	einoMsgs := make([]*schema.Message, 0, len(hctx.OpenAIMessages))
	attachedSysSplit := false
	for _, m := range hctx.OpenAIMessages {
		roleStr, _ := m["role"].(string)
		role := schema.RoleType(roleStr)
		sm := &schema.Message{Role: role}
		if s, ok := m["content"].(string); ok {
			sm.Content = s
		} else {
			sm.Content = messageTextForTokenCount(m)
			sm.Extra = map[string]any{"openai_content": m["content"]}
		}
		if role == schema.System && !attachedSysSplit && (staticSys != "" || dynamicMem != "") {
			if sm.Extra == nil {
				sm.Extra = map[string]any{}
			}
			sm.Extra[extraKeyStaticSystem] = staticSys
			sm.Extra[extraKeyDynamicSystem] = dynamicMem
			attachedSysSplit = true
		}
		einoMsgs = append(einoMsgs, sm)
	}

	asstID := ""
	if hctx.AssistantMessage != nil {
		asstID = hctx.AssistantMessage.ID
	}

	res, err := RunAgentReActGraph(ctx, AgentRunInput{
		UserID:            hctx.UserID,
		ConversationID:    hctx.Conversation.ID,
		AssistantMsgID:    asstID,
		ModelName:         hctx.Conversation.ModelName,
		SpeedTier:         hctx.SpeedTier,
		Routing:           hctx.Routing,
		Settings:          eff,
		InitialMessages:   einoMsgs,
		OnDemandSkills:    onDemand,
		ConversationMedia: collectConversationMediaTargets(hctx),
		EmitSSE:           emit,
		DB:                model.DB,
	})
	if res == nil {
		res = &AgentRunResult{}
	}
	extraMeta := map[string]any{}
	if len(res.Artifacts) > 0 {
		extraMeta["artifacts"] = res.Artifacts
	}
	if len(res.ToolEvents) > 0 {
		extraMeta["tool_events"] = res.ToolEvents
	}
	if res.BudgetWrapUp {
		extraMeta["budget_wrapup"] = true
	}
	if eff.DeepResearchActive {
		extraMeta["deep_research"] = true
	}

	status := "complete"
	isCanceled := errors.Is(err, context.Canceled) || errors.Is(ctx.Err(), context.Canceled)
	errMsg := ""
	var retErr error
	if isCanceled {
		status = "interrupted"
		errMsg = ""
		retErr = nil
	} else if err != nil {
		if res.Content != "" || res.ReasoningContent != "" {
			status = "interrupted"
		} else {
			status = "error"
		}
		errMsg = cleanAgentRunError(err)
		retErr = err
	}

	return &workspace.ChatHookResult{
		Content:             res.Content,
		ReasoningContent:    res.ReasoningContent,
		PromptTokens:        res.PromptTokens,
		CompletionTokens:    res.CompletionTokens,
		ReasoningTokens:     res.ReasoningTokens,
		CacheReadTokens:     res.CacheReadTokens,
		CacheCreationTokens: res.CacheCreationTokens,
		RelayProtocol:       res.RelayProtocol,
		TotalTokens:         res.TotalTokens,
		QuotaCost:           res.QuotaCost,
		ChannelID:           res.ChannelID,
		ChannelName:         res.ChannelName,
		Status:              status,
		ErrorMessage:        errMsg,
		ExtraMeta:           extraMeta,
	}, true, retErr
}

// cleanAgentRunError strips Eino internal graph/node wrappers (e.g. "[GraphRunError]", "[NodeRunError] ... \n---\nnode path: [model]")
// into a concise user-facing error message while retaining the underlying error and request id.
func cleanAgentRunError(err error) string {
	if err == nil {
		return ""
	}
	msg := strings.TrimSpace(err.Error())
	if idx := strings.Index(msg, "\n------------------------\n"); idx >= 0 {
		msg = strings.TrimSpace(msg[:idx])
	}
	for {
		trimmed := strings.TrimSpace(msg)
		if strings.HasPrefix(trimmed, "[GraphRunError]") {
			msg = strings.TrimSpace(strings.TrimPrefix(trimmed, "[GraphRunError]"))
			continue
		}
		if strings.HasPrefix(trimmed, "[NodeRunError]") {
			msg = strings.TrimSpace(strings.TrimPrefix(trimmed, "[NodeRunError]"))
			continue
		}
		msg = trimmed
		break
	}
	if msg == "" {
		return strings.TrimSpace(err.Error())
	}
	return msg
}

func extractHostFromURL(raw string) string {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return ""
	}
	parsed, err := url.Parse(trimmed)
	if err != nil || parsed.Host == "" {
		return truncateRunesClean(trimmed, 48)
	}
	return strings.TrimPrefix(strings.ToLower(parsed.Host), "www.")
}

func extractToolDisplayArgs(name, argsJSON string) string {
	var args map[string]any
	if err := common.UnmarshalJsonStr(argsJSON, &args); err != nil || len(args) == 0 {
		return ""
	}
	strArg := func(keys ...string) string {
		for _, k := range keys {
			if v, ok := args[k].(string); ok {
				if s := strings.TrimSpace(v); s != "" {
					return s
				}
			}
		}
		return ""
	}
	switch name {
	case "web_search", "search_long_term_memory", "search_conversation_history", "search_cross_conversation_history":
		return truncateRunesClean(strArg("query"), 48)
	case "web_fetch":
		return truncateRunesClean(strArg("url"), 80)
	case "render_webpage", "render_chart", "render_mindmap":
		return truncateRunesClean(strArg("title"), 48)
	case "generate_document":
		title := strArg("title")
		format := strings.ToUpper(strArg("format"))
		if title != "" && format != "" {
			return truncateRunesClean(title+" · "+format, 52)
		}
		return truncateRunesClean(title, 48)
	case "generate_image", "generate_video", "generate_audio":
		return truncateRunesClean(strArg("prompt"), 48)
	case "process_media":
		return truncateRunesClean(strArg("operation"), 32)
	case "save_long_term_memory":
		return truncateRunesClean(strArg("content"), 48)
	case "load_skill":
		return truncateRunesClean(strArg("skill_id", "name"), 48)
	case "fetch_memory_chunk":
		return truncateRunesClean(strArg("source_id"), 48)
	default:
		return truncateRunesClean(strArg("title", "query", "url", "name", "prompt"), 48)
	}
}

func parseWebSearchSources(rawResult string) []ToolCallSource {
	var parsed any
	if err := common.UnmarshalJsonStr(rawResult, &parsed); err != nil || parsed == nil {
		return nil
	}
	var rawList []any
	switch v := parsed.(type) {
	case []any:
		rawList = v
	case map[string]any:
		for _, key := range []string{"results", "items", "organic", "webPages", "data"} {
			if arr, ok := v[key].([]any); ok && len(arr) > 0 {
				rawList = arr
				break
			}
			if nested, ok := v[key].(map[string]any); ok {
				for _, subKey := range []string{"value", "results", "items"} {
					if arr, ok := nested[subKey].([]any); ok && len(arr) > 0 {
						rawList = arr
						break
					}
				}
			}
			if len(rawList) > 0 {
				break
			}
		}
	}
	if len(rawList) == 0 {
		return nil
	}
	out := make([]ToolCallSource, 0, min(len(rawList), 10))
	for _, entry := range rawList {
		m, ok := entry.(map[string]any)
		if !ok {
			continue
		}
		getStr := func(keys ...string) string {
			for _, k := range keys {
				if s, ok := m[k].(string); ok {
					if trimmed := strings.TrimSpace(s); trimmed != "" {
						return trimmed
					}
				}
			}
			return ""
		}
		link := getStr("url", "link", "href")
		title := getStr("title", "name")
		snippet := getStr("snippet", "description", "content", "summary")
		domain := getStr("domain", "site", "source")
		if domain == "" && link != "" {
			domain = extractHostFromURL(link)
		}
		if title == "" && link == "" {
			continue
		}
		if title == "" {
			title = domain
		}
		out = append(out, ToolCallSource{
			Title:   truncateRunesClean(title, 80),
			URL:     link,
			Snippet: truncateRunesClean(snippet, 120),
			Domain:  truncateRunesClean(domain, 40),
		})
		if len(out) >= 10 {
			break
		}
	}
	return out
}

func sanitizeToolErrorForUI(raw string) string {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return ""
	}
	lower := strings.ToLower(trimmed)
	for _, marker := range []string{"; answer directly", "; do not retry"} {
		if idx := strings.Index(lower, marker); idx > 0 {
			trimmed = strings.TrimSpace(trimmed[:idx])
			lower = strings.ToLower(trimmed)
		}
	}
	return trimmed
}

func extractWorkspaceAssetIDFromURL(raw string) string {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return ""
	}
	pathPart := trimmed
	if parsed, err := url.Parse(trimmed); err == nil && parsed.Path != "" {
		pathPart = parsed.Path
	}
	const prefix = "/api/mowan/workspace/assets/"
	idx := strings.Index(pathPart, prefix)
	if idx < 0 {
		return ""
	}
	rest := pathPart[idx+len(prefix):]
	assetID, _, _ := strings.Cut(rest, "/")
	assetID = strings.TrimSpace(assetID)
	if assetID == "" || strings.ContainsAny(assetID, "/\\.") {
		return ""
	}
	return assetID
}

func resolvePptxSlideImageDataURI(
	ctx context.Context,
	db *gorm.DB,
	userID int,
	rawRef string,
	state *reactGraphState,
) (string, string) {
	if db == nil {
		return "", "workspace asset database unavailable"
	}
	resolvedID := strings.TrimSpace(rawRef)
	if extracted := extractWorkspaceAssetIDFromURL(resolvedID); extracted != "" {
		resolvedID = extracted
	} else if mapped := state.resolveGeneratedImageAssetID(resolvedID); mapped != "" {
		resolvedID = mapped
	}
	assetRec, imgBytes, rErr := workspace.ReadAssetBytes(ctx, db, workspace.DefaultBlobStore(), userID, resolvedID, workspace.MaxAssetImageBytes)
	if rErr != nil || assetRec == nil || len(imgBytes) == 0 {
		if rErr != nil && strings.Contains(strings.ToLower(rErr.Error()), "exceeds maximum readable size") {
			return "", "image exceeds 20 MB limit"
		}
		return "", "asset not found or inaccessible"
	}
	mime := strings.ToLower(strings.TrimSpace(assetRec.MimeType))
	if assetRec.Kind != "image" || !strings.HasPrefix(mime, "image/") {
		return "", "asset is not an image"
	}
	if mime == "image/webp" {
		img, err := webp.Decode(bytes.NewReader(imgBytes))
		if err != nil {
			return "", "failed to decode WebP image for PPTX embedding"
		}
		var pngBuf bytes.Buffer
		if err := png.Encode(&pngBuf, img); err != nil {
			return "", "failed to transcode WebP image to PNG"
		}
		imgBytes = pngBuf.Bytes()
		mime = "image/png"
	}
	return "data:" + mime + ";base64," + base64.StdEncoding.EncodeToString(imgBytes), ""
}

func extractPriorGeneratedImageRefs(meta workspace.JSONAnyMap) []string {
	if meta == nil {
		return nil
	}
	rawArts, ok := meta["artifacts"].([]any)
	if !ok || len(rawArts) == 0 {
		return nil
	}
	var refs []string
	seen := map[string]bool{}
	for _, ra := range rawArts {
		am, ok := ra.(map[string]any)
		if !ok {
			continue
		}
		if kind, _ := am["kind"].(string); kind != "generated_media" {
			continue
		}
		med, ok := am["media"].(map[string]any)
		if !ok {
			continue
		}
		if mKind, _ := med["kind"].(string); mKind != "" && mKind != "image" {
			continue
		}
		items, ok := med["items"].([]any)
		if !ok {
			continue
		}
		for _, it := range items {
			im, ok := it.(map[string]any)
			if !ok {
				continue
			}
			aid, _ := im["asset_id"].(string)
			aid = strings.TrimSpace(aid)
			if aid == "" || seen[aid] {
				continue
			}
			seen[aid] = true
			name, _ := im["filename"].(string)
			name = strings.TrimSpace(name)
			if name == "" {
				name = "generated-image.png"
			}
			refs = append(refs, fmt.Sprintf("[Prior generated image: %s (asset_id=%s)]", name, aid))
		}
	}
	return refs
}

func buildToolCallRecord(id, name, argsJSON, rawResultStr, toolErrStr string) ToolCallRecord {
	uiErr := sanitizeToolErrorForUI(toolErrStr)
	rec := ToolCallRecord{
		ID:          id,
		Name:        name,
		ArgsJSON:    truncateRunesClean(argsJSON, 400),
		Error:       uiErr,
		DisplayArgs: extractToolDisplayArgs(name, argsJSON),
	}
	if uiErr != "" {
		return rec
	}

	var resMap map[string]any
	isJSONResult := common.UnmarshalJsonStr(rawResultStr, &resMap) == nil && resMap != nil

	switch name {
	case "web_search":
		sources := parseWebSearchSources(rawResultStr)
		rec.Sources = sources
		rec.ItemCount = len(sources)
	case "web_fetch":
		rawURL := ""
		var fetchArgs struct {
			URL string `json:"url"`
		}
		if common.UnmarshalJsonStr(argsJSON, &fetchArgs) == nil {
			rawURL = strings.TrimSpace(fetchArgs.URL)
		}
		if rawURL == "" {
			rawURL = rec.DisplayArgs
		}
		title := ""
		if strings.HasPrefix(rawResultStr, "Title:") {
			firstLine, _, _ := strings.Cut(rawResultStr, "\n")
			title = strings.TrimSpace(strings.TrimPrefix(firstLine, "Title:"))
		}
		domain := extractHostFromURL(rawURL)
		if title != "" {
			rec.DisplayArgs = truncateRunesClean(title, 60)
		} else if domain != "" {
			rec.DisplayArgs = domain
		}
		if rawURL != "" || title != "" {
			rec.Sources = []ToolCallSource{{
				Title:  truncateRunesClean(title, 80),
				URL:    rawURL,
				Domain: domain,
			}}
			rec.ItemCount = 1
		}
	case "render_webpage", "render_chart", "render_mindmap":
		// Title is already extracted cleanly into DisplayArgs; avoid dumping raw {"rendered":true} JSON.
	case "generate_document":
		if isJSONResult {
			if loaded, ok := resMap["spec_loaded"].(bool); ok && loaded {
				rec.Summary = "spec_loaded"
				if fm, ok := resMap["format"].(string); ok && strings.TrimSpace(fm) != "" {
					rec.DisplayArgs = strings.ToUpper(strings.TrimSpace(fm))
				}
				break
			}
			if fn, ok := resMap["filename"].(string); ok && strings.TrimSpace(fn) != "" {
				rec.DisplayArgs = truncateRunesClean(strings.TrimSpace(fn), 60)
			}
			if sc, ok := resMap["slide_count"].(float64); ok && int(sc) > 0 {
				rec.ItemCount = int(sc)
			}
		}
	case "generate_image", "generate_video", "generate_audio":
		if isJSONResult {
			if cnt, ok := resMap["granted_count"].(float64); ok && int(cnt) > 0 {
				rec.ItemCount = int(cnt)
			}
		}
	case "process_media":
		if isJSONResult {
			if job, ok := resMap["job"].(map[string]any); ok {
				if fn, ok := job["output_filename"].(string); ok && strings.TrimSpace(fn) != "" {
					rec.DisplayArgs = truncateRunesClean(strings.TrimSpace(fn), 60)
				}
			}
		}
	case "search_long_term_memory":
		if isJSONResult {
			if items, ok := resMap["memories"].([]any); ok {
				rec.ItemCount = len(items)
			}
		}
	case "save_long_term_memory":
		rec.ItemCount = 1
	case "search_conversation_history", "search_cross_conversation_history":
		if isJSONResult {
			if hits, ok := resMap["hits"].([]any); ok {
				rec.ItemCount = len(hits)
			}
		}
	case "load_skill":
		if isJSONResult {
			if sk, ok := resMap["name"].(string); ok && strings.TrimSpace(sk) != "" {
				rec.DisplayArgs = truncateRunesClean(strings.TrimSpace(sk), 48)
			}
		} else if strings.HasPrefix(rawResultStr, "[Skill Loaded:") {
			firstLine, _, _ := strings.Cut(rawResultStr, "\n")
			nameText := strings.TrimSpace(strings.TrimSuffix(strings.TrimPrefix(firstLine, "[Skill Loaded:"), "]"))
			if nameText != "" {
				rec.DisplayArgs = truncateRunesClean(nameText, 48)
			}
		}
	default:
		if !isJSONResult {
			rec.Summary = truncateRunesClean(rawResultStr, 120)
		}
	}
	return rec
}

func afterTurnCompleteHook(ctx context.Context, hctx *workspace.ChatHookContext, _ *workspace.WorkspaceMessage) error {
	if hctx == nil || hctx.Conversation == nil || hctx.UserMessage == nil || model.DB == nil {
		return nil
	}
	// If this is an active memory interview conversation, ensure declarative user answers
	// are captured even if the model forgot to invoke save_long_term_memory explicitly.
	isInterview := false
	if hctx.Conversation.Meta != nil {
		if v, ok := hctx.Conversation.Meta["interview_mode"].(bool); ok {
			isInterview = v
		}
	}
	if !isInterview {
		return nil
	}
	text := strings.TrimSpace(hctx.UserMessage.Content)
	if len([]rune(text)) < 4 || len([]rune(text)) > 400 {
		return nil
	}
	// Avoid duplicating if the model already called save_long_term_memory this turn.
	existing, _ := ListActiveMemories(ctx, model.DB, hctx.UserID, "", "")
	norm := normalizeForDedup(text)
	for _, m := range existing {
		if normalizeForDedup(m.Content) == norm || (len(norm) >= 6 && strings.Contains(normalizeForDedup(m.Content), norm)) {
			return nil
		}
	}
	_, _ = CreateMemory(ctx, model.DB, CreateMemoryInput{
		UserID:   hctx.UserID,
		Category: "interview",
		Content:  text,
		Source:   MemorySourceInterview,
	})
	return nil
}
