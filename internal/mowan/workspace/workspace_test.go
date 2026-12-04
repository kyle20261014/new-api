package workspace

import (
	"bytes"
	"context"
	"encoding/base64"
	"fmt"
	"image"
	"image/color"
	"image/png"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/QuantumNous/new-api/service/authz"
	"github.com/QuantumNous/new-api/setting"
	"github.com/QuantumNous/new-api/setting/ratio_setting"
	"github.com/gin-gonic/gin"
	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
)

func gormLoggerSilent() logger.Interface {
	return logger.Default.LogMode(logger.Silent)
}

func setupWorkspaceTestEnv(t *testing.T) *gorm.DB {
	t.Helper()
	gin.SetMode(gin.TestMode)

	tempDir := t.TempDir()
	t.Setenv("MOWAN_WORKSPACE_STORAGE_DIR", filepath.Join(tempDir, "uploads"))

	dbPath := filepath.Join(tempDir, "workspace_test.db")
	db, err := gorm.Open(sqlite.Open(dbPath), &gorm.Config{
		Logger: gormLoggerSilent(),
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
		_ = sqlDB.Close()
	})

	require.NoError(t, db.AutoMigrate(
		&model.Option{},
		&model.User{},
		&model.Channel{},
		&model.Ability{},
		&model.Model{},
		&model.Vendor{},
		&model.Task{},
		&model.RoutingMetricBucket{},
		&model.RoutingMetricLease{},
		&model.RoutingHealth{},
		&model.RoutingHealthEvent{},
		&model.RoutingTerminalObservation{},
		&model.DiagnosticRun{},
		&model.DiagnosticStep{},
		&model.DiagnosticSubmission{},
		&model.CasbinRule{},
		&model.AuthzRole{},
	))
	require.NoError(t, authz.Init(db))
	require.NoError(t, Migrate(db))
	return db
}

func newTestWorkspaceEngine(userID int, role int) *gin.Engine {
	engine := gin.New()
	engine.Use(func(c *gin.Context) {
		if userID > 0 {
			c.Set("id", userID)
			c.Set("role", role)
		}
		c.Next()
	})
	ws := engine.Group("/api/mowan/workspace")
	ws.GET("/bootstrap", GetBootstrap)
	ws.GET("/prefs", GetPrefs)
	ws.PUT("/prefs", PutPrefs)
	ws.GET("/models", GetModels)
	ws.GET("/routing", GetRouting)
	ws.PUT("/routing", PutRouting)
	ws.GET("/works", GetWorks)
	ws.POST("/works/batch-delete", BatchDeleteWorks)
	ws.GET("/messages", GetMessages)
	ws.GET("/messages/unread-count", GetUnreadMessageCount)
	ws.POST("/messages/:id/read", MarkMessageRead)
	ws.POST("/messages/read-all", MarkAllMessagesRead)
	ws.POST("/messages/delete", DeleteMessages)
	ws.GET("/complaints", ListComplaints)
	ws.POST("/complaints", CreateComplaint)
	ws.GET("/feedbacks", ListFeedbacks)
	ws.POST("/feedbacks", CreateFeedback)
	ws.POST("/uploads/evidence", UploadEvidence)
	ws.POST("/uploads/catalog-asset", UploadCatalogAsset)
	ws.GET("/uploads/:id", ServeUpload)
	ws.GET("/help", ListHelpArticles)
	ws.GET("/support", GetSupportConfig)

	wsAdmin := engine.Group("/api/mowan/admin/workspace")
	wsAdmin.POST("/uploads/asset", UploadCatalogAsset)
	wsAdmin.GET("/models", AdminListModels)
	wsAdmin.POST("/models", AdminUpsertModelMeta)
	wsAdmin.PUT("/models/:model_name", AdminUpsertModelMeta)
	wsAdmin.DELETE("/models/:id", AdminDeleteModelMeta)
	wsAdmin.GET("/help", AdminListHelpArticles)
	wsAdmin.POST("/help", AdminCreateHelpArticle)
	wsAdmin.PUT("/help/:id", AdminUpdateHelpArticle)
	wsAdmin.DELETE("/help/:id", AdminDeleteHelpArticle)
	wsAdmin.GET("/messages", AdminListMessages)
	wsAdmin.POST("/messages", AdminCreateMessage)
	wsAdmin.DELETE("/messages/:id", AdminDeleteMessage)
	wsAdmin.GET("/complaints", AdminListComplaints)
	wsAdmin.PUT("/complaints/:id/reply", AdminReplyComplaint)
	wsAdmin.GET("/feedbacks", AdminListFeedbacks)
	wsAdmin.PUT("/feedbacks/:id/reply", AdminReplyFeedback)
	wsAdmin.GET("/support", AdminGetSupportConfig)
	wsAdmin.PUT("/support", AdminUpdateSupportConfig)
	wsAdmin.GET("/disabled-models", AdminGetDisabledModels)
	wsAdmin.PUT("/disabled-models", AdminUpdateDisabledModels)
	return engine
}

func makeValidPNGBytes(t *testing.T) []byte {
	t.Helper()
	img := image.NewRGBA(image.Rect(0, 0, 2, 2))
	img.Set(0, 0, color.RGBA{R: 14, G: 165, B: 233, A: 255})
	var buf bytes.Buffer
	require.NoError(t, png.Encode(&buf, img))
	return buf.Bytes()
}

func performJSONRequest(t *testing.T, engine *gin.Engine, method, path string, payload any) *httptest.ResponseRecorder {
	t.Helper()
	var bodyReader *bytes.Reader
	if payload == nil {
		bodyReader = bytes.NewReader(nil)
	} else {
		raw, err := common.Marshal(payload)
		require.NoError(t, err)
		bodyReader = bytes.NewReader(raw)
	}
	req := httptest.NewRequest(method, path, bodyReader)
	if payload != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	rec := httptest.NewRecorder()
	engine.ServeHTTP(rec, req)
	return rec
}

func TestMigrateIdempotentAndPGJSONValuerReturnsString(t *testing.T) {
	db := setupWorkspaceTestEnv(t)

	hookRuns := 0
	RegisterMigration("test-wave-extension-seam", func(tx *gorm.DB) error {
		hookRuns++
		return nil
	})
	t.Cleanup(func() {
		extraMigrationsMu.Lock()
		filtered := extraMigrations[:0]
		for _, m := range extraMigrations {
			if m.name != "test-wave-extension-seam" {
				filtered = append(filtered, m)
			}
		}
		extraMigrations = filtered
		extraMigrationsMu.Unlock()
	})

	// Second & third Migrate calls must succeed idempotently without duplicating seeded articles.
	require.NoError(t, Migrate(db))
	require.NoError(t, Migrate(db))
	assert.Equal(t, 2, hookRuns)

	var articles []HelpArticle
	require.NoError(t, db.Find(&articles).Error)
	require.Len(t, articles, 5)
	seenCats := map[string]bool{}
	for _, a := range articles {
		assert.True(t, a.Published)
		seenCats[a.Category] = true
	}
	assert.True(t, seenCats["llm"])
	assert.True(t, seenCats["agent"])
	assert.True(t, seenCats["openapi"])
	assert.True(t, seenCats["account"])

	// PostgreSQL simple-protocol safety: driver.Valuer MUST return string (never []byte).
	sliceVal, err := (JSONStringSlice{"gpt-4o", "claude-sonnet-4"}).Value()
	require.NoError(t, err)
	_, isStr := sliceVal.(string)
	assert.True(t, isStr, "JSONStringSlice.Value() must return string, got %T", sliceVal)

	mapSliceVal, err := (JSONIntSliceMap{"gpt-4o": {1, 2}}).Value()
	require.NoError(t, err)
	_, isStr = mapSliceVal.(string)
	assert.True(t, isStr, "JSONIntSliceMap.Value() must return string, got %T", mapSliceVal)

	intMapVal, err := (JSONIntMap{"gpt-4o": 2}).Value()
	require.NoError(t, err)
	_, isStr = intMapVal.(string)
	assert.True(t, isStr, "JSONIntMap.Value() must return string, got %T", intMapVal)
}

func TestUserPrefsLocalesThemesAndIndependentPinnedVsMine(t *testing.T) {
	db := setupWorkspaceTestEnv(t)
	user := model.User{Id: 101, Username: "alice", Group: "default", Status: common.UserStatusEnabled, Role: common.RoleCommonUser}
	require.NoError(t, db.Create(&user).Error)
	engine := newTestWorkspaceEngine(user.Id, user.Role)

	// Verify all 5 theme presets and all 7 canonical locales persist cleanly.
	for _, preset := range AllowedThemePresets {
		rec := performJSONRequest(t, engine, http.MethodPut, "/api/mowan/workspace/prefs", map[string]any{
			"theme_preset": preset,
		})
		require.Equal(t, http.StatusOK, rec.Code, "preset %s failed: %s", preset, rec.Body.String())
	}
	for _, loc := range []string{"zh", "zh-TW", "en", "fr", "ja", "ru", "vi", "zhCN", "zhTW"} {
		rec := performJSONRequest(t, engine, http.MethodPut, "/api/mowan/workspace/prefs", map[string]any{
			"locale": loc,
		})
		require.Equal(t, http.StatusOK, rec.Code, "locale %s failed: %s", loc, rec.Body.String())
	}

	// Reject unsupported locale, invalid preset, and invalid HEX color.
	assert.Equal(t, http.StatusBadRequest, performJSONRequest(t, engine, http.MethodPut, "/api/mowan/workspace/prefs", map[string]any{"locale": "de"}).Code)
	assert.Equal(t, http.StatusBadRequest, performJSONRequest(t, engine, http.MethodPut, "/api/mowan/workspace/prefs", map[string]any{"theme_preset": "neon"}).Code)
	assert.Equal(t, http.StatusBadRequest, performJSONRequest(t, engine, http.MethodPut, "/api/mowan/workspace/prefs", map[string]any{"custom_bg_color": "rgb(0,0,0)"}).Code)
	assert.Equal(t, http.StatusBadRequest, performJSONRequest(t, engine, http.MethodPut, "/api/mowan/workspace/prefs", map[string]any{"custom_bg_url": "javascript:alert(1)"}).Code)

	// Verify pinned_models and mine_models remain strictly independent!
	rec := performJSONRequest(t, engine, http.MethodPut, "/api/mowan/workspace/prefs", map[string]any{
		"theme_preset":    "mint",
		"custom_bg_color": "#F7F1E1",
		"privacy_mode":    true,
		"pinned_models":   []string{"gpt-4o"},
		"mine_models":     []string{"deepseek-r1", "flux-pro"},
	})
	require.Equal(t, http.StatusOK, rec.Code)

	// Updating pinned_models alone must not overwrite mine_models; enter_to_send=false must persist despite GORM default:true.
	rec2 := performJSONRequest(t, engine, http.MethodPut, "/api/mowan/workspace/prefs", map[string]any{
		"pinned_models": []string{"gpt-4o", "claude-sonnet-4"},
		"enter_to_send": false,
	})
	require.Equal(t, http.StatusOK, rec2.Code)

	stored, err := GetOrDefaultUserPrefs(db, user.Id)
	require.NoError(t, err)
	assert.Equal(t, "mint", stored.ThemePreset)
	assert.Equal(t, "#f7f1e1", stored.CustomBgColor)
	assert.True(t, stored.PrivacyMode)
	assert.False(t, stored.EnterToSend)
	assert.Equal(t, JSONStringSlice{"gpt-4o", "claude-sonnet-4"}, stored.PinnedModels)
	assert.Equal(t, JSONStringSlice{"deepseek-r1", "flux-pro"}, stored.MineModels)
}

func TestRealModelCatalogVisibilityAndZeroSampleNullMetrics(t *testing.T) {
	db := setupWorkspaceTestEnv(t)

	user := model.User{Id: 201, Username: "bob", Group: "default", Status: common.UserStatusEnabled, Role: common.RoleCommonUser}
	require.NoError(t, db.Create(&user).Error)

	secretURL := "https://secret-upstream.internal/v1"
	ch1 := model.Channel{Id: 11, Name: "OpenAI Primary", Type: constant.ChannelTypeOpenAI, Key: "sk-secret-key-11", BaseURL: &secretURL, Status: common.ChannelStatusEnabled, Group: "default", Models: "gpt-4o,flux-pro,hidden-by-admin"}
	ch2 := model.Channel{Id: 12, Name: "OpenAI Backup", Type: constant.ChannelTypeOpenAI, Key: "sk-secret-key-12", BaseURL: &secretURL, Status: common.ChannelStatusEnabled, Group: "default", Models: "gpt-4o"}
	chDisabled := model.Channel{Id: 13, Name: "Disabled Ch", Type: constant.ChannelTypeOpenAI, Key: "sk-secret-key-13", Status: common.ChannelStatusManuallyDisabled, Group: "default", Models: "disabled-only-model"}
	chVIP := model.Channel{Id: 14, Name: "VIP Only Ch", Type: constant.ChannelTypeAnthropic, Key: "sk-secret-key-14", Status: common.ChannelStatusEnabled, Group: "vip_enterprise_only", Models: "claude-vip-secret"}
	require.NoError(t, db.Create(&[]model.Channel{ch1, ch2, chDisabled, chVIP}).Error)
	// Ensure chDisabled stays disabled (GORM default:1 guard).
	require.NoError(t, db.Model(&model.Channel{}).Where("id = ?", 13).Update("status", common.ChannelStatusManuallyDisabled).Error)

	abilities := []model.Ability{
		{Group: "default", Model: "gpt-4o", ChannelId: 11, Enabled: true},
		{Group: "default", Model: "gpt-4o", ChannelId: 12, Enabled: true},
		{Group: "default", Model: "flux-pro", ChannelId: 11, Enabled: true},
		{Group: "default", Model: "hidden-by-admin", ChannelId: 11, Enabled: true},
		{Group: "default", Model: "disabled-only-model", ChannelId: 13, Enabled: true},
		{Group: "vip_enterprise_only", Model: "claude-vip-secret", ChannelId: 14, Enabled: true},
	}
	require.NoError(t, db.Create(&abilities).Error)

	// Admin metadata override: customize gpt-4o, disable hidden-by-admin, and add unconfigured-meta-only.
	require.NoError(t, db.Create(&ModelWorkspaceMeta{
		ModelName:     "gpt-4o",
		Category:      "chat",
		DisplayName:   "GPT-4o Flagship",
		Vendor:        "OpenAI",
		Summary:       "Custom summary for GPT-4o",
		GuideMarkdown: "## Guide\nHello GPT-4o",
		IsNew:         true,
		SortOrder:     1,
		Enabled:       true,
	}).Error)
	disabledMeta := ModelWorkspaceMeta{
		ModelName: "hidden-by-admin",
		Category:  "chat",
		Enabled:   true,
	}
	require.NoError(t, db.Create(&disabledMeta).Error)
	require.NoError(t, db.Model(&ModelWorkspaceMeta{}).Where("id = ?", disabledMeta.ID).Update("enabled", false).Error)
	require.NoError(t, db.Create(&ModelWorkspaceMeta{
		ModelName:   "unconfigured-placeholder-model",
		DisplayName: "Should Never Appear",
		Category:    "chat",
		Enabled:     true,
	}).Error)

	engine := newTestWorkspaceEngine(user.Id, user.Role)
	rec := performJSONRequest(t, engine, http.MethodGet, "/api/mowan/workspace/bootstrap", nil)
	require.Equal(t, http.StatusOK, rec.Code)

	bodyStr := rec.Body.String()
	// Security check: upstream channel keys and base URLs must NEVER leak!
	assert.NotContains(t, bodyStr, "sk-secret-key")
	assert.NotContains(t, bodyStr, "secret-upstream.internal")

	var resp struct {
		Success bool `json:"success"`
		Data    struct {
			Models  []WorkspaceModelItem `json:"models"`
			Vendors []VendorCountItem    `json:"vendors"`
		} `json:"data"`
	}
	require.NoError(t, common.Unmarshal(rec.Body.Bytes(), &resp))
	require.True(t, resp.Success)

	modelNames := make([]string, 0, len(resp.Data.Models))
	byName := map[string]WorkspaceModelItem{}
	for _, m := range resp.Data.Models {
		modelNames = append(modelNames, m.ModelName)
		byName[m.ModelName] = m
	}
	// Strictly ONLY gpt-4o and flux-pro!
	assert.Equal(t, []string{"flux-pro", "gpt-4o"}, []string{byName["flux-pro"].ModelName, byName["gpt-4o"].ModelName})
	require.Len(t, modelNames, 2)
	assert.NotContains(t, modelNames, "disabled-only-model")
	assert.NotContains(t, modelNames, "claude-vip-secret")
	assert.NotContains(t, modelNames, "hidden-by-admin")
	assert.NotContains(t, modelNames, "unconfigured-placeholder-model")

	gpt := byName["gpt-4o"]
	assert.Equal(t, "GPT-4o Flagship", gpt.DisplayName)
	assert.Equal(t, 2, gpt.SelectableChannelCount)
	assert.True(t, gpt.IsNew)
	assert.Nil(t, gpt.SuccessRate, "0-sample success_rate must be nil/null, never fabricated")
	assert.Nil(t, gpt.LatencyMS, "0-sample latency_ms must be nil/null, never fabricated")

	flux := byName["flux-pro"]
	assert.Equal(t, "image", flux.Category)
	assert.Equal(t, 1, flux.SelectableChannelCount)
}

func TestSmartRoutingStrategiesManualLockAndAtLeastOneChannelGuard(t *testing.T) {
	db := setupWorkspaceTestEnv(t)

	user := model.User{Id: 301, Username: "carol", Group: "default", Status: common.UserStatusEnabled, Role: common.RoleCommonUser}
	require.NoError(t, db.Create(&user).Error)

	chA := model.Channel{Id: 21, Name: "Channel Alpha", Type: constant.ChannelTypeOpenAI, Key: "sk-a", Status: common.ChannelStatusEnabled, Group: "default", Models: "gpt-4o,flux-single"}
	chB := model.Channel{Id: 22, Name: "Channel Beta", Type: constant.ChannelTypeOpenAI, Key: "sk-b", Status: common.ChannelStatusEnabled, Group: "default", Models: "gpt-4o"}
	require.NoError(t, db.Create(&[]model.Channel{chA, chB}).Error)
	require.NoError(t, db.Create(&[]model.Ability{
		{Group: "default", Model: "gpt-4o", ChannelId: 21, Enabled: true},
		{Group: "default", Model: "gpt-4o", ChannelId: 22, Enabled: true},
		{Group: "default", Model: "flux-single", ChannelId: 21, Enabled: true},
	}).Error)

	engine := newTestWorkspaceEngine(user.Id, user.Role)

	// Single-channel model reports SelectableChannelCount == 1, and excluding its only channel is rejected.
	singleRec := performJSONRequest(t, engine, http.MethodGet, "/api/mowan/workspace/routing?model=flux-single", nil)
	require.Equal(t, http.StatusOK, singleRec.Code)
	assert.Contains(t, singleRec.Body.String(), `"selectable_channel_count":1`)

	rejectSingle := performJSONRequest(t, engine, http.MethodPut, "/api/mowan/workspace/routing", map[string]any{
		"model":                     "flux-single",
		"strategy":                  "balanced",
		"participating_channel_ids": []int{},
	})
	assert.Equal(t, http.StatusBadRequest, rejectSingle.Code)
	assert.Contains(t, rejectSingle.Body.String(), "At least 1 participating channel must remain selected")

	// Multi-channel model: excluding ALL channels via either participating_channel_ids or excluded_channel_ids MUST fail with 400!
	rejectAll1 := performJSONRequest(t, engine, http.MethodPut, "/api/mowan/workspace/routing", map[string]any{
		"model":                     "gpt-4o",
		"strategy":                  "price",
		"participating_channel_ids": []int{},
	})
	assert.Equal(t, http.StatusBadRequest, rejectAll1.Code)

	rejectAll2 := performJSONRequest(t, engine, http.MethodPut, "/api/mowan/workspace/routing", map[string]any{
		"model":                "gpt-4o",
		"strategy":             "speed",
		"excluded_channel_ids": []int{21, 22},
	})
	assert.Equal(t, http.StatusBadRequest, rejectAll2.Code)

	// Keeping >= 1 channel succeeds across all 4 auto strategies.
	for _, strat := range []string{"balanced", "price", "speed", "success"} {
		okRec := performJSONRequest(t, engine, http.MethodPut, "/api/mowan/workspace/routing", map[string]any{
			"model":                     "gpt-4o",
			"strategy":                  strat,
			"participating_channel_ids": []int{22},
		})
		require.Equal(t, http.StatusOK, okRec.Code, "strategy %s failed: %s", strat, okRec.Body.String())
	}

	// Manual channel lock on an excluded channel fails; manual lock on an active participating channel succeeds!
	badManual := performJSONRequest(t, engine, http.MethodPut, "/api/mowan/workspace/routing", map[string]any{
		"model":                     "gpt-4o",
		"strategy":                  "manual",
		"manual_channel_id":         21,
		"participating_channel_ids": []int{22},
	})
	assert.Equal(t, http.StatusBadRequest, badManual.Code)

	goodManual := performJSONRequest(t, engine, http.MethodPut, "/api/mowan/workspace/routing", map[string]any{
		"model":                     "gpt-4o",
		"strategy":                  "manual",
		"manual_channel_id":         22,
		"participating_channel_ids": []int{21, 22},
	})
	require.Equal(t, http.StatusOK, goodManual.Code)

	resolved, err := ResolveUserModelRouting(context.Background(), db, user.Id, "gpt-4o")
	require.NoError(t, err)
	assert.Equal(t, "manual", resolved.Strategy)
	require.NotNil(t, resolved.ManualChannelID)
	assert.Equal(t, 22, *resolved.ManualChannelID)
	assert.Equal(t, []int{21, 22}, resolved.ParticipatingChannels)
}

func TestEvidenceAndBackgroundImageSecurityValidation(t *testing.T) {
	db := setupWorkspaceTestEnv(t)

	owner := model.User{Id: 401, Username: "owner", AffCode: "aff401", Group: "default", Status: common.UserStatusEnabled, Role: common.RoleCommonUser}
	otherUser := model.User{Id: 402, Username: "intruder", AffCode: "aff402", Group: "default", Status: common.UserStatusEnabled, Role: common.RoleCommonUser}
	adminUser := model.User{Id: 403, Username: "ops_admin", AffCode: "aff403", Group: "default", Status: common.UserStatusEnabled, Role: common.RoleAdminUser}
	require.NoError(t, db.Create(&[]model.User{owner, otherUser, adminUser}).Error)

	ownerEngine := newTestWorkspaceEngine(owner.Id, owner.Role)
	otherEngine := newTestWorkspaceEngine(otherUser.Id, otherUser.Role)
	adminEngine := newTestWorkspaceEngine(adminUser.Id, adminUser.Role)

	uploadMultipart := func(filename string, content []byte) *httptest.ResponseRecorder {
		var body bytes.Buffer
		writer := multipart.NewWriter(&body)
		part, err := writer.CreateFormFile("file", filename)
		require.NoError(t, err)
		_, err = part.Write(content)
		require.NoError(t, err)
		require.NoError(t, writer.Close())
		req := httptest.NewRequest(http.MethodPost, "/api/mowan/workspace/uploads/evidence", &body)
		req.Header.Set("Content-Type", writer.FormDataContentType())
		rec := httptest.NewRecorder()
		ownerEngine.ServeHTTP(rec, req)
		return rec
	}

	// 1. Valid PNG succeeds.
	pngBytes := makeValidPNGBytes(t)
	okUpload := uploadMultipart("proof.png", pngBytes)
	require.Equal(t, http.StatusOK, okUpload.Code, okUpload.Body.String())
	var upResp struct {
		Data struct {
			ID  string `json:"id"`
			URL string `json:"url"`
		} `json:"data"`
	}
	require.NoError(t, common.Unmarshal(okUpload.Body.Bytes(), &upResp))
	require.NotEmpty(t, upResp.Data.URL)

	// 2. Owner and authorized Admin can read the uploaded image; another regular user gets 403!
	ownerGet := performJSONRequest(t, ownerEngine, http.MethodGet, upResp.Data.URL, nil)
	assert.Equal(t, http.StatusOK, ownerGet.Code)
	assert.Equal(t, "image/png", ownerGet.Header().Get("Content-Type"))

	otherGet := performJSONRequest(t, otherEngine, http.MethodGet, upResp.Data.URL, nil)
	assert.Equal(t, http.StatusForbidden, otherGet.Code)

	adminGet := performJSONRequest(t, adminEngine, http.MethodGet, upResp.Data.URL, nil)
	assert.Equal(t, http.StatusOK, adminGet.Code)

	// 3. Reject SVG, HTML/script disguised as .png, plain text, SVG data URL, and >10MB payload!
	svgPayload := []byte(`<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>`)
	assert.Equal(t, http.StatusBadRequest, uploadMultipart("evil.svg", svgPayload).Code)
	assert.Equal(t, http.StatusBadRequest, uploadMultipart("disguised.png", []byte(`<html><script>alert(1)</script></html>`)).Code)
	assert.Equal(t, http.StatusBadRequest, uploadMultipart("text.png", []byte(`not an image at all`)).Code)

	oversized := bytes.Repeat([]byte("A"), MaxEvidenceUploadBytes+1024)
	assert.Equal(t, http.StatusBadRequest, uploadMultipart("huge.png", oversized).Code)

	svgDataURL := "data:image/svg+xml;base64," + base64.StdEncoding.EncodeToString(svgPayload)
	assert.Equal(t, http.StatusBadRequest, performJSONRequest(t, ownerEngine, http.MethodPut, "/api/mowan/workspace/prefs", map[string]any{
		"custom_bg_url": svgDataURL,
	}).Code)

	validDataURL := "data:image/png;base64," + base64.StdEncoding.EncodeToString(pngBytes)
	assert.Equal(t, http.StatusOK, performJSONRequest(t, ownerEngine, http.MethodPut, "/api/mowan/workspace/prefs", map[string]any{
		"custom_bg_url": validDataURL,
	}).Code)
}

func TestSiteMessagesWorksAndTicketAdminReplyClosedLoop(t *testing.T) {
	db := setupWorkspaceTestEnv(t)

	userA := model.User{Id: 501, Username: "userA", AffCode: "aff501", Group: "default", Status: common.UserStatusEnabled, Role: common.RoleCommonUser}
	userB := model.User{Id: 502, Username: "userB", AffCode: "aff502", Group: "default", Status: common.UserStatusEnabled, Role: common.RoleCommonUser}
	admin := model.User{Id: 503, Username: "admin", AffCode: "aff503", Group: "default", Status: common.UserStatusEnabled, Role: common.RoleAdminUser}
	require.NoError(t, db.Create(&[]model.User{userA, userB, admin}).Error)

	engineA := newTestWorkspaceEngine(userA.Id, userA.Role)
	engineB := newTestWorkspaceEngine(userB.Id, userB.Role)
	engineAdmin := newTestWorkspaceEngine(admin.Id, admin.Role)

	// 1. Admin creates a broadcast message (user_id=0), a targeted message for A, and a targeted message for B.
	bcastRec := performJSONRequest(t, engineAdmin, http.MethodPost, "/api/mowan/admin/workspace/messages", map[string]any{
		"user_id":  0,
		"category": "fund",
		"title":    "System Billing Upgrade",
		"content":  "All channels upgraded.",
	})
	require.Equal(t, http.StatusOK, bcastRec.Code)
	var bcastMsg struct {
		Data SiteMessage `json:"data"`
	}
	require.NoError(t, common.Unmarshal(bcastRec.Body.Bytes(), &bcastMsg))

	require.Equal(t, http.StatusOK, performJSONRequest(t, engineAdmin, http.MethodPost, "/api/mowan/admin/workspace/messages", map[string]any{
		"user_id":  userA.Id,
		"category": "account",
		"title":    "Security Notice for A",
		"content":  "New device login.",
	}).Code)
	require.Equal(t, http.StatusOK, performJSONRequest(t, engineAdmin, http.MethodPost, "/api/mowan/admin/workspace/messages", map[string]any{
		"user_id":  userB.Id,
		"category": "package",
		"title":    "Package Renewal for B",
		"content":  "Subscription active.",
	}).Code)

	// User A sees 2 unread messages (broadcast + A's targeted), never B's!
	listARec := performJSONRequest(t, engineA, http.MethodGet, "/api/mowan/workspace/messages?category=all", nil)
	require.Equal(t, http.StatusOK, listARec.Code)
	assert.Contains(t, listARec.Body.String(), "System Billing Upgrade")
	assert.Contains(t, listARec.Body.String(), "Security Notice for A")
	assert.NotContains(t, listARec.Body.String(), "Package Renewal for B")
	assert.Contains(t, listARec.Body.String(), `"unread_count":2`)

	// User A soft-deletes the broadcast message; User B MUST still see it unread!
	delRec := performJSONRequest(t, engineA, http.MethodPost, "/api/mowan/workspace/messages/delete", map[string]any{
		"ids": []int64{bcastMsg.Data.ID},
	})
	require.Equal(t, http.StatusOK, delRec.Code)
	assert.Contains(t, delRec.Body.String(), `"unread_count":1`)

	listBRec := performJSONRequest(t, engineB, http.MethodGet, "/api/mowan/workspace/messages?category=all", nil)
	require.Equal(t, http.StatusOK, listBRec.Code)
	assert.Contains(t, listBRec.Body.String(), "System Billing Upgrade")
	assert.Contains(t, listBRec.Body.String(), `"unread_count":2`)

	// 2. User A submits a Complaint and a Feedback; Admin replies -> auto-inserts 'feedback' site messages!
	pngDataURL := "data:image/png;base64," + base64.StdEncoding.EncodeToString(makeValidPNGBytes(t))
	compRec := performJSONRequest(t, engineA, http.MethodPost, "/api/mowan/workspace/complaints", map[string]any{
		"category":      "billing",
		"title":         "Unexpected timeout charge",
		"content":       "Request timed out at 10:05.",
		"evidence_urls": []string{pngDataURL},
	})
	require.Equal(t, http.StatusOK, compRec.Code, compRec.Body.String())
	var createdComp struct {
		Data Complaint `json:"data"`
	}
	require.NoError(t, common.Unmarshal(compRec.Body.Bytes(), &createdComp))

	fbRec := performJSONRequest(t, engineA, http.MethodPost, "/api/mowan/workspace/feedbacks", map[string]any{
		"category": "feature",
		"title":    "Add dark mint contrast toggle",
		"content":  "Would love extra mint contrast.",
	})
	require.Equal(t, http.StatusOK, fbRec.Code, fbRec.Body.String())
	var createdFb struct {
		Data Feedback `json:"data"`
	}
	require.NoError(t, common.Unmarshal(fbRec.Body.Bytes(), &createdFb))

	replyCompRec := performJSONRequest(t, engineAdmin, http.MethodPut, "/api/mowan/admin/workspace/complaints/"+strings.TrimSpace(toStrInt64(createdComp.Data.ID))+"/reply", map[string]any{
		"status":      "resolved",
		"admin_reply": "Verified and refunded to your quota.",
	})
	require.Equal(t, http.StatusOK, replyCompRec.Code, replyCompRec.Body.String())

	replyFbRec := performJSONRequest(t, engineAdmin, http.MethodPut, "/api/mowan/admin/workspace/feedbacks/"+strings.TrimSpace(toStrInt64(createdFb.Data.ID))+"/reply", map[string]any{
		"status":      "processing",
		"admin_reply": "Scheduled for the next workspace iteration!",
	})
	require.Equal(t, http.StatusOK, replyFbRec.Code, replyFbRec.Body.String())

	fbMsgsRec := performJSONRequest(t, engineA, http.MethodGet, "/api/mowan/workspace/messages?category=feedback", nil)
	require.Equal(t, http.StatusOK, fbMsgsRec.Code)
	assert.Contains(t, fbMsgsRec.Body.String(), "Verified and refunded to your quota.")
	assert.Contains(t, fbMsgsRec.Body.String(), "Scheduled for the next workspace iteration!")

	// 3. Works feed aggregation from model.Task + Wave 2 provider hook + persistent batch-delete!
	now := time.Now().Unix()
	taskRow := model.Task{
		TaskID:     "task_vid_001",
		Platform:   "kling",
		UserId:     userA.Id,
		Status:     model.TaskStatusSuccess,
		Action:     "text2video",
		FinishTime: now - 120,
		CreatedAt:  now - 180,
		Properties: model.Properties{
			Input:           "A cinematic neon skyline in rain",
			OriginModelName: "kling-v2",
		},
		PrivateData: model.TaskPrivateData{
			ResultURL: "https://cdn.example.com/kling_001.mp4",
		},
	}
	require.NoError(t, db.Create(&taskRow).Error)

	worksRec := performJSONRequest(t, engineA, http.MethodGet, "/api/mowan/workspace/works?kind=video&range=7d", nil)
	require.Equal(t, http.StatusOK, worksRec.Code)
	assert.Contains(t, worksRec.Body.String(), "task:task_vid_001")

	delWorksRec := performJSONRequest(t, engineA, http.MethodPost, "/api/mowan/workspace/works/batch-delete", map[string]any{
		"keys": []string{"task:task_vid_001"},
	})
	require.Equal(t, http.StatusOK, delWorksRec.Code)

	worksAfterDel := performJSONRequest(t, engineA, http.MethodGet, "/api/mowan/workspace/works?kind=all&range=all", nil)
	require.Equal(t, http.StatusOK, worksAfterDel.Code)
	assert.NotContains(t, worksAfterDel.Body.String(), "task:task_vid_001")
}

func toStrInt64(v int64) string {
	var buf [32]byte
	pos := len(buf)
	if v == 0 {
		return "0"
	}
	for v > 0 {
		pos--
		buf[pos] = byte('0' + v%10)
		v /= 10
	}
	return string(buf[pos:])
}

func TestChannelObservationsWeightedMultiOpPluginKeyAndDiagnosticsFallback(t *testing.T) {
	db := setupWorkspaceTestEnv(t)
	now := time.Now().UTC().Truncate(time.Minute)

	user := model.User{
		Id:       601,
		Username: "metrics_user",
		AffCode:  "aff601",
		Group:    "default",
		Status:   common.UserStatusEnabled,
		Role:     common.RoleCommonUser,
	}
	require.NoError(t, db.Create(&user).Error)

	// 1) Multi-(proto, op) channel: stream+chat has 90/100 success & 20 samples @ 200ms (4000ms total);
	//    sync+responses has 50/100 success & 5 samples @ 1200ms (6000ms total).
	//    Weighted 24h success MUST be (90+50)/200 = 70.0% (NOT 50.0% from last-loop overwrite),
	//    and weighted 1h latency MUST be (4000+6000)/25 = 400ms (NOT 1200ms).
	chMultiOp := model.Channel{
		Id:     61,
		Name:   "MultiOp Channel",
		Type:   constant.ChannelTypeOpenAI,
		Key:    "sk-multi",
		Status: common.ChannelStatusEnabled,
		Group:  "default",
		Models: "gpt-4o",
	}

	// 2) Task-plugin channel (Type 61) binding "kling" with metrics under "plugin:kling:v1".
	pluginCh := model.Channel{
		Id:     62,
		Name:   "Kling Task Plugin Channel",
		Type:   constant.ChannelTypeTaskPlugin,
		Key:    "sk-kling",
		Status: common.ChannelStatusEnabled,
		Group:  "default",
		Models: "kling-v2",
	}
	pluginCh.SetSetting(dto.ChannelSettings{TaskPluginKey: "kling"})

	// 3) Diagnostics-only channel: 0 routing metric buckets, 2 completed diagnostic steps in last 1h/24h.
	diagCh := model.Channel{
		Id:     63,
		Name:   "Diagnostics Fallback Channel",
		Type:   constant.ChannelTypeAnthropic,
		Key:    "sk-diag",
		Status: common.ChannelStatusEnabled,
		Group:  "default",
		Models: "claude-diag-model",
	}

	// 4) Zero-sample channel: neither routing buckets nor diagnostics -> must preserve nil/null!
	zeroCh := model.Channel{
		Id:     64,
		Name:   "Fresh Zero Sample Channel",
		Type:   constant.ChannelTypeOpenAI,
		Key:    "sk-zero",
		Status: common.ChannelStatusEnabled,
		Group:  "default",
		Models: "fresh-zero-model",
	}

	require.NoError(t, db.Create(&[]model.Channel{chMultiOp, pluginCh, diagCh, zeroCh}).Error)
	require.NoError(t, db.Create(&[]model.Ability{
		{Group: "default", Model: "gpt-4o", ChannelId: 61, Enabled: true},
		{Group: "default", Model: "kling-v2", ChannelId: 62, Enabled: true},
		{Group: "default", Model: "claude-diag-model", ChannelId: 63, Enabled: true},
		{Group: "default", Model: "fresh-zero-model", ChannelId: 64, Enabled: true},
	}).Error)

	store := model.RoutingMetricsStore{DB: db}
	obsTime := now.Add(-5 * time.Minute).Truncate(time.Minute)

	keyChat := model.RoutingMetricKey{
		ClientModel:   "gpt-4o",
		BusinessGroup: "default",
		ProtocolClass: "stream",
		ProviderKey:   "builtin:1:v1",
		OperationKey:  "chat",
	}
	applied, err := store.UpsertSnapshot(model.RoutingMetricBucket{
		RoutingMetricKey:  keyChat,
		Stage:             model.RoutingStageAttempt,
		NodeBootID:        "test-node-1",
		ChannelID:         61,
		Minute:            obsTime.Unix(),
		Revision:          1,
		Eligible:          100,
		Success:           90,
		Failure:           10,
		Sent:              100,
		SpeedSamples:      20,
		SpeedTotalMS:      4000.0, // 20 * 200ms
		LastObservationAt: obsTime.Unix(),
	}, now)
	require.NoError(t, err)
	require.True(t, applied)

	keyResponses := model.RoutingMetricKey{
		ClientModel:   "gpt-4o",
		BusinessGroup: "default",
		ProtocolClass: "sync",
		ProviderKey:   "builtin:1:v1",
		OperationKey:  "responses",
	}
	applied, err = store.UpsertSnapshot(model.RoutingMetricBucket{
		RoutingMetricKey:  keyResponses,
		Stage:             model.RoutingStageAttempt,
		NodeBootID:        "test-node-1",
		ChannelID:         61,
		Minute:            obsTime.Unix(),
		Revision:          1,
		Eligible:          100,
		Success:           50,
		Failure:           50,
		Sent:              100,
		SpeedSamples:      5,
		SpeedTotalMS:      6000.0, // 5 * 1200ms
		LastObservationAt: obsTime.Unix(),
	}, now)
	require.NoError(t, err)
	require.True(t, applied)

	// Record async task-plugin terminal observations under plugin:kling:v1 with native operation.
	keyPlugin := model.RoutingMetricKey{
		ClientModel:   "kling-v2",
		BusinessGroup: "default",
		ProtocolClass: "async",
		ProviderKey:   "plugin:kling:v1",
		OperationKey:  "native:text2video",
	}
	applied, err = store.UpsertSnapshot(model.RoutingMetricBucket{
		RoutingMetricKey:  keyPlugin,
		Stage:             model.RoutingStageTaskTerminal,
		NodeBootID:        "test-node-1",
		ChannelID:         62,
		Minute:            obsTime.Unix(),
		Revision:          1,
		Eligible:          20,
		Success:           19,
		Failure:           1,
		Sent:              20,
		SpeedSamples:      8,
		SpeedTotalMS:      120000.0, // 8 * 15000ms
		LastObservationAt: obsTime.Unix(),
	}, now)
	require.NoError(t, err)
	require.True(t, applied)

	// Record modeldiagnostics completed & failed steps for claude-diag-model on channel 63.
	runTS := obsTime.Unix()
	require.NoError(t, db.Create(&model.DiagnosticRun{
		ID:            "diag_run_1",
		UserID:        user.Id,
		SubmissionKey: "sub_1",
		ModelName:     "claude-diag-model",
		GroupName:     "default",
		Kind:          "connection",
		State:         "completed",
		CompletedAt:   runTS,
		UpdatedAt:     runTS,
	}).Error)
	require.NoError(t, db.Create(&[]model.DiagnosticStep{
		{
			ID:         "diag_step_1",
			RunID:      "diag_run_1",
			Ordinal:    0,
			RequestID:  "diag_req_1",
			State:      "completed",
			Complete:   true,
			ChannelID:  63,
			DurationMS: 820,
			UpdatedAt:  runTS,
		},
		{
			ID:         "diag_step_2",
			RunID:      "diag_run_1",
			Ordinal:    1,
			RequestID:  "diag_req_2",
			State:      "failed",
			Complete:   false,
			ErrorCode:  "upstream_timeout",
			ChannelID:  63,
			DurationMS: 0,
			UpdatedAt:  runTS - 60,
		},
	}).Error)

	// Verify multi-(proto, op) weighted folding on channel 61.
	viewMulti, err := GetModelRoutingView(context.Background(), db, user.Id, "gpt-4o")
	require.NoError(t, err)
	require.Len(t, viewMulti.Channels, 1)
	assert.Equal(t, int64(200), viewMulti.Channels[0].Samples24h)
	require.NotNil(t, viewMulti.Channels[0].SuccessRate)
	assert.InDelta(t, 70.0, *viewMulti.Channels[0].SuccessRate, 0.01)
	assert.Equal(t, int64(25), viewMulti.Channels[0].ResponseSamples1h)
	require.NotNil(t, viewMulti.Channels[0].LatencyMS)
	assert.InDelta(t, 400.0, *viewMulti.Channels[0].LatencyMS, 0.01)

	// Verify plugin:<key>:v1 lookup on channel 62.
	viewPlugin, err := GetModelRoutingView(context.Background(), db, user.Id, "kling-v2")
	require.NoError(t, err)
	require.Len(t, viewPlugin.Channels, 1)
	assert.Equal(t, int64(20), viewPlugin.Channels[0].Samples24h)
	require.NotNil(t, viewPlugin.Channels[0].SuccessRate)
	assert.InDelta(t, 95.0, *viewPlugin.Channels[0].SuccessRate, 0.01)
	assert.Equal(t, "task_terminal", viewPlugin.Channels[0].ResponseKind)
	require.NotNil(t, viewPlugin.Channels[0].LatencyMS)
	assert.InDelta(t, 15000.0, *viewPlugin.Channels[0].LatencyMS, 0.01)

	// Verify modeldiagnostics fallback on channel 63 (1 passed + 1 failed = 50% success, 820ms latency, latest passed).
	viewDiag, err := GetModelRoutingView(context.Background(), db, user.Id, "claude-diag-model")
	require.NoError(t, err)
	require.Len(t, viewDiag.Channels, 1)
	assert.Equal(t, "passed", viewDiag.Channels[0].DiagnosticStatus)
	assert.Equal(t, int64(2), viewDiag.Channels[0].Samples24h)
	require.NotNil(t, viewDiag.Channels[0].SuccessRate)
	assert.InDelta(t, 50.0, *viewDiag.Channels[0].SuccessRate, 0.01)
	require.NotNil(t, viewDiag.Channels[0].LatencyMS)
	assert.InDelta(t, 820.0, *viewDiag.Channels[0].LatencyMS, 0.01)

	// Verify 0-sample nil preservation on channel 64 and model catalog, AND verify O(1) SQL query count (no synthetic-key amplification).
	var zeroQueryCount int
	var multiQueryCount int
	countingZero := false
	countingMulti := false
	require.NoError(t, db.Callback().Query().Before("gorm:query").Register("test:count_obs_queries", func(_ *gorm.DB) {
		if countingZero {
			zeroQueryCount++
		}
		if countingMulti {
			multiQueryCount++
		}
	}))
	t.Cleanup(func() {
		_ = db.Callback().Query().Remove("test:count_obs_queries")
	})

	countingZero = true
	zeroObs := computeChannelObservations(db, "fresh-zero-model", "default", &zeroCh, now)
	countingZero = false
	assert.Nil(t, zeroObs.successPct)
	assert.Nil(t, zeroObs.latencyMS)
	assert.LessOrEqual(t, zeroQueryCount, 5, "0-sample channel observation must run in O(1) queries, got %d", zeroQueryCount)

	countingMulti = true
	multiObs := computeChannelObservations(db, "gpt-4o", "default", &chMultiOp, now)
	countingMulti = false
	require.NotNil(t, multiObs.successPct)
	assert.InDelta(t, 70.0, *multiObs.successPct, 0.01)
	assert.LessOrEqual(t, multiQueryCount, 15, "2-op channel observation must only fold discovered dimensions, got %d queries", multiQueryCount)

	viewZero, err := GetModelRoutingView(context.Background(), db, user.Id, "fresh-zero-model")
	require.NoError(t, err)
	require.Len(t, viewZero.Channels, 1)
	assert.Nil(t, viewZero.Channels[0].SuccessRate)
	assert.Nil(t, viewZero.Channels[0].LatencyMS)
	assert.Empty(t, viewZero.Channels[0].DiagnosticStatus)

	catalogItems, _, err := ListPermittedWorkspaceModels(context.Background(), db, user.Id)
	require.NoError(t, err)
	catByName := map[string]WorkspaceModelItem{}
	for _, item := range catalogItems {
		catByName[item.ModelName] = item
	}
	require.NotNil(t, catByName["kling-v2"].SuccessRate)
	assert.InDelta(t, 95.0, *catByName["kling-v2"].SuccessRate, 0.01)
	require.NotNil(t, catByName["claude-diag-model"].SuccessRate)
	assert.InDelta(t, 50.0, *catByName["claude-diag-model"].SuccessRate, 0.01)
	assert.Nil(t, catByName["fresh-zero-model"].SuccessRate)
	assert.Nil(t, catByName["fresh-zero-model"].LatencyMS)
}

func TestGetModelRoutingViewMultiGroupStrategies(t *testing.T) {
	db := setupWorkspaceTestEnv(t)

	origUsable := setting.UserUsableGroups2JSONString()
	origGroupRatios := ratio_setting.GroupRatio2JSONString()
	require.NoError(t, setting.UpdateUserUsableGroupsByJSONString(`{"default":"Default","g_cheap":"Cheap","g_fast":"Fast","g_reliable":"Reliable"}`))
	require.NoError(t, ratio_setting.UpdateGroupRatioByJSONString(`{"default":1,"g_cheap":0.4,"g_fast":1.0,"g_reliable":4.0}`))
	t.Cleanup(func() {
		_ = setting.UpdateUserUsableGroupsByJSONString(origUsable)
		_ = ratio_setting.UpdateGroupRatioByJSONString(origGroupRatios)
		model.InvalidatePricingCache()
	})

	user := model.User{
		Id:       701,
		Username: "multi_group_user",
		AffCode:  "aff701",
		Group:    "default",
		Status:   common.UserStatusEnabled,
		Role:     common.RoleCommonUser,
	}
	require.NoError(t, db.Create(&user).Error)

	channels := []model.Channel{
		{Id: 701, Name: "Cheap Slow Channel", Type: constant.ChannelTypeOpenAI, Key: "sk-701", Status: common.ChannelStatusEnabled, Group: "g_cheap", Models: "gpt-4o"},
		{Id: 702, Name: "Fast Balanced Channel", Type: constant.ChannelTypeOpenAI, Key: "sk-702", Status: common.ChannelStatusEnabled, Group: "g_fast", Models: "gpt-4o"},
		{Id: 703, Name: "Reliable Expensive Channel", Type: constant.ChannelTypeOpenAI, Key: "sk-703", Status: common.ChannelStatusEnabled, Group: "g_reliable", Models: "gpt-4o"},
	}
	require.NoError(t, db.Create(&channels).Error)
	require.NoError(t, db.Create(&[]model.Ability{
		{Group: "g_cheap", Model: "gpt-4o", ChannelId: 701, Enabled: true},
		{Group: "g_fast", Model: "gpt-4o", ChannelId: 702, Enabled: true},
		{Group: "g_reliable", Model: "gpt-4o", ChannelId: 703, Enabled: true},
	}).Error)

	model.InitChannelCache()
	model.InvalidatePricingCache()

	now := time.Now().UTC().Truncate(time.Minute)
	obsTime := now.Add(-3 * time.Minute).Truncate(time.Minute)
	store := model.RoutingMetricsStore{DB: db}

	// Seed real fresh observations (>=20 eligible, >=5 speed samples) so smartrouting.Rank evaluates
	// real reliability & speed without cold-start / insufficient-sample fallback:
	// - g_cheap    (701): cost 0.4, 70% success, 1800ms -> wins price
	// - g_fast     (702): cost 1.0, 95% success,  100ms -> wins speed & balanced (score ~0.947 vs 0.647 / 0.591)
	// - g_reliable (703): cost 4.0, 99% success, 1500ms -> wins success
	seedBucket := func(group string, chID int, eligible, success, speedSamples int64, avgMS float64) {
		key := model.RoutingMetricKey{
			ClientModel:   "gpt-4o",
			BusinessGroup: group,
			ProtocolClass: "stream",
			ProviderKey:   "builtin:1:v1",
			OperationKey:  "chat",
		}
		applied, err := store.UpsertSnapshot(model.RoutingMetricBucket{
			RoutingMetricKey:  key,
			Stage:             model.RoutingStageAttempt,
			NodeBootID:        "node-mg-1",
			ChannelID:         chID,
			Minute:            obsTime.Unix(),
			Revision:          1,
			Eligible:          eligible,
			Success:           success,
			Failure:           eligible - success,
			Sent:              eligible,
			SpeedSamples:      speedSamples,
			SpeedTotalMS:      float64(speedSamples) * avgMS,
			LastObservationAt: obsTime.Unix(),
		}, now)
		require.NoError(t, err)
		require.True(t, applied)
	}
	seedBucket("g_cheap", 701, 100, 70, 20, 1800.0)
	seedBucket("g_fast", 702, 100, 95, 20, 100.0)
	seedBucket("g_reliable", 703, 100, 99, 20, 1500.0)

	cases := []struct {
		strategy   string
		wantIDs    []int
		wantGroups []string
	}{
		{
			strategy:   "price",
			wantIDs:    []int{701, 702, 703},
			wantGroups: []string{"g_cheap", "g_fast", "g_reliable"},
		},
		{
			strategy:   "speed",
			wantIDs:    []int{702, 703, 701},
			wantGroups: []string{"g_fast", "g_reliable", "g_cheap"},
		},
		{
			strategy:   "success",
			wantIDs:    []int{703, 702, 701},
			wantGroups: []string{"g_reliable", "g_fast", "g_cheap"},
		},
		{
			strategy:   "balanced",
			wantIDs:    []int{702, 701, 703},
			wantGroups: []string{"g_fast", "g_cheap", "g_reliable"},
		},
	}

	for _, tc := range cases {
		t.Run("strategy_"+tc.strategy, func(t *testing.T) {
			view, err := SaveModelRoutingPreferences(context.Background(), db, user.Id, SaveRoutingInput{
				Model:                   "gpt-4o",
				Strategy:                tc.strategy,
				ParticipatingChannelIDs: []int{701, 702, 703},
				HasParticipatingList:    true,
			})
			require.NoError(t, err)
			require.Equal(t, tc.strategy, view.Strategy)
			require.Len(t, view.Channels, 3)
			require.NotNil(t, view.EffectiveFirstChannel)

			gotIDs := []int{view.Channels[0].ID, view.Channels[1].ID, view.Channels[2].ID}
			gotGroups := []string{view.Channels[0].Group, view.Channels[1].Group, view.Channels[2].Group}
			assert.Equal(t, tc.wantIDs, gotIDs, "strategy %s channel order mismatch", tc.strategy)
			assert.Equal(t, tc.wantGroups, gotGroups, "strategy %s group order mismatch", tc.strategy)
			assert.Equal(t, []int{1, 2, 3}, []int{view.Channels[0].PriorityRank, view.Channels[1].PriorityRank, view.Channels[2].PriorityRank})
			assert.Equal(t, view.Channels[0].ID, view.EffectiveFirstChannel.ID, "EffectiveFirstChannel must match Channels[0]")
			assert.Equal(t, 1, view.EffectiveFirstChannel.PriorityRank)

			resolved, err := ResolveUserModelRouting(context.Background(), db, user.Id, "gpt-4o")
			require.NoError(t, err)
			assert.Equal(t, tc.wantGroups, resolved.OrderedCandidateGroups)
		})
	}

	// Verify manual channel lock places the locked channel first with PriorityRank == 1 and synced EffectiveFirstChannel.
	lockedID := 703
	manualView, err := SaveModelRoutingPreferences(context.Background(), db, user.Id, SaveRoutingInput{
		Model:                   "gpt-4o",
		Strategy:                "manual",
		ManualChannelID:         &lockedID,
		ParticipatingChannelIDs: []int{701, 702, 703},
		HasParticipatingList:    true,
	})
	require.NoError(t, err)
	require.Equal(t, "manual", manualView.Strategy)
	require.NotNil(t, manualView.EffectiveFirstChannel)
	require.Len(t, manualView.Channels, 3)
	assert.Equal(t, 703, manualView.Channels[0].ID)
	assert.Equal(t, 703, manualView.EffectiveFirstChannel.ID)
	assert.Equal(t, 1, manualView.Channels[0].PriorityRank)
	assert.Equal(t, 1, manualView.EffectiveFirstChannel.PriorityRank)
}

func TestListPermittedWorkspaceModelsHidesDeepSeekToolRoutingModels(t *testing.T) {
	db := setupWorkspaceTestEnv(t)

	user := model.User{
		Id:       709,
		Username: "ds_tools_catalog_user",
		Role:     common.RoleCommonUser,
		Status:   common.UserStatusEnabled,
		Group:    "default",
	}
	require.NoError(t, db.Create(&user).Error)

	ch := model.Channel{
		Id:     709,
		Name:   "DeepSeek Official",
		Type:   constant.ChannelTypeDeepSeek,
		Status: common.ChannelStatusEnabled,
		Group:  "default",
		Models: "deepseek-flash,deepseek-v4-pro," + constant.DeepSeekSearchModel + "," + constant.DeepSeekFetchModel,
	}
	require.NoError(t, db.Create(&ch).Error)
	require.NoError(t, ch.AddAbilities(db))

	items, _, err := ListPermittedWorkspaceModels(context.Background(), db, user.Id)
	require.NoError(t, err)
	names := make([]string, 0, len(items))
	for _, it := range items {
		names = append(names, it.ModelName)
	}
	assert.Contains(t, names, "deepseek-flash")
	assert.Contains(t, names, "deepseek-v4-pro")
	assert.NotContains(t, names, constant.DeepSeekSearchModel)
	assert.NotContains(t, names, constant.DeepSeekFetchModel)
}

func TestAdminRelayDefaultsCRUDAndValidation(t *testing.T) {
	db := setupWorkspaceTestEnv(t)

	// Default value is 2 retries and InjectModelIdentity=true when unset.
	def, err := LoadChatRelayDefaults(db)
	require.NoError(t, err)
	assert.Equal(t, DefaultWorkspaceFailoverRetries, def.DefaultFailoverRetries)
	assert.True(t, def.ShouldInjectModelIdentity())

	// Out-of-range values rejected.
	require.Error(t, SaveChatRelayDefaults(db, ChatRelayDefaults{DefaultFailoverRetries: -1}))
	require.Error(t, SaveChatRelayDefaults(db, ChatRelayDefaults{DefaultFailoverRetries: 6}))

	// Valid updates persisted and reloaded across restarts.
	require.NoError(t, SaveChatRelayDefaults(db, ChatRelayDefaults{DefaultFailoverRetries: 0}))
	loaded0, err := LoadChatRelayDefaults(db)
	require.NoError(t, err)
	assert.Equal(t, 0, loaded0.DefaultFailoverRetries)
	assert.True(t, loaded0.ShouldInjectModelIdentity())

	require.NoError(t, SaveChatRelayDefaults(db, ChatRelayDefaults{
		DefaultFailoverRetries: 4,
		InjectModelIdentity:    boolPtr(false),
	}))
	loaded4, err := LoadChatRelayDefaults(db)
	require.NoError(t, err)
	assert.Equal(t, 4, loaded4.DefaultFailoverRetries)
	assert.False(t, loaded4.ShouldInjectModelIdentity())

	// Legacy JSON row without inject_model_identity field must still default to enabled (true).
	require.NoError(t, db.Model(&WorkspaceSetting{}).
		Where("setting_key = ?", SettingKeyChatRelayDefaults).
		Update("value_json", `{"default_failover_retries":3}`).Error)
	loadedLegacy, err := LoadChatRelayDefaults(db)
	require.NoError(t, err)
	assert.Equal(t, 3, loadedLegacy.DefaultFailoverRetries)
	assert.True(t, loadedLegacy.ShouldInjectModelIdentity())

	// Runtime identity prompt formatting and idempotent prepend.
	idPrompt := BuildRuntimeIdentityPrompt(WorkspaceModelItem{
		ModelName:   "deepseek-r1",
		DisplayName: "DeepSeek R1",
		Vendor:      "DeepSeek",
	}, time.Date(2026, 12, 1, 16, 30, 0, 0, time.UTC))
	assert.Contains(t, idPrompt, RuntimeIdentityPrefix)
	assert.Contains(t, idPrompt, `"DeepSeek R1"`)
	assert.Contains(t, idPrompt, `model_id: "deepseek-r1"`)
	assert.Contains(t, idPrompt, `provider: "DeepSeek"`)
	assert.Contains(t, idPrompt, "Current date: 2026-12-01.")
	combined := PrependRuntimeIdentity("You are a lawyer.", idPrompt)
	assert.True(t, strings.HasPrefix(combined, RuntimeIdentityPrefix))
	assert.True(t, strings.HasSuffix(combined, "You are a lawyer."))
	assert.Equal(t, combined, PrependRuntimeIdentity(combined, idPrompt))

	// Usage SSE payload includes cache read/write tokens and relay protocol when present.
	msg := &WorkspaceMessage{
		ID:               "msg_cache_1",
		PromptTokens:     200,
		CompletionTokens: 50,
		TotalTokens:      250,
		Meta: JSONAnyMap{
			"cache_read_tokens":     1800,
			"cache_creation_tokens": 500,
			"relay_protocol":        ChatProtocolClaudeMessages,
		},
	}
	payload := buildUsageSSEPayload(msg)
	assert.Equal(t, 1800, payload["cache_read_tokens"])
	assert.Equal(t, 500, payload["cache_creation_tokens"])
	assert.Equal(t, ChatProtocolClaudeMessages, payload["relay_protocol"])
}

func TestCatalogAssetUploadCrossUserAccessAndPrivacyIsolation(t *testing.T) {
	db := setupWorkspaceTestEnv(t)
	owner := model.User{Id: 801, Username: "owner801", AffCode: "aff801", Group: "default", Status: common.UserStatusEnabled, Role: common.RoleCommonUser}
	other := model.User{Id: 802, Username: "other802", AffCode: "aff802", Group: "default", Status: common.UserStatusEnabled, Role: common.RoleCommonUser}
	admin := model.User{Id: 803, Username: "admin803", AffCode: "aff803", Group: "default", Status: common.UserStatusEnabled, Role: common.RoleAdminUser}
	require.NoError(t, db.Create(&[]model.User{owner, other, admin}).Error)

	ownerEngine := newTestWorkspaceEngine(owner.Id, owner.Role)
	otherEngine := newTestWorkspaceEngine(other.Id, other.Role)
	adminEngine := newTestWorkspaceEngine(admin.Id, admin.Role)

	uploadFile := func(engine *gin.Engine, endpoint, filename string, payload []byte, purpose string) *httptest.ResponseRecorder {
		var buf bytes.Buffer
		w := multipart.NewWriter(&buf)
		if purpose != "" {
			require.NoError(t, w.WriteField("purpose", purpose))
		}
		part, err := w.CreateFormFile("file", filename)
		require.NoError(t, err)
		_, err = part.Write(payload)
		require.NoError(t, err)
		require.NoError(t, w.Close())

		req := httptest.NewRequest(http.MethodPost, endpoint, &buf)
		req.Header.Set("Content-Type", w.FormDataContentType())
		rec := httptest.NewRecorder()
		engine.ServeHTTP(rec, req)
		return rec
	}

	pngBytes := makeValidPNGBytes(t)

	// 1. Admin uploads catalog asset -> canonical URL + signed preview_url, readable by any logged-in workspace user with nosniff.
	adminUpRec := uploadFile(adminEngine, "/api/mowan/admin/workspace/uploads/asset", "cover.png", pngBytes, "")
	require.Equal(t, http.StatusOK, adminUpRec.Code, adminUpRec.Body.String())
	var upResp struct {
		Success bool `json:"success"`
		Data    struct {
			ID         string `json:"id"`
			URL        string `json:"url"`
			PreviewURL string `json:"preview_url"`
			MimeType   string `json:"mime_type"`
		} `json:"data"`
	}
	require.NoError(t, common.Unmarshal(adminUpRec.Body.Bytes(), &upResp))
	require.True(t, upResp.Success)
	assert.Equal(t, "/api/mowan/workspace/uploads/"+upResp.Data.ID, upResp.Data.URL)
	assert.Contains(t, upResp.Data.PreviewURL, "/api/mowan/workspace/uploads/"+upResp.Data.ID)
	assert.Equal(t, "image/png", upResp.Data.MimeType)

	otherGetCatalog := performJSONRequest(t, otherEngine, http.MethodGet, upResp.Data.URL, nil)
	assert.Equal(t, http.StatusOK, otherGetCatalog.Code)
	assert.Equal(t, "nosniff", otherGetCatalog.Header().Get("X-Content-Type-Options"))
	assert.Equal(t, pngBytes, otherGetCatalog.Body.Bytes())

	// 2. Disguised SVG & HTML payloads are strictly rejected on catalog-asset endpoint.
	svgRec := uploadFile(ownerEngine, "/api/mowan/workspace/uploads/catalog-asset", "evil.svg", []byte(`<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>`), "")
	assert.Equal(t, http.StatusBadRequest, svgRec.Code)
	htmlRec := uploadFile(ownerEngine, "/api/mowan/workspace/uploads/catalog-asset", "fake.png", []byte(`<html><script>alert(1)</script></html>`), "")
	assert.Equal(t, http.StatusBadRequest, htmlRec.Code)

	// 3. Private evidence upload remains strictly isolated from other non-admin users.
	evRec := uploadFile(ownerEngine, "/api/mowan/workspace/uploads/evidence", "proof.png", pngBytes, "evidence")
	require.Equal(t, http.StatusOK, evRec.Code)
	var evResp struct {
		Data struct {
			ID string `json:"id"`
		} `json:"data"`
	}
	require.NoError(t, common.Unmarshal(evRec.Body.Bytes(), &evResp))
	otherGetEv := performJSONRequest(t, otherEngine, http.MethodGet, "/api/mowan/workspace/uploads/"+evResp.Data.ID, nil)
	assert.Equal(t, http.StatusForbidden, otherGetEv.Code)

	// 4. NormalizeCatalogAssetURL strips HMAC query strings and blocks dangerous schemes.
	assert.Equal(t, "/api/mowan/workspace/uploads/abc123", NormalizeCatalogAssetURL("/api/mowan/workspace/uploads/abc123?uid=1&exp=999&sig=deadbeef", 512))
	assert.Empty(t, NormalizeCatalogAssetURL("javascript:alert(1)", 512))
	assert.Empty(t, NormalizeCatalogAssetURL("data:image/svg+xml;base64,PHN2Zz4=", 512))
}

func TestWorkspaceDisabledModelsCRUDMatchingAndEnforcement(t *testing.T) {
	db := setupWorkspaceTestEnv(t)

	// 1. Pattern matching & normalization edge cases
	assert.True(t, MatchDisabledModelPattern("gpt-3.5-turbo", "GPT-3.5-TURBO"))
	assert.False(t, MatchDisabledModelPattern("gpt-3.5-turbo", "gpt-3.5-turbo-16k"))
	assert.True(t, MatchDisabledModelPattern("text-embedding-*", "text-embedding-3-small"))
	assert.True(t, MatchDisabledModelPattern("*-rerank", "bge-rerank"))
	assert.False(t, MatchDisabledModelPattern("*-rerank", "bge-rerank-v2"))
	assert.True(t, MatchDisabledModelPattern("*embed*", "bge-m3-embed-v1"))
	assert.True(t, MatchDisabledModelPattern("a*b*c", "axxxbyyyc"))
	assert.False(t, MatchDisabledModelPattern("a*b*c", "axxxbyyy"))
	assert.False(t, MatchDisabledModelPattern("", "gpt-4o"))

	normalized, err := NormalizeDisabledModelPatterns([]string{
		"  GPT-3.5-turbo  ",
		"gpt-3.5-turbo",
		"text-embedding-**",
		"",
		"*-rerank",
	})
	require.NoError(t, err)
	assert.Equal(t, []string{"GPT-3.5-turbo", "text-embedding-*", "*-rerank"}, normalized)

	_, err = NormalizeDisabledModelPatterns([]string{"gpt 4o"})
	require.Error(t, err)
	_, err = NormalizeDisabledModelPatterns([]string{strings.Repeat("a", 192)})
	require.Error(t, err)

	// 2. Seed user, admin, channel with 5 models, and one ModelWorkspaceMeta row
	user := model.User{
		Id:       901,
		Username: "disabled_model_user",
		AffCode:  "aff901",
		Role:     common.RoleCommonUser,
		Status:   common.UserStatusEnabled,
		Group:    "default",
	}
	admin := model.User{
		Id:       902,
		Username: "disabled_model_admin",
		AffCode:  "aff902",
		Role:     common.RoleAdminUser,
		Status:   common.UserStatusEnabled,
		Group:    "default",
	}
	require.NoError(t, db.Create(&[]model.User{user, admin}).Error)

	ch := model.Channel{
		Id:     901,
		Name:   "Multi Model Channel",
		Type:   constant.ChannelTypeOpenAI,
		Status: common.ChannelStatusEnabled,
		Group:  "default",
		Models: "gpt-4o,gpt-3.5-turbo,text-embedding-3-small,bge-rerank,claude-sonnet-4",
	}
	require.NoError(t, db.Create(&ch).Error)
	require.NoError(t, ch.AddAbilities(db))

	meta := ModelWorkspaceMeta{
		ModelName:   "gpt-3.5-turbo",
		Category:    "chat",
		DisplayName: "GPT-3.5",
		Enabled:     true,
	}
	require.NoError(t, db.Create(&meta).Error)

	adminEngine := newTestWorkspaceEngine(admin.Id, admin.Role)
	userEngine := newTestWorkspaceEngine(user.Id, user.Role)

	// 3. Initial GET returns empty list
	getEmptyRec := performJSONRequest(t, adminEngine, http.MethodGet, "/api/mowan/admin/workspace/disabled-models", nil)
	require.Equal(t, http.StatusOK, getEmptyRec.Code)
	var cfgResp struct {
		Success bool                 `json:"success"`
		Data    DisabledModelsConfig `json:"data"`
	}
	require.NoError(t, common.Unmarshal(getEmptyRec.Body.Bytes(), &cfgResp))
	require.True(t, cfgResp.Success)
	assert.Empty(t, cfgResp.Data.Patterns)

	// 4. Invalid whitespace pattern rejected by PUT
	badRec := performJSONRequest(t, adminEngine, http.MethodPut, "/api/mowan/admin/workspace/disabled-models", map[string]any{
		"patterns": []string{"invalid model"},
	})
	assert.Equal(t, http.StatusBadRequest, badRec.Code)

	// 5. Save exact + wildcard disabled list via Admin PUT
	putRec := performJSONRequest(t, adminEngine, http.MethodPut, "/api/mowan/admin/workspace/disabled-models", map[string]any{
		"patterns": []string{"gpt-3.5-turbo", "text-embedding-**", "*-rerank", "GPT-3.5-TURBO"},
	})
	require.Equal(t, http.StatusOK, putRec.Code, putRec.Body.String())
	require.NoError(t, common.Unmarshal(putRec.Body.Bytes(), &cfgResp))
	assert.Equal(t, []string{"gpt-3.5-turbo", "text-embedding-*", "*-rerank"}, cfgResp.Data.Patterns)

	// 6. Workspace catalog (both Go helper and HTTP /models) excludes all disabled models
	items, _, err := ListPermittedWorkspaceModels(context.Background(), db, user.Id)
	require.NoError(t, err)
	names := make([]string, 0, len(items))
	for _, it := range items {
		names = append(names, it.ModelName)
	}
	assert.ElementsMatch(t, []string{"gpt-4o", "claude-sonnet-4"}, names)

	modelsRec := performJSONRequest(t, userEngine, http.MethodGet, "/api/mowan/workspace/models", nil)
	require.Equal(t, http.StatusOK, modelsRec.Code)
	assert.Contains(t, modelsRec.Body.String(), "gpt-4o")
	assert.NotContains(t, modelsRec.Body.String(), "gpt-3.5-turbo")
	assert.NotContains(t, modelsRec.Body.String(), "text-embedding-3-small")
	assert.NotContains(t, modelsRec.Body.String(), "bge-rerank")

	// 7. Direct workspace execution & routing checks reject disabled models while keeping permitted ones working
	_, err = GetPermittedWorkspaceModel(context.Background(), db, user.Id, "gpt-4o")
	require.NoError(t, err)
	for _, blocked := range []string{"gpt-3.5-turbo", "text-embedding-3-small", "bge-rerank"} {
		_, err = GetPermittedWorkspaceModel(context.Background(), db, user.Id, blocked)
		require.Error(t, err, "GetPermittedWorkspaceModel must block %s", blocked)
		_, err = GetModelRoutingView(context.Background(), db, user.Id, blocked)
		require.Error(t, err, "GetModelRoutingView must block %s", blocked)
		_, err = ResolveUserModelRouting(context.Background(), db, user.Id, blocked)
		require.Error(t, err, "ResolveUserModelRouting must block %s", blocked)
		_, err = SaveModelRoutingPreferences(context.Background(), db, user.Id, SaveRoutingInput{
			Model:    blocked,
			Strategy: "balanced",
		})
		require.Error(t, err, "SaveModelRoutingPreferences must block %s", blocked)
	}

	// 8. AdminListModels still shows all 5 configured models, and deleting ModelWorkspaceMeta does NOT clear disabled rules
	adminModelsRec := performJSONRequest(t, adminEngine, http.MethodGet, "/api/mowan/admin/workspace/models", nil)
	require.Equal(t, http.StatusOK, adminModelsRec.Code)
	assert.Contains(t, adminModelsRec.Body.String(), "gpt-3.5-turbo")
	assert.Contains(t, adminModelsRec.Body.String(), "text-embedding-3-small")

	delMetaRec := performJSONRequest(t, adminEngine, http.MethodDelete, fmt.Sprintf("/api/mowan/admin/workspace/models/%d", meta.ID), nil)
	require.Equal(t, http.StatusOK, delMetaRec.Code)
	_, err = GetPermittedWorkspaceModel(context.Background(), db, user.Id, "gpt-3.5-turbo")
	require.Error(t, err, "resetting model metadata must not clear disabled_models rule")

	// 9. Persisted row with one malformed entry must NOT fail-open and drop valid rules
	require.NoError(t, db.Model(&WorkspaceSetting{}).
		Where("setting_key = ?", SettingKeyDisabledModels).
		Update("value_json", `{"patterns":["bad entry","gpt-3.5-turbo","text-embedding-*"]}`).Error)
	sanitizedCfg, err := LoadDisabledModelsConfig(db)
	require.NoError(t, err)
	assert.Equal(t, []string{"gpt-3.5-turbo", "text-embedding-*"}, sanitizedCfg.Patterns)
	assert.Equal(t, []string{"gpt-4o"}, FilterOutDisabledModels(sanitizedCfg.Patterns, []string{"gpt-4o", "gpt-3.5-turbo", "text-embedding-3-small"}))

	// 10. Clearing disabled models immediately restores access
	clearRec := performJSONRequest(t, adminEngine, http.MethodPut, "/api/mowan/admin/workspace/disabled-models", map[string]any{
		"patterns": []string{},
	})
	require.Equal(t, http.StatusOK, clearRec.Code)
	_, err = GetPermittedWorkspaceModel(context.Background(), db, user.Id, "gpt-3.5-turbo")
	require.NoError(t, err)
	_, err = GetPermittedWorkspaceModel(context.Background(), db, user.Id, "text-embedding-3-small")
	require.NoError(t, err)
}
