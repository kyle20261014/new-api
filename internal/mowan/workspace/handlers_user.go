package workspace

import (
	"errors"
	"io"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/middleware"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/service/authz"
	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

func writeWorkspaceBadRequest(c *gin.Context, err error) {
	var msg *common.Message
	if errors.As(err, &msg) {
		common.ApiErrorStatus(c, http.StatusBadRequest, msg)
		return
	}
	common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Invalid workspace request"))
}

func countUnreadSiteMessages(db *gorm.DB, userID int) (int64, error) {
	if db == nil || userID <= 0 {
		return 0, nil
	}
	var messages []SiteMessage
	if err := db.Select("id").Where("user_id = 0 OR user_id = ?", userID).Find(&messages).Error; err != nil {
		return 0, err
	}
	if len(messages) == 0 {
		return 0, nil
	}
	ids := make([]int64, 0, len(messages))
	for _, m := range messages {
		ids = append(ids, m.ID)
	}
	var states []SiteMessageState
	if err := db.Where("user_id = ? AND message_id IN ?", userID, ids).Find(&states).Error; err != nil {
		return 0, err
	}
	stateByID := make(map[int64]SiteMessageState, len(states))
	for _, st := range states {
		stateByID[st.MessageID] = st
	}
	var unread int64
	for _, m := range messages {
		st, ok := stateByID[m.ID]
		if ok && (st.IsDeleted || st.IsRead) {
			continue
		}
		unread++
	}
	return unread, nil
}

func GetBootstrap(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	ctx := c.Request.Context()
	db := model.DB.WithContext(ctx)

	prefs, err := GetOrDefaultUserPrefs(db, userID)
	if err != nil {
		common.SysError(common.LogText("workspace bootstrap load prefs failed: %v", err))
		common.ApiErrorStatus(c, http.StatusInternalServerError, common.NewMessage("Failed to load workspace preferences"))
		return
	}
	models, vendors, err := ListPermittedWorkspaceModels(ctx, model.DB, userID)
	if err != nil {
		common.SysError(common.LogText("workspace bootstrap load models failed: %v", err))
		common.ApiErrorStatus(c, http.StatusInternalServerError, common.NewMessage("Failed to load workspace models"))
		return
	}
	support, _ := LoadSupportConfig(db)
	unread, _ := countUnreadSiteMessages(db, userID)

	prefs.CustomBgURL = middleware.SignWorkspaceCustomBgURL(prefs.CustomBgURL, userID)
	common.ApiSuccess(c, gin.H{
		"prefs":                prefs,
		"models":               models,
		"vendors":              vendors,
		"support":              support,
		"unread_message_count": unread,
	})
}

func GetPrefs(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	prefs, err := GetOrDefaultUserPrefs(model.DB.WithContext(c.Request.Context()), userID)
	if err != nil {
		common.ApiErrorStatus(c, http.StatusInternalServerError, common.NewMessage("Failed to load workspace preferences"))
		return
	}
	prefs.CustomBgURL = middleware.SignWorkspaceCustomBgURL(prefs.CustomBgURL, userID)
	common.ApiSuccess(c, prefs)
}

func sanitizeModelList(list []string) ([]string, error) {
	if len(list) > 200 {
		return nil, common.NewMessage("Too many saved model identifiers")
	}
	out := make([]string, 0, len(list))
	seen := make(map[string]bool, len(list))
	for _, raw := range list {
		name := strings.TrimSpace(raw)
		if name == "" {
			continue
		}
		if utf8.RuneCountInString(name) > 191 || strings.ContainsAny(name, "\x00\r\n") {
			return nil, common.NewMessage("Invalid model identifier")
		}
		if seen[name] {
			continue
		}
		seen[name] = true
		out = append(out, name)
	}
	return out, nil
}

func PutPrefs(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	body, err := io.ReadAll(io.LimitReader(c.Request.Body, MaxEvidenceUploadBytes*2+65536))
	if err != nil {
		writeWorkspaceBadRequest(c, common.NewMessage("Failed to read request body"))
		return
	}
	var fields map[string]common.RawMessage
	if err := common.Unmarshal(body, &fields); err != nil || fields == nil {
		writeWorkspaceBadRequest(c, common.NewMessage("Invalid JSON payload"))
		return
	}

	db := model.DB.WithContext(c.Request.Context())
	prefs, err := GetOrDefaultUserPrefs(db, userID)
	if err != nil {
		common.ApiErrorStatus(c, http.StatusInternalServerError, common.NewMessage("Failed to load workspace preferences"))
		return
	}

	if raw, ok := fields["theme_preset"]; ok {
		var preset string
		if common.Unmarshal(raw, &preset) != nil || !slices.Contains(AllowedThemePresets, preset) {
			writeWorkspaceBadRequest(c, common.NewMessage("Invalid theme preset"))
			return
		}
		prefs.ThemePreset = preset
	}
	if raw, ok := fields["custom_bg_color"]; ok {
		var hex string
		if strings.TrimSpace(string(raw)) != "null" {
			if common.Unmarshal(raw, &hex) != nil {
				writeWorkspaceBadRequest(c, common.NewMessage("Invalid custom background color"))
				return
			}
		}
		hex = strings.TrimSpace(hex)
		if hex != "" && !hexColorPattern.MatchString(hex) {
			writeWorkspaceBadRequest(c, common.NewMessage("Custom background color must be a valid HEX color"))
			return
		}
		prefs.CustomBgColor = strings.ToLower(hex)
	}
	if raw, ok := fields["custom_bg_url"]; ok {
		var bgURL string
		if strings.TrimSpace(string(raw)) != "null" {
			if common.Unmarshal(raw, &bgURL) != nil {
				writeWorkspaceBadRequest(c, common.NewMessage("Invalid custom background URL"))
				return
			}
		}
		validatedBg, bgErr := ValidateCustomBgURL(db, userID, bgURL)
		if bgErr != nil {
			writeWorkspaceBadRequest(c, bgErr)
			return
		}
		prefs.CustomBgURL = validatedBg
	}
	if raw, ok := fields["locale"]; ok {
		var loc string
		if common.Unmarshal(raw, &loc) != nil {
			writeWorkspaceBadRequest(c, common.NewMessage("Invalid locale"))
			return
		}
		normalized, valid := NormalizeLocale(loc)
		if !valid {
			writeWorkspaceBadRequest(c, common.NewMessage("Unsupported locale"))
			return
		}
		prefs.Locale = normalized
	}
	if raw, ok := fields["sidebar_collapsed"]; ok {
		var v bool
		if common.Unmarshal(raw, &v) != nil {
			writeWorkspaceBadRequest(c, common.NewMessage("Invalid sidebar_collapsed flag"))
			return
		}
		prefs.SidebarCollapsed = v
	}
	if raw, ok := fields["privacy_mode"]; ok {
		var v bool
		if common.Unmarshal(raw, &v) != nil {
			writeWorkspaceBadRequest(c, common.NewMessage("Invalid privacy_mode flag"))
			return
		}
		prefs.PrivacyMode = v
	}
	if raw, ok := fields["low_balance_alert"]; ok {
		var v bool
		if common.Unmarshal(raw, &v) != nil {
			writeWorkspaceBadRequest(c, common.NewMessage("Invalid low_balance_alert flag"))
			return
		}
		prefs.LowBalanceAlert = v
	}
	if raw, ok := fields["enter_to_send"]; ok {
		var v bool
		if common.Unmarshal(raw, &v) != nil {
			writeWorkspaceBadRequest(c, common.NewMessage("Invalid enter_to_send flag"))
			return
		}
		prefs.EnterToSend = v
	}
	if raw, ok := fields["pinned_models"]; ok {
		var list []string
		if common.Unmarshal(raw, &list) != nil {
			writeWorkspaceBadRequest(c, common.NewMessage("Invalid pinned_models array"))
			return
		}
		clean, cleanErr := sanitizeModelList(list)
		if cleanErr != nil {
			writeWorkspaceBadRequest(c, cleanErr)
			return
		}
		prefs.PinnedModels = JSONStringSlice(clean)
	}
	if raw, ok := fields["mine_models"]; ok {
		var list []string
		if common.Unmarshal(raw, &list) != nil {
			writeWorkspaceBadRequest(c, common.NewMessage("Invalid mine_models array"))
			return
		}
		clean, cleanErr := sanitizeModelList(list)
		if cleanErr != nil {
			writeWorkspaceBadRequest(c, cleanErr)
			return
		}
		prefs.MineModels = JSONStringSlice(clean)
	}
	if raw, ok := fields["routing_strategy"]; ok {
		var strategy string
		if common.Unmarshal(raw, &strategy) != nil {
			writeWorkspaceBadRequest(c, common.NewMessage("Invalid routing_strategy"))
			return
		}
		if strategy == "auto" {
			strategy = "balanced"
		}
		if !slices.Contains(AllowedStrategies, strategy) {
			writeWorkspaceBadRequest(c, common.NewMessage("Invalid routing_strategy"))
			return
		}
		prefs.RoutingStrategy = strategy
	}

	if err := SaveUserPrefs(db, &prefs); err != nil {
		common.SysError(common.LogText("workspace save user prefs failed: %v", err))
		common.ApiErrorStatus(c, http.StatusInternalServerError, common.NewMessage("Failed to save workspace preferences"))
		return
	}
	prefs.CustomBgURL = middleware.SignWorkspaceCustomBgURL(prefs.CustomBgURL, userID)
	common.ApiSuccess(c, prefs)
}

func GetModels(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	models, vendors, err := ListPermittedWorkspaceModels(c.Request.Context(), model.DB, userID)
	if err != nil {
		common.ApiErrorStatus(c, http.StatusInternalServerError, common.NewMessage("Failed to load workspace models"))
		return
	}
	for i := range models {
		if strings.HasPrefix(models[i].IconURL, "/api/mowan/workspace/uploads/") {
			models[i].IconURL = middleware.SignWorkspaceMediaURL(models[i].IconURL, userID)
		}
	}
	common.ApiSuccess(c, gin.H{"items": models, "vendors": vendors})
}

func GetRouting(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	modelName := strings.TrimSpace(c.Query("model"))
	view, err := GetModelRoutingView(c.Request.Context(), model.DB, userID, modelName)
	if err != nil {
		writeWorkspaceBadRequest(c, err)
		return
	}
	common.ApiSuccess(c, view)
}

func PutRouting(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	body, err := io.ReadAll(io.LimitReader(c.Request.Body, 65536))
	if err != nil {
		writeWorkspaceBadRequest(c, common.NewMessage("Failed to read request body"))
		return
	}
	var rawFields map[string]common.RawMessage
	if err := common.Unmarshal(body, &rawFields); err != nil || rawFields == nil {
		writeWorkspaceBadRequest(c, common.NewMessage("Invalid JSON payload"))
		return
	}
	var input SaveRoutingInput
	if err := common.Unmarshal(body, &input); err != nil {
		writeWorkspaceBadRequest(c, common.NewMessage("Invalid routing parameters"))
		return
	}
	_, input.HasParticipatingList = rawFields["participating_channel_ids"]

	view, err := SaveModelRoutingPreferences(c.Request.Context(), model.DB, userID, input)
	if err != nil {
		writeWorkspaceBadRequest(c, err)
		return
	}
	common.ApiSuccess(c, view)
}

func GetWorks(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	kind := c.DefaultQuery("kind", "all")
	dateRange := c.DefaultQuery("range", "all")
	items, err := ListUserWorks(c.Request.Context(), model.DB, userID, kind, dateRange)
	if err != nil {
		common.ApiErrorStatus(c, http.StatusInternalServerError, common.NewMessage("Failed to load works"))
		return
	}
	common.ApiSuccess(c, gin.H{"items": items})
}

func BatchDeleteWorks(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	var req struct {
		Keys []string `json:"keys"`
	}
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		writeWorkspaceBadRequest(c, common.NewMessage("Invalid batch delete request"))
		return
	}
	deleted, err := BatchDeleteUserWorks(c.Request.Context(), model.DB, userID, req.Keys)
	if err != nil {
		common.ApiErrorStatus(c, http.StatusInternalServerError, common.NewMessage("Failed to delete works"))
		return
	}
	common.ApiSuccess(c, gin.H{"deleted": deleted})
}

type SiteMessageUserItem struct {
	ID        int64  `json:"id"`
	Category  string `json:"category"`
	Title     string `json:"title"`
	Content   string `json:"content"`
	CreatedAt int64  `json:"created_at"`
	Read      bool   `json:"read"`
}

func GetMessages(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	category := c.DefaultQuery("category", "all")
	if category != "all" && !slices.Contains(AllowedMessageCats, category) {
		writeWorkspaceBadRequest(c, common.NewMessage("Invalid message category"))
		return
	}
	db := model.DB.WithContext(c.Request.Context())
	var rows []SiteMessage
	q := db.Where("user_id = 0 OR user_id = ?", userID)
	if category != "all" {
		q = q.Where("category = ?", category)
	}
	if err := q.Order("id desc").Limit(200).Find(&rows).Error; err != nil {
		common.ApiErrorStatus(c, http.StatusInternalServerError, common.NewMessage("Failed to load site messages"))
		return
	}
	ids := make([]int64, 0, len(rows))
	for _, r := range rows {
		ids = append(ids, r.ID)
	}
	stateByID := map[int64]SiteMessageState{}
	if len(ids) > 0 {
		var states []SiteMessageState
		_ = db.Where("user_id = ? AND message_id IN ?", userID, ids).Find(&states).Error
		for _, st := range states {
			stateByID[st.MessageID] = st
		}
	}
	items := make([]SiteMessageUserItem, 0, len(rows))
	for _, r := range rows {
		st, has := stateByID[r.ID]
		if has && st.IsDeleted {
			continue
		}
		items = append(items, SiteMessageUserItem{
			ID:        r.ID,
			Category:  r.Category,
			Title:     r.Title,
			Content:   r.Content,
			CreatedAt: r.CreatedAt,
			Read:      has && st.IsRead,
		})
	}
	unread, _ := countUnreadSiteMessages(db, userID)
	common.ApiSuccess(c, gin.H{"items": items, "unread_count": unread})
}

func GetUnreadMessageCount(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	unread, err := countUnreadSiteMessages(model.DB.WithContext(c.Request.Context()), userID)
	if err != nil {
		common.ApiErrorStatus(c, http.StatusInternalServerError, common.NewMessage("Failed to count unread messages"))
		return
	}
	common.ApiSuccess(c, gin.H{"unread_count": unread})
}

func MarkMessageRead(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	msgID, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || msgID <= 0 {
		writeWorkspaceBadRequest(c, common.NewMessage("Invalid message ID"))
		return
	}
	db := model.DB.WithContext(c.Request.Context())
	var msg SiteMessage
	if err := db.First(&msg, "id = ? AND (user_id = 0 OR user_id = ?)", msgID, userID).Error; err != nil {
		common.ApiErrorStatus(c, http.StatusNotFound, common.NewMessage("Site message not found"))
		return
	}
	now := time.Now().Unix()
	st := SiteMessageState{
		UserID:    userID,
		MessageID: msg.ID,
		IsRead:    true,
		ReadAt:    now,
		UpdatedAt: now,
	}
	if err := db.Clauses(clause.OnConflict{
		Columns:   []clause.Column{{Name: "user_id"}, {Name: "message_id"}},
		DoUpdates: clause.AssignmentColumns([]string{"is_read", "read_at", "updated_at"}),
	}).Create(&st).Error; err != nil {
		common.ApiErrorStatus(c, http.StatusInternalServerError, common.NewMessage("Failed to update message state"))
		return
	}
	unread, _ := countUnreadSiteMessages(db, userID)
	common.ApiSuccess(c, gin.H{"unread_count": unread})
}

func MarkAllMessagesRead(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	db := model.DB.WithContext(c.Request.Context())
	var rows []SiteMessage
	if err := db.Select("id").Where("user_id = 0 OR user_id = ?", userID).Find(&rows).Error; err != nil {
		common.ApiErrorStatus(c, http.StatusInternalServerError, common.NewMessage("Failed to mark messages read"))
		return
	}
	now := time.Now().Unix()
	for _, r := range rows {
		st := SiteMessageState{
			UserID:    userID,
			MessageID: r.ID,
			IsRead:    true,
			ReadAt:    now,
			UpdatedAt: now,
		}
		_ = db.Clauses(clause.OnConflict{
			Columns:   []clause.Column{{Name: "user_id"}, {Name: "message_id"}},
			DoUpdates: clause.AssignmentColumns([]string{"is_read", "read_at", "updated_at"}),
		}).Create(&st).Error
	}
	unread, _ := countUnreadSiteMessages(db, userID)
	common.ApiSuccess(c, gin.H{"unread_count": unread})
}

func DeleteMessages(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	var req struct {
		IDs []int64 `json:"ids"`
	}
	if err := common.DecodeJson(c.Request.Body, &req); err != nil || len(req.IDs) == 0 || len(req.IDs) > 200 {
		writeWorkspaceBadRequest(c, common.NewMessage("Invalid message IDs"))
		return
	}
	db := model.DB.WithContext(c.Request.Context())
	var visible []SiteMessage
	if err := db.Select("id").Where("id IN ? AND (user_id = 0 OR user_id = ?)", req.IDs, userID).Find(&visible).Error; err != nil {
		common.ApiErrorStatus(c, http.StatusInternalServerError, common.NewMessage("Failed to delete site messages"))
		return
	}
	now := time.Now().Unix()
	for _, m := range visible {
		st := SiteMessageState{
			UserID:    userID,
			MessageID: m.ID,
			IsRead:    true,
			ReadAt:    now,
			IsDeleted: true,
			DeletedAt: now,
			UpdatedAt: now,
		}
		_ = db.Clauses(clause.OnConflict{
			Columns:   []clause.Column{{Name: "user_id"}, {Name: "message_id"}},
			DoUpdates: clause.AssignmentColumns([]string{"is_read", "is_deleted", "deleted_at", "updated_at"}),
		}).Create(&st).Error
	}
	unread, _ := countUnreadSiteMessages(db, userID)
	common.ApiSuccess(c, gin.H{"deleted": len(visible), "unread_count": unread})
}

func ListComplaints(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	var items []Complaint
	if err := model.DB.WithContext(c.Request.Context()).Where("user_id = ?", userID).Order("id desc").Limit(100).Find(&items).Error; err != nil {
		common.ApiErrorStatus(c, http.StatusInternalServerError, common.NewMessage("Failed to load complaints"))
		return
	}
	common.ApiSuccess(c, gin.H{"items": items})
}

func CreateComplaint(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	var req struct {
		Category     string   `json:"category"`
		Title        string   `json:"title"`
		Content      string   `json:"content"`
		Contact      string   `json:"contact"`
		EvidenceURLs []string `json:"evidence_urls"`
	}
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		writeWorkspaceBadRequest(c, common.NewMessage("Invalid complaint payload"))
		return
	}
	category := strings.TrimSpace(req.Category)
	content := strings.TrimSpace(req.Content)
	title := strings.TrimSpace(req.Title)
	contact := strings.TrimSpace(req.Contact)
	if category == "" || utf8.RuneCountInString(category) > 64 {
		writeWorkspaceBadRequest(c, common.NewMessage("Complaint category is required"))
		return
	}
	if content == "" || utf8.RuneCountInString(content) > 4000 {
		writeWorkspaceBadRequest(c, common.NewMessage("Complaint description is required and must be within 4000 characters"))
		return
	}
	if utf8.RuneCountInString(contact) > 190 {
		writeWorkspaceBadRequest(c, common.NewMessage("Contact information is too long"))
		return
	}
	if title == "" {
		runes := []rune(content)
		if len(runes) > 36 {
			title = string(runes[:36])
		} else {
			title = content
		}
	} else if utf8.RuneCountInString(title) > 200 {
		writeWorkspaceBadRequest(c, common.NewMessage("Complaint title is too long"))
		return
	}

	db := model.DB.WithContext(c.Request.Context())
	evidence, err := ValidateEvidenceURLs(db, userID, req.EvidenceURLs)
	if err != nil {
		writeWorkspaceBadRequest(c, err)
		return
	}

	row := Complaint{
		UserID:       userID,
		Category:     category,
		Title:        title,
		Content:      content,
		Contact:      contact,
		EvidenceURLs: JSONStringSlice(evidence),
		Status:       "pending",
	}
	if err := db.Create(&row).Error; err != nil {
		common.ApiErrorStatus(c, http.StatusInternalServerError, common.NewMessage("Failed to submit complaint"))
		return
	}
	common.ApiSuccess(c, row)
}

func ListFeedbacks(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	var items []Feedback
	if err := model.DB.WithContext(c.Request.Context()).Where("user_id = ?", userID).Order("id desc").Limit(100).Find(&items).Error; err != nil {
		common.ApiErrorStatus(c, http.StatusInternalServerError, common.NewMessage("Failed to load feedbacks"))
		return
	}
	common.ApiSuccess(c, gin.H{"items": items})
}

func CreateFeedback(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	var req struct {
		Category     string   `json:"category"`
		Title        string   `json:"title"`
		Content      string   `json:"content"`
		Contact      string   `json:"contact"`
		EvidenceURLs []string `json:"evidence_urls"`
	}
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		writeWorkspaceBadRequest(c, common.NewMessage("Invalid feedback payload"))
		return
	}
	category := strings.TrimSpace(req.Category)
	if category == "" {
		category = "general"
	}
	title := strings.TrimSpace(req.Title)
	content := strings.TrimSpace(req.Content)
	contact := strings.TrimSpace(req.Contact)
	if utf8.RuneCountInString(category) > 64 {
		writeWorkspaceBadRequest(c, common.NewMessage("Feedback category is too long"))
		return
	}
	if title == "" || utf8.RuneCountInString(title) > 200 {
		writeWorkspaceBadRequest(c, common.NewMessage("Feedback title is required and must be within 200 characters"))
		return
	}
	if content == "" || utf8.RuneCountInString(content) > 4000 {
		writeWorkspaceBadRequest(c, common.NewMessage("Feedback description is required and must be within 4000 characters"))
		return
	}
	if utf8.RuneCountInString(contact) > 190 {
		writeWorkspaceBadRequest(c, common.NewMessage("Contact information is too long"))
		return
	}

	db := model.DB.WithContext(c.Request.Context())
	evidence, err := ValidateEvidenceURLs(db, userID, req.EvidenceURLs)
	if err != nil {
		writeWorkspaceBadRequest(c, err)
		return
	}

	row := Feedback{
		UserID:       userID,
		Category:     category,
		Title:        title,
		Content:      content,
		Contact:      contact,
		EvidenceURLs: JSONStringSlice(evidence),
		Status:       "pending",
	}
	if err := db.Create(&row).Error; err != nil {
		common.ApiErrorStatus(c, http.StatusInternalServerError, common.NewMessage("Failed to submit feedback"))
		return
	}
	common.ApiSuccess(c, row)
}

func UploadEvidence(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, MaxEvidenceUploadBytes+65536)
	fileHeader, err := c.FormFile("file")
	if err != nil {
		writeWorkspaceBadRequest(c, common.NewMessage("Image file is required and cannot exceed 10 MB"))
		return
	}
	if fileHeader.Size > MaxEvidenceUploadBytes {
		writeWorkspaceBadRequest(c, common.NewMessage("Image size cannot exceed 10 MB"))
		return
	}
	file, err := fileHeader.Open()
	if err != nil {
		writeWorkspaceBadRequest(c, common.NewMessage("Failed to read uploaded image"))
		return
	}
	defer file.Close()

	data, err := io.ReadAll(io.LimitReader(file, MaxEvidenceUploadBytes+1))
	if err != nil {
		writeWorkspaceBadRequest(c, common.NewMessage("Failed to read uploaded image"))
		return
	}
	purpose := strings.TrimSpace(c.PostForm("purpose"))
	record, urlStr, err := StoreValidatedUpload(model.DB.WithContext(c.Request.Context()), userID, purpose, data)
	if err != nil {
		writeWorkspaceBadRequest(c, err)
		return
	}
	signed := middleware.SignWorkspaceMediaURL(urlStr, userID)
	outURL := signed
	if record.Purpose == "catalog_asset" {
		outURL = urlStr
	}
	common.ApiSuccess(c, gin.H{
		"id":          record.ID,
		"url":         outURL,
		"preview_url": signed,
		"mime_type":   record.MimeType,
		"size_bytes":  record.SizeBytes,
	})
}

// UploadCatalogAsset stores a magic-byte validated PNG/JPG/WebP/GIF image with purpose="catalog_asset"
// so experts, skills, and model catalog icons can be displayed cleanly across authenticated workspace users.
func UploadCatalogAsset(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, MaxEvidenceUploadBytes+65536)
	fileHeader, err := c.FormFile("file")
	if err != nil {
		writeWorkspaceBadRequest(c, common.NewMessage("Image file is required and cannot exceed 10 MB"))
		return
	}
	if fileHeader.Size > MaxEvidenceUploadBytes {
		writeWorkspaceBadRequest(c, common.NewMessage("Image size cannot exceed 10 MB"))
		return
	}
	file, err := fileHeader.Open()
	if err != nil {
		writeWorkspaceBadRequest(c, common.NewMessage("Failed to read uploaded image"))
		return
	}
	defer file.Close()

	data, err := io.ReadAll(io.LimitReader(file, MaxEvidenceUploadBytes+1))
	if err != nil {
		writeWorkspaceBadRequest(c, common.NewMessage("Failed to read uploaded image"))
		return
	}
	record, urlStr, err := StoreValidatedUpload(model.DB.WithContext(c.Request.Context()), userID, "catalog_asset", data)
	if err != nil {
		writeWorkspaceBadRequest(c, err)
		return
	}
	common.ApiSuccess(c, gin.H{
		"id":          record.ID,
		"url":         urlStr,
		"preview_url": middleware.SignWorkspaceMediaURL(urlStr, userID),
		"mime_type":   record.MimeType,
		"size_bytes":  record.SizeBytes,
	})
}

func ServeUpload(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		c.AbortWithStatus(http.StatusUnauthorized)
		return
	}
	uploadID := strings.TrimSpace(c.Param("id"))
	if uploadID == "" || strings.ContainsAny(uploadID, "/\\.") {
		c.AbortWithStatus(http.StatusNotFound)
		return
	}
	db := model.DB.WithContext(c.Request.Context())
	var record WorkspaceUpload
	if err := db.First(&record, "id = ?", uploadID).Error; err != nil {
		c.AbortWithStatus(http.StatusNotFound)
		return
	}
	if record.Purpose != "catalog_asset" && record.UserID != userID {
		allowed := false
		if c.GetInt("role") >= common.RoleAdminUser {
			allowed = authz.Can(userID, c.GetInt("role"), authz.WorkspaceAdminRead)
		}
		if !allowed {
			c.AbortWithStatus(http.StatusForbidden)
			return
		}
	}
	fullPath, err := ResolveUploadFilePath(&record)
	if err != nil {
		c.AbortWithStatus(http.StatusNotFound)
		return
	}
	c.Header("X-Content-Type-Options", "nosniff")
	c.Header("Content-Security-Policy", "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'")
	if record.Purpose == "catalog_asset" {
		c.Header("Cache-Control", "private, max-age=86400")
	} else {
		c.Header("Cache-Control", "private, max-age=3600")
	}
	c.File(fullPath)
}

func ListHelpArticles(c *gin.Context) {
	category := c.DefaultQuery("category", "all")
	if category != "all" && !slices.Contains(AllowedHelpCats, category) {
		writeWorkspaceBadRequest(c, common.NewMessage("Invalid help category"))
		return
	}
	search := strings.TrimSpace(c.Query("q"))
	db := model.DB.WithContext(c.Request.Context())
	q := db.Where("published = ?", true)
	if category != "all" {
		q = q.Where("category = ?", category)
	}
	var rows []HelpArticle
	if err := q.Order("sort_order asc, id asc").Find(&rows).Error; err != nil {
		common.ApiErrorStatus(c, http.StatusInternalServerError, common.NewMessage("Failed to load help manual"))
		return
	}
	if search != "" {
		term := strings.ToLower(search)
		filtered := make([]HelpArticle, 0, len(rows))
		for _, r := range rows {
			if strings.Contains(strings.ToLower(r.Title), term) || strings.Contains(strings.ToLower(r.ContentMarkdown), term) {
				filtered = append(filtered, r)
			}
		}
		rows = filtered
	}
	common.ApiSuccess(c, gin.H{"items": rows})
}

func GetSupportConfig(c *gin.Context) {
	cfg, err := LoadSupportConfig(model.DB.WithContext(c.Request.Context()))
	if err != nil {
		common.ApiErrorStatus(c, http.StatusInternalServerError, common.NewMessage("Failed to load support configuration"))
		return
	}
	common.ApiSuccess(c, cfg)
}
