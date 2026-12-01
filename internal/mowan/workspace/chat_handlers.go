package workspace

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"html"
	"io"
	"net/http"
	"net/url"
	"slices"
	"sort"
	"strconv"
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

// ============================================================================
// Conversation History CRUD, Search, Transfer, Merge & Export (A8)
// ============================================================================

type ConversationListItem struct {
	WorkspaceConversation
	MessageCount int64  `json:"message_count"`
	Snippet      string `json:"snippet,omitempty"`
}

func ListConversations(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	modelFilter := strings.TrimSpace(c.Query("model"))
	queryText := strings.TrimSpace(c.Query("q"))
	limit, _ := strconv.Atoi(c.DefaultQuery("limit", "100"))
	if limit <= 0 || limit > 200 {
		limit = 100
	}

	db := model.DB.WithContext(c.Request.Context())
	q := db.Model(&WorkspaceConversation{}).Where("user_id = ?", userID)
	if modelFilter != "" {
		q = q.Where("model_name = ?", modelFilter)
	}

	snippetByConv := map[string]string{}
	if queryText != "" {
		like := "%" + queryText + "%"
		var matchedMsgRows []struct {
			ConversationID string
			Content        string
		}
		_ = db.Model(&WorkspaceMessage{}).
			Select("conversation_id, content").
			Where("user_id = ? AND content LIKE ?", userID, like).
			Order("created_at desc").
			Limit(300).
			Find(&matchedMsgRows).Error
		matchedConvIDs := make([]string, 0, len(matchedMsgRows))
		for _, r := range matchedMsgRows {
			if _, exists := snippetByConv[r.ConversationID]; !exists {
				snippetByConv[r.ConversationID] = truncateRunes(strings.ReplaceAll(strings.TrimSpace(r.Content), "\n", " "), 100)
				matchedConvIDs = append(matchedConvIDs, r.ConversationID)
			}
		}
		if len(matchedConvIDs) > 0 {
			q = q.Where("title LIKE ? OR id IN ?", like, matchedConvIDs)
		} else {
			q = q.Where("title LIKE ?", like)
		}
	}

	var rows []WorkspaceConversation
	if err := q.Order("pinned desc, last_message_at desc, updated_at desc").Limit(limit).Find(&rows).Error; err != nil {
		common.ApiErrorStatus(c, http.StatusInternalServerError, common.NewMessage("Failed to load conversations"))
		return
	}
	ids := make([]string, 0, len(rows))
	for _, r := range rows {
		ids = append(ids, r.ID)
	}
	countsByConv := map[string]int64{}
	if len(ids) > 0 {
		var counts []struct {
			ConversationID string
			Cnt            int64
		}
		_ = db.Model(&WorkspaceMessage{}).
			Select("conversation_id, count(*) as cnt").
			Where("user_id = ? AND conversation_id IN ?", userID, ids).
			Group("conversation_id").
			Scan(&counts).Error
		for _, row := range counts {
			countsByConv[row.ConversationID] = row.Cnt
		}
	}
	items := make([]ConversationListItem, 0, len(rows))
	for _, r := range rows {
		items = append(items, ConversationListItem{
			WorkspaceConversation: r,
			MessageCount:          countsByConv[r.ID],
			Snippet:               snippetByConv[r.ID],
		})
	}
	common.ApiSuccess(c, gin.H{"items": items})
}

func CreateConversation(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	var req struct {
		ModelName    string `json:"model_name"`
		Title        string `json:"title"`
		SystemPrompt string `json:"system_prompt"`
		SpeedTier    string `json:"speed_tier"`
	}
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		writeWorkspaceBadRequest(c, common.NewMessage("Invalid conversation payload"))
		return
	}
	req.ModelName = strings.TrimSpace(req.ModelName)
	if req.ModelName == "" {
		writeWorkspaceBadRequest(c, common.NewMessage("Model name is required"))
		return
	}
	modelItem, err := findPermittedModel(c.Request.Context(), model.DB, userID, req.ModelName)
	if err != nil {
		writeWorkspaceBadRequest(c, err)
		return
	}
	if modelItem.Category != "chat" {
		writeWorkspaceBadRequest(c, common.NewMessage("Selected model is not a chat model"))
		return
	}
	title := strings.TrimSpace(req.Title)
	if utf8.RuneCountInString(title) > 120 {
		title = truncateRunes(title, 120)
	}
	now := time.Now().Unix()
	conv := WorkspaceConversation{
		ID:            "conv_" + strings.ReplaceAll(common.GetUUID(), "-", ""),
		UserID:        userID,
		ModelName:     req.ModelName,
		Title:         title,
		SystemPrompt:  strings.TrimSpace(req.SystemPrompt),
		SpeedTier:     strings.TrimSpace(req.SpeedTier),
		Meta:          JSONAnyMap{},
		LastMessageAt: now,
		CreatedAt:     now,
		UpdatedAt:     now,
	}
	if err := model.DB.WithContext(c.Request.Context()).Create(&conv).Error; err != nil {
		common.ApiErrorStatus(c, http.StatusInternalServerError, common.NewMessage("Failed to create conversation"))
		return
	}
	common.ApiSuccess(c, conv)
}

func signWorkspaceMediaValue(v any, userID int) any {
	switch cur := v.(type) {
	case map[string]any:
		for k, val := range cur {
			switch k {
			case "url", "image_url", "output_url", "download_url":
				if s, ok := val.(string); ok && s != "" {
					cur[k] = middleware.SignWorkspaceMediaURL(s, userID)
				}
			default:
				cur[k] = signWorkspaceMediaValue(val, userID)
			}
		}
		return cur
	case []any:
		for i := range cur {
			cur[i] = signWorkspaceMediaValue(cur[i], userID)
		}
		return cur
	default:
		return v
	}
}

// SignMessageMediaURLs refreshes short-lived HMAC signatures on all workspace asset/media
// URLs carried in message attachments and structured artifacts before returning to browsers.
func SignMessageMediaURLs(msg *WorkspaceMessage, userID int) {
	if msg == nil || userID <= 0 {
		return
	}
	for j := range msg.Attachments {
		if msg.Attachments[j].URL != "" {
			msg.Attachments[j].URL = middleware.SignWorkspaceMediaURL(msg.Attachments[j].URL, userID)
		}
	}
	if msg.Meta != nil {
		if rawArtifacts, ok := msg.Meta["artifacts"]; ok && rawArtifacts != nil {
			switch typed := rawArtifacts.(type) {
			case []any:
				msg.Meta["artifacts"] = signWorkspaceMediaValue(typed, userID)
			default:
				if rawBytes, err := common.Marshal(typed); err == nil {
					var generic []any
					if err := common.Unmarshal(rawBytes, &generic); err == nil {
						msg.Meta["artifacts"] = signWorkspaceMediaValue(generic, userID)
					}
				}
			}
		}
	}
}

func GetConversation(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	convID := strings.TrimSpace(c.Param("id"))
	db := model.DB.WithContext(c.Request.Context())
	var conv WorkspaceConversation
	if err := db.First(&conv, "id = ? AND user_id = ?", convID, userID).Error; err != nil {
		common.ApiErrorStatus(c, http.StatusNotFound, common.NewMessage("Conversation not found"))
		return
	}
	msgs, err := ListConversationMessages(c.Request.Context(), model.DB, userID, conv.ID)
	if err != nil {
		common.ApiErrorStatus(c, http.StatusInternalServerError, common.NewMessage("Failed to load conversation messages"))
		return
	}
	activeIDs := listActiveRunIDsForConversation(conv.ID, userID)
	// Reconcile stale streaming rows if no live goroutine owns them (e.g. after server restart).
	for i := range msgs {
		if (msgs[i].Status == "streaming" || msgs[i].Status == "pending") && !slices.Contains(activeIDs, msgs[i].ID) {
			msgs[i].Status = "interrupted"
			_ = db.Model(&WorkspaceMessage{}).Where("id = ?", msgs[i].ID).Update("status", "interrupted").Error
		}
		SignMessageMediaURLs(&msgs[i], userID)
	}
	common.ApiSuccess(c, gin.H{
		"conversation":      conv,
		"messages":          msgs,
		"active_stream_ids": activeIDs,
	})
}

func UpdateConversation(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	convID := strings.TrimSpace(c.Param("id"))
	db := model.DB.WithContext(c.Request.Context())
	var conv WorkspaceConversation
	if err := db.First(&conv, "id = ? AND user_id = ?", convID, userID).Error; err != nil {
		common.ApiErrorStatus(c, http.StatusNotFound, common.NewMessage("Conversation not found"))
		return
	}
	var req struct {
		Title        *string `json:"title"`
		Pinned       *bool   `json:"pinned"`
		SystemPrompt *string `json:"system_prompt"`
		SpeedTier    *string `json:"speed_tier"`
	}
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		writeWorkspaceBadRequest(c, common.NewMessage("Invalid conversation update payload"))
		return
	}
	if req.Title != nil {
		title := strings.TrimSpace(*req.Title)
		if title == "" || utf8.RuneCountInString(title) > 120 {
			writeWorkspaceBadRequest(c, common.NewMessage("Conversation title must be between 1 and 120 characters"))
			return
		}
		conv.Title = title
	}
	if req.Pinned != nil {
		conv.Pinned = *req.Pinned
	}
	if req.SystemPrompt != nil {
		conv.SystemPrompt = strings.TrimSpace(*req.SystemPrompt)
	}
	if req.SpeedTier != nil {
		conv.SpeedTier = strings.TrimSpace(*req.SpeedTier)
	}
	conv.UpdatedAt = time.Now().Unix()
	if err := db.Save(&conv).Error; err != nil {
		common.ApiErrorStatus(c, http.StatusInternalServerError, common.NewMessage("Failed to update conversation"))
		return
	}
	common.ApiSuccess(c, conv)
}

func DeleteConversation(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	convID := strings.TrimSpace(c.Param("id"))
	if err := deleteConversationsByIDs(c.Request.Context(), model.DB, userID, []string{convID}); err != nil {
		common.ApiErrorStatus(c, http.StatusInternalServerError, common.NewMessage("Failed to delete conversation"))
		return
	}
	common.ApiSuccess(c, gin.H{"deleted": 1})
}

func BatchDeleteConversations(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	var req struct {
		IDs []string `json:"ids"`
	}
	if err := common.DecodeJson(c.Request.Body, &req); err != nil || len(req.IDs) == 0 || len(req.IDs) > 200 {
		writeWorkspaceBadRequest(c, common.NewMessage("Invalid conversation IDs"))
		return
	}
	if err := deleteConversationsByIDs(c.Request.Context(), model.DB, userID, req.IDs); err != nil {
		common.ApiErrorStatus(c, http.StatusInternalServerError, common.NewMessage("Failed to delete conversations"))
		return
	}
	common.ApiSuccess(c, gin.H{"deleted": len(req.IDs)})
}

func deleteConversationsByIDs(ctx context.Context, db *gorm.DB, userID int, ids []string) error {
	clean := make([]string, 0, len(ids))
	for _, id := range ids {
		if trimmed := strings.TrimSpace(id); trimmed != "" {
			clean = append(clean, trimmed)
		}
	}
	if len(clean) == 0 {
		return nil
	}
	for _, convID := range clean {
		for _, runID := range listActiveRunIDsForConversation(convID, userID) {
			cancelActiveRun(runID, userID)
		}
	}
	return db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := tx.Where("user_id = ? AND conversation_id IN ?", userID, clean).Delete(&WorkspaceGeneration{}).Error; err != nil {
			return err
		}
		if err := tx.Where("user_id = ? AND conversation_id IN ?", userID, clean).Delete(&WorkspaceMessage{}).Error; err != nil {
			return err
		}
		return tx.Where("user_id = ? AND id IN ?", userID, clean).Delete(&WorkspaceConversation{}).Error
	})
}

// TransferConversation transfers an existing conversation to another permitted chat model (A8).
func TransferConversation(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	convID := strings.TrimSpace(c.Param("id"))
	var req struct {
		TargetModelName string `json:"target_model_name"`
	}
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		writeWorkspaceBadRequest(c, common.NewMessage("Invalid transfer payload"))
		return
	}
	req.TargetModelName = strings.TrimSpace(req.TargetModelName)
	if req.TargetModelName == "" {
		writeWorkspaceBadRequest(c, common.NewMessage("Target model name is required"))
		return
	}
	targetModel, err := findPermittedModel(c.Request.Context(), model.DB, userID, req.TargetModelName)
	if err != nil {
		writeWorkspaceBadRequest(c, err)
		return
	}
	if targetModel.Category != "chat" {
		writeWorkspaceBadRequest(c, common.NewMessage("Target model must be a permitted chat model"))
		return
	}

	db := model.DB.WithContext(c.Request.Context())
	var conv WorkspaceConversation
	if err := db.First(&conv, "id = ? AND user_id = ?", convID, userID).Error; err != nil {
		common.ApiErrorStatus(c, http.StatusNotFound, common.NewMessage("Conversation not found"))
		return
	}
	conv.ModelName = targetModel.ModelName
	conv.ChannelID = 0
	conv.UpdatedAt = time.Now().Unix()
	if err := db.Save(&conv).Error; err != nil {
		common.ApiErrorStatus(c, http.StatusInternalServerError, common.NewMessage("Failed to transfer conversation"))
		return
	}
	common.ApiSuccess(c, conv)
}

// MergeConversations merges >=2 conversations chronologically, deduplicating by origin_message_id (A8).
// Original origin_message_id is preserved on every copied message so re-merging never duplicates turns!
func MergeConversations(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	var req struct {
		ConversationIDs []string `json:"conversation_ids"`
		TargetModelName string   `json:"target_model_name"`
		Title           string   `json:"title"`
	}
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		writeWorkspaceBadRequest(c, common.NewMessage("Invalid merge payload"))
		return
	}
	uniqueConvIDs := make([]string, 0, len(req.ConversationIDs))
	seenConv := make(map[string]bool)
	for _, id := range req.ConversationIDs {
		trimmed := strings.TrimSpace(id)
		if trimmed != "" && !seenConv[trimmed] {
			seenConv[trimmed] = true
			uniqueConvIDs = append(uniqueConvIDs, trimmed)
		}
	}
	if len(uniqueConvIDs) < 2 || len(uniqueConvIDs) > 50 {
		writeWorkspaceBadRequest(c, common.NewMessage("Select between 2 and 50 conversations to merge"))
		return
	}

	db := model.DB.WithContext(c.Request.Context())
	var convs []WorkspaceConversation
	if err := db.Where("user_id = ? AND id IN ?", userID, uniqueConvIDs).Find(&convs).Error; err != nil {
		common.ApiErrorStatus(c, http.StatusInternalServerError, common.NewMessage("Failed to load conversations for merge"))
		return
	}
	if len(convs) < 2 {
		writeWorkspaceBadRequest(c, common.NewMessage("At least 2 owned conversations are required to merge"))
		return
	}

	targetModel := strings.TrimSpace(req.TargetModelName)
	if targetModel == "" {
		targetModel = convs[0].ModelName
	}
	modelItem, err := findPermittedModel(c.Request.Context(), model.DB, userID, targetModel)
	if err != nil {
		writeWorkspaceBadRequest(c, err)
		return
	}
	if modelItem.Category != "chat" {
		writeWorkspaceBadRequest(c, common.NewMessage("Target model must be a permitted chat model"))
		return
	}

	var allMsgs []WorkspaceMessage
	if err := db.Where("user_id = ? AND conversation_id IN ?", userID, uniqueConvIDs).Find(&allMsgs).Error; err != nil {
		common.ApiErrorStatus(c, http.StatusInternalServerError, common.NewMessage("Failed to load messages for merge"))
		return
	}

	// Sort chronologically by (created_at, turn_index, role order user<assistant, id).
	roleOrder := func(role string) int {
		switch role {
		case "system":
			return 0
		case "user":
			return 1
		default:
			return 2
		}
	}
	sort.SliceStable(allMsgs, func(i, j int) bool {
		if allMsgs[i].CreatedAt != allMsgs[j].CreatedAt {
			return allMsgs[i].CreatedAt < allMsgs[j].CreatedAt
		}
		if allMsgs[i].TurnIndex != allMsgs[j].TurnIndex {
			return allMsgs[i].TurnIndex < allMsgs[j].TurnIndex
		}
		if roleOrder(allMsgs[i].Role) != roleOrder(allMsgs[j].Role) {
			return roleOrder(allMsgs[i].Role) < roleOrder(allMsgs[j].Role)
		}
		return allMsgs[i].ID < allMsgs[j].ID
	})

	deduped := make([]WorkspaceMessage, 0, len(allMsgs))
	seenOrigins := make(map[string]bool, len(allMsgs))
	for _, m := range allMsgs {
		originKey := strings.TrimSpace(m.OriginMessageID)
		if originKey == "" {
			originKey = m.ID
		}
		if seenOrigins[originKey] {
			continue
		}
		seenOrigins[originKey] = true
		m.OriginMessageID = originKey
		deduped = append(deduped, m)
	}

	title := strings.TrimSpace(req.Title)
	if title == "" {
		titles := make([]string, 0, min(len(convs), 3))
		for i := 0; i < len(convs) && i < 3; i++ {
			tStr := strings.TrimSpace(convs[i].Title)
			if tStr != "" {
				titles = append(titles, truncateRunes(tStr, 18))
			}
		}
		title = "Merged: " + strings.Join(titles, " + ")
		title = truncateRunes(title, 120)
	}

	now := time.Now().Unix()
	mergedConv := WorkspaceConversation{
		ID:            "conv_" + strings.ReplaceAll(common.GetUUID(), "-", ""),
		UserID:        userID,
		ModelName:     targetModel,
		Title:         title,
		Meta:          JSONAnyMap{"merged_from": uniqueConvIDs},
		LastMessageAt: now,
		CreatedAt:     now,
		UpdatedAt:     now,
	}

	copiedMsgs := make([]WorkspaceMessage, 0, len(deduped))
	currentTurn := 0
	for _, src := range deduped {
		if src.Role == "user" || currentTurn == 0 {
			currentTurn++
		}
		metaCopy := JSONAnyMap{}
		for k, v := range src.Meta {
			metaCopy[k] = v
		}
		metaCopy["merged_from_conversation_id"] = src.ConversationID
		attCopy := make(JSONAssetRefSlice, len(src.Attachments))
		copy(attCopy, src.Attachments)

		copiedMsgs = append(copiedMsgs, WorkspaceMessage{
			ID:               "msg_" + strings.ReplaceAll(common.GetUUID(), "-", ""),
			ConversationID:   mergedConv.ID,
			UserID:           userID,
			TurnIndex:        currentTurn,
			Role:             src.Role,
			Status:           src.Status,
			ClientMessageID:  nil, // never carry source idempotency key into merged copy
			OriginMessageID:  src.OriginMessageID,
			Content:          src.Content,
			ReasoningContent: src.ReasoningContent,
			Attachments:      attCopy,
			Meta:             metaCopy,
			PromptTokens:     src.PromptTokens,
			CompletionTokens: src.CompletionTokens,
			ReasoningTokens:  src.ReasoningTokens,
			TotalTokens:      src.TotalTokens,
			QuotaCost:        src.QuotaCost,
			ChannelID:        src.ChannelID,
			ChannelName:      src.ChannelName,
			ModelName:        src.ModelName,
			LatencyMS:        src.LatencyMS,
			CreatedAt:        src.CreatedAt,
			UpdatedAt:        now,
		})
	}

	if err := db.Transaction(func(tx *gorm.DB) error {
		if err := tx.Create(&mergedConv).Error; err != nil {
			return err
		}
		if len(copiedMsgs) > 0 {
			if err := tx.Create(&copiedMsgs).Error; err != nil {
				return err
			}
		}
		return nil
	}); err != nil {
		common.ApiErrorStatus(c, http.StatusInternalServerError, common.NewMessage("Failed to persist merged conversation"))
		return
	}

	common.ApiSuccess(c, gin.H{
		"conversation": mergedConv,
		"messages":     copiedMsgs,
		"merged_count": len(copiedMsgs),
		"deduped_out":  len(allMsgs) - len(copiedMsgs),
	})
}

func DeleteMessage(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	convID := strings.TrimSpace(c.Param("id"))
	msgID := strings.TrimSpace(c.Param("msgId"))
	cancelActiveRun(msgID, userID)

	res := model.DB.WithContext(c.Request.Context()).
		Where("id = ? AND conversation_id = ? AND user_id = ?", msgID, convID, userID).
		Delete(&WorkspaceMessage{})
	if res.Error != nil {
		common.ApiErrorStatus(c, http.StatusInternalServerError, common.NewMessage("Failed to delete message"))
		return
	}
	if res.RowsAffected == 0 {
		common.ApiErrorStatus(c, http.StatusNotFound, common.NewMessage("Message not found"))
		return
	}
	common.ApiSuccess(c, gin.H{"deleted": true, "id": msgID})
}

// BatchDeleteTurns deletes all messages belonging to the selected turn_indices in a conversation (A8).
func BatchDeleteTurns(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	convID := strings.TrimSpace(c.Param("id"))
	var req struct {
		TurnIndices []int `json:"turn_indices"`
	}
	if err := common.DecodeJson(c.Request.Body, &req); err != nil || len(req.TurnIndices) == 0 || len(req.TurnIndices) > 500 {
		writeWorkspaceBadRequest(c, common.NewMessage("Select at least one turn to delete"))
		return
	}
	db := model.DB.WithContext(c.Request.Context())
	var conv WorkspaceConversation
	if err := db.First(&conv, "id = ? AND user_id = ?", convID, userID).Error; err != nil {
		common.ApiErrorStatus(c, http.StatusNotFound, common.NewMessage("Conversation not found"))
		return
	}
	res := db.Where("conversation_id = ? AND user_id = ? AND turn_index IN ?", conv.ID, userID, req.TurnIndices).
		Delete(&WorkspaceMessage{})
	if res.Error != nil {
		common.ApiErrorStatus(c, http.StatusInternalServerError, common.NewMessage("Failed to batch delete turns"))
		return
	}
	common.ApiSuccess(c, gin.H{
		"deleted_messages": res.RowsAffected,
		"turn_indices":     req.TurnIndices,
	})
}

// FormatConversationExport formats a conversation + message subset into md | json | txt | html (A8).
func FormatConversationExport(conv WorkspaceConversation, msgs []WorkspaceMessage, format string) (contentType string, ext string, data []byte, err error) {
	format = strings.ToLower(strings.TrimSpace(format))
	title := strings.TrimSpace(conv.Title)
	if title == "" {
		title = conv.ModelName
	}

	switch format {
	case "json":
		payload := map[string]any{
			"conversation": conv,
			"messages":     msgs,
			"exported_at":  time.Now().UTC().Format(time.RFC3339),
		}
		raw, mErr := common.Marshal(payload)
		if mErr != nil {
			return "", "", nil, mErr
		}
		return "application/json; charset=utf-8", ".json", raw, nil

	case "md", "markdown":
		var b strings.Builder
		b.WriteString("# " + title + "\n\n")
		b.WriteString(fmt.Sprintf("- Model: `%s`\n- Exported: %s\n\n---\n\n", conv.ModelName, time.Now().UTC().Format(time.RFC3339)))
		for _, m := range msgs {
			roleLabel := "Assistant"
			if m.Role == "user" {
				roleLabel = "User"
			} else if m.Role == "system" {
				roleLabel = "System"
			}
			b.WriteString(fmt.Sprintf("## Turn %d · %s\n\n", m.TurnIndex, roleLabel))
			if strings.TrimSpace(m.ReasoningContent) != "" {
				b.WriteString("<details>\n<summary>Reasoning</summary>\n\n")
				b.WriteString(m.ReasoningContent)
				b.WriteString("\n\n</details>\n\n")
			}
			b.WriteString(m.Content)
			b.WriteString("\n\n")
		}
		return "text/markdown; charset=utf-8", ".md", []byte(b.String()), nil

	case "txt", "text":
		var b strings.Builder
		b.WriteString(title + "\n")
		b.WriteString("Model: " + conv.ModelName + "\n")
		b.WriteString(strings.Repeat("=", 48) + "\n\n")
		for _, m := range msgs {
			b.WriteString(fmt.Sprintf("[Turn %d - %s]\n", m.TurnIndex, strings.ToUpper(m.Role)))
			if strings.TrimSpace(m.ReasoningContent) != "" {
				b.WriteString("[Reasoning]\n" + m.ReasoningContent + "\n[/Reasoning]\n")
			}
			b.WriteString(m.Content + "\n\n")
		}
		return "text/plain; charset=utf-8", ".txt", []byte(b.String()), nil

	case "html":
		var b strings.Builder
		b.WriteString("<!DOCTYPE html><html lang=\"en\"><head><meta charset=\"utf-8\">")
		b.WriteString("<title>" + html.EscapeString(title) + "</title>")
		b.WriteString("<style>body{font-family:system-ui,-apple-system,sans-serif;max-width:860px;margin:2rem auto;padding:0 1rem;line-height:1.6;color:#0f172a;background:#f8fafc}article{background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:1rem 1.25rem;margin:1rem 0}header{font-weight:600;margin-bottom:.5rem;color:#334155}pre{white-space:pre-wrap;word-break:break-word;font-family:inherit;margin:0}details{margin:.5rem 0;padding:.5rem .75rem;background:#f1f5f9;border-radius:8px}</style>")
		b.WriteString("</head><body><h1>" + html.EscapeString(title) + "</h1>")
		b.WriteString("<p>Model: <code>" + html.EscapeString(conv.ModelName) + "</code></p>")
		for _, m := range msgs {
			b.WriteString("<article><header>Turn " + strconv.Itoa(m.TurnIndex) + " · " + html.EscapeString(m.Role) + "</header>")
			if strings.TrimSpace(m.ReasoningContent) != "" {
				b.WriteString("<details><summary>Reasoning</summary><pre>" + html.EscapeString(m.ReasoningContent) + "</pre></details>")
			}
			b.WriteString("<pre>" + html.EscapeString(m.Content) + "</pre></article>")
		}
		b.WriteString("</body></html>")
		return "text/html; charset=utf-8", ".html", []byte(b.String()), nil

	default:
		return "", "", nil, common.NewMessage("Unsupported export format (allowed: md, json, txt, html)")
	}
}

func ExportConversation(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	convID := strings.TrimSpace(c.Param("id"))
	format := strings.TrimSpace(c.DefaultQuery("format", "md"))
	turnsParam := strings.TrimSpace(c.Query("turns"))

	db := model.DB.WithContext(c.Request.Context())
	var conv WorkspaceConversation
	if err := db.First(&conv, "id = ? AND user_id = ?", convID, userID).Error; err != nil {
		common.ApiErrorStatus(c, http.StatusNotFound, common.NewMessage("Conversation not found"))
		return
	}
	msgs, err := ListConversationMessages(c.Request.Context(), model.DB, userID, conv.ID)
	if err != nil {
		common.ApiErrorStatus(c, http.StatusInternalServerError, common.NewMessage("Failed to load conversation messages"))
		return
	}
	if turnsParam != "" {
		allowedTurns := map[int]bool{}
		for _, part := range strings.Split(turnsParam, ",") {
			if n, parseErr := strconv.Atoi(strings.TrimSpace(part)); parseErr == nil && n > 0 {
				allowedTurns[n] = true
			}
		}
		filtered := make([]WorkspaceMessage, 0, len(msgs))
		for _, m := range msgs {
			if allowedTurns[m.TurnIndex] {
				filtered = append(filtered, m)
			}
		}
		msgs = filtered
	}
	contentType, ext, data, err := FormatConversationExport(conv, msgs, format)
	if err != nil {
		writeWorkspaceBadRequest(c, err)
		return
	}
	filename := strings.ReplaceAll(strings.ReplaceAll(conv.Title, "\r", ""), "\n", "")
	if filename == "" {
		filename = conv.ID
	}
	filename = truncateRunes(filename, 48) + ext
	c.Header("Content-Type", contentType)
	c.Header("X-Content-Type-Options", "nosniff")
	c.Header("Content-Disposition", fmt.Sprintf(`attachment; filename*=UTF-8''%s`, url.PathEscape(filename)))
	c.Data(http.StatusOK, contentType, data)
}

// ============================================================================
// Voice-to-Text STT Endpoint (A7 -> internal /v1/audio/transcriptions + billing)
// ============================================================================

func pickPermittedSTTModel(ctx context.Context, db *gorm.DB, userID int, requested string) (string, error) {
	models, _, err := ListPermittedWorkspaceModels(ctx, db, userID)
	if err != nil {
		return "", err
	}
	permitted := make(map[string]bool, len(models))
	for _, m := range models {
		permitted[m.ModelName] = true
	}
	if requested != "" {
		if !permitted[requested] {
			return "", common.NewMessage("Requested transcription model is unavailable or unauthorized")
		}
		return requested, nil
	}
	// Prefer well-known OpenAI / gateway transcription models first.
	preferred := []string{"whisper-1", "gpt-4o-mini-transcribe", "gpt-4o-transcribe", "whisper-large-v3", "whisper-large-v3-turbo", "paraformer-realtime-v2"}
	for _, name := range preferred {
		if permitted[name] {
			return name, nil
		}
	}
	for _, m := range models {
		lower := strings.ToLower(m.ModelName)
		if strings.Contains(lower, "whisper") || strings.Contains(lower, "transcribe") || strings.Contains(lower, "asr") || strings.Contains(lower, "stt") {
			return m.ModelName, nil
		}
	}
	return "", common.NewMessage("No speech-to-text transcription model is configured for your account")
}

func TranscribeAudioHandler(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, MaxAssetAudioBytes+128*1024)
	fileHeader, err := c.FormFile("file")
	if err != nil {
		writeWorkspaceBadRequest(c, common.NewMessage("Audio recording file is required and must not exceed 50 MB"))
		return
	}
	if fileHeader.Size > MaxAssetAudioBytes {
		common.ApiErrorStatus(c, http.StatusRequestEntityTooLarge, common.NewMessage("Audio recording exceeds 50 MB limit"))
		return
	}
	file, err := fileHeader.Open()
	if err != nil {
		writeWorkspaceBadRequest(c, common.NewMessage("Failed to read audio recording"))
		return
	}
	defer file.Close()

	audioBytes, err := io.ReadAll(io.LimitReader(file, MaxAssetAudioBytes+1))
	if err != nil || len(audioBytes) == 0 {
		writeWorkspaceBadRequest(c, common.NewMessage("Audio recording is empty"))
		return
	}
	if int64(len(audioBytes)) > MaxAssetAudioBytes {
		common.ApiErrorStatus(c, http.StatusRequestEntityTooLarge, common.NewMessage("Audio recording exceeds 50 MB limit"))
		return
	}
	validated, err := ValidateAssetUpload(fileHeader.Filename, fileHeader.Header.Get("Content-Type"), audioBytes)
	if err != nil || (validated.Kind != "audio" && validated.Kind != "video") {
		writeWorkspaceBadRequest(c, common.NewMessage("Invalid audio format for transcription"))
		return
	}

	sttModel, err := pickPermittedSTTModel(c.Request.Context(), model.DB, userID, strings.TrimSpace(c.PostForm("model")))
	if err != nil {
		common.ApiErrorStatus(c, http.StatusServiceUnavailable, common.NewMessage(err.Error()))
		return
	}

	executor := getAudioTranscribeExecutor()
	if executor == nil {
		common.ApiErrorStatus(c, http.StatusServiceUnavailable, common.NewMessage("Speech transcription service is unavailable"))
		return
	}

	filename := strings.TrimSpace(fileHeader.Filename)
	if filename == "" {
		filename = "recording" + validated.FileExt
	}
	res, err := executor(c.Request.Context(), InternalAudioTranscribeRequest{
		UserID:      userID,
		ModelName:   sttModel,
		Filename:    filename,
		ContentType: validated.MimeType,
		AudioBytes:  audioBytes,
		Language:    strings.TrimSpace(c.PostForm("language")),
		Prompt:      strings.TrimSpace(c.PostForm("prompt")),
	})
	if err != nil {
		common.ApiErrorStatus(c, http.StatusBadGateway, common.NewMessage("Voice transcription failed: {{error}}", map[string]any{"error": err.Error()}))
		return
	}
	common.ApiSuccess(c, gin.H{
		"text":         res.Text,
		"model_name":   res.ModelName,
		"channel_id":   res.ChannelID,
		"channel_name": res.ChannelName,
		"quota_cost":   res.QuotaCost,
	})
}

// ============================================================================
// Multi-Model Parallel Compare (A8: 2-4 models concurrent SSE + independent stop/retry)
// ============================================================================

type CompareMessageInput struct {
	Role    string `json:"role"`
	Content string `json:"content"`
}

type CompareStreamRequest struct {
	Models              []string              `json:"models"`
	Prompt              string                `json:"prompt"`
	SystemPrompt        string                `json:"system_prompt"`
	AttachmentIDs       []string              `json:"attachment_ids"`
	SpeedTier           string                `json:"speed_tier"`
	DeepResearch        bool                  `json:"deep_research"`
	ClientMessageID     string                `json:"client_message_id"`
	Messages            []CompareMessageInput `json:"messages,omitempty"`
	UseAdvancedSettings bool                  `json:"use_advanced_settings,omitempty"`
}

func CompareStreamHandler(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	var req CompareStreamRequest
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		writeWorkspaceBadRequest(c, common.NewMessage("Invalid compare request payload"))
		return
	}
	if req.DeepResearch {
		writeWorkspaceBadRequest(c, common.NewMessage("Deep Research is only available in single-model chat mode"))
		return
	}
	req.Prompt = strings.TrimSpace(req.Prompt)
	if req.Prompt == "" {
		writeWorkspaceBadRequest(c, common.NewMessage("Prompt is required for multi-model comparison"))
		return
	}
	uniqueModels := make([]string, 0, len(req.Models))
	seen := make(map[string]bool)
	for _, m := range req.Models {
		trimmed := strings.TrimSpace(m)
		if trimmed != "" && !seen[trimmed] {
			seen[trimmed] = true
			uniqueModels = append(uniqueModels, trimmed)
		}
	}
	if len(uniqueModels) < 2 || len(uniqueModels) > 4 {
		writeWorkspaceBadRequest(c, common.NewMessage("Select between 2 and 4 chat models for comparison"))
		return
	}

	ctx := c.Request.Context()
	permittedItems := make([]WorkspaceModelItem, 0, len(uniqueModels))
	for _, modelName := range uniqueModels {
		item, err := findPermittedModel(ctx, model.DB, userID, modelName)
		if err != nil {
			writeWorkspaceBadRequest(c, err)
			return
		}
		if item.Category != "chat" {
			writeWorkspaceBadRequest(c, common.NewMessage("All compared models must be chat models"))
			return
		}
		permittedItems = append(permittedItems, *item)
	}

	executor := getChatRelayExecutor()
	if executor == nil {
		common.ApiErrorStatus(c, http.StatusServiceUnavailable, common.NewMessage("Gateway chat relay executor is not initialized"))
		return
	}

	setupSSEHeaders(c)
	var writeMu sync.Mutex
	safeEmit := func(event string, data map[string]any) {
		writeMu.Lock()
		defer writeMu.Unlock()
		if c.Request.Context().Err() == nil {
			_ = writeSSEEvent(c.Writer, event, data)
		}
	}

	var wg sync.WaitGroup
	for idx, item := range permittedItems {
		colIdx := idx
		modelItem := item
		wg.Add(1)
		go func() {
			defer wg.Done()
			runSingleCompareColumn(ctx, userID, colIdx, modelItem, nil, compareColumnOptions{
				Prompt:              req.Prompt,
				SystemPrompt:        req.SystemPrompt,
				SpeedTier:           req.SpeedTier,
				AttachmentIDs:       req.AttachmentIDs,
				Messages:            req.Messages,
				UseAdvancedSettings: req.UseAdvancedSettings,
			}, executor, safeEmit)
		}()
	}
	wg.Wait()
	safeEmit("compare_done", map[string]any{"completed": true, "model_count": len(permittedItems)})
}

type CompareColumnStreamRequest struct {
	ModelName           string                `json:"model_name"`
	ColumnIndex         int                   `json:"column_index"`
	Prompt              string                `json:"prompt"`
	SystemPrompt        string                `json:"system_prompt"`
	AttachmentIDs       []string              `json:"attachment_ids"`
	SpeedTier           string                `json:"speed_tier"`
	DeepResearch        bool                  `json:"deep_research"`
	Messages            []CompareMessageInput `json:"messages,omitempty"`
	UseAdvancedSettings bool                  `json:"use_advanced_settings,omitempty"`
}

type compareColumnOptions struct {
	Prompt              string
	SystemPrompt        string
	SpeedTier           string
	AttachmentIDs       []string
	Messages            []CompareMessageInput
	UseAdvancedSettings bool
}

// CompareColumnStreamHandler streams a single model column independently so each column in CompareDialog
// can be started, stopped, or retried without ever blocking sibling columns (A8 / W-27).
func CompareColumnStreamHandler(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	var req CompareColumnStreamRequest
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		writeWorkspaceBadRequest(c, common.NewMessage("Invalid compare column payload"))
		return
	}
	if req.DeepResearch {
		writeWorkspaceBadRequest(c, common.NewMessage("Deep Research is only available in single-model chat mode"))
		return
	}
	req.ModelName = strings.TrimSpace(req.ModelName)
	req.Prompt = strings.TrimSpace(req.Prompt)
	if req.ModelName == "" || req.Prompt == "" {
		writeWorkspaceBadRequest(c, common.NewMessage("Model name and prompt are required"))
		return
	}
	ctx := c.Request.Context()
	item, err := findPermittedModel(ctx, model.DB, userID, req.ModelName)
	if err != nil {
		writeWorkspaceBadRequest(c, err)
		return
	}
	if item.Category != "chat" {
		writeWorkspaceBadRequest(c, common.NewMessage("Compared model must be a chat model"))
		return
	}
	executor := getChatRelayExecutor()
	if executor == nil {
		common.ApiErrorStatus(c, http.StatusServiceUnavailable, common.NewMessage("Gateway chat relay executor is not initialized"))
		return
	}

	setupSSEHeaders(c)
	runSingleCompareColumn(ctx, userID, req.ColumnIndex, *item, nil, compareColumnOptions{
		Prompt:              req.Prompt,
		SystemPrompt:        req.SystemPrompt,
		SpeedTier:           req.SpeedTier,
		AttachmentIDs:       req.AttachmentIDs,
		Messages:            req.Messages,
		UseAdvancedSettings: req.UseAdvancedSettings,
	}, executor, func(event string, data map[string]any) {
		if c.Request.Context().Err() == nil {
			_ = writeSSEEvent(c.Writer, event, data)
		}
	})
}

func normalizeCompareHistoryMessages(raw []CompareMessageInput, currentPrompt string, baseSystemPrompt string, userID int, convID string) (combinedSystem string, history []WorkspaceMessage, openAIHistory []map[string]any) {
	systemParts := make([]string, 0, 2)
	if s := strings.TrimSpace(baseSystemPrompt); s != "" {
		systemParts = append(systemParts, s)
	}
	filtered := make([]CompareMessageInput, 0, len(raw))
	for _, m := range raw {
		role := strings.ToLower(strings.TrimSpace(m.Role))
		content := strings.TrimSpace(m.Content)
		if content == "" {
			continue
		}
		switch role {
		case "system":
			systemParts = append(systemParts, content)
		case "user", "assistant":
			filtered = append(filtered, CompareMessageInput{Role: role, Content: content})
		}
	}
	// If the caller already included the current prompt as the trailing user message,
	// deduplicate it so we never duplicate the latest turn.
	if len(filtered) > 0 && filtered[len(filtered)-1].Role == "user" && filtered[len(filtered)-1].Content == strings.TrimSpace(currentPrompt) {
		filtered = filtered[:len(filtered)-1]
	}
	combinedSystem = strings.TrimSpace(strings.Join(systemParts, "\n\n"))
	turnIdx := 0
	for i, m := range filtered {
		if m.Role == "user" || turnIdx == 0 {
			turnIdx++
		}
		history = append(history, WorkspaceMessage{
			ID:             fmt.Sprintf("%s_hist_%d", convID, i+1),
			ConversationID: convID,
			UserID:         userID,
			TurnIndex:      turnIdx,
			Role:           m.Role,
			Status:         "complete",
			Content:        m.Content,
		})
		openAIHistory = append(openAIHistory, map[string]any{
			"role":    m.Role,
			"content": m.Content,
		})
	}
	return combinedSystem, history, openAIHistory
}

func estimateOpenAIMessagesTokens(modelName string, msgs []map[string]any) int {
	var b strings.Builder
	for _, m := range msgs {
		switch c := m["content"].(type) {
		case string:
			if c != "" {
				b.WriteString(c)
				b.WriteByte('\n')
			}
		case []map[string]any:
			for _, part := range c {
				if txt, ok := part["text"].(string); ok && txt != "" {
					b.WriteString(txt)
					b.WriteByte('\n')
				}
			}
		case []any:
			for _, rawPart := range c {
				if part, ok := rawPart.(map[string]any); ok {
					if txt, ok := part["text"].(string); ok && txt != "" {
						b.WriteString(txt)
						b.WriteByte('\n')
					}
				}
			}
		}
	}
	return tokenkit.Count(modelName, b.String())
}

func runSingleCompareColumn(
	parentCtx context.Context,
	userID int,
	colIdx int,
	modelItem WorkspaceModelItem,
	routing *ResolvedUserRouting,
	opts compareColumnOptions,
	executor InternalChatRelayFunc,
	emit func(event string, data map[string]any),
) {
	runID := "cmp_" + strings.ReplaceAll(common.GetUUID(), "-", "")
	runCtx, cancel := context.WithCancel(parentCtx)
	registerActiveRun(runID, userID, "compare", cancel)
	defer func() {
		unregisterActiveRun(runID)
		cancel()
	}()

	startedAt := time.Now()
	emit("column_started", map[string]any{
		"run_id":       runID,
		"column_index": colIdx,
		"model_name":   modelItem.ModelName,
	})

	if routing == nil {
		resolvedRouting, routeErr := ResolveUserModelRouting(runCtx, model.DB, userID, modelItem.ModelName)
		if runCtx.Err() != nil {
			return
		}
		if routeErr != nil {
			emit("error", map[string]any{
				"run_id":       runID,
				"column_index": colIdx,
				"model_name":   modelItem.ModelName,
				"error":        routeErr.Error(),
			})
			return
		}
		routing = resolvedRouting
	}

	assets, attRefs, attErr := validateMessageAttachments(runCtx, model.DB, userID, modelItem.AttachmentLimits, opts.AttachmentIDs)
	if attErr != nil {
		emit("error", map[string]any{
			"run_id":       runID,
			"column_index": colIdx,
			"model_name":   modelItem.ModelName,
			"error":        attErr.Error(),
		})
		return
	}

	compareConvID := "compare_" + runID
	combinedSystem, historyMsgs, openAIHistory := normalizeCompareHistoryMessages(opts.Messages, opts.Prompt, opts.SystemPrompt, userID, compareConvID)

	relayDefaults, _ := LoadChatRelayDefaults(model.DB)
	failoverRetries := relayDefaults.DefaultFailoverRetries
	maxSubmitTokens := DefaultMaxChatSubmitTokens

	effectiveSystem := combinedSystem
	if relayDefaults.ShouldInjectModelIdentity() {
		effectiveSystem = PrependRuntimeIdentity(combinedSystem, BuildRuntimeIdentityPrompt(modelItem, time.Now()))
	}

	msgs := make([]map[string]any, 0, len(openAIHistory)+2)
	if effectiveSystem != "" {
		msgs = append(msgs, map[string]any{"role": "system", "content": effectiveSystem})
	}
	msgs = append(msgs, openAIHistory...)
	userContent, _ := buildOpenAIUserContent(runCtx, model.DB, userID, opts.Prompt, "", assets)
	msgs = append(msgs, map[string]any{"role": "user", "content": userContent})

	var (
		hooks   []ChatExecutionHooks
		hookCtx *ChatHookContext
	)
	if opts.UseAdvancedSettings {
		hooks = snapshotChatHooks()
		hookCtx = &ChatHookContext{
			UserID: userID,
			Conversation: &WorkspaceConversation{
				ID:              compareConvID,
				UserID:          userID,
				ModelName:       modelItem.ModelName,
				Title:           "Multi-Model Compare",
				SystemPrompt:    combinedSystem,
				SpeedTier:       opts.SpeedTier,
				RoutingStrategy: routing.Strategy,
			},
			UserMessage: &WorkspaceMessage{
				ID:             runID + "_u",
				ConversationID: compareConvID,
				UserID:         userID,
				TurnIndex:      len(historyMsgs) + 1,
				Role:           "user",
				Status:         "complete",
				Content:        opts.Prompt,
				Attachments:    JSONAssetRefSlice(attRefs),
			},
			AssistantMessage: &WorkspaceMessage{
				ID:             runID,
				ConversationID: compareConvID,
				UserID:         userID,
				TurnIndex:      len(historyMsgs) + 1,
				Role:           "assistant",
				Status:         "streaming",
				ModelName:      modelItem.ModelName,
			},
			ModelItem:       modelItem,
			HistoryMessages: historyMsgs,
			Attachments:     attRefs,
			SystemPrompt:    combinedSystem,
			SpeedTier:       opts.SpeedTier,
			Routing:         routing,
			OpenAIMessages:  msgs,
			ExtraParams: map[string]any{
				"multi_model": true,
			},
		}
		for _, h := range hooks {
			if h.BeforePromptBuild != nil {
				if hookErr := h.BeforePromptBuild(runCtx, hookCtx); hookErr != nil {
					emit("error", map[string]any{
						"run_id":       runID,
						"column_index": colIdx,
						"model_name":   modelItem.ModelName,
						"error":        hookErr.Error(),
						"latency_ms":   time.Since(startedAt).Milliseconds(),
					})
					return
				}
			}
		}
		if len(hookCtx.OpenAIMessages) > 0 {
			msgs = hookCtx.OpenAIMessages
		}
		if v, ok := hookCtx.ExtraParams["_agentkit_max_submit_tokens"].(int); ok && v > 0 {
			maxSubmitTokens = min(v, HardMaxChatSubmitTokens)
		}
		if v, ok := hookCtx.ExtraParams["_agentkit_failover_retries"].(int); ok && v >= MinWorkspaceFailoverRetries && v <= MaxWorkspaceFailoverRetries {
			failoverRetries = v
		}
	}

	estPromptTok := estimateOpenAIMessagesTokens(modelItem.ModelName, msgs)
	if estPromptTok > maxSubmitTokens {
		emit("error", map[string]any{
			"run_id":       runID,
			"column_index": colIdx,
			"model_name":   modelItem.ModelName,
			"error":        "Input exceeds single-message token limit",
			"latency_ms":   time.Since(startedAt).Milliseconds(),
		})
		return
	}

	gen := WorkspaceGeneration{
		ID:             runID,
		ConversationID: "compare",
		MessageID:      runID,
		UserID:         userID,
		ModelName:      modelItem.ModelName,
		Strategy:       routing.Strategy,
		Status:         "streaming",
		PromptTokens:   estPromptTok,
		StartedAt:      startedAt.Unix(),
	}
	_ = model.DB.WithContext(context.Background()).Create(&gen).Error

	if opts.UseAdvancedSettings && hookCtx != nil {
		for _, h := range hooks {
			if h.CustomStreamExecutor == nil {
				continue
			}
			hookRes, handled, execErr := h.CustomStreamExecutor(runCtx, hookCtx, func(ev ChatSSEEvent) error {
				tagged := make(map[string]any, len(ev.Data)+3)
				for k, v := range ev.Data {
					tagged[k] = v
				}
				tagged["run_id"] = runID
				tagged["column_index"] = colIdx
				tagged["model_name"] = modelItem.ModelName
				if ev.Event == "artifact" {
					signWorkspaceMediaValue(tagged, userID)
				}
				emit(ev.Event, tagged)
				return nil
			})
			if !handled {
				continue
			}
			latencyMS := time.Since(startedAt).Milliseconds()
			if hookRes == nil {
				hookRes = &ChatHookResult{}
			}
			promptTok := hookRes.PromptTokens
			if promptTok <= 0 {
				promptTok = estPromptTok
			}
			compTok := hookRes.CompletionTokens
			if compTok == 0 && (hookRes.Content != "" || hookRes.ReasoningContent != "") {
				compTok = tokenkit.Count(modelItem.ModelName, hookRes.Content+hookRes.ReasoningContent)
			}
			reasonTok := hookRes.ReasoningTokens
			if reasonTok == 0 && hookRes.ReasoningContent != "" {
				reasonTok = tokenkit.Count(modelItem.ModelName, hookRes.ReasoningContent)
			}
			totalTok := hookRes.TotalTokens
			if totalTok == 0 {
				totalTok = promptTok + compTok
			}
			relayProto := hookRes.RelayProtocol
			if relayProto == "" {
				relayProto = ChatProtocolOpenAIChat
			}
			status := hookRes.Status
			streamErr := hookRes.ErrorMessage
			if status == "" {
				status = "complete"
			}
			if runCtx.Err() != nil || errors.Is(execErr, context.Canceled) {
				status = "interrupted"
			} else if execErr != nil && status == "complete" {
				if streamErr == "" {
					streamErr = execErr.Error()
				}
				status = "error"
			}
			eventName := "done"
			switch status {
			case "interrupted":
				eventName = "interrupted"
			case "error":
				eventName = "error"
			}

			gen.ChannelID = hookRes.ChannelID
			gen.Status = status
			gen.PromptTokens = promptTok
			gen.CompletionTokens = compTok
			gen.TotalTokens = totalTok
			gen.QuotaCost = hookRes.QuotaCost
			gen.ErrorMessage = streamErr
			gen.FinishedAt = time.Now().Unix()
			_ = model.DB.WithContext(context.Background()).Save(&gen).Error

			usageEvent := map[string]any{
				"run_id":            runID,
				"column_index":      colIdx,
				"model_name":        modelItem.ModelName,
				"prompt_tokens":     promptTok,
				"completion_tokens": compTok,
				"reasoning_tokens":  reasonTok,
				"total_tokens":      totalTok,
				"quota_cost":        hookRes.QuotaCost,
				"channel_id":        hookRes.ChannelID,
				"channel_name":      hookRes.ChannelName,
				"latency_ms":        latencyMS,
				"relay_protocol":    relayProto,
			}
			if hookRes.CacheReadTokens > 0 {
				usageEvent["cache_read_tokens"] = hookRes.CacheReadTokens
			}
			if hookRes.CacheCreationTokens > 0 {
				usageEvent["cache_creation_tokens"] = hookRes.CacheCreationTokens
			}
			emit("usage", usageEvent)

			doneEvent := map[string]any{
				"run_id":            runID,
				"column_index":      colIdx,
				"model_name":        modelItem.ModelName,
				"status":            status,
				"content":           hookRes.Content,
				"reasoning_content": hookRes.ReasoningContent,
				"error":             streamErr,
				"latency_ms":        latencyMS,
				"prompt_tokens":     promptTok,
				"completion_tokens": compTok,
				"reasoning_tokens":  reasonTok,
				"total_tokens":      totalTok,
				"quota_cost":        hookRes.QuotaCost,
				"channel_id":        hookRes.ChannelID,
				"channel_name":      hookRes.ChannelName,
			}
			if hookRes.ExtraMeta != nil {
				if arts, ok := hookRes.ExtraMeta["artifacts"]; ok {
					doneEvent["artifacts"] = signWorkspaceMediaValue(arts, userID)
				}
				if te, ok := hookRes.ExtraMeta["tool_events"]; ok {
					doneEvent["tool_events"] = te
				}
				if bw, ok := hookRes.ExtraMeta["budget_wrapup"]; ok {
					doneEvent["budget_wrapup"] = bw
				}
			}
			emit(eventName, doneEvent)
			return
		}
	}

	payloadMap := map[string]any{
		"model":          modelItem.ModelName,
		"messages":       msgs,
		"stream":         true,
		"stream_options": map[string]any{"include_usage": true},
	}
	payloadBytes, _ := common.Marshal(payloadMap)

	var (
		contentBuf    strings.Builder
		reasoningBuf  strings.Builder
		splitter      ThinkTagSplitter
		promptTok     = estPromptTok
		compTok       = 0
		reasonTok     = 0
		cacheReadTok  = 0
		cacheWriteTok = 0
		totalTok      = 0
		streamErr     = ""
	)

	relayRes, relayErr := executor(runCtx, InternalChatRelayRequest{
		UserID:           userID,
		ModelName:        modelItem.ModelName,
		Protocol:         ChatProtocolOpenAIChat,
		SessionKey:       fmt.Sprintf("compare:%s:%s", runID, modelItem.ModelName),
		FailoverRetries:  &failoverRetries,
		RoutingStrategy:  routing.Strategy,
		ManualChannelID:  routing.ManualChannelID,
		ParticipatingIDs: routing.ParticipatingChannels,
		OrderedGroups:    routing.OrderedCandidateGroups,
		SpeedTier:        opts.SpeedTier,
		PayloadJSON:      payloadBytes,
		OnRawSSELine: func(rawLine []byte) error {
			trimmed := bytes.TrimSpace(rawLine)
			if len(trimmed) == 0 || bytes.Equal(trimmed, []byte("[DONE]")) {
				return nil
			}
			var chunk openAIStreamChunk
			if common.Unmarshal(trimmed, &chunk) != nil {
				return nil
			}
			if chunk.Error != nil && chunk.Error.Message != "" {
				streamErr = chunk.Error.Message
				return nil
			}
			if chunk.Usage != nil {
				if chunk.Usage.PromptTokens > 0 {
					promptTok = chunk.Usage.PromptTokens
				}
				if chunk.Usage.CompletionTokens > 0 {
					compTok = chunk.Usage.CompletionTokens
				}
				if chunk.Usage.TotalTokens > 0 {
					totalTok = chunk.Usage.TotalTokens
				}
				if chunk.Usage.CompletionTokensDetails != nil && chunk.Usage.CompletionTokensDetails.ReasoningTokens > 0 {
					reasonTok = chunk.Usage.CompletionTokensDetails.ReasoningTokens
				}
				if chunk.Usage.PromptTokensDetails != nil && chunk.Usage.PromptTokensDetails.CachedTokens > 0 {
					cacheReadTok = chunk.Usage.PromptTokensDetails.CachedTokens
				} else if chunk.Usage.PromptCacheHitTokens > 0 {
					cacheReadTok = chunk.Usage.PromptCacheHitTokens
				}
			}
			for _, choice := range chunk.Choices {
				if choice.Delta.ReasoningContent != "" {
					reasoningBuf.WriteString(choice.Delta.ReasoningContent)
					emit("reasoning_delta", map[string]any{
						"run_id":       runID,
						"column_index": colIdx,
						"model_name":   modelItem.ModelName,
						"delta":        choice.Delta.ReasoningContent,
					})
				} else if choice.Delta.Reasoning != "" {
					reasoningBuf.WriteString(choice.Delta.Reasoning)
					emit("reasoning_delta", map[string]any{
						"run_id":       runID,
						"column_index": colIdx,
						"model_name":   modelItem.ModelName,
						"delta":        choice.Delta.Reasoning,
					})
				}
				if choice.Delta.Content != "" {
					rDelta, cDelta := splitter.Feed(choice.Delta.Content)
					if rDelta != "" {
						reasoningBuf.WriteString(rDelta)
						emit("reasoning_delta", map[string]any{
							"run_id":       runID,
							"column_index": colIdx,
							"model_name":   modelItem.ModelName,
							"delta":        rDelta,
						})
					}
					if cDelta != "" {
						contentBuf.WriteString(cDelta)
						emit("content_delta", map[string]any{
							"run_id":       runID,
							"column_index": colIdx,
							"model_name":   modelItem.ModelName,
							"delta":        cDelta,
						})
					}
				}
			}
			return nil
		},
	})

	remR, remC := splitter.Flush()
	if remR != "" {
		reasoningBuf.WriteString(remR)
		emit("reasoning_delta", map[string]any{"run_id": runID, "column_index": colIdx, "model_name": modelItem.ModelName, "delta": remR})
	}
	if remC != "" {
		contentBuf.WriteString(remC)
		emit("content_delta", map[string]any{"run_id": runID, "column_index": colIdx, "model_name": modelItem.ModelName, "delta": remC})
	}

	latencyMS := time.Since(startedAt).Milliseconds()
	channelID := 0
	channelName := ""
	var quotaCost int64
	if relayRes != nil {
		channelID = relayRes.ChannelID
		channelName = relayRes.ChannelName
		quotaCost = relayRes.QuotaCost
		if relayRes.PromptTokens > 0 {
			promptTok = relayRes.PromptTokens
		}
		if relayRes.CompletionTokens > 0 {
			compTok = relayRes.CompletionTokens
		}
		if relayRes.ReasoningTokens > 0 {
			reasonTok = relayRes.ReasoningTokens
		}
		if relayRes.CacheReadTokens > 0 {
			cacheReadTok = relayRes.CacheReadTokens
		}
		if relayRes.CacheCreationTokens > 0 {
			cacheWriteTok = relayRes.CacheCreationTokens
		}
		if relayRes.TotalTokens > 0 {
			totalTok = relayRes.TotalTokens
		}
		if streamErr == "" && relayRes.ErrorMessage != "" {
			streamErr = relayRes.ErrorMessage
		}
	}
	if compTok == 0 && (contentBuf.Len() > 0 || reasoningBuf.Len() > 0) {
		compTok = tokenkit.Count(modelItem.ModelName, contentBuf.String()+reasoningBuf.String())
	}
	if reasonTok == 0 && reasoningBuf.Len() > 0 {
		reasonTok = tokenkit.Count(modelItem.ModelName, reasoningBuf.String())
	}
	if totalTok == 0 {
		totalTok = promptTok + compTok
	}

	status := "complete"
	eventName := "done"
	if runCtx.Err() != nil || errors.Is(relayErr, context.Canceled) {
		status = "interrupted"
		eventName = "interrupted"
	} else if relayErr != nil || streamErr != "" {
		if streamErr == "" && relayErr != nil {
			streamErr = relayErr.Error()
		}
		status = "error"
		eventName = "error"
	}

	gen.ChannelID = channelID
	gen.Status = status
	gen.PromptTokens = promptTok
	gen.CompletionTokens = compTok
	gen.TotalTokens = totalTok
	gen.QuotaCost = quotaCost
	gen.ErrorMessage = streamErr
	gen.FinishedAt = time.Now().Unix()
	_ = model.DB.WithContext(context.Background()).Save(&gen).Error

	usageEvent := map[string]any{
		"run_id":            runID,
		"column_index":      colIdx,
		"model_name":        modelItem.ModelName,
		"prompt_tokens":     promptTok,
		"completion_tokens": compTok,
		"reasoning_tokens":  reasonTok,
		"total_tokens":      totalTok,
		"quota_cost":        quotaCost,
		"channel_id":        channelID,
		"channel_name":      channelName,
		"latency_ms":        latencyMS,
		"relay_protocol":    ChatProtocolOpenAIChat,
	}
	if cacheReadTok > 0 {
		usageEvent["cache_read_tokens"] = cacheReadTok
	}
	if cacheWriteTok > 0 {
		usageEvent["cache_creation_tokens"] = cacheWriteTok
	}
	emit("usage", usageEvent)
	emit(eventName, map[string]any{
		"run_id":            runID,
		"column_index":      colIdx,
		"model_name":        modelItem.ModelName,
		"status":            status,
		"content":           contentBuf.String(),
		"reasoning_content": reasoningBuf.String(),
		"error":             streamErr,
		"latency_ms":        latencyMS,
		"prompt_tokens":     promptTok,
		"completion_tokens": compTok,
		"reasoning_tokens":  reasonTok,
		"total_tokens":      totalTok,
		"quota_cost":        quotaCost,
		"channel_id":        channelID,
		"channel_name":      channelName,
	})
}

func StopCompareRun(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	runID := strings.TrimSpace(c.Param("runId"))
	stopped := cancelActiveRun(runID, userID)
	common.ApiSuccess(c, gin.H{"stopped": stopped, "run_id": runID})
}
