package workspace

import (
	"fmt"
	"net/http"
	"slices"
	"sort"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/middleware"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

type AdminModelView struct {
	ModelName        string              `json:"model_name"`
	ConfiguredActive bool                `json:"configured_active"`
	Meta             *ModelWorkspaceMeta `json:"meta,omitempty"`
}

func AdminListModels(c *gin.Context) {
	db := model.DB.WithContext(c.Request.Context())
	var abilities []model.Ability
	_ = db.Select("model").Where("enabled = ?", true).Find(&abilities).Error
	configuredSet := make(map[string]bool, len(abilities))
	for _, a := range abilities {
		if strings.TrimSpace(a.Model) != "" {
			configuredSet[a.Model] = true
		}
	}

	var metas []ModelWorkspaceMeta
	if err := db.Order("sort_order asc, id asc").Find(&metas).Error; err != nil {
		common.ApiErrorStatus(c, http.StatusInternalServerError, common.NewMessage("Failed to list workspace model metadata"))
		return
	}
	metaByName := make(map[string]ModelWorkspaceMeta, len(metas))
	allNames := make(map[string]struct{}, len(configuredSet)+len(metas))
	for name := range configuredSet {
		allNames[name] = struct{}{}
	}
	for _, m := range metas {
		metaByName[m.ModelName] = m
		allNames[m.ModelName] = struct{}{}
	}

	sortedNames := make([]string, 0, len(allNames))
	for name := range allNames {
		sortedNames = append(sortedNames, name)
	}
	sort.Strings(sortedNames)

	viewerID := c.GetInt("id")
	items := make([]AdminModelView, 0, len(sortedNames))
	for _, name := range sortedNames {
		var ptr *ModelWorkspaceMeta
		if m, ok := metaByName[name]; ok {
			copyM := m
			if viewerID > 0 && strings.HasPrefix(copyM.IconURL, "/api/mowan/workspace/uploads/") {
				copyM.IconURL = middleware.SignWorkspaceMediaURL(copyM.IconURL, viewerID)
			}
			ptr = &copyM
		}
		items = append(items, AdminModelView{
			ModelName:        name,
			ConfiguredActive: configuredSet[name],
			Meta:             ptr,
		})
	}
	common.ApiSuccess(c, gin.H{"items": items})
}

func AdminUpsertModelMeta(c *gin.Context) {
	var req struct {
		ModelName       string `json:"model_name"`
		Category        string `json:"category"`
		DisplayName     string `json:"display_name"`
		Vendor          string `json:"vendor"`
		IconURL         string `json:"icon_url"`
		Summary         string `json:"summary"`
		GuideMarkdown   string `json:"guide_markdown"`
		IsNew           bool   `json:"is_new"`
		SortOrder       int    `json:"sort_order"`
		ParamSchemaJSON string `json:"param_schema_json"`
		Enabled         *bool  `json:"enabled"`
	}
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		writeWorkspaceBadRequest(c, common.NewMessage("Invalid model metadata payload"))
		return
	}
	modelName := strings.TrimSpace(req.ModelName)
	if paramName := strings.TrimSpace(c.Param("model_name")); paramName != "" && modelName == "" {
		modelName = paramName
	}
	if modelName == "" || utf8.RuneCountInString(modelName) > 191 {
		writeWorkspaceBadRequest(c, common.NewMessage("Model name is required"))
		return
	}
	cat := strings.TrimSpace(req.Category)
	if cat != "" && !slices.Contains(AllowedCategories, cat) {
		writeWorkspaceBadRequest(c, common.NewMessage("Invalid model category"))
		return
	}
	schemaStr := strings.TrimSpace(req.ParamSchemaJSON)
	if schemaStr != "" {
		var probe any
		if err := common.UnmarshalJsonStr(schemaStr, &probe); err != nil {
			writeWorkspaceBadRequest(c, common.NewMessage("param_schema_json must be valid JSON"))
			return
		}
	}
	enabled := true
	if req.Enabled != nil {
		enabled = *req.Enabled
	}
	now := time.Now().Unix()
	row := ModelWorkspaceMeta{
		ModelName:       modelName,
		Category:        cat,
		DisplayName:     strings.TrimSpace(req.DisplayName),
		Vendor:          strings.TrimSpace(req.Vendor),
		IconURL:         NormalizeCatalogAssetURL(req.IconURL, 512),
		Summary:         strings.TrimSpace(req.Summary),
		GuideMarkdown:   req.GuideMarkdown,
		IsNew:           req.IsNew,
		SortOrder:       req.SortOrder,
		ParamSchemaJSON: schemaStr,
		Enabled:         enabled,
		UpdatedAt:       now,
	}
	db := model.DB.WithContext(c.Request.Context())
	if err := db.Clauses(clause.OnConflict{
		Columns: []clause.Column{{Name: "model_name"}},
		DoUpdates: clause.AssignmentColumns([]string{
			"category",
			"display_name",
			"vendor",
			"icon_url",
			"summary",
			"guide_markdown",
			"is_new",
			"sort_order",
			"param_schema_json",
			"enabled",
			"updated_at",
		}),
	}).Create(&row).Error; err != nil {
		common.ApiErrorStatus(c, http.StatusInternalServerError, common.NewMessage("Failed to save model metadata"))
		return
	}
	var saved ModelWorkspaceMeta
	_ = db.First(&saved, "model_name = ?", modelName).Error
	if viewerID := c.GetInt("id"); viewerID > 0 && strings.HasPrefix(saved.IconURL, "/api/mowan/workspace/uploads/") {
		saved.IconURL = middleware.SignWorkspaceMediaURL(saved.IconURL, viewerID)
	}
	common.ApiSuccess(c, saved)
}

func AdminDeleteModelMeta(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		writeWorkspaceBadRequest(c, common.NewMessage("Invalid metadata ID"))
		return
	}
	if err := model.DB.WithContext(c.Request.Context()).Delete(&ModelWorkspaceMeta{}, "id = ?", id).Error; err != nil {
		common.ApiErrorStatus(c, http.StatusInternalServerError, common.NewMessage("Failed to delete model metadata"))
		return
	}
	common.ApiSuccess(c, gin.H{"deleted": id})
}

func AdminListHelpArticles(c *gin.Context) {
	var rows []HelpArticle
	if err := model.DB.WithContext(c.Request.Context()).Order("sort_order asc, id asc").Find(&rows).Error; err != nil {
		common.ApiErrorStatus(c, http.StatusInternalServerError, common.NewMessage("Failed to list help articles"))
		return
	}
	common.ApiSuccess(c, gin.H{"items": rows})
}

func AdminCreateHelpArticle(c *gin.Context) {
	var req struct {
		Category        string `json:"category"`
		Title           string `json:"title"`
		ContentMarkdown string `json:"content_markdown"`
		SortOrder       int    `json:"sort_order"`
		Published       *bool  `json:"published"`
	}
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		writeWorkspaceBadRequest(c, common.NewMessage("Invalid help article payload"))
		return
	}
	if !slices.Contains(AllowedHelpCats, req.Category) {
		writeWorkspaceBadRequest(c, common.NewMessage("Invalid help article category"))
		return
	}
	title := strings.TrimSpace(req.Title)
	content := strings.TrimSpace(req.ContentMarkdown)
	if title == "" || utf8.RuneCountInString(title) > 250 || content == "" {
		writeWorkspaceBadRequest(c, common.NewMessage("Help article title and content are required"))
		return
	}
	pub := true
	if req.Published != nil {
		pub = *req.Published
	}
	row := HelpArticle{
		Category:        req.Category,
		Title:           title,
		ContentMarkdown: content,
		SortOrder:       req.SortOrder,
		Published:       pub,
	}
	if err := model.DB.WithContext(c.Request.Context()).Create(&row).Error; err != nil {
		common.ApiErrorStatus(c, http.StatusInternalServerError, common.NewMessage("Failed to create help article"))
		return
	}
	common.ApiSuccess(c, row)
}

func AdminUpdateHelpArticle(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		writeWorkspaceBadRequest(c, common.NewMessage("Invalid help article ID"))
		return
	}
	var req struct {
		Category        string `json:"category"`
		Title           string `json:"title"`
		ContentMarkdown string `json:"content_markdown"`
		SortOrder       int    `json:"sort_order"`
		Published       *bool  `json:"published"`
	}
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		writeWorkspaceBadRequest(c, common.NewMessage("Invalid help article payload"))
		return
	}
	if !slices.Contains(AllowedHelpCats, req.Category) {
		writeWorkspaceBadRequest(c, common.NewMessage("Invalid help article category"))
		return
	}
	title := strings.TrimSpace(req.Title)
	content := strings.TrimSpace(req.ContentMarkdown)
	if title == "" || utf8.RuneCountInString(title) > 250 || content == "" {
		writeWorkspaceBadRequest(c, common.NewMessage("Help article title and content are required"))
		return
	}
	db := model.DB.WithContext(c.Request.Context())
	var row HelpArticle
	if err := db.First(&row, "id = ?", id).Error; err != nil {
		common.ApiErrorStatus(c, http.StatusNotFound, common.NewMessage("Help article not found"))
		return
	}
	row.Category = req.Category
	row.Title = title
	row.ContentMarkdown = content
	row.SortOrder = req.SortOrder
	if req.Published != nil {
		row.Published = *req.Published
	}
	row.UpdatedAt = time.Now().Unix()
	if err := db.Save(&row).Error; err != nil {
		common.ApiErrorStatus(c, http.StatusInternalServerError, common.NewMessage("Failed to update help article"))
		return
	}
	common.ApiSuccess(c, row)
}

func AdminDeleteHelpArticle(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		writeWorkspaceBadRequest(c, common.NewMessage("Invalid help article ID"))
		return
	}
	if err := model.DB.WithContext(c.Request.Context()).Delete(&HelpArticle{}, "id = ?", id).Error; err != nil {
		common.ApiErrorStatus(c, http.StatusInternalServerError, common.NewMessage("Failed to delete help article"))
		return
	}
	common.ApiSuccess(c, gin.H{"deleted": id})
}

func AdminListMessages(c *gin.Context) {
	var rows []SiteMessage
	if err := model.DB.WithContext(c.Request.Context()).Order("id desc").Limit(200).Find(&rows).Error; err != nil {
		common.ApiErrorStatus(c, http.StatusInternalServerError, common.NewMessage("Failed to list site messages"))
		return
	}
	common.ApiSuccess(c, gin.H{"items": rows})
}

func AdminCreateMessage(c *gin.Context) {
	var req struct {
		UserID   int    `json:"user_id"` // 0 = broadcast, >0 = targeted
		Category string `json:"category"`
		Title    string `json:"title"`
		Content  string `json:"content"`
	}
	if err := common.DecodeJson(c.Request.Body, &req); err != nil || req.UserID < 0 {
		writeWorkspaceBadRequest(c, common.NewMessage("Invalid site message payload"))
		return
	}
	msg, err := SendSiteMessage(model.DB.WithContext(c.Request.Context()), req.UserID, req.Category, req.Title, req.Content, c.GetInt("id"))
	if err != nil {
		writeWorkspaceBadRequest(c, err)
		return
	}
	common.ApiSuccess(c, msg)
}

func AdminDeleteMessage(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		writeWorkspaceBadRequest(c, common.NewMessage("Invalid message ID"))
		return
	}
	db := model.DB.WithContext(c.Request.Context())
	err = db.Transaction(func(tx *gorm.DB) error {
		if err := tx.Delete(&SiteMessageState{}, "message_id = ?", id).Error; err != nil {
			return err
		}
		return tx.Delete(&SiteMessage{}, "id = ?", id).Error
	})
	if err != nil {
		common.ApiErrorStatus(c, http.StatusInternalServerError, common.NewMessage("Failed to delete site message"))
		return
	}
	common.ApiSuccess(c, gin.H{"deleted": id})
}

func AdminListComplaints(c *gin.Context) {
	status := strings.TrimSpace(c.Query("status"))
	db := model.DB.WithContext(c.Request.Context())
	q := db.Model(&Complaint{})
	if status != "" && status != "all" {
		q = q.Where("status = ?", status)
	}
	var rows []Complaint
	if err := q.Order("id desc").Limit(200).Find(&rows).Error; err != nil {
		common.ApiErrorStatus(c, http.StatusInternalServerError, common.NewMessage("Failed to list complaints"))
		return
	}
	common.ApiSuccess(c, gin.H{"items": rows})
}

func AdminReplyComplaint(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		writeWorkspaceBadRequest(c, common.NewMessage("Invalid complaint ID"))
		return
	}
	var req struct {
		Status     string `json:"status"`
		AdminReply string `json:"admin_reply"`
	}
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		writeWorkspaceBadRequest(c, common.NewMessage("Invalid reply payload"))
		return
	}
	status := strings.TrimSpace(req.Status)
	if status == "" {
		status = "resolved"
	}
	if !slices.Contains(AllowedTicketStatus, status) {
		writeWorkspaceBadRequest(c, common.NewMessage("Invalid ticket status"))
		return
	}
	reply := strings.TrimSpace(req.AdminReply)
	if utf8.RuneCountInString(reply) > 4000 {
		writeWorkspaceBadRequest(c, common.NewMessage("Reply content is too long"))
		return
	}

	adminID := c.GetInt("id")
	db := model.DB.WithContext(c.Request.Context())
	var updated Complaint
	err = db.Transaction(func(tx *gorm.DB) error {
		if err := tx.First(&updated, "id = ?", id).Error; err != nil {
			return err
		}
		prevReply := updated.AdminReply
		now := time.Now().Unix()
		updated.Status = status
		updated.AdminReply = reply
		updated.RepliedBy = adminID
		updated.RepliedAt = now
		updated.UpdatedAt = now
		if err := tx.Save(&updated).Error; err != nil {
			return err
		}
		if reply != "" && reply != prevReply {
			msgTitle := fmt.Sprintf("服务投诉处理进展：%s", updated.Title)
			if len([]rune(msgTitle)) > 180 {
				msgTitle = string([]rune(msgTitle)[:180])
			}
			_, err := SendSiteMessage(tx, updated.UserID, "feedback", msgTitle, reply, adminID)
			return err
		}
		return nil
	})
	if err != nil {
		common.ApiErrorStatus(c, http.StatusNotFound, common.NewMessage("Failed to update complaint"))
		return
	}
	common.ApiSuccess(c, updated)
}

func AdminListFeedbacks(c *gin.Context) {
	status := strings.TrimSpace(c.Query("status"))
	db := model.DB.WithContext(c.Request.Context())
	q := db.Model(&Feedback{})
	if status != "" && status != "all" {
		q = q.Where("status = ?", status)
	}
	var rows []Feedback
	if err := q.Order("id desc").Limit(200).Find(&rows).Error; err != nil {
		common.ApiErrorStatus(c, http.StatusInternalServerError, common.NewMessage("Failed to list feedbacks"))
		return
	}
	common.ApiSuccess(c, gin.H{"items": rows})
}

func AdminReplyFeedback(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		writeWorkspaceBadRequest(c, common.NewMessage("Invalid feedback ID"))
		return
	}
	var req struct {
		Status     string `json:"status"`
		AdminReply string `json:"admin_reply"`
	}
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		writeWorkspaceBadRequest(c, common.NewMessage("Invalid reply payload"))
		return
	}
	status := strings.TrimSpace(req.Status)
	if status == "" {
		status = "resolved"
	}
	if !slices.Contains(AllowedTicketStatus, status) {
		writeWorkspaceBadRequest(c, common.NewMessage("Invalid ticket status"))
		return
	}
	reply := strings.TrimSpace(req.AdminReply)
	if utf8.RuneCountInString(reply) > 4000 {
		writeWorkspaceBadRequest(c, common.NewMessage("Reply content is too long"))
		return
	}

	adminID := c.GetInt("id")
	db := model.DB.WithContext(c.Request.Context())
	var updated Feedback
	err = db.Transaction(func(tx *gorm.DB) error {
		if err := tx.First(&updated, "id = ?", id).Error; err != nil {
			return err
		}
		prevReply := updated.AdminReply
		now := time.Now().Unix()
		updated.Status = status
		updated.AdminReply = reply
		updated.RepliedBy = adminID
		updated.RepliedAt = now
		updated.UpdatedAt = now
		if err := tx.Save(&updated).Error; err != nil {
			return err
		}
		if reply != "" && reply != prevReply {
			msgTitle := fmt.Sprintf("意见反馈回复：%s", updated.Title)
			if len([]rune(msgTitle)) > 180 {
				msgTitle = string([]rune(msgTitle)[:180])
			}
			_, err := SendSiteMessage(tx, updated.UserID, "feedback", msgTitle, reply, adminID)
			return err
		}
		return nil
	})
	if err != nil {
		common.ApiErrorStatus(c, http.StatusNotFound, common.NewMessage("Failed to update feedback"))
		return
	}
	common.ApiSuccess(c, updated)
}

func AdminGetSupportConfig(c *gin.Context) {
	cfg, err := LoadSupportConfig(model.DB.WithContext(c.Request.Context()))
	if err != nil {
		common.ApiErrorStatus(c, http.StatusInternalServerError, common.NewMessage("Failed to load support configuration"))
		return
	}
	common.ApiSuccess(c, cfg)
}

func AdminUpdateSupportConfig(c *gin.Context) {
	var cfg SupportConfig
	if err := common.DecodeJson(c.Request.Body, &cfg); err != nil {
		writeWorkspaceBadRequest(c, common.NewMessage("Invalid support configuration payload"))
		return
	}
	if err := SaveSupportConfig(model.DB.WithContext(c.Request.Context()), cfg); err != nil {
		writeWorkspaceBadRequest(c, err)
		return
	}
	common.ApiSuccess(c, cfg)
}

func AdminGetRelayDefaults(c *gin.Context) {
	cfg, err := LoadChatRelayDefaults(model.DB.WithContext(c.Request.Context()))
	if err != nil {
		common.ApiErrorStatus(c, http.StatusInternalServerError, common.NewMessage("Failed to load workspace relay defaults"))
		return
	}
	common.ApiSuccess(c, cfg)
}

func AdminUpdateRelayDefaults(c *gin.Context) {
	var cfg ChatRelayDefaults
	if err := common.DecodeJson(c.Request.Body, &cfg); err != nil {
		writeWorkspaceBadRequest(c, common.NewMessage("Invalid workspace relay defaults payload"))
		return
	}
	if cfg.InjectModelIdentity == nil {
		cfg.InjectModelIdentity = boolPtr(true)
	}
	if err := SaveChatRelayDefaults(model.DB.WithContext(c.Request.Context()), cfg); err != nil {
		writeWorkspaceBadRequest(c, err)
		return
	}
	common.ApiSuccess(c, cfg)
}

func AdminGetDisabledModels(c *gin.Context) {
	cfg, err := LoadDisabledModelsConfig(model.DB.WithContext(c.Request.Context()))
	if err != nil {
		common.ApiErrorStatus(c, http.StatusInternalServerError, common.NewMessage("Failed to load workspace disabled models"))
		return
	}
	common.ApiSuccess(c, cfg)
}

func AdminUpdateDisabledModels(c *gin.Context) {
	var cfg DisabledModelsConfig
	if err := common.DecodeJson(c.Request.Body, &cfg); err != nil {
		writeWorkspaceBadRequest(c, common.NewMessage("Invalid disabled models payload"))
		return
	}
	saved, err := SaveDisabledModelsConfig(model.DB.WithContext(c.Request.Context()), cfg)
	if err != nil {
		writeWorkspaceBadRequest(c, err)
		return
	}
	common.ApiSuccess(c, saved)
}
