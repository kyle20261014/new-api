package controller

import (
	"bytes"
	"context"
	"database/sql/driver"
	"math"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"reflect"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/internal/mowan/agentkit"
	"github.com/QuantumNous/new-api/internal/mowan/docproc"
	"github.com/QuantumNous/new-api/internal/mowan/mediaworker"
	"github.com/QuantumNous/new-api/internal/mowan/studios"
	"github.com/QuantumNous/new-api/internal/mowan/workspace"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/types"
	"github.com/gin-gonic/gin"
	"github.com/glebarez/sqlite"
	"github.com/shopspring/decimal"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/driver/mysql"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
	gormlogger "gorm.io/gorm/logger"
)

func openA20SQLiteDB(t *testing.T, name string) *gorm.DB {
	t.Helper()
	dbPath := filepath.Join(t.TempDir(), name+".db")
	db, err := gorm.Open(sqlite.Open(dbPath), &gorm.Config{
		Logger: gormlogger.Default.LogMode(gormlogger.Silent),
	})
	require.NoError(t, err)
	sqlDB, err := db.DB()
	require.NoError(t, err)
	sqlDB.SetMaxOpenConns(1)
	t.Cleanup(func() {
		_ = sqlDB.Close()
	})
	return db
}

// TestWorkspaceIntegrationA20_CrossChildAssetMediaDocProcWiring verifies parent-level
// cross-child integration wiring between:
//   - mediaworker (SaveToAssetLibraryFunc & ResolveAssetPathFunc) <-> workspace assets/BlobStore
//   - docproc (SaveAssetFunc) <-> workspace assets/BlobStore
//   - Owner isolation (cross-user access blocked) & managed temp staging cleanup.
func TestWorkspaceIntegrationA20_CrossChildAssetMediaDocProcWiring(t *testing.T) {
	ctx := context.Background()
	db := openA20SQLiteDB(t, "a20_cross_child_wiring")
	require.NoError(t, workspace.Migrate(db))

	blobDir := filepath.Join(t.TempDir(), "blobs")
	blobStore, err := workspace.NewLocalFSBlobStore(blobDir)
	require.NoError(t, err)

	workerRoot := filepath.Join(t.TempDir(), "media-worker")
	worker := mediaworker.NewWorker(workerRoot, 2, 30*time.Second)
	engine := docproc.NewHybridEngine(nil, nil)

	WireWorkspaceIntegrations(
		func() *gorm.DB { return db },
		func() workspace.BlobStore { return blobStore },
		worker,
		engine,
	)

	const ownerID = 101
	const otherUserID = 202
	pngBytes := makeTestPNGBytes(t)

	// 1. MediaWorker -> Workspace Asset Library persistence (SaveToAssetLibraryFunc)
	jobID := "mjob_a20_save_01"
	outDir := filepath.Join(workerRoot, "101", jobID, "outputs")
	require.NoError(t, os.MkdirAll(outDir, 0o700))
	outFile := filepath.Join(outDir, "flipped.png")
	require.NoError(t, os.WriteFile(outFile, pngBytes, 0o600))

	relOut, err := filepath.Rel(workerRoot, outFile)
	require.NoError(t, err)
	now := time.Now().Unix()
	job := &mediaworker.MediaJob{
		ID:              jobID,
		UserID:          ownerID,
		ConversationID:  "conv_a20_1",
		SourceOrigin:    mediaworker.SourceOriginChatGenerated,
		Operation:       "flip",
		Status:          mediaworker.JobStatusSucceeded,
		OutputMime:      "image/png",
		OutputFilename:  "flipped.png",
		OutputSizeBytes: int64(len(pngBytes)),
		OutputPath:      filepath.ToSlash(relOut),
		CreatedAt:       now,
		UpdatedAt:       now,
	}
	require.NoError(t, db.Create(job).Error)

	savedAssetID, savedAssetURL, err := worker.SaveJobToAssets(ctx, db, ownerID, jobID)
	require.NoError(t, err)
	assert.True(t, len(savedAssetID) > 4 && savedAssetID[:4] == "ast_", "must persist real workspace asset ID")
	assert.Equal(t, workspace.AssetContentURL(savedAssetID), savedAssetURL)

	// Repeat call is idempotent and still returns the canonical asset URL.
	repeatID, repeatURL, err := worker.SaveJobToAssets(ctx, db, ownerID, jobID)
	require.NoError(t, err)
	assert.Equal(t, savedAssetID, repeatID)
	assert.Equal(t, savedAssetURL, repeatURL)

	// Verify asset row metadata, 30-day retention, owner isolation, and exact blob bytes.
	assetRec, readBytes, err := workspace.ReadAssetBytes(ctx, db, blobStore, ownerID, savedAssetID, workspace.MaxAssetImageBytes)
	require.NoError(t, err)
	assert.Equal(t, "image", assetRec.Kind)
	assert.Equal(t, "image/png", assetRec.MimeType)
	assert.Equal(t, int64(len(pngBytes)), assetRec.SizeBytes)
	assert.Equal(t, pngBytes, readBytes)
	require.NotNil(t, assetRec.ExpiresAt, "media asset must carry 30-day expiration")
	assert.WithinDuration(t, time.Now().Add(workspace.AssetRetentionDays*24*time.Hour), *assetRec.ExpiresAt, 2*time.Minute)
	assert.Equal(t, "mediaworker", assetRec.Meta["source"])
	assert.Equal(t, jobID, assetRec.Meta["media_job_id"])

	// Cross-user read MUST be blocked.
	_, _, crossReadErr := workspace.ReadAssetBytes(ctx, db, blobStore, otherUserID, savedAssetID, workspace.MaxAssetImageBytes)
	require.Error(t, crossReadErr)

	// 2. MediaWorker ResolveAssetPathFunc: resolves asset:<id>, chat_attachment:<id>, chat_generated:<id>
	//    safely for owner (cleaning up managed _resolved temp files) and blocks cross-user access!
	for _, tc := range []struct {
		name string
		ref  mediaworker.InputRef
	}{
		{
			name: "asset_prefixed",
			ref:  mediaworker.InputRef{Kind: "asset", ID: "asset:" + savedAssetID, FileName: "flipped.png"},
		},
		{
			name: "chat_attachment_bare",
			ref:  mediaworker.InputRef{Kind: "chat_attachment", ID: savedAssetID, FileName: "flipped.png"},
		},
		{
			name: "chat_generated_prefixed",
			ref:  mediaworker.InputRef{Kind: "chat_generated", ID: "chat_generated:" + savedAssetID, FileName: "flipped.png"},
		},
	} {
		t.Run(tc.name, func(t *testing.T) {
			// Cross-user attempt MUST fail at staging before creating any job row!
			_, crossErr := worker.SubmitJob(ctx, db, mediaworker.SubmitJobInput{
				UserID:    otherUserID,
				Operation: "flip",
				Params:    mediaworker.OperationParams{Direction: "horizontal"},
				InputRefs: []mediaworker.InputRef{tc.ref},
				Sync:      true,
			})
			require.Error(t, crossErr)
			assert.Contains(t, crossErr.Error(), "another user")

			// Owner staging resolves owner-verified asset bytes into StorageRoot/_resolved,
			// stages into the job input dir, and deletes the temporary _resolved file immediately!
			subJob, subErr := worker.SubmitJob(ctx, db, mediaworker.SubmitJobInput{
				UserID:    ownerID,
				Operation: "query",
				InputRefs: []mediaworker.InputRef{tc.ref},
				Sync:      true,
			})
			// Staging itself must succeed and create the MediaJob record (even on hosts without ffprobe).
			require.NoError(t, subErr)
			require.NotNil(t, subJob)
			assert.Equal(t, ownerID, subJob.UserID)

			resolvedEntries, rdErr := os.ReadDir(filepath.Join(workerRoot, mediaworker.ManagedResolvedSubdir))
			require.NoError(t, rdErr)
			assert.Empty(t, resolvedEntries, "managed temporary resolved staging file must be cleaned up immediately")
		})
	}

	// 3. DocProc -> Workspace Asset Library persistence (SaveAssetFunc + HTTP HandleGenerate)
	prevDB := model.DB
	prevEngine := docproc.DefaultEngine()
	model.DB = db
	docproc.SetDefaultEngine(engine)
	t.Cleanup(func() {
		model.DB = prevDB
		docproc.SetDefaultEngine(prevEngine)
	})

	gin.SetMode(gin.TestMode)
	r := gin.New()
	r.Use(func(c *gin.Context) {
		c.Set("id", ownerID)
		c.Next()
	})
	r.POST("/api/mowan/workspace/docproc/generate", docproc.HandleGenerate)

	genPayload, err := common.Marshal(docproc.GenerateDocRequest{
		Format: "xlsx",
		Title:  "A20 Integration Report",
		Sheets: []docproc.SpreadsheetSheetSpec{
			{
				Name:    "Summary",
				Headers: []string{"Metric", "Value"},
				Rows:    [][]string{{"Status", "PASS"}, {"Coverage", "A1-A20"}},
			},
		},
		SaveToAssets: true,
	})
	require.NoError(t, err)

	req := httptest.NewRequest(http.MethodPost, "/api/mowan/workspace/docproc/generate", bytes.NewReader(genPayload))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())

	var apiResp struct {
		Success bool `json:"success"`
		Data    struct {
			Filename      string `json:"filename"`
			Format        string `json:"format"`
			SavedAssetID  string `json:"saved_asset_id"`
			SavedAssetURL string `json:"saved_asset_url"`
		} `json:"data"`
	}
	require.NoError(t, common.Unmarshal(rec.Body.Bytes(), &apiResp))
	require.True(t, apiResp.Success)
	require.NotEmpty(t, apiResp.Data.SavedAssetID)
	assert.Equal(t, workspace.AssetContentURL(apiResp.Data.SavedAssetID), apiResp.Data.SavedAssetURL)

	docAsset, docBytes, err := workspace.ReadAssetBytes(ctx, db, blobStore, ownerID, apiResp.Data.SavedAssetID, workspace.MaxAssetDocumentBytes)
	require.NoError(t, err)
	assert.Equal(t, "document", docAsset.Kind)
	assert.Equal(t, ".xlsx", docAsset.FileExt)
	assert.Equal(t, "docproc", docAsset.Meta["source"])
	assert.True(t, bytes.HasPrefix(docBytes, []byte("PK\x03\x04")), "persisted asset must be a real OOXML .xlsx zip archive")
	require.NotNil(t, docAsset.ExpiresAt)

	_, _, crossDocErr := workspace.ReadAssetBytes(ctx, db, blobStore, otherUserID, apiResp.Data.SavedAssetID, workspace.MaxAssetDocumentBytes)
	require.Error(t, crossDocErr)
}

// TestWorkspaceIntegrationA20_AllChildrenMigrationIdempotencyAnd3DBPortability verifies:
//   - 3 consecutive runs of workspace.Migrate(db) execute cleanly across ALL 5 children (29 tables) with zero duplicate seeds
//   - Every custom JSON driver.Valuer across workspace/studios/agentkit returns string (never []byte) for PG simple protocol
//   - PostgreSQL & MySQL GORM DryRun queries contain zero dialect-incompatible backtick SQL.
func TestWorkspaceIntegrationA20_AllChildrenMigrationIdempotencyAnd3DBPortability(t *testing.T) {
	// 1. Repeat-startup migration idempotency (3 consecutive runs) across ALL 5 children
	db := openA20SQLiteDB(t, "a20_repeat_migrate")
	for run := 1; run <= 3; run++ {
		require.NoError(t, workspace.Migrate(db), "workspace.Migrate run #%d must succeed idempotently", run)
	}

	expectedTables := []string{
		// workspace-foundation (10)
		"mowan_user_prefs",
		"mowan_model_workspace_meta",
		"mowan_workspace_settings",
		"mowan_help_articles",
		"mowan_site_messages",
		"mowan_site_message_states",
		"mowan_complaints",
		"mowan_feedbacks",
		"mowan_workspace_uploads",
		"mowan_workspace_hidden_works",
		// cloud-chat-and-assets (4)
		"mowan_workspace_assets",
		"mowan_conversations",
		"mowan_messages",
		"mowan_generations",
		// docmedia-sidecar-and-processing (1)
		"mowan_media_jobs",
		// multimodal-studios (4)
		"mowan_studio_tasks",
		"mowan_prompt_experts",
		"mowan_prompt_expert_history",
		"mowan_cloned_voices",
		// chat-agent-enhancements (10)
		"mowan_user_advanced_settings",
		"mowan_memory_chunks",
		"mowan_doc_summary_cache",
		"mowan_user_memories",
		"mowan_memory_tidy_logs",
		"mowan_memory_tidy_snapshots",
		"mowan_skills",
		"mowan_user_skills",
		"mowan_skill_reports",
		"mowan_agent_checkpoints",
	}
	for _, tbl := range expectedTables {
		assert.True(t, db.Migrator().HasTable(tbl), "expected migrated table %s to exist", tbl)
	}

	// Seed counts must remain exact after 3 consecutive startup migrations (zero duplication).
	var helpCount, expertCount, skillCount int64
	require.NoError(t, db.Model(&workspace.HelpArticle{}).Count(&helpCount).Error)
	require.NoError(t, db.Model(&studios.PromptExpert{}).Where("scope = ?", "official").Count(&expertCount).Error)
	require.NoError(t, db.Model(&agentkit.WorkspaceSkill{}).Where("source = ?", "official").Count(&skillCount).Error)
	assert.Equal(t, int64(5), helpCount)
	assert.Equal(t, int64(10), expertCount)
	assert.Equal(t, int64(6), skillCount)

	// 2. Inspect EVERY custom JSON driver.Valuer across workspace, studios, and agentkit -> MUST return string (never []byte)
	valuerCases := []struct {
		name  string
		value driver.Valuer
	}{
		{"JSONStringSlice/nil", workspace.JSONStringSlice(nil)},
		{"JSONStringSlice/populated", workspace.JSONStringSlice{"gpt-4o", "flux-pro"}},
		{"JSONIntSliceMap/nil", workspace.JSONIntSliceMap(nil)},
		{"JSONIntSliceMap/populated", workspace.JSONIntSliceMap{"gpt-4o": {1, 2}}},
		{"JSONIntMap/nil", workspace.JSONIntMap(nil)},
		{"JSONIntMap/populated", workspace.JSONIntMap{"gpt-4o": 11}},
		{"JSONAnyMap/nil", workspace.JSONAnyMap(nil)},
		{"JSONAnyMap/populated", workspace.JSONAnyMap{"source": "a20", "count": 2}},
		{"JSONAssetRefSlice/nil", workspace.JSONAssetRefSlice(nil)},
		{"JSONAssetRefSlice/populated", workspace.JSONAssetRefSlice{{AssetID: "ast_1", Kind: "image", Name: "a.png"}}},
		{"StudioJSONMap/nil", studios.StudioJSONMap(nil)},
		{"StudioJSONMap/populated", studios.StudioJSONMap{"ratio": "16:9", "smart": true}},
	}
	for _, vc := range valuerCases {
		val, err := vc.value.Value()
		require.NoError(t, err, vc.name)
		str, isString := val.(string)
		assert.True(t, isString, "%s Value() must return string (got %T) for PostgreSQL simple-protocol safety", vc.name, val)
		assert.NotEmpty(t, str, vc.name)
	}

	// Verify MediaJob stores JSON fields strictly as plain Go strings (never []byte).
	mediaJobType := reflect.TypeOf(mediaworker.MediaJob{})
	for i := 0; i < mediaJobType.NumField(); i++ {
		f := mediaJobType.Field(i)
		assert.NotEqual(t, reflect.TypeOf([]byte(nil)), f.Type, "MediaJob.%s must not be []byte", f.Name)
	}

	// 3. GORM DryRun checks across PostgreSQL (PreferSimpleProtocol) and MySQL dialects
	pgDB, err := gorm.Open(postgres.New(postgres.Config{
		DSN:                  "host=127.0.0.1 user=test dbname=test",
		PreferSimpleProtocol: true,
	}), &gorm.Config{
		DryRun:               true,
		DisableAutomaticPing: true,
	})
	require.NoError(t, err)

	mysqlDB, err := gorm.Open(mysql.New(mysql.Config{
		DSN:                       "user:pass@tcp(127.0.0.1:3306)/test",
		SkipInitializeWithVersion: true,
	}), &gorm.Config{
		DryRun:               true,
		DisableAutomaticPing: true,
	})
	require.NoError(t, err)

	ctx := context.Background()
	assertDialectQueries := func(dialect string, gdb *gorm.DB) {
		var prefs workspace.UserPrefs
		s1 := gdb.WithContext(ctx).First(&prefs, "user_id = ?", 1).Statement.SQL.String()
		var assets []workspace.WorkspaceAsset
		s2 := gdb.WithContext(ctx).Where("user_id = ? AND kind <> ? AND locked = ?", 1, "text", false).Order("pinned desc, created_at desc").Find(&assets).Statement.SQL.String()
		var jobs []mediaworker.MediaJob
		s3 := gdb.WithContext(ctx).Where("user_id = ? AND status = ?", 1, mediaworker.JobStatusSucceeded).Order("created_at desc, id desc").Find(&jobs).Statement.SQL.String()
		var tasks []studios.StudioTask
		s4 := gdb.WithContext(ctx).Where("user_id = ? AND status IN ?", 1, []string{studios.TaskStatusQueued, studios.TaskStatusRunning}).Find(&tasks).Statement.SQL.String()
		var chunks []agentkit.MemoryChunk
		s5 := gdb.WithContext(ctx).Where("user_id = ? AND conversation_id = ?", 1, "conv_1").Order("chunk_index asc").Find(&chunks).Statement.SQL.String()
		var skills []agentkit.WorkspaceSkill
		s6 := gdb.WithContext(ctx).Where("status = ? AND (source = ? OR author_user_id = ? OR is_public = ?)", "active", "official", 1, true).Find(&skills).Statement.SQL.String()
		var abilities []model.Ability
		s7 := buildEmbeddingAbilityQuery(ctx, gdb, "vip").Find(&abilities).Statement.SQL.String()

		for idx, q := range []string{s1, s2, s3, s4, s5, s6, s7} {
			require.NotEmpty(t, q, "%s query #%d must generate SQL", dialect, idx+1)
			if dialect == "postgres" {
				assert.NotContains(t, q, "`", "PostgreSQL SQL query #%d must NEVER contain MySQL backticks: %s", idx+1, q)
			}
		}
		if dialect == "postgres" {
			assert.Contains(t, s7, `"group" IN`, "PostgreSQL reserved column group must be double-quoted")
		} else {
			assert.Contains(t, s7, "`group` IN", "MySQL reserved column group must be backtick-quoted")
		}
	}
	assertDialectQueries("postgres", pgDB)
	assertDialectQueries("mysql", mysqlDB)
}

// TestWorkspaceIntegrationA20_BillingGateSaturationAndUpperBounds verifies .agents/rules/billing.md
// and A20 invariants across quota math, multiplier maps, studios, mediaworker, and agentkit.
func TestWorkspaceIntegrationA20_BillingGateSaturationAndUpperBounds(t *testing.T) {
	// 1. Checked quota math saturation & audit markers (NEVER produce negative quota on NaN/+Inf/MaxInt64)
	for _, tc := range []struct {
		name     string
		val      float64
		wantKind common.QuotaClampKind
		wantVal  int
	}{
		{"NaN", math.NaN(), common.QuotaClampNaN, 0},
		{"+Inf", math.Inf(1), common.QuotaClampOverflow, common.MaxQuota},
		{"MaxInt64", float64(math.MaxInt64), common.QuotaClampOverflow, common.MaxQuota},
	} {
		qF, clampF := common.QuotaFromFloatChecked(tc.val)
		assert.Equal(t, tc.wantVal, qF, tc.name)
		assert.GreaterOrEqual(t, qF, 0, "quota must never wrap negative for %s", tc.name)
		require.NotNil(t, clampF, tc.name)
		assert.Equal(t, tc.wantKind, clampF.Kind, tc.name)
		assert.Equal(t, tc.wantVal, clampF.AuditMap()["clamped"])

		qR, clampR := common.QuotaRoundChecked(tc.val)
		assert.Equal(t, tc.wantVal, qR, tc.name)
		assert.GreaterOrEqual(t, qR, 0)
		require.NotNil(t, clampR)
		assert.Equal(t, tc.wantKind, clampR.Kind)
	}

	hugeDec := decimal.NewFromInt(math.MaxInt64).Mul(decimal.NewFromInt(1000))
	qD, clampD := common.QuotaFromDecimalChecked(hugeDec)
	assert.Equal(t, common.MaxQuota, qD)
	require.NotNil(t, clampD)
	assert.Equal(t, common.QuotaClampOverflow, clampD.Kind)

	// 2. PriceData.AddOtherRatio rejects non-positive, NaN, and +/-Inf ratios
	pd := &types.PriceData{}
	pd.AddOtherRatio("zero", 0)
	pd.AddOtherRatio("neg", -2.5)
	pd.AddOtherRatio("nan", math.NaN())
	pd.AddOtherRatio("pos_inf", math.Inf(1))
	pd.AddOtherRatio("neg_inf", math.Inf(-1))
	assert.False(t, pd.HasOtherRatio("zero"))
	assert.False(t, pd.HasOtherRatio("neg"))
	assert.False(t, pd.HasOtherRatio("nan"))
	assert.False(t, pd.HasOtherRatio("pos_inf"))
	assert.False(t, pd.HasOtherRatio("neg_inf"))

	// 3. Image Studio upper bounds (count > 50, negative count, NaN/Inf/>3:1 custom ratio)
	_, err := studios.ValidateAndNormalizeImageRequest(&studios.ImageGenerateRequest{
		ModelName: "gpt-image-1",
		Prompt:    "test",
		Count:     51,
	})
	require.Error(t, err)

	_, err = studios.ValidateAndNormalizeImageRequest(&studios.ImageGenerateRequest{
		ModelName: "gpt-image-1",
		Prompt:    "test",
		Count:     -1,
	})
	require.Error(t, err)

	_, err = studios.ValidateAndNormalizeImageRequest(&studios.ImageGenerateRequest{
		ModelName:    "gpt-image-1",
		Prompt:       "test",
		Count:        1,
		AspectRatio:  "custom",
		CustomRatioW: math.NaN(),
		CustomRatioH: 1,
	})
	require.Error(t, err)

	_, err = studios.ValidateAndNormalizeImageRequest(&studios.ImageGenerateRequest{
		ModelName:    "gpt-image-1",
		Prompt:       "test",
		Count:        1,
		AspectRatio:  "custom",
		CustomRatioW: 4,
		CustomRatioH: 1,
	})
	require.Error(t, err)

	// 4. Video Studio duration bounds (duration > 300s, -2, smart cap > 30s, ref media > 300s)
	_, _, err = studios.ValidateVideoRequest(&studios.VideoGenerateRequest{
		ModelName: "sora-2",
		Flow:      "text",
		Prompt:    "test",
		Duration:  301,
	})
	require.Error(t, err)

	_, _, err = studios.ValidateVideoRequest(&studios.VideoGenerateRequest{
		ModelName: "sora-2",
		Flow:      "text",
		Prompt:    "test",
		Duration:  -2,
	})
	require.Error(t, err)

	_, _, err = studios.ValidateSmartDurationInput(-1, 31)
	require.Error(t, err)

	_, _, err = studios.ValidateVideoRequest(&studios.VideoGenerateRequest{
		ModelName: "sora-2",
		Flow:      "reference",
		Prompt:    "test",
		Duration:  5,
		ReferenceAssets: []studios.StudioRefAsset{
			{Slot: "referenceVideo", Kind: "video", DurationSec: 301},
		},
	})
	require.Error(t, err)

	// 5. Smart Duration pre-deduct & settlement saturation audit (never negative, rejects overflow pre-deduct)
	for _, badRate := range []float64{math.NaN(), math.Inf(1), math.Inf(-1), -10} {
		_, preErr := studios.ComputeSmartDurationPreDeduct(badRate, 1.0, 30)
		require.Error(t, preErr)
	}
	satRes, satErr := studios.ComputeSmartDurationPreDeduct(1e15, 1.0, 30)
	require.Error(t, satErr, "saturated oversized pre-deduction must fail cleanly")
	require.NotNil(t, satRes)
	require.NotNil(t, satRes.Clamp, "saturated oversized pre-deduction must surface auditable QuotaClamp")
	assert.Equal(t, common.QuotaClampOverflow, satRes.Clamp.Kind)
	assert.GreaterOrEqual(t, satRes.PreDeductedQuota, int64(0))

	settleRes, settleErr := studios.ComputeSmartDurationSettlement(1_000_000, 1e15, 1.0, 5, 30)
	require.NoError(t, settleErr)
	require.NotNil(t, settleRes.Clamp)
	assert.Equal(t, common.QuotaClampOverflow, settleRes.Clamp.Kind)
	assert.Equal(t, int64(common.MaxQuota), settleRes.SettledQuota)
	assert.GreaterOrEqual(t, settleRes.RefundQuota, int64(0))

	// Voice clone fees reject NaN, +Inf, negative, and >1000 USD
	feeDB := openA20SQLiteDB(t, "a20_fees")
	require.NoError(t, workspace.Migrate(feeDB))
	for _, badFee := range []float64{math.NaN(), math.Inf(1), -0.01, 1000.01} {
		_, fErr := studios.SaveVoiceCloneFeeConfig(feeDB, badFee, 0.5, 7)
		require.Error(t, fErr)
	}

	// 6. MediaWorker duration saturation (NaN, +Inf, negative, >MaxVideoDurationSec, float64 max)
	for _, badDur := range []float64{math.NaN(), math.Inf(1), math.Inf(-1), -1.0, mediaworker.MaxVideoDurationSec + 1, math.MaxFloat64} {
		_, _, _, dErr := mediaworker.SaturateMediaDuration(badDur, mediaworker.MaxVideoDurationSec)
		require.Error(t, dErr)
	}

	// 7. AgentKit token & generation upper-bound clamping (overflows safely clamped to hard ceilings)
	overflowSettings := agentkit.DefaultUserAdvancedSettings(1)
	overflowSettings.MaxSubmitTokens = math.MaxInt
	overflowSettings.TaskTokenBudget = math.MaxInt
	overflowSettings.DocChunkThreshold = math.MaxInt
	overflowSettings.ToolChunkThreshold = math.MaxInt
	overflowSettings.MaxImageGen = math.MaxInt
	overflowSettings.MaxVideoGen = math.MaxInt
	overflowSettings.MaxAudioGen = math.MaxInt
	overflowSettings.MaxToolLoops = math.MaxInt
	require.NoError(t, agentkit.NormalizeAndValidateSettings(&overflowSettings))
	assert.Equal(t, agentkit.MaxTaskBudget, overflowSettings.TaskTokenBudget)
	assert.Equal(t, agentkit.MaxSubmitTokens, overflowSettings.MaxSubmitTokens)
	assert.LessOrEqual(t, overflowSettings.DocChunkThreshold, overflowSettings.MaxSubmitTokens)
	assert.LessOrEqual(t, overflowSettings.ToolChunkThreshold, overflowSettings.MaxSubmitTokens)
	assert.Equal(t, agentkit.MaxImageGen, overflowSettings.MaxImageGen)
	assert.Equal(t, agentkit.MaxVideoGen, overflowSettings.MaxVideoGen)
	assert.Equal(t, agentkit.MaxAudioGen, overflowSettings.MaxAudioGen)
	assert.Equal(t, agentkit.MaxToolLoops, overflowSettings.MaxToolLoops)

	// 8. Cancelled + Pending Refund CAS-race auto-reconciliation via SyncStudioTask
	reconcileDB := openA20SQLiteDB(t, "a20_cancel_reconcile")
	require.NoError(t, workspace.Migrate(reconcileDB))
	cancelledTask := &studios.StudioTask{
		ID:               "svid_a20_cancel_race",
		UserID:           404,
		Category:         "video",
		ModelName:        "sora-2",
		GatewayTaskID:    "gw_cancel_race_1",
		Protocol:         "task_plugin",
		Status:           studios.TaskStatusCancelled,
		PreDeductedQuota: 50_000,
		RefundStatus:     studios.RefundStatusPending,
		CreatedAt:        time.Now().Unix(),
		UpdatedAt:        time.Now().Unix(),
	}
	require.NoError(t, reconcileDB.Create(cancelledTask).Error)

	studios.SetExecutors(studios.ExecutorSet{
		TaskSync: func(_ context.Context, _ int, _, gwID string) (*studios.GatewayTaskSyncResult, error) {
			if gwID != "gw_cancel_race_1" {
				return &studios.GatewayTaskSyncResult{Found: false}, nil
			}
			return &studios.GatewayTaskSyncResult{
				Found:            true,
				Status:           studios.TaskStatusFailed,
				FundingFinalized: true,
				GatewayRefunded:  true,
				RefundedQuota:    50_000,
				UpstreamError:    "Cancelled by user",
			}, nil
		},
	})
	t.Cleanup(func() {
		studios.SetExecutors(studios.ExecutorSet{})
	})

	require.NoError(t, studios.SyncStudioTask(context.Background(), reconcileDB, cancelledTask))
	var reloaded studios.StudioTask
	require.NoError(t, reconcileDB.First(&reloaded, "id = ?", cancelledTask.ID).Error)
	assert.Equal(t, studios.TaskStatusCancelled, reloaded.Status, "cancelled status must be preserved on refund reconciliation")
	assert.Equal(t, studios.RefundStatusRefunded, reloaded.RefundStatus, "pending cancel refund must auto-reconcile to refunded")
	assert.Equal(t, int64(50_000), reloaded.RefundedQuota)
}
