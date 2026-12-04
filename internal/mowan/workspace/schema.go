package workspace

import (
	"errors"
	"fmt"
	"regexp"
	"slices"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/QuantumNous/new-api/common"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

var (
	AllowedThemePresets = []string{"dark", "light", "mint", "sky", "system"}
	AllowedLocales      = []string{"zh", "zh-TW", "en", "fr", "ja", "ru", "vi"}
	AllowedCategories   = []string{"chat", "image", "video", "audio"}
	AllowedHelpCats     = []string{"llm", "agent", "openapi", "account"}
	AllowedMessageCats  = []string{"fund", "package", "account", "feedback", "task"}
	AllowedTicketStatus = []string{"pending", "processing", "resolved", "closed"}
	AllowedStrategies   = []string{"balanced", "price", "speed", "success"}

	hexColorPattern = regexp.MustCompile(`^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$`)
)

// NormalizeLocale maps frontend interface language codes (zhCN, zhTW) and BCP-47
// variants onto the canonical 7 stored workspace locales: zh|zh-TW|en|fr|ja|ru|vi.
func NormalizeLocale(raw string) (string, bool) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return "zh", true
	}
	switch trimmed {
	case "zh", "zhCN", "zh-CN", "zh_CN", "zh-Hans":
		return "zh", true
	case "zh-TW", "zhTW", "zh_TW", "zh-HK", "zh-MO", "zh-Hant":
		return "zh-TW", true
	case "en", "en-US", "en-GB":
		return "en", true
	case "fr", "fr-FR":
		return "fr", true
	case "ja", "ja-JP":
		return "ja", true
	case "ru", "ru-RU":
		return "ru", true
	case "vi", "vi-VN":
		return "vi", true
	default:
		return "", false
	}
}

type UserPrefs struct {
	UserID            int             `gorm:"primaryKey;autoIncrement:false" json:"user_id"`
	ThemePreset       string          `gorm:"type:varchar(24);not null;default:'dark'" json:"theme_preset"`
	CustomBgColor     string          `gorm:"type:varchar(16);not null;default:''" json:"custom_bg_color"`
	CustomBgURL       string          `gorm:"type:text" json:"custom_bg_url"`
	Locale            string          `gorm:"type:varchar(16);not null;default:'zh'" json:"locale"`
	SidebarCollapsed  bool            `gorm:"not null;default:false" json:"sidebar_collapsed"`
	PrivacyMode       bool            `gorm:"not null;default:false" json:"privacy_mode"`
	LowBalanceAlert   bool            `gorm:"not null;default:false" json:"low_balance_alert"`
	PinnedModels      JSONStringSlice `gorm:"column:pinned_models_json;type:text" json:"pinned_models"`
	MineModels        JSONStringSlice `gorm:"column:mine_models_json;type:text" json:"mine_models"`
	EnterToSend       bool            `gorm:"not null;default:true" json:"enter_to_send"`
	RoutingStrategy   string          `gorm:"type:varchar(24);not null;default:'balanced'" json:"routing_strategy"`
	ManualChannels    JSONIntMap      `gorm:"column:manual_channels_json;type:text" json:"manual_channels"`
	ChannelExclusions JSONIntSliceMap `gorm:"column:channel_exclusions_json;type:text" json:"channel_exclusions"`
	UpdatedAt         int64           `gorm:"autoUpdateTime" json:"updated_at"`
}

func (UserPrefs) TableName() string { return "mowan_user_prefs" }

func DefaultUserPrefs(userID int) UserPrefs {
	return UserPrefs{
		UserID:            userID,
		ThemePreset:       "dark",
		CustomBgColor:     "",
		CustomBgURL:       "",
		Locale:            "zh",
		SidebarCollapsed:  false,
		PrivacyMode:       false,
		LowBalanceAlert:   false,
		PinnedModels:      JSONStringSlice{},
		MineModels:        JSONStringSlice{},
		EnterToSend:       true,
		RoutingStrategy:   "balanced",
		ManualChannels:    JSONIntMap{},
		ChannelExclusions: JSONIntSliceMap{},
	}
}

func GetOrDefaultUserPrefs(db *gorm.DB, userID int) (UserPrefs, error) {
	if db == nil {
		return UserPrefs{}, errors.New("workspace database unavailable")
	}
	var prefs UserPrefs
	err := db.First(&prefs, "user_id = ?", userID).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return DefaultUserPrefs(userID), nil
	}
	if err != nil {
		return UserPrefs{}, err
	}
	if prefs.PinnedModels == nil {
		prefs.PinnedModels = JSONStringSlice{}
	}
	if prefs.MineModels == nil {
		prefs.MineModels = JSONStringSlice{}
	}
	if prefs.ManualChannels == nil {
		prefs.ManualChannels = JSONIntMap{}
	}
	if prefs.ChannelExclusions == nil {
		prefs.ChannelExclusions = JSONIntSliceMap{}
	}
	if !slices.Contains(AllowedThemePresets, prefs.ThemePreset) {
		prefs.ThemePreset = "dark"
	}
	if normalized, ok := NormalizeLocale(prefs.Locale); ok {
		prefs.Locale = normalized
	} else {
		prefs.Locale = "zh"
	}
	if !slices.Contains(AllowedStrategies, prefs.RoutingStrategy) {
		prefs.RoutingStrategy = "balanced"
	}
	return prefs, nil
}

func SaveUserPrefs(db *gorm.DB, prefs *UserPrefs) error {
	if db == nil {
		return errors.New("workspace database unavailable")
	}
	prefs.UpdatedAt = time.Now().Unix()
	if prefs.PinnedModels == nil {
		prefs.PinnedModels = JSONStringSlice{}
	}
	if prefs.MineModels == nil {
		prefs.MineModels = JSONStringSlice{}
	}
	if prefs.ManualChannels == nil {
		prefs.ManualChannels = JSONIntMap{}
	}
	if prefs.ChannelExclusions == nil {
		prefs.ChannelExclusions = JSONIntSliceMap{}
	}
	row := map[string]any{
		"user_id":                 prefs.UserID,
		"theme_preset":            prefs.ThemePreset,
		"custom_bg_color":         prefs.CustomBgColor,
		"custom_bg_url":           prefs.CustomBgURL,
		"locale":                  prefs.Locale,
		"sidebar_collapsed":       prefs.SidebarCollapsed,
		"privacy_mode":            prefs.PrivacyMode,
		"low_balance_alert":       prefs.LowBalanceAlert,
		"pinned_models_json":      prefs.PinnedModels,
		"mine_models_json":        prefs.MineModels,
		"enter_to_send":           prefs.EnterToSend,
		"routing_strategy":        prefs.RoutingStrategy,
		"manual_channels_json":    prefs.ManualChannels,
		"channel_exclusions_json": prefs.ChannelExclusions,
		"updated_at":              prefs.UpdatedAt,
	}
	return db.Model(&UserPrefs{}).Clauses(clause.OnConflict{
		Columns: []clause.Column{{Name: "user_id"}},
		DoUpdates: clause.AssignmentColumns([]string{
			"theme_preset",
			"custom_bg_color",
			"custom_bg_url",
			"locale",
			"sidebar_collapsed",
			"privacy_mode",
			"low_balance_alert",
			"pinned_models_json",
			"mine_models_json",
			"enter_to_send",
			"routing_strategy",
			"manual_channels_json",
			"channel_exclusions_json",
			"updated_at",
		}),
	}).Create(row).Error
}

type ModelWorkspaceMeta struct {
	ID              int64  `gorm:"primaryKey;autoIncrement" json:"id"`
	ModelName       string `gorm:"type:varchar(191);uniqueIndex;not null" json:"model_name"`
	Category        string `gorm:"type:varchar(24);index;not null;default:''" json:"category"`
	DisplayName     string `gorm:"type:varchar(191);not null;default:''" json:"display_name"`
	Vendor          string `gorm:"type:varchar(128);index;not null;default:''" json:"vendor"`
	IconURL         string `gorm:"type:varchar(512);not null;default:''" json:"icon_url"`
	Summary         string `gorm:"type:text" json:"summary"`
	GuideMarkdown   string `gorm:"type:text" json:"guide_markdown"`
	IsNew           bool   `gorm:"not null;default:false" json:"is_new"`
	SortOrder       int    `gorm:"not null;default:0;index" json:"sort_order"`
	ParamSchemaJSON string `gorm:"column:param_schema_json;type:text" json:"param_schema_json"`
	Enabled         bool   `gorm:"not null;default:true" json:"enabled"`
	CreatedAt       int64  `gorm:"autoCreateTime" json:"created_at"`
	UpdatedAt       int64  `gorm:"autoUpdateTime" json:"updated_at"`
}

func (ModelWorkspaceMeta) TableName() string { return "mowan_model_workspace_meta" }

type WorkspaceSetting struct {
	SettingKey string `gorm:"column:setting_key;type:varchar(128);primaryKey" json:"setting_key"`
	ValueJSON  string `gorm:"column:value_json;type:text" json:"value_json"`
	UpdatedAt  int64  `gorm:"autoUpdateTime" json:"updated_at"`
}

func (WorkspaceSetting) TableName() string { return "mowan_workspace_settings" }

const (
	SettingKeyCustomerSupport      = "customer_support"
	SettingKeyChatRelayDefaults    = "chat_relay_defaults"
	SettingKeyDisabledModels       = "disabled_models"
	MaxWorkspaceDisabledModelRules = 500

	ChatProtocolOpenAIChat      = "openai_chat"
	ChatProtocolClaudeMessages  = "claude_messages"
	ChatProtocolOpenAIResponses = "openai_responses"
	ChatProtocolGeminiNative    = "gemini_native"

	MinWorkspaceFailoverRetries     = 0
	MaxWorkspaceFailoverRetries     = 5
	DefaultWorkspaceFailoverRetries = 2
)

type ChatRelayDefaults struct {
	DefaultFailoverRetries int   `json:"default_failover_retries"`
	InjectModelIdentity    *bool `json:"inject_model_identity"`
}

func boolPtr(v bool) *bool { return &v }

// ShouldInjectModelIdentity returns whether workspace chat/compare prompts should prepend
// the lightweight runtime identity & date directive. Defaults to true when unset.
func (c ChatRelayDefaults) ShouldInjectModelIdentity() bool {
	if c.InjectModelIdentity == nil {
		return true
	}
	return *c.InjectModelIdentity
}

const RuntimeIdentityPrefix = "[Runtime Identity]:"

// BuildRuntimeIdentityPrompt builds a concise, cache-stable runtime identity and day-level date
// directive for workspace chat models. Never exposes internal channel names or upstream mappings.
func BuildRuntimeIdentityPrompt(item WorkspaceModelItem, now time.Time) string {
	modelID := strings.TrimSpace(item.ModelName)
	displayName := strings.TrimSpace(item.DisplayName)
	if displayName == "" {
		displayName = modelID
	}
	if displayName == "" && modelID == "" {
		return ""
	}
	vendor := strings.TrimSpace(item.Vendor)
	var details []string
	if modelID != "" && modelID != displayName {
		details = append(details, fmt.Sprintf("model_id: %q", modelID))
	}
	if vendor != "" {
		details = append(details, fmt.Sprintf("provider: %q", vendor))
	}
	identity := fmt.Sprintf("%q", displayName)
	if len(details) > 0 {
		identity = fmt.Sprintf("%s (%s)", identity, strings.Join(details, ", "))
	}
	datePart := ""
	if !now.IsZero() {
		datePart = fmt.Sprintf(" Current date: %s.", now.Format("2006-01-02"))
	}
	return fmt.Sprintf(
		"%s Active model is %s.%s Only state your model identity if asked, and always defer to the user's custom system instructions or roleplay persona if provided.",
		RuntimeIdentityPrefix,
		identity,
		datePart,
	)
}

// PrependRuntimeIdentity prepends the runtime identity directive to a system prompt idempotently.
func PrependRuntimeIdentity(systemPrompt string, identityPrompt string) string {
	idText := strings.TrimSpace(identityPrompt)
	base := strings.TrimSpace(systemPrompt)
	if idText == "" || strings.Contains(base, RuntimeIdentityPrefix) {
		return base
	}
	if base == "" {
		return idText
	}
	return idText + "\n\n" + base
}

func DefaultChatRelayDefaults() ChatRelayDefaults {
	return ChatRelayDefaults{
		DefaultFailoverRetries: DefaultWorkspaceFailoverRetries,
		InjectModelIdentity:    boolPtr(true),
	}
}

func LoadChatRelayDefaults(db *gorm.DB) (ChatRelayDefaults, error) {
	if db == nil {
		return DefaultChatRelayDefaults(), nil
	}
	var row WorkspaceSetting
	err := db.First(&row, "setting_key = ?", SettingKeyChatRelayDefaults).Error
	if errors.Is(err, gorm.ErrRecordNotFound) || strings.TrimSpace(row.ValueJSON) == "" {
		return DefaultChatRelayDefaults(), nil
	}
	if err != nil {
		return DefaultChatRelayDefaults(), err
	}
	cfg := DefaultChatRelayDefaults()
	if err := common.UnmarshalJsonStr(row.ValueJSON, &cfg); err != nil {
		return DefaultChatRelayDefaults(), nil
	}
	if cfg.DefaultFailoverRetries < MinWorkspaceFailoverRetries {
		cfg.DefaultFailoverRetries = MinWorkspaceFailoverRetries
	}
	if cfg.DefaultFailoverRetries > MaxWorkspaceFailoverRetries {
		cfg.DefaultFailoverRetries = MaxWorkspaceFailoverRetries
	}
	if cfg.InjectModelIdentity == nil {
		cfg.InjectModelIdentity = boolPtr(true)
	}
	return cfg, nil
}

func SaveChatRelayDefaults(db *gorm.DB, cfg ChatRelayDefaults) error {
	if db == nil {
		return errors.New("workspace database unavailable")
	}
	if cfg.DefaultFailoverRetries < MinWorkspaceFailoverRetries || cfg.DefaultFailoverRetries > MaxWorkspaceFailoverRetries {
		return common.NewMessage("default_failover_retries must be between 0 and 5")
	}
	if cfg.InjectModelIdentity == nil {
		cfg.InjectModelIdentity = boolPtr(true)
	}
	encoded, err := common.Marshal(cfg)
	if err != nil {
		return err
	}
	row := WorkspaceSetting{
		SettingKey: SettingKeyChatRelayDefaults,
		ValueJSON:  string(encoded),
		UpdatedAt:  time.Now().Unix(),
	}
	return db.Clauses(clause.OnConflict{
		Columns:   []clause.Column{{Name: "setting_key"}},
		DoUpdates: clause.AssignmentColumns([]string{"value_json", "updated_at"}),
	}).Create(&row).Error
}

type SupportChannel struct {
	Name  string `json:"name"`
	Value string `json:"value"`
	URL   string `json:"url,omitempty"`
}

type SupportConfig struct {
	OnlineEnabled bool             `json:"online_enabled"`
	Hours         string           `json:"hours"`
	Channels      []SupportChannel `json:"channels"`
	ContactWechat string           `json:"contact_wechat"`
	ContactEmail  string           `json:"contact_email"`
	QRURL         string           `json:"qr_url"`
	Notice        string           `json:"notice"`
}

func DefaultSupportConfig() SupportConfig {
	return SupportConfig{
		OnlineEnabled: true,
		Hours:         "09:30 - 22:00 (UTC+8)",
		Channels: []SupportChannel{
			{Name: "工单反馈", Value: "工作台右上角 → 意见反馈 / 服务投诉"},
		},
		ContactWechat: "",
		ContactEmail:  "support@mowan.ai",
		QRURL:         "",
		Notice:        "工作日与节假日值班期间提供技术与账单咨询支持；非服务时段可通过「意见反馈」或「服务投诉」提交工单，管理员回复后将通过站内消息实时通知。",
	}
}

func LoadSupportConfig(db *gorm.DB) (SupportConfig, error) {
	if db == nil {
		return DefaultSupportConfig(), nil
	}
	var row WorkspaceSetting
	err := db.First(&row, "setting_key = ?", SettingKeyCustomerSupport).Error
	if errors.Is(err, gorm.ErrRecordNotFound) || strings.TrimSpace(row.ValueJSON) == "" {
		return DefaultSupportConfig(), nil
	}
	if err != nil {
		return DefaultSupportConfig(), err
	}
	var cfg SupportConfig
	if err := common.UnmarshalJsonStr(row.ValueJSON, &cfg); err != nil {
		return DefaultSupportConfig(), nil
	}
	if cfg.Channels == nil {
		cfg.Channels = []SupportChannel{}
	}
	return cfg, nil
}

func SaveSupportConfig(db *gorm.DB, cfg SupportConfig) error {
	if db == nil {
		return errors.New("workspace database unavailable")
	}
	if cfg.Channels == nil {
		cfg.Channels = []SupportChannel{}
	}
	if utf8.RuneCountInString(cfg.Hours) > 128 || utf8.RuneCountInString(cfg.Notice) > 2000 || len(cfg.Channels) > 20 {
		return common.NewMessage("Support configuration exceeds allowed length")
	}
	encoded, err := common.Marshal(cfg)
	if err != nil {
		return err
	}
	row := WorkspaceSetting{
		SettingKey: SettingKeyCustomerSupport,
		ValueJSON:  string(encoded),
		UpdatedAt:  time.Now().Unix(),
	}
	return db.Clauses(clause.OnConflict{
		Columns:   []clause.Column{{Name: "setting_key"}},
		DoUpdates: clause.AssignmentColumns([]string{"value_json", "updated_at"}),
	}).Create(&row).Error
}

// DisabledModelsConfig stores workspace-only disabled model rules (exact names or '*' wildcards).
// External /v1 API traffic is unaffected; only workspace catalog and workspace execution paths honor this list.
type DisabledModelsConfig struct {
	Patterns []string `json:"patterns"`
}

func DefaultDisabledModelsConfig() DisabledModelsConfig {
	return DisabledModelsConfig{
		Patterns: []string{},
	}
}

// NormalizeDisabledModelPatterns trims, collapses repeated '*', deduplicates case-insensitively,
// and validates length/character/count limits.
func NormalizeDisabledModelPatterns(raw []string) ([]string, error) {
	out := make([]string, 0, len(raw))
	seen := make(map[string]struct{}, len(raw))
	for _, entry := range raw {
		p := strings.TrimSpace(entry)
		if p == "" {
			continue
		}
		if strings.ContainsAny(p, " \t\r\n\x00") {
			return nil, common.NewMessage("Disabled model pattern must not contain whitespace")
		}
		for strings.Contains(p, "**") {
			p = strings.ReplaceAll(p, "**", "*")
		}
		if utf8.RuneCountInString(p) > 191 {
			return nil, common.NewMessage("Disabled model pattern exceeds maximum length")
		}
		key := strings.ToLower(p)
		if _, exists := seen[key]; exists {
			continue
		}
		if len(out) >= MaxWorkspaceDisabledModelRules {
			return nil, common.NewMessage("Disabled model list exceeds maximum allowed rules")
		}
		seen[key] = struct{}{}
		out = append(out, p)
	}
	return out, nil
}

// MatchDisabledModelPattern matches a concrete model name against an exact rule or '*' wildcard (case-insensitive).
// Uses an iterative two-pointer algorithm so arbitrary '*' patterns run in linear time without backtracking.
func MatchDisabledModelPattern(pattern, modelName string) bool {
	pStr := strings.ToLower(strings.TrimSpace(pattern))
	sStr := strings.ToLower(strings.TrimSpace(modelName))
	if pStr == "" || sStr == "" {
		return false
	}
	if !strings.ContainsRune(pStr, '*') {
		return pStr == sStr
	}
	p := []rune(pStr)
	s := []rune(sStr)
	pi, si := 0, 0
	starIdx := -1
	matchIdx := 0
	for si < len(s) {
		if pi < len(p) && p[pi] == s[si] {
			pi++
			si++
		} else if pi < len(p) && p[pi] == '*' {
			starIdx = pi
			matchIdx = si
			pi++
		} else if starIdx != -1 {
			pi = starIdx + 1
			matchIdx++
			si = matchIdx
		} else {
			return false
		}
	}
	for pi < len(p) && p[pi] == '*' {
		pi++
	}
	return pi == len(p)
}

// MatchDisabledModelRule returns the first matching disabled rule for modelName, if any.
func MatchDisabledModelRule(patterns []string, modelName string) (string, bool) {
	for _, p := range patterns {
		if MatchDisabledModelPattern(p, modelName) {
			return p, true
		}
	}
	return "", false
}

// FilterOutDisabledModels returns a new slice excluding any model name matched by patterns.
func FilterOutDisabledModels(patterns, models []string) []string {
	if len(models) == 0 || len(patterns) == 0 {
		out := make([]string, len(models))
		copy(out, models)
		return out
	}
	out := make([]string, 0, len(models))
	for _, m := range models {
		if _, blocked := MatchDisabledModelRule(patterns, m); !blocked {
			out = append(out, m)
		}
	}
	return out
}

func sanitizeStoredDisabledModelPatterns(raw []string) []string {
	out := make([]string, 0, len(raw))
	seen := make(map[string]struct{}, len(raw))
	for _, entry := range raw {
		p := strings.TrimSpace(entry)
		if p == "" || strings.ContainsAny(p, " \t\r\n\x00") {
			continue
		}
		for strings.Contains(p, "**") {
			p = strings.ReplaceAll(p, "**", "*")
		}
		if utf8.RuneCountInString(p) > 191 {
			continue
		}
		key := strings.ToLower(p)
		if _, exists := seen[key]; exists {
			continue
		}
		seen[key] = struct{}{}
		out = append(out, p)
		if len(out) >= MaxWorkspaceDisabledModelRules {
			break
		}
	}
	return out
}

func LoadDisabledModelsConfig(db *gorm.DB) (DisabledModelsConfig, error) {
	if db == nil {
		return DefaultDisabledModelsConfig(), nil
	}
	var row WorkspaceSetting
	err := db.First(&row, "setting_key = ?", SettingKeyDisabledModels).Error
	if errors.Is(err, gorm.ErrRecordNotFound) || strings.TrimSpace(row.ValueJSON) == "" {
		return DefaultDisabledModelsConfig(), nil
	}
	if err != nil {
		return DefaultDisabledModelsConfig(), err
	}
	var cfg DisabledModelsConfig
	if err := common.UnmarshalJsonStr(row.ValueJSON, &cfg); err != nil {
		return DefaultDisabledModelsConfig(), nil
	}
	return DisabledModelsConfig{Patterns: sanitizeStoredDisabledModelPatterns(cfg.Patterns)}, nil
}

func SaveDisabledModelsConfig(db *gorm.DB, cfg DisabledModelsConfig) (DisabledModelsConfig, error) {
	if db == nil {
		return DefaultDisabledModelsConfig(), errors.New("workspace database unavailable")
	}
	normalized, err := NormalizeDisabledModelPatterns(cfg.Patterns)
	if err != nil {
		return DefaultDisabledModelsConfig(), err
	}
	saved := DisabledModelsConfig{Patterns: normalized}
	encoded, err := common.Marshal(saved)
	if err != nil {
		return DefaultDisabledModelsConfig(), err
	}
	row := WorkspaceSetting{
		SettingKey: SettingKeyDisabledModels,
		ValueJSON:  string(encoded),
		UpdatedAt:  time.Now().Unix(),
	}
	if err := db.Clauses(clause.OnConflict{
		Columns:   []clause.Column{{Name: "setting_key"}},
		DoUpdates: clause.AssignmentColumns([]string{"value_json", "updated_at"}),
	}).Create(&row).Error; err != nil {
		return DefaultDisabledModelsConfig(), err
	}
	return saved, nil
}

type HelpArticle struct {
	ID              int64  `gorm:"primaryKey;autoIncrement" json:"id"`
	Category        string `gorm:"type:varchar(32);index;not null" json:"category"`
	Title           string `gorm:"type:varchar(255);not null" json:"title"`
	ContentMarkdown string `gorm:"type:text" json:"content_markdown"`
	SortOrder       int    `gorm:"not null;default:0;index" json:"sort_order"`
	Published       bool   `gorm:"not null;default:true;index" json:"published"`
	CreatedAt       int64  `gorm:"autoCreateTime" json:"created_at"`
	UpdatedAt       int64  `gorm:"autoUpdateTime" json:"updated_at"`
}

func (HelpArticle) TableName() string { return "mowan_help_articles" }

type SiteMessage struct {
	ID        int64  `gorm:"primaryKey;autoIncrement" json:"id"`
	UserID    int    `gorm:"index;not null;default:0" json:"user_id"`
	Category  string `gorm:"type:varchar(32);index;not null" json:"category"`
	Title     string `gorm:"type:varchar(255);not null" json:"title"`
	Content   string `gorm:"type:text" json:"content"`
	CreatedBy int    `gorm:"not null;default:0" json:"created_by"`
	CreatedAt int64  `gorm:"autoCreateTime;index" json:"created_at"`
}

func (SiteMessage) TableName() string { return "mowan_site_messages" }

type SiteMessageState struct {
	UserID    int   `gorm:"primaryKey;autoIncrement:false" json:"user_id"`
	MessageID int64 `gorm:"primaryKey;autoIncrement:false;index" json:"message_id"`
	IsRead    bool  `gorm:"not null;default:false" json:"is_read"`
	ReadAt    int64 `gorm:"not null;default:0" json:"read_at"`
	IsDeleted bool  `gorm:"not null;default:false" json:"is_deleted"`
	DeletedAt int64 `gorm:"not null;default:0" json:"deleted_at"`
	UpdatedAt int64 `gorm:"autoUpdateTime" json:"updated_at"`
}

func (SiteMessageState) TableName() string { return "mowan_site_message_states" }

// SendSiteMessage inserts a site message (userID = 0 for broadcast, > 0 for targeted).
// Exposed as a reusable seam for Wave 2/3 task refund and system notifications.
func SendSiteMessage(db *gorm.DB, userID int, category, title, content string, createdBy int) (*SiteMessage, error) {
	if db == nil {
		return nil, errors.New("workspace database unavailable")
	}
	if !slices.Contains(AllowedMessageCats, category) {
		return nil, common.NewMessage("Invalid site message category")
	}
	title = strings.TrimSpace(title)
	content = strings.TrimSpace(content)
	if title == "" || utf8.RuneCountInString(title) > 200 || content == "" || utf8.RuneCountInString(content) > 10000 {
		return nil, common.NewMessage("Site message title or content is invalid")
	}
	msg := &SiteMessage{
		UserID:    max(0, userID),
		Category:  category,
		Title:     title,
		Content:   content,
		CreatedBy: createdBy,
	}
	if err := db.Create(msg).Error; err != nil {
		return nil, err
	}
	return msg, nil
}

type Complaint struct {
	ID           int64           `gorm:"primaryKey;autoIncrement" json:"id"`
	UserID       int             `gorm:"index;not null" json:"user_id"`
	Category     string          `gorm:"type:varchar(64);index;not null" json:"category"`
	Title        string          `gorm:"type:varchar(255);not null" json:"title"`
	Content      string          `gorm:"type:text" json:"content"`
	Contact      string          `gorm:"type:varchar(191);not null;default:''" json:"contact"`
	EvidenceURLs JSONStringSlice `gorm:"column:evidence_urls_json;type:text" json:"evidence_urls"`
	Status       string          `gorm:"type:varchar(32);index;not null;default:'pending'" json:"status"`
	AdminReply   string          `gorm:"type:text" json:"admin_reply"`
	RepliedBy    int             `gorm:"not null;default:0" json:"replied_by"`
	RepliedAt    int64           `gorm:"not null;default:0" json:"replied_at"`
	CreatedAt    int64           `gorm:"autoCreateTime;index" json:"created_at"`
	UpdatedAt    int64           `gorm:"autoUpdateTime" json:"updated_at"`
}

func (Complaint) TableName() string { return "mowan_complaints" }

type Feedback struct {
	ID           int64           `gorm:"primaryKey;autoIncrement" json:"id"`
	UserID       int             `gorm:"index;not null" json:"user_id"`
	Category     string          `gorm:"type:varchar(64);index;not null" json:"category"`
	Title        string          `gorm:"type:varchar(255);not null" json:"title"`
	Content      string          `gorm:"type:text" json:"content"`
	Contact      string          `gorm:"type:varchar(191);not null;default:''" json:"contact"`
	EvidenceURLs JSONStringSlice `gorm:"column:evidence_urls_json;type:text" json:"evidence_urls"`
	Status       string          `gorm:"type:varchar(32);index;not null;default:'pending'" json:"status"`
	AdminReply   string          `gorm:"type:text" json:"admin_reply"`
	RepliedBy    int             `gorm:"not null;default:0" json:"replied_by"`
	RepliedAt    int64           `gorm:"not null;default:0" json:"replied_at"`
	CreatedAt    int64           `gorm:"autoCreateTime;index" json:"created_at"`
	UpdatedAt    int64           `gorm:"autoUpdateTime" json:"updated_at"`
}

func (Feedback) TableName() string { return "mowan_feedbacks" }

type WorkspaceUpload struct {
	ID        string `gorm:"type:varchar(64);primaryKey" json:"id"`
	UserID    int    `gorm:"index;not null" json:"user_id"`
	Purpose   string `gorm:"type:varchar(32);not null" json:"purpose"`
	MimeType  string `gorm:"type:varchar(64);not null" json:"mime_type"`
	SizeBytes int64  `gorm:"not null" json:"size_bytes"`
	RelPath   string `gorm:"type:varchar(512);not null" json:"-"`
	CreatedAt int64  `gorm:"autoCreateTime;index" json:"created_at"`
}

func (WorkspaceUpload) TableName() string { return "mowan_workspace_uploads" }

type WorkspaceHiddenWork struct {
	UserID    int    `gorm:"primaryKey;autoIncrement:false" json:"user_id"`
	WorkKey   string `gorm:"type:varchar(191);primaryKey" json:"work_key"`
	DeletedAt int64  `gorm:"autoCreateTime" json:"deleted_at"`
}

func (WorkspaceHiddenWork) TableName() string { return "mowan_workspace_hidden_works" }

type extraMigration struct {
	name string
	fn   func(*gorm.DB) error
}

var (
	extraMigrationsMu sync.Mutex
	extraMigrations   []extraMigration
)

// RegisterMigration allows Wave 2 & Wave 3 child packages to register schema
// migrations that execute deterministically inside workspace.Migrate(db).
func RegisterMigration(name string, fn func(*gorm.DB) error) {
	if fn == nil {
		return
	}
	extraMigrationsMu.Lock()
	defer extraMigrationsMu.Unlock()
	for i := range extraMigrations {
		if extraMigrations[i].name == name {
			extraMigrations[i].fn = fn
			return
		}
	}
	extraMigrations = append(extraMigrations, extraMigration{name: name, fn: fn})
}

func Migrate(db *gorm.DB) error {
	if db == nil {
		return errors.New("workspace database unavailable")
	}
	if err := db.AutoMigrate(
		&UserPrefs{},
		&ModelWorkspaceMeta{},
		&WorkspaceSetting{},
		&HelpArticle{},
		&SiteMessage{},
		&SiteMessageState{},
		&Complaint{},
		&Feedback{},
		&WorkspaceUpload{},
		&WorkspaceHiddenWork{},
	); err != nil {
		return fmt.Errorf("migrate workspace foundation tables: %w", err)
	}
	if err := seedDefaultHelpArticles(db); err != nil {
		return fmt.Errorf("seed workspace help articles: %w", err)
	}
	if err := seedDefaultSupportSetting(db); err != nil {
		return fmt.Errorf("seed workspace support settings: %w", err)
	}

	extraMigrationsMu.Lock()
	snapshot := append([]extraMigration(nil), extraMigrations...)
	extraMigrationsMu.Unlock()
	for _, m := range snapshot {
		if err := m.fn(db); err != nil {
			return fmt.Errorf("migrate workspace extension %s: %w", m.name, err)
		}
	}
	return nil
}

func seedDefaultSupportSetting(db *gorm.DB) error {
	var count int64
	if err := db.Model(&WorkspaceSetting{}).Where("setting_key = ?", SettingKeyCustomerSupport).Count(&count).Error; err != nil {
		return err
	}
	if count > 0 {
		return nil
	}
	encoded, err := common.Marshal(DefaultSupportConfig())
	if err != nil {
		return err
	}
	row := WorkspaceSetting{
		SettingKey: SettingKeyCustomerSupport,
		ValueJSON:  string(encoded),
		UpdatedAt:  time.Now().Unix(),
	}
	return db.Clauses(clause.OnConflict{DoNothing: true}).Create(&row).Error
}

func seedDefaultHelpArticles(db *gorm.DB) error {
	var count int64
	if err := db.Model(&HelpArticle{}).Count(&count).Error; err != nil {
		return err
	}
	if count > 0 {
		return nil
	}
	defaults := []HelpArticle{
		{
			Category:  "llm",
			Title:     "如何选择合适的大模型与智能调度策略？",
			SortOrder: 10,
			Published: true,
			ContentMarkdown: "左侧模型目录仅展示当前网关已配置可用渠道且对您账号开放权限的真实模型。\n\n" +
				"- **六分类筛选**：支持按「全部 / 聊天 / 图片 / 视频 / 音频 / 我的」快速定位，也可按厂商或关键词检索。\n" +
				"- **图钉置顶 vs 我的模型**：点击模型图标角标图钉可将高频模型排到列表顶部；在「我的」分类中可单独维护个人常用模型清单，两者互不干扰。\n" +
				"- **智能调度四策略**：支持「综合最优」「价格优先」「速度优先」「成功率优先」自动选路，或手动锁定单一渠道。预估价格基于当前策略第一优先渠道计算，若遇上游异常自动故障切换重试，最终按实际成功响应渠道结算。",
		},
		{
			Category:  "llm",
			Title:     "对话按 Token 计费的计算口径是什么？",
			SortOrder: 20,
			Published: true,
			ContentMarkdown: "文本与多模态对话采用网关标准 Token 计费规则：\n\n" +
				"- **输入消耗** = 历史携带消息 + 当前提问文本 + 上传附件解析内容 + 系统/角色设定指令。\n" +
				"- **输出消耗** = 模型本次生成的推理思考过程（如有）+ 正文回答之和。\n" +
				"- **节省建议**：长对话随轮数累加会增加每轮输入 Token，转换话题时建议点击左上角「+ 新建对话」以降低不必要的历史上下文消耗。",
		},
		{
			Category:  "agent",
			Title:     "智能体工作区与灵感广场当前支持哪些体验？",
			SortOrder: 30,
			Published: true,
			ContentMarkdown: "工作台顶栏四宫格集成「大模型」「智能体」「灵感广场」「开放 API」四大入口：\n\n" +
				"- **智能体预览**：内置 46 个覆盖报告研读、一键生 PPT、文本创作、电商商品图、漫剧视频与多模态精修的交互演示工作区。\n" +
				"- **状态与计费隔离**：第一版「智能体」与「灵感广场」运行在状态隔离的交互预览沙箱内，不会污染您的正式会话资产，也不会触发真实账户扣费。",
		},
		{
			Category:  "openapi",
			Title:     "如何获取 API 密钥并接入第三方客户端或 SDK？",
			SortOrder: 40,
			Published: true,
			ContentMarkdown: "点击左侧四宫格中的「开放 API」即可打开快捷接入面板：\n\n" +
				"1. **复制接口地址（Base URL）**：面板自动展示当前网关的标准协议接入地址（兼容 OpenAI Chat Completions / Responses / Images / Audio 等端点）。\n" +
				"2. **创建或复制令牌**：可直接在面板内新建 API 密钥或一键复制已有密钥，并复制 `curl`、Python 或 TypeScript 调用示例。\n" +
				"3. **精细权限与智能路由**：如需为单把密钥配置独立额度上限、IP 白名单或专属路由策略，可前往管理控制台「API 密钥」页面。",
		},
		{
			Category:  "account",
			Title:     "如何管理登录设备、开启隐私模式与查看消费明细？",
			SortOrder: 50,
			Published: true,
			ContentMarkdown: "点击工作台右上角四色彩块「更多操作」按钮可使用完整账户安全与支持服务：\n\n" +
				"- **个人中心**：汇总您生成的多模态作品流，支持修改昵称（最长 24 字符）、切换 7 种界面语言、开启低余额提醒以及查询网关真实消费流水。\n" +
				"- **登录设备管理**：查看当前活跃登录会话的设备、IP 与活跃时间，支持踢出单个设备或一键下线其他全部设备。\n" +
				"- **隐私模式**：开启后自动将左下角、个人中心及账单弹窗中的昵称、头像与金额遮罩为 `🔒••••`，适合投屏演示或公共场所使用。",
		},
	}
	return db.Create(&defaults).Error
}
