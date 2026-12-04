package agentkit

import (
	"archive/zip"
	"bytes"
	"context"
	"encoding/base64"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
	"unicode/utf8"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/internal/mowan/docproc"
	"github.com/QuantumNous/new-api/internal/mowan/workspace"
	"github.com/QuantumNous/new-api/middleware"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/service/authz"
	"github.com/QuantumNous/new-api/tokenkit"
	"github.com/cloudwego/eino/compose"
	"github.com/cloudwego/eino/schema"
	"github.com/gin-gonic/gin"
	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
)

func setupAgentKitTestDB(t *testing.T) *gorm.DB {
	t.Helper()
	gin.SetMode(gin.TestMode)

	tempDir := t.TempDir()
	dbPath := filepath.Join(tempDir, "agentkit_test.db")
	db, err := gorm.Open(sqlite.Open(dbPath), &gorm.Config{
		Logger: logger.Default.LogMode(logger.Silent),
	})
	require.NoError(t, err)

	sqlDB, err := db.DB()
	require.NoError(t, err)
	sqlDB.SetMaxOpenConns(1)

	prevDB := model.DB
	prevMaster := common.IsMasterNode
	model.DB = db
	common.IsMasterNode = true

	t.Cleanup(func() {
		model.DB = prevDB
		common.IsMasterNode = prevMaster
		SetToolChatRelayExecutor(nil)
		SetEmbeddingExecutor(nil)
		SetWebSearchExecutor(nil)
		SetWebFetchExecutor(nil)
		SetMediaGenerationExecutor(nil)
		_ = sqlDB.Close()
	})

	require.NoError(t, db.AutoMigrate(
		&model.Option{},
		&model.User{},
		&model.Channel{},
		&model.Ability{},
		&model.Task{},
		&model.CasbinRule{},
		&model.AuthzRole{},
	))
	require.NoError(t, authz.Init(db))
	require.NoError(t, workspace.Migrate(db))

	return db
}

func seedAgentTestUser(t *testing.T, db *gorm.DB, id int, username string, role int) model.User {
	t.Helper()
	u := model.User{
		Id:       id,
		Username: username,
		AffCode:  fmt.Sprintf("aff_%d", id),
		Group:    "default",
		Status:   common.UserStatusEnabled,
		Role:     role,
		Quota:    5_000_000,
	}
	require.NoError(t, db.Create(&u).Error)
	return u
}

func newAgentKitTestRouter(userID, role int) *gin.Engine {
	engine := gin.New()
	engine.Use(func(c *gin.Context) {
		if userID > 0 {
			c.Set("id", userID)
			c.Set("role", role)
			c.Set("username", fmt.Sprintf("user_%d", userID))
		}
		c.Next()
	})
	agent := engine.Group("/api/mowan/workspace/agent")
	agent.GET("/settings", HandleGetSettings)
	agent.PUT("/settings", HandlePutSettings)
	agent.POST("/skills/:id/install", HandleInstallSkill)
	agent.POST("/skills/:id/report", HandleReportSkill)

	admin := engine.Group("/api/mowan/admin/workspace/skills")
	admin.GET("", middleware.RequirePermission(authz.WorkspaceAdminRead), HandleAdminListSkills)
	admin.POST("", middleware.RequirePermission(authz.WorkspaceAdminWrite), HandleAdminCreateSkill)
	admin.POST("/batch", middleware.RequirePermission(authz.WorkspaceAdminWrite), HandleAdminBatchUpdateSkills)
	admin.PUT("/:id", middleware.RequirePermission(authz.WorkspaceAdminWrite), HandleAdminUpdateSkill)
	admin.DELETE("/:id", middleware.RequirePermission(authz.WorkspaceAdminWrite), HandleAdminDeleteSkill)
	admin.GET("/reports", middleware.RequirePermission(authz.WorkspaceAdminRead), HandleAdminListSkillReports)
	admin.PUT("/reports/:id", middleware.RequirePermission(authz.WorkspaceAdminWrite), HandleAdminReviewSkillReport)
	return engine
}

func performAgentJSON(t *testing.T, engine *gin.Engine, method, path string, body any) *httptest.ResponseRecorder {
	t.Helper()
	var buf bytes.Buffer
	if body != nil {
		raw, err := common.Marshal(body)
		require.NoError(t, err)
		buf.Write(raw)
	}
	req := httptest.NewRequest(method, path, &buf)
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	rec := httptest.NewRecorder()
	engine.ServeHTTP(rec, req)
	return rec
}

func TestAgentKitMigrationsIdempotentAndOfficialSeeds(t *testing.T) {
	db := setupAgentKitTestDB(t)

	// Simulate an existing DB with a legacy official seed + binding and a custom user skill.
	require.NoError(t, db.Create(&WorkspaceSkill{
		ID:       "skill_official_research_analyst",
		Source:   "official",
		Category: "education",
		Name:     "Legacy Official Skill",
		Status:   "active",
	}).Error)
	require.NoError(t, db.Create(&UserSkillBinding{
		UserID:  77,
		SkillID: "skill_official_research_analyst",
		Mode:    SkillModeOnDemand,
	}).Error)
	require.NoError(t, db.Create(&WorkspaceSkill{
		ID:           "skill_user_keep_me",
		AuthorUserID: 77,
		Source:       "user",
		Category:     "writing",
		Name:         "My Custom Skill",
		Status:       "active",
	}).Error)

	// Re-running Migrate must be idempotent, cleanly replace legacy seeds, and preserve user skills.
	require.NoError(t, workspace.Migrate(db))
	require.NoError(t, Migrate(db))

	var officialSkills []WorkspaceSkill
	require.NoError(t, db.Where("source = ?", "official").Find(&officialSkills).Error)
	assert.Len(t, officialSkills, 51, "51 official curated skills should be seeded once")

	for _, sk := range officialSkills {
		_, validCat := normalizeSkillCategory(sk.Category)
		assert.True(t, validCat, "official skill %s has invalid category %q", sk.ID, sk.Category)
		assert.NotEmpty(t, strings.TrimSpace(sk.Content), "official skill %s must have non-empty content", sk.ID)
		for _, tool := range sk.RequiredTools {
			assert.True(t, FreeSkillTools[tool] || PaidSkillTools[tool], "official skill %s has unknown tool %q", sk.ID, tool)
		}
	}

	var legacyCnt int64
	require.NoError(t, db.Model(&WorkspaceSkill{}).Where("id IN ?", legacyOfficialSkillIDs).Count(&legacyCnt).Error)
	assert.Equal(t, int64(0), legacyCnt, "legacy official skill placeholders should be replaced")

	var customCnt int64
	require.NoError(t, db.Model(&WorkspaceSkill{}).Where("id = ?", "skill_user_keep_me").Count(&customCnt).Error)
	assert.Equal(t, int64(1), customCnt, "user skills must be preserved")
}

func TestOfficialSkillCuratedBodiesReplaceOnlyUntouchedPlaceholders(t *testing.T) {
	seeds := defaultOfficialSkills(time.Now().Unix())
	require.Len(t, seeds, 51)
	require.Len(t, legacyOfficialSkillBodyHashes, 51)
	for _, sk := range seeds {
		assert.Contains(t, legacyOfficialSkillBodyHashes, sk.ID, "official skill %s missing legacy body hash", sk.ID)
		assert.True(t, strings.HasPrefix(sk.Content, "# "), "official skill %s must load an embedded Markdown body", sk.ID)
		assert.LessOrEqual(t, utf8.RuneCountInString(sk.Content), MaxResidentSkillRunes, "official skill %s body exceeds resident limit", sk.ID)
	}

	db := setupAgentKitTestDB(t)
	untouchedID := seeds[0].ID
	editedID := seeds[1].ID
	const placeholder = "# 角色定位\r\n旧版占位正文\n"
	const adminEdited = "Admin rewrote this official skill."
	original := legacyOfficialSkillBodyHashes[untouchedID]
	legacyOfficialSkillBodyHashes[untouchedID] = officialSkillContentHash(placeholder)
	t.Cleanup(func() { legacyOfficialSkillBodyHashes[untouchedID] = original })

	require.NoError(t, db.Model(&WorkspaceSkill{}).Where("id = ?", untouchedID).Update("content", placeholder).Error)
	require.NoError(t, db.Model(&WorkspaceSkill{}).Where("id = ?", editedID).Update("content", adminEdited).Error)
	require.NoError(t, Migrate(db))
	require.NoError(t, Migrate(db))

	var upgraded, preserved WorkspaceSkill
	require.NoError(t, db.First(&upgraded, "id = ?", untouchedID).Error)
	require.NoError(t, db.First(&preserved, "id = ?", editedID).Error)
	assert.Equal(t, officialSkillBody(untouchedID), upgraded.Content, "untouched placeholder body must upgrade to curated body")
	assert.Equal(t, adminEdited, preserved.Content, "admin-edited official body must be preserved")

	// Corrected description / required tools replace only untouched legacy values.
	const metaID = "skill_official_earnings_analyst"
	const adminDescID = "skill_official_lyrics_composer"
	legacy := legacyOfficialSkillMeta[metaID]
	require.NoError(t, db.Model(&WorkspaceSkill{}).Where("id = ?", metaID).Updates(map[string]any{
		"description":         legacy.description,
		"required_tools_json": workspace.JSONStringSlice(legacy.tools),
	}).Error)
	require.NoError(t, db.Model(&WorkspaceSkill{}).Where("id = ?", adminDescID).Update("description", "Admin description").Error)
	require.NoError(t, Migrate(db))

	seedByID := map[string]WorkspaceSkill{}
	for _, sk := range seeds {
		seedByID[sk.ID] = sk
	}
	var metaUpgraded, descPreserved WorkspaceSkill
	require.NoError(t, db.First(&metaUpgraded, "id = ?", metaID).Error)
	require.NoError(t, db.First(&descPreserved, "id = ?", adminDescID).Error)
	assert.Equal(t, seedByID[metaID].Description, metaUpgraded.Description)
	assert.Equal(t, []string(seedByID[metaID].RequiredTools), []string(metaUpgraded.RequiredTools))
	assert.Equal(t, "Admin description", descPreserved.Description)
}

func TestAdvancedSettingsRulesAndThreeLayerBudget(t *testing.T) {
	db := setupAgentKitTestDB(t)
	user := seedAgentTestUser(t, db, 101, "settings_user", common.RoleCommonUser)

	// 1. Exact 70% effective chunk threshold clamp
	assert.Equal(t, 100_000, EffectiveChunkThreshold(100_000, 500_000))
	assert.Equal(t, 70_000, EffectiveChunkThreshold(100_000, 100_000))
	assert.Equal(t, 140_000, EffectiveChunkThreshold(200_000, 200_000))

	// 2. Auto recent turns dual-branch strategy + carry_history OFF
	s := DefaultUserAdvancedSettings(user.Id)
	s.CarryHistory = true
	s.HistoryTurns = 0
	s.HistoryRecall = true
	assert.Equal(t, AutoHistoryWithRec, EffectiveHistoryTurns(s))
	s.HistoryRecall = false
	assert.Equal(t, AutoHistoryNoRec, EffectiveHistoryTurns(s))
	s.CarryHistory = false
	assert.Equal(t, 0, EffectiveHistoryTurns(s))

	// 3. Cross-chat recall hard dependency on History Recall
	depSettings := DefaultUserAdvancedSettings(user.Id)
	depSettings.HistoryRecall = false
	depSettings.CrossChatRecall = true
	require.NoError(t, NormalizeAndValidateSettings(&depSettings))
	assert.False(t, depSettings.CrossChatRecall, "cross_chat_recall must be forced OFF when history_recall is OFF")

	// 4. Deep Research 4-row takeover (non-destructive) & multi-model disablement
	dr := DefaultUserAdvancedSettings(user.Id)
	dr.WebSearch = false
	dr.MaxSearchCount = 5
	dr.WebFetch = false
	dr.MaxToolLoops = 12
	dr.DeepResearch = true

	effSingle := ComputeEffectiveSettings(dr, false)
	assert.True(t, effSingle.DeepResearchActive)
	assert.True(t, effSingle.WebSearch)
	assert.Equal(t, 20, effSingle.MaxSearchCount)
	assert.True(t, effSingle.WebFetch)
	assert.Equal(t, 60, effSingle.MaxToolLoops)
	// Original saved values remain untouched when Deep Research is toggled back OFF
	assert.False(t, dr.WebSearch)
	assert.Equal(t, 5, dr.MaxSearchCount)
	assert.False(t, dr.WebFetch)
	assert.Equal(t, 12, dr.MaxToolLoops)

	effMulti := ComputeEffectiveSettings(dr, true)
	assert.False(t, effMulti.DeepResearchActive, "deep research must be disabled in multi-model mode")
	assert.False(t, effMulti.WebSearch)
	assert.Equal(t, 5, effMulti.MaxSearchCount)
	assert.Equal(t, 12, effMulti.MaxToolLoops)

	// 5. Mandatory model-pick validation blocks Save when media gen ON with 0 models
	for _, kind := range []string{"image", "video", "audio"} {
		bad := DefaultUserAdvancedSettings(user.Id)
		switch kind {
		case "image":
			bad.ImageGen = true
			bad.ImageGenModels = nil
		case "video":
			bad.VideoGen = true
			bad.VideoGenModels = nil
		case "audio":
			bad.AudioGen = true
			bad.AudioGenModels = nil
		}
		err := SaveAdvancedSettings(db, &bad)
		require.Error(t, err, "saving with %s_gen ON and 0 models must fail", kind)
	}

	// Succeeds once at least one model is selected & cascades downward clamps cleanly
	valid := DefaultUserAdvancedSettings(user.Id)
	valid.ImageGen = true
	valid.ImageGenModels = workspace.JSONStringSlice{"flux-pro", "flux-pro"}
	valid.TaskTokenBudget = 500_000
	valid.MaxSubmitTokens = 800_000
	valid.DocChunkThreshold = 600_000
	require.NoError(t, SaveAdvancedSettings(db, &valid))
	reloaded, err := GetOrDefaultAdvancedSettings(db, user.Id)
	require.NoError(t, err)
	assert.Equal(t, workspace.JSONStringSlice{"flux-pro"}, reloaded.ImageGenModels)
	assert.Equal(t, 500_000, reloaded.MaxSubmitTokens)
	assert.Equal(t, 500_000, reloaded.DocChunkThreshold)

	// 6. Layer-2 Context Window 30% safety margin truncation via tokenkit
	msgs := []map[string]any{
		{"role": "system", "content": "You are a precise assistant."},
	}
	for i := 0; i < 20; i++ {
		msgs = append(msgs, map[string]any{
			"role":    "user",
			"content": fmt.Sprintf("Turn %d: %s", i, strings.Repeat("alpha beta gamma delta ", 60)),
		})
	}
	msgs = append(msgs, map[string]any{
		"role":    "user",
		"content": "Final question that MUST be preserved.",
	})
	// Model window = 1000 tokens -> 30% safety margin leaves 700 tokens effective cap!
	kept, tokCount, truncated := ApplyContextWindowBudget("gpt-4o", msgs, 100_000, 1000)
	assert.True(t, truncated)
	assert.LessOrEqual(t, tokCount, 700, "context window must enforce 30%% safety margin")
	require.GreaterOrEqual(t, len(kept), 2)
	assert.Equal(t, "system", kept[0]["role"])
	assert.Equal(t, "Final question that MUST be preserved.", kept[len(kept)-1]["content"])
}

func TestEinoStagedApprovalGraphInterruptAndDBCheckpointResume(t *testing.T) {
	db := setupAgentKitTestDB(t)
	ctx := context.Background()
	store := NewDBCheckPointStore(db)

	var finalizerCalls atomic.Int32
	runnable, err := BuildStagedApprovalGraph(ctx, store, func(_ context.Context, payload string, approved bool, notes string) (string, error) {
		finalizerCalls.Add(1)
		if !approved {
			return "REJECTED:" + notes, nil
		}
		return "FINALIZED:" + payload + "|notes=" + notes, nil
	})
	require.NoError(t, err)

	checkpointID := "stage_run_001"

	// Phase 1: Invoke with RequireReview=true -> MUST interrupt cleanly and persist checkpoint in DB
	_, err = runnable.Invoke(ctx, StagedWorkflowInput{
		RunID:         "run_1",
		StageName:     "script_approval",
		DraftPayload:  "Initial screenplay draft v1",
		RequireReview: true,
	}, compose.WithCheckPointID(checkpointID))
	require.Error(t, err)

	info, isInterrupted := compose.ExtractInterruptInfo(err)
	require.True(t, isInterrupted, "Eino graph must surface StatefulInterrupt")
	require.NotNil(t, info)
	assert.Equal(t, int32(0), finalizerCalls.Load(), "finalizer must NOT run before human approval")

	// Verify DB checkpoint persistence in `mowan_agent_checkpoints`
	rawCP, exists, err := store.Get(ctx, checkpointID)
	require.NoError(t, err)
	require.True(t, exists)
	require.NotEmpty(t, rawCP)

	// Extract interrupt ID and resume with edited payload + reviewer notes!
	require.NotEmpty(t, info.InterruptContexts)
	interruptID := info.InterruptContexts[0].ID

	decisionBytes, err := common.Marshal(StagedWorkflowResumeDecision{
		Approved:      true,
		EditedPayload: "Approved screenplay draft v2",
		Notes:         "Looks great for production",
	})
	require.NoError(t, err)

	resumeCtx := compose.ResumeWithData(ctx, interruptID, string(decisionBytes))
	out, err := runnable.Invoke(resumeCtx, StagedWorkflowInput{}, compose.WithCheckPointID(checkpointID))
	require.NoError(t, err)
	assert.True(t, out.Approved)
	assert.Equal(t, "run_1", out.RunID)
	assert.Equal(t, "FINALIZED:Approved screenplay draft v2|notes=Looks great for production", out.FinalPayload)
	assert.Equal(t, int32(1), finalizerCalls.Load())
}

func TestEinoReActGraphToolLoopSharedQuotaAndBudgetWrapUp(t *testing.T) {
	db := setupAgentKitTestDB(t)
	user := seedAgentTestUser(t, db, 102, "agent_runner", common.RoleCommonUser)
	ctx := context.Background()

	t.Run("SharedPerMessageImageQuotaToolChunkingAndArtifacts", func(t *testing.T) {
		var mediaGenCalls atomic.Int32
		SetMediaGenerationExecutor(func(_ context.Context, req MediaGenerationRequest) (*MediaGenerationResult, error) {
			mediaGenCalls.Add(1)
			return &MediaGenerationResult{
				Kind:      req.Kind,
				ModelName: req.ModelName,
				Status:    "succeeded",
				QuotaCost: 500,
				Items: []MediaGenerationItem{
					{
						URL:       fmt.Sprintf("/api/mowan/workspace/assets/ast_%d/content", mediaGenCalls.Load()),
						AssetID:   fmt.Sprintf("ast_%d", mediaGenCalls.Load()),
						MimeType:  "image/png",
						Filename:  fmt.Sprintf("gen_%d.png", mediaGenCalls.Load()),
						ModelName: req.ModelName,
					},
				},
			}, nil
		})

		SetWebSearchExecutor(func(_ context.Context, req WebSearchRequest) (*WebSearchResult, error) {
			// Return oversized tool output to trigger tool_result auto-chunking!
			huge := strings.Repeat("Mowan gateway quantum benchmark data section. ", 1200)
			return &WebSearchResult{
				RawJSON: fmt.Sprintf(`{"query":%q,"results":[{"title":"Benchmark","snippet":%q}]}`, req.Query, huge),
			}, nil
		})

		var step atomic.Int32
		SetToolChatRelayExecutor(func(_ context.Context, req InternalToolChatRelayRequest) (*InternalToolChatRelayResult, error) {
			n := step.Add(1)
			switch n {
			case 1:
				// Call generate_image 3 times with count=1 when max_image_gen=2, plus web_search + markmap + vchart + webpage!
				toolCalls := []map[string]any{
					{"index": 0, "id": "call_img_1", "type": "function", "function": map[string]any{"name": "generate_image", "arguments": `{"prompt":"cat 1","count":1}`}},
					{"index": 1, "id": "call_img_2", "type": "function", "function": map[string]any{"name": "generate_image", "arguments": `{"prompt":"cat 2","count":1}`}},
					{"index": 2, "id": "call_img_3", "type": "function", "function": map[string]any{"name": "generate_image", "arguments": `{"prompt":"cat 3 should fail quota","count":1}`}},
					{"index": 3, "id": "call_ws_1", "type": "function", "function": map[string]any{"name": "web_search", "arguments": `{"query":"mowan benchmark"}`}},
					{"index": 4, "id": "call_mm_1", "type": "function", "function": map[string]any{"name": "render_mindmap", "arguments": `{"title":"Arch Map","markdown":"# Gateway\n## Eino\n## Billing"}`}},
					{"index": 5, "id": "call_vc_1", "type": "function", "function": map[string]any{"name": "render_chart", "arguments": `{"title":"BTC K-Line","chart_type":"candlestick","spec":{"values":[{"date":"2026-01-01","open":100,"close":110,"high":115,"low":95}]}}`}},
					{"index": 6, "id": "call_wp_1", "type": "function", "function": map[string]any{"name": "render_webpage", "arguments": `{"title":"Demo","html":"<h1>Hello</h1><script>console.log(1)</script>"}`}},
				}
				raw, _ := common.Marshal(map[string]any{
					"choices": []map[string]any{{"delta": map[string]any{"reasoning_content": "Planning tool calls...", "tool_calls": toolCalls}}},
				})
				require.NoError(t, req.OnRawSSELine(raw))
				usageLine := `{"choices":[],"usage":{"prompt_tokens":120,"completion_tokens":40,"total_tokens":160}}`
				require.NoError(t, req.OnRawSSELine([]byte(usageLine)))
				return &InternalToolChatRelayResult{ChannelID: 11, ChannelName: "Primary", QuotaCost: 300}, nil
			default:
				// Verify the 3rd image call got quota rejection in tool messages!
				var payload struct {
					Messages []map[string]any `json:"messages"`
				}
				require.NoError(t, common.Unmarshal(req.PayloadJSON, &payload))
				foundQuotaReject := false
				for _, m := range payload.Messages {
					if m["role"] == "tool" && m["tool_call_id"] == "call_img_3" {
						contentStr, _ := m["content"].(string)
						if strings.Contains(contentStr, "limit reached") || strings.Contains(contentStr, "quota") {
							foundQuotaReject = true
						}
					}
				}
				assert.True(t, foundQuotaReject, "3rd generate_image call must be rejected by shared per-message quota")

				require.NoError(t, req.OnRawSSELine([]byte(`{"choices":[{"delta":{"content":"All artifacts and two images generated."}}]}`)))
				require.NoError(t, req.OnRawSSELine([]byte(`{"choices":[],"usage":{"prompt_tokens":200,"completion_tokens":25,"total_tokens":225}}`)))
				return &InternalToolChatRelayResult{ChannelID: 11, ChannelName: "Primary", QuotaCost: 400}, nil
			}
		})

		s := DefaultUserAdvancedSettings(user.Id)
		s.ImageGen = true
		s.MaxImageGen = 2
		s.ImageGenModels = workspace.JSONStringSlice{"flux-pro"}
		s.SmartContextOpt = true
		s.ToolChunkThreshold = 200 // Low threshold in test so oversized web_search result chunks into DB
		s.MaxSubmitTokens = 500_000
		eff := ComputeEffectiveSettings(s, false)
		eff.EffectiveToolChunkThreshold = 200

		var sseEvents []workspace.ChatSSEEvent
		res, err := RunAgentReActGraph(ctx, AgentRunInput{
			UserID:          user.Id,
			ConversationID:  "conv_react_1",
			AssistantMsgID:  "msg_asst_1",
			ModelName:       "deepseek-chat",
			ModelContextWin: 128_000,
			Settings:        eff,
			InitialMessages: []*schema.Message{
				schema.SystemMessage("You are a helpful agent."),
				schema.UserMessage("Generate 3 cats, search benchmark, and make charts."),
			},
			DB: db,
			EmitSSE: func(ev workspace.ChatSSEEvent) error {
				sseEvents = append(sseEvents, ev)
				return nil
			},
		})
		require.NoError(t, err)
		assert.Equal(t, int32(2), mediaGenCalls.Load(), "shared per-message quota must allow at most 2 generated images")
		assert.Equal(t, "All artifacts and two images generated.", res.Content)
		assert.Contains(t, res.ReasoningContent, "Planning tool calls")
		assert.Equal(t, 1, res.ToolLoopsUsed)
		assert.Equal(t, int64(1700), res.QuotaCost, "quota must aggregate chat turns (300+400) plus 2 generated images (500+500)")
		assert.False(t, res.BudgetWrapUp)

		// Verify all structured artifacts emitted (2 generated images + markmap + vchart + webpage)
		kinds := map[string]int{}
		for _, a := range res.Artifacts {
			kinds[a.Kind]++
		}
		assert.Equal(t, 2, kinds["generated_media"])
		assert.Equal(t, 1, kinds["markmap"])
		assert.Equal(t, 1, kinds["vchart"])
		assert.Equal(t, 1, kinds["html_sandbox"])

		// Verify oversized web_search tool result was chunked into mowan_memory_chunks!
		var toolChunks int64
		require.NoError(t, db.Model(&MemoryChunk{}).
			Where("user_id = ? AND conversation_id = ? AND source_type = ?", user.Id, "conv_react_1", ChunkSourceToolResult).
			Count(&toolChunks).Error)
		assert.GreaterOrEqual(t, toolChunks, int64(2), "oversized tool result must be auto-chunked into external memory")
		assert.NotEmpty(t, sseEvents)
	})

	t.Run("TaskTokenBudgetGracefulWrapUpWithoutError", func(t *testing.T) {
		SetWebSearchExecutor(func(_ context.Context, req WebSearchRequest) (*WebSearchResult, error) {
			return &WebSearchResult{RawJSON: `{"results":[{"title":"Quick hit"}]}`}, nil
		})

		var callCount atomic.Int32
		SetToolChatRelayExecutor(func(_ context.Context, req InternalToolChatRelayRequest) (*InternalToolChatRelayResult, error) {
			n := callCount.Add(1)
			var payload map[string]any
			require.NoError(t, common.Unmarshal(req.PayloadJSON, &payload))
			if n == 1 {
				// Tool call consumes 600,000 tokens -> exceeds 500,000 budget!
				raw := `{"choices":[{"delta":{"tool_calls":[{"index":0,"id":"c1","type":"function","function":{"name":"web_search","arguments":"{\"query\":\"budget test\"}"}}]}}]}`
				require.NoError(t, req.OnRawSSELine([]byte(raw)))
				require.NoError(t, req.OnRawSSELine([]byte(`{"choices":[],"usage":{"prompt_tokens":500000,"completion_tokens":100000,"total_tokens":600000}}`)))
				return &InternalToolChatRelayResult{ChannelID: 12, QuotaCost: 900}, nil
			}
			// Second call MUST be tool-less wrap-up!
			_, hasTools := payload["tools"]
			assert.False(t, hasTools, "wrap-up pass must strip tools so model summarizes cleanly")
			require.NoError(t, req.OnRawSSELine([]byte(`{"choices":[{"delta":{"content":"Graceful wrap-up summary based on findings."}}]}`)))
			require.NoError(t, req.OnRawSSELine([]byte(`{"choices":[],"usage":{"prompt_tokens":500,"completion_tokens":50,"total_tokens":550}}`)))
			return &InternalToolChatRelayResult{ChannelID: 12, QuotaCost: 100}, nil
		})

		s := DefaultUserAdvancedSettings(user.Id)
		s.TaskTokenBudget = 500_000
		eff := ComputeEffectiveSettings(s, false)

		res, err := RunAgentReActGraph(ctx, AgentRunInput{
			UserID:          user.Id,
			ConversationID:  "conv_budget_1",
			AssistantMsgID:  "msg_budget_1",
			ModelName:       "deepseek-chat",
			ModelContextWin: 1_000_000,
			Settings:        eff,
			InitialMessages: []*schema.Message{
				schema.UserMessage("Do deep research within budget."),
			},
			DB: db,
		})
		require.NoError(t, err, "exhausting task_token_budget must NOT return an error")
		assert.True(t, res.BudgetWrapUp, "result must flag graceful BudgetWrapUp")
		assert.Equal(t, "Graceful wrap-up summary based on findings.", res.Content)
		assert.Equal(t, int32(2), callCount.Load())
	})
}

func TestHybridRetrievalRRFAndBM25FallbackAndFourChunkTargets(t *testing.T) {
	db := setupAgentKitTestDB(t)
	user := seedAgentTestUser(t, db, 103, "rag_user", common.RoleCommonUser)
	ctx := context.Background()

	// 1. Little-endian float32 BLOB encode/decode round-trip + cosine
	origVec := []float32{0.6, 0.8, 0.0, -0.25}
	blob := EncodeFloat32Vector(origVec)
	require.Len(t, blob, 16)
	decoded := DecodeFloat32Vector(blob)
	require.Len(t, decoded, 4)
	for i := range origVec {
		assert.InDelta(t, origVec[i], decoded[i], 1e-6)
	}
	assert.InDelta(t, 1.0, CosineSimilarity(origVec, decoded), 1e-6)

	// 2. Hybrid RRF ranking (BM25 + vector cosine)
	docs := []HybridDoc{
		{ID: "d1", Text: "Kubernetes deployment guide for microservices", EmbeddingBlob: EncodeFloat32Vector([]float32{0.1, 0.9})},
		{ID: "d2", Text: "魔丸网关配额计费与智能路由规范说明", EmbeddingBlob: EncodeFloat32Vector([]float32{0.98, 0.02})},
		{ID: "d3", Text: "General cooking recipes for pasta", EmbeddingBlob: EncodeFloat32Vector([]float32{0.0, 1.0})},
	}
	ranked := RankHybridRRF("魔丸 计费 路由", []float32{1.0, 0.0}, docs, 2)
	require.Len(t, ranked, 2)
	assert.Equal(t, "d2", ranked[0].ID)

	// 3. Graceful BM25-only degradation when embedding channel is missing / errors
	SetEmbeddingExecutor(func(_ context.Context, _ int, _ []string) (string, [][]float32, error) {
		return "", nil, errors.New("no embedding channel configured")
	})

	// Seed 2 conversations so cross-conversation recall returns explicit provenance!
	convA := workspace.WorkspaceConversation{
		ID:        "conv_alpha",
		UserID:    user.Id,
		Title:     "Q3 Architecture Review",
		ModelName: "gpt-4o",
	}
	convB := workspace.WorkspaceConversation{
		ID:        "conv_beta",
		UserID:    user.Id,
		Title:     "Billing Audit Notes",
		ModelName: "gpt-4o",
	}
	require.NoError(t, db.Create(&convA).Error)
	require.NoError(t, db.Create(&convB).Error)

	// Index all 4 chunking targets: document, pasted_text, history, tool_result
	targets := []struct {
		convID     string
		sourceType string
		sourceID   string
		title      string
		text       string
	}{
		{"conv_alpha", ChunkSourceDocument, "doc_1", "arch.md", "# Architecture\n" + strings.Repeat("Distributed gateway routing pipeline design paragraph.\n\n", 180)},
		{"conv_alpha", ChunkSourcePastedText, "paste_1", "pasted.txt", strings.Repeat("Pasted production stacktrace token timeout details paragraph.\n\n", 180)},
		{"conv_alpha", ChunkSourceHistory, "hist_1", "Earlier chat", strings.Repeat("Earlier turn discussed Redis cache eviction policy details.\n\n", 180)},
		{"conv_beta", ChunkSourceToolResult, "tool_1", "billing_audit.json", strings.Repeat("Quarterly billing settlement quota refund reconciliation report.\n\n", 180)},
	}
	for _, tc := range targets {
		sum, err := IndexOversizedContent(ctx, db, IndexContentInput{
			UserID:         user.Id,
			ConversationID: tc.convID,
			ModelName:      "gpt-4o",
			SourceType:     tc.sourceType,
			SourceID:       tc.sourceID,
			SourceTitle:    tc.title,
			FullText:       tc.text,
			ChunkThreshold: 50,
			TargetTokens:   250,
		})
		require.NoError(t, err)
		assert.True(t, sum.Chunked, "target %s should be chunked", tc.sourceType)
		assert.GreaterOrEqual(t, sum.ChunkCount, 2)
	}

	// Fetch exact chunk by index
	chk, err := FetchMemoryChunk(ctx, db, user.Id, "conv_alpha", "doc_1", 0)
	require.NoError(t, err)
	assert.Contains(t, chk.Content, "Architecture")

	// Cross-conversation search degrades cleanly to BM25 and includes conversation provenance!
	hits, usedVec, err := SearchChunksHybrid(ctx, db, user.Id, "conv_alpha", true, "billing settlement refund", 5)
	require.NoError(t, err)
	assert.False(t, usedVec, "must degrade cleanly to pure BM25 when embedding executor errors")
	require.NotEmpty(t, hits)
	assert.Equal(t, "conv_beta", hits[0].ConversationID)
	assert.Equal(t, "Billing Audit Notes", hits[0].ConversationTitle)

	// Without cross-chat enabled, conv_beta chunks must NOT leak into conv_alpha search!
	sameChatHits, _, err := SearchChunksHybrid(ctx, db, user.Id, "conv_alpha", false, "billing settlement refund", 5)
	require.NoError(t, err)
	for _, h := range sameChatHits {
		assert.Equal(t, "conv_alpha", h.ConversationID)
	}

	// 4. PrepareDocumentForContext: doc_auto_summary ON (cached summary) vs OFF (structural Outline)
	longDocBytes := []byte("# Chapter 1: Overview\n" + strings.Repeat("System architecture overview text. ", 120) +
		"\n## Chapter 2: Billing\n" + strings.Repeat("Exact settlement and pre-deduction rules. ", 120))

	var summarizerCalls atomic.Int32
	summarizer := func(_ context.Context, filename, _ string) (string, error) {
		summarizerCalls.Add(1)
		return "Concise AI summary for " + filename, nil
	}

	effSumOn := ComputeEffectiveSettings(DefaultUserAdvancedSettings(user.Id), false)
	effSumOn.SmartContextOpt = true
	effSumOn.DocAutoSummary = true
	effSumOn.EffectiveDocChunkThreshold = 50

	asset1 := workspace.WorkspaceAsset{ID: "ast_doc_1", Name: "spec.md", MimeType: "text/markdown", SizeBytes: int64(len(longDocBytes))}
	// doc_auto_summary = true -> calls summarizer once, then hits DB cache on 2nd call!
	resOn1, err := PrepareDocumentForContext(ctx, db, user.Id, "conv_alpha", "gpt-4o", asset1, longDocBytes, effSumOn, summarizer)
	require.NoError(t, err)
	assert.True(t, resOn1.Chunked)
	assert.True(t, resOn1.UsedSummary)
	assert.Contains(t, resOn1.PromptInjection, "Concise AI summary for spec.md")
	assert.Equal(t, int32(1), summarizerCalls.Load())

	resOn2, err := PrepareDocumentForContext(ctx, db, user.Id, "conv_alpha", "gpt-4o", asset1, longDocBytes, effSumOn, summarizer)
	require.NoError(t, err)
	assert.True(t, resOn2.UsedSummary)
	assert.Equal(t, int32(1), summarizerCalls.Load(), "second call must reuse cached document summary")

	// doc_auto_summary = false -> does NOT call summarizer; injects structural Outline instead!
	effSumOff := effSumOn
	effSumOff.DocAutoSummary = false
	asset2 := workspace.WorkspaceAsset{ID: "ast_doc_2", Name: "spec2.md", MimeType: "text/markdown", SizeBytes: int64(len(longDocBytes))}
	resOff, err := PrepareDocumentForContext(ctx, db, user.Id, "conv_alpha", "gpt-4o", asset2, longDocBytes, effSumOff, summarizer)
	require.NoError(t, err)
	assert.True(t, resOff.Chunked)
	assert.False(t, resOff.UsedSummary)
	assert.True(t, resOff.UsedOutline)
	assert.Contains(t, resOff.PromptInjection, "Chapter 1: Overview")
	assert.Contains(t, resOff.PromptInjection, "Chapter 2: Billing")
	assert.Equal(t, int32(1), summarizerCalls.Load(), "summarizer must NOT run when doc_auto_summary is OFF")
}

func TestLongTermMemoryRecallCapInterviewAndSafeIncrementalTidyRollback(t *testing.T) {
	db := setupAgentKitTestDB(t)
	user := seedAgentTestUser(t, db, 104, "memory_user", common.RoleCommonUser)
	ctx := context.Background()

	// 1. Token budget cap <= 2,500 tokens enforced via tokenkit!
	for i := 0; i < 30; i++ {
		_, err := CreateMemory(ctx, db, CreateMemoryInput{
			UserID:   user.Id,
			Category: "work",
			Content:  fmt.Sprintf("Project note #%d: %s", i, strings.Repeat("backend distributed systems Go architecture ", 35)),
			Source:   MemorySourceAuto,
		})
		require.NoError(t, err)
	}
	recalled, err := RecallMemoriesForPrompt(ctx, db, user.Id, "gpt-4o", "distributed systems Go architecture", AutoRecallMaxTokens)
	require.NoError(t, err)
	assert.NotEmpty(t, recalled.Items)
	assert.LessOrEqual(t, recalled.TokenCount, AutoRecallMaxTokens)
	assert.LessOrEqual(t, tokenkit.Count("gpt-4o", recalled.FormattedText), AutoRecallMaxTokens+120)

	// 2. Guided Interview dynamically skips already-remembered dimensions!
	user2 := seedAgentTestUser(t, db, 105, "interview_user", common.RoleCommonUser)
	_, err = CreateMemory(ctx, db, CreateMemoryInput{
		UserID:   user2.Id,
		Category: "identity",
		Content:  "I am a senior staff Go engineer based in Shanghai",
		Source:   MemorySourceManual,
	})
	require.NoError(t, err)

	interviewRes, err := StartMemoryInterview(ctx, db, user2.Id, "gpt-4o")
	require.NoError(t, err)
	assert.NotEmpty(t, interviewRes.Conversation.ID)
	assert.Contains(t, interviewRes.SkippedDimensions, "occupation", "already known occupation dimension must be skipped")
	assert.NotContains(t, interviewRes.RemainingDimensions, "occupation")
	assert.GreaterOrEqual(t, len(interviewRes.RemainingDimensions), 3)
	require.NotEmpty(t, interviewRes.Messages)

	// 3. Manual & User-Edited protection + Hard 40% reduction safety cap + Incremental Rollback!
	user3 := seedAgentTestUser(t, db, 106, "tidy_user", common.RoleCommonUser)

	// Create 1 manual memory (PROTECTED)
	manualMem, err := CreateMemory(ctx, db, CreateMemoryInput{
		UserID:   user3.Id,
		Category: "preference",
		Content:  "Always reply in concise Chinese bullet points",
		Source:   MemorySourceManual,
	})
	require.NoError(t, err)

	// Create 1 auto memory that the user edits (PROTECTED via UserEdited=true)
	editedAuto, err := CreateMemory(ctx, db, CreateMemoryInput{
		UserID:   user3.Id,
		Category: "work",
		Content:  "Working on Mowan AI Gateway",
		Source:   MemorySourceAuto,
	})
	require.NoError(t, err)
	newContent := "Working on Mowan AI Gateway v3 (user verified)"
	editedAuto, err = UpdateUserMemory(ctx, db, user3.Id, editedAuto.ID, UpdateMemoryInput{Content: &newContent})
	require.NoError(t, err)
	assert.True(t, editedAuto.UserEdited)

	// Create 8 near-duplicate auto memories (total before_count = 10 -> 40% cap = at most 4 deletions!)
	var dupIDs []string
	for i := 0; i < 8; i++ {
		m, err := CreateMemory(ctx, db, CreateMemoryInput{
			UserID:   user3.Id,
			Category: "auto_note",
			Content:  "User likes drinking iced Americano coffee every morning at work",
			Source:   MemorySourceAuto,
		})
		require.NoError(t, err)
		dupIDs = append(dupIDs, m.ID)
	}

	// Pass an aggressive custom proposal attempting to delete manualMem, editedAuto, AND all 7 duplicate auto memories!
	logEntry, err := RunMemoryTidy(ctx, db, user3.Id, "manual", &TidyProposal{
		DeleteIDs: append([]string{manualMem.ID, editedAuto.ID}, dupIDs[1:]...),
	})
	require.NoError(t, err)
	assert.Equal(t, "succeeded", logEntry.Status)
	assert.Equal(t, 10, logEntry.BeforeCount)
	assert.GreaterOrEqual(t, logEntry.AfterCount, 6, "hard 40%% safety cap must prevent net reduction > 4 out of 10")

	activeAfterTidy, err := ListActiveMemories(ctx, db, user3.Id, "", "")
	require.NoError(t, err)
	activeIDs := map[string]bool{}
	for _, m := range activeAfterTidy {
		activeIDs[m.ID] = true
	}
	assert.True(t, activeIDs[manualMem.ID], "manual memory MUST be protected from tidy")
	assert.True(t, activeIDs[editedAuto.ID], "user_edited memory MUST be protected from tidy")

	// Create a brand-new post-tidy memory BEFORE rolling back!
	postTidyMem, err := CreateMemory(ctx, db, CreateMemoryInput{
		UserID:   user3.Id,
		Category: "goals",
		Content:  "Post-tidy new goal created after tidy run",
		Source:   MemorySourceManual,
	})
	require.NoError(t, err)

	// Strictly incremental rollback restores deleted items while preserving postTidyMem!
	rbLog, restoredCount, err := RollbackMemoryTidy(ctx, db, user3.Id, logEntry.ID)
	require.NoError(t, err)
	assert.Equal(t, "rolled_back", rbLog.Status)
	assert.Equal(t, logEntry.BeforeCount-logEntry.AfterCount, restoredCount)

	activeAfterRollback, err := ListActiveMemories(ctx, db, user3.Id, "", "")
	require.NoError(t, err)
	assert.Equal(t, 11, len(activeAfterRollback), "all 10 pre-tidy memories + 1 post-tidy memory must exist")
	foundPost := false
	for _, m := range activeAfterRollback {
		if m.ID == postTidyMem.ID {
			foundPost = true
		}
	}
	assert.True(t, foundPost, "incremental rollback MUST preserve post-tidy new memories")

	// 4. Weekly background tidy honors `memory_bg_tidy` flag
	bgSettings := DefaultUserAdvancedSettings(user3.Id)
	bgSettings.MemoryBgTidy = true
	require.NoError(t, SaveAdvancedSettings(db, &bgSettings))
	processed, tidied, err := RunWeeklyBackgroundMemoryTidy(ctx, db)
	require.NoError(t, err)
	assert.Equal(t, 1, processed)
	assert.Equal(t, 1, tidied)
}

func TestSkillsPlazaLimitsFreeVsPaidDepsCheckOnlyImportAndAdminModeration(t *testing.T) {
	db := setupAgentKitTestDB(t)
	author := seedAgentTestUser(t, db, 201, "skill_author", common.RoleCommonUser)
	otherUser := seedAgentTestUser(t, db, 202, "skill_viewer", common.RoleCommonUser)
	adminUser := seedAgentTestUser(t, db, 203, "skill_admin", common.RoleAdminUser)
	ctx := context.Background()

	// 1. Public + check_only skill hides raw content from non-authors, visible to author & admin
	created, err := CreateUserSkill(ctx, db, author.Id, author.Username, UpsertSkillInput{
		Name:          "Secret Prompt Craft",
		Avatar:        "🔒",
		Category:      "writing",
		Description:   "Proprietary editorial system prompt",
		Content:       "TOP SECRET PROMPT INSTRUCTIONS",
		RequiredTools: []string{"web_search"},
		IsPublic:      true,
		CheckOnly:     true,
	})
	require.NoError(t, err)
	assert.False(t, created.ContentHidden)
	assert.Equal(t, "TOP SECRET PROMPT INSTRUCTIONS", created.Content)

	viewerList, err := ListSkillsForUser(ctx, db, otherUser.Id, false, ListSkillsFilter{Source: "community"})
	require.NoError(t, err)
	require.Len(t, viewerList, 1)
	assert.True(t, viewerList[0].ContentHidden)
	assert.Empty(t, viewerList[0].Content, "check_only skill must hide raw content from non-authors")

	adminList, err := ListSkillsForUser(ctx, db, adminUser.Id, true, ListSkillsFilter{Source: "community"})
	require.NoError(t, err)
	require.Len(t, adminList, 1)
	assert.False(t, adminList[0].ContentHidden)
	assert.Equal(t, "TOP SECRET PROMPT INSTRUCTIONS", adminList[0].Content)

	// 2. Free tool 1-click auto-enable vs Paid ($) tool NEVER auto-enabled
	otherSettings := DefaultUserAdvancedSettings(otherUser.Id)
	otherSettings.WebSearch = false
	otherSettings.ImageGen = false
	require.NoError(t, SaveAdvancedSettings(db, &otherSettings))

	// Free tool missing -> prompts first, then 1-click AutoEnableFreeTools=true enables & activates
	actRes1, err := ActivateUserSkill(ctx, db, otherUser.Id, created.ID, ActivateSkillInput{Mode: SkillModeResident})
	require.NoError(t, err)
	assert.False(t, actRes1.Activated)
	assert.True(t, actRes1.RequiresFreeTools)
	assert.False(t, actRes1.RequiresPaidSettings)
	assert.Equal(t, []string{"web_search"}, actRes1.MissingFreeTools)

	actRes2, err := ActivateUserSkill(ctx, db, otherUser.Id, created.ID, ActivateSkillInput{
		Mode:                SkillModeResident,
		AutoEnableFreeTools: true,
	})
	require.NoError(t, err)
	assert.True(t, actRes2.Activated)
	updatedSettings, err := GetOrDefaultAdvancedSettings(db, otherUser.Id)
	require.NoError(t, err)
	assert.True(t, updatedSettings.WebSearch, "1-click free tool auto-enable must persist web_search=true")

	// Paid ($) tool missing -> MUST return RequiresPaidSettings=true and NEVER auto-enable image_gen!
	paidSkill, err := CreateUserSkill(ctx, db, author.Id, author.Username, UpsertSkillInput{
		Name:          "Poster Studio Skill",
		Category:      "design",
		Description:   "Needs image generation",
		Content:       "Generate stunning posters.",
		RequiredTools: []string{"web_search", "image_gen"},
		IsPublic:      true,
	})
	require.NoError(t, err)
	paidAct, err := ActivateUserSkill(ctx, db, otherUser.Id, paidSkill.ID, ActivateSkillInput{
		Mode:                SkillModeOnDemand,
		AutoEnableFreeTools: true, // Even when true, paid switch MUST NOT auto-enable!
	})
	require.NoError(t, err)
	assert.False(t, paidAct.Activated)
	assert.True(t, paidAct.RequiresPaidSettings)
	assert.Equal(t, []string{"image_gen"}, paidAct.MissingPaidTools)
	checkSettings, err := GetOrDefaultAdvancedSettings(db, otherUser.Id)
	require.NoError(t, err)
	assert.False(t, checkSettings.ImageGen, "paid tool switch MUST NEVER be auto-enabled")

	// 3. Resident 30k rune limit & On-Demand 30-skill limit
	hugeSkill, err := CreateUserSkill(ctx, db, author.Id, author.Username, UpsertSkillInput{
		Name:     "35K Deep Playbook",
		Category: "coding",
		Content:  strings.Repeat("a", 35_000),
	})
	require.NoError(t, err)
	_, err = ActivateUserSkill(ctx, db, author.Id, hugeSkill.ID, ActivateSkillInput{Mode: SkillModeResident})
	require.Error(t, err, "skill > 30,000 chars must be rejected for resident slot")
	onDemandOK, err := ActivateUserSkill(ctx, db, author.Id, hugeSkill.ID, ActivateSkillInput{Mode: SkillModeOnDemand})
	require.NoError(t, err)
	assert.True(t, onDemandOK.Activated)

	// Fill remaining 29 on-demand slots -> 30 total OK, 31st blocked!
	for i := 0; i < 29; i++ {
		sk, err := CreateUserSkill(ctx, db, author.Id, author.Username, UpsertSkillInput{
			Name:     fmt.Sprintf("Skill #%d", i),
			Category: "coding",
			Content:  "Short skill instruction",
		})
		require.NoError(t, err)
		res, err := ActivateUserSkill(ctx, db, author.Id, sk.ID, ActivateSkillInput{Mode: SkillModeOnDemand})
		require.NoError(t, err)
		assert.True(t, res.Activated)
	}
	skill31, err := CreateUserSkill(ctx, db, author.Id, author.Username, UpsertSkillInput{
		Name:     "Skill #31 Overflow",
		Category: "coding",
		Content:  "Should fail limit",
	})
	require.NoError(t, err)
	_, err = ActivateUserSkill(ctx, db, author.Id, skill31.ID, ActivateSkillInput{Mode: SkillModeOnDemand})
	require.Error(t, err, "31st on-demand skill must be blocked")

	// 4. YAML Front-Matter import parsing + >30k truncation flag
	rawMD := "---\nname: YAML Skill\ncategory: research\ndescription: Parsed desc\nrequired_tools: [web_search, chart]\n---\n" + strings.Repeat("x", 32_000)
	parsed := ParseSkillImportText("yaml-skill.md", rawMD, SkillModeResident)
	assert.Equal(t, "YAML Skill", parsed.Name)
	assert.Equal(t, "research", parsed.Category)
	assert.Equal(t, []string{"web_search", "chart"}, parsed.RequiredTools)
	assert.True(t, parsed.Truncated)
	assert.Equal(t, MaxResidentSkillRunes, len([]rune(parsed.Content)))

	// 5. AI Polish via Gateway Relay (seed real channel + ability so ResolveUserRouting succeeds)
	ch := model.Channel{
		Id:     701,
		Name:   "Polish Test Channel",
		Type:   1,
		Status: common.ChannelStatusEnabled,
		Models: "gpt-4o",
		Key:    "sk-test-polish",
	}
	require.NoError(t, db.Create(&ch).Error)
	require.NoError(t, db.Create(&model.Ability{
		Group:     "default",
		Model:     "gpt-4o",
		ChannelId: ch.Id,
		Enabled:   true,
		Priority:  common.GetPointer(int64(1)),
		Weight:    1,
	}).Error)

	SetToolChatRelayExecutor(func(_ context.Context, req InternalToolChatRelayRequest) (*InternalToolChatRelayResult, error) {
		require.NoError(t, req.OnRawSSELine([]byte(`{"choices":[{"delta":{"content":"Polished structured skill prompt"}}]}`)))
		require.NoError(t, req.OnRawSSELine([]byte(`{"choices":[],"usage":{"prompt_tokens":40,"completion_tokens":15,"total_tokens":55}}`)))
		return &InternalToolChatRelayResult{ChannelID: 1, QuotaCost: 50}, nil
	})
	polished, err := PolishSkillContent(ctx, db, author.Id, "gpt-4o", "rough draft prompt", SkillModeResident)
	require.NoError(t, err)
	assert.Equal(t, "rough draft prompt", polished.OriginalContent)
	assert.Equal(t, "Polished structured skill prompt", polished.PolishedContent)
	assert.Equal(t, int64(50), polished.QuotaCost)

	// 6. Community report + real UserAuth 401 + Casbin-enforced HTTP admin moderation!
	realAuthEngine := gin.New()
	RegisterRoutes(realAuthEngine.Group("/api"))
	unauthRec := performAgentJSON(t, realAuthEngine, http.MethodGet, "/api/mowan/admin/workspace/skills/reports", nil)
	assert.Equal(t, http.StatusUnauthorized, unauthRec.Code, "unauthenticated request must return 401")

	userEngine := newAgentKitTestRouter(otherUser.Id, common.RoleCommonUser)
	reportRec := performAgentJSON(t, userEngine, http.MethodPost, "/api/mowan/workspace/agent/skills/"+created.ID+"/report", map[string]any{
		"reason": "spam",
		"detail": "Suspicious content",
	})
	require.Equal(t, http.StatusOK, reportRec.Code)

	// Common user MUST be denied admin skill reports endpoint (403)
	deniedRec := performAgentJSON(t, userEngine, http.MethodGet, "/api/mowan/admin/workspace/skills/reports", nil)
	assert.Equal(t, http.StatusForbidden, deniedRec.Code)

	// Grant Casbin WorkspaceAdminRead + WorkspaceAdminWrite to adminUser -> 200 OK
	require.NoError(t, authz.SetUserPermissions(adminUser.Id, authz.PermissionsMap{
		authz.ResourceWorkspace: {"read": true, "write": true},
	}))
	adminEngine := newAgentKitTestRouter(adminUser.Id, common.RoleAdminUser)
	listRec := performAgentJSON(t, adminEngine, http.MethodGet, "/api/mowan/admin/workspace/skills/reports?status=pending", nil)
	require.Equal(t, http.StatusOK, listRec.Code)
	var listResp struct {
		Success bool `json:"success"`
		Data    struct {
			Items []SkillReportAdminView `json:"items"`
		} `json:"data"`
	}
	require.NoError(t, common.Unmarshal(listRec.Body.Bytes(), &listResp))
	require.True(t, listResp.Success)
	require.Len(t, listResp.Data.Items, 1)

	reviewPath := fmt.Sprintf("/api/mowan/admin/workspace/skills/reports/%d", listResp.Data.Items[0].ID)
	reviewRec := performAgentJSON(t, adminEngine, http.MethodPut, reviewPath, map[string]any{
		"status":     "resolved",
		"admin_note": "Hidden after moderation review",
		"hide_skill": true,
	})
	require.Equal(t, http.StatusOK, reviewRec.Code)

	// Hidden skill no longer appears in community plaza
	afterHide, err := ListSkillsForUser(ctx, db, otherUser.Id, false, ListSkillsFilter{Source: "community"})
	require.NoError(t, err)
	for _, item := range afterHide {
		assert.NotEqual(t, created.ID, item.ID, "moderated hidden skill must be excluded from community plaza")
	}
}

func TestBeforePromptBuildHookDocAutoSummaryStripInlinedAndPreserveMultimodal(t *testing.T) {
	db := setupAgentKitTestDB(t)
	blobStore, err := workspace.NewLocalFSBlobStore(filepath.Join(t.TempDir(), "hook-blobs"))
	require.NoError(t, err)
	prevStore := workspace.DefaultBlobStore()
	workspace.SetDefaultBlobStore(blobStore)
	t.Cleanup(func() { workspace.SetDefaultBlobStore(prevStore) })

	user := seedAgentTestUser(t, db, 301, "hook_user", common.RoleCommonUser)
	ctx := context.Background()

	// Save settings with low chunk threshold (10,000) so our ~15k-token markdown doc & paste trigger smart chunking!
	s := DefaultUserAdvancedSettings(user.Id)
	s.SmartContextOpt = true
	s.DocAutoSummary = true
	s.DocChunkThreshold = 10_000
	s.MaxSubmitTokens = 500_000
	require.NoError(t, SaveAdvancedSettings(db, &s))

	// Create an oversized .md attachment (~15,000+ tokens)
	longDocBody := "# Section One: Architecture\n" + strings.Repeat("Distributed gateway routing pipeline telemetry and quota accounting details. ", 700) +
		"\n## Section Two: Security\n" + strings.Repeat("Strict multi-tenant isolation and sandbox enforcement rules. ", 700)
	docAsset, err := workspace.SaveAssetRecord(ctx, db, blobStore, workspace.SaveAssetInput{
		UserID:              user.Id,
		Filename:            "big_spec.md",
		DeclaredContentType: "text/markdown",
		Name:                "big_spec.md",
		Data:                []byte(longDocBody),
	})
	require.NoError(t, err)

	var summarizerCalls atomic.Int32
	SetToolChatRelayExecutor(func(_ context.Context, req InternalToolChatRelayRequest) (*InternalToolChatRelayResult, error) {
		summarizerCalls.Add(1)
		assert.Equal(t, ChatProtocolOpenAIResponses, req.Protocol)
		require.NoError(t, req.OnRawSSELine([]byte(`{"type":"response.output_text.delta","delta":"- Covers Architecture and Security sections."}`)))
		require.NoError(t, req.OnRawSSELine([]byte(`{"type":"response.completed","response":{"status":"completed","usage":{"input_tokens":300,"output_tokens":15,"total_tokens":315}}}`)))
		return &InternalToolChatRelayResult{ChannelID: 1, QuotaCost: 25}, nil
	})

	conv := &workspace.WorkspaceConversation{
		ID:        "conv_hook_1",
		UserID:    user.Id,
		Title:     "Spec Review",
		ModelName: "gpt-4o",
	}
	attRef := workspace.MessageAttachmentRef{
		AssetID:   docAsset.ID,
		Kind:      "document",
		Name:      docAsset.Name,
		MimeType:  docAsset.MimeType,
		SizeBytes: docAsset.SizeBytes,
	}

	// Simulate Wave-2 buildOpenAIUserContent which inlined the raw text document into the user message!
	inlinedPrompt := "Please review this spec.\n\n[Document: big_spec.md]\n" + longDocBody
	hctx1 := &workspace.ChatHookContext{
		UserID:       user.Id,
		Conversation: conv,
		UserMessage:  &workspace.WorkspaceMessage{ID: "u1", Role: "user", Content: "Please review this spec."},
		Attachments:  []workspace.MessageAttachmentRef{attRef},
		OpenAIMessages: []map[string]any{
			{"role": "user", "content": inlinedPrompt},
		},
	}
	require.NoError(t, beforePromptBuildHook(ctx, hctx1))
	assert.Equal(t, int32(1), summarizerCalls.Load(), "doc_auto_summary=ON must invoke real gateway summarizer (A17-2)")

	finalMsg1 := hctx1.OpenAIMessages[len(hctx1.OpenAIMessages)-1]
	finalText1 := messageTextForTokenCount(finalMsg1)
	assert.Contains(t, finalText1, "Please review this spec.")
	assert.Contains(t, finalText1, "Covers Architecture and Security sections.")
	assert.NotContains(t, finalText1, "[Document: big_spec.md]\n", "raw inlined document block MUST be stripped (A17-3)")
	assert.Less(t, len(finalText1), len(longDocBody)/4, "final prompt must stay compact after stripping raw inlined text doc")

	// Second call with same doc MUST hit mowan_doc_summary_cache without calling gateway summarizer again!
	hctx2 := &workspace.ChatHookContext{
		UserID:       user.Id,
		Conversation: conv,
		UserMessage:  &workspace.WorkspaceMessage{ID: "u2", Role: "user", Content: "Follow-up on spec."},
		Attachments:  []workspace.MessageAttachmentRef{attRef},
		OpenAIMessages: []map[string]any{
			{"role": "user", "content": "Follow-up on spec.\n\n[Document: big_spec.md]\n" + longDocBody},
		},
	}
	require.NoError(t, beforePromptBuildHook(ctx, hctx2))
	assert.Equal(t, int32(1), summarizerCalls.Load(), "second call must reuse cached gateway AI summary")

	// Now turn doc_auto_summary=OFF -> must NOT call summarizer and must inject structural Outline instead!
	s.DocAutoSummary = false
	require.NoError(t, SaveAdvancedSettings(db, &s))
	docAsset2, err := workspace.SaveAssetRecord(ctx, db, blobStore, workspace.SaveAssetInput{
		UserID:              user.Id,
		Filename:            "outline_spec.md",
		DeclaredContentType: "text/markdown",
		Name:                "outline_spec.md",
		Data:                []byte(longDocBody),
	})
	require.NoError(t, err)
	hctxOff := &workspace.ChatHookContext{
		UserID:       user.Id,
		Conversation: conv,
		UserMessage:  &workspace.WorkspaceMessage{ID: "u3", Role: "user", Content: "Check outline."},
		Attachments: []workspace.MessageAttachmentRef{{
			AssetID:   docAsset2.ID,
			Kind:      "document",
			Name:      docAsset2.Name,
			MimeType:  docAsset2.MimeType,
			SizeBytes: docAsset2.SizeBytes,
		}},
		OpenAIMessages: []map[string]any{
			{"role": "user", "content": "Check outline.\n\n[Document: outline_spec.md]\n" + longDocBody},
		},
	}
	require.NoError(t, beforePromptBuildHook(ctx, hctxOff))
	assert.Equal(t, int32(1), summarizerCalls.Load(), "doc_auto_summary=OFF must NOT call gateway summarizer")
	finalTextOff := messageTextForTokenCount(hctxOff.OpenAIMessages[len(hctxOff.OpenAIMessages)-1])
	assert.Contains(t, finalTextOff, "Section One: Architecture")
	assert.Contains(t, finalTextOff, "Section Two: Security")
	assert.NotContains(t, finalTextOff, "[Document: outline_spec.md]\n")

	// Oversized pasted text + attached image_url in the same turn MUST preserve the image_url part!
	hugePaste := strings.Repeat("Long pasted diagnostic log payload line for chunking verification.\n", 1400)
	hctxMulti := &workspace.ChatHookContext{
		UserID:       user.Id,
		Conversation: conv,
		UserMessage:  &workspace.WorkspaceMessage{ID: "u4", Role: "user", Content: hugePaste},
		OpenAIMessages: []map[string]any{
			{
				"role": "user",
				"content": []map[string]any{
					{"type": "text", "text": hugePaste},
					{"type": "image_url", "image_url": map[string]any{"url": "data:image/png;base64,iVBORw0KGgo="}},
				},
			},
		},
	}
	require.NoError(t, beforePromptBuildHook(ctx, hctxMulti))
	multiMsg := hctxMulti.OpenAIMessages[len(hctxMulti.OpenAIMessages)-1]
	parts, ok := multiMsg["content"].([]map[string]any)
	require.True(t, ok, "multimodal content parts slice must be preserved when pasted text is chunked (A17-3)")
	require.Len(t, parts, 2)
	assert.Equal(t, "text", parts[0]["type"])
	assert.Contains(t, parts[0]["text"], "Long Pasted Text Externalized")
	assert.Equal(t, "image_url", parts[1]["type"])
	imgURLMap, _ := parts[1]["image_url"].(map[string]any)
	assert.Equal(t, "data:image/png;base64,iVBORw0KGgo=", imgURLMap["url"])
}

func TestLayer2TruncationDropsOrphanToolMessages(t *testing.T) {
	db := setupAgentKitTestDB(t)
	user := seedAgentTestUser(t, db, 302, "orphan_guard_user", common.RoleCommonUser)

	var seenRoles []string
	SetToolChatRelayExecutor(func(_ context.Context, req InternalToolChatRelayRequest) (*InternalToolChatRelayResult, error) {
		var payload struct {
			Messages []struct {
				Role string `json:"role"`
			} `json:"messages"`
		}
		require.NoError(t, common.Unmarshal(req.PayloadJSON, &payload))
		for _, m := range payload.Messages {
			seenRoles = append(seenRoles, m.Role)
		}
		require.NoError(t, req.OnRawSSELine([]byte(`{"choices":[{"delta":{"content":"Done cleanly."}}]}`)))
		require.NoError(t, req.OnRawSSELine([]byte(`{"choices":[],"usage":{"prompt_tokens":50,"completion_tokens":5,"total_tokens":55}}`)))
		return &InternalToolChatRelayResult{ChannelID: 1, QuotaCost: 10}, nil
	})

	eff := ComputeEffectiveSettings(DefaultUserAdvancedSettings(user.Id), false)
	// Tiny ModelContextWin forces Layer-2 truncation right across an assistant(tool_calls) + tool boundary!
	_, err := RunAgentReActGraph(context.Background(), AgentRunInput{
		UserID:          user.Id,
		ConversationID:  "conv_orphan",
		AssistantMsgID:  "msg_orphan",
		ModelName:       "deepseek-chat",
		ModelContextWin: 600,
		Settings:        eff,
		InitialMessages: []*schema.Message{
			schema.SystemMessage("System prompt."),
			schema.UserMessage(strings.Repeat("old context words ", 180)),
			{
				Role: schema.Assistant,
				ToolCalls: []schema.ToolCall{
					{ID: "tc_1", Type: "function", Function: schema.FunctionCall{Name: "web_search", Arguments: `{"query":"old"}`}},
				},
			},
			{Role: schema.Tool, ToolCallID: "tc_1", Content: "short tool result"},
			schema.UserMessage("Current final question."),
		},
		DB: db,
	})
	require.NoError(t, err)
	require.NotEmpty(t, seenRoles)
	// Find first non-system role — it must NEVER be an orphaned "tool" message!
	for _, r := range seenRoles {
		if r == "system" {
			continue
		}
		assert.NotEqual(t, "tool", r, "trimmed Layer-2 window must never begin with an orphaned role=tool message")
		break
	}
}

func TestCollectConversationMediaTargetsSupportsStudioTaskRefWithoutAssetID(t *testing.T) {
	hctx := &workspace.ChatHookContext{
		HistoryMessages: []workspace.WorkspaceMessage{
			{
				ID:        "msg_asst_vid",
				Role:      "assistant",
				CreatedAt: 1700000200,
				Meta: workspace.JSONAnyMap{
					"artifacts": []any{
						map[string]any{
							"id":   "art_vid_1",
							"kind": "generated_media",
							"media": map[string]any{
								"kind":           "video",
								"model_name":     "sora-2",
								"studio_task_id": "svid_seam2_chat_1",
								"status":         "succeeded",
								"items": []any{
									map[string]any{
										"url":       "https://cdn.example.com/sora-clip.mp4",
										"filename":  "sora-clip.mp4",
										"mime_type": "video/mp4",
									},
								},
							},
						},
						map[string]any{
							"id":   "art_img_1",
							"kind": "generated_media",
							"media": map[string]any{
								"kind":       "image",
								"model_name": "gpt-image-1",
								"items": []any{
									map[string]any{
										"asset_id":       "ast_img_123",
										"studio_task_id": "simg_seam2_chat_2",
										"url":            "/api/mowan/workspace/assets/ast_img_123/content",
										"filename":       "poster.png",
										"mime_type":      "image/png",
									},
								},
							},
						},
					},
				},
			},
		},
	}

	targets := collectConversationMediaTargets(hctx)
	require.Len(t, targets, 2)

	// Video item with empty asset_id falls back cleanly to owner-verified studio_task:<id>:<idx> ref!
	assert.Equal(t, "studio_task:svid_seam2_chat_1:0", targets[0].ID)
	assert.Equal(t, "studio_task", targets[0].RefKind)
	assert.Equal(t, "studio_task:svid_seam2_chat_1:0", targets[0].RefID)
	assert.Equal(t, "video", targets[0].MediaType)
	assert.Equal(t, "sora-clip.mp4", targets[0].FileName)

	// Asset-backed image item keeps direct asset ref.
	assert.Equal(t, "ast_img_123", targets[1].ID)
	assert.Equal(t, "asset", targets[1].RefKind)
	assert.Equal(t, "ast_img_123", targets[1].RefID)
}

func TestAdminOfficialSkillsCRUDAndCasbinEnforcement(t *testing.T) {
	db := setupAgentKitTestDB(t)
	commonUser := seedAgentTestUser(t, db, 401, "common_skill_u", common.RoleCommonUser)
	adminUser := seedAgentTestUser(t, db, 402, "admin_skill_u", common.RoleAdminUser)
	ctx := context.Background()

	// 1. Unauthenticated request returns 401
	realAuthEngine := gin.New()
	RegisterRoutes(realAuthEngine.Group("/api"))
	unauthRec := performAgentJSON(t, realAuthEngine, http.MethodGet, "/api/mowan/admin/workspace/skills", nil)
	assert.Equal(t, http.StatusUnauthorized, unauthRec.Code)

	// 2. Common user without Casbin WorkspaceAdminRead/Write gets 403
	commonEngine := newAgentKitTestRouter(commonUser.Id, common.RoleCommonUser)
	assert.Equal(t, http.StatusForbidden, performAgentJSON(t, commonEngine, http.MethodGet, "/api/mowan/admin/workspace/skills", nil).Code)
	assert.Equal(t, http.StatusForbidden, performAgentJSON(t, commonEngine, http.MethodPost, "/api/mowan/admin/workspace/skills", map[string]any{
		"name":    "Blocked Skill",
		"content": "Should fail",
	}).Code)

	// 3. Grant Casbin permissions to adminUser -> full CRUD succeeds
	require.NoError(t, authz.SetUserPermissions(adminUser.Id, authz.PermissionsMap{
		authz.ResourceWorkspace: {"read": true, "write": true},
	}))
	adminEngine := newAgentKitTestRouter(adminUser.Id, common.RoleAdminUser)

	// List seeded official skills
	listRec := performAgentJSON(t, adminEngine, http.MethodGet, "/api/mowan/admin/workspace/skills?source=official", nil)
	require.Equal(t, http.StatusOK, listRec.Code)
	var listResp struct {
		Success bool `json:"success"`
		Data    struct {
			Items []SkillView `json:"items"`
		} `json:"data"`
	}
	require.NoError(t, common.Unmarshal(listRec.Body.Bytes(), &listResp))
	require.True(t, listResp.Success)
	assert.GreaterOrEqual(t, len(listResp.Data.Items), 6)

	// Create official skill
	createRec := performAgentJSON(t, adminEngine, http.MethodPost, "/api/mowan/admin/workspace/skills", map[string]any{
		"name":           "Official Financial Auditor",
		"avatar":         "📊",
		"category":       "analysis",
		"description":    "Audits quarterly financial statements.",
		"content":        "Review balance sheets and cashflow ratios systematically.",
		"required_tools": []string{"web_search", "chart"},
		"score":          95.5,
	})
	require.Equal(t, http.StatusOK, createRec.Code, createRec.Body.String())
	var createResp struct {
		Success bool      `json:"success"`
		Data    SkillView `json:"data"`
	}
	require.NoError(t, common.Unmarshal(createRec.Body.Bytes(), &createResp))
	require.True(t, createResp.Success)
	createdID := createResp.Data.ID
	assert.True(t, strings.HasPrefix(createdID, "skill_official_"))
	assert.Equal(t, "official", createResp.Data.Source)
	assert.Equal(t, "active", createResp.Data.Status)

	// Bind & report it, then hide via AdminUpdateSkill and verify user plaza hides it
	_, err := ActivateUserSkill(ctx, db, commonUser.Id, createdID, ActivateSkillInput{
		Mode:                SkillModeOnDemand,
		AutoEnableFreeTools: true,
	})
	require.NoError(t, err)
	_, err = CreateSkillReport(ctx, db, commonUser.Id, createdID, "other", "test report")
	require.NoError(t, err)

	updateRec := performAgentJSON(t, adminEngine, http.MethodPut, "/api/mowan/admin/workspace/skills/"+createdID, map[string]any{
		"name":           "Official Financial Auditor v2",
		"avatar":         "📈",
		"category":       "analysis",
		"description":    "Updated description",
		"content":        "Updated audit instructions.",
		"required_tools": []string{"chart"},
		"status":         "hidden",
		"score":          99.0,
	})
	require.Equal(t, http.StatusOK, updateRec.Code, updateRec.Body.String())

	userVisible, err := ListSkillsForUser(ctx, db, commonUser.Id, false, ListSkillsFilter{Source: "official"})
	require.NoError(t, err)
	for _, sk := range userVisible {
		assert.NotEqual(t, createdID, sk.ID, "hidden official skill must not appear in user plaza")
	}

	// Delete official skill -> cleans up skill, bindings, and reports
	delRec := performAgentJSON(t, adminEngine, http.MethodDelete, "/api/mowan/admin/workspace/skills/"+createdID, nil)
	require.Equal(t, http.StatusOK, delRec.Code, delRec.Body.String())

	var remainingSkill, remainingBindings, remainingReports int64
	require.NoError(t, db.Model(&WorkspaceSkill{}).Where("id = ?", createdID).Count(&remainingSkill).Error)
	require.NoError(t, db.Model(&UserSkillBinding{}).Where("skill_id = ?", createdID).Count(&remainingBindings).Error)
	require.NoError(t, db.Model(&SkillReport{}).Where("skill_id = ?", createdID).Count(&remainingReports).Error)
	assert.Equal(t, int64(0), remainingSkill)
	assert.Equal(t, int64(0), remainingBindings)
	assert.Equal(t, int64(0), remainingReports)
}

func TestRunAgentReActGraphPreservesPartialUsageAndToolEventsOnLaterTurnError(t *testing.T) {
	db := setupAgentKitTestDB(t)
	user := seedAgentTestUser(t, db, 991, "partial_err_user", common.RoleCommonUser)
	prevRelay := getToolChatRelayExecutor()
	prevSearch := getWebSearchExecutor()
	t.Cleanup(func() {
		SetToolChatRelayExecutor(prevRelay)
		SetWebSearchExecutor(prevSearch)
	})

	callNum := 0
	SetToolChatRelayExecutor(func(_ context.Context, req InternalToolChatRelayRequest) (*InternalToolChatRelayResult, error) {
		callNum++
		if callNum == 1 {
			require.NoError(t, req.OnRawSSELine([]byte(`{"choices":[{"delta":{"tool_calls":[{"index":0,"id":"call_ws_1","type":"function","function":{"name":"web_search","arguments":"{\"query\":\"test\"}"}}]}}]}`)))
			require.NoError(t, req.OnRawSSELine([]byte(`{"choices":[],"usage":{"prompt_tokens":2044,"completion_tokens":144,"total_tokens":2188}}`)))
			return &InternalToolChatRelayResult{
				ChannelID:   10,
				ChannelName: "xrtc deepseek",
				QuotaCost:   1310,
			}, nil
		}
		return &InternalToolChatRelayResult{
			StatusCode:   http.StatusInternalServerError,
			ErrorMessage: "upstream error: do request failed (request id: req-turn-2)",
		}, errors.New("upstream error: do request failed (request id: req-turn-2)")
	})
	SetWebSearchExecutor(func(_ context.Context, _ WebSearchRequest) (*WebSearchResult, error) {
		return nil, errors.New("web_search unavailable")
	})

	saved := DefaultUserAdvancedSettings(user.Id)
	saved.WebSearch = true
	eff := ComputeEffectiveSettings(saved, false)

	res, err := RunAgentReActGraph(context.Background(), AgentRunInput{
		UserID:         user.Id,
		ConversationID: "conv_partial_err",
		AssistantMsgID: "msg_partial_err",
		ModelName:      "DeepSeek-V4.1-Flash",
		Settings:       eff,
		InitialMessages: []*schema.Message{
			schema.UserMessage("hello"),
		},
		DB: db,
	})
	require.Error(t, err)
	require.NotNil(t, res, "partial state must be preserved when a later turn fails")
	assert.Equal(t, 2044, res.PromptTokens)
	assert.Equal(t, 144, res.CompletionTokens)
	assert.Equal(t, 2188, res.TotalTokens)
	assert.Equal(t, int64(1310), res.QuotaCost)
	assert.Equal(t, 10, res.ChannelID)
	assert.Equal(t, "xrtc deepseek", res.ChannelName)
	require.Len(t, res.ToolEvents, 1)
	assert.Equal(t, "web_search", res.ToolEvents[0].Name)
	assert.Contains(t, res.ToolEvents[0].Error, "web_search unavailable")

	cleaned := cleanAgentRunError(err)
	assert.Equal(t, "upstream error: do request failed (request id: req-turn-2)", cleaned)
	assert.NotContains(t, cleaned, "[NodeRunError]")
	assert.NotContains(t, cleaned, "node path:")
}

func TestBeforePromptBuildSkipsFailedEmptyPriorTurns(t *testing.T) {
	db := setupAgentKitTestDB(t)
	user := seedAgentTestUser(t, db, 992, "skip_failed_user", common.RoleCommonUser)
	hctx := &workspace.ChatHookContext{
		UserID: user.Id,
		Conversation: &workspace.WorkspaceConversation{
			ID:        "conv_skip_failed",
			ModelName: "DeepSeek-V4.1-Flash",
		},
		UserMessage: &workspace.WorkspaceMessage{
			ID:        "msg_u3",
			Role:      "user",
			TurnIndex: 3,
			Content:   "你有哪些skill",
		},
		HistoryMessages: []workspace.WorkspaceMessage{
			{ID: "msg_u1", Role: "user", TurnIndex: 1, Status: "complete", Content: "你好"},
			{ID: "msg_a1", Role: "assistant", TurnIndex: 1, Status: "complete", Content: "你好！"},
			{ID: "msg_u2", Role: "user", TurnIndex: 2, Status: "complete", Content: "搜索一下四川青霆科技有限公司"},
			{ID: "msg_a2", Role: "assistant", TurnIndex: 2, Status: "error", Content: ""},
		},
		OpenAIMessages: []map[string]any{
			{"role": "user", "content": "你有哪些skill"},
		},
	}

	require.NoError(t, beforePromptBuildHook(context.Background(), hctx))
	var contents []string
	for _, m := range hctx.OpenAIMessages {
		if s, ok := m["content"].(string); ok {
			contents = append(contents, s)
		}
	}
	joined := strings.Join(contents, "\n---\n")
	assert.Contains(t, joined, "你好")
	assert.Contains(t, joined, "你有哪些skill")
	assert.NotContains(t, joined, "搜索一下四川青霆科技有限公司", "unanswered user prompt from a failed empty turn must not pollute later turns")
}

func TestRunAgentReActGraphToolCallProgressAndCleanCancelUsage(t *testing.T) {
	db := setupAgentKitTestDB(t)
	user := seedAgentTestUser(t, db, 993, "tool_progress_user", common.RoleCommonUser)
	prevRelay := getToolChatRelayExecutor()
	t.Cleanup(func() {
		SetToolChatRelayExecutor(prevRelay)
	})

	// 1. Streaming a large render_webpage tool call must emit live tool_call_progress events BEFORE tool_call executes!
	callNum := 0
	SetToolChatRelayExecutor(func(_ context.Context, req InternalToolChatRelayRequest) (*InternalToolChatRelayResult, error) {
		callNum++
		assert.Equal(t, ChatProtocolOpenAIResponses, req.Protocol)
		if callNum == 1 {
			largeBody := strings.Repeat("<circle cx='10' cy='10' r='5'/>", 40)
			require.NoError(t, req.OnRawSSELine([]byte(`{"type":"response.output_item.added","output_index":0,"item":{"id":"fc_web_1","type":"function_call","call_id":"call_web_1","name":"render_webpage","arguments":""}}`)))
			require.NoError(t, req.OnRawSSELine([]byte(`{"type":"response.function_call_arguments.delta","item_id":"fc_web_1","output_index":0,"delta":"{\"title\":\"Pelican\",\"html\":\"<!DOCTYPE html><html><body><svg>"}`)))
			require.NoError(t, req.OnRawSSELine([]byte(`{"type":"response.function_call_arguments.delta","item_id":"fc_web_1","output_index":0,"delta":"`+largeBody+`"}`)))
			require.NoError(t, req.OnRawSSELine([]byte(`{"type":"response.function_call_arguments.delta","item_id":"fc_web_1","output_index":0,"delta":"</svg></body></html>\"}"}`)))
			require.NoError(t, req.OnRawSSELine([]byte(`{"type":"response.completed","response":{"status":"completed","usage":{"input_tokens":1057,"output_tokens":2334,"total_tokens":3391}}}`)))
			return &InternalToolChatRelayResult{
				ChannelID:        11,
				ChannelName:      "roi claude+gpt",
				PromptTokens:     1057,
				CompletionTokens: 2334,
				TotalTokens:      3391,
				QuotaCost:        12727,
			}, nil
		}
		require.NoError(t, req.OnRawSSELine([]byte(`{"type":"response.output_text.delta","delta":"已生成交互动画。"}`)))
		require.NoError(t, req.OnRawSSELine([]byte(`{"type":"response.completed","response":{"status":"completed","usage":{"input_tokens":1200,"output_tokens":30,"total_tokens":1230}}}`)))
		return &InternalToolChatRelayResult{ChannelID: 11, ChannelName: "roi claude+gpt", QuotaCost: 500}, nil
	})

	saved := DefaultUserAdvancedSettings(user.Id)
	saved.Webpage = true
	eff := ComputeEffectiveSettings(saved, false)

	var (
		eventsMu sync.Mutex
		events   []workspace.ChatSSEEvent
	)
	res, err := RunAgentReActGraph(context.Background(), AgentRunInput{
		UserID:         user.Id,
		ConversationID: "conv_tool_progress",
		AssistantMsgID: "msg_tool_progress",
		ModelName:      "gpt-6.1-sol",
		Settings:       eff,
		InitialMessages: []*schema.Message{
			schema.UserMessage("创建一个HTML，内容是SVG绘制一个鹈鹕骑自行车的2D动画"),
		},
		EmitSSE: func(ev workspace.ChatSSEEvent) error {
			eventsMu.Lock()
			events = append(events, ev)
			eventsMu.Unlock()
			return nil
		},
		DB: db,
	})
	require.NoError(t, err)
	require.NotNil(t, res)
	assert.Equal(t, "已生成交互动画。", res.Content)

	progressIdx := -1
	toolCallIdx := -1
	var maxProgressBytes int
	for i, ev := range events {
		if ev.Event == "tool_call_progress" {
			if progressIdx < 0 {
				progressIdx = i
			}
			assert.Equal(t, "render_webpage", ev.Data["name"])
			if b, ok := ev.Data["bytes"].(int); ok && b > maxProgressBytes {
				maxProgressBytes = b
			}
		}
		if ev.Event == "tool_call" && toolCallIdx < 0 {
			toolCallIdx = i
		}
	}
	assert.GreaterOrEqual(t, progressIdx, 0, "must emit tool_call_progress during tool argument streaming")
	assert.Greater(t, toolCallIdx, progressIdx, "tool_call_progress must arrive before tool_call execution")
	assert.Greater(t, maxProgressBytes, 512, "tool_call_progress must track growing argument bytes")
	require.Len(t, res.ToolEvents, 1)
	assert.Equal(t, "Pelican", res.ToolEvents[0].DisplayArgs, "render_webpage must populate human-readable DisplayArgs title")
	assert.Empty(t, res.ToolEvents[0].Summary, "render_webpage must not expose raw JSON summary")

	searchRec := buildToolCallRecord(
		"call_ws_parse",
		"web_search",
		`{"query":"魔丸AI 网关"}`,
		`{"results":[{"title":"魔丸AI 官网","url":"https://www.mowan.ai/docs","snippet":"多上游统一 AI 网关"},{"title":"GitHub Repo","url":"https://github.com/example/mowan","snippet":"开源网关"}]}`,
		"",
	)
	assert.Equal(t, "魔丸AI 网关", searchRec.DisplayArgs)
	assert.Equal(t, 2, searchRec.ItemCount)
	require.Len(t, searchRec.Sources, 2)
	assert.Equal(t, "mowan.ai", searchRec.Sources[0].Domain)
	assert.Equal(t, "魔丸AI 官网", searchRec.Sources[0].Title)

	// 2. Clean [GraphRunError] stripping + no usage race when canceled mid-stream while settlement runs!
	assert.Equal(t, "context has been canceled: context canceled", cleanAgentRunError(errors.New("[GraphRunError] context has been canceled: context canceled")))

	startedCh := make(chan struct{}, 1)
	SetToolChatRelayExecutor(func(ctx context.Context, req InternalToolChatRelayRequest) (*InternalToolChatRelayResult, error) {
		_ = req.OnRawSSELine([]byte(`{"choices":[{"delta":{"tool_calls":[{"index":0,"id":"call_web_2","type":"function","function":{"name":"render_webpage","arguments":"{\"title\":\"Pelican\""}}]}}]}`))
		select {
		case startedCh <- struct{}{}:
		default:
		}
		<-ctx.Done()
		// Simulate PostTextConsumeQuota settling locally counted tokens shortly after context cancellation
		time.Sleep(45 * time.Millisecond)
		return &InternalToolChatRelayResult{
			ChannelID:        11,
			ChannelName:      "roi claude+gpt",
			PromptTokens:     1057,
			CompletionTokens: 2334,
			TotalTokens:      3391,
			QuotaCost:        12727,
		}, ctx.Err()
	})

	cancelCtx, cancel := context.WithCancel(context.Background())
	go func() {
		<-startedCh
		cancel()
	}()

	hctx := &workspace.ChatHookContext{
		UserID: user.Id,
		Conversation: &workspace.WorkspaceConversation{
			ID:        "conv_cancel_race",
			ModelName: "gpt-6.1-sol",
		},
		UserMessage: &workspace.WorkspaceMessage{
			ID:      "msg_u_cancel",
			Role:    "user",
			Content: "画一个SVG动画",
		},
		AssistantMessage: &workspace.WorkspaceMessage{
			ID:   "msg_a_cancel",
			Role: "assistant",
		},
		OpenAIMessages: []map[string]any{
			{"role": "user", "content": "画一个SVG动画"},
		},
	}
	hookRes, handled, hookErr := customStreamExecutorHook(cancelCtx, hctx, func(workspace.ChatSSEEvent) error { return nil })
	require.True(t, handled)
	require.NoError(t, hookErr, "clean cancellation must not return an error from customStreamExecutorHook")
	require.NotNil(t, hookRes)
	assert.Equal(t, "interrupted", hookRes.Status)
	assert.Empty(t, hookRes.ErrorMessage, "clean cancellation must not populate [GraphRunError] error_message")
	assert.Equal(t, 1057, hookRes.PromptTokens, "settled prompt_tokens must be preserved without goroutine race")
	assert.Equal(t, 2334, hookRes.CompletionTokens, "settled completion_tokens must be preserved without goroutine race")
	assert.Equal(t, 3391, hookRes.TotalTokens, "settled total_tokens must be preserved without goroutine race")
	assert.Equal(t, int64(12727), hookRes.QuotaCost, "settled quota_cost must be preserved without goroutine race")
	assert.Equal(t, 11, hookRes.ChannelID)
	assert.Equal(t, "roi claude+gpt", hookRes.ChannelName)
}

func TestSanitizeSkillAvatarPreservesAssetURLsAndBlocksUnsafeSchemes(t *testing.T) {
	assetURL := "/api/mowan/workspace/assets/ast_0123456789abcdef0123456789abcdef/content"
	assert.Equal(t, assetURL, sanitizeSkillAvatar(assetURL))
	assert.Equal(t, "https://cdn.example.com/icon.png", sanitizeSkillAvatar("https://cdn.example.com/icon.png"))
	assert.Equal(t, "✨", sanitizeSkillAvatar(""))
	assert.Equal(t, "✨", sanitizeSkillAvatar("javascript:alert(1)"))
	assert.Equal(t, "✨", sanitizeSkillAvatar("data:image/svg+xml;base64,PHN2Zz4="))
	assert.Equal(t, "🎨", sanitizeSkillAvatar("🎨"))
}

func TestSanitizeToolErrorForUIStripsInternalModelInstructions(t *testing.T) {
	raw := "web_search is currently unavailable: no enabled channel provides deepseek-search in accessible groups; answer directly using available context and active skills without retrying web_search"
	cleaned := sanitizeToolErrorForUI(raw)
	assert.Equal(t, "web_search is currently unavailable: no enabled channel provides deepseek-search in accessible groups", cleaned)
	assert.NotContains(t, cleaned, "answer directly")

	rec := buildToolCallRecord("tc_err_1", "web_search", `{"query":"news"}`, `{"error":"..."}`, raw)
	assert.Equal(t, cleaned, rec.Error)
}

func TestGenerateDocumentTwoStageSpecAndMultiPagePPTX(t *testing.T) {
	if !docproc.DefaultEngine().PptxGen.Available() {
		t.Skip("PptxGenJS renderer not available in this environment")
	}

	db := setupAgentKitTestDB(t)
	user := seedAgentTestUser(t, db, 994, "pptx_stage_user", common.RoleCommonUser)
	prevRelay := getToolChatRelayExecutor()
	prevBlob := workspace.DefaultBlobStore()
	testBlob, bErr := workspace.NewLocalFSBlobStore(t.TempDir())
	require.NoError(t, bErr)
	workspace.SetDefaultBlobStore(testBlob)
	t.Cleanup(func() {
		SetToolChatRelayExecutor(prevRelay)
		workspace.SetDefaultBlobStore(prevBlob)
	})

	stage2Args := map[string]any{
		"format":       "pptx",
		"filename":     "Demo演示_三页样张",
		"title":        "魔丸 AI 网关能力演示",
		"subtitle":     "多上游统一调度与智能工作台",
		"theme_preset": "navy_teal",
		"footer_text":  "Mowan AI Gateway · 3 Pages Demo",
		"slides": []map[string]any{
			{
				"layout":   "title",
				"kicker":   "DEMO DECK",
				"title":    "魔丸 AI 网关能力演示",
				"subtitle": "统一模型网关、实时计费与多模态智能工作台",
				"meta":     "2026 · 产品演示",
				"notes":    "开场介绍三页演示结构。",
			},
			{
				"layout":   "cards-grid",
				"kicker":   "CORE CAPABILITIES",
				"title":    "四大核心能力一览",
				"subtitle": "从协议适配到智能体编排的一体化底座",
				"cards": []map[string]any{
					{"badge": "01", "tag": "网关", "title": "多上游统一接入", "value": "30+", "description": "兼容 OpenAI / Claude / Gemini 协议与智能故障切换。"},
					{"badge": "02", "tag": "计费", "title": "精准额度结算", "value": "100%", "description": "预扣、实时结算与自动退款闭环，保障账目准确。"},
					{"badge": "03", "tag": "智能体", "title": "两阶段文档引擎", "value": "12版式", "description": "PptxGenJS 驱动，16:9 宽屏卡片、图表与演讲备注。"},
					{"badge": "04", "tag": "记忆", "title": "混合检索与技能", "value": "RRF", "description": "BM25 + 向量混合召回，支持常驻与按需技能加载。"},
				},
				"notes": "重点讲解四张卡片对应的核心能力指标。",
			},
			{
				"layout":   "closing",
				"kicker":   "NEXT STEPS",
				"title":    "谢谢观看",
				"subtitle": "欢迎提出具体业务场景，快速定制专属演示文稿",
				"bullets":  []string{"支持 6 套主题与 12 种语义版式", "自动生成每页演讲者备注"},
				"notes":    "致谢并邀请听众提问。",
			},
		},
	}
	stage2ArgsRaw, err := common.Marshal(stage2Args)
	require.NoError(t, err)

	var step atomic.Int32
	SetToolChatRelayExecutor(func(_ context.Context, req InternalToolChatRelayRequest) (*InternalToolChatRelayResult, error) {
		n := step.Add(1)
		switch n {
		case 1:
			// Stage 1: model requests PPTX format manual only (progressive disclosure)
			assert.Equal(t, ChatProtocolOpenAIResponses, req.Protocol)
			rawAdded, _ := common.Marshal(map[string]any{
				"type":         "response.output_item.added",
				"output_index": 0,
				"item": map[string]any{
					"type":    "function_call",
					"id":      "fc_doc_spec",
					"call_id": "call_doc_spec",
					"name":    "generate_document",
				},
			})
			rawArgs, _ := common.Marshal(map[string]any{
				"type":         "response.function_call_arguments.done",
				"item_id":      "fc_doc_spec",
				"output_index": 0,
				"arguments":    `{"format":"pptx"}`,
			})
			require.NoError(t, req.OnRawSSELine(rawAdded))
			require.NoError(t, req.OnRawSSELine(rawArgs))
			require.NoError(t, req.OnRawSSELine([]byte(`{"type":"response.completed","response":{"status":"completed","usage":{"input_tokens":100,"output_tokens":12,"total_tokens":112}}}`)))
			return &InternalToolChatRelayResult{ChannelID: 1, QuotaCost: 100}, nil
		case 2:
			// Assert Stage 1 tool result returned spec_loaded + manual back to the model via Responses function_call_output
			var payload struct {
				Input []map[string]any `json:"input"`
			}
			require.NoError(t, common.Unmarshal(req.PayloadJSON, &payload))
			foundSpec := false
			for _, m := range payload.Input {
				if m["type"] == "function_call_output" && m["call_id"] == "call_doc_spec" {
					contentStr, _ := m["output"].(string)
					if strings.Contains(contentStr, `"spec_loaded":true`) && strings.Contains(contentStr, "cards-grid") {
						foundSpec = true
					}
				}
			}
			assert.True(t, foundSpec, "stage 1 must deliver PPTX format manual to the model")

			// Stage 2: model submits complete 3-slide payload
			rawAdded, _ := common.Marshal(map[string]any{
				"type":         "response.output_item.added",
				"output_index": 0,
				"item": map[string]any{
					"type":    "function_call",
					"id":      "fc_doc_gen",
					"call_id": "call_doc_gen",
					"name":    "generate_document",
				},
			})
			rawArgs, _ := common.Marshal(map[string]any{
				"type":         "response.function_call_arguments.done",
				"item_id":      "fc_doc_gen",
				"output_index": 0,
				"arguments":    string(stage2ArgsRaw),
			})
			require.NoError(t, req.OnRawSSELine(rawAdded))
			require.NoError(t, req.OnRawSSELine(rawArgs))
			require.NoError(t, req.OnRawSSELine([]byte(`{"type":"response.completed","response":{"status":"completed","usage":{"input_tokens":420,"output_tokens":310,"total_tokens":730}}}`)))
			return &InternalToolChatRelayResult{ChannelID: 1, QuotaCost: 300}, nil
		default:
			require.NoError(t, req.OnRawSSELine([]byte(`{"type":"response.output_text.delta","delta":"已为你生成 3 页演示稿 Demo演示_三页样张.pptx。"}`)))
			require.NoError(t, req.OnRawSSELine([]byte(`{"type":"response.completed","response":{"status":"completed","usage":{"input_tokens":500,"output_tokens":20,"total_tokens":520}}}`)))
			return &InternalToolChatRelayResult{ChannelID: 1, QuotaCost: 150}, nil
		}
	})

	s := DefaultUserAdvancedSettings(user.Id)
	s.DocGen = true
	eff := ComputeEffectiveSettings(s, false)

	res, err := RunAgentReActGraph(context.Background(), AgentRunInput{
		UserID:         user.Id,
		ConversationID: "conv_pptx_two_stage",
		AssistantMsgID: "msg_pptx_two_stage",
		ModelName:      "gpt-6.1-sol",
		Settings:       eff,
		InitialMessages: []*schema.Message{
			schema.UserMessage("编写一个3页的demo ppt"),
		},
		DB: db,
	})
	require.NoError(t, err)
	require.NotNil(t, res)
	assert.Equal(t, int32(3), step.Load(), "must run stage-1 spec -> stage-2 generate -> final answer")

	require.Len(t, res.ToolEvents, 2)
	assert.Equal(t, "generate_document", res.ToolEvents[0].Name)
	assert.Equal(t, "spec_loaded", res.ToolEvents[0].Summary)
	assert.Equal(t, "PPTX", res.ToolEvents[0].DisplayArgs)

	assert.Equal(t, "generate_document", res.ToolEvents[1].Name)
	assert.Equal(t, "Demo演示_三页样张.pptx", res.ToolEvents[1].DisplayArgs)
	assert.Equal(t, 3, res.ToolEvents[1].ItemCount)

	require.Len(t, res.Artifacts, 1)
	art := res.Artifacts[0]
	assert.Equal(t, "document", art.Kind)
	require.NotNil(t, art.File)
	assert.Equal(t, "Demo演示_三页样张.pptx", art.File.Filename)
	assert.Equal(t, "pptx", art.File.Format)
	assert.Equal(t, 3, art.File.SlideCount)
	assert.Greater(t, art.File.SizeBytes, int64(5000))
	assert.NotEmpty(t, art.File.AssetID)
	assert.NotEmpty(t, art.File.URL)

	// Read saved asset from blob store and re-parse with docproc to confirm 3 real slides!
	_, savedBytes, rErr := workspace.ReadAssetBytes(context.Background(), db, workspace.DefaultBlobStore(), user.Id, art.File.AssetID, 20*1024*1024)
	require.NoError(t, rErr)
	parsed, pErr := docproc.DefaultEngine().ParseDocument(context.Background(), art.File.Filename, savedBytes, docproc.ParseOptions{})
	require.NoError(t, pErr)
	assert.Equal(t, 3, parsed.PageCount)
	assert.Contains(t, parsed.Text, "魔丸 AI 网关能力演示")
	assert.Contains(t, parsed.Text, "四大核心能力一览")
	assert.Contains(t, parsed.Text, "谢谢观看")
}

func TestGenerateDocumentCurrentTurnImageAssetIDAndCrossUserIsolation(t *testing.T) {
	if !docproc.DefaultEngine().PptxGen.Available() {
		t.Skip("PptxGenJS renderer not available in this environment")
	}

	db := setupAgentKitTestDB(t)
	userA := seedAgentTestUser(t, db, 995, "pptx_img_owner", common.RoleCommonUser)
	userB := seedAgentTestUser(t, db, 996, "pptx_img_other", common.RoleCommonUser)
	prevRelay := getToolChatRelayExecutor()
	prevBlob := workspace.DefaultBlobStore()
	testBlob, bErr := workspace.NewLocalFSBlobStore(t.TempDir())
	require.NoError(t, bErr)
	workspace.SetDefaultBlobStore(testBlob)
	t.Cleanup(func() {
		SetToolChatRelayExecutor(prevRelay)
		workspace.SetDefaultBlobStore(prevBlob)
	})

	// Valid 1x1 PNG bytes
	pngBytes := []byte{
		0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
		0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
		0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89, 0x00, 0x00, 0x00,
		0x0d, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0xf8, 0xcf, 0xc0, 0x50,
		0x0f, 0x00, 0x04, 0x85, 0x01, 0x80, 0x84, 0xa9, 0x8c, 0x21, 0x00, 0x00,
		0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
	}
	assetA, err := workspace.SaveAssetRecord(context.Background(), db, testBlob, workspace.SaveAssetInput{
		UserID: userA.Id, Filename: "arch_a.png", DeclaredContentType: "image/png", Name: "arch_a.png", Data: pngBytes,
	})
	require.NoError(t, err)
	assetB, err := workspace.SaveAssetRecord(context.Background(), db, testBlob, workspace.SaveAssetInput{
		UserID: userB.Id, Filename: "secret_b.png", DeclaredContentType: "image/png", Name: "secret_b.png", Data: pngBytes,
	})
	require.NoError(t, err)

	// 1. beforePromptBuildHook must expose current-turn attached image asset_id so model can pass image_asset_id!
	hctx := &workspace.ChatHookContext{
		UserID:       userA.Id,
		Conversation: &workspace.WorkspaceConversation{ID: "conv_img_hint", ModelName: "gpt-6.1-sol"},
		UserMessage:  &workspace.WorkspaceMessage{ID: "msg_u_img", Role: "user", Content: "把这张图放进PPT"},
		Attachments:  []workspace.MessageAttachmentRef{{AssetID: assetA.ID, Kind: "image", Name: "arch_a.png"}},
		OpenAIMessages: []map[string]any{
			{"role": "user", "content": "把这张图放进PPT"},
		},
	}
	require.NoError(t, beforePromptBuildHook(context.Background(), hctx))
	lastMsg := hctx.OpenAIMessages[len(hctx.OpenAIMessages)-1]
	assert.Contains(t, fmt.Sprint(lastMsg["content"]), assetA.ID, "current-turn image attachment must expose asset_id to LLM")

	// 2. User A embedding own assetA embeds media inside PPTX; referencing User B's assetB must be ignored!
	runWithAsset := func(targetAssetID string) []byte {
		var step atomic.Int32
		argsRaw, mErr := common.Marshal(map[string]any{
			"format": "pptx",
			"title":  "Image Embed Test",
			"slides": []map[string]any{
				{
					"layout":         "image-text",
					"title":          "架构图文页",
					"bullets":        []string{"测试图片归属校验"},
					"image_asset_id": targetAssetID,
					"image_caption":  "嵌入图注",
				},
			},
		})
		require.NoError(t, mErr)
		SetToolChatRelayExecutor(func(_ context.Context, req InternalToolChatRelayRequest) (*InternalToolChatRelayResult, error) {
			if step.Add(1) == 1 {
				rawAdded, _ := common.Marshal(map[string]any{
					"type":         "response.output_item.added",
					"output_index": 0,
					"item": map[string]any{
						"type":    "function_call",
						"id":      "fc_img_ppt",
						"call_id": "call_img_ppt",
						"name":    "generate_document",
					},
				})
				rawArgs, _ := common.Marshal(map[string]any{
					"type":         "response.function_call_arguments.done",
					"item_id":      "fc_img_ppt",
					"output_index": 0,
					"arguments":    string(argsRaw),
				})
				require.NoError(t, req.OnRawSSELine(rawAdded))
				require.NoError(t, req.OnRawSSELine(rawArgs))
				require.NoError(t, req.OnRawSSELine([]byte(`{"type":"response.completed","response":{"status":"completed"}}`)))
				return &InternalToolChatRelayResult{ChannelID: 1}, nil
			}
			require.NoError(t, req.OnRawSSELine([]byte(`{"type":"response.output_text.delta","delta":"done"}`)))
			require.NoError(t, req.OnRawSSELine([]byte(`{"type":"response.completed","response":{"status":"completed"}}`)))
			return &InternalToolChatRelayResult{ChannelID: 1}, nil
		})
		s := DefaultUserAdvancedSettings(userA.Id)
		s.DocGen = true
		res, runErr := RunAgentReActGraph(context.Background(), AgentRunInput{
			UserID: userA.Id, ConversationID: "conv_img_ppt", AssistantMsgID: "msg_a_img",
			ModelName: "gpt-6.1-sol", Settings: ComputeEffectiveSettings(s, false),
			InitialMessages: []*schema.Message{schema.UserMessage("生成图文PPT")},
			DB:              db,
		})
		require.NoError(t, runErr)
		require.Len(t, res.Artifacts, 1)
		_, data, rErr := workspace.ReadAssetBytes(context.Background(), db, testBlob, userA.Id, res.Artifacts[0].File.AssetID, 10*1024*1024)
		require.NoError(t, rErr)
		return data
	}

	ownBytes := runWithAsset(assetA.ID)
	assert.Contains(t, string(ownBytes), "ppt/media/", "owner's own image_asset_id must be embedded into PPTX")

	otherBytes := runWithAsset(assetB.ID)
	assert.NotContains(t, string(otherBytes), "ppt/media/", "another user's private image_asset_id must NEVER be embedded")
}

func TestWebSearchDefaultCountFetchFullURLAndReasoningContentInToolLoop(t *testing.T) {
	db := setupAgentKitTestDB(t)
	user := seedAgentTestUser(t, db, 995, "deepseek_web_tools_user", common.RoleCommonUser)

	prevRelay := getToolChatRelayExecutor()
	prevSearch := getWebSearchExecutor()
	prevFetch := getWebFetchExecutor()
	t.Cleanup(func() {
		SetToolChatRelayExecutor(prevRelay)
		SetWebSearchExecutor(prevSearch)
		SetWebFetchExecutor(prevFetch)
	})

	longURL := "https://api-docs.deepseek.com/zh-cn/api/create-response/very/long/path/with/parameters?section=tools&version=2026-11&anchor=web-search-fetch-details"
	require.Greater(t, len(longURL), 80)

	var gotSearchCount int
	var gotFetchURL string
	SetWebSearchExecutor(func(_ context.Context, req WebSearchRequest) (*WebSearchResult, error) {
		gotSearchCount = req.Count
		return &WebSearchResult{
			RawJSON: `{"results":[{"title":"Responses API | DeepSeek API Docs","site_name":"DeepSeek","url":"` + longURL + `","summary":"Official DeepSeek API docs summary."}]}`,
		}, nil
	})
	SetWebFetchExecutor(func(_ context.Context, req WebFetchRequest) (*WebFetchResult, error) {
		gotFetchURL = req.URL
		return &WebFetchResult{
			Title:   "Responses API | DeepSeek API Docs",
			Content: "Fetched page body content.",
			RawJSON: `{"title":"Responses API | DeepSeek API Docs","content":"Fetched page body content."}`,
		}, nil
	})

	var step atomic.Int32
	var turn2HadReasoning bool
	SetToolChatRelayExecutor(func(_ context.Context, req InternalToolChatRelayRequest) (*InternalToolChatRelayResult, error) {
		switch step.Add(1) {
		case 1:
			raw := `{"choices":[{"delta":{"reasoning_content":"First search DeepSeek docs.","tool_calls":[{"index":0,"id":"call_s1","type":"function","function":{"name":"web_search","arguments":"{\"query\":\"DeepSeek API docs\"}"}}]}}]}`
			require.NoError(t, req.OnRawSSELine([]byte(raw)))
			return &InternalToolChatRelayResult{ChannelID: 18, ChannelName: "DeepSeek Official"}, nil
		case 2:
			var payload struct {
				Messages []map[string]any `json:"messages"`
			}
			require.NoError(t, common.Unmarshal(req.PayloadJSON, &payload))
			for _, m := range payload.Messages {
				if m["role"] == "assistant" && m["tool_calls"] != nil {
					if rc, ok := m["reasoning_content"].(string); ok && rc == "First search DeepSeek docs." {
						turn2HadReasoning = true
					}
				}
			}
			fetchArgs, _ := common.Marshal(map[string]string{"url": longURL})
			chunk, _ := common.Marshal(map[string]any{
				"choices": []map[string]any{{
					"delta": map[string]any{
						"reasoning_content": "Now fetch the full doc page.",
						"tool_calls": []map[string]any{{
							"index": 0, "id": "call_f1", "type": "function",
							"function": map[string]any{"name": "web_fetch", "arguments": string(fetchArgs)},
						}},
					},
				}},
			})
			require.NoError(t, req.OnRawSSELine(chunk))
			return &InternalToolChatRelayResult{ChannelID: 18, ChannelName: "DeepSeek Official"}, nil
		default:
			require.NoError(t, req.OnRawSSELine([]byte(`{"choices":[{"delta":{"content":"Done reading DeepSeek docs."}}]}`)))
			return &InternalToolChatRelayResult{ChannelID: 18, ChannelName: "DeepSeek Official"}, nil
		}
	})

	s := DefaultUserAdvancedSettings(user.Id)
	s.WebSearch = true
	s.WebFetch = true
	res, err := RunAgentReActGraph(context.Background(), AgentRunInput{
		UserID:          user.Id,
		ConversationID:  "conv_ds_web",
		AssistantMsgID:  "msg_ds_web",
		ModelName:       "deepseek-flash",
		Settings:        ComputeEffectiveSettings(s, false),
		InitialMessages: []*schema.Message{schema.UserMessage("Search and fetch DeepSeek docs")},
		DB:              db,
	})
	require.NoError(t, err)
	assert.Equal(t, 5, gotSearchCount, "omitted web_search count must default to 5, not 1")
	assert.Equal(t, longURL, gotFetchURL)
	assert.True(t, turn2HadReasoning, "assistant tool-call turn must pass reasoning_content back to upstream API")
	assert.Equal(t, "Done reading DeepSeek docs.", res.Content)

	require.Len(t, res.ToolEvents, 2)
	assert.Equal(t, "web_search", res.ToolEvents[0].Name)
	require.Len(t, res.ToolEvents[0].Sources, 1)
	assert.Equal(t, longURL, res.ToolEvents[0].Sources[0].URL)
	assert.Equal(t, "api-docs.deepseek.com", res.ToolEvents[0].Sources[0].Domain)

	assert.Equal(t, "web_fetch", res.ToolEvents[1].Name)
	require.Len(t, res.ToolEvents[1].Sources, 1)
	assert.Equal(t, longURL, res.ToolEvents[1].Sources[0].URL, "web_fetch source URL must not be truncated")
	assert.Equal(t, "Responses API | DeepSeek API Docs", res.ToolEvents[1].DisplayArgs)
}

func TestAgentKitNormalizesPascalCaseToolNamesAndRespectsDisabledSwitch(t *testing.T) {
	db := setupAgentKitTestDB(t)
	user := seedAgentTestUser(t, db, 996, "claude_webfetch_alias_user", common.RoleCommonUser)

	prevRelay := getToolChatRelayExecutor()
	prevSearch := getWebSearchExecutor()
	prevFetch := getWebFetchExecutor()
	t.Cleanup(func() {
		SetToolChatRelayExecutor(prevRelay)
		SetWebSearchExecutor(prevSearch)
		SetWebFetchExecutor(prevFetch)
	})

	t.Run("normalizes WebFetch and WebSearch to canonical enabled tools", func(t *testing.T) {
		var gotSearchQuery string
		var gotFetchURL string
		SetWebSearchExecutor(func(_ context.Context, req WebSearchRequest) (*WebSearchResult, error) {
			gotSearchQuery = req.Query
			return &WebSearchResult{
				RawJSON: `{"results":[{"title":"Qingteng Tech","url":"https://www.scqtkj.com","snippet":"Official site"}]}`,
			}, nil
		})
		SetWebFetchExecutor(func(_ context.Context, req WebFetchRequest) (*WebFetchResult, error) {
			gotFetchURL = req.URL
			return &WebFetchResult{
				Title:   "四川青霆科技有限公司",
				Content: "官网正文内容",
				RawJSON: `{"title":"四川青霆科技有限公司","content":"官网正文内容"}`,
			}, nil
		})

		var step atomic.Int32
		var turn2ToolUseNames []string
		SetToolChatRelayExecutor(func(_ context.Context, req InternalToolChatRelayRequest) (*InternalToolChatRelayResult, error) {
			switch step.Add(1) {
			case 1:
				// Simulate Claude native /v1/messages returning PascalCase "WebSearch" and "WebFetch"
				lines := []string{
					`{"type":"content_block_start","index":0,"content_block":{"type":"tool_use","id":"toolu_s1","name":"WebSearch","input":{}}}`,
					`{"type":"content_block_delta","index":0,"delta":{"type":"input_json_delta","partial_json":"{\"query\":\"四川青霆科技\"}"}}`,
					`{"type":"content_block_stop","index":0}`,
					`{"type":"content_block_start","index":1,"content_block":{"type":"tool_use","id":"toolu_f1","name":"WebFetch","input":{}}}`,
					`{"type":"content_block_delta","index":1,"delta":{"type":"input_json_delta","partial_json":"{\"url\":\"https://www.scqtkj.com\"}"}}`,
					`{"type":"content_block_stop","index":1}`,
					`{"type":"message_delta","delta":{"stop_reason":"tool_use"},"usage":{"output_tokens":30}}`,
				}
				for _, line := range lines {
					require.NoError(t, req.OnRawSSELine([]byte(line)))
				}
				return &InternalToolChatRelayResult{ChannelID: 19, ChannelName: "魔丸号池"}, nil
			default:
				var payload struct {
					Messages []struct {
						Role    string `json:"role"`
						Content []struct {
							Type string `json:"type"`
							Name string `json:"name"`
						} `json:"content"`
					} `json:"messages"`
				}
				require.NoError(t, common.Unmarshal(req.PayloadJSON, &payload))
				for _, m := range payload.Messages {
					if m.Role != "assistant" {
						continue
					}
					for _, blk := range m.Content {
						if blk.Type == "tool_use" {
							turn2ToolUseNames = append(turn2ToolUseNames, blk.Name)
						}
					}
				}
				lines := []string{
					`{"type":"content_block_start","index":0,"content_block":{"type":"text","text":""}}`,
					`{"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"已成功抓取官网信息。"}}`,
					`{"type":"content_block_stop","index":0}`,
					`{"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":15}}`,
				}
				for _, line := range lines {
					require.NoError(t, req.OnRawSSELine([]byte(line)))
				}
				return &InternalToolChatRelayResult{ChannelID: 19, ChannelName: "魔丸号池"}, nil
			}
		})

		var emittedEvents []workspace.ChatSSEEvent
		s := DefaultUserAdvancedSettings(user.Id)
		s.WebSearch = true
		s.WebFetch = true
		res, err := RunAgentReActGraph(context.Background(), AgentRunInput{
			UserID:          user.Id,
			ConversationID:  "conv_claude_alias",
			AssistantMsgID:  "msg_claude_alias",
			ModelName:       "claude-opus-5-5",
			Settings:        ComputeEffectiveSettings(s, false),
			InitialMessages: []*schema.Message{schema.UserMessage("调研四川青霆科技官网")},
			DB:              db,
			EmitSSE: func(ev workspace.ChatSSEEvent) error {
				emittedEvents = append(emittedEvents, ev)
				return nil
			},
		})
		require.NoError(t, err)
		assert.Equal(t, "四川青霆科技", gotSearchQuery)
		assert.Equal(t, "https://www.scqtkj.com", gotFetchURL)
		assert.Equal(t, "已成功抓取官网信息。", res.Content)
		assert.Equal(t, []string{"web_search", "web_fetch"}, turn2ToolUseNames, "replayed tool_use names must use canonical registered names")

		require.Len(t, res.ToolEvents, 2)
		assert.Equal(t, "web_search", res.ToolEvents[0].Name)
		assert.Empty(t, res.ToolEvents[0].Error)
		assert.Equal(t, "web_fetch", res.ToolEvents[1].Name)
		assert.Empty(t, res.ToolEvents[1].Error)
		assert.Equal(t, "四川青霆科技有限公司", res.ToolEvents[1].DisplayArgs)
		require.Len(t, res.ToolEvents[1].Sources, 1)
		assert.Equal(t, "https://www.scqtkj.com", res.ToolEvents[1].Sources[0].URL)

		var sawToolCallWebFetch, sawToolResultWebFetch bool
		for _, ev := range emittedEvents {
			if ev.Event == "tool_call" && ev.Data["name"] == "web_fetch" {
				sawToolCallWebFetch = true
			}
			if ev.Event == "tool_result" && ev.Data["name"] == "web_fetch" && ev.Data["error"] == "" {
				sawToolResultWebFetch = true
			}
		}
		assert.True(t, sawToolCallWebFetch, "SSE tool_call event must emit canonical web_fetch name")
		assert.True(t, sawToolResultWebFetch, "SSE tool_result event must emit canonical web_fetch name without error")
	})

	t.Run("does not bypass disabled web_fetch setting when WebFetch is emitted", func(t *testing.T) {
		var fetchCalled bool
		SetWebFetchExecutor(func(_ context.Context, req WebFetchRequest) (*WebFetchResult, error) {
			fetchCalled = true
			return &WebFetchResult{Title: "Should not run", Content: "nope"}, nil
		})

		var step atomic.Int32
		SetToolChatRelayExecutor(func(_ context.Context, req InternalToolChatRelayRequest) (*InternalToolChatRelayResult, error) {
			switch step.Add(1) {
			case 1:
				raw := `{"choices":[{"delta":{"tool_calls":[{"index":0,"id":"call_wf_dis","type":"function","function":{"name":"WebFetch","arguments":"{\"url\":\"https://www.scqtkj.com\"}"}}]}}]}`
				require.NoError(t, req.OnRawSSELine([]byte(raw)))
				return &InternalToolChatRelayResult{ChannelID: 19, ChannelName: "魔丸号池"}, nil
			default:
				require.NoError(t, req.OnRawSSELine([]byte(`{"choices":[{"delta":{"content":"Unable to fetch."}}]}`)))
				return &InternalToolChatRelayResult{ChannelID: 19, ChannelName: "魔丸号池"}, nil
			}
		})

		s := DefaultUserAdvancedSettings(user.Id)
		s.WebSearch = true
		s.WebFetch = false
		res, err := RunAgentReActGraph(context.Background(), AgentRunInput{
			UserID:          user.Id,
			ConversationID:  "conv_webfetch_disabled",
			AssistantMsgID:  "msg_webfetch_disabled",
			ModelName:       "deepseek-flash",
			Settings:        ComputeEffectiveSettings(s, false),
			InitialMessages: []*schema.Message{schema.UserMessage("抓取官网")},
			DB:              db,
		})
		require.NoError(t, err)
		assert.False(t, fetchCalled, "disabled web_fetch must NEVER execute even via PascalCase WebFetch alias")
		require.Len(t, res.ToolEvents, 1)
		assert.Contains(t, res.ToolEvents[0].Error, "disabled in Advanced Settings or unavailable")
	})
}

func TestGenerateImageToGenerateDocumentPPTXEndToEndAndWarnings(t *testing.T) {
	if !docproc.DefaultEngine().PptxGen.Available() {
		t.Skip("PptxGenJS renderer not available in this environment")
	}

	db := setupAgentKitTestDB(t)
	userA := seedAgentTestUser(t, db, 997, "pptx_gen_img_owner", common.RoleCommonUser)
	userB := seedAgentTestUser(t, db, 998, "pptx_gen_img_other", common.RoleCommonUser)

	prevRelay := getToolChatRelayExecutor()
	prevMedia := getMediaGenerationExecutor()
	prevBlob := workspace.DefaultBlobStore()
	testBlob, bErr := workspace.NewLocalFSBlobStore(t.TempDir())
	require.NoError(t, bErr)
	workspace.SetDefaultBlobStore(testBlob)
	t.Cleanup(func() {
		SetToolChatRelayExecutor(prevRelay)
		SetMediaGenerationExecutor(prevMedia)
		workspace.SetDefaultBlobStore(prevBlob)
	})

	pngBytes := []byte{
		0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
		0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
		0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89, 0x00, 0x00, 0x00,
		0x0d, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0xf8, 0xcf, 0xc0, 0x50,
		0x0f, 0x00, 0x04, 0x85, 0x01, 0x80, 0x84, 0xa9, 0x8c, 0x21, 0x00, 0x00,
		0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
	}
	webpBytes, decErr := base64.StdEncoding.DecodeString("UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoBAAEAAwA0JaQAA3AA/vuUAAA=")
	require.NoError(t, decErr)

	// Pre-seed User B's private image asset, a WebP image asset for User A, and a non-image document asset for User A.
	otherUserAsset, err := workspace.SaveAssetRecord(context.Background(), db, testBlob, workspace.SaveAssetInput{
		UserID: userB.Id, Filename: "private_b.png", DeclaredContentType: "image/png", Name: "private_b.png", Data: pngBytes,
	})
	require.NoError(t, err)
	webpAsset, err := workspace.SaveAssetRecord(context.Background(), db, testBlob, workspace.SaveAssetInput{
		UserID: userA.Id, Filename: "diagram.webp", DeclaredContentType: "image/webp", Name: "diagram.webp", Data: webpBytes,
	})
	require.NoError(t, err)
	txtAsset, err := workspace.SaveAssetRecord(context.Background(), db, testBlob, workspace.SaveAssetInput{
		UserID: userA.Id, Filename: "notes.txt", DeclaredContentType: "text/plain", Name: "notes.txt", Data: []byte("not an image"),
	})
	require.NoError(t, err)

	listZipMedia := func(pptxData []byte) []string {
		zr, zErr := zip.NewReader(bytes.NewReader(pptxData), int64(len(pptxData)))
		require.NoError(t, zErr)
		var media []string
		for _, f := range zr.File {
			if strings.HasPrefix(f.Name, "ppt/media/") {
				media = append(media, f.Name)
			}
		}
		return media
	}

	t.Run("same-turn generate_image embeds into PPTX via asset_id, studio_task_id, signed URL, and WebP conversion", func(t *testing.T) {
		var savedImgAssetID string
		var savedImgSignedURL string
		SetMediaGenerationExecutor(func(ctx context.Context, req MediaGenerationRequest) (*MediaGenerationResult, error) {
			saved, sErr := workspace.SaveAssetRecord(ctx, db, testBlob, workspace.SaveAssetInput{
				UserID: req.UserID, Filename: "chat-image-1.png", DeclaredContentType: "image/png", Name: "chat-image-1.png", Data: pngBytes,
			})
			require.NoError(t, sErr)
			savedImgAssetID = saved.ID
			savedImgSignedURL = workspace.SignedAssetContentURL(saved.ID, req.UserID)
			return &MediaGenerationResult{
				Kind:         "image",
				ModelName:    req.ModelName,
				TaskID:       "chat_img_e2e_1",
				StudioTaskID: "simg_e2e_1",
				Status:       "succeeded",
				Items: []MediaGenerationItem{{
					AssetID:      saved.ID,
					URL:          savedImgSignedURL,
					StudioTaskID: "simg_e2e_1",
					TaskID:       "chat_img_e2e_1",
					MimeType:     "image/png",
					Filename:     "chat-image-1.png",
					Status:       "succeeded",
					ModelName:    req.ModelName,
				}},
			}, nil
		})

		var step atomic.Int32
		var capturedToolResults []string
		SetToolChatRelayExecutor(func(_ context.Context, req InternalToolChatRelayRequest) (*InternalToolChatRelayResult, error) {
			// Inspect prior tool_result payloads passed back to the model.
			var payload map[string]any
			if common.Unmarshal(req.PayloadJSON, &payload) == nil {
				if inputItems, ok := payload["input"].([]any); ok {
					for _, item := range inputItems {
						if m, ok := item.(map[string]any); ok && m["type"] == "function_call_output" {
							if out, ok := m["output"].(string); ok {
								capturedToolResults = append(capturedToolResults, out)
							}
						}
					}
				}
			}

			switch step.Add(1) {
			case 1:
				// Model calls generate_image first
				args, _ := common.Marshal(map[string]any{"prompt": "Smart healthcare illustration", "model": "gpt-image-2.6-sunburst"})
				rawAdded, _ := common.Marshal(map[string]any{
					"type": "response.output_item.added", "output_index": 0,
					"item": map[string]any{"type": "function_call", "id": "fc_img", "call_id": "call_img", "name": "generate_image"},
				})
				rawArgs, _ := common.Marshal(map[string]any{
					"type": "response.function_call_arguments.done", "item_id": "fc_img", "output_index": 0, "arguments": string(args),
				})
				require.NoError(t, req.OnRawSSELine(rawAdded))
				require.NoError(t, req.OnRawSSELine(rawArgs))
				require.NoError(t, req.OnRawSSELine([]byte(`{"type":"response.completed","response":{"status":"completed"}}`)))
				return &InternalToolChatRelayResult{ChannelID: 1}, nil
			case 2:
				// Model calls generate_document referencing:
				// slide 1: direct asset_id
				// slide 2: studio_task_id from same-turn generated image
				// slide 3: signed asset URL
				// slide 4: WebP asset_id (must convert to PNG for PptxGenJS/PowerPoint!)
				docArgs, _ := common.Marshal(map[string]any{
					"format": "pptx",
					"title":  "配图嵌入测试",
					"slides": []map[string]any{
						{"layout": "image-text", "title": "直接 asset_id", "bullets": []string{"A"}, "image_asset_id": savedImgAssetID},
						{"layout": "image-text", "title": "studio_task_id 兜底", "bullets": []string{"B"}, "image_asset_id": "simg_e2e_1"},
						{"layout": "image-text", "title": "签名 URL 兜底", "bullets": []string{"C"}, "image_asset_id": savedImgSignedURL},
						{"layout": "image-text", "title": "WebP 自动转 PNG", "bullets": []string{"D"}, "image_asset_id": webpAsset.ID},
					},
				})
				rawAdded, _ := common.Marshal(map[string]any{
					"type": "response.output_item.added", "output_index": 0,
					"item": map[string]any{"type": "function_call", "id": "fc_doc", "call_id": "call_doc", "name": "generate_document"},
				})
				rawArgs, _ := common.Marshal(map[string]any{
					"type": "response.function_call_arguments.done", "item_id": "fc_doc", "output_index": 0, "arguments": string(docArgs),
				})
				require.NoError(t, req.OnRawSSELine(rawAdded))
				require.NoError(t, req.OnRawSSELine(rawArgs))
				require.NoError(t, req.OnRawSSELine([]byte(`{"type":"response.completed","response":{"status":"completed"}}`)))
				return &InternalToolChatRelayResult{ChannelID: 1}, nil
			default:
				require.NoError(t, req.OnRawSSELine([]byte(`{"type":"response.output_text.delta","delta":"all embedded"}`)))
				require.NoError(t, req.OnRawSSELine([]byte(`{"type":"response.completed","response":{"status":"completed"}}`)))
				return &InternalToolChatRelayResult{ChannelID: 1}, nil
			}
		})

		s := DefaultUserAdvancedSettings(userA.Id)
		s.DocGen = true
		s.ImageGen = true
		s.ImageGenModels = []string{"gpt-image-2.6-sunburst"}
		res, runErr := RunAgentReActGraph(context.Background(), AgentRunInput{
			UserID: userA.Id, ConversationID: "conv_e2e_img_pptx", AssistantMsgID: "msg_e2e_img_pptx",
			ModelName: "gpt-6.1-sol", Settings: ComputeEffectiveSettings(s, false),
			InitialMessages: []*schema.Message{schema.UserMessage("生成配图并做成PPT")},
			DB:              db,
		})
		require.NoError(t, runErr)
		require.Len(t, res.Artifacts, 2)
		docArt := res.Artifacts[1]
		require.NotNil(t, docArt.File)

		_, pptxData, rErr := workspace.ReadAssetBytes(context.Background(), db, testBlob, userA.Id, docArt.File.AssetID, workspace.MaxAssetDocumentBytes)
		require.NoError(t, rErr)
		mediaFiles := listZipMedia(pptxData)
		assert.Len(t, mediaFiles, 4, "all 4 image-text slides must embed real images into ppt/media/")
		for _, mf := range mediaFiles {
			assert.False(t, strings.HasSuffix(mf, ".webp"), "WebP images must be converted to PNG before embedding into PPTX, got %s", mf)
		}

		// Verify generate_image returned top-level asset_ids and generate_document reported embedded_images=4 with no warnings.
		var sawImgAssetIDs, sawDocEmbedded bool
		for _, out := range capturedToolResults {
			var parsed map[string]any
			if common.UnmarshalJsonStr(out, &parsed) != nil {
				continue
			}
			if ids, ok := parsed["asset_ids"].([]any); ok && len(ids) == 1 && ids[0] == savedImgAssetID {
				sawImgAssetIDs = true
			}
			if parsed["generated"] == true {
				assert.EqualValues(t, 4, parsed["embedded_images"])
				assert.Nil(t, parsed["warnings"])
				sawDocEmbedded = true
			}
		}
		assert.True(t, sawImgAssetIDs, "generate_image tool output must expose top-level asset_ids")
		assert.True(t, sawDocEmbedded, "generate_document tool output must report embedded_images=4")
	})

	t.Run("reports explicit warnings without silent drop when image_asset_id is missing, cross-user, or non-image", func(t *testing.T) {
		var step atomic.Int32
		var docToolOutput string
		SetToolChatRelayExecutor(func(_ context.Context, req InternalToolChatRelayRequest) (*InternalToolChatRelayResult, error) {
			var payload map[string]any
			if common.Unmarshal(req.PayloadJSON, &payload) == nil {
				if inputItems, ok := payload["input"].([]any); ok {
					for _, item := range inputItems {
						if m, ok := item.(map[string]any); ok && m["type"] == "function_call_output" {
							if out, ok := m["output"].(string); ok {
								docToolOutput = out
							}
						}
					}
				}
			}
			if step.Add(1) == 1 {
				docArgs, _ := common.Marshal(map[string]any{
					"format": "pptx",
					"title":  "异常配图告警测试",
					"slides": []map[string]any{
						{"layout": "image-text", "title": "不存在ID", "bullets": []string{"A"}, "image_asset_id": "ast_nonexistent"},
						{"layout": "image-text", "title": "他人的资产", "bullets": []string{"B"}, "image_asset_id": otherUserAsset.ID},
						{"layout": "image-text", "title": "非图片文档资产", "bullets": []string{"C"}, "image_asset_id": txtAsset.ID},
						{"layout": "image-text", "title": "未传图片ID", "bullets": []string{"D"}},
					},
				})
				rawAdded, _ := common.Marshal(map[string]any{
					"type": "response.output_item.added", "output_index": 0,
					"item": map[string]any{"type": "function_call", "id": "fc_warn", "call_id": "call_warn", "name": "generate_document"},
				})
				rawArgs, _ := common.Marshal(map[string]any{
					"type": "response.function_call_arguments.done", "item_id": "fc_warn", "output_index": 0, "arguments": string(docArgs),
				})
				require.NoError(t, req.OnRawSSELine(rawAdded))
				require.NoError(t, req.OnRawSSELine(rawArgs))
				require.NoError(t, req.OnRawSSELine([]byte(`{"type":"response.completed","response":{"status":"completed"}}`)))
				return &InternalToolChatRelayResult{ChannelID: 1}, nil
			}
			require.NoError(t, req.OnRawSSELine([]byte(`{"type":"response.output_text.delta","delta":"warned"}`)))
			require.NoError(t, req.OnRawSSELine([]byte(`{"type":"response.completed","response":{"status":"completed"}}`)))
			return &InternalToolChatRelayResult{ChannelID: 1}, nil
		})

		s := DefaultUserAdvancedSettings(userA.Id)
		s.DocGen = true
		res, runErr := RunAgentReActGraph(context.Background(), AgentRunInput{
			UserID: userA.Id, ConversationID: "conv_warn_pptx", AssistantMsgID: "msg_warn_pptx",
			ModelName: "gpt-6.1-sol", Settings: ComputeEffectiveSettings(s, false),
			InitialMessages: []*schema.Message{schema.UserMessage("生成PPT")},
			DB:              db,
		})
		require.NoError(t, runErr)
		require.Len(t, res.Artifacts, 1)

		_, pptxData, rErr := workspace.ReadAssetBytes(context.Background(), db, testBlob, userA.Id, res.Artifacts[0].File.AssetID, workspace.MaxAssetDocumentBytes)
		require.NoError(t, rErr)
		assert.Empty(t, listZipMedia(pptxData), "no invalid, cross-user, or non-image asset may be embedded")

		var parsed map[string]any
		require.NoError(t, common.UnmarshalJsonStr(docToolOutput, &parsed))
		assert.EqualValues(t, 0, parsed["embedded_images"])
		warns, ok := parsed["warnings"].([]any)
		require.True(t, ok, "generate_document must emit explicit warnings when images fail to embed")
		assert.Len(t, warns, 4, "all 4 unresolved image-text slides must produce explicit warnings")
		// Cross-user warning must use generic not-found wording and never reveal existence
		assert.Contains(t, fmt.Sprint(warns[1]), "not found or inaccessible")
	})

	t.Run("generate_image warns when external URL image could not be persisted as workspace asset", func(t *testing.T) {
		SetMediaGenerationExecutor(func(_ context.Context, req MediaGenerationRequest) (*MediaGenerationResult, error) {
			return &MediaGenerationResult{
				Kind:      "image",
				ModelName: req.ModelName,
				TaskID:    "chat_img_no_asset",
				Status:    "succeeded",
				Items: []MediaGenerationItem{{
					URL:       "https://cdn.example.com/unpersisted.png",
					MimeType:  "image/png",
					Filename:  "chat-image-1.png",
					Status:    "succeeded",
					ModelName: req.ModelName,
				}},
			}, nil
		})

		var step atomic.Int32
		var imgToolOutput string
		SetToolChatRelayExecutor(func(_ context.Context, req InternalToolChatRelayRequest) (*InternalToolChatRelayResult, error) {
			var payload map[string]any
			if common.Unmarshal(req.PayloadJSON, &payload) == nil {
				if inputItems, ok := payload["input"].([]any); ok {
					for _, item := range inputItems {
						if m, ok := item.(map[string]any); ok && m["type"] == "function_call_output" {
							if out, ok := m["output"].(string); ok {
								imgToolOutput = out
							}
						}
					}
				}
			}
			if step.Add(1) == 1 {
				args, _ := common.Marshal(map[string]any{"prompt": "External only image", "model": "gpt-image-2.6-sunburst"})
				rawAdded, _ := common.Marshal(map[string]any{
					"type": "response.output_item.added", "output_index": 0,
					"item": map[string]any{"type": "function_call", "id": "fc_img2", "call_id": "call_img2", "name": "generate_image"},
				})
				rawArgs, _ := common.Marshal(map[string]any{
					"type": "response.function_call_arguments.done", "item_id": "fc_img2", "output_index": 0, "arguments": string(args),
				})
				require.NoError(t, req.OnRawSSELine(rawAdded))
				require.NoError(t, req.OnRawSSELine(rawArgs))
				require.NoError(t, req.OnRawSSELine([]byte(`{"type":"response.completed","response":{"status":"completed"}}`)))
				return &InternalToolChatRelayResult{ChannelID: 1}, nil
			}
			require.NoError(t, req.OnRawSSELine([]byte(`{"type":"response.output_text.delta","delta":"noted"}`)))
			require.NoError(t, req.OnRawSSELine([]byte(`{"type":"response.completed","response":{"status":"completed"}}`)))
			return &InternalToolChatRelayResult{ChannelID: 1}, nil
		})

		s := DefaultUserAdvancedSettings(userA.Id)
		s.ImageGen = true
		s.ImageGenModels = []string{"gpt-image-2.6-sunburst"}
		_, runErr := RunAgentReActGraph(context.Background(), AgentRunInput{
			UserID: userA.Id, ConversationID: "conv_img_warn", AssistantMsgID: "msg_img_warn",
			ModelName: "gpt-6.1-sol", Settings: ComputeEffectiveSettings(s, false),
			InitialMessages: []*schema.Message{schema.UserMessage("画一张图")},
			DB:              db,
		})
		require.NoError(t, runErr)
		var parsed map[string]any
		require.NoError(t, common.UnmarshalJsonStr(imgToolOutput, &parsed))
		assert.NotEmpty(t, parsed["warning"], "generate_image must warn LLM when asset_id is empty")
	})

	t.Run("beforePromptBuildHook exposes prior-turn generated image asset_id in conversation history", func(t *testing.T) {
		hctx := &workspace.ChatHookContext{
			UserID:       userA.Id,
			Conversation: &workspace.WorkspaceConversation{ID: "conv_prior_gen_img", ModelName: "gpt-6.1-sol"},
			UserMessage:  &workspace.WorkspaceMessage{ID: "msg_u_2", TurnIndex: 2, Role: "user", Content: "把刚才生成的图放进PPT"},
			HistoryMessages: []workspace.WorkspaceMessage{
				{ID: "msg_u_1", TurnIndex: 1, Role: "user", Content: "先帮我画一张配图"},
				{
					ID:        "msg_a_1",
					TurnIndex: 1,
					Role:      "assistant",
					Status:    "complete",
					Content:   "图片已生成完毕。",
					Meta: workspace.JSONAnyMap{
						"artifacts": []any{
							map[string]any{
								"id":    "art_gen_1",
								"kind":  "generated_media",
								"title": "gpt-image-2.6-sunburst (image)",
								"media": map[string]any{
									"kind": "image",
									"items": []any{
										map[string]any{
											"asset_id": webpAsset.ID,
											"filename": "chat-image-1.webp",
										},
									},
								},
							},
						},
					},
				},
			},
			OpenAIMessages: []map[string]any{
				{"role": "user", "content": "把刚才生成的图放进PPT"},
			},
		}
		require.NoError(t, beforePromptBuildHook(context.Background(), hctx))
		var histAssistantContent string
		for _, m := range hctx.OpenAIMessages {
			if m["role"] == "assistant" {
				histAssistantContent = fmt.Sprint(m["content"])
			}
		}
		assert.Contains(t, histAssistantContent, webpAsset.ID, "prior-turn generated image asset_id must be surfaced to LLM in history")
	})

	t.Run("generate_document embeds cover/image-left/hero-image assets and returns structured health_check", func(t *testing.T) {
		var step atomic.Int32
		var docToolOutput string
		SetToolChatRelayExecutor(func(_ context.Context, req InternalToolChatRelayRequest) (*InternalToolChatRelayResult, error) {
			var payload map[string]any
			if common.Unmarshal(req.PayloadJSON, &payload) == nil {
				if inputItems, ok := payload["input"].([]any); ok {
					for _, item := range inputItems {
						if m, ok := item.(map[string]any); ok && m["type"] == "function_call_output" {
							if out, ok := m["output"].(string); ok {
								docToolOutput = out
							}
						}
					}
				}
			}
			if step.Add(1) == 1 {
				docArgs, _ := common.Marshal(map[string]any{
					"format":        "pptx",
					"title":         "新设计体系与健康检查集成测试",
					"theme_preset":  "editorial_warm",
					"primary_color": "2F5D50",
					"accent_color":  "C86D3B",
					"heading_font":  "SimSun",
					"slides": []map[string]any{
						{"layout": "title", "variant": "split-image", "title": "视觉封面", "image_asset_id": webpAsset.ID, "notes": "封面备注"},
						{"layout": "image-left", "title": "左图右文", "bullets": []string{"自动嵌入"}, "image_asset_id": webpAsset.ID, "notes": "页2备注"},
						{"layout": "hero-image", "title": "缺失配图页", "bullets": []string{"应触发缺失警告"}},
						{"layout": "comparison", "title": "", "columns": []map[string]any{
							{"title": "旧", "items": []string{"单一模板"}},
							{"title": "新", "items": []string{"多设计体系"}, "highlight": true},
						}},
					},
				})
				rawAdded, _ := common.Marshal(map[string]any{
					"type": "response.output_item.added", "output_index": 0,
					"item": map[string]any{"type": "function_call", "id": "fc_hc", "call_id": "call_hc", "name": "generate_document"},
				})
				rawArgs, _ := common.Marshal(map[string]any{
					"type": "response.function_call_arguments.done", "item_id": "fc_hc", "output_index": 0, "arguments": string(docArgs),
				})
				require.NoError(t, req.OnRawSSELine(rawAdded))
				require.NoError(t, req.OnRawSSELine(rawArgs))
				require.NoError(t, req.OnRawSSELine([]byte(`{"type":"response.completed","response":{"status":"completed"}}`)))
				return &InternalToolChatRelayResult{ChannelID: 1}, nil
			}
			require.NoError(t, req.OnRawSSELine([]byte(`{"type":"response.output_text.delta","delta":"done"}`)))
			require.NoError(t, req.OnRawSSELine([]byte(`{"type":"response.completed","response":{"status":"completed"}}`)))
			return &InternalToolChatRelayResult{ChannelID: 1}, nil
		})

		s := DefaultUserAdvancedSettings(userA.Id)
		s.DocGen = true
		res, runErr := RunAgentReActGraph(context.Background(), AgentRunInput{
			UserID: userA.Id, ConversationID: "conv_hc_pptx", AssistantMsgID: "msg_hc_pptx",
			ModelName: "gpt-6.1-sol", Settings: ComputeEffectiveSettings(s, false),
			InitialMessages: []*schema.Message{schema.UserMessage("生成杂志风PPT")},
			DB:              db,
		})
		require.NoError(t, runErr)
		require.Len(t, res.Artifacts, 1)

		_, pptxData, rErr := workspace.ReadAssetBytes(context.Background(), db, testBlob, userA.Id, res.Artifacts[0].File.AssetID, workspace.MaxAssetDocumentBytes)
		require.NoError(t, rErr)
		assert.Len(t, listZipMedia(pptxData), 2, "cover title slide and image-left slide must both embed images")

		var parsed map[string]any
		require.NoError(t, common.UnmarshalJsonStr(docToolOutput, &parsed))
		assert.EqualValues(t, 2, parsed["embedded_images"])
		warns, ok := parsed["warnings"].([]any)
		require.True(t, ok, "hero-image without image_asset_id must emit warning")
		assert.Len(t, warns, 1)
		hc, ok := parsed["health_check"].(map[string]any)
		require.True(t, ok, "PPTX tool response must include structured health_check")
		assert.Equal(t, "needs_review", hc["status"])
		assert.Contains(t, fmt.Sprint(hc["issues"]), "missing_title")
	})
}

func TestSkillInstallCategoriesAndToolsW08W34(t *testing.T) {
	db := setupAgentKitTestDB(t)
	author := seedAgentTestUser(t, db, 401, "author_w08", common.RoleCommonUser)
	buyer := seedAgentTestUser(t, db, 402, "buyer_w08", common.RoleCommonUser)
	ctx := context.Background()

	// 1. Canonical 9 concrete categories (+ UI "all" = 10 chips) & 10 tools (7 free + 3 paid)
	assert.Contains(t, AllowedSkillCategories, "roleplay")
	assert.Contains(t, AllowedSkillCategories, "art_video")
	assert.Len(t, AllowedSkillCategories, 9)
	assert.Equal(t, 7, len(FreeSkillTools))
	assert.Equal(t, 3, len(PaidSkillTools))

	publicSkill, err := CreateUserSkill(ctx, db, author.Id, author.Username, UpsertSkillInput{
		Name:          "Roleplay Companion",
		Category:      "roleplay",
		Description:   "Warm companion persona",
		Content:       "Act as a thoughtful study companion.",
		RequiredTools: []string{"web_search", "image_gen"},
		IsPublic:      true,
		CheckOnly:     false,
	})
	require.NoError(t, err)
	assert.Equal(t, "roleplay", publicSkill.Category)

	checkOnlySkill, err := CreateUserSkill(ctx, db, author.Id, author.Username, UpsertSkillInput{
		Name:        "CheckOnly Master",
		Category:    "art_video",
		Description: "Cannot be cloned",
		Content:     "Secret video direction recipe",
		IsPublic:    true,
		CheckOnly:   true,
	})
	require.NoError(t, err)

	privateSkill, err := CreateUserSkill(ctx, db, author.Id, author.Username, UpsertSkillInput{
		Name:     "Private Draft",
		Category: "writing",
		Content:  "Private instructions",
		IsPublic: false,
	})
	require.NoError(t, err)

	// 2. Legacy category filter compatibility (design -> art_video, research -> education)
	artList, err := ListSkillsForUser(ctx, db, buyer.Id, false, ListSkillsFilter{Category: "art_video"})
	require.NoError(t, err)
	foundCheckOnly := false
	for _, item := range artList {
		if item.ID == checkOnlySkill.ID {
			foundCheckOnly = true
		}
	}
	assert.True(t, foundCheckOnly)

	// 3. HTTP POST /api/mowan/workspace/agent/skills/:id/install
	buyerRouter := newAgentKitTestRouter(buyer.Id, buyer.Role)

	// 3a. check_only skill MUST return 403 Forbidden
	coRec := performAgentJSON(t, buyerRouter, http.MethodPost, "/api/mowan/workspace/agent/skills/"+checkOnlySkill.ID+"/install", nil)
	assert.Equal(t, http.StatusForbidden, coRec.Code, coRec.Body.String())

	// 3b. private skill MUST return 403 Forbidden
	privRec := performAgentJSON(t, buyerRouter, http.MethodPost, "/api/mowan/workspace/agent/skills/"+privateSkill.ID+"/install", nil)
	assert.Equal(t, http.StatusForbidden, privRec.Code, privRec.Body.String())

	// 3c. unknown skill returns 404
	missRec := performAgentJSON(t, buyerRouter, http.MethodPost, "/api/mowan/workspace/agent/skills/skl_missing/install", nil)
	assert.Equal(t, http.StatusNotFound, missRec.Code)

	// 3d. public non-check_only skill copies to buyer's private skills and increments source install_count
	okRec := performAgentJSON(t, buyerRouter, http.MethodPost, "/api/mowan/workspace/agent/skills/"+publicSkill.ID+"/install", nil)
	require.Equal(t, http.StatusOK, okRec.Code, okRec.Body.String())
	var installResp struct {
		Success bool      `json:"success"`
		Data    SkillView `json:"data"`
	}
	require.NoError(t, common.Unmarshal(okRec.Body.Bytes(), &installResp))
	assert.True(t, installResp.Success)
	assert.NotEqual(t, publicSkill.ID, installResp.Data.ID)
	assert.Equal(t, buyer.Id, installResp.Data.AuthorUserID)
	assert.Equal(t, "user", installResp.Data.Source)
	assert.False(t, installResp.Data.IsPublic)
	assert.False(t, installResp.Data.CheckOnly)
	assert.True(t, installResp.Data.IsOwner)
	assert.Equal(t, publicSkill.Content, installResp.Data.Content)

	var updatedSource WorkspaceSkill
	require.NoError(t, db.First(&updatedSource, "id = ?", publicSkill.ID).Error)
	assert.Equal(t, int64(1), updatedSource.InstallCount)

	// 4. UseCount tracking
	IncrementSkillUseCount(ctx, db, publicSkill.ID)
	require.NoError(t, db.First(&updatedSource, "id = ?", publicSkill.ID).Error)
	assert.Equal(t, int64(1), updatedSource.UseCount)
}

func TestReActCrossLoopParagraphSeparationAndClaudeCacheTotal(t *testing.T) {
	db := setupAgentKitTestDB(t)
	user := seedAgentTestUser(t, db, 511, "react_sep_user", common.RoleCommonUser)

	prevRelay := getToolChatRelayExecutor()
	prevSearch := getWebSearchExecutor()
	t.Cleanup(func() {
		SetToolChatRelayExecutor(prevRelay)
		SetWebSearchExecutor(prevSearch)
	})

	SetWebSearchExecutor(func(_ context.Context, req WebSearchRequest) (*WebSearchResult, error) {
		return &WebSearchResult{RawJSON: fmt.Sprintf(`{"results":[{"title":"Result for %s","url":"https://example.com"}]}`, req.Query)}, nil
	})

	var turn atomic.Int32
	SetToolChatRelayExecutor(func(_ context.Context, req InternalToolChatRelayRequest) (*InternalToolChatRelayResult, error) {
		n := turn.Add(1)
		switch n {
		case 1:
			// Intra-turn chunks ("好，" + "我先查。") must NOT get separated; cross-loop MUST get "\n\n".
			lines := []string{
				`{"type":"message_start","message":{"id":"m1","role":"assistant","model":"claude-opus-5","content":[],"usage":{"input_tokens":10,"cache_read_input_tokens":5000,"cache_creation_input_tokens":1000,"output_tokens":5}}}`,
				`{"type":"content_block_start","index":0,"content_block":{"type":"thinking","thinking":""}}`,
				`{"type":"content_block_delta","index":0,"delta":{"type":"thinking_delta","thinking":"第一轮思考"}}`,
				`{"type":"content_block_stop","index":0}`,
				`{"type":"content_block_start","index":1,"content_block":{"type":"text","text":""}}`,
				`{"type":"content_block_delta","index":1,"delta":{"type":"text_delta","text":"好，"}}`,
				`{"type":"content_block_delta","index":1,"delta":{"type":"text_delta","text":"我先查。"}}`,
				`{"type":"content_block_stop","index":1}`,
				`{"type":"content_block_start","index":2,"content_block":{"type":"tool_use","id":"tu_s1","name":"web_search","input":{}}}`,
				`{"type":"content_block_delta","index":2,"delta":{"type":"input_json_delta","partial_json":"{\"query\":\"青霆科技\"}"}}`,
				`{"type":"content_block_stop","index":2}`,
				`{"type":"message_delta","delta":{"stop_reason":"tool_use"},"usage":{"output_tokens":20}}`,
				`{"type":"message_stop"}`,
			}
			for _, l := range lines {
				require.NoError(t, req.OnRawSSELine([]byte(l)))
			}
			// Simulate a relay result whose TotalTokens omitted cache tokens; GatewayChatModel must still include cache for Claude!
			return &InternalToolChatRelayResult{
				ChannelID:           1,
				PromptTokens:        10,
				CompletionTokens:    20,
				CacheReadTokens:     5000,
				CacheCreationTokens: 1000,
				TotalTokens:         30,
			}, nil
		case 2:
			lines := []string{
				`{"type":"message_start","message":{"id":"m2","role":"assistant","model":"claude-opus-5","content":[],"usage":{"input_tokens":12,"cache_read_input_tokens":6000,"cache_creation_input_tokens":0,"output_tokens":5}}}`,
				`{"type":"content_block_start","index":0,"content_block":{"type":"thinking","thinking":""}}`,
				`{"type":"content_block_delta","index":0,"delta":{"type":"thinking_delta","thinking":"第二轮思考"}}`,
				`{"type":"content_block_stop","index":0}`,
				`{"type":"content_block_start","index":1,"content_block":{"type":"text","text":""}}`,
				`{"type":"content_block_delta","index":1,"delta":{"type":"text_delta","text":"信息挺丰富。"}}`,
				`{"type":"content_block_stop","index":1}`,
				`{"type":"content_block_start","index":2,"content_block":{"type":"tool_use","id":"tu_s2","name":"web_search","input":{}}}`,
				`{"type":"content_block_delta","index":2,"delta":{"type":"input_json_delta","partial_json":"{\"query\":\"补充细节\"}"}}`,
				`{"type":"content_block_stop","index":2}`,
				`{"type":"message_delta","delta":{"stop_reason":"tool_use"},"usage":{"output_tokens":25}}`,
				`{"type":"message_stop"}`,
			}
			for _, l := range lines {
				require.NoError(t, req.OnRawSSELine([]byte(l)))
			}
			return &InternalToolChatRelayResult{
				ChannelID:        1,
				PromptTokens:     12,
				CompletionTokens: 25,
				CacheReadTokens:  6000,
				TotalTokens:      6037,
			}, nil
		default:
			// Leading single newline must collapse cleanly with separator to exact "\n\n", not "\n\n\n".
			lines := []string{
				`{"type":"message_start","message":{"id":"m3","role":"assistant","model":"claude-opus-5","content":[],"usage":{"input_tokens":8,"cache_read_input_tokens":6200,"cache_creation_input_tokens":0,"output_tokens":5}}}`,
				`{"type":"content_block_start","index":0,"content_block":{"type":"text","text":""}}`,
				`{"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"\n最终结论如下。"}}`,
				`{"type":"content_block_stop","index":0}`,
				`{"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":30}}`,
				`{"type":"message_stop"}`,
			}
			for _, l := range lines {
				require.NoError(t, req.OnRawSSELine([]byte(l)))
			}
			return &InternalToolChatRelayResult{
				ChannelID:        1,
				PromptTokens:     8,
				CompletionTokens: 30,
				CacheReadTokens:  6200,
				TotalTokens:      6238,
			}, nil
		}
	})

	s := DefaultUserAdvancedSettings(user.Id)
	s.WebSearch = true
	var sseContent strings.Builder
	var sseReasoning strings.Builder
	res, err := RunAgentReActGraph(context.Background(), AgentRunInput{
		UserID:          user.Id,
		ConversationID:  "conv_sep_claude",
		AssistantMsgID:  "msg_sep_claude",
		ModelName:       "claude-opus-5",
		Settings:        ComputeEffectiveSettings(s, false),
		InitialMessages: []*schema.Message{schema.UserMessage("调研并总结")},
		DB:              db,
		EmitSSE: func(ev workspace.ChatSSEEvent) error {
			switch ev.Event {
			case "content_delta":
				if ev.Data != nil {
					sseContent.WriteString(fmt.Sprint(ev.Data["delta"]))
				}
			case "reasoning_delta":
				if ev.Data != nil {
					sseReasoning.WriteString(fmt.Sprint(ev.Data["delta"]))
				}
			}
			return nil
		},
	})
	require.NoError(t, err)

	expectedContent := "好，我先查。\n\n信息挺丰富。\n\n最终结论如下。"
	expectedReasoning := "第一轮思考\n\n第二轮思考"
	assert.Equal(t, expectedContent, res.Content)
	assert.Equal(t, expectedContent, sseContent.String(), "streamed SSE content_delta must match persisted paragraph breaks")
	assert.Equal(t, expectedReasoning, res.ReasoningContent)
	assert.Equal(t, expectedReasoning, sseReasoning.String())

	// TotalTokens across 3 Claude loops must include all cache read + cache creation tokens:
	// Loop1: 10+20+5000+1000 = 6030, Loop2: 12+25+6000 = 6037, Loop3: 8+30+6200 = 6238 -> 18305
	assert.Equal(t, 30, res.PromptTokens)
	assert.Equal(t, 75, res.CompletionTokens)
	assert.Equal(t, 17200, res.CacheReadTokens)
	assert.Equal(t, 1000, res.CacheCreationTokens)
	assert.Equal(t, 18305, res.TotalTokens)
}

func TestReActBoundedParallelToolExecutionAndBarrier(t *testing.T) {
	db := setupAgentKitTestDB(t)
	user := seedAgentTestUser(t, db, 512, "react_par_user", common.RoleCommonUser)

	prevRelay := getToolChatRelayExecutor()
	prevSearch := getWebSearchExecutor()
	t.Cleanup(func() {
		SetToolChatRelayExecutor(prevRelay)
		SetWebSearchExecutor(prevSearch)
	})

	// Verify parallel-safe classification: get_spec is parallel-safe, content generate is a serial barrier.
	assert.True(t, isParallelSafeToolCall("web_search", `{"query":"a"}`))
	assert.True(t, isParallelSafeToolCall("generate_image", `{"prompt":"cat"}`))
	assert.True(t, isParallelSafeToolCall("generate_document", `{"format":"pptx"}`))
	assert.True(t, isParallelSafeToolCall("generate_document", `{"format":"pptx","action":"get_spec"}`))
	assert.False(t, isParallelSafeToolCall("generate_document", `{"format":"pptx","title":"Deck","slides":[{"layout":"title","title":"Hi"}]}`))
	assert.False(t, isParallelSafeToolCall("save_long_term_memory", `{"content":"fact"}`))

	var activeSearches atomic.Int32
	var maxConcurrent atomic.Int32
	var completedSearches atomic.Int32
	var searchesCompletedBeforeDoc atomic.Int32
	searchesCompletedBeforeDoc.Store(-1)

	SetWebSearchExecutor(func(_ context.Context, req WebSearchRequest) (*WebSearchResult, error) {
		cur := activeSearches.Add(1)
		for {
			prev := maxConcurrent.Load()
			if cur <= prev || maxConcurrent.CompareAndSwap(prev, cur) {
				break
			}
		}
		time.Sleep(70 * time.Millisecond)
		activeSearches.Add(-1)
		completedSearches.Add(1)
		return &WebSearchResult{RawJSON: fmt.Sprintf(`{"results":[{"title":"ok:%s","url":"https://example.com/%s"}]}`, req.Query, req.Query)}, nil
	})

	var step atomic.Int32
	var secondTurnToolOrder []string
	SetToolChatRelayExecutor(func(_ context.Context, req InternalToolChatRelayRequest) (*InternalToolChatRelayResult, error) {
		if step.Add(1) == 1 {
			// Emit 4 parallel-safe web_search calls followed by 1 stateful save_long_term_memory barrier in the same turn.
			calls := []struct {
				id   string
				name string
				args string
			}{
				{"call_p1", "web_search", `{"query":"q1"}`},
				{"call_p2", "web_search", `{"query":"q2"}`},
				{"call_p3", "web_search", `{"query":"q3"}`},
				{"call_p4", "web_search", `{"query":"q4"}`},
				{"call_barrier", "save_long_term_memory", `{"content":"barrier after 4 searches","category":"fact"}`},
			}
			for idx, c := range calls {
				rawAdded, _ := common.Marshal(map[string]any{
					"type": "response.output_item.added", "output_index": idx,
					"item": map[string]any{"type": "function_call", "id": "fc_" + c.id, "call_id": c.id, "name": c.name},
				})
				rawArgs, _ := common.Marshal(map[string]any{
					"type": "response.function_call_arguments.done", "item_id": "fc_" + c.id, "output_index": idx, "arguments": c.args,
				})
				require.NoError(t, req.OnRawSSELine(rawAdded))
				require.NoError(t, req.OnRawSSELine(rawArgs))
			}
			require.NoError(t, req.OnRawSSELine([]byte(`{"type":"response.completed","response":{"status":"completed"}}`)))
			return &InternalToolChatRelayResult{ChannelID: 1}, nil
		}

		// Record exact tool result order sent back to the LLM on turn 2
		var payload map[string]any
		require.NoError(t, common.Unmarshal(req.PayloadJSON, &payload))
		if items, ok := payload["input"].([]any); ok {
			for _, it := range items {
				if m, ok := it.(map[string]any); ok && m["type"] == "function_call_output" {
					secondTurnToolOrder = append(secondTurnToolOrder, fmt.Sprint(m["call_id"]))
				}
			}
		}
		require.NoError(t, req.OnRawSSELine([]byte(`{"type":"response.output_text.delta","delta":"parallel done"}`)))
		require.NoError(t, req.OnRawSSELine([]byte(`{"type":"response.completed","response":{"status":"completed"}}`)))
		return &InternalToolChatRelayResult{ChannelID: 1}, nil
	})

	s := DefaultUserAdvancedSettings(user.Id)
	s.WebSearch = true
	s.LongTermMemory = true
	var sseToolCallOrder []string
	res, err := RunAgentReActGraph(context.Background(), AgentRunInput{
		UserID:          user.Id,
		ConversationID:  "conv_parallel_tools",
		AssistantMsgID:  "msg_parallel_tools",
		ModelName:       "gpt-6.1-sol",
		Settings:        ComputeEffectiveSettings(s, false),
		InitialMessages: []*schema.Message{schema.UserMessage("并发查询并记住结论")},
		DB:              db,
		EmitSSE: func(ev workspace.ChatSSEEvent) error {
			if ev.Event == "tool_call" && ev.Data != nil {
				tid := fmt.Sprint(ev.Data["tool_id"])
				sseToolCallOrder = append(sseToolCallOrder, tid)
				if tid == "call_barrier" {
					searchesCompletedBeforeDoc.Store(completedSearches.Load())
				}
			}
			return nil
		},
	})
	require.NoError(t, err)
	assert.Equal(t, "parallel done", res.Content)

	// 1. Concurrency must actually run in parallel (>=2) AND stay bounded by maxParallelToolCalls (<=3)
	assert.GreaterOrEqual(t, maxConcurrent.Load(), int32(2), "parallel wave must execute tools concurrently")
	assert.LessOrEqual(t, maxConcurrent.Load(), int32(maxParallelToolCalls), "concurrency must respect maxParallelToolCalls bound")

	// 2. Serial barrier tool must NOT start until all 4 preceding parallel searches have finished
	assert.Equal(t, int32(4), searchesCompletedBeforeDoc.Load(), "barrier tool must wait for entire preceding parallel wave")

	// 3. Deterministic ordering preserved in SSE tool_call emission, ToolEvents, and LLM tool_result history
	expectedOrder := []string{"call_p1", "call_p2", "call_p3", "call_p4", "call_barrier"}
	assert.Equal(t, expectedOrder, sseToolCallOrder)
	assert.Equal(t, expectedOrder, secondTurnToolOrder)
	require.Len(t, res.ToolEvents, 5)
	gotEventIDs := make([]string, 0, len(res.ToolEvents))
	for _, ev := range res.ToolEvents {
		gotEventIDs = append(gotEventIDs, ev.ID)
	}
	assert.Equal(t, expectedOrder, gotEventIDs)
}

func TestBeforePromptBuildRuntimeIdentityToggle(t *testing.T) {
	db := setupAgentKitTestDB(t)
	user := seedAgentTestUser(t, db, 998, "runtime_identity_user", common.RoleCommonUser)

	makeCtx := func() *workspace.ChatHookContext {
		return &workspace.ChatHookContext{
			UserID: user.Id,
			Conversation: &workspace.WorkspaceConversation{
				ID:           "conv_runtime_id",
				ModelName:    "DeepSeek-V4.1-Flash",
				SystemPrompt: "Always answer in concise bullet points.",
			},
			ModelItem: workspace.WorkspaceModelItem{
				ModelName:   "DeepSeek-V4.1-Flash",
				DisplayName: "DeepSeek-V4.1-Flash",
				Vendor:      "DeepSeek",
			},
			SystemPrompt: "Always answer in concise bullet points.",
			UserMessage: &workspace.WorkspaceMessage{
				ID:        "msg_id_u1",
				Role:      "user",
				TurnIndex: 1,
				Content:   "你是哪个模型？",
			},
			OpenAIMessages: []map[string]any{
				{"role": "user", "content": "你是哪个模型？"},
			},
		}
	}

	// Default is ON: static system prompt includes runtime identity + day-level date ahead of user SystemPrompt.
	ctxOn := makeCtx()
	require.NoError(t, beforePromptBuildHook(context.Background(), ctxOn))
	staticOn, _ := ctxOn.ExtraParams["_agentkit_static_system"].(string)
	assert.Contains(t, staticOn, workspace.RuntimeIdentityPrefix)
	assert.Contains(t, staticOn, `"DeepSeek-V4.1-Flash"`)
	assert.Contains(t, staticOn, `provider: "DeepSeek"`)
	assert.Contains(t, staticOn, "Current date: "+time.Now().Format("2006-01-02"))
	assert.Contains(t, staticOn, "Always answer in concise bullet points.")
	assert.Less(t, strings.Index(staticOn, workspace.RuntimeIdentityPrefix), strings.Index(staticOn, "Always answer in concise bullet points."))
	require.NotEmpty(t, ctxOn.OpenAIMessages)
	assert.Equal(t, "system", ctxOn.OpenAIMessages[0]["role"])
	assert.Contains(t, fmt.Sprint(ctxOn.OpenAIMessages[0]["content"]), workspace.RuntimeIdentityPrefix)

	// Admin disables toggle: runtime identity must be omitted while user SystemPrompt remains intact.
	disabled := false
	require.NoError(t, workspace.SaveChatRelayDefaults(db, workspace.ChatRelayDefaults{
		DefaultFailoverRetries: workspace.DefaultWorkspaceFailoverRetries,
		InjectModelIdentity:    &disabled,
	}))
	ctxOff := makeCtx()
	require.NoError(t, beforePromptBuildHook(context.Background(), ctxOff))
	staticOff, _ := ctxOff.ExtraParams["_agentkit_static_system"].(string)
	assert.NotContains(t, staticOff, workspace.RuntimeIdentityPrefix)
	assert.Contains(t, staticOff, "Always answer in concise bullet points.")
}

func TestOfficialSkillsUpgradeLocalIconsRecommendResidentCheckOnlyAndBatch(t *testing.T) {
	db := setupAgentKitTestDB(t)
	ctx := context.Background()
	viewer := seedAgentTestUser(t, db, 951, "skills_viewer", common.RoleCommonUser)
	author := seedAgentTestUser(t, db, 952, "community_author", common.RoleCommonUser)
	admin := seedAgentTestUser(t, db, 953, "skills_admin", common.RoleAdminUser)

	// 1. Verify all 51 official skills have local HD icons on disk, check_only=true by default, and curated recommend_resident skills.
	var official []WorkspaceSkill
	require.NoError(t, db.Where("source = ?", "official").Order("id asc").Find(&official).Error)
	require.Len(t, official, 51)

	repoRoot := filepath.Join("..", "..", "..")
	recommendCount := 0
	for _, sk := range official {
		assert.True(t, strings.HasPrefix(sk.Avatar, "/images/mowan/workspace/skills/"), "skill %s missing local icon: %s", sk.ID, sk.Avatar)
		assert.True(t, sk.CheckOnly, "official skill %s must default to check_only=true", sk.ID)
		if sk.RecommendResident {
			recommendCount++
		}
		iconDisk := filepath.Join(repoRoot, "web", "public", filepath.FromSlash(strings.TrimPrefix(sk.Avatar, "/")))
		_, errStat := os.Stat(iconDisk)
		assert.NoError(t, errStat, "skill icon missing on disk for %s: %s", sk.ID, iconDisk)
	}
	assert.GreaterOrEqual(t, recommendCount, 3, "curated high-frequency official skills should be marked recommend_resident=true")

	// 2. Smooth upgrade of legacy emoji official record across repeated Migrate while preserving admin-edited content.
	target := official[0]
	const adminEditedContent = "Admin customized official skill instructions preserved."
	require.NoError(t, db.Model(&WorkspaceSkill{}).Where("id = ?", target.ID).Updates(map[string]any{
		"avatar":             "✨",
		"content":            adminEditedContent,
		"recommend_resident": false,
	}).Error)
	require.NoError(t, Migrate(db))
	require.NoError(t, Migrate(db))

	var upgraded WorkspaceSkill
	require.NoError(t, db.First(&upgraded, "id = ?", target.ID).Error)
	assert.True(t, strings.HasPrefix(upgraded.Avatar, "/images/mowan/workspace/skills/"), "legacy emoji avatar must smoothly upgrade to local HD icon")
	assert.Equal(t, adminEditedContent, upgraded.Content, "migration must preserve admin-edited content")

	// 3. Non-author viewing default check_only=true official skill: hidden content & clone blocked, activation allowed.
	viewerItems, err := ListSkillsForUser(ctx, db, viewer.Id, false, ListSkillsFilter{Source: "official"})
	require.NoError(t, err)
	require.Len(t, viewerItems, 51)
	assert.True(t, viewerItems[0].CheckOnly)
	assert.True(t, viewerItems[0].ContentHidden)
	assert.Empty(t, viewerItems[0].Content)

	_, err = InstallUserSkill(ctx, db, viewer.Id, viewer.Username, viewerItems[0].ID)
	require.ErrorIs(t, err, ErrSkillForbidden, "check_only official skill must reject cloning by regular user")

	actRes, err := ActivateUserSkill(ctx, db, viewer.Id, viewerItems[0].ID, ActivateSkillInput{
		Mode:                SkillModeOnDemand,
		AutoEnableFreeTools: true,
	})
	require.NoError(t, err)
	assert.True(t, actRes.Activated)

	// 4. Community skill preserves author_avatar when published.
	commSkill, err := CreateUserSkill(ctx, db, author.Id, author.Username, UpsertSkillInput{
		Name:         "Community Helper",
		Avatar:       "🧠",
		AuthorAvatar: "/api/mowan/workspace/uploads/author_av_1",
		Category:     "writing",
		Description:  "Shared prompt",
		Content:      "Help users write clearly.",
		IsPublic:     true,
		CheckOnly:    false,
	})
	require.NoError(t, err)
	assert.Contains(t, commSkill.AuthorAvatar, "/api/mowan/workspace/uploads/author_av_1")

	// 5. Admin batch update: status active/hidden + check_only toggle (HTTP + Casbin).
	require.NoError(t, authz.SetUserPermissions(admin.Id, authz.PermissionsMap{
		authz.ResourceWorkspace: {"read": true, "write": true},
	}))
	adminEngine := newAgentKitTestRouter(admin.Id, common.RoleAdminUser)
	batchIDs := []string{official[0].ID, official[1].ID}

	checkOffRec := performAgentJSON(t, adminEngine, http.MethodPost, "/api/mowan/admin/workspace/skills/batch", map[string]any{
		"ids":        batchIDs,
		"check_only": false,
		"status":     "hidden",
	})
	require.Equal(t, http.StatusOK, checkOffRec.Code, checkOffRec.Body.String())

	var updatedBatch []WorkspaceSkill
	require.NoError(t, db.Where("id IN ?", batchIDs).Find(&updatedBatch).Error)
	require.Len(t, updatedBatch, 2)
	for _, sk := range updatedBatch {
		assert.False(t, sk.CheckOnly)
		assert.Equal(t, "hidden", sk.Status)
	}

	restoreRec := performAgentJSON(t, adminEngine, http.MethodPost, "/api/mowan/admin/workspace/skills/batch", map[string]any{
		"ids":        batchIDs,
		"check_only": true,
		"status":     "active",
	})
	require.Equal(t, http.StatusOK, restoreRec.Code, restoreRec.Body.String())
}
