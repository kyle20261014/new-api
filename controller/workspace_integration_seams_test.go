package controller

import (
	"context"
	"encoding/base64"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/internal/mowan/agentkit"
	"github.com/QuantumNous/new-api/internal/mowan/docproc"
	"github.com/QuantumNous/new-api/internal/mowan/mediaworker"
	"github.com/QuantumNous/new-api/internal/mowan/studios"
	"github.com/QuantumNous/new-api/internal/mowan/workspace"
	"github.com/QuantumNous/new-api/model"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/driver/mysql"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
)

// TestWorkspaceIntegrationA20_Seam1_InChatMediaSyncsToStudioTasks verifies that in-chat
// generated image, audio, and async video media tasks persist into `mowan_studio_tasks`
// so Studio TaskPanel (`studios.ListStudioTasks` for scope=current & scope=all) displays them
// and async video tasks preserve GatewayTaskID + Protocol for live progress/refund sync (A16 <-> A12).
func TestWorkspaceIntegrationA20_Seam1_InChatMediaSyncsToStudioTasks(t *testing.T) {
	ctx := context.Background()
	db := openA20SQLiteDB(t, "a20_seam1_chat_studio_sync")
	require.NoError(t, workspace.Migrate(db))

	const userID = 501

	// 1. In-chat image generation sync
	imgItems := []agentkit.MediaGenerationItem{{
		URL:       "/api/mowan/workspace/assets/ast_chat_img_1/content",
		AssetID:   "ast_chat_img_1",
		MimeType:  "image/png",
		Filename:  "chat-image-1.png",
		TaskID:    "chat_img_001",
		Status:    "succeeded",
		ModelName: "gpt-image-1",
	}}
	imgStudioID := syncChatMediaToStudioTask(
		ctx, db,
		agentkit.MediaGenerationRequest{
			UserID:         userID,
			ConversationID: "conv_seam1",
			Kind:           "image",
			ModelName:      "gpt-image-1",
			Prompt:         "Minimalist ceramic vase in studio light",
		},
		"chat_img_001", "openai_images", studios.TaskStatusSucceeded,
		2500, 11, imgItems, map[string]any{"n": 1, "size": "1024x1024"},
	)
	require.NotEmpty(t, imgStudioID)
	assert.True(t, strings.HasPrefix(imgStudioID, "simg_"))
	assert.Equal(t, imgStudioID, imgItems[0].StudioTaskID)

	// 2. In-chat audio generation sync
	audItems := []agentkit.MediaGenerationItem{{
		URL:       "/api/mowan/workspace/assets/ast_chat_aud_1/content",
		AssetID:   "ast_chat_aud_1",
		MimeType:  "audio/mpeg",
		Filename:  "chat-audio.mp3",
		TaskID:    "chat_aud_001",
		Status:    "succeeded",
		ModelName: "tts-1-hd",
	}}
	audStudioID := syncChatMediaToStudioTask(
		ctx, db,
		agentkit.MediaGenerationRequest{
			UserID:         userID,
			ConversationID: "conv_seam1",
			Kind:           "audio",
			ModelName:      "tts-1-hd",
			Prompt:         "Hello from workspace audio.",
		},
		"chat_aud_001", "tts", studios.TaskStatusSucceeded,
		1200, 12, audItems, map[string]any{"voice": "alloy"},
	)
	require.NotEmpty(t, audStudioID)
	assert.True(t, strings.HasPrefix(audStudioID, "saud_"))
	assert.Equal(t, audStudioID, audItems[0].StudioTaskID)

	// 3. In-chat async video generation sync preserving GatewayTaskID & Protocol
	vidItems := []agentkit.MediaGenerationItem{{
		URL:       "",
		MimeType:  "video/mp4",
		Filename:  "chat-video.mp4",
		TaskID:    "gw_video_task_88",
		Status:    "queued",
		ModelName: "sora-2",
	}}
	vidStudioID := syncChatMediaToStudioTask(
		ctx, db,
		agentkit.MediaGenerationRequest{
			UserID:         userID,
			ConversationID: "conv_seam1",
			Kind:           "video",
			ModelName:      "sora-2",
			Prompt:         "Aerial drone flight over misty pine forest",
		},
		"gw_video_task_88", "task_plugin", "queued",
		8000, 13, vidItems, map[string]any{"duration": 5},
	)
	require.NotEmpty(t, vidStudioID)
	assert.True(t, strings.HasPrefix(vidStudioID, "svid_"))
	assert.Equal(t, vidStudioID, vidItems[0].StudioTaskID)

	// Verify scope=current for gpt-image-1 returns the in-chat image task with source=chat metadata
	currentImgTasks, err := studios.ListStudioTasks(ctx, db, userID, studios.TaskListQuery{
		Scope:     "current",
		ModelName: "gpt-image-1",
	})
	require.NoError(t, err)
	require.Len(t, currentImgTasks, 1)
	assert.Equal(t, imgStudioID, currentImgTasks[0].ID)
	assert.Equal(t, "chat", currentImgTasks[0].Params["source"])
	assert.Equal(t, "conv_seam1", currentImgTasks[0].Params["conversation_id"])
	require.Len(t, currentImgTasks[0].Outputs, 1)
	assert.Equal(t, "ast_chat_img_1", currentImgTasks[0].Outputs[0].AssetID)

	// Verify scope=all returns all 3 in-chat media tasks (image + audio + video)
	allTasks, err := studios.ListStudioTasks(ctx, db, userID, studios.TaskListQuery{
		Scope: "all",
	})
	require.NoError(t, err)
	require.Len(t, allTasks, 3)

	// Verify async video task polls live progress & outputs cleanly via studios.SyncStudioTask
	studios.SetExecutors(studios.ExecutorSet{
		TaskSync: func(_ context.Context, uid int, protocol, gwID string) (*studios.GatewayTaskSyncResult, error) {
			if uid == userID && protocol == "task_plugin" && gwID == "gw_video_task_88" {
				return &studios.GatewayTaskSyncResult{
					Found:    true,
					Status:   studios.TaskStatusSucceeded,
					Progress: 100,
					Outputs: []studios.StudioTaskOutput{{
						ID:       "out_1",
						Kind:     "video",
						URL:      "https://cdn.example.com/sora-final.mp4",
						MimeType: "video/mp4",
						Filename: "sora-final.mp4",
					}},
				}, nil
			}
			return &studios.GatewayTaskSyncResult{Found: false}, nil
		},
	})
	t.Cleanup(func() { studios.SetExecutors(studios.ExecutorSet{}) })

	var vidRow studios.StudioTask
	require.NoError(t, db.First(&vidRow, "id = ?", vidStudioID).Error)
	require.NoError(t, studios.SyncStudioTask(ctx, db, &vidRow))

	syncedTasks, err := studios.ListStudioTasks(ctx, db, userID, studios.TaskListQuery{
		Scope:     "current",
		ModelName: "sora-2",
	})
	require.NoError(t, err)
	require.Len(t, syncedTasks, 1)
	assert.Equal(t, studios.TaskStatusSucceeded, syncedTasks[0].Status)
	assert.Equal(t, 100, syncedTasks[0].Progress)
	require.Len(t, syncedTasks[0].Outputs, 1)
	assert.Equal(t, "https://cdn.example.com/sora-final.mp4", syncedTasks[0].Outputs[0].URL)
}

// TestWorkspaceIntegrationA20_Seam2_StudioTaskMediaResolutionAndSSRF verifies owner-verified
// `studio_task:<id>:<idx>` resolution across asset-backed, internal-path, and external HTTP(S)
// studio outputs, cross-user isolation, managed temp staging cleanup, and strict SSRF blocking (A11 <-> A12/A16).
func TestWorkspaceIntegrationA20_Seam2_StudioTaskMediaResolutionAndSSRF(t *testing.T) {
	ctx := context.Background()
	db := openA20SQLiteDB(t, "a20_seam2_studio_media_ssrf")
	require.NoError(t, workspace.Migrate(db))

	blobStore, err := workspace.NewLocalFSBlobStore(filepath.Join(t.TempDir(), "blobs"))
	require.NoError(t, err)
	workerRoot := filepath.Join(t.TempDir(), "media-worker")
	worker := mediaworker.NewWorker(workerRoot, 2, 30*time.Second)

	WireWorkspaceIntegrations(
		func() *gorm.DB { return db },
		func() workspace.BlobStore { return blobStore },
		worker,
		nil,
	)

	const ownerID = 601
	const otherUserID = 602
	pngBytes := makeTestPNGBytes(t)

	// 1. Asset-backed StudioTask output resolves cleanly for owner and blocks cross-user access
	savedAsset, err := workspace.SaveAssetRecord(ctx, db, blobStore, workspace.SaveAssetInput{
		UserID:              ownerID,
		Filename:            "studio-img.png",
		DeclaredContentType: "image/png",
		Name:                "studio-img.png",
		Data:                pngBytes,
	})
	require.NoError(t, err)

	assetTask, err := studios.RecordExternalStudioTask(ctx, db, studios.ExternalStudioTaskInput{
		UserID:    ownerID,
		Category:  "image",
		ModelName: "gpt-image-1",
		Status:    studios.TaskStatusSucceeded,
		Outputs: []studios.StudioTaskOutput{{
			ID:       "out_1",
			Kind:     "image",
			AssetID:  savedAsset.ID,
			URL:      workspace.AssetContentURL(savedAsset.ID),
			MimeType: "image/png",
			Filename: "studio-img.png",
		}},
	})
	require.NoError(t, err)

	_, crossErr := worker.SubmitJob(ctx, db, mediaworker.SubmitJobInput{
		UserID:    otherUserID,
		Operation: "query",
		InputRefs: []mediaworker.InputRef{{Kind: "studio_task", ID: "studio_task:" + assetTask.ID + ":0"}},
		Sync:      true,
	})
	require.Error(t, crossErr)
	assert.Contains(t, crossErr.Error(), "another user")

	job1, err := worker.SubmitJob(ctx, db, mediaworker.SubmitJobInput{
		UserID:    ownerID,
		Operation: "query",
		InputRefs: []mediaworker.InputRef{{Kind: "studio_task", ID: "studio_task:" + assetTask.ID + ":0"}},
		Sync:      true,
	})
	require.NoError(t, err)
	require.NotNil(t, job1)
	entries, err := os.ReadDir(filepath.Join(workerRoot, mediaworker.ManagedResolvedSubdir))
	require.NoError(t, err)
	assert.Empty(t, entries, "_resolved temp file must be removed immediately after staging")

	// 2. Internal workspace asset URL with AssetID == "" resolves strictly via owner-checked asset store
	internalPathTask, err := studios.RecordExternalStudioTask(ctx, db, studios.ExternalStudioTaskInput{
		UserID:    ownerID,
		Category:  "image",
		ModelName: "flux-pro",
		Status:    studios.TaskStatusSucceeded,
		Outputs: []studios.StudioTaskOutput{{
			ID:       "out_1",
			Kind:     "image",
			URL:      workspace.AssetContentURL(savedAsset.ID),
			MimeType: "image/png",
			Filename: "internal-url.png",
		}},
	})
	require.NoError(t, err)

	job2, err := worker.SubmitJob(ctx, db, mediaworker.SubmitJobInput{
		UserID:    ownerID,
		Operation: "query",
		InputRefs: []mediaworker.InputRef{{Kind: "studio_task", ID: "studio_task:" + internalPathTask.ID + ":0"}},
		Sync:      true,
	})
	require.NoError(t, err)
	require.NotNil(t, job2)

	// 3. Server-persisted external URL on owned StudioTask downloads safely when allowed by transport
	mediaSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "image/png")
		_, _ = w.Write(pngBytes)
	}))
	defer mediaSrv.Close()

	extTask, err := studios.RecordExternalStudioTask(ctx, db, studios.ExternalStudioTaskInput{
		UserID:    ownerID,
		Category:  "image",
		ModelName: "midjourney",
		Status:    studios.TaskStatusSucceeded,
		Outputs: []studios.StudioTaskOutput{{
			ID:       "out_1",
			Kind:     "image",
			URL:      mediaSrv.URL + "/mj-out.png",
			MimeType: "image/png",
			Filename: "mj-out.png",
		}},
	})
	require.NoError(t, err)

	// 3a. With DEFAULT production SSRF-hardened client, loopback 127.0.0.1 URL MUST BE BLOCKED!
	_, ssrfErr := worker.SubmitJob(ctx, db, mediaworker.SubmitJobInput{
		UserID:    ownerID,
		Operation: "query",
		InputRefs: []mediaworker.InputRef{{Kind: "studio_task", ID: "studio_task:" + extTask.ID + ":0"}},
		Sync:      true,
	})
	require.Error(t, ssrfErr, "production SSRF-hardened client MUST block loopback URLs")
	assert.Contains(t, ssrfErr.Error(), "security policy")

	// 3b. With test-injected client pointing to httptest server, download & staging succeeds cleanly!
	workspaceIntegrationHooksMu.Lock()
	prevFactory := studioMediaHTTPClientFactory
	studioMediaHTTPClientFactory = func() *http.Client { return mediaSrv.Client() }
	workspaceIntegrationHooksMu.Unlock()
	t.Cleanup(func() {
		workspaceIntegrationHooksMu.Lock()
		studioMediaHTTPClientFactory = prevFactory
		workspaceIntegrationHooksMu.Unlock()
	})

	job3, err := worker.SubmitJob(ctx, db, mediaworker.SubmitJobInput{
		UserID:    ownerID,
		Operation: "query",
		InputRefs: []mediaworker.InputRef{{Kind: "studio_task", ID: "studio_task:" + extTask.ID + ":0"}},
		Sync:      true,
	})
	require.NoError(t, err)
	require.NotNil(t, job3)

	// 4. Exhaustive SSRF IP & host policy checks (loopback, link-local metadata, RFC1918, ULA, IPv4-mapped IPv6)
	blockedIPs := []string{
		"127.0.0.1",
		"127.255.255.254",
		"::1",
		"::ffff:127.0.0.1",
		"::ffff:169.254.169.254",
		"169.254.169.254",
		"fe80::1",
		"10.0.0.1",
		"172.16.0.1",
		"192.168.1.10",
		"fc00::1",
		"fd12:3456:789a::1",
		"100.64.0.1",
		"0.0.0.0",
		"::",
	}
	for _, rawIP := range blockedIPs {
		ip := net.ParseIP(rawIP)
		require.NotNil(t, ip, rawIP)
		assert.False(t, isSafePublicIP(ip), "IP %s must be blocked by SSRF policy", rawIP)
	}
	assert.True(t, isSafePublicIP(net.ParseIP("8.8.8.8")))
	assert.True(t, isSafePublicIP(net.ParseIP("2606:4700:4700::1111")))
	assert.Error(t, validateSSRFSafeHost("localhost"))
	assert.Error(t, validateSSRFSafeHost("metadata.internal"))
	assert.Error(t, validateSSRFSafeHost("169.254.169.254"))
}

// TestWorkspaceIntegrationA20_Seam4_DocProcGatewayVisionOCRWiring verifies that production
// `RegisterWorkspaceIntegrations()` / `WireWorkspaceIntegrations(...)` binds a real gateway
// Vision OCR callback onto `docproc.HybridEngine`, discovers authorized vision models portably
// across SQLite/MySQL/PostgreSQL, degrades cleanly when unconfigured, and enriches scanned PDFs (A9).
func TestWorkspaceIntegrationA20_Seam4_DocProcGatewayVisionOCRWiring(t *testing.T) {
	ctx := context.Background()

	// 1. RegisterWorkspaceIntegrations binds non-nil OCRFunc onto docproc.DefaultEngine()
	RegisterWorkspaceIntegrations()
	assert.NotNil(t, docproc.DefaultEngine().GetOCRFunc(), "RegisterWorkspaceIntegrations must wire non-nil OCRFunc")

	// 2. Portable quoting check for buildVisionOCRAbilityQuery across PostgreSQL & MySQL DryRun
	pgDB, err := gorm.Open(postgres.New(postgres.Config{
		DSN:                  "host=127.0.0.1 user=test dbname=test",
		PreferSimpleProtocol: true,
	}), &gorm.Config{DryRun: true, DisableAutomaticPing: true})
	require.NoError(t, err)

	mysqlDB, err := gorm.Open(mysql.New(mysql.Config{
		DSN:                       "user:pass@tcp(127.0.0.1:3306)/test",
		SkipInitializeWithVersion: true,
	}), &gorm.Config{DryRun: true, DisableAutomaticPing: true})
	require.NoError(t, err)

	var pgAbilities []model.Ability
	pgSQL := buildVisionOCRAbilityQuery(ctx, pgDB, "vip").Find(&pgAbilities).Statement.SQL.String()
	assert.NotContains(t, pgSQL, "`", "PostgreSQL vision ability query must never emit MySQL backticks")
	assert.Contains(t, pgSQL, `"group" IN`)

	var myAbilities []model.Ability
	mySQL := buildVisionOCRAbilityQuery(ctx, mysqlDB, "vip").Find(&myAbilities).Statement.SQL.String()
	assert.Contains(t, mySQL, "`group` IN")

	// 3. Seed SQLite DB with user + abilities to verify graceful no-model fallback and real OCR enrichment
	db := openA20SQLiteDB(t, "a20_seam4_vision_ocr")
	require.NoError(t, db.AutoMigrate(&model.User{}, &model.Ability{}))
	require.NoError(t, workspace.Migrate(db))

	userNoVision := model.User{
		Id:       701,
		Username: "ocr_no_vision",
		AffCode:  "aff_701",
		Group:    "basic",
		Status:   common.UserStatusEnabled,
		Role:     common.RoleCommonUser,
	}
	userWithVision := model.User{
		Id:       702,
		Username: "ocr_vip",
		AffCode:  "aff_702",
		Group:    "vip",
		Status:   common.UserStatusEnabled,
		Role:     common.RoleCommonUser,
	}
	require.NoError(t, db.Create(&userNoVision).Error)
	require.NoError(t, db.Create(&userWithVision).Error)
	require.NoError(t, db.Create(&model.Ability{
		Group:     "vip",
		Model:     "gpt-4o-mini",
		ChannelId: 91,
		Enabled:   true,
	}).Error)

	// Without any vision model in userNoVision's group, discovery returns "" cleanly
	assert.Equal(t, "", findAvailableVisionOCRModel(ctx, db, "basic"))
	assert.Equal(t, "gpt-4o-mini", findAvailableVisionOCRModel(ctx, db, "vip"))

	// Simulated DocMedia Sidecar returning a scanned PDF page with rendered PNG base64
	pngBytes := makeTestPNGBytes(t)
	pngB64 := base64.StdEncoding.EncodeToString(pngBytes)
	sidecarSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch r.URL.Path {
		case "/health":
			_, _ = w.Write([]byte(`{"status":"ok","capabilities":["pdf_parse","scanned_pdf_render"]}`))
		case "/v1/parse/document":
			resp, _ := common.Marshal(docproc.ParsedDocument{
				Filename:     "scan.pdf",
				Format:       "pdf",
				PageCount:    1,
				Text:         "",
				ScannedPages: []int{1},
				EngineUsed:   docproc.EngineSidecar,
				Pages: []docproc.ParsedPage{{
					PageNumber:        1,
					Text:              "",
					CharCount:         0,
					ImageCount:        1,
					IsScanned:         true,
					RenderedPNGBase64: pngB64,
				}},
			})
			_, _ = w.Write(resp)
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer sidecarSrv.Close()

	engine := docproc.NewHybridEngine(docproc.NewSidecarClient(sidecarSrv.URL, "", 10*time.Second), nil)
	WireWorkspaceIntegrations(
		func() *gorm.DB { return db },
		nil,
		nil,
		engine,
	)
	require.NotNil(t, engine.GetOCRFunc())

	var capturedUserID int
	var capturedModel string
	var capturedPayload string
	workspaceIntegrationHooksMu.Lock()
	prevOCRRelay := workspaceOCRChatRelayFn
	workspaceOCRChatRelayFn = func(_ context.Context, req workspace.InternalChatRelayRequest) (*workspace.InternalChatRelayResult, error) {
		capturedUserID = req.UserID
		capturedModel = req.ModelName
		capturedPayload = string(req.PayloadJSON)
		require.NoError(t, req.OnRawSSELine([]byte(`{"choices":[{"message":{"content":"Scanned Invoice Total: $420.00"}}]}`)))
		return &workspace.InternalChatRelayResult{StatusCode: http.StatusOK, ChannelID: 91}, nil
	}
	workspaceIntegrationHooksMu.Unlock()
	t.Cleanup(func() {
		workspaceIntegrationHooksMu.Lock()
		workspaceOCRChatRelayFn = prevOCRRelay
		workspaceIntegrationHooksMu.Unlock()
	})

	// 3a. User with NO vision channel -> graceful skip without error or panic!
	parsedNoVision, err := engine.ParseDocument(docproc.WithUserID(ctx, userNoVision.Id), "scan.pdf", []byte("%PDF-1.4\n%%EOF\n"), docproc.ParseOptions{})
	require.NoError(t, err)
	assert.Empty(t, strings.TrimSpace(parsedNoVision.Text))
	assert.Equal(t, 0, capturedUserID, "relay must not be called when no vision model exists for user group")

	// 3b. User WITH authorized vision channel -> OCRFunc calls gateway vision relay with base64 PNG data URI and enriches parsed text!
	parsedVIP, err := engine.ParseDocument(docproc.WithUserID(ctx, userWithVision.Id), "scan.pdf", []byte("%PDF-1.4\n%%EOF\n"), docproc.ParseOptions{})
	require.NoError(t, err)
	assert.Equal(t, userWithVision.Id, capturedUserID)
	assert.Equal(t, "gpt-4o-mini", capturedModel)
	assert.Contains(t, capturedPayload, "data:image/png;base64,"+pngB64)
	assert.Contains(t, parsedVIP.Text, "Scanned Invoice Total: $420.00")
	assert.Equal(t, []int{1}, parsedVIP.Metadata["ocr_enriched_pages"])
}
