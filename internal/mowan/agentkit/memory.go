package agentkit

import (
	"context"
	"errors"
	"fmt"
	"math"
	"sort"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/internal/mowan/workspace"
	"github.com/QuantumNous/new-api/tokenkit"
	"gorm.io/gorm"
)

const (
	MemorySourceManual    = "manual"
	MemorySourceInterview = "interview"
	MemorySourceAuto      = "auto"

	TidyStatusSucceeded  = "succeeded"
	TidyStatusNoChange   = "no_change"
	TidyStatusFailed     = "failed"
	TidyStatusRolledBack = "rolled_back"

	TidyTriggerManual = "manual"
	TidyTriggerWeekly = "weekly"

	MaxMemoryContentRunes  = 2000
	MaxMemoryCategoryRunes = 40
	MaxTidyReductionRatio  = 0.40 // Hard 40% net reduction safety cap (A18)
)

// InterviewDimension represents one of the 5 guided onboarding profile dimensions (A18).
type InterviewDimension struct {
	Key      string   `json:"key"`
	LabelZH  string   `json:"label_zh"`
	LabelEN  string   `json:"label_en"`
	Keywords []string `json:"-"`
}

var StandardInterviewDimensions = []InterviewDimension{
	{
		Key:      "nickname",
		LabelZH:  "称呼/昵称",
		LabelEN:  "preferred name or nickname",
		Keywords: []string{"称呼", "昵称", "叫我", "名字", "姓名", "nickname", "call me", "my name"},
	},
	{
		Key:      "occupation",
		LabelZH:  "职业与工作领域",
		LabelEN:  "occupation and work domain",
		Keywords: []string{"职业", "工作", "工程师", "设计师", "产品经理", "学生", "老师", "医生", "行业", "开发", "occupation", "job", "engineer", "designer", "developer", "work as"},
	},
	{
		Key:      "hobbies",
		LabelZH:  "兴趣爱好",
		LabelEN:  "hobbies and interests",
		Keywords: []string{"爱好", "喜欢", "兴趣", "运动", "摄影", "游戏", "阅读", "旅行", "音乐", "hobby", "hobbies", "interest", "enjoy", "like playing"},
	},
	{
		Key:      "schedule",
		LabelZH:  "作息习惯",
		LabelEN:  "daily schedule and routine",
		Keywords: []string{"作息", "熬夜", "早起", "睡", "起床", "时区", "习惯", "schedule", "routine", "wake up", "sleep", "night owl", "early bird", "timezone"},
	},
	{
		Key:      "response_style",
		LabelZH:  "希望的回答风格",
		LabelEN:  "desired AI response style",
		Keywords: []string{"风格", "简洁", "详细", "幽默", "严谨", "直接", "中文", "英文", "回答", "语气", "style", "concise", "detailed", "tone", "bullet", "direct"},
	},
}

func ListActiveMemories(ctx context.Context, db *gorm.DB, userID int, category, query string) ([]UserMemory, error) {
	if db == nil {
		return nil, errors.New("agentkit database unavailable")
	}
	q := db.WithContext(ctx).Where("user_id = ? AND deleted_at IS NULL", userID)
	if cat := strings.TrimSpace(category); cat != "" && cat != "all" {
		q = q.Where("category = ?", cat)
	}
	if kw := strings.TrimSpace(query); kw != "" {
		like := "%" + kw + "%"
		q = q.Where("content LIKE ? OR category LIKE ?", like, like)
	}
	var rows []UserMemory
	if err := q.Order("updated_at desc, created_at desc").Limit(500).Find(&rows).Error; err != nil {
		return nil, err
	}
	return rows, nil
}

type CreateMemoryInput struct {
	UserID       int
	Category     string
	Content      string
	ImageAssetID string
	ImageURL     string
	Source       string // manual | interview | auto
}

func CreateMemory(ctx context.Context, db *gorm.DB, in CreateMemoryInput) (*UserMemory, error) {
	if db == nil {
		return nil, errors.New("agentkit database unavailable")
	}
	if in.UserID <= 0 {
		return nil, common.NewMessage("Unauthorized")
	}
	content := strings.TrimSpace(in.Content)
	if content == "" || utf8.RuneCountInString(content) > MaxMemoryContentRunes {
		return nil, common.NewMessage("Memory content is required and must be within 2000 characters")
	}
	category := strings.TrimSpace(in.Category)
	if category == "" {
		category = "general"
	}
	if utf8.RuneCountInString(category) > MaxMemoryCategoryRunes {
		category = truncateRunesClean(category, MaxMemoryCategoryRunes)
	}
	source := strings.TrimSpace(in.Source)
	if source != MemorySourceManual && source != MemorySourceInterview && source != MemorySourceAuto {
		source = MemorySourceManual
	}

	imageURL := strings.TrimSpace(in.ImageURL)
	imageAssetID := strings.TrimSpace(in.ImageAssetID)
	if imageAssetID != "" && imageURL == "" {
		imageURL = workspace.SignedAssetContentURL(imageAssetID, in.UserID)
	}

	embModel, vecs, hasVec := TryEmbedTexts(ctx, in.UserID, []string{category + ": " + content})
	var blob []byte
	if hasVec && len(vecs) == 1 {
		blob = EncodeFloat32Vector(vecs[0])
	}

	now := time.Now().Unix()
	row := &UserMemory{
		ID:             "mem_" + strings.ReplaceAll(common.GetUUID(), "-", ""),
		UserID:         in.UserID,
		Category:       category,
		Content:        content,
		ImageAssetID:   imageAssetID,
		ImageURL:       imageURL,
		Source:         source,
		UserEdited:     false,
		EmbeddingBlob:  blob,
		EmbeddingModel: embModel,
		CreatedAt:      now,
		UpdatedAt:      now,
	}
	if err := db.WithContext(ctx).Create(row).Error; err != nil {
		return nil, err
	}
	return row, nil
}

type UpdateMemoryInput struct {
	Category     *string `json:"category"`
	Content      *string `json:"content"`
	ImageAssetID *string `json:"image_asset_id"`
	ImageURL     *string `json:"image_url"`
}

// UpdateUserMemory updates a memory on behalf of the user and ALWAYS marks UserEdited = true
// so background/manual tidy runs strictly protect it from modification or deletion (A18).
func UpdateUserMemory(ctx context.Context, db *gorm.DB, userID int, memoryID string, in UpdateMemoryInput) (*UserMemory, error) {
	if db == nil {
		return nil, errors.New("agentkit database unavailable")
	}
	var row UserMemory
	if err := db.WithContext(ctx).First(&row, "id = ? AND user_id = ? AND deleted_at IS NULL", strings.TrimSpace(memoryID), userID).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, common.NewMessage("Memory entry not found")
		}
		return nil, err
	}
	if in.Category != nil {
		cat := strings.TrimSpace(*in.Category)
		if cat == "" {
			cat = "general"
		}
		row.Category = truncateRunesClean(cat, MaxMemoryCategoryRunes)
	}
	if in.Content != nil {
		content := strings.TrimSpace(*in.Content)
		if content == "" || utf8.RuneCountInString(content) > MaxMemoryContentRunes {
			return nil, common.NewMessage("Memory content is required and must be within 2000 characters")
		}
		row.Content = content
	}
	if in.ImageAssetID != nil {
		row.ImageAssetID = strings.TrimSpace(*in.ImageAssetID)
		if row.ImageAssetID != "" && (in.ImageURL == nil || strings.TrimSpace(*in.ImageURL) == "") {
			row.ImageURL = workspace.SignedAssetContentURL(row.ImageAssetID, userID)
		} else if row.ImageAssetID == "" && in.ImageURL == nil {
			row.ImageURL = ""
		}
	}
	if in.ImageURL != nil {
		row.ImageURL = strings.TrimSpace(*in.ImageURL)
	}
	// Mark UserEdited unconditionally on any user edit so tidy never touches it!
	row.UserEdited = true
	row.UpdatedAt = time.Now().Unix()

	if embModel, vecs, hasVec := TryEmbedTexts(ctx, userID, []string{row.Category + ": " + row.Content}); hasVec && len(vecs) == 1 {
		row.EmbeddingBlob = EncodeFloat32Vector(vecs[0])
		row.EmbeddingModel = embModel
	}
	if err := db.WithContext(ctx).Save(&row).Error; err != nil {
		return nil, err
	}
	return &row, nil
}

func DeleteUserMemory(ctx context.Context, db *gorm.DB, userID int, memoryID string) error {
	if db == nil {
		return errors.New("agentkit database unavailable")
	}
	now := time.Now()
	res := db.WithContext(ctx).Model(&UserMemory{}).
		Where("id = ? AND user_id = ? AND deleted_at IS NULL", strings.TrimSpace(memoryID), userID).
		Updates(map[string]any{"deleted_at": &now, "updated_at": now.Unix()})
	if res.Error != nil {
		return res.Error
	}
	if res.RowsAffected == 0 {
		return common.NewMessage("Memory entry not found")
	}
	return nil
}

// RecallMemoriesResult captures recalled user memories strictly bounded by token budget.
type RecallMemoriesResult struct {
	Items         []UserMemory
	FormattedText string
	TokenCount    int
	UsedVector    bool
}

// RecallMemoriesForPrompt retrieves relevant long-term memories via 3-DB hybrid RRF
// and enforces the exact hard ceiling of `<= 2,500 tokens` (or maxTokens if lower) using tokenkit (A18).
func RecallMemoriesForPrompt(ctx context.Context, db *gorm.DB, userID int, modelName, query string, maxTokens int) (*RecallMemoriesResult, error) {
	if db == nil {
		return &RecallMemoriesResult{}, nil
	}
	if maxTokens <= 0 || maxTokens > AutoRecallMaxTokens {
		maxTokens = AutoRecallMaxTokens
	}
	memories, err := ListActiveMemories(ctx, db, userID, "", "")
	if err != nil || len(memories) == 0 {
		return &RecallMemoriesResult{}, err
	}

	var queryVec []float32
	if strings.TrimSpace(query) != "" {
		if _, vecs, ok := TryEmbedTexts(ctx, userID, []string{query}); ok && len(vecs) == 1 {
			queryVec = vecs[0]
		}
	}

	byID := make(map[string]UserMemory, len(memories))
	docs := make([]HybridDoc, 0, len(memories))
	for _, m := range memories {
		byID[m.ID] = m
		docs = append(docs, HybridDoc{
			ID:            m.ID,
			Text:          m.Category + " " + m.Content,
			EmbeddingBlob: m.EmbeddingBlob,
		})
	}

	var ordered []UserMemory
	usedVec := false
	if strings.TrimSpace(query) != "" {
		ranked := RankHybridRRF(query, queryVec, docs, len(memories))
		seen := make(map[string]bool, len(ranked))
		for _, r := range ranked {
			if m, ok := byID[r.ID]; ok {
				ordered = append(ordered, m)
				seen[r.ID] = true
				if r.UsedVector {
					usedVec = true
				}
			}
		}
		// Append top recent manual/interview memories if space remains and query didn't match them directly.
		for _, m := range memories {
			if !seen[m.ID] && (m.Source == MemorySourceManual || m.Source == MemorySourceInterview) {
				ordered = append(ordered, m)
			}
		}
	} else {
		ordered = memories
	}

	header := "[User Long-Term Memories — apply naturally when relevant]:\n"
	runningTokens := tokenkit.Count(modelName, header)
	var b strings.Builder
	b.WriteString(header)

	chosen := make([]UserMemory, 0, len(ordered))
	for _, m := range ordered {
		line := fmt.Sprintf("- [%s] %s\n", m.Category, m.Content)
		lineTok := tokenkit.Count(modelName, line)
		if runningTokens+lineTok > maxTokens {
			break
		}
		b.WriteString(line)
		runningTokens += lineTok
		chosen = append(chosen, m)
	}
	if len(chosen) == 0 {
		return &RecallMemoriesResult{}, nil
	}
	return &RecallMemoriesResult{
		Items:         chosen,
		FormattedText: strings.TrimSpace(b.String()),
		TokenCount:    runningTokens,
		UsedVector:    usedVec,
	}, nil
}

// DetectCoveredInterviewDimensions analyzes existing user memories to identify which
// of the 5 standard interview dimensions are already known and MUST be skipped (A18).
func DetectCoveredInterviewDimensions(memories []UserMemory) (skipped []string, remaining []InterviewDimension) {
	combined := make([]string, 0, len(memories))
	for _, m := range memories {
		combined = append(combined, strings.ToLower(m.Category+" "+m.Content))
	}
	for _, dim := range StandardInterviewDimensions {
		covered := false
		for _, entry := range combined {
			if strings.Contains(entry, dim.Key) {
				covered = true
				break
			}
			for _, kw := range dim.Keywords {
				if strings.Contains(entry, strings.ToLower(kw)) {
					covered = true
					break
				}
			}
			if covered {
				break
			}
		}
		if covered {
			skipped = append(skipped, dim.Key)
		} else {
			remaining = append(remaining, dim)
		}
	}
	return skipped, remaining
}

type InterviewStartResult struct {
	Conversation        workspace.WorkspaceConversation `json:"conversation"`
	Messages            []workspace.WorkspaceMessage    `json:"messages"`
	SkippedDimensions   []string                        `json:"skipped_dimensions"`
	RemainingDimensions []string                        `json:"remaining_dimensions"`
}

// StartMemoryInterview creates a real cloud conversation seeded with an interview system
// prompt that dynamically excludes already-remembered dimensions and saves confirmed
// answers into `mowan_user_memories` with `source = "interview"` (A18).
func StartMemoryInterview(ctx context.Context, db *gorm.DB, userID int, modelName string) (*InterviewStartResult, error) {
	if db == nil {
		return nil, errors.New("agentkit database unavailable")
	}
	modelName = strings.TrimSpace(modelName)
	if modelName == "" {
		return nil, common.NewMessage("Model name is required to start memory interview")
	}

	existing, err := ListActiveMemories(ctx, db, userID, "", "")
	if err != nil {
		return nil, err
	}
	skipped, remaining := DetectCoveredInterviewDimensions(existing)

	remKeys := make([]string, 0, len(remaining))
	remLabels := make([]string, 0, len(remaining))
	for _, d := range remaining {
		remKeys = append(remKeys, d.Key)
		remLabels = append(remLabels, fmt.Sprintf("%s (%s)", d.LabelZH, d.LabelEN))
	}

	var sysPrompt strings.Builder
	sysPrompt.WriteString("You are conducting a friendly, concise long-term memory onboarding interview for this user.\n")
	sysPrompt.WriteString("Your goal is to learn key personal preferences and save confirmed facts using the `save_long_term_memory` tool with source=\"interview\".\n")
	sysPrompt.WriteString("Ask ONE warm, natural question per turn and wait for the user's answer before moving on.\n\n")
	if len(existing) > 0 {
		sysPrompt.WriteString("ALREADY REMEMBERED FACTS (DO NOT re-ask these dimensions or facts!):\n")
		for i, m := range existing {
			if i >= 30 {
				break
			}
			sysPrompt.WriteString(fmt.Sprintf("- [%s] %s\n", m.Category, m.Content))
		}
		sysPrompt.WriteString("\n")
	}
	if len(skipped) > 0 {
		sysPrompt.WriteString("SKIPPED DIMENSIONS (already known — MUST NOT ask again): " + strings.Join(skipped, ", ") + "\n")
	}
	if len(remLabels) > 0 {
		sysPrompt.WriteString("REMAINING DIMENSIONS TO EXPLORE (ask one at a time): " + strings.Join(remLabels, "; ") + "\n")
	} else {
		sysPrompt.WriteString("All 5 core dimensions (nickname, occupation, hobbies, schedule, response_style) are already remembered! Gently ask if the user would like to update any existing preference or add new personal context.\n")
	}

	var greeting string
	if len(remaining) > 0 {
		first := remaining[0]
		if len(skipped) > 0 {
			greeting = fmt.Sprintf("你好！我已经记住了你之前分享的部分偏好（已自动跳过已了解的内容）。接下来我们轻松聊聊几个还没了解的方面吧——首先，可以聊聊你的**%s**吗？", first.LabelZH)
		} else {
			greeting = fmt.Sprintf("你好！很开心通过这次简短采访来更了解你，方便我在今后的对话里给你更合拍的回答。我们一个一个来——首先，请问怎么**%s**最合适呢？", first.LabelZH)
		}
	} else {
		greeting = "你好！我查看了你的长期记忆，称呼、职业、兴趣爱好、作息和偏好的回答风格都已经记录得很完整了。有没有什么近期的变化、新目标，或者希望我额外记住的偏好想补充或更新呢？"
	}

	now := time.Now().Unix()
	convID := "conv_" + strings.ReplaceAll(common.GetUUID(), "-", "")
	conv := workspace.WorkspaceConversation{
		ID:           convID,
		UserID:       userID,
		ModelName:    modelName,
		Title:        "AI 采访建档 · 长期记忆",
		SystemPrompt: sysPrompt.String(),
		Meta: workspace.JSONAnyMap{
			"interview_mode":       true,
			"skipped_dimensions":   skipped,
			"remaining_dimensions": remKeys,
		},
		LastMessageAt: now,
		CreatedAt:     now,
		UpdatedAt:     now,
	}
	asstMsgID := "msg_" + strings.ReplaceAll(common.GetUUID(), "-", "")
	greetingMsg := workspace.WorkspaceMessage{
		ID:              asstMsgID,
		ConversationID:  convID,
		UserID:          userID,
		TurnIndex:       1,
		Role:            "assistant",
		Status:          "complete",
		OriginMessageID: asstMsgID,
		Content:         greeting,
		Attachments:     workspace.JSONAssetRefSlice{},
		Meta: workspace.JSONAnyMap{
			"interview_greeting": true,
			"skipped_dimensions": skipped,
		},
		ModelName: modelName,
		CreatedAt: now,
		UpdatedAt: now,
	}

	if err := db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := tx.Create(&conv).Error; err != nil {
			return err
		}
		if err := tx.Create(&greetingMsg).Error; err != nil {
			return err
		}
		return nil
	}); err != nil {
		return nil, err
	}

	return &InterviewStartResult{
		Conversation:        conv,
		Messages:            []workspace.WorkspaceMessage{greetingMsg},
		SkippedDimensions:   skipped,
		RemainingDimensions: remKeys,
	}, nil
}

// ============================================================================
// Memory Tidy Safety Guards (Manual/UserEdited Protection + Hard 40% Cap)
// & Incremental Rollback (Preserving Post-Tidy New Memories) (A18)
// ============================================================================

var memoryDedupReplacer = strings.NewReplacer(
	" ", "", "\t", "", "\n", "", "\r", "",
	"，", "", "。", "", "！", "", "？", "", "、", "", "；", "", "：", "",
	",", "", ".", "", "!", "", "?", "", ";", "", ":", "", "-", "", "_", "",
)

func normalizeForDedup(s string) string {
	lower := strings.ToLower(strings.TrimSpace(s))
	return memoryDedupReplacer.Replace(lower)
}

func tokenJaccardSimilarity(a, b string) float64 {
	ta := TokenizeForBM25(a)
	tb := TokenizeForBM25(b)
	if len(ta) == 0 || len(tb) == 0 {
		return 0
	}
	setA := make(map[string]struct{}, len(ta))
	for _, t := range ta {
		setA[t] = struct{}{}
	}
	setB := make(map[string]struct{}, len(tb))
	for _, t := range tb {
		setB[t] = struct{}{}
	}
	inter := 0
	for k := range setA {
		if _, ok := setB[k]; ok {
			inter++
		}
	}
	union := len(setA) + len(setB) - inter
	if union <= 0 {
		return 0
	}
	return float64(inter) / float64(union)
}

func isProtectedMemory(m UserMemory) bool {
	return m.Source == MemorySourceManual || m.UserEdited
}

func isTrivialAutoMemory(m UserMemory) bool {
	norm := normalizeForDedup(m.Content)
	return utf8.RuneCountInString(norm) < 4
}

type TidyProposal struct {
	DeleteIDs []string
	Updates   []struct {
		MemoryID    string
		NewCategory string
		NewContent  string
	}
}

// RunMemoryTidy executes memory deduplication and cleanup with strict invariants:
// 1. NEVER modifies or deletes items with `source == "manual"` OR `user_edited == true`.
// 2. Hard 40% reduction cap: `beforeCount - afterCount <= floor(beforeCount * 0.40)`.
// 3. Records `MemoryTidyLog` + per-item `MemoryTidySnapshot` so rollback is strictly incremental!
func RunMemoryTidy(ctx context.Context, db *gorm.DB, userID int, trigger string, customProposal *TidyProposal) (*MemoryTidyLog, error) {
	if db == nil {
		return nil, errors.New("agentkit database unavailable")
	}
	if trigger != TidyTriggerWeekly {
		trigger = TidyTriggerManual
	}
	active, err := ListActiveMemories(ctx, db, userID, "", "")
	if err != nil {
		return nil, err
	}
	beforeCount := len(active)
	now := time.Now()
	logID := "tidy_" + strings.ReplaceAll(common.GetUUID(), "-", "")

	if beforeCount == 0 {
		entry := &MemoryTidyLog{
			ID:          logID,
			UserID:      userID,
			Trigger:     trigger,
			Status:      TidyStatusNoChange,
			BeforeCount: 0,
			AfterCount:  0,
			Summary:     "当前暂无可整理的长期记忆。",
			CreatedAt:   now.Unix(),
		}
		if err := db.WithContext(ctx).Create(entry).Error; err != nil {
			return nil, err
		}
		return entry, nil
	}

	byID := make(map[string]UserMemory, len(active))
	for _, m := range active {
		byID[m.ID] = m
	}

	// Hard 40% net reduction ceiling (A18): floor(beforeCount * 0.40).
	maxDeletes := int(math.Floor(float64(beforeCount) * MaxTidyReductionRatio))

	deleteIDs := make([]string, 0)
	updateByID := map[string]struct {
		Category string
		Content  string
	}{}

	if customProposal != nil {
		// Sanitize any external/LLM proposal against BOTH protection rules & 40% ceiling!
		seenDel := map[string]bool{}
		for _, id := range customProposal.DeleteIDs {
			m, ok := byID[id]
			if !ok || isProtectedMemory(m) || seenDel[id] {
				continue
			}
			seenDel[id] = true
			deleteIDs = append(deleteIDs, id)
		}
		for _, upd := range customProposal.Updates {
			m, ok := byID[upd.MemoryID]
			if !ok || isProtectedMemory(m) || seenDel[upd.MemoryID] {
				continue
			}
			newContent := strings.TrimSpace(upd.NewContent)
			newCat := strings.TrimSpace(upd.NewCategory)
			if newCat == "" {
				newCat = m.Category
			}
			if newContent == "" || (newContent == m.Content && newCat == m.Category) {
				continue
			}
			updateByID[upd.MemoryID] = struct {
				Category string
				Content  string
			}{Category: newCat, Content: newContent}
		}
	} else {
		// Deterministic local deduplication & stale/trivial auto-memory cleanup.
		// Sort oldest-first among eligible items so newer richer facts win over older duplicates.
		sorted := append([]UserMemory(nil), active...)
		sort.SliceStable(sorted, func(i, j int) bool {
			// Protected items always come first so auto duplicates of manual facts get removed!
			pi, pj := isProtectedMemory(sorted[i]), isProtectedMemory(sorted[j])
			if pi != pj {
				return pi
			}
			if sorted[i].UpdatedAt != sorted[j].UpdatedAt {
				return sorted[i].UpdatedAt > sorted[j].UpdatedAt
			}
			return sorted[i].ID < sorted[j].ID
		})

		keptTexts := make([]string, 0, len(sorted))
		keptNorms := make([]string, 0, len(sorted))

		for _, m := range sorted {
			if isProtectedMemory(m) {
				keptTexts = append(keptTexts, m.Content)
				keptNorms = append(keptNorms, normalizeForDedup(m.Content))
				continue
			}
			if isTrivialAutoMemory(m) {
				deleteIDs = append(deleteIDs, m.ID)
				continue
			}
			norm := normalizeForDedup(m.Content)
			isDup := false
			for idx, kn := range keptNorms {
				if norm == kn || (len(norm) >= 6 && strings.Contains(kn, norm)) || tokenJaccardSimilarity(m.Content, keptTexts[idx]) >= 0.78 {
					isDup = true
					break
				}
			}
			if isDup {
				deleteIDs = append(deleteIDs, m.ID)
				continue
			}
			keptTexts = append(keptTexts, m.Content)
			keptNorms = append(keptNorms, norm)
		}
	}

	// Enforce Hard 40% reduction safety cap unconditionally!
	capped := false
	if len(deleteIDs) > maxDeletes {
		deleteIDs = deleteIDs[:maxDeletes]
		capped = true
	}

	if len(deleteIDs) == 0 && len(updateByID) == 0 {
		summary := "记忆已非常整洁，本次未发现需要合并或清理的自动记忆。"
		if maxDeletes == 0 && beforeCount > 0 {
			summary = "记忆条目较少（触发 40% 单次缩减安全保护），本次未作删减。"
		}
		entry := &MemoryTidyLog{
			ID:          logID,
			UserID:      userID,
			Trigger:     trigger,
			Status:      TidyStatusNoChange,
			BeforeCount: beforeCount,
			AfterCount:  beforeCount,
			Summary:     summary,
			CreatedAt:   now.Unix(),
		}
		if err := db.WithContext(ctx).Create(entry).Error; err != nil {
			return nil, err
		}
		return entry, nil
	}

	afterCount := beforeCount - len(deleteIDs)
	summary := fmt.Sprintf("清理重复/过期自动记忆 %d 条，优化合并 %d 条（手写与手改记忆已全程保护）。", len(deleteIDs), len(updateByID))
	if capped {
		summary += fmt.Sprintf("（已触发单次最多减少 40%% 条目安全上限，最多缩减 %d 条）", maxDeletes)
	}

	entry := &MemoryTidyLog{
		ID:          logID,
		UserID:      userID,
		Trigger:     trigger,
		Status:      TidyStatusSucceeded,
		BeforeCount: beforeCount,
		AfterCount:  afterCount,
		Summary:     summary,
		CreatedAt:   now.Unix(),
	}

	err = db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := tx.Create(entry).Error; err != nil {
			return err
		}
		for _, id := range deleteIDs {
			m := byID[id]
			if isProtectedMemory(m) {
				continue // double defense-in-depth
			}
			snap := MemoryTidySnapshot{
				LogID:            logID,
				UserID:           userID,
				MemoryID:         m.ID,
				Action:           "deleted",
				BeforeCategory:   m.Category,
				BeforeContent:    m.Content,
				BeforeSource:     m.Source,
				BeforeUserEdited: m.UserEdited,
				CreatedAt:        now.Unix(),
			}
			if err := tx.Create(&snap).Error; err != nil {
				return err
			}
			if err := tx.Model(&UserMemory{}).
				Where("id = ? AND user_id = ? AND source <> ? AND user_edited = ?", m.ID, userID, MemorySourceManual, false).
				Updates(map[string]any{"deleted_at": &now, "updated_at": now.Unix()}).Error; err != nil {
				return err
			}
		}
		for id, upd := range updateByID {
			m := byID[id]
			if isProtectedMemory(m) {
				continue
			}
			snap := MemoryTidySnapshot{
				LogID:            logID,
				UserID:           userID,
				MemoryID:         m.ID,
				Action:           "updated",
				BeforeCategory:   m.Category,
				BeforeContent:    m.Content,
				BeforeSource:     m.Source,
				BeforeUserEdited: m.UserEdited,
				AfterCategory:    upd.Category,
				AfterContent:     upd.Content,
				CreatedAt:        now.Unix(),
			}
			if err := tx.Create(&snap).Error; err != nil {
				return err
			}
			if err := tx.Model(&UserMemory{}).
				Where("id = ? AND user_id = ? AND source <> ? AND user_edited = ?", m.ID, userID, MemorySourceManual, false).
				Updates(map[string]any{
					"category":   upd.Category,
					"content":    upd.Content,
					"updated_at": now.Unix(),
				}).Error; err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return entry, nil
}

// RollbackMemoryTidy performs strictly INCREMENTAL rollback of a specific tidy run (A18):
// - Restores ONLY memories soft-deleted or modified by THAT tidy log (`logID`).
// - Soft-deletes ONLY merged memories created by THAT tidy log.
// - Leaves 100% untouched every memory created or modified AFTER that tidy run!
func RollbackMemoryTidy(ctx context.Context, db *gorm.DB, userID int, logID string) (*MemoryTidyLog, int, error) {
	if db == nil {
		return nil, 0, errors.New("agentkit database unavailable")
	}
	var logRow MemoryTidyLog
	if err := db.WithContext(ctx).First(&logRow, "id = ? AND user_id = ?", strings.TrimSpace(logID), userID).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, 0, common.NewMessage("Tidy log not found")
		}
		return nil, 0, err
	}
	if logRow.Status != TidyStatusSucceeded {
		return nil, 0, common.NewMessage("Only succeeded tidy runs can be rolled back")
	}

	var snaps []MemoryTidySnapshot
	if err := db.WithContext(ctx).Where("log_id = ? AND user_id = ?", logRow.ID, userID).Order("id asc").Find(&snaps).Error; err != nil {
		return nil, 0, err
	}

	now := time.Now()
	nowUnix := now.Unix()
	restoredCount := 0

	err := db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		for _, snap := range snaps {
			switch snap.Action {
			case "deleted":
				res := tx.Model(&UserMemory{}).
					Where("id = ? AND user_id = ?", snap.MemoryID, userID).
					Updates(map[string]any{
						"deleted_at":  nil,
						"category":    snap.BeforeCategory,
						"content":     snap.BeforeContent,
						"source":      snap.BeforeSource,
						"user_edited": snap.BeforeUserEdited,
						"updated_at":  nowUnix,
					})
				if res.Error != nil {
					return res.Error
				}
				restoredCount += int(res.RowsAffected)
			case "updated":
				res := tx.Model(&UserMemory{}).
					Where("id = ? AND user_id = ?", snap.MemoryID, userID).
					Updates(map[string]any{
						"category":    snap.BeforeCategory,
						"content":     snap.BeforeContent,
						"source":      snap.BeforeSource,
						"user_edited": snap.BeforeUserEdited,
						"updated_at":  nowUnix,
					})
				if res.Error != nil {
					return res.Error
				}
				restoredCount += int(res.RowsAffected)
			case "created":
				res := tx.Model(&UserMemory{}).
					Where("id = ? AND user_id = ?", snap.MemoryID, userID).
					Updates(map[string]any{
						"deleted_at": &now,
						"updated_at": nowUnix,
					})
				if res.Error != nil {
					return res.Error
				}
				restoredCount += int(res.RowsAffected)
			}
		}

		logRow.Status = TidyStatusRolledBack
		logRow.RolledBackAt = &nowUnix
		return tx.Save(&logRow).Error
	})
	if err != nil {
		return nil, 0, err
	}
	return &logRow, restoredCount, nil
}

func ListMemoryTidyLogs(ctx context.Context, db *gorm.DB, userID int, limit int) ([]MemoryTidyLog, error) {
	if db == nil {
		return nil, errors.New("agentkit database unavailable")
	}
	if limit <= 0 || limit > 100 {
		limit = 30
	}
	var rows []MemoryTidyLog
	if err := db.WithContext(ctx).Where("user_id = ?", userID).Order("created_at desc, id desc").Limit(limit).Find(&rows).Error; err != nil {
		return nil, err
	}
	return rows, nil
}

// RunWeeklyBackgroundMemoryTidy scans users with `memory_bg_tidy = true` and `long_term_memory = true`
// and runs safe memory tidy for each eligible user (invoked by `mowan_memory_weekly_tidy` system task).
func RunWeeklyBackgroundMemoryTidy(ctx context.Context, db *gorm.DB) (processedUsers int, tidiedUsers int, err error) {
	if db == nil {
		return 0, 0, errors.New("agentkit database unavailable")
	}
	var rows []UserAdvancedSettings
	if err := db.WithContext(ctx).
		Where("memory_bg_tidy = ? AND long_term_memory = ?", true, true).
		Find(&rows).Error; err != nil {
		return 0, 0, err
	}
	for _, s := range rows {
		if ctx.Err() != nil {
			return processedUsers, tidiedUsers, ctx.Err()
		}
		processedUsers++
		logRow, tidyErr := RunMemoryTidy(ctx, db, s.UserID, TidyTriggerWeekly, nil)
		if tidyErr == nil && logRow != nil && logRow.Status == TidyStatusSucceeded {
			tidiedUsers++
		}
	}
	return processedUsers, tidiedUsers, nil
}
