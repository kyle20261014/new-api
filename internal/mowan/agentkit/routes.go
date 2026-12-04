package agentkit

import (
	"errors"
	"net/http"
	"strconv"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/internal/mowan/workspace"
	"github.com/QuantumNous/new-api/middleware"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/service/authz"
	"github.com/gin-gonic/gin"
)

// RegisterRoutes mounts all Wave-3 chat-agent-enhancements endpoints:
//   - User endpoints under /api/mowan/workspace/agent/*
//   - Admin skill report moderation under /api/mowan/admin/workspace/skills/reports*
//     (Casbin + PAT Scope protected via RequirePermission + DeclareAccessTokenPermissionRoute).
func RegisterRoutes(api *gin.RouterGroup) {
	grp := api.Group("/mowan/workspace/agent", middleware.DisableCache(), middleware.UserAuth())
	{
		// A16 — 29 Advanced Settings
		grp.GET("/settings", HandleGetSettings)
		grp.PUT("/settings", HandlePutSettings)
		grp.POST("/settings/reset", HandleResetSettings)

		// A17 — Hybrid Semantic Retrieval
		grp.POST("/retrieval/search", HandleSearchRetrieval)

		// A18 — Long-Term Memory, Guided Interview, Tidy & Incremental Rollback
		grp.GET("/memories", HandleListMemories)
		grp.POST("/memories", HandleCreateMemory)
		grp.PUT("/memories/:id", HandleUpdateMemory)
		grp.DELETE("/memories/:id", HandleDeleteMemory)
		grp.POST("/memories/interview/start", middleware.UserCriticalRateLimit("workspace-memory-interview"), HandleStartMemoryInterview)
		grp.POST("/memories/tidy", middleware.UserCriticalRateLimit("workspace-memory-tidy"), HandleRunMemoryTidy)
		grp.GET("/memories/tidy/logs", HandleListMemoryTidyLogs)
		grp.POST("/memories/tidy/:logId/rollback", HandleRollbackMemoryTidy)

		// A19 — Skills Plaza (Instant Resident/On-Demand, Free/Paid Tool Split, Polish, Import, Report)
		grp.GET("/skills", HandleListSkills)
		grp.GET("/skills/active", HandleGetActiveSkills)
		grp.POST("/skills", HandleCreateSkill)
		grp.PUT("/skills/:id", HandleUpdateSkill)
		grp.DELETE("/skills/:id", HandleDeleteSkill)
		grp.POST("/skills/:id/activate", HandleActivateSkill)
		grp.DELETE("/skills/:id/activate", HandleDeactivateSkill)
		grp.POST("/skills/:id/install", HandleInstallSkill)
		grp.POST("/skills/polish", middleware.UserCriticalRateLimit("workspace-skill-polish"), HandlePolishSkill)
		grp.POST("/skills/import/validate", HandleValidateSkillImport)
		grp.POST("/skills/:id/report", middleware.UserCriticalRateLimit("workspace-skill-report"), HandleReportSkill)
	}

	// Admin Official Skills & Skill Report Moderation (Casbin + PAT scope)
	adminGrp := api.Group("/mowan/admin/workspace", middleware.DisableCache(), middleware.TokenOperationAudit(), middleware.AdminAuth())
	registerAdminPermissionRoute(adminGrp, http.MethodGet, "/skills", authz.WorkspaceAdminRead, HandleAdminListSkills)
	registerAdminPermissionRoute(adminGrp, http.MethodPost, "/skills", authz.WorkspaceAdminWrite, HandleAdminCreateSkill)
	registerAdminPermissionRoute(adminGrp, http.MethodPost, "/skills/batch", authz.WorkspaceAdminWrite, HandleAdminBatchUpdateSkills)
	registerAdminPermissionRoute(adminGrp, http.MethodPut, "/skills/:id", authz.WorkspaceAdminWrite, HandleAdminUpdateSkill)
	registerAdminPermissionRoute(adminGrp, http.MethodDelete, "/skills/:id", authz.WorkspaceAdminWrite, HandleAdminDeleteSkill)
	registerAdminPermissionRoute(adminGrp, http.MethodGet, "/skills/reports", authz.WorkspaceAdminRead, HandleAdminListSkillReports)
	registerAdminPermissionRoute(adminGrp, http.MethodPut, "/skills/reports/:id", authz.WorkspaceAdminWrite, HandleAdminReviewSkillReport)
}

func registerAdminPermissionRoute(group *gin.RouterGroup, method, relativePath string, permission authz.Permission, handlers ...gin.HandlerFunc) {
	fullPath := strings.TrimRight(group.BasePath(), "/") + relativePath
	middleware.DeclareAccessTokenPermissionRoute(method, fullPath, permission)
	group.Handle(method, relativePath, append([]gin.HandlerFunc{middleware.RequirePermission(permission)}, handlers...)...)
}

func writeAgentError(c *gin.Context, err error) {
	var msg *common.Message
	if errors.As(err, &msg) {
		common.ApiErrorStatus(c, http.StatusBadRequest, msg)
		return
	}
	common.ApiErrorStatus(c, http.StatusInternalServerError, common.NewMessage("Workspace agent request failed"))
}

// ============================================================================
// A16 — Advanced Settings Handlers
// ============================================================================

func HandleGetSettings(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	settings, err := GetOrDefaultAdvancedSettings(model.DB, userID)
	if err != nil {
		writeAgentError(c, err)
		return
	}
	multiModel := strings.EqualFold(strings.TrimSpace(c.Query("multi_model")), "true")
	relayDefaults, _ := workspace.LoadChatRelayDefaults(model.DB)
	eff := ComputeEffectiveSettingsWithAdminDefault(settings, multiModel, relayDefaults.DefaultFailoverRetries)
	common.ApiSuccess(c, gin.H{
		"settings":  settings,
		"effective": eff,
		"limits": gin.H{
			"max_search_count":               MaxSearchCount,
			"max_history_turns":              MaxHistoryTurns,
			"min_chunk_threshold":            MinChunkThreshold,
			"max_chunk_threshold":            MaxChunkThreshold,
			"max_image_gen":                  MaxImageGen,
			"max_video_gen":                  MaxVideoGen,
			"max_audio_gen":                  MaxAudioGen,
			"max_tool_loops":                 MaxToolLoops,
			"min_submit_tokens":              MinSubmitTokens,
			"max_submit_tokens":              MaxSubmitTokens,
			"min_task_token_budget":          MinTaskBudget,
			"max_task_token_budget":          MaxTaskBudget,
			"min_failover_retries":           MinFailoverRetries,
			"max_failover_retries":           MaxFailoverRetries,
			"admin_default_failover_retries": relayDefaults.DefaultFailoverRetries,
		},
	})
}

func HandlePutSettings(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	// Default FailoverRetries to -1 (follow admin default) before decoding so older
	// callers omitting this field preserve follow-default semantics rather than forcing 0.
	payload := UserAdvancedSettings{
		FailoverRetries: FailoverRetriesFollowDefault,
	}
	if err := common.DecodeJson(c.Request.Body, &payload); err != nil {
		writeAgentError(c, common.NewMessage("Invalid advanced settings payload"))
		return
	}
	payload.UserID = userID
	if err := SaveAdvancedSettings(model.DB, &payload); err != nil {
		writeAgentError(c, err)
		return
	}
	relayDefaults, _ := workspace.LoadChatRelayDefaults(model.DB)
	eff := ComputeEffectiveSettingsWithAdminDefault(payload, false, relayDefaults.DefaultFailoverRetries)
	common.ApiSuccess(c, gin.H{
		"settings":  payload,
		"effective": eff,
	})
}

func HandleResetSettings(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	defaults := DefaultUserAdvancedSettings(userID)
	if err := SaveAdvancedSettings(model.DB, &defaults); err != nil {
		writeAgentError(c, err)
		return
	}
	relayDefaults, _ := workspace.LoadChatRelayDefaults(model.DB)
	common.ApiSuccess(c, gin.H{
		"settings":  defaults,
		"effective": ComputeEffectiveSettingsWithAdminDefault(defaults, false, relayDefaults.DefaultFailoverRetries),
	})
}

// ============================================================================
// A17 — Hybrid Retrieval Search Handler
// ============================================================================

func HandleSearchRetrieval(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	var req struct {
		ConversationID    string `json:"conversation_id"`
		CrossConversation bool   `json:"cross_conversation"`
		Query             string `json:"query"`
		Limit             int    `json:"limit"`
	}
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		writeAgentError(c, common.NewMessage("Invalid retrieval search payload"))
		return
	}
	settings, _ := GetOrDefaultAdvancedSettings(model.DB, userID)
	if req.CrossConversation && (!settings.HistoryRecall || !settings.CrossChatRecall) {
		writeAgentError(c, common.NewMessage("Cross-conversation recall requires both History Recall and Cross-Conversation Recall enabled"))
		return
	}
	hits, usedVec, err := SearchChunksHybrid(c.Request.Context(), model.DB, userID, req.ConversationID, req.CrossConversation, req.Query, req.Limit)
	if err != nil {
		writeAgentError(c, err)
		return
	}
	common.ApiSuccess(c, gin.H{
		"hits":        hits,
		"used_vector": usedVec,
	})
}

// ============================================================================
// A18 — Long-Term Memory Handlers
// ============================================================================

func HandleListMemories(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	items, err := ListActiveMemories(c.Request.Context(), model.DB, userID, c.Query("category"), c.Query("q"))
	if err != nil {
		writeAgentError(c, err)
		return
	}
	settings, _ := GetOrDefaultAdvancedSettings(model.DB, userID)
	common.ApiSuccess(c, gin.H{
		"items":                    items,
		"total":                    len(items),
		"long_term_memory_enabled": settings.LongTermMemory,
		"auto_recall_enabled":      settings.AutoRecall,
		"memory_bg_tidy_enabled":   settings.MemoryBgTidy,
	})
}

func HandleCreateMemory(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	var req struct {
		Category     string `json:"category"`
		Content      string `json:"content"`
		ImageAssetID string `json:"image_asset_id"`
		ImageURL     string `json:"image_url"`
	}
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		writeAgentError(c, common.NewMessage("Invalid memory payload"))
		return
	}
	item, err := CreateMemory(c.Request.Context(), model.DB, CreateMemoryInput{
		UserID:       userID,
		Category:     req.Category,
		Content:      req.Content,
		ImageAssetID: req.ImageAssetID,
		ImageURL:     req.ImageURL,
		Source:       MemorySourceManual,
	})
	if err != nil {
		writeAgentError(c, err)
		return
	}
	common.ApiSuccess(c, item)
}

func HandleUpdateMemory(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	var req UpdateMemoryInput
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		writeAgentError(c, common.NewMessage("Invalid memory update payload"))
		return
	}
	item, err := UpdateUserMemory(c.Request.Context(), model.DB, userID, c.Param("id"), req)
	if err != nil {
		writeAgentError(c, err)
		return
	}
	common.ApiSuccess(c, item)
}

func HandleDeleteMemory(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	if err := DeleteUserMemory(c.Request.Context(), model.DB, userID, c.Param("id")); err != nil {
		writeAgentError(c, err)
		return
	}
	common.ApiSuccess(c, gin.H{"deleted": true})
}

func HandleStartMemoryInterview(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	var req struct {
		ModelName string `json:"model_name"`
	}
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		writeAgentError(c, common.NewMessage("Invalid interview start payload"))
		return
	}
	if strings.TrimSpace(req.ModelName) == "" {
		// Fall back to first permitted chat model if caller omitted model_name.
		models, _, mErr := workspace.ListPermittedWorkspaceModels(c.Request.Context(), model.DB, userID)
		if mErr == nil {
			for _, m := range models {
				if m.Category == "chat" {
					req.ModelName = m.ModelName
					break
				}
			}
		}
	} else {
		if _, pErr := workspace.GetPermittedWorkspaceModel(c.Request.Context(), model.DB, userID, req.ModelName); pErr != nil {
			writeAgentError(c, pErr)
			return
		}
	}
	res, err := StartMemoryInterview(c.Request.Context(), model.DB, userID, req.ModelName)
	if err != nil {
		writeAgentError(c, err)
		return
	}
	common.ApiSuccess(c, res)
}

func HandleRunMemoryTidy(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	entry, err := RunMemoryTidy(c.Request.Context(), model.DB, userID, TidyTriggerManual, nil)
	if err != nil {
		writeAgentError(c, err)
		return
	}
	common.ApiSuccess(c, entry)
}

func HandleListMemoryTidyLogs(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	limit, _ := strconv.Atoi(c.DefaultQuery("limit", "30"))
	logs, err := ListMemoryTidyLogs(c.Request.Context(), model.DB, userID, limit)
	if err != nil {
		writeAgentError(c, err)
		return
	}
	common.ApiSuccess(c, gin.H{"items": logs})
}

func HandleRollbackMemoryTidy(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	entry, restored, err := RollbackMemoryTidy(c.Request.Context(), model.DB, userID, c.Param("logId"))
	if err != nil {
		writeAgentError(c, err)
		return
	}
	common.ApiSuccess(c, gin.H{
		"log":            entry,
		"restored_count": restored,
	})
}

// ============================================================================
// A19 — Skills Plaza Handlers
// ============================================================================

func HandleListSkills(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	isAdmin := c.GetInt("role") >= common.RoleAdminUser
	items, err := ListSkillsForUser(c.Request.Context(), model.DB, userID, isAdmin, ListSkillsFilter{
		Source:   c.DefaultQuery("source", "all"),
		Category: c.DefaultQuery("category", "all"),
		Query:    c.Query("q"),
		SortBy:   c.DefaultQuery("sort", "composite"),
	})
	if err != nil {
		writeAgentError(c, err)
		return
	}
	active, _ := GetActiveSkillsForUser(c.Request.Context(), model.DB, userID)
	common.ApiSuccess(c, gin.H{
		"items":      items,
		"active":     active,
		"categories": AllowedSkillCategories,
	})
}

func HandleGetActiveSkills(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	active, err := GetActiveSkillsForUser(c.Request.Context(), model.DB, userID)
	if err != nil {
		writeAgentError(c, err)
		return
	}
	common.ApiSuccess(c, active)
}

func HandleCreateSkill(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	var req UpsertSkillInput
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		writeAgentError(c, common.NewMessage("Invalid skill payload"))
		return
	}
	authorName := c.GetString("username")
	if authorName == "" {
		if u, uErr := model.GetUserById(userID, false); uErr == nil && u != nil {
			authorName = u.DisplayName
			if authorName == "" {
				authorName = u.Username
			}
		}
	}
	view, err := CreateUserSkill(c.Request.Context(), model.DB, userID, authorName, req)
	if err != nil {
		writeAgentError(c, err)
		return
	}
	common.ApiSuccess(c, view)
}

func HandleUpdateSkill(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	var req UpsertSkillInput
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		writeAgentError(c, common.NewMessage("Invalid skill update payload"))
		return
	}
	view, err := UpdateUserSkill(c.Request.Context(), model.DB, userID, c.Param("id"), req)
	if err != nil {
		writeAgentError(c, err)
		return
	}
	common.ApiSuccess(c, view)
}

func HandleDeleteSkill(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	if err := DeleteUserSkill(c.Request.Context(), model.DB, userID, c.Param("id")); err != nil {
		writeAgentError(c, err)
		return
	}
	common.ApiSuccess(c, gin.H{"deleted": true})
}

func HandleActivateSkill(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	var req ActivateSkillInput
	_ = common.DecodeJson(c.Request.Body, &req)
	res, err := ActivateUserSkill(c.Request.Context(), model.DB, userID, c.Param("id"), req)
	if err != nil {
		writeAgentError(c, err)
		return
	}
	common.ApiSuccess(c, res)
}

func HandleDeactivateSkill(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	active, err := DeactivateUserSkill(c.Request.Context(), model.DB, userID, c.Param("id"))
	if err != nil {
		writeAgentError(c, err)
		return
	}
	common.ApiSuccess(c, gin.H{"deactivated": true, "active": active})
}

func HandleInstallSkill(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	authorName := c.GetString("username")
	if authorName == "" {
		if u, uErr := model.GetUserById(userID, false); uErr == nil && u != nil {
			authorName = u.DisplayName
			if authorName == "" {
				authorName = u.Username
			}
		}
	}
	copied, err := InstallUserSkill(c.Request.Context(), model.DB, userID, authorName, c.Param("id"))
	if err != nil {
		var msg *common.Message
		if errors.Is(err, ErrSkillNotFound) {
			if errors.As(err, &msg) {
				common.ApiErrorStatus(c, http.StatusNotFound, msg)
				return
			}
			common.ApiErrorStatus(c, http.StatusNotFound, common.NewMessage("Skill not found"))
			return
		}
		if errors.Is(err, ErrSkillForbidden) {
			if errors.As(err, &msg) {
				common.ApiErrorStatus(c, http.StatusForbidden, msg)
				return
			}
			common.ApiErrorStatus(c, http.StatusForbidden, common.NewMessage("This skill cannot be copied or installed"))
			return
		}
		writeAgentError(c, err)
		return
	}
	common.ApiSuccess(c, copied)
}

func HandlePolishSkill(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	var req struct {
		ModelName  string `json:"model_name"`
		Content    string `json:"content"`
		TargetMode string `json:"target_mode"`
	}
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		writeAgentError(c, common.NewMessage("Invalid polish payload"))
		return
	}
	if strings.TrimSpace(req.ModelName) == "" {
		models, _, mErr := workspace.ListPermittedWorkspaceModels(c.Request.Context(), model.DB, userID)
		if mErr == nil {
			for _, m := range models {
				if m.Category == "chat" {
					req.ModelName = m.ModelName
					break
				}
			}
		}
	}
	res, err := PolishSkillContent(c.Request.Context(), model.DB, userID, req.ModelName, req.Content, req.TargetMode)
	if err != nil {
		writeAgentError(c, err)
		return
	}
	common.ApiSuccess(c, res)
}

func HandleValidateSkillImport(c *gin.Context) {
	if c.GetInt("id") <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	var req struct {
		Filename   string `json:"filename"`
		RawText    string `json:"raw_text"`
		TargetMode string `json:"target_mode"`
	}
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		writeAgentError(c, common.NewMessage("Invalid import payload"))
		return
	}
	parsed := ParseSkillImportText(req.Filename, req.RawText, req.TargetMode)
	common.ApiSuccess(c, parsed)
}

func HandleReportSkill(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	var req struct {
		Reason string `json:"reason"`
		Detail string `json:"detail"`
	}
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		writeAgentError(c, common.NewMessage("Invalid report payload"))
		return
	}
	rep, err := CreateSkillReport(c.Request.Context(), model.DB, userID, c.Param("id"), req.Reason, req.Detail)
	if err != nil {
		writeAgentError(c, err)
		return
	}
	common.ApiSuccess(c, rep)
}

// ============================================================================
// Admin Official Skills & Moderation Handlers (Casbin + PAT Scope Protected)
// ============================================================================

func HandleAdminListSkills(c *gin.Context) {
	items, err := AdminListSkills(c.Request.Context(), model.DB, c.DefaultQuery("source", "official"), c.Query("q"))
	if err != nil {
		writeAgentError(c, err)
		return
	}
	viewerID := c.GetInt("id")
	for i := range items {
		items[i].Avatar = signSkillMediaURL(items[i].Avatar, viewerID)
		items[i].AuthorAvatar = signSkillMediaURL(items[i].AuthorAvatar, viewerID)
	}
	common.ApiSuccess(c, gin.H{"items": items})
}

func HandleAdminCreateSkill(c *gin.Context) {
	adminID := c.GetInt("id")
	var req AdminUpsertSkillInput
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		writeAgentError(c, common.NewMessage("Invalid skill payload"))
		return
	}
	created, err := AdminCreateOfficialSkill(c.Request.Context(), model.DB, adminID, req)
	if err != nil {
		writeAgentError(c, err)
		return
	}
	common.ApiSuccess(c, created)
}

func HandleAdminBatchUpdateSkills(c *gin.Context) {
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 128*1024)
	var req AdminBatchSkillsInput
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		writeAgentError(c, common.NewMessage("Invalid batch skill payload"))
		return
	}
	updated, err := AdminBatchUpdateSkills(c.Request.Context(), model.DB, req)
	if err != nil {
		writeAgentError(c, err)
		return
	}
	common.ApiSuccess(c, gin.H{"updated": updated})
}

func HandleAdminUpdateSkill(c *gin.Context) {
	var req AdminUpsertSkillInput
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		writeAgentError(c, common.NewMessage("Invalid skill payload"))
		return
	}
	updated, err := AdminUpdateSkill(c.Request.Context(), model.DB, c.Param("id"), req)
	if err != nil {
		writeAgentError(c, err)
		return
	}
	viewerID := c.GetInt("id")
	updated.Avatar = signSkillMediaURL(updated.Avatar, viewerID)
	updated.AuthorAvatar = signSkillMediaURL(updated.AuthorAvatar, viewerID)
	common.ApiSuccess(c, updated)
}

func HandleAdminDeleteSkill(c *gin.Context) {
	if err := AdminDeleteSkill(c.Request.Context(), model.DB, c.Param("id")); err != nil {
		writeAgentError(c, err)
		return
	}
	common.ApiSuccess(c, gin.H{"deleted": true})
}

func HandleAdminListSkillReports(c *gin.Context) {
	items, err := AdminListSkillReports(c.Request.Context(), model.DB, c.DefaultQuery("status", "all"))
	if err != nil {
		writeAgentError(c, err)
		return
	}
	common.ApiSuccess(c, gin.H{"items": items})
}

func HandleAdminReviewSkillReport(c *gin.Context) {
	adminID := c.GetInt("id")
	reportID, err := strconv.ParseInt(strings.TrimSpace(c.Param("id")), 10, 64)
	if err != nil || reportID <= 0 {
		writeAgentError(c, common.NewMessage("Invalid report ID"))
		return
	}
	var req struct {
		Status    string `json:"status"`
		AdminNote string `json:"admin_note"`
		HideSkill bool   `json:"hide_skill"`
	}
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		writeAgentError(c, common.NewMessage("Invalid review payload"))
		return
	}
	rep, err := AdminReviewSkillReport(c.Request.Context(), model.DB, adminID, reportID, req.Status, req.AdminNote, req.HideSkill)
	if err != nil {
		writeAgentError(c, err)
		return
	}
	common.ApiSuccess(c, rep)
}
