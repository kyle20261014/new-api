package agentkit

import (
	"context"
	"errors"
	"fmt"
	"math"
	"slices"
	"sort"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/internal/mowan/workspace"
	"github.com/QuantumNous/new-api/middleware"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

const (
	SkillModeResident = "resident"
	SkillModeOnDemand = "on_demand"

	MaxResidentSkills     = 1
	MaxOnDemandSkills     = 30
	MaxResidentSkillRunes = 30_000
	MaxOnDemandSkillRunes = 50_000
	MaxSkillNameRunes     = 80
	MaxSkillDescRunes     = 300
	MaxSkillAvatarRunes   = 512
	MaxSkillBatchIDs      = 200
)

func sanitizeSkillAvatar(raw string) string {
	avatar := strings.TrimSpace(raw)
	if avatar == "" {
		return "✨"
	}
	lower := strings.ToLower(avatar)
	if strings.HasPrefix(lower, "javascript:") || strings.HasPrefix(lower, "vbscript:") || strings.HasPrefix(lower, "data:") {
		return "✨"
	}
	if strings.HasPrefix(avatar, "/") || strings.HasPrefix(lower, "http://") || strings.HasPrefix(lower, "https://") {
		if normalized := workspace.NormalizeCatalogAssetURL(avatar, MaxSkillAvatarRunes); normalized != "" {
			return normalized
		}
		return "✨"
	}
	return truncateRunesClean(avatar, 16)
}

func sanitizeSkillOptionalURL(raw string) string {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return ""
	}
	lower := strings.ToLower(trimmed)
	if strings.HasPrefix(lower, "javascript:") || strings.HasPrefix(lower, "vbscript:") || strings.HasPrefix(lower, "data:") {
		return ""
	}
	if strings.HasPrefix(trimmed, "/") || strings.HasPrefix(lower, "http://") || strings.HasPrefix(lower, "https://") {
		return workspace.NormalizeCatalogAssetURL(trimmed, MaxSkillAvatarRunes)
	}
	return ""
}

func signSkillMediaURL(raw string, viewerUserID int) string {
	if viewerUserID > 0 && strings.HasPrefix(raw, "/api/mowan/workspace/uploads/") {
		return middleware.SignWorkspaceMediaURL(raw, viewerUserID)
	}
	return raw
}

var (
	// AllowedSkillCategories lists the 9 concrete skill categories (plus UI "all" = 10 chips),
	// aligned with the reference Skills Plaza taxonomy.
	AllowedSkillCategories = []string{
		"writing", "marketing", "office", "coding", "analysis",
		"education", "life", "roleplay", "art_video",
	}

	legacySkillCategoryAliases = map[string]string{
		"research":    "education",
		"design":      "art_video",
		"translation": "writing",
	}

	// FreeSkillTools lists the 7 free / limited-free tools selectable on skill definitions.
	// Combined with PaidSkillTools (3), this forms the canonical 10-tool checklist.
	FreeSkillTools = map[string]bool{
		"web_search":    true,
		"web_fetch":     true,
		"doc_gen":       true,
		"media_process": true,
		"mindmap":       true,
		"chart":         true,
		"webpage":       true,
	}

	// PaidSkillTools ($) are model-billed switches that MUST NEVER be silently auto-enabled
	// in the background; users must be directed into Advanced Settings to pick authorized models!
	PaidSkillTools = map[string]bool{
		"image_gen": true,
		"video_gen": true,
		"audio_gen": true,
	}

	ErrSkillNotFound  = errors.New("skill not found")
	ErrSkillForbidden = errors.New("skill forbidden")
)

func normalizeSkillCategory(raw string) (string, bool) {
	cat := strings.TrimSpace(raw)
	if slices.Contains(AllowedSkillCategories, cat) {
		return cat, true
	}
	if mapped, ok := legacySkillCategoryAliases[cat]; ok {
		return mapped, true
	}
	return "", false
}

func skillCategoryFilterValues(cat string) []string {
	switch cat {
	case "education":
		return []string{"education", "research"}
	case "art_video":
		return []string{"art_video", "design"}
	case "writing":
		return []string{"writing", "translation"}
	default:
		if mapped, ok := legacySkillCategoryAliases[cat]; ok {
			return []string{cat, mapped}
		}
		return []string{cat}
	}
}

type SkillView struct {
	ID                string   `json:"id"`
	AuthorUserID      int      `json:"author_user_id"`
	AuthorName        string   `json:"author_name"`
	AuthorAvatar      string   `json:"author_avatar"`
	Source            string   `json:"source"`
	Category          string   `json:"category"`
	Name              string   `json:"name"`
	Avatar            string   `json:"avatar"`
	Description       string   `json:"description"`
	Content           string   `json:"content"`
	ContentHidden     bool     `json:"content_hidden"`
	RequiredTools     []string `json:"required_tools"`
	IsPublic          bool     `json:"is_public"`
	CheckOnly         bool     `json:"check_only"`
	RecommendResident bool     `json:"recommend_resident"`
	IsOwner           bool     `json:"is_owner"`
	InstallCount      int64    `json:"install_count"`
	UseCount          int64    `json:"use_count"`
	Score             float64  `json:"score"`
	Status            string   `json:"status,omitempty"`
	ActiveMode        string   `json:"active_mode"` // "" | resident | on_demand
	CreatedAt         int64    `json:"created_at"`
	UpdatedAt         int64    `json:"updated_at"`
}

func toSkillView(s WorkspaceSkill, viewerUserID int, isAdmin bool, activeMode string) SkillView {
	isOwner := viewerUserID > 0 && s.AuthorUserID == viewerUserID
	content := s.Content
	contentHidden := false
	// Enforce `check_only` (`仅可勾选`): non-authors cannot read raw prompt content or clone it (A19)!
	if s.CheckOnly && !isOwner && !isAdmin {
		content = ""
		contentHidden = true
	}
	reqTools := []string(s.RequiredTools)
	if reqTools == nil {
		reqTools = []string{}
	}
	cat := s.Category
	if normalized, ok := normalizeSkillCategory(cat); ok {
		cat = normalized
	}
	return SkillView{
		ID:                s.ID,
		AuthorUserID:      s.AuthorUserID,
		AuthorName:        s.AuthorName,
		AuthorAvatar:      signSkillMediaURL(s.AuthorAvatar, viewerUserID),
		Source:            s.Source,
		Category:          cat,
		Name:              s.Name,
		Avatar:            signSkillMediaURL(s.Avatar, viewerUserID),
		Description:       s.Description,
		Content:           content,
		ContentHidden:     contentHidden,
		RequiredTools:     reqTools,
		IsPublic:          s.IsPublic,
		CheckOnly:         s.CheckOnly,
		RecommendResident: s.RecommendResident,
		IsOwner:           isOwner,
		InstallCount:      s.InstallCount,
		UseCount:          s.UseCount,
		Score:             s.Score,
		Status:            s.Status,
		ActiveMode:        activeMode,
		CreatedAt:         s.CreatedAt,
		UpdatedAt:         s.UpdatedAt,
	}
}

func sanitizeRequiredTools(tools []string) workspace.JSONStringSlice {
	out := make(workspace.JSONStringSlice, 0, len(tools))
	seen := map[string]bool{}
	for _, raw := range tools {
		k := strings.TrimSpace(raw)
		if (!FreeSkillTools[k] && !PaidSkillTools[k]) || seen[k] {
			continue
		}
		seen[k] = true
		out = append(out, k)
	}
	return out
}

// CheckSkillToolDependencies splits missing required tools strictly into:
// - missingFree: free tool switches currently OFF (eligible for 1-click auto-enable)
// - missingPaid: `$` model-billed tools OFF or lacking any selected authorized model (MUST redirect to Advanced Settings!)
func CheckSkillToolDependencies(requiredTools []string, settings UserAdvancedSettings) (missingFree []string, missingPaid []string) {
	for _, toolKey := range requiredTools {
		switch toolKey {
		case "web_search":
			if !settings.WebSearch {
				missingFree = append(missingFree, toolKey)
			}
		case "web_fetch":
			if !settings.WebFetch {
				missingFree = append(missingFree, toolKey)
			}
		case "history_recall":
			if !settings.HistoryRecall {
				missingFree = append(missingFree, toolKey)
			}
		case "long_term_memory":
			if !settings.LongTermMemory {
				missingFree = append(missingFree, toolKey)
			}
		case "doc_gen":
			if !settings.DocGen {
				missingFree = append(missingFree, toolKey)
			}
		case "media_process":
			if !settings.MediaProcess {
				missingFree = append(missingFree, toolKey)
			}
		case "mindmap":
			if !settings.Mindmap {
				missingFree = append(missingFree, toolKey)
			}
		case "chart":
			if !settings.Chart {
				missingFree = append(missingFree, toolKey)
			}
		case "webpage":
			if !settings.Webpage {
				missingFree = append(missingFree, toolKey)
			}
		case "image_gen":
			if !settings.ImageGen || len(settings.ImageGenModels) == 0 {
				missingPaid = append(missingPaid, toolKey)
			}
		case "video_gen":
			if !settings.VideoGen || len(settings.VideoGenModels) == 0 {
				missingPaid = append(missingPaid, toolKey)
			}
		case "audio_gen":
			if !settings.AudioGen || len(settings.AudioGenModels) == 0 {
				missingPaid = append(missingPaid, toolKey)
			}
		}
	}
	return missingFree, missingPaid
}

func enableFreeToolsOnSettings(s *UserAdvancedSettings, freeTools []string) {
	for _, toolKey := range freeTools {
		switch toolKey {
		case "web_search":
			s.WebSearch = true
		case "web_fetch":
			s.WebFetch = true
		case "history_recall":
			s.HistoryRecall = true
		case "long_term_memory":
			s.LongTermMemory = true
		case "doc_gen":
			s.DocGen = true
		case "media_process":
			s.MediaProcess = true
		case "mindmap":
			s.Mindmap = true
		case "chart":
			s.Chart = true
		case "webpage":
			s.Webpage = true
		}
	}
}

type ListSkillsFilter struct {
	Source   string // all | official | mine | community
	Category string // all | one of AllowedSkillCategories
	Query    string
	SortBy   string // composite | latest | most_installed
}

func ListSkillsForUser(ctx context.Context, db *gorm.DB, userID int, isAdmin bool, filter ListSkillsFilter) ([]SkillView, error) {
	if db == nil {
		return nil, errors.New("agentkit database unavailable")
	}
	q := db.WithContext(ctx).Where("status = ?", "active")
	switch strings.TrimSpace(filter.Source) {
	case "official":
		q = q.Where("source = ?", "official")
	case "mine":
		q = q.Where("author_user_id = ?", userID)
	case "community":
		q = q.Where("source <> ? AND is_public = ?", "official", true)
	default:
		q = q.Where("source = ? OR is_public = ? OR author_user_id = ?", "official", true, userID)
	}
	if cat := strings.TrimSpace(filter.Category); cat != "" && cat != "all" {
		q = q.Where("category IN ?", skillCategoryFilterValues(cat))
	}
	if kw := strings.TrimSpace(filter.Query); kw != "" {
		like := "%" + kw + "%"
		q = q.Where("name LIKE ? OR description LIKE ? OR author_name LIKE ?", like, like, like)
	}

	var rows []WorkspaceSkill
	if err := q.Limit(300).Find(&rows).Error; err != nil {
		return nil, err
	}

	var bindings []UserSkillBinding
	_ = db.WithContext(ctx).Where("user_id = ?", userID).Find(&bindings).Error
	modeBySkill := make(map[string]string, len(bindings))
	for _, b := range bindings {
		modeBySkill[b.SkillID] = b.Mode
	}

	// Sort according to composite / latest / most_installed
	sortBy := strings.TrimSpace(filter.SortBy)
	nowSec := float64(time.Now().Unix())
	compositeRank := func(s WorkspaceSkill) float64 {
		ageDays := math.Max(0, (nowSec-float64(s.CreatedAt))/86400.0)
		recency := 15.0 / (1.0 + ageDays/30.0)
		officialBonus := 0.0
		if s.Source == "official" {
			officialBonus = 10.0
		}
		return s.Score + math.Log1p(float64(s.InstallCount))*8.0 + recency + officialBonus
	}

	sort.SliceStable(rows, func(i, j int) bool {
		switch sortBy {
		case "latest":
			if rows[i].CreatedAt != rows[j].CreatedAt {
				return rows[i].CreatedAt > rows[j].CreatedAt
			}
		case "most_installed":
			if rows[i].InstallCount != rows[j].InstallCount {
				return rows[i].InstallCount > rows[j].InstallCount
			}
		default:
			ri, rj := compositeRank(rows[i]), compositeRank(rows[j])
			if ri != rj {
				return ri > rj
			}
		}
		return rows[i].ID < rows[j].ID
	})

	out := make([]SkillView, 0, len(rows))
	for _, r := range rows {
		out = append(out, toSkillView(r, userID, isAdmin, modeBySkill[r.ID]))
	}
	return out, nil
}

type ActiveSkillsSummary struct {
	Resident       *SkillView  `json:"resident"`
	OnDemand       []SkillView `json:"on_demand"`
	OnDemandCount  int         `json:"on_demand_count"`
	MaxOnDemand    int         `json:"max_on_demand"`
	ResidentLimit  int         `json:"resident_limit"`
	OnDemandMaxLen int         `json:"on_demand_max_len"`
}

func GetActiveSkillsForUser(ctx context.Context, db *gorm.DB, userID int) (*ActiveSkillsSummary, error) {
	if db == nil {
		return nil, errors.New("agentkit database unavailable")
	}
	var bindings []UserSkillBinding
	if err := db.WithContext(ctx).Where("user_id = ?", userID).Order("updated_at desc").Find(&bindings).Error; err != nil {
		return nil, err
	}
	res := &ActiveSkillsSummary{
		OnDemand:       []SkillView{},
		MaxOnDemand:    MaxOnDemandSkills,
		ResidentLimit:  MaxResidentSkillRunes,
		OnDemandMaxLen: MaxOnDemandSkillRunes,
	}
	if len(bindings) == 0 {
		return res, nil
	}
	ids := make([]string, 0, len(bindings))
	modeByID := make(map[string]string, len(bindings))
	for _, b := range bindings {
		ids = append(ids, b.SkillID)
		modeByID[b.SkillID] = b.Mode
	}
	var skills []WorkspaceSkill
	if err := db.WithContext(ctx).Where("id IN ? AND status = ?", ids, "active").Find(&skills).Error; err != nil {
		return nil, err
	}
	for _, s := range skills {
		mode := modeByID[s.ID]
		view := toSkillView(s, userID, false, mode)
		if mode == SkillModeResident && res.Resident == nil {
			v := view
			res.Resident = &v
		} else if mode == SkillModeOnDemand {
			res.OnDemand = append(res.OnDemand, view)
		}
	}
	res.OnDemandCount = len(res.OnDemand)
	return res, nil
}

// GetActiveSkillsRawForExecution returns full internal prompt contents for Eino execution
// (safe because runtime executes server-side without leaking `check_only` content to UI!).
func GetActiveSkillsRawForExecution(ctx context.Context, db *gorm.DB, userID int) (resident *WorkspaceSkill, onDemand []WorkspaceSkill, err error) {
	if db == nil {
		return nil, nil, nil
	}
	var bindings []UserSkillBinding
	if err := db.WithContext(ctx).Where("user_id = ?", userID).Find(&bindings).Error; err != nil {
		return nil, nil, err
	}
	if len(bindings) == 0 {
		return nil, nil, nil
	}
	ids := make([]string, 0, len(bindings))
	modeByID := make(map[string]string, len(bindings))
	for _, b := range bindings {
		ids = append(ids, b.SkillID)
		modeByID[b.SkillID] = b.Mode
	}
	var skills []WorkspaceSkill
	if err := db.WithContext(ctx).Where("id IN ? AND status = ?", ids, "active").Find(&skills).Error; err != nil {
		return nil, nil, err
	}
	for i := range skills {
		if modeByID[skills[i].ID] == SkillModeResident && resident == nil {
			cp := skills[i]
			resident = &cp
		} else if modeByID[skills[i].ID] == SkillModeOnDemand {
			onDemand = append(onDemand, skills[i])
		}
	}
	return resident, onDemand, nil
}

type UpsertSkillInput struct {
	Name          string   `json:"name"`
	Avatar        string   `json:"avatar"`
	AuthorAvatar  string   `json:"author_avatar"`
	Category      string   `json:"category"`
	Description   string   `json:"description"`
	Content       string   `json:"content"`
	RequiredTools []string `json:"required_tools"`
	IsPublic      bool     `json:"is_public"`
	CheckOnly     bool     `json:"check_only"`
}

func CreateUserSkill(ctx context.Context, db *gorm.DB, userID int, authorName string, in UpsertSkillInput) (*SkillView, error) {
	if db == nil {
		return nil, errors.New("agentkit database unavailable")
	}
	name := strings.TrimSpace(in.Name)
	if name == "" || utf8.RuneCountInString(name) > MaxSkillNameRunes {
		return nil, common.NewMessage("Skill name is required and must be within 80 characters")
	}
	content := strings.TrimSpace(in.Content)
	if content == "" || utf8.RuneCountInString(content) > MaxOnDemandSkillRunes {
		return nil, common.NewMessage("Skill content is required and cannot exceed 50,000 characters")
	}
	category, ok := normalizeSkillCategory(in.Category)
	if !ok {
		category = "writing"
	}
	avatar := sanitizeSkillAvatar(in.Avatar)
	desc := truncateRunesClean(strings.TrimSpace(in.Description), MaxSkillDescRunes)
	source := "user"
	if in.IsPublic {
		source = "community"
	}
	now := time.Now().Unix()
	skill := WorkspaceSkill{
		ID:            "skl_" + strings.ReplaceAll(common.GetUUID(), "-", ""),
		AuthorUserID:  userID,
		AuthorName:    strings.TrimSpace(authorName),
		AuthorAvatar:  sanitizeSkillOptionalURL(in.AuthorAvatar),
		Source:        source,
		Category:      category,
		Name:          name,
		Avatar:        avatar,
		Description:   desc,
		Content:       content,
		RequiredTools: sanitizeRequiredTools(in.RequiredTools),
		IsPublic:      in.IsPublic,
		CheckOnly:     in.CheckOnly && in.IsPublic,
		Status:        "active",
		CreatedAt:     now,
		UpdatedAt:     now,
	}
	if err := db.WithContext(ctx).Create(&skill).Error; err != nil {
		return nil, err
	}
	v := toSkillView(skill, userID, false, "")
	return &v, nil
}

func UpdateUserSkill(ctx context.Context, db *gorm.DB, userID int, skillID string, in UpsertSkillInput) (*SkillView, error) {
	if db == nil {
		return nil, errors.New("agentkit database unavailable")
	}
	var skill WorkspaceSkill
	if err := db.WithContext(ctx).First(&skill, "id = ? AND author_user_id = ?", strings.TrimSpace(skillID), userID).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, common.NewMessage("Skill not found or not editable by current user")
		}
		return nil, err
	}
	name := strings.TrimSpace(in.Name)
	if name == "" || utf8.RuneCountInString(name) > MaxSkillNameRunes {
		return nil, common.NewMessage("Skill name is required and must be within 80 characters")
	}
	content := strings.TrimSpace(in.Content)
	if content == "" || utf8.RuneCountInString(content) > MaxOnDemandSkillRunes {
		return nil, common.NewMessage("Skill content is required and cannot exceed 50,000 characters")
	}
	category, ok := normalizeSkillCategory(in.Category)
	if !ok {
		category = skill.Category
	}
	skill.Name = name
	if avatar := strings.TrimSpace(in.Avatar); avatar != "" {
		skill.Avatar = sanitizeSkillAvatar(avatar)
	}
	if authorAvatar := strings.TrimSpace(in.AuthorAvatar); authorAvatar != "" {
		skill.AuthorAvatar = sanitizeSkillOptionalURL(authorAvatar)
	}
	skill.Category = category
	skill.Description = truncateRunesClean(strings.TrimSpace(in.Description), MaxSkillDescRunes)
	skill.Content = content
	skill.RequiredTools = sanitizeRequiredTools(in.RequiredTools)
	skill.IsPublic = in.IsPublic
	skill.CheckOnly = in.CheckOnly && in.IsPublic
	if in.IsPublic {
		skill.Source = "community"
	} else {
		skill.Source = "user"
	}
	skill.UpdatedAt = time.Now().Unix()

	if err := db.WithContext(ctx).Save(&skill).Error; err != nil {
		return nil, err
	}
	var binding UserSkillBinding
	activeMode := ""
	if err := db.WithContext(ctx).First(&binding, "user_id = ? AND skill_id = ?", userID, skill.ID).Error; err == nil {
		activeMode = binding.Mode
	}
	v := toSkillView(skill, userID, false, activeMode)
	return &v, nil
}

func DeleteUserSkill(ctx context.Context, db *gorm.DB, userID int, skillID string) error {
	if db == nil {
		return errors.New("agentkit database unavailable")
	}
	return db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		res := tx.Where("id = ? AND author_user_id = ?", strings.TrimSpace(skillID), userID).Delete(&WorkspaceSkill{})
		if res.Error != nil {
			return res.Error
		}
		if res.RowsAffected == 0 {
			return common.NewMessage("Skill not found or cannot be deleted")
		}
		return tx.Where("skill_id = ?", strings.TrimSpace(skillID)).Delete(&UserSkillBinding{}).Error
	})
}

type ActivateSkillInput struct {
	Mode                string `json:"mode"` // resident | on_demand
	AutoEnableFreeTools bool   `json:"auto_enable_free_tools"`
}

type ActivateSkillResult struct {
	Activated            bool                 `json:"activated"`
	Mode                 string               `json:"mode"`
	RequiresFreeTools    bool                 `json:"requires_free_tools"`
	RequiresPaidSettings bool                 `json:"requires_paid_settings"`
	MissingFreeTools     []string             `json:"missing_free_tools"`
	MissingPaidTools     []string             `json:"missing_paid_tools"`
	Active               *ActiveSkillsSummary `json:"active,omitempty"`
}

// ActivateUserSkill enforces:
// - 1 full-time resident skill (<= 30,000 runes) + max 30 on-demand skills (<= 50,000 runes)
// - Free vs Paid ($) tool dependency split:
//   - If ANY paid ($) tool is missing or lacks selected models -> returns RequiresPaidSettings=true
//     (NEVER silently enables paid switches in the background!)
//   - If ONLY free tools are missing -> prompts for 1-click enable, or enables them when AutoEnableFreeTools=true
//
// - Instant persistence without requiring a separate Save button (A19).
func ActivateUserSkill(ctx context.Context, db *gorm.DB, userID int, skillID string, in ActivateSkillInput) (*ActivateSkillResult, error) {
	if db == nil {
		return nil, errors.New("agentkit database unavailable")
	}
	mode := strings.TrimSpace(in.Mode)
	if mode != SkillModeResident && mode != SkillModeOnDemand {
		mode = SkillModeOnDemand
	}

	var skill WorkspaceSkill
	if err := db.WithContext(ctx).First(&skill, "id = ? AND status = ?", strings.TrimSpace(skillID), "active").Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, common.NewMessage("Skill not found")
		}
		return nil, err
	}
	if !skill.IsPublic && skill.Source != "official" && skill.AuthorUserID != userID {
		return nil, common.NewMessage("Skill is private")
	}

	// Enforce content rune limits per mode (30,000 resident / 50,000 on-demand).
	runeLen := utf8.RuneCountInString(skill.Content)
	if mode == SkillModeResident && runeLen > MaxResidentSkillRunes {
		return nil, common.NewMessage("Resident skill content cannot exceed 30,000 characters")
	}
	if mode == SkillModeOnDemand && runeLen > MaxOnDemandSkillRunes {
		return nil, common.NewMessage("On-demand skill content cannot exceed 50,000 characters")
	}

	settings, err := GetOrDefaultAdvancedSettings(db, userID)
	if err != nil {
		return nil, err
	}
	missingFree, missingPaid := CheckSkillToolDependencies(skill.RequiredTools, settings)

	// Paid ($) model-billed tools MUST NEVER be auto-enabled silently!
	if len(missingPaid) > 0 {
		return &ActivateSkillResult{
			Activated:            false,
			Mode:                 mode,
			RequiresPaidSettings: true,
			RequiresFreeTools:    len(missingFree) > 0,
			MissingFreeTools:     missingFree,
			MissingPaidTools:     missingPaid,
		}, nil
	}

	if len(missingFree) > 0 {
		if !in.AutoEnableFreeTools {
			return &ActivateSkillResult{
				Activated:         false,
				Mode:              mode,
				RequiresFreeTools: true,
				MissingFreeTools:  missingFree,
				MissingPaidTools:  []string{},
			}, nil
		}
		enableFreeToolsOnSettings(&settings, missingFree)
		if err := SaveAdvancedSettings(db, &settings); err != nil {
			return nil, err
		}
	}

	now := time.Now().Unix()
	err = db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var existing UserSkillBinding
		alreadyBound := tx.First(&existing, "user_id = ? AND skill_id = ?", userID, skill.ID).Error == nil

		if mode == SkillModeResident {
			// Enforce max 1 resident skill by replacing any prior resident binding.
			if err := tx.Where("user_id = ? AND mode = ? AND skill_id <> ?", userID, SkillModeResident, skill.ID).
				Delete(&UserSkillBinding{}).Error; err != nil {
				return err
			}
		} else {
			// Enforce max 30 on-demand skills.
			var onDemandCount int64
			if err := tx.Model(&UserSkillBinding{}).
				Where("user_id = ? AND mode = ? AND skill_id <> ?", userID, SkillModeOnDemand, skill.ID).
				Count(&onDemandCount).Error; err != nil {
				return err
			}
			if onDemandCount >= MaxOnDemandSkills {
				return common.NewMessage("You can activate at most 30 on-demand skills")
			}
		}

		binding := UserSkillBinding{
			UserID:    userID,
			SkillID:   skill.ID,
			Mode:      mode,
			CreatedAt: now,
			UpdatedAt: now,
		}
		if err := tx.Clauses(clause.OnConflict{
			Columns:   []clause.Column{{Name: "user_id"}, {Name: "skill_id"}},
			DoUpdates: clause.AssignmentColumns([]string{"mode", "updated_at"}),
		}).Create(&binding).Error; err != nil {
			return err
		}
		if !alreadyBound {
			_ = tx.Model(&WorkspaceSkill{}).Where("id = ?", skill.ID).
				UpdateColumn("install_count", gorm.Expr("install_count + 1")).Error
		}
		return nil
	})
	if err != nil {
		return nil, err
	}

	active, err := GetActiveSkillsForUser(ctx, db, userID)
	if err != nil {
		return nil, err
	}
	return &ActivateSkillResult{
		Activated:        true,
		Mode:             mode,
		MissingFreeTools: []string{},
		MissingPaidTools: []string{},
		Active:           active,
	}, nil
}

func DeactivateUserSkill(ctx context.Context, db *gorm.DB, userID int, skillID string) (*ActiveSkillsSummary, error) {
	if db == nil {
		return nil, errors.New("agentkit database unavailable")
	}
	if err := db.WithContext(ctx).
		Where("user_id = ? AND skill_id = ?", userID, strings.TrimSpace(skillID)).
		Delete(&UserSkillBinding{}).Error; err != nil {
		return nil, err
	}
	return GetActiveSkillsForUser(ctx, db, userID)
}

// InstallUserSkill copies a public (or official) non-check_only skill into the caller's
// private skill library and atomically increments the source skill's install_count (W-08).
func InstallUserSkill(ctx context.Context, db *gorm.DB, userID int, authorName, skillID string) (*SkillView, error) {
	if db == nil {
		return nil, errors.New("agentkit database unavailable")
	}
	if userID <= 0 {
		return nil, fmt.Errorf("%w: %w", ErrSkillForbidden, common.NewMessage("Unauthorized"))
	}
	trimmedID := strings.TrimSpace(skillID)
	if trimmedID == "" {
		return nil, fmt.Errorf("%w: %w", ErrSkillNotFound, common.NewMessage("Skill not found"))
	}

	var src WorkspaceSkill
	if err := db.WithContext(ctx).First(&src, "id = ? AND status = ?", trimmedID, "active").Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, fmt.Errorf("%w: %w", ErrSkillNotFound, common.NewMessage("Skill not found"))
		}
		return nil, err
	}
	if !src.IsPublic && src.Source != "official" {
		return nil, fmt.Errorf("%w: %w", ErrSkillForbidden, common.NewMessage("Skill is private and cannot be installed"))
	}
	if src.CheckOnly {
		return nil, fmt.Errorf("%w: %w", ErrSkillForbidden, common.NewMessage("This skill is check-only and cannot be copied or installed"))
	}

	category, ok := normalizeSkillCategory(src.Category)
	if !ok {
		category = "writing"
	}
	now := time.Now().Unix()
	copied := WorkspaceSkill{
		ID:            "skl_" + strings.ReplaceAll(common.GetUUID(), "-", ""),
		AuthorUserID:  userID,
		AuthorName:    strings.TrimSpace(authorName),
		Source:        "user",
		Category:      category,
		Name:          truncateRunesClean(strings.TrimSpace(src.Name), MaxSkillNameRunes),
		Avatar:        sanitizeSkillAvatar(src.Avatar),
		Description:   truncateRunesClean(strings.TrimSpace(src.Description), MaxSkillDescRunes),
		Content:       src.Content,
		RequiredTools: sanitizeRequiredTools(src.RequiredTools),
		IsPublic:      false,
		CheckOnly:     false,
		InstallCount:  0,
		UseCount:      0,
		Score:         0,
		Status:        "active",
		CreatedAt:     now,
		UpdatedAt:     now,
	}

	err := db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := tx.Create(&copied).Error; err != nil {
			return err
		}
		return tx.Model(&WorkspaceSkill{}).
			Where("id = ?", src.ID).
			UpdateColumn("install_count", gorm.Expr("install_count + 1")).Error
	})
	if err != nil {
		return nil, err
	}
	view := toSkillView(copied, userID, false, "")
	return &view, nil
}

// IncrementSkillUseCount best-effort increments a skill's execution usage counter.
func IncrementSkillUseCount(ctx context.Context, db *gorm.DB, skillID string) {
	if db == nil || strings.TrimSpace(skillID) == "" {
		return
	}
	_ = db.WithContext(ctx).Model(&WorkspaceSkill{}).
		Where("id = ?", strings.TrimSpace(skillID)).
		UpdateColumn("use_count", gorm.Expr("use_count + 1")).Error
}

// ParseSkillImportText parses Markdown (with optional YAML front-matter) or plain text
// skill imports and safely truncates over-limit payloads with a clear truncation flag (A19).
type SkillImportParsed struct {
	Name          string   `json:"name"`
	Description   string   `json:"description"`
	Category      string   `json:"category"`
	Avatar        string   `json:"avatar"`
	RequiredTools []string `json:"required_tools"`
	Content       string   `json:"content"`
	Truncated     bool     `json:"truncated"`
	OriginalRunes int      `json:"original_runes"`
	MaxRunes      int      `json:"max_runes"`
}

func ParseSkillImportText(filename, rawText, targetMode string) SkillImportParsed {
	maxRunes := MaxOnDemandSkillRunes
	if targetMode == SkillModeResident {
		maxRunes = MaxResidentSkillRunes
	}
	res := SkillImportParsed{
		MaxRunes:      maxRunes,
		RequiredTools: []string{},
	}
	normalized := strings.ReplaceAll(rawText, "\r\n", "\n")
	body := normalized

	// Parse optional YAML front-matter delimited by `---`
	if strings.HasPrefix(strings.TrimSpace(normalized), "---\n") {
		trimmed := strings.TrimSpace(normalized)
		rest := trimmed[4:]
		if endIdx := strings.Index(rest, "\n---"); endIdx >= 0 {
			fm := rest[:endIdx]
			body = strings.TrimSpace(rest[endIdx+4:])
			for _, line := range strings.Split(fm, "\n") {
				key, val, ok := strings.Cut(line, ":")
				if !ok {
					continue
				}
				k := strings.ToLower(strings.TrimSpace(key))
				v := strings.Trim(strings.TrimSpace(val), `"'`)
				switch k {
				case "name", "title":
					res.Name = truncateRunesClean(v, MaxSkillNameRunes)
				case "description", "desc":
					res.Description = truncateRunesClean(v, MaxSkillDescRunes)
				case "category":
					if slices.Contains(AllowedSkillCategories, v) || legacySkillCategoryAliases[v] != "" {
						res.Category = v
					}
				case "avatar", "icon":
					res.Avatar = sanitizeSkillAvatar(v)
				case "required_tools", "tools":
					cleaned := strings.Trim(v, "[]")
					parts := strings.Split(cleaned, ",")
					res.RequiredTools = []string(sanitizeRequiredTools(parts))
				}
			}
		}
	}

	if res.Name == "" && filename != "" {
		base := filename
		if idx := strings.LastIndexAny(base, `/\`); idx >= 0 {
			base = base[idx+1:]
		}
		base = strings.TrimSuffix(base, ".md")
		base = strings.TrimSuffix(base, ".txt")
		res.Name = truncateRunesClean(strings.TrimSpace(base), MaxSkillNameRunes)
	}

	body = strings.TrimSpace(body)
	res.OriginalRunes = utf8.RuneCountInString(body)
	if res.OriginalRunes > maxRunes {
		res.Content = truncateRunesClean(body, maxRunes)
		res.Truncated = true
	} else {
		res.Content = body
	}
	return res
}

func CreateSkillReport(ctx context.Context, db *gorm.DB, userID int, skillID, reason, detail string) (*SkillReport, error) {
	if db == nil {
		return nil, errors.New("agentkit database unavailable")
	}
	var skill WorkspaceSkill
	if err := db.WithContext(ctx).First(&skill, "id = ?", strings.TrimSpace(skillID)).Error; err != nil {
		return nil, common.NewMessage("Skill not found")
	}
	reason = strings.TrimSpace(reason)
	if reason == "" {
		return nil, common.NewMessage("Report reason is required")
	}
	report := &SkillReport{
		SkillID:        skill.ID,
		ReporterUserID: userID,
		Reason:         truncateRunesClean(reason, 64),
		Detail:         truncateRunesClean(strings.TrimSpace(detail), 1000),
		Status:         "pending",
		CreatedAt:      time.Now().Unix(),
	}
	if err := db.WithContext(ctx).Create(report).Error; err != nil {
		return nil, err
	}
	return report, nil
}

type SkillReportAdminView struct {
	SkillReport
	SkillName   string `json:"skill_name"`
	SkillStatus string `json:"skill_status"`
}

func AdminListSkillReports(ctx context.Context, db *gorm.DB, statusFilter string) ([]SkillReportAdminView, error) {
	if db == nil {
		return nil, errors.New("agentkit database unavailable")
	}
	q := db.WithContext(ctx).Model(&SkillReport{})
	if st := strings.TrimSpace(statusFilter); st != "" && st != "all" {
		q = q.Where("status = ?", st)
	}
	var reports []SkillReport
	if err := q.Order("created_at desc, id desc").Limit(200).Find(&reports).Error; err != nil {
		return nil, err
	}
	skillIDs := make([]string, 0, len(reports))
	for _, r := range reports {
		skillIDs = append(skillIDs, r.SkillID)
	}
	skillMap := map[string]WorkspaceSkill{}
	if len(skillIDs) > 0 {
		var skills []WorkspaceSkill
		_ = db.WithContext(ctx).Where("id IN ?", skillIDs).Find(&skills).Error
		for _, s := range skills {
			skillMap[s.ID] = s
		}
	}
	out := make([]SkillReportAdminView, 0, len(reports))
	for _, r := range reports {
		sk := skillMap[r.SkillID]
		out = append(out, SkillReportAdminView{
			SkillReport: r,
			SkillName:   sk.Name,
			SkillStatus: sk.Status,
		})
	}
	return out, nil
}

func AdminReviewSkillReport(ctx context.Context, db *gorm.DB, adminID int, reportID int64, status, adminNote string, hideSkill bool) (*SkillReport, error) {
	if db == nil {
		return nil, errors.New("agentkit database unavailable")
	}
	status = strings.TrimSpace(status)
	if status != "resolved" && status != "dismissed" && status != "pending" {
		return nil, common.NewMessage("Invalid report review status")
	}
	var rep SkillReport
	if err := db.WithContext(ctx).First(&rep, "id = ?", reportID).Error; err != nil {
		return nil, common.NewMessage("Skill report not found")
	}
	now := time.Now().Unix()
	err := db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		rep.Status = status
		rep.AdminNote = truncateRunesClean(strings.TrimSpace(adminNote), 1000)
		rep.ReviewedBy = adminID
		rep.ReviewedAt = now
		if err := tx.Save(&rep).Error; err != nil {
			return err
		}
		if hideSkill {
			if err := tx.Model(&WorkspaceSkill{}).Where("id = ?", rep.SkillID).Update("status", "hidden").Error; err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return &rep, nil
}

// PolishSkillContent calls the real gateway chat relay executor to polish a skill's prompt text
// (billed cleanly through gateway Relay!) and returns both original & polished copy for 1-click Undo (A19).
type PolishSkillResult struct {
	OriginalContent string `json:"original_content"`
	PolishedContent string `json:"polished_content"`
	ModelName       string `json:"model_name"`
	PromptTokens    int    `json:"prompt_tokens"`
	CompletionToken int    `json:"completion_tokens"`
	TotalTokens     int    `json:"total_tokens"`
	QuotaCost       int64  `json:"quota_cost"`
}

func PolishSkillContent(ctx context.Context, db *gorm.DB, userID int, modelName, rawContent, targetMode string) (*PolishSkillResult, error) {
	content := strings.TrimSpace(rawContent)
	if content == "" {
		return nil, common.NewMessage("Skill content is required for AI polish")
	}
	maxRunes := MaxOnDemandSkillRunes
	if targetMode == SkillModeResident {
		maxRunes = MaxResidentSkillRunes
	}
	if utf8.RuneCountInString(content) > maxRunes {
		return nil, common.NewMessage(fmt.Sprintf("Skill content exceeds %d characters", maxRunes))
	}

	relayFn := getToolChatRelayExecutor()
	if relayFn == nil {
		return nil, common.NewMessage("Gateway chat model relay is unavailable")
	}
	modelName = strings.TrimSpace(modelName)
	if modelName == "" {
		return nil, common.NewMessage("Chat model is required for AI polish")
	}

	routing, err := workspace.ResolveUserModelRouting(ctx, db, userID, modelName)
	if err != nil {
		return nil, err
	}

	payload, err := common.Marshal(map[string]any{
		"model":  modelName,
		"stream": false,
		"messages": []map[string]any{
			{
				"role":    "system",
				"content": "You are an expert prompt architect. Polish and structure the user's AI Skill instruction for clarity, precision, role definition, workflow steps, and output constraints while preserving the user's original language and core intent. Return ONLY the polished skill prompt text with no extra commentary.",
			},
			{
				"role":    "user",
				"content": content,
			},
		},
	})
	if err != nil {
		return nil, err
	}

	var buf strings.Builder
	res, err := relayFn(ctx, InternalToolChatRelayRequest{
		UserID:           userID,
		ModelName:        modelName,
		RoutingStrategy:  routing.Strategy,
		ManualChannelID:  routing.ManualChannelID,
		ParticipatingIDs: routing.ParticipatingChannels,
		OrderedGroups:    routing.OrderedCandidateGroups,
		PayloadJSON:      payload,
		OnRawSSELine: func(rawLine []byte) error {
			var parsed openAIToolStreamChunk
			if common.Unmarshal(rawLine, &parsed) == nil {
				for _, ch := range parsed.Choices {
					if ch.Message.Content != "" {
						buf.WriteString(ch.Message.Content)
					} else if ch.Delta.Content != "" {
						buf.WriteString(ch.Delta.Content)
					}
				}
			}
			return nil
		},
	})
	if err != nil {
		return nil, err
	}
	polished := strings.TrimSpace(buf.String())
	if polished == "" {
		polished = content
	}
	if utf8.RuneCountInString(polished) > maxRunes {
		polished = truncateRunesClean(polished, maxRunes)
	}
	out := &PolishSkillResult{
		OriginalContent: content,
		PolishedContent: polished,
		ModelName:       modelName,
	}
	if res != nil {
		out.PromptTokens = res.PromptTokens
		out.CompletionToken = res.CompletionTokens
		out.TotalTokens = res.TotalTokens
		out.QuotaCost = res.QuotaCost
	}
	return out, nil
}

// ============================================================================
// Admin Official Skills CRUD (A4 <-> A19)
// ============================================================================

type AdminUpsertSkillInput struct {
	Name              string   `json:"name"`
	Avatar            string   `json:"avatar"`
	AuthorAvatar      string   `json:"author_avatar"`
	Category          string   `json:"category"`
	Description       string   `json:"description"`
	Content           string   `json:"content"`
	RequiredTools     []string `json:"required_tools"`
	AuthorName        string   `json:"author_name"`
	Source            string   `json:"source"`
	IsPublic          *bool    `json:"is_public"`
	CheckOnly         *bool    `json:"check_only"`
	RecommendResident *bool    `json:"recommend_resident"`
	Status            string   `json:"status"` // active | hidden
	Score             *float64 `json:"score"`
}

type AdminBatchSkillsInput struct {
	IDs               []string `json:"ids"`
	Status            string   `json:"status"` // optional: active | hidden
	CheckOnly         *bool    `json:"check_only"`
	RecommendResident *bool    `json:"recommend_resident"`
}

func AdminListSkills(ctx context.Context, db *gorm.DB, sourceFilter, query string) ([]SkillView, error) {
	if db == nil {
		return nil, errors.New("agentkit database unavailable")
	}
	q := db.WithContext(ctx).Model(&WorkspaceSkill{})
	switch strings.TrimSpace(strings.ToLower(sourceFilter)) {
	case "official", "community", "user":
		q = q.Where("source = ?", strings.TrimSpace(strings.ToLower(sourceFilter)))
	}
	if kw := strings.TrimSpace(query); kw != "" {
		like := "%" + kw + "%"
		q = q.Where("name LIKE ? OR description LIKE ? OR author_name LIKE ?", like, like, like)
	}
	var rows []WorkspaceSkill
	if err := q.Order("source asc, score desc, updated_at desc, id asc").Limit(300).Find(&rows).Error; err != nil {
		return nil, err
	}
	out := make([]SkillView, 0, len(rows))
	for _, r := range rows {
		out = append(out, toSkillView(r, 0, true, ""))
	}
	return out, nil
}

func AdminCreateOfficialSkill(ctx context.Context, db *gorm.DB, adminID int, in AdminUpsertSkillInput) (*SkillView, error) {
	if db == nil {
		return nil, errors.New("agentkit database unavailable")
	}
	name := strings.TrimSpace(in.Name)
	if name == "" || utf8.RuneCountInString(name) > MaxSkillNameRunes {
		return nil, common.NewMessage("Skill name is required and must be within 80 characters")
	}
	content := strings.TrimSpace(in.Content)
	if content == "" || utf8.RuneCountInString(content) > MaxOnDemandSkillRunes {
		return nil, common.NewMessage("Skill content is required and cannot exceed 50,000 characters")
	}
	category, ok := normalizeSkillCategory(in.Category)
	if !ok {
		category = "writing"
	}
	avatar := sanitizeSkillAvatar(in.Avatar)
	authorName := strings.TrimSpace(in.AuthorName)
	if authorName == "" {
		authorName = "魔丸官方"
	}
	status := strings.TrimSpace(strings.ToLower(in.Status))
	if status != "hidden" {
		status = "active"
	}
	isPublic := true
	if in.IsPublic != nil {
		isPublic = *in.IsPublic
	}
	checkOnly := isPublic
	if in.CheckOnly != nil {
		checkOnly = *in.CheckOnly && isPublic
	}
	recommendResident := false
	if in.RecommendResident != nil {
		recommendResident = *in.RecommendResident
	}
	score := 90.0
	if in.Score != nil && !math.IsNaN(*in.Score) && !math.IsInf(*in.Score, 0) && *in.Score >= 0 && *in.Score <= 1000 {
		score = *in.Score
	}

	now := time.Now().Unix()
	skill := WorkspaceSkill{
		ID:                "skill_official_" + strings.ReplaceAll(common.GetUUID(), "-", "")[:16],
		AuthorUserID:      0,
		AuthorName:        truncateRunesClean(authorName, 120),
		AuthorAvatar:      sanitizeSkillOptionalURL(in.AuthorAvatar),
		Source:            "official",
		Category:          category,
		Name:              name,
		Avatar:            avatar,
		Description:       truncateRunesClean(strings.TrimSpace(in.Description), MaxSkillDescRunes),
		Content:           content,
		RequiredTools:     sanitizeRequiredTools(in.RequiredTools),
		IsPublic:          isPublic,
		CheckOnly:         checkOnly,
		RecommendResident: recommendResident,
		Score:             score,
		Status:            status,
		CreatedAt:         now,
		UpdatedAt:         now,
	}
	if err := db.WithContext(ctx).Create(&skill).Error; err != nil {
		return nil, err
	}
	v := toSkillView(skill, adminID, true, "")
	return &v, nil
}

func AdminUpdateSkill(ctx context.Context, db *gorm.DB, skillID string, in AdminUpsertSkillInput) (*SkillView, error) {
	if db == nil {
		return nil, errors.New("agentkit database unavailable")
	}
	var skill WorkspaceSkill
	if err := db.WithContext(ctx).First(&skill, "id = ?", strings.TrimSpace(skillID)).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, common.NewMessage("Skill not found")
		}
		return nil, err
	}
	name := strings.TrimSpace(in.Name)
	if name == "" || utf8.RuneCountInString(name) > MaxSkillNameRunes {
		return nil, common.NewMessage("Skill name is required and must be within 80 characters")
	}
	content := strings.TrimSpace(in.Content)
	if content == "" || utf8.RuneCountInString(content) > MaxOnDemandSkillRunes {
		return nil, common.NewMessage("Skill content is required and cannot exceed 50,000 characters")
	}
	category, ok := normalizeSkillCategory(in.Category)
	if !ok {
		category = skill.Category
	}
	skill.Name = name
	if avatar := strings.TrimSpace(in.Avatar); avatar != "" {
		skill.Avatar = sanitizeSkillAvatar(avatar)
	}
	if author := strings.TrimSpace(in.AuthorName); author != "" {
		skill.AuthorName = truncateRunesClean(author, 120)
	}
	if authorAvatar := strings.TrimSpace(in.AuthorAvatar); authorAvatar != "" {
		skill.AuthorAvatar = sanitizeSkillOptionalURL(authorAvatar)
	}
	skill.Category = category
	skill.Description = truncateRunesClean(strings.TrimSpace(in.Description), MaxSkillDescRunes)
	skill.Content = content
	skill.RequiredTools = sanitizeRequiredTools(in.RequiredTools)
	if in.IsPublic != nil {
		skill.IsPublic = *in.IsPublic
	}
	if in.CheckOnly != nil {
		skill.CheckOnly = *in.CheckOnly && skill.IsPublic
	}
	if in.RecommendResident != nil {
		skill.RecommendResident = *in.RecommendResident
	}
	if st := strings.TrimSpace(strings.ToLower(in.Status)); st == "active" || st == "hidden" {
		skill.Status = st
	}
	if in.Score != nil && !math.IsNaN(*in.Score) && !math.IsInf(*in.Score, 0) && *in.Score >= 0 && *in.Score <= 1000 {
		skill.Score = *in.Score
	}
	skill.UpdatedAt = time.Now().Unix()
	if err := db.WithContext(ctx).Save(&skill).Error; err != nil {
		return nil, err
	}
	v := toSkillView(skill, 0, true, "")
	return &v, nil
}

func AdminDeleteSkill(ctx context.Context, db *gorm.DB, skillID string) error {
	if db == nil {
		return errors.New("agentkit database unavailable")
	}
	trimmedID := strings.TrimSpace(skillID)
	return db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		res := tx.Where("id = ?", trimmedID).Delete(&WorkspaceSkill{})
		if res.Error != nil {
			return res.Error
		}
		if res.RowsAffected == 0 {
			return common.NewMessage("Skill not found")
		}
		if err := tx.Where("skill_id = ?", trimmedID).Delete(&UserSkillBinding{}).Error; err != nil {
			return err
		}
		return tx.Where("skill_id = ?", trimmedID).Delete(&SkillReport{}).Error
	})
}

func AdminBatchUpdateSkills(ctx context.Context, db *gorm.DB, in AdminBatchSkillsInput) (int64, error) {
	if db == nil {
		return 0, errors.New("agentkit database unavailable")
	}
	cleaned := make([]string, 0, len(in.IDs))
	seen := make(map[string]bool, len(in.IDs))
	for _, raw := range in.IDs {
		id := strings.TrimSpace(raw)
		if id == "" || seen[id] {
			continue
		}
		seen[id] = true
		cleaned = append(cleaned, id)
	}
	if len(cleaned) == 0 || len(cleaned) > MaxSkillBatchIDs {
		return 0, common.NewMessage("Please select between 1 and 200 skills")
	}
	updates := map[string]any{}
	if st := strings.TrimSpace(strings.ToLower(in.Status)); st != "" {
		if st != "active" && st != "hidden" {
			return 0, common.NewMessage("Invalid skill status")
		}
		updates["status"] = st
	}
	if in.CheckOnly != nil {
		updates["check_only"] = *in.CheckOnly
	}
	if in.RecommendResident != nil {
		updates["recommend_resident"] = *in.RecommendResident
	}
	if len(updates) == 0 {
		return 0, common.NewMessage("No batch update action specified")
	}
	updates["updated_at"] = time.Now().Unix()
	res := db.WithContext(ctx).
		Model(&WorkspaceSkill{}).
		Where("id IN ?", cleaned).
		Updates(updates)
	if res.Error != nil {
		return 0, res.Error
	}
	return res.RowsAffected, nil
}
