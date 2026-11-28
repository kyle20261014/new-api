package agentkit

import (
	"errors"
	"math"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/internal/mowan/workspace"
	"github.com/QuantumNous/new-api/tokenkit"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

const (
	MinSearchCount       = 1
	MaxSearchCount       = 20
	DefaultSearchCount   = 20
	MinHistoryTurns      = 0 // 0 = auto
	MaxHistoryTurns      = 50
	AutoHistoryWithRec   = 4  // carry recent few turns when history_recall is ON
	AutoHistoryNoRec     = 10 // automatically fall back to ~10 turns when history_recall is OFF
	MinChunkThreshold    = 10_000
	MaxChunkThreshold    = 1_000_000
	DefaultDocThreshold  = 100_000
	DefaultToolThreshold = 50_000
	MinImageGen          = 1
	MaxImageGen          = 100
	DefaultImageGen      = 10
	MinVideoGen          = 1
	MaxVideoGen          = 30
	DefaultVideoGen      = 1
	MinAudioGen          = 1
	MaxAudioGen          = 30
	DefaultAudioGen      = 1
	MinToolLoops         = 1
	MaxToolLoops         = 100
	DefaultToolLoops     = 30
	MinSubmitTokens      = 100_000
	MaxSubmitTokens      = 1_000_000
	DefaultSubmitTokens  = 500_000
	MinTaskBudget        = 500_000
	MaxTaskBudget        = 3_000_000
	DefaultTaskBudget    = 1_000_000

	FailoverRetriesFollowDefault = -1
	MinFailoverRetries           = workspace.MinWorkspaceFailoverRetries
	MaxFailoverRetries           = workspace.MaxWorkspaceFailoverRetries

	DeepResearchMaxSearchCount = 20
	DeepResearchMaxToolLoops   = 60

	AutoRecallMaxTokens = 2500
	DefaultContextWin   = 128_000
)

// EffectiveSettings is the runtime execution view derived from saved settings
// without mutating the user's persisted values (critical for Deep Research 4-row takeover).
type EffectiveSettings struct {
	UserAdvancedSettings
	DeepResearchActive          bool `json:"deep_research_active"`
	EffectiveDocChunkThreshold  int  `json:"effective_doc_chunk_threshold"`
	EffectiveToolChunkThreshold int  `json:"effective_tool_chunk_threshold"`
	EffectiveHistoryTurns       int  `json:"effective_history_turns"`
	EffectiveFailoverRetries    int  `json:"effective_failover_retries"`
	AdminDefaultFailoverRetries int  `json:"admin_default_failover_retries"`
}

func DefaultUserAdvancedSettings(userID int) UserAdvancedSettings {
	return UserAdvancedSettings{
		UserID:             userID,
		WebSearch:          true,
		MaxSearchCount:     DefaultSearchCount,
		WebFetch:           true,
		CarryHistory:       true,
		HistoryTurns:       0,
		HistoryRecall:      true,
		LongTermMemory:     true,
		AutoRecall:         true,
		CrossChatRecall:    false,
		MemoryBgTidy:       false,
		SmartContextOpt:    true,
		DocChunkThreshold:  DefaultDocThreshold,
		ToolChunkThreshold: DefaultToolThreshold,
		DocAutoSummary:     true,
		DeepResearch:       false,
		ImageGen:           false,
		MaxImageGen:        DefaultImageGen,
		ImageGenModels:     workspace.JSONStringSlice{},
		VideoGen:           false,
		MaxVideoGen:        DefaultVideoGen,
		VideoGenModels:     workspace.JSONStringSlice{},
		AudioGen:           false,
		MaxAudioGen:        DefaultAudioGen,
		AudioGenModels:     workspace.JSONStringSlice{},
		DocGen:             true,
		MediaProcess:       true,
		Mindmap:            true,
		Chart:              true,
		Webpage:            true,
		MaxToolLoops:       DefaultToolLoops,
		MaxSubmitTokens:    DefaultSubmitTokens,
		TaskTokenBudget:    DefaultTaskBudget,
		FailoverRetries:    FailoverRetriesFollowDefault,
	}
}

func clampInt(v, lo, hi int) int {
	if v < lo {
		return lo
	}
	if v > hi {
		return hi
	}
	return v
}

func dedupeNonEmptyStrings(in []string) workspace.JSONStringSlice {
	out := make(workspace.JSONStringSlice, 0, len(in))
	seen := make(map[string]struct{}, len(in))
	for _, s := range in {
		trimmed := strings.TrimSpace(s)
		if trimmed == "" {
			continue
		}
		if _, ok := seen[trimmed]; ok {
			continue
		}
		seen[trimmed] = struct{}{}
		out = append(out, trimmed)
	}
	return out
}

// EffectiveChunkThreshold enforces the exact 70% cap formula:
// effectiveThreshold = min(userSetting, floor(maxSubmitTokens * 0.7)).
func EffectiveChunkThreshold(userThreshold, maxSubmitTokens int) int {
	if maxSubmitTokens <= 0 {
		maxSubmitTokens = DefaultSubmitTokens
	}
	cap70 := int(math.Floor(float64(maxSubmitTokens) * 0.7))
	if userThreshold <= 0 {
		return cap70
	}
	if userThreshold > cap70 {
		return cap70
	}
	return userThreshold
}

// EffectiveHistoryTurns implements the exact `自动` dual-branch strategy:
// - When CarryHistory is OFF -> 0 turns carried
// - When HistoryTurns > 0 -> exact N turns
// - When HistoryTurns == 0 (`自动`):
//   - If HistoryRecall is ON  -> carry recent 4 turns (AI recalls older on demand)
//   - If HistoryRecall is OFF -> fall back to carrying 10 recent turns
func EffectiveHistoryTurns(s UserAdvancedSettings) int {
	if !s.CarryHistory {
		return 0
	}
	if s.HistoryTurns > 0 {
		return clampInt(s.HistoryTurns, 1, MaxHistoryTurns)
	}
	if s.HistoryRecall {
		return AutoHistoryWithRec
	}
	return AutoHistoryNoRec
}

// ResolveEffectiveFailoverRetries computes the bounded workspace failover retry count:
// userVal < 0 follows adminDefault; userVal >= 0 uses userVal clamped to [0, 5].
func ResolveEffectiveFailoverRetries(userVal, adminDefault int) int {
	adminClamped := clampInt(adminDefault, MinFailoverRetries, MaxFailoverRetries)
	if userVal < 0 {
		return adminClamped
	}
	return clampInt(userVal, MinFailoverRetries, MaxFailoverRetries)
}

// ComputeEffectiveSettings derives runtime settings WITHOUT mutating saved settings.
// In single-model mode with DeepResearch ON, forcibly takes over 4 rows:
// (1) WebSearch=true, (2) MaxSearchCount=20, (3) WebFetch=true, (4) MaxToolLoops=60.
// In multi-model compare mode, DeepResearch is disabled.
func ComputeEffectiveSettings(saved UserAdvancedSettings, multiModel bool) EffectiveSettings {
	return ComputeEffectiveSettingsWithAdminDefault(saved, multiModel, workspace.DefaultWorkspaceFailoverRetries)
}

func ComputeEffectiveSettingsWithAdminDefault(saved UserAdvancedSettings, multiModel bool, adminDefaultFailover int) EffectiveSettings {
	eff := EffectiveSettings{
		UserAdvancedSettings: saved,
	}
	eff.CrossChatRecall = saved.CrossChatRecall && saved.HistoryRecall
	if saved.DeepResearch && !multiModel {
		eff.DeepResearchActive = true
		eff.WebSearch = true
		eff.WebFetch = true
		eff.MaxSearchCount = DeepResearchMaxSearchCount
		eff.MaxToolLoops = DeepResearchMaxToolLoops
	} else {
		eff.DeepResearchActive = false
	}
	eff.EffectiveDocChunkThreshold = EffectiveChunkThreshold(eff.DocChunkThreshold, eff.MaxSubmitTokens)
	eff.EffectiveToolChunkThreshold = EffectiveChunkThreshold(eff.ToolChunkThreshold, eff.MaxSubmitTokens)
	eff.EffectiveHistoryTurns = EffectiveHistoryTurns(eff.UserAdvancedSettings)
	eff.AdminDefaultFailoverRetries = clampInt(adminDefaultFailover, MinFailoverRetries, MaxFailoverRetries)
	eff.EffectiveFailoverRetries = ResolveEffectiveFailoverRetries(eff.FailoverRetries, eff.AdminDefaultFailoverRetries)
	return eff
}

// NormalizeAndValidateSettings validates mandatory model selections and enforces
// all range bounds & cascading clamps cleanly.
func NormalizeAndValidateSettings(s *UserAdvancedSettings) error {
	if s == nil {
		return common.NewMessage("Invalid advanced settings payload")
	}
	s.ImageGenModels = dedupeNonEmptyStrings(s.ImageGenModels)
	s.VideoGenModels = dedupeNonEmptyStrings(s.VideoGenModels)
	s.AudioGenModels = dedupeNonEmptyStrings(s.AudioGenModels)

	// Mandatory Model-Pick Guard (A16): block saving enabled media generation with 0 selected models.
	if s.ImageGen && len(s.ImageGenModels) == 0 {
		return common.NewMessage("Please select at least one model for Image Generation before saving")
	}
	if s.VideoGen && len(s.VideoGenModels) == 0 {
		return common.NewMessage("Please select at least one model for Video Generation before saving")
	}
	if s.AudioGen && len(s.AudioGenModels) == 0 {
		return common.NewMessage("Please select at least one model for Audio Generation before saving")
	}

	// Cross-conversation recall strictly depends on History Recall.
	if !s.HistoryRecall {
		s.CrossChatRecall = false
	}

	s.MaxSearchCount = clampInt(s.MaxSearchCount, MinSearchCount, MaxSearchCount)
	s.HistoryTurns = clampInt(s.HistoryTurns, MinHistoryTurns, MaxHistoryTurns)
	s.MaxImageGen = clampInt(s.MaxImageGen, MinImageGen, MaxImageGen)
	s.MaxVideoGen = clampInt(s.MaxVideoGen, MinVideoGen, MaxVideoGen)
	s.MaxAudioGen = clampInt(s.MaxAudioGen, MinAudioGen, MaxAudioGen)
	s.MaxToolLoops = clampInt(s.MaxToolLoops, MinToolLoops, MaxToolLoops)

	if s.TaskTokenBudget <= 0 {
		s.TaskTokenBudget = DefaultTaskBudget
	}
	s.TaskTokenBudget = clampInt(s.TaskTokenBudget, MinTaskBudget, MaxTaskBudget)

	if s.MaxSubmitTokens <= 0 {
		s.MaxSubmitTokens = DefaultSubmitTokens
	}
	maxSubmitUpper := min(MaxSubmitTokens, s.TaskTokenBudget)
	s.MaxSubmitTokens = clampInt(s.MaxSubmitTokens, MinSubmitTokens, maxSubmitUpper)

	if s.DocChunkThreshold <= 0 {
		s.DocChunkThreshold = DefaultDocThreshold
	}
	s.DocChunkThreshold = clampInt(s.DocChunkThreshold, MinChunkThreshold, min(MaxChunkThreshold, s.MaxSubmitTokens))

	if s.ToolChunkThreshold <= 0 {
		s.ToolChunkThreshold = DefaultToolThreshold
	}
	s.ToolChunkThreshold = clampInt(s.ToolChunkThreshold, MinChunkThreshold, min(MaxChunkThreshold, s.MaxSubmitTokens))

	if s.FailoverRetries < 0 {
		s.FailoverRetries = FailoverRetriesFollowDefault
	} else if s.FailoverRetries > MaxFailoverRetries {
		s.FailoverRetries = MaxFailoverRetries
	}

	return nil
}

func GetOrDefaultAdvancedSettings(db *gorm.DB, userID int) (UserAdvancedSettings, error) {
	if db == nil {
		return DefaultUserAdvancedSettings(userID), errors.New("agentkit database unavailable")
	}
	var row UserAdvancedSettings
	err := db.First(&row, "user_id = ?", userID).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return DefaultUserAdvancedSettings(userID), nil
	}
	if err != nil {
		return UserAdvancedSettings{}, err
	}
	if row.ImageGenModels == nil {
		row.ImageGenModels = workspace.JSONStringSlice{}
	}
	if row.VideoGenModels == nil {
		row.VideoGenModels = workspace.JSONStringSlice{}
	}
	if row.AudioGenModels == nil {
		row.AudioGenModels = workspace.JSONStringSlice{}
	}
	if !row.HistoryRecall {
		row.CrossChatRecall = false
	}
	return row, nil
}

func SaveAdvancedSettings(db *gorm.DB, s *UserAdvancedSettings) error {
	if db == nil {
		return errors.New("agentkit database unavailable")
	}
	if err := NormalizeAndValidateSettings(s); err != nil {
		return err
	}
	s.UpdatedAt = time.Now().Unix()
	return db.Select("*").Clauses(clause.OnConflict{
		Columns: []clause.Column{{Name: "user_id"}},
		DoUpdates: clause.AssignmentColumns([]string{
			"web_search", "max_search_count", "web_fetch",
			"carry_history", "history_turns", "history_recall",
			"long_term_memory", "auto_recall", "cross_chat_recall", "memory_bg_tidy",
			"smart_context_opt", "doc_chunk_threshold", "tool_chunk_threshold",
			"doc_auto_summary", "deep_research",
			"image_gen", "max_image_gen", "image_gen_models_json",
			"video_gen", "max_video_gen", "video_gen_models_json",
			"audio_gen", "max_audio_gen", "audio_gen_models_json",
			"doc_gen", "media_process", "mindmap", "chart", "webpage",
			"max_tool_loops", "max_submit_tokens", "task_token_budget", "failover_retries", "updated_at",
		}),
	}).Create(s).Error
}

// ModelContextWindow infers a conservative context window size for safety margin calculation.
func ModelContextWindow(modelName string) int {
	lower := strings.ToLower(strings.TrimSpace(modelName))
	switch {
	case strings.Contains(lower, "gemini-2") || strings.Contains(lower, "gemini-1.5") || strings.Contains(lower, "gemini-3"):
		return 1_000_000
	case strings.Contains(lower, "claude"):
		return 200_000
	case strings.Contains(lower, "o1") || strings.Contains(lower, "o3") || strings.Contains(lower, "o4"):
		return 200_000
	case strings.Contains(lower, "gpt-4.1") || strings.Contains(lower, "gpt-5"):
		return 400_000
	case strings.Contains(lower, "gpt-4o") || strings.Contains(lower, "gpt-4-turbo"):
		return 128_000
	case strings.Contains(lower, "deepseek"):
		return 128_000
	case strings.Contains(lower, "qwen") || strings.Contains(lower, "kimi") || strings.Contains(lower, "glm"):
		return 128_000
	default:
		return DefaultContextWin
	}
}

func messageTextForTokenCount(msg map[string]any) string {
	switch c := msg["content"].(type) {
	case string:
		return c
	case []map[string]any:
		var b strings.Builder
		for _, part := range c {
			if txt, ok := part["text"].(string); ok {
				b.WriteString(txt)
				b.WriteByte('\n')
			}
		}
		return b.String()
	case []any:
		var b strings.Builder
		for _, item := range c {
			if m, ok := item.(map[string]any); ok {
				if txt, ok := m["text"].(string); ok {
					b.WriteString(txt)
					b.WriteByte('\n')
				}
			}
		}
		return b.String()
	default:
		return ""
	}
}

// ApplyContextWindowBudget enforces Layer-2 budget protection (A16):
// reserves ~30% of model context window as safety margin (`floor(contextWindow * 0.70)`),
// caps by `maxSubmitTokens`, preserves system messages and the latest user turn,
// and drops oldest history messages first (which remain recallable via history_recall).
func ApplyContextWindowBudget(modelName string, messages []map[string]any, maxSubmitTokens int, modelContextWindow int) (kept []map[string]any, tokenCount int, truncated bool) {
	if modelContextWindow <= 0 {
		modelContextWindow = ModelContextWindow(modelName)
	}
	if maxSubmitTokens <= 0 {
		maxSubmitTokens = DefaultSubmitTokens
	}
	safeModelLimit := int(math.Floor(float64(modelContextWindow) * 0.70))
	if safeModelLimit <= 0 {
		safeModelLimit = maxSubmitTokens
	}
	effectiveLimit := min(maxSubmitTokens, safeModelLimit)

	var sysMsgs []map[string]any
	var convMsgs []map[string]any
	for _, m := range messages {
		role, _ := m["role"].(string)
		if role == "system" {
			sysMsgs = append(sysMsgs, m)
		} else {
			convMsgs = append(convMsgs, m)
		}
	}

	countTokens := func(m map[string]any) int {
		t := tokenkit.Count(modelName, messageTextForTokenCount(m))
		if t < 4 {
			t = 4
		}
		return t
	}

	total := 0
	for _, sm := range sysMsgs {
		total += countTokens(sm)
	}
	if len(convMsgs) == 0 {
		return sysMsgs, total, false
	}

	// Always retain the latest message (current user prompt or active tool tail).
	lastMsg := convMsgs[len(convMsgs)-1]
	lastTokens := countTokens(lastMsg)
	total += lastTokens

	// Walk history from newest to oldest, keeping as many recent history turns as fit.
	history := convMsgs[:len(convMsgs)-1]
	keptHistoryRev := make([]map[string]any, 0, len(history))
	for i := len(history) - 1; i >= 0; i-- {
		t := countTokens(history[i])
		if total+t > effectiveLimit {
			truncated = true
			continue
		}
		total += t
		keptHistoryRev = append(keptHistoryRev, history[i])
	}

	kept = make([]map[string]any, 0, len(sysMsgs)+len(keptHistoryRev)+1)
	kept = append(kept, sysMsgs...)
	for i := len(keptHistoryRev) - 1; i >= 0; i-- {
		kept = append(kept, keptHistoryRev[i])
	}
	kept = append(kept, lastMsg)
	return kept, total, truncated
}
