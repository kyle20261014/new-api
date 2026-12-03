package studios

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"unicode/utf8"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/internal/mowan/workspace"
	"github.com/QuantumNous/new-api/middleware"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

const (
	MaxExpertNameRunes        = 60
	MaxExpertDescriptionRunes = 300
	MaxExpertPromptRunes      = 20000
	MaxExpertIdeaRunes        = 4000
	MaxExpertFollowUpRunes    = 2000
	MaxExpertRefImages        = 16
	MaxExpertAssetURLRunes    = 512
	MaxExpertTags             = 8
	MaxExpertTagRunes         = 20
	MaxExpertRefNoteRunes     = 300
	MaxBatchOperationIDs      = 200
)

type PromptExpertInput struct {
	Kind              string   `json:"kind"` // image | video
	Name              string   `json:"name"`
	Description       string   `json:"description"`
	Category          string   `json:"category"`
	CoverURL          string   `json:"cover_url"`
	AvatarURL         string   `json:"avatar_url"`
	Tags              []string `json:"tags"`
	RefNote           string   `json:"ref_note"`
	SystemPrompt      string   `json:"system_prompt"`
	RequiresRef       bool     `json:"requires_ref"`
	MinRefImages      int      `json:"min_ref_images"`
	MaxRefImages      int      `json:"max_ref_images"`
	RequiredSlots     []string `json:"required_slots"`
	SupportsCameraRec bool     `json:"supports_camera_rec"`
	SortOrder         int      `json:"sort_order"`
	Enabled           *bool    `json:"enabled"`
}

type OptimizeExpertPromptRequest struct {
	Kind            string `json:"kind"` // image | video
	Name            string `json:"name"`
	Description     string `json:"description"`
	SystemPrompt    string `json:"system_prompt"`
	ModelName       string `json:"model_name"`
	RoutingStrategy string `json:"routing_strategy"`
}

type OptimizeExpertPromptResponse struct {
	OriginalPrompt  string `json:"original_prompt"`
	OptimizedPrompt string `json:"optimized_prompt"`
	ModelName       string `json:"model_name"`
	QuotaCost       int64  `json:"quota_cost"`
}

func sanitizeExpertAssetURL(raw string, allowEmoji bool) string {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return ""
	}
	lower := strings.ToLower(trimmed)
	if strings.HasPrefix(lower, "javascript:") || strings.HasPrefix(lower, "vbscript:") || strings.HasPrefix(lower, "data:") {
		return ""
	}
	if strings.HasPrefix(trimmed, "/") || strings.HasPrefix(lower, "http://") || strings.HasPrefix(lower, "https://") {
		return workspace.NormalizeCatalogAssetURL(trimmed, MaxExpertAssetURLRunes)
	}
	if allowEmoji {
		runes := []rune(trimmed)
		if len(runes) > 16 {
			return string(runes[:16])
		}
		return trimmed
	}
	return ""
}

func sanitizeExpertTags(tags []string) workspace.JSONStringSlice {
	out := make(workspace.JSONStringSlice, 0, min(len(tags), MaxExpertTags))
	seen := make(map[string]bool, len(tags))
	for _, raw := range tags {
		tag := strings.TrimSpace(raw)
		if tag == "" {
			continue
		}
		runes := []rune(tag)
		if len(runes) > MaxExpertTagRunes {
			tag = string(runes[:MaxExpertTagRunes])
		}
		if seen[tag] {
			continue
		}
		seen[tag] = true
		out = append(out, tag)
		if len(out) >= MaxExpertTags {
			break
		}
	}
	return out
}

func signExpertMediaURLs(e *PromptExpert, viewerUserID int) {
	if e == nil {
		return
	}
	if e.RequiredSlots == nil {
		e.RequiredSlots = workspace.JSONStringSlice{}
	}
	if e.Tags == nil {
		e.Tags = workspace.JSONStringSlice{}
	}
	if viewerUserID > 0 {
		if strings.HasPrefix(e.CoverURL, "/api/mowan/workspace/uploads/") {
			e.CoverURL = middleware.SignWorkspaceMediaURL(e.CoverURL, viewerUserID)
		}
		if strings.HasPrefix(e.AvatarURL, "/api/mowan/workspace/uploads/") {
			e.AvatarURL = middleware.SignWorkspaceMediaURL(e.AvatarURL, viewerUserID)
		}
	}
}

type GenerateExpertPromptRequest struct {
	Kind                string           `json:"kind"` // image | video
	ExpertID            string           `json:"expert_id"`
	Idea                string           `json:"idea"`
	PreviousPrompt      string           `json:"previous_prompt"`
	FollowUpInstruction string           `json:"follow_up_instruction"`
	ModelName           string           `json:"model_name"`
	RoutingStrategy     string           `json:"routing_strategy"`
	ReferenceAssets     []StudioRefAsset `json:"reference_assets"`
	TargetDurationSec   int              `json:"target_duration_sec"`
	RecommendCamera     bool             `json:"recommend_camera"`
}

type GenerateExpertPromptResponse struct {
	ID                 string              `json:"id"`
	Prompt             string              `json:"prompt"`
	RecommendedCameras []string            `json:"recommended_cameras"`
	QuotaCost          int64               `json:"quota_cost"`
	ModelName          string              `json:"model_name"`
	HistoryItem        PromptExpertHistory `json:"history_item"`
}

func validateExpertInput(in *PromptExpertInput) error {
	in.Kind = strings.TrimSpace(strings.ToLower(in.Kind))
	if in.Kind != "image" && in.Kind != "video" {
		return common.NewMessage("Expert kind must be image or video")
	}
	in.Name = strings.TrimSpace(in.Name)
	if in.Name == "" || utf8.RuneCountInString(in.Name) > MaxExpertNameRunes {
		return common.NewMessage("Expert name is required and must be within 60 characters")
	}
	in.Description = strings.TrimSpace(in.Description)
	if utf8.RuneCountInString(in.Description) > MaxExpertDescriptionRunes {
		return common.NewMessage("Expert description must be within 300 characters")
	}
	in.Category = strings.TrimSpace(in.Category)
	if utf8.RuneCountInString(in.Category) > 40 {
		return common.NewMessage("Expert category must be within 40 characters")
	}
	in.SystemPrompt = strings.TrimSpace(in.SystemPrompt)
	if in.SystemPrompt == "" || utf8.RuneCountInString(in.SystemPrompt) > MaxExpertPromptRunes {
		return common.NewMessage("Expert system prompt is required and must be within 20000 characters")
	}
	in.CoverURL = sanitizeExpertAssetURL(in.CoverURL, false)
	in.AvatarURL = sanitizeExpertAssetURL(in.AvatarURL, true)
	in.Tags = []string(sanitizeExpertTags(in.Tags))
	in.RefNote = strings.TrimSpace(in.RefNote)
	if utf8.RuneCountInString(in.RefNote) > MaxExpertRefNoteRunes {
		return common.NewMessage("Reference note must be within 300 characters")
	}
	if in.MinRefImages < 0 || in.MinRefImages > MaxExpertRefImages {
		return common.NewMessage("Minimum reference images must be between 0 and 16")
	}
	if in.MaxRefImages < 0 || in.MaxRefImages > MaxExpertRefImages {
		return common.NewMessage("Maximum reference images must be between 0 and 16")
	}
	if in.MaxRefImages > 0 && in.MinRefImages > in.MaxRefImages {
		return common.NewMessage("Maximum reference images cannot be less than minimum reference images")
	}
	if in.MinRefImages > 0 || len(in.RequiredSlots) > 0 {
		in.RequiresRef = true
	}
	return nil
}

// ValidateExpertReferences enforces the Missing-Reference Guard for both Image & Video Expert Studios.
func ValidateExpertReferences(expert *PromptExpert, refs []StudioRefAsset) error {
	if expert == nil {
		return common.NewMessage("Prompt expert not found")
	}
	maxAllowed := MaxExpertRefImages
	if expert.MaxRefImages > 0 && expert.MaxRefImages < maxAllowed {
		maxAllowed = expert.MaxRefImages
	}
	if len(refs) > maxAllowed {
		return common.NewMessage("Selected expert allows at most {{max}} reference asset(s)", map[string]any{
			"max": maxAllowed,
		})
	}
	if !expert.RequiresRef && expert.MinRefImages <= 0 && len(expert.RequiredSlots) == 0 {
		return nil
	}
	minRequired := expert.MinRefImages
	if minRequired < 1 {
		minRequired = 1
	}
	if len(refs) < minRequired {
		return common.NewMessage("Selected expert requires at least {{min}} reference asset(s); please attach references first", map[string]any{
			"min": minRequired,
		})
	}
	// Check named slot satisfaction when required slots are declared (e.g., firstFrame + lastFrame).
	if len(expert.RequiredSlots) > 1 {
		slotCounts := map[string]int{}
		for _, r := range refs {
			slotCounts[strings.TrimSpace(r.Slot)]++
		}
		allNamedPresent := true
		for _, reqSlot := range expert.RequiredSlots {
			if slotCounts[reqSlot] == 0 {
				allNamedPresent = false
				break
			}
		}
		if !allNamedPresent && len(refs) < len(expert.RequiredSlots) {
			return common.NewMessage("Selected expert requires all required reference slots to be provided")
		}
	}
	return nil
}

// ListPromptExperts returns official enabled experts + the current user's custom experts.
func ListPromptExperts(ctx context.Context, db *gorm.DB, userID int, kind, scope string) ([]PromptExpert, error) {
	if db == nil {
		return nil, errors.New("studios database unavailable")
	}
	q := db.WithContext(ctx).Model(&PromptExpert{}).Where("enabled = ?", true)
	kind = strings.TrimSpace(strings.ToLower(kind))
	if kind == "image" || kind == "video" {
		q = q.Where("kind = ?", kind)
	}
	scope = strings.TrimSpace(strings.ToLower(scope))
	switch scope {
	case "official":
		q = q.Where("scope = ?", "official")
	case "user", "mine":
		q = q.Where("scope = ? AND user_id = ?", "user", userID)
	default:
		q = q.Where("(scope = ? OR (scope = ? AND user_id = ?))", "official", "user", userID)
	}
	var items []PromptExpert
	if err := q.Order("scope asc, sort_order asc, created_at desc").Find(&items).Error; err != nil {
		return nil, err
	}
	for i := range items {
		signExpertMediaURLs(&items[i], userID)
	}
	return items, nil
}

func CreateUserPromptExpert(ctx context.Context, db *gorm.DB, userID int, in PromptExpertInput) (*PromptExpert, error) {
	if err := validateExpertInput(&in); err != nil {
		return nil, err
	}
	row := &PromptExpert{
		ID:                "exp_usr_" + strings.ReplaceAll(common.GetUUID(), "-", "")[:16],
		Kind:              in.Kind,
		Scope:             "user",
		UserID:            userID,
		Name:              in.Name,
		Description:       in.Description,
		Category:          in.Category,
		CoverURL:          in.CoverURL,
		AvatarURL:         in.AvatarURL,
		Tags:              workspace.JSONStringSlice(in.Tags),
		RefNote:           in.RefNote,
		SystemPrompt:      in.SystemPrompt,
		RequiresRef:       in.RequiresRef,
		MinRefImages:      in.MinRefImages,
		MaxRefImages:      in.MaxRefImages,
		RequiredSlots:     workspace.JSONStringSlice(in.RequiredSlots),
		SupportsCameraRec: in.SupportsCameraRec || in.Kind == "video",
		SortOrder:         100,
		Enabled:           true,
	}
	if err := db.WithContext(ctx).Create(row).Error; err != nil {
		return nil, err
	}
	signExpertMediaURLs(row, userID)
	return row, nil
}

func UpdateUserPromptExpert(ctx context.Context, db *gorm.DB, userID int, expertID string, in PromptExpertInput) (*PromptExpert, error) {
	if err := validateExpertInput(&in); err != nil {
		return nil, err
	}
	var existing PromptExpert
	if err := db.WithContext(ctx).First(&existing, "id = ? AND scope = ? AND user_id = ?", expertID, "user", userID).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, common.NewMessage("Custom prompt expert not found")
		}
		return nil, err
	}
	existing.Kind = in.Kind
	existing.Name = in.Name
	existing.Description = in.Description
	existing.Category = in.Category
	existing.CoverURL = in.CoverURL
	existing.AvatarURL = in.AvatarURL
	existing.Tags = workspace.JSONStringSlice(in.Tags)
	existing.RefNote = in.RefNote
	existing.SystemPrompt = in.SystemPrompt
	existing.RequiresRef = in.RequiresRef
	existing.MinRefImages = in.MinRefImages
	existing.MaxRefImages = in.MaxRefImages
	existing.RequiredSlots = workspace.JSONStringSlice(in.RequiredSlots)
	existing.SupportsCameraRec = in.SupportsCameraRec || in.Kind == "video"
	if err := db.WithContext(ctx).Save(&existing).Error; err != nil {
		return nil, err
	}
	signExpertMediaURLs(&existing, userID)
	return &existing, nil
}

func DeleteUserPromptExpert(ctx context.Context, db *gorm.DB, userID int, expertID string) error {
	res := db.WithContext(ctx).Where("id = ? AND scope = ? AND user_id = ?", expertID, "user", userID).Delete(&PromptExpert{})
	if res.Error != nil {
		return res.Error
	}
	if res.RowsAffected == 0 {
		return common.NewMessage("Custom prompt expert not found")
	}
	return nil
}

func parseRecommendedCameras(text string) (cleanPrompt string, cameras []string) {
	cleanPrompt = strings.TrimSpace(text)
	cameras = []string{}
	lines := strings.Split(cleanPrompt, "\n")
	kept := make([]string, 0, len(lines))
	for _, line := range lines {
		trimmed := strings.TrimSpace(line)
		upper := strings.ToUpper(trimmed)
		if strings.HasPrefix(upper, "RECOMMENDED_CAMERAS:") || strings.HasPrefix(trimmed, "推荐运镜:") || strings.HasPrefix(trimmed, "推荐运镜：") {
			raw := trimmed
			if idx := strings.IndexAny(raw, ":："); idx >= 0 {
				raw = raw[idx+1:]
			}
			for _, tok := range strings.FieldsFunc(raw, func(r rune) bool {
				return r == ',' || r == '，' || r == ';' || r == '、' || r == '|'
			}) {
				key := strings.TrimSpace(strings.ToLower(tok))
				if slices.Contains(ValidCameraPresetKeys, key) && !slices.Contains(cameras, key) {
					if key == "fixed" {
						cameras = []string{"fixed"}
						break
					}
					if len(cameras) < MaxCameraSelections {
						cameras = append(cameras, key)
					}
				}
			}
			continue
		}
		kept = append(kept, line)
	}
	cleanPrompt = strings.TrimSpace(strings.Join(kept, "\n"))
	return cleanPrompt, cameras
}

// GenerateExpertPrompt invokes the real gateway-billed text completion executor using the
// selected official/user expert, enforces the missing-reference guard, and stores versioned history.
func GenerateExpertPrompt(ctx context.Context, db *gorm.DB, userID int, req GenerateExpertPromptRequest) (*GenerateExpertPromptResponse, error) {
	if db == nil {
		return nil, errors.New("studios database unavailable")
	}
	req.Kind = strings.TrimSpace(strings.ToLower(req.Kind))
	if req.Kind != "image" && req.Kind != "video" {
		return nil, common.NewMessage("Expert kind must be image or video")
	}
	req.Idea = strings.TrimSpace(req.Idea)
	if utf8.RuneCountInString(req.Idea) > MaxExpertIdeaRunes {
		return nil, common.NewMessage("Creative idea must be within 4000 characters")
	}
	req.PreviousPrompt = strings.TrimSpace(req.PreviousPrompt)
	if utf8.RuneCountInString(req.PreviousPrompt) > MaxExpertPromptRunes {
		return nil, common.NewMessage("Previous prompt must be within 20000 characters")
	}
	req.FollowUpInstruction = strings.TrimSpace(req.FollowUpInstruction)
	if utf8.RuneCountInString(req.FollowUpInstruction) > MaxExpertFollowUpRunes {
		return nil, common.NewMessage("Follow-up instruction must be within 2000 characters")
	}
	isFollowUp := req.FollowUpInstruction != ""
	if isFollowUp && req.PreviousPrompt == "" {
		return nil, common.NewMessage("Previous prompt is required for follow-up refinement")
	}
	if !isFollowUp && req.Idea == "" && len(req.ReferenceAssets) == 0 {
		return nil, common.NewMessage("Please enter a creative idea or attach at least one reference asset")
	}
	req.ModelName = strings.TrimSpace(req.ModelName)
	if req.ModelName == "" {
		return nil, common.NewMessage("Writing model is required")
	}
	if req.TargetDurationSec < 0 || req.TargetDurationSec > 300 {
		return nil, common.NewMessage("Target duration must be between 0 and 300 seconds")
	}

	var expert PromptExpert
	err := db.WithContext(ctx).
		Where("id = ? AND kind = ? AND enabled = ? AND (scope = ? OR (scope = ? AND user_id = ?))",
			strings.TrimSpace(req.ExpertID), req.Kind, true, "official", "user", userID).
		First(&expert).Error
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, common.NewMessage("Selected prompt expert not found")
		}
		return nil, err
	}

	// Enforce Missing-Reference Guard server-side as well!
	if err := ValidateExpertReferences(&expert, req.ReferenceAssets); err != nil {
		return nil, err
	}

	routing, err := workspace.ResolveUserModelRouting(ctx, db, userID, req.ModelName)
	if err != nil {
		return nil, err
	}
	if strat := strings.TrimSpace(req.RoutingStrategy); slices.Contains(workspace.AllowedStrategies, strat) {
		routing.Strategy = strat
	}

	exec := getExecutors().TextCompletion
	if exec == nil {
		return nil, common.NewMessage("Prompt writing text relay executor is unavailable")
	}

	var userPrompt strings.Builder
	if isFollowUp {
		if req.Idea != "" {
			userPrompt.WriteString("Original creative idea:\n")
			userPrompt.WriteString(req.Idea)
			userPrompt.WriteString("\n\n")
		}
		userPrompt.WriteString("Current draft prompt:\n")
		userPrompt.WriteString(req.PreviousPrompt)
		userPrompt.WriteString("\n\nUser revision request:\n")
		userPrompt.WriteString(req.FollowUpInstruction)
		userPrompt.WriteString("\n\nRevise the current draft prompt faithfully according to the user's revision request while preserving your expert craft, language, and unedited details. Output ONLY the complete revised prompt text.")
	} else if req.Idea != "" {
		userPrompt.WriteString("Creative idea:\n")
		userPrompt.WriteString(req.Idea)
	} else {
		userPrompt.WriteString("Creative idea:\nNo extra text idea was provided. Analyze the attached reference media carefully and craft a complete production-ready prompt strictly matching your expert role and task requirements.")
	}
	if len(req.ReferenceAssets) > 0 {
		userPrompt.WriteString("\n\nAttached reference media:\n")
		for idx, ref := range req.ReferenceAssets {
			fmt.Fprintf(&userPrompt, "- #%d [%s / %s]: %s\n", idx+1, ref.Slot, ref.Kind, ref.Name)
		}
	}
	if req.Kind == "video" {
		if req.TargetDurationSec > 0 {
			fmt.Fprintf(&userPrompt, "\nTarget video duration: %d seconds.\n", req.TargetDurationSec)
		}
		if req.RecommendCamera {
			userPrompt.WriteString("\nPlease also append a final line formatted exactly as `RECOMMENDED_CAMERAS: key1, key2` selecting 1-3 keys from: ")
			userPrompt.WriteString(strings.Join(ValidCameraPresetKeys, ", "))
			userPrompt.WriteString(" (if `fixed` is chosen, select `fixed` alone).\n")
		}
	}

	completion, err := exec(ctx, TextCompletionRequest{
		UserID:          userID,
		ModelName:       req.ModelName,
		SystemPrompt:    expert.SystemPrompt,
		UserPrompt:      userPrompt.String(),
		RoutingStrategy: routing.Strategy,
		MaxTokens:       1600,
		Routing:         routing,
	})
	if err != nil {
		return nil, err
	}

	cleanPrompt, recCameras := parseRecommendedCameras(completion.Text)
	if cleanPrompt == "" {
		cleanPrompt = strings.TrimSpace(completion.Text)
	}
	if req.Kind != "video" || !req.RecommendCamera {
		recCameras = []string{}
	}

	historyIdea := req.Idea
	if isFollowUp {
		if historyIdea != "" {
			historyIdea = historyIdea + "\n→ " + req.FollowUpInstruction
		} else {
			historyIdea = req.FollowUpInstruction
		}
	}

	hist := PromptExpertHistory{
		ID:                 "exph_" + strings.ReplaceAll(common.GetUUID(), "-", "")[:16],
		UserID:             userID,
		Kind:               req.Kind,
		ExpertID:           expert.ID,
		ExpertName:         expert.Name,
		ModelName:          req.ModelName,
		RoutingStrategy:    routing.Strategy,
		Idea:               historyIdea,
		GeneratedPrompt:    cleanPrompt,
		RecommendedCameras: workspace.JSONStringSlice(recCameras),
		RefCount:           len(req.ReferenceAssets),
		TargetDurationSec:  req.TargetDurationSec,
		RecommendCamera:    req.RecommendCamera,
		QuotaCost:          completion.QuotaCost,
	}
	if err := db.WithContext(ctx).Create(&hist).Error; err != nil {
		return nil, err
	}

	return &GenerateExpertPromptResponse{
		ID:                 hist.ID,
		Prompt:             cleanPrompt,
		RecommendedCameras: recCameras,
		QuotaCost:          completion.QuotaCost,
		ModelName:          req.ModelName,
		HistoryItem:        hist,
	}, nil
}

// OptimizeExpertPrompt calls the real gateway-billed text completion executor to polish and structure
// a user's custom prompt expert system prompt, returning both original and optimized copies for 1-click Undo.
func OptimizeExpertPrompt(ctx context.Context, db *gorm.DB, userID int, req OptimizeExpertPromptRequest) (*OptimizeExpertPromptResponse, error) {
	if db == nil {
		return nil, errors.New("studios database unavailable")
	}
	req.Kind = strings.TrimSpace(strings.ToLower(req.Kind))
	if req.Kind != "image" && req.Kind != "video" {
		req.Kind = "image"
	}
	req.SystemPrompt = strings.TrimSpace(req.SystemPrompt)
	if req.SystemPrompt == "" || utf8.RuneCountInString(req.SystemPrompt) > MaxExpertPromptRunes {
		return nil, common.NewMessage("Expert system prompt is required and must be within 20000 characters")
	}
	req.ModelName = strings.TrimSpace(req.ModelName)
	if req.ModelName == "" {
		return nil, common.NewMessage("Writing model is required")
	}
	routing, err := workspace.ResolveUserModelRouting(ctx, db, userID, req.ModelName)
	if err != nil {
		return nil, err
	}
	if strat := strings.TrimSpace(req.RoutingStrategy); slices.Contains(workspace.AllowedStrategies, strat) {
		routing.Strategy = strat
	}
	exec := getExecutors().TextCompletion
	if exec == nil {
		return nil, common.NewMessage("Prompt writing text relay executor is unavailable")
	}

	var userMsg strings.Builder
	fmt.Fprintf(&userMsg, "Target studio kind: %s\n", req.Kind)
	if name := strings.TrimSpace(req.Name); name != "" {
		fmt.Fprintf(&userMsg, "Expert name: %s\n", name)
	}
	if desc := strings.TrimSpace(req.Description); desc != "" {
		fmt.Fprintf(&userMsg, "Expert summary: %s\n", desc)
	}
	userMsg.WriteString("\nOriginal expert system prompt to optimize:\n")
	userMsg.WriteString(req.SystemPrompt)

	completion, err := exec(ctx, TextCompletionRequest{
		UserID:          userID,
		ModelName:       req.ModelName,
		SystemPrompt:    "You are a senior AI prompt-engineering architect specializing in visual and video prompt-writing experts. Refine and structure the user's expert system prompt so it clearly specifies role identity, visual/cinematic dimensions, reference-media handling rules, style consistency, and strict output formatting (output only the final prompt without preamble). Preserve the user's original language and core intent. Return ONLY the improved system prompt text.",
		UserPrompt:      userMsg.String(),
		RoutingStrategy: routing.Strategy,
		MaxTokens:       3200,
		Routing:         routing,
	})
	if err != nil {
		return nil, err
	}
	optimized := strings.TrimSpace(completion.Text)
	if optimized == "" {
		optimized = req.SystemPrompt
	}
	if runes := []rune(optimized); len(runes) > MaxExpertPromptRunes {
		optimized = string(runes[:MaxExpertPromptRunes])
	}
	return &OptimizeExpertPromptResponse{
		OriginalPrompt:  req.SystemPrompt,
		OptimizedPrompt: optimized,
		ModelName:       req.ModelName,
		QuotaCost:       completion.QuotaCost,
	}, nil
}

// ============================================================================
// HTTP Handlers (User & Admin)
// ============================================================================

func HandleListPromptExperts(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	items, err := ListPromptExperts(c.Request.Context(), model.DB, userID, c.Query("kind"), c.Query("scope"))
	if err != nil {
		writeStudioError(c, err)
		return
	}
	common.ApiSuccess(c, gin.H{"items": items})
}

func HandleCreatePromptExpert(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 256*1024)
	var req PromptExpertInput
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Invalid JSON payload"))
		return
	}
	row, err := CreateUserPromptExpert(c.Request.Context(), model.DB, userID, req)
	if err != nil {
		writeStudioError(c, err)
		return
	}
	common.ApiSuccess(c, row)
}

func HandleUpdatePromptExpert(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 256*1024)
	var req PromptExpertInput
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Invalid JSON payload"))
		return
	}
	row, err := UpdateUserPromptExpert(c.Request.Context(), model.DB, userID, strings.TrimSpace(c.Param("id")), req)
	if err != nil {
		writeStudioError(c, err)
		return
	}
	common.ApiSuccess(c, row)
}

func HandleDeletePromptExpert(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	if err := DeleteUserPromptExpert(c.Request.Context(), model.DB, userID, strings.TrimSpace(c.Param("id"))); err != nil {
		writeStudioError(c, err)
		return
	}
	common.ApiSuccess(c, gin.H{"deleted": true})
}

func HandleListPromptExpertHistory(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	q := model.DB.WithContext(c.Request.Context()).Where("user_id = ?", userID)
	if kind := strings.TrimSpace(strings.ToLower(c.Query("kind"))); kind == "image" || kind == "video" {
		q = q.Where("kind = ?", kind)
	}
	var items []PromptExpertHistory
	if err := q.Order("created_at desc, id desc").Limit(50).Find(&items).Error; err != nil {
		writeStudioError(c, err)
		return
	}
	for i := range items {
		if items[i].RecommendedCameras == nil {
			items[i].RecommendedCameras = workspace.JSONStringSlice{}
		}
	}
	common.ApiSuccess(c, gin.H{"items": items})
}

func HandleGenerateExpertPrompt(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 512*1024)
	var req GenerateExpertPromptRequest
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Invalid JSON payload"))
		return
	}
	res, err := GenerateExpertPrompt(c.Request.Context(), model.DB, userID, req)
	if err != nil {
		writeStudioError(c, err)
		return
	}
	common.ApiSuccess(c, res)
}

func HandleOptimizeExpertPrompt(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 256*1024)
	var req OptimizeExpertPromptRequest
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Invalid JSON payload"))
		return
	}
	res, err := OptimizeExpertPrompt(c.Request.Context(), model.DB, userID, req)
	if err != nil {
		writeStudioError(c, err)
		return
	}
	common.ApiSuccess(c, res)
}

// ============================================================================
// Admin Prompt Expert Handlers (Casbin protected under /api/mowan/admin/workspace)
// ============================================================================

func AdminListPromptExperts(c *gin.Context) {
	var items []PromptExpert
	q := model.DB.WithContext(c.Request.Context()).Where("scope = ?", "official")
	if kind := strings.TrimSpace(strings.ToLower(c.Query("kind"))); kind == "image" || kind == "video" {
		q = q.Where("kind = ?", kind)
	}
	if err := q.Order("kind asc, sort_order asc, id asc").Find(&items).Error; err != nil {
		writeStudioError(c, err)
		return
	}
	viewerID := c.GetInt("id")
	for i := range items {
		signExpertMediaURLs(&items[i], viewerID)
	}
	common.ApiSuccess(c, gin.H{"items": items})
}

func AdminCreatePromptExpert(c *gin.Context) {
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 256*1024)
	var req PromptExpertInput
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Invalid JSON payload"))
		return
	}
	if err := validateExpertInput(&req); err != nil {
		writeStudioError(c, err)
		return
	}
	enabled := true
	if req.Enabled != nil {
		enabled = *req.Enabled
	}
	row := &PromptExpert{
		ID:                "exp_off_" + strings.ReplaceAll(common.GetUUID(), "-", "")[:16],
		Kind:              req.Kind,
		Scope:             "official",
		UserID:            0,
		Name:              req.Name,
		Description:       req.Description,
		Category:          req.Category,
		CoverURL:          req.CoverURL,
		AvatarURL:         req.AvatarURL,
		Tags:              workspace.JSONStringSlice(req.Tags),
		RefNote:           req.RefNote,
		SystemPrompt:      req.SystemPrompt,
		RequiresRef:       req.RequiresRef,
		MinRefImages:      req.MinRefImages,
		MaxRefImages:      req.MaxRefImages,
		RequiredSlots:     workspace.JSONStringSlice(req.RequiredSlots),
		SupportsCameraRec: req.SupportsCameraRec || req.Kind == "video",
		SortOrder:         req.SortOrder,
		Enabled:           enabled,
	}
	if err := model.DB.WithContext(c.Request.Context()).Create(row).Error; err != nil {
		writeStudioError(c, err)
		return
	}
	signExpertMediaURLs(row, c.GetInt("id"))
	common.ApiSuccess(c, row)
}

func AdminUpdatePromptExpert(c *gin.Context) {
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 256*1024)
	var req PromptExpertInput
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Invalid JSON payload"))
		return
	}
	if err := validateExpertInput(&req); err != nil {
		writeStudioError(c, err)
		return
	}
	var existing PromptExpert
	if err := model.DB.WithContext(c.Request.Context()).First(&existing, "id = ? AND scope = ?", strings.TrimSpace(c.Param("id")), "official").Error; err != nil {
		common.ApiErrorStatus(c, http.StatusNotFound, common.NewMessage("Official prompt expert not found"))
		return
	}
	existing.Kind = req.Kind
	existing.Name = req.Name
	existing.Description = req.Description
	existing.Category = req.Category
	existing.CoverURL = req.CoverURL
	existing.AvatarURL = req.AvatarURL
	existing.Tags = workspace.JSONStringSlice(req.Tags)
	existing.RefNote = req.RefNote
	existing.SystemPrompt = req.SystemPrompt
	existing.RequiresRef = req.RequiresRef
	existing.MinRefImages = req.MinRefImages
	existing.MaxRefImages = req.MaxRefImages
	existing.RequiredSlots = workspace.JSONStringSlice(req.RequiredSlots)
	existing.SupportsCameraRec = req.SupportsCameraRec || req.Kind == "video"
	existing.SortOrder = req.SortOrder
	if req.Enabled != nil {
		existing.Enabled = *req.Enabled
	}
	if err := model.DB.WithContext(c.Request.Context()).Save(&existing).Error; err != nil {
		writeStudioError(c, err)
		return
	}
	signExpertMediaURLs(&existing, c.GetInt("id"))
	common.ApiSuccess(c, &existing)
}

type AdminBatchPromptExpertsRequest struct {
	IDs     []string `json:"ids"`
	Enabled *bool    `json:"enabled"`
}

func AdminBatchUpdatePromptExperts(c *gin.Context) {
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 128*1024)
	var req AdminBatchPromptExpertsRequest
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Invalid JSON payload"))
		return
	}
	cleaned := make([]string, 0, len(req.IDs))
	seen := make(map[string]bool, len(req.IDs))
	for _, raw := range req.IDs {
		id := strings.TrimSpace(raw)
		if id == "" || seen[id] {
			continue
		}
		seen[id] = true
		cleaned = append(cleaned, id)
	}
	if len(cleaned) == 0 || len(cleaned) > MaxBatchOperationIDs {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Please select between 1 and 200 prompt experts"))
		return
	}
	if req.Enabled == nil {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("No batch update action specified"))
		return
	}
	res := model.DB.WithContext(c.Request.Context()).
		Model(&PromptExpert{}).
		Where("scope = ? AND id IN ?", "official", cleaned).
		Update("enabled", *req.Enabled)
	if res.Error != nil {
		writeStudioError(c, res.Error)
		return
	}
	common.ApiSuccess(c, gin.H{"updated": res.RowsAffected})
}

func AdminDeletePromptExpert(c *gin.Context) {
	res := model.DB.WithContext(c.Request.Context()).Where("id = ? AND scope = ?", strings.TrimSpace(c.Param("id")), "official").Delete(&PromptExpert{})
	if res.Error != nil {
		writeStudioError(c, res.Error)
		return
	}
	if res.RowsAffected == 0 {
		common.ApiErrorStatus(c, http.StatusNotFound, common.NewMessage("Official prompt expert not found"))
		return
	}
	common.ApiSuccess(c, gin.H{"deleted": true})
}
