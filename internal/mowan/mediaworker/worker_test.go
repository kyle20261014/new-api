package mediaworker

import (
	"bytes"
	"context"
	"image"
	"image/color"
	"image/png"
	"math"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/internal/mowan/workspace"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
)

func setupMediaTestEnv(t *testing.T) (*gorm.DB, *Worker, string) {
	t.Helper()
	gin.SetMode(gin.TestMode)

	tempDir := t.TempDir()
	uploadDir := filepath.Join(tempDir, "uploads")
	mediaDir := filepath.Join(tempDir, "media-jobs")
	t.Setenv("MOWAN_WORKSPACE_STORAGE_DIR", uploadDir)
	t.Setenv("MOWAN_MEDIAWORKER_DIR", mediaDir)

	dbPath := filepath.Join(tempDir, "media_test.db")
	db, err := gorm.Open(sqlite.Open(dbPath), &gorm.Config{
		Logger: logger.Default.LogMode(logger.Silent),
	})
	require.NoError(t, err)

	sqlDB, err := db.DB()
	require.NoError(t, err)
	sqlDB.SetMaxOpenConns(1)

	prevDB := model.DB
	prevWorker := DefaultWorker()
	worker := NewWorker(mediaDir, 2, 60*time.Second)

	model.DB = db
	SetDefaultWorker(worker)

	t.Cleanup(func() {
		SetDefaultWorker(prevWorker)
		model.DB = prevDB
		_ = sqlDB.Close()
	})

	// Running workspace.Migrate MUST automatically migrate mowan_media_jobs via init() hook!
	require.NoError(t, workspace.Migrate(db))
	// Idempotent re-run check
	require.NoError(t, workspace.Migrate(db))

	return db, worker, tempDir
}

func makeFixturePNG(t *testing.T, w, h int) []byte {
	t.Helper()
	img := image.NewRGBA(image.Rect(0, 0, w, h))
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			img.Set(x, y, color.RGBA{
				R: uint8((x * 255) / max(1, w)),
				G: uint8((y * 255) / max(1, h)),
				B: 180,
				A: 255,
			})
		}
	}
	var buf bytes.Buffer
	require.NoError(t, png.Encode(&buf, img))
	return buf.Bytes()
}

func synthesizeTestAudioAndVideo(t *testing.T, dir string) (audioBytes []byte, videoBytes []byte, silentVideoBytes []byte) {
	t.Helper()
	if _, err := exec.LookPath("ffmpeg"); err != nil {
		t.Skip("ffmpeg binary not installed")
	}
	audioPath := filepath.Join(dir, "fixture_tone.wav")
	videoPath := filepath.Join(dir, "fixture_av.mp4")
	silentPath := filepath.Join(dir, "fixture_silent.mp4")

	// 1.5-second 440Hz WAV sine wave
	cmdAudio := exec.Command("ffmpeg",
		"-y", "-hide_banner", "-loglevel", "error",
		"-f", "lavfi", "-i", "sine=frequency=440:duration=1.5",
		"-c:a", "pcm_s16le", audioPath,
	)
	out, err := cmdAudio.CombinedOutput()
	require.NoError(t, err, "synthesize wav failed: %s", string(out))

	// 2-second 160x120 MP4 video with 880Hz audio track
	cmdVideo := exec.Command("ffmpeg",
		"-y", "-hide_banner", "-loglevel", "error",
		"-f", "lavfi", "-i", "testsrc=duration=2:size=160x120:rate=15",
		"-f", "lavfi", "-i", "sine=frequency=880:duration=2",
		"-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p",
		"-c:a", "aac", "-shortest", videoPath,
	)
	out, err = cmdVideo.CombinedOutput()
	require.NoError(t, err, "synthesize mp4 failed: %s", string(out))

	// 1-second silent video (for testing audio-less video handling in speed/join/extract)
	cmdSilent := exec.Command("ffmpeg",
		"-y", "-hide_banner", "-loglevel", "error",
		"-f", "lavfi", "-i", "color=c=blue:s=160x120:d=1:r=15",
		"-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p",
		"-an", silentPath,
	)
	out, err = cmdSilent.CombinedOutput()
	require.NoError(t, err, "synthesize silent mp4 failed: %s", string(out))

	audioBytes, err = os.ReadFile(audioPath)
	require.NoError(t, err)
	videoBytes, err = os.ReadFile(videoPath)
	require.NoError(t, err)
	silentVideoBytes, err = os.ReadFile(silentPath)
	require.NoError(t, err)
	return audioBytes, videoBytes, silentVideoBytes
}

func intPtr(v int) *int           { return &v }
func floatPtr(v float64) *float64 { return &v }
func boolPtr(v bool) *bool        { return &v }

func TestAll18RealFFmpegOperationsEndToEnd(t *testing.T) {
	db, worker, tmpDir := setupMediaTestEnv(t)
	fixtureDir := filepath.Join(tmpDir, "fixtures")
	require.NoError(t, os.MkdirAll(fixtureDir, 0o700))

	imgBytes := makeFixturePNG(t, 120, 80)
	audioBytes, videoBytes, silentVideoBytes := synthesizeTestAudioAndVideo(t, fixtureDir)

	runOp := func(name, op string, params OperationParams, files ...UploadedInput) *MediaJob {
		t.Helper()
		job, err := worker.SubmitJob(context.Background(), db, SubmitJobInput{
			UserID:        101,
			SourceOrigin:  SourceOriginUpload,
			Operation:     op,
			Params:        params,
			UploadedFiles: files,
			Sync:          true,
		})
		require.NoError(t, err, "op %s submit failed", name)
		require.Equal(t, JobStatusSucceeded, job.Status, "op %s failed: %s", name, job.ErrorMessage)
		assert.Greater(t, job.OutputSizeBytes, int64(0), "op %s empty output", name)
		outPath, pathErr := worker.ResolveJobOutputPath(job)
		require.NoError(t, pathErr)
		st, statErr := os.Stat(outPath)
		require.NoError(t, statErr)
		assert.Greater(t, st.Size(), int64(0))
		return job
	}

	assert.Len(t, ListOperations(), 18, "catalog must expose strictly all 18 operations")

	// ① query
	qJob := runOp("1_query", "query", OperationParams{}, UploadedInput{FileName: "clip.mp4", Data: videoBytes})
	assert.Equal(t, "application/json", qJob.OutputMime)
	assert.Contains(t, qJob.OutputMetaJSON, `"has_video":true`)
	assert.Contains(t, qJob.OutputMetaJSON, `"has_audio":true`)

	// ② convert (PNG -> WebP)
	convJob := runOp("2_convert", "convert", OperationParams{Format: "webp", Quality: intPtr(85)}, UploadedInput{FileName: "pic.png", Data: imgBytes})
	assert.Equal(t, "image/webp", convJob.OutputMime)

	// ③ compress (PNG -> JPEG quality 60)
	compJob := runOp("3_compress", "compress", OperationParams{Format: "jpeg", Quality: intPtr(60), MaxWidth: intPtr(80)}, UploadedInput{FileName: "pic.png", Data: imgBytes})
	assert.Equal(t, "image/jpeg", compJob.OutputMime)

	// ④ resize (120x80 -> 64x64 exact)
	resJob := runOp("4_resize", "resize", OperationParams{Width: intPtr(64), Height: intPtr(64), KeepAspect: boolPtr(false), Format: "png"}, UploadedInput{FileName: "pic.png", Data: imgBytes})
	assert.Contains(t, resJob.OutputMetaJSON, `"width":64`)
	assert.Contains(t, resJob.OutputMetaJSON, `"height":64`)

	// ⑤ crop (10,10, 60x40)
	cropJob := runOp("5_crop", "crop", OperationParams{X: intPtr(10), Y: intPtr(10), Width: intPtr(60), Height: intPtr(40), Format: "png"}, UploadedInput{FileName: "pic.png", Data: imgBytes})
	assert.Contains(t, cropJob.OutputMetaJSON, `"width":60`)
	assert.Contains(t, cropJob.OutputMetaJSON, `"height":40`)

	// ⑥ rotate (90 deg -> 80x120)
	rotJob := runOp("6_rotate", "rotate", OperationParams{Degrees: floatPtr(90), Format: "png"}, UploadedInput{FileName: "pic.png", Data: imgBytes})
	assert.Contains(t, rotJob.OutputMetaJSON, `"width":80`)
	assert.Contains(t, rotJob.OutputMetaJSON, `"height":120`)

	// ⑦ flip (both)
	flipJob := runOp("7_flip", "flip", OperationParams{Direction: "both", Format: "png"}, UploadedInput{FileName: "pic.png", Data: imgBytes})
	assert.Equal(t, "image/png", flipJob.OutputMime)

	// ⑧ trim (0.2s -> 1.2s)
	trimJob := runOp("8_trim", "trim", OperationParams{StartSec: floatPtr(0.2), EndSec: floatPtr(1.2)}, UploadedInput{FileName: "clip.mp4", Data: videoBytes})
	assert.Equal(t, "video/mp4", trimJob.OutputMime)

	// ⑨ gif (palettegen + paletteuse)
	gifJob := runOp("9_gif", "gif", OperationParams{StartSec: floatPtr(0), DurationSec: floatPtr(1.0), FPS: intPtr(8), Width: intPtr(120)}, UploadedInput{FileName: "clip.mp4", Data: videoBytes})
	assert.Equal(t, "image/gif", gifJob.OutputMime)

	// ⑩ extract (MP4 -> MP3)
	extJob := runOp("10_extract", "extract", OperationParams{Format: "mp3"}, UploadedInput{FileName: "clip.mp4", Data: videoBytes})
	assert.Equal(t, "audio/mpeg", extJob.OutputMime)

	// ⑪ mute (strip audio)
	muteJob := runOp("11_mute", "mute", OperationParams{}, UploadedInput{FileName: "clip.mp4", Data: videoBytes})
	assert.Contains(t, muteJob.OutputMetaJSON, `"has_audio":false`)

	// ⑫ dub (voiceover replace + mix)
	dubJob := runOp("12_dub", "dub", OperationParams{Mode: "replace", DubVolume: floatPtr(1.2)},
		UploadedInput{FileName: "clip.mp4", Data: videoBytes},
		UploadedInput{FileName: "voice.wav", Data: audioBytes},
	)
	assert.Equal(t, "video/mp4", dubJob.OutputMime)
	assert.Contains(t, dubJob.OutputMetaJSON, `"has_audio":true`)

	// ⑬ bgm (mix background music with original audio)
	bgmJob := runOp("13_bgm", "bgm", OperationParams{BGMVolume: floatPtr(0.35), OriginalVolume: floatPtr(1.0)},
		UploadedInput{FileName: "clip.mp4", Data: videoBytes},
		UploadedInput{FileName: "bgm.wav", Data: audioBytes},
	)
	assert.Equal(t, "video/mp4", bgmJob.OutputMime)

	// ⑭ speed (2.5x chaining atempo + also silent video!)
	spdJob := runOp("14_speed_with_audio", "speed", OperationParams{Speed: floatPtr(2.5)}, UploadedInput{FileName: "clip.mp4", Data: videoBytes})
	assert.Equal(t, "video/mp4", spdJob.OutputMime)
	runOp("14_speed_silent_video", "speed", OperationParams{Speed: floatPtr(0.5)}, UploadedInput{FileName: "silent.mp4", Data: silentVideoBytes})
	assert.Equal(t, "atempo=0.5000,atempo=0.5000", BuildAtempoFilterChain(0.25))
	assert.Equal(t, "atempo=2.0000,atempo=2.0000", BuildAtempoFilterChain(4.0))

	// ⑮ join (join video with audio + silent video safely via normalized filter_complex concat)
	joinJob := runOp("15_join", "join", OperationParams{},
		UploadedInput{FileName: "part1.mp4", Data: videoBytes},
		UploadedInput{FileName: "part2_silent.mp4", Data: silentVideoBytes},
	)
	assert.Equal(t, "video/mp4", joinJob.OutputMime)
	assert.Contains(t, joinJob.OutputMetaJSON, `"has_audio":true`)

	// ⑯ screenshot (capture frame @ 0.5s)
	shotJob := runOp("16_screenshot", "screenshot", OperationParams{TimestampSec: floatPtr(0.5), Format: "png"}, UploadedInput{FileName: "clip.mp4", Data: videoBytes})
	assert.Equal(t, "image/png", shotJob.OutputMime)

	// ⑰ reverse (reverse video + audio)
	revJob := runOp("17_reverse", "reverse", OperationParams{}, UploadedInput{FileName: "clip.mp4", Data: videoBytes})
	assert.Equal(t, "video/mp4", revJob.OutputMime)

	// ⑱ volume (audio volume adjustment + dB gain)
	volJob := runOp("18_volume_factor", "volume", OperationParams{Volume: floatPtr(1.5), Format: "mp3"}, UploadedInput{FileName: "tone.wav", Data: audioBytes})
	assert.Equal(t, "audio/mpeg", volJob.OutputMime)
	volDBJob := runOp("18_volume_db", "volume", OperationParams{GainDB: floatPtr(-6.0), Format: "ogg"}, UploadedInput{FileName: "tone.wav", Data: audioBytes})
	assert.Equal(t, "audio/ogg", volDBJob.OutputMime)

	// Verify SaveJobToAssets works for both image (stores in workspace uploads) and video!
	imgAssetID, imgAssetURL, err := worker.SaveJobToAssets(context.Background(), db, 101, shotJob.ID)
	require.NoError(t, err)
	assert.True(t, len(imgAssetID) > 0)
	assert.Contains(t, imgAssetURL, "/api/mowan/workspace/uploads/")

	vidAssetID, vidAssetURL, err := worker.SaveJobToAssets(context.Background(), db, 101, trimJob.ID)
	require.NoError(t, err)
	assert.NotEmpty(t, vidAssetID)
	assert.Contains(t, vidAssetURL, trimJob.ID)
}

func TestSecurityProtocolWhitelistSaturationAndTimeoutGuards(t *testing.T) {
	db, worker, tmpDir := setupMediaTestEnv(t)

	// 1. Path confinement & protocol whitelist rejections
	_, err := ValidateManagedPath(worker.StorageRoot, "https://evil.example.com/probe.mp4")
	require.Error(t, err)
	_, err = ValidateManagedPath(worker.StorageRoot, "concat:file1.mp4|file2.mp4")
	require.Error(t, err)
	_, err = ValidateManagedPath(worker.StorageRoot, filepath.Join(worker.StorageRoot, "..", "..", "etc", "passwd"))
	require.Error(t, err)
	_, err = ValidateManagedPath(worker.StorageRoot, "-i")
	require.Error(t, err)

	// 2. Billing.md saturation & parameter upper-bound rejections (HTTP 400 equivalents)
	_, _, _, err = SaturateMediaDuration(math.NaN(), MaxVideoDurationSec)
	require.Error(t, err)
	_, _, _, err = SaturateMediaDuration(math.Inf(1), MaxVideoDurationSec)
	require.Error(t, err)
	_, _, _, err = SaturateMediaDuration(-5, MaxVideoDurationSec)
	require.Error(t, err)
	_, _, _, err = SaturateMediaDuration(999999, MaxVideoDurationSec)
	require.Error(t, err)

	_, err = ValidateOperationRequest("gif", &OperationParams{DurationSec: floatPtr(61)}, 1, nil)
	require.Error(t, err)
	_, err = ValidateOperationRequest("resize", &OperationParams{Width: intPtr(99999)}, 1, nil)
	require.Error(t, err)
	_, err = ValidateOperationRequest("speed", &OperationParams{Speed: floatPtr(5.0)}, 1, nil)
	require.Error(t, err)
	_, err = ValidateOperationRequest("volume", &OperationParams{Volume: floatPtr(10.0)}, 1, nil)
	require.Error(t, err)
	_, err = ValidateOperationRequest("join", &OperationParams{}, 1, nil)
	require.Error(t, err)
	_, err = ValidateOperationRequest("join", &OperationParams{}, 11, nil)
	require.Error(t, err)
	_, err = ValidateOperationRequest("crop", &OperationParams{X: intPtr(100), Y: intPtr(0), Width: intPtr(50), Height: intPtr(50)}, 1, &MediaProbeResult{Width: 120, Height: 80})
	require.Error(t, err)
	_, err = ValidateOperationRequest("reverse", &OperationParams{}, 1, &MediaProbeResult{DurationSec: 121})
	require.Error(t, err)

	// 3. Reject disguised SVG/HTML payloads
	_, _, err = ValidateMediaBytes("evil.png", []byte(`<svg onload="alert(1)"></svg>`), "image")
	require.Error(t, err)

	// 4. Context timeout cancellation cleanly marks job failed/cancelled without hanging
	fixtureDir := filepath.Join(tmpDir, "timeout_fixtures")
	require.NoError(t, os.MkdirAll(fixtureDir, 0o700))
	_, videoBytes, _ := synthesizeTestAudioAndVideo(t, fixtureDir)

	expiredCtx, cancel := context.WithDeadline(context.Background(), time.Now().Add(-1*time.Second))
	defer cancel()
	job, err := worker.SubmitJob(expiredCtx, db, SubmitJobInput{
		UserID:        202,
		Operation:     "reverse",
		UploadedFiles: []UploadedInput{{FileName: "clip.mp4", Data: videoBytes}},
		Sync:          true,
	})
	// DB create with expired ctx fails immediately or job marks cancelled
	if err == nil {
		assert.Contains(t, []string{JobStatusCancelled, JobStatusFailed}, job.Status)
	}
}

func TestBidirectionalChatMediaBindingAndHTTPStreamingAPI(t *testing.T) {
	db, worker, tmpDir := setupMediaTestEnv(t)
	fixtureDir := filepath.Join(tmpDir, "chat_fixtures")
	require.NoError(t, os.MkdirAll(fixtureDir, 0o700))
	imgBytes := makeFixturePNG(t, 100, 60)
	_, videoBytes, _ := synthesizeTestAudioAndVideo(t, fixtureDir)

	// 1. Seed a user-uploaded chat attachment via workspace uploads
	upRec, _, err := workspace.StoreValidatedUpload(db, 303, "evidence", imgBytes)
	require.NoError(t, err)

	// 2. Seed an AI-generated video represented as a succeeded server-owned job/asset
	genJob, err := worker.SubmitJob(context.Background(), db, SubmitJobInput{
		UserID:        303,
		SourceOrigin:  SourceOriginGeneration,
		Operation:     "mute",
		UploadedFiles: []UploadedInput{{FileName: "ai_gen.mp4", Data: videoBytes}},
		Sync:          true,
	})
	require.NoError(t, err)
	require.Equal(t, JobStatusSucceeded, genJob.Status)

	targets := []ChatMediaTarget{
		{
			ID:           "att_img_1",
			SourceOrigin: SourceOriginChatAttachment,
			MediaType:    "image",
			FileName:     "user_photo.png",
			RefKind:      "upload",
			RefID:        upRec.ID,
			CreatedAt:    100,
		},
		{
			ID:           "gen_vid_1",
			SourceOrigin: SourceOriginChatGenerated,
			MediaType:    "video",
			FileName:     "ai_clip.mp4",
			RefKind:      "job",
			RefID:        genJob.ID,
			CreatedAt:    200,
		},
	}

	// Execute against BOTH origins in the same conversation!
	// (a) Chat attachment image -> flip
	attRes, err := ExecuteChatMediaCommand(context.Background(), db, 303, ChatMediaCommandRequest{
		ConversationID: "conv_bidi_1",
		Operation:      "flip",
		Params:         OperationParams{Direction: "horizontal", Format: "png"},
		Targets:        targets,
		Selector:       ChatTargetSelector{PreferredOrigin: SourceOriginChatAttachment},
	})
	require.NoError(t, err)
	assert.Equal(t, SourceOriginChatAttachment, attRes.SourceOrigin)
	assert.Equal(t, "att_img_1", attRes.BoundTargets[0].ID)
	assert.Equal(t, "conv_bidi_1", attRes.ConversationID)

	// (b) Chat AI-generated video -> screenshot
	genRes, err := ExecuteChatMediaCommand(context.Background(), db, 303, ChatMediaCommandRequest{
		ConversationID: "conv_bidi_1",
		Operation:      "screenshot",
		Params:         OperationParams{TimestampSec: floatPtr(0.5), Format: "png"},
		Targets:        targets,
		Selector:       ChatTargetSelector{PreferredOrigin: SourceOriginChatGenerated},
	})
	require.NoError(t, err)
	assert.Equal(t, SourceOriginChatGenerated, genRes.SourceOrigin)
	assert.Equal(t, "gen_vid_1", genRes.BoundTargets[0].ID)

	// 3. Test HTTP API routes (auth, owner isolation, Range header streaming, multipart upload, delete)
	buildEngine := func(uid int) *gin.Engine {
		e := gin.New()
		e.Use(func(c *gin.Context) {
			c.Set("id", uid)
			c.Next()
		})
		grp := e.Group("/api/mowan/workspace/media")
		grp.GET("/operations", HandleListOperations)
		grp.POST("/jobs", HandleCreateJob)
		grp.GET("/jobs", HandleListJobs)
		grp.GET("/jobs/:id", HandleGetJob)
		grp.GET("/jobs/:id/output", HandleServeJobOutput)
		grp.POST("/jobs/:id/save-asset", HandleSaveJobToAssets)
		grp.DELETE("/jobs/:id", HandleDeleteJob)
		grp.POST("/chat-execute", HandleChatExecute)
		return e
	}

	ownerEngine := buildEngine(303)
	otherEngine := buildEngine(999)

	// GET /operations
	opsRec := httptest.NewRecorder()
	ownerEngine.ServeHTTP(opsRec, httptest.NewRequest(http.MethodGet, "/api/mowan/workspace/media/operations", nil))
	require.Equal(t, http.StatusOK, opsRec.Code)
	assert.Contains(t, opsRec.Body.String(), `"reverse"`)

	// GET /jobs?conversation_id=conv_bidi_1 returns both chat runs!
	histRec := httptest.NewRecorder()
	ownerEngine.ServeHTTP(histRec, httptest.NewRequest(http.MethodGet, "/api/mowan/workspace/media/jobs?conversation_id=conv_bidi_1", nil))
	require.Equal(t, http.StatusOK, histRec.Code)
	assert.Contains(t, histRec.Body.String(), SourceOriginChatAttachment)
	assert.Contains(t, histRec.Body.String(), SourceOriginChatGenerated)

	// Range streaming works for owner, 403 for other user
	rangeReq := httptest.NewRequest(http.MethodGet, genRes.OutputURL, nil)
	rangeReq.Header.Set("Range", "bytes=0-15")
	rangeRec := httptest.NewRecorder()
	ownerEngine.ServeHTTP(rangeRec, rangeReq)
	assert.Equal(t, http.StatusPartialContent, rangeRec.Code)
	assert.Equal(t, "nosniff", rangeRec.Header().Get("X-Content-Type-Options"))
	assert.Len(t, rangeRec.Body.Bytes(), 16)

	forbidRec := httptest.NewRecorder()
	otherEngine.ServeHTTP(forbidRec, httptest.NewRequest(http.MethodGet, genRes.OutputURL, nil))
	assert.Equal(t, http.StatusForbidden, forbidRec.Code)

	// Multipart POST /jobs with invalid speed -> 400
	var badBody bytes.Buffer
	mw := multipart.NewWriter(&badBody)
	_ = mw.WriteField("operation", "speed")
	_ = mw.WriteField("params", `{"speed": 99}`)
	fp, err := mw.CreateFormFile("file", "clip.mp4")
	require.NoError(t, err)
	_, err = fp.Write(videoBytes)
	require.NoError(t, err)
	require.NoError(t, mw.Close())

	badReq := httptest.NewRequest(http.MethodPost, "/api/mowan/workspace/media/jobs", &badBody)
	badReq.Header.Set("Content-Type", mw.FormDataContentType())
	badRec := httptest.NewRecorder()
	ownerEngine.ServeHTTP(badRec, badReq)
	assert.Equal(t, http.StatusBadRequest, badRec.Code)

	// DELETE /jobs/:id cleans up output & DB row
	delRec := httptest.NewRecorder()
	ownerEngine.ServeHTTP(delRec, httptest.NewRequest(http.MethodDelete, "/api/mowan/workspace/media/jobs/"+attRes.Job.ID, nil))
	require.Equal(t, http.StatusOK, delRec.Code)
	var checkCount int64
	require.NoError(t, db.Model(&MediaJob{}).Where("id = ?", attRes.Job.ID).Count(&checkCount).Error)
	assert.Equal(t, int64(0), checkCount)
}

func TestMediaJobCancelPreservesHistoryAndTerminatesContextW43(t *testing.T) {
	db, worker, _ := setupMediaTestEnv(t)
	prevWorker := DefaultWorker()
	SetDefaultWorker(worker)
	t.Cleanup(func() { SetDefaultWorker(prevWorker) })

	job := &MediaJob{
		ID:        "mjob_cancel_w43",
		UserID:    801,
		Operation: "trim",
		Status:    JobStatusRunning,
		CreatedAt: time.Now().Unix(),
		UpdatedAt: time.Now().Unix(),
	}
	require.NoError(t, db.Create(job).Error)

	ctx, cancel := context.WithCancel(context.Background())
	worker.mu.Lock()
	worker.activeCancels[job.ID] = cancel
	worker.mu.Unlock()
	t.Cleanup(func() {
		worker.mu.Lock()
		delete(worker.activeCancels, job.ID)
		worker.mu.Unlock()
		cancel()
	})

	buildEngine := func(uid int) *gin.Engine {
		e := gin.New()
		e.Use(func(c *gin.Context) {
			c.Set("id", uid)
			c.Next()
		})
		e.POST("/api/mowan/workspace/media/jobs/:id/cancel", HandleCancelJob)
		return e
	}

	// Non-owner receives 404
	otherRec := httptest.NewRecorder()
	buildEngine(802).ServeHTTP(otherRec, httptest.NewRequest(http.MethodPost, "/api/mowan/workspace/media/jobs/"+job.ID+"/cancel", nil))
	assert.Equal(t, http.StatusNotFound, otherRec.Code)
	assert.NoError(t, ctx.Err(), "unauthorized cancel must not terminate owner's ffmpeg context")

	// Owner cancels running job -> context cancelled immediately & DB row preserved with status=cancelled
	ownerRec := httptest.NewRecorder()
	buildEngine(801).ServeHTTP(ownerRec, httptest.NewRequest(http.MethodPost, "/api/mowan/workspace/media/jobs/"+job.ID+"/cancel", nil))
	require.Equal(t, http.StatusOK, ownerRec.Code, ownerRec.Body.String())
	assert.ErrorIs(t, ctx.Err(), context.Canceled)
	assert.Contains(t, ownerRec.Body.String(), `"cancelled":true`)
	assert.Contains(t, ownerRec.Body.String(), `"status":"cancelled"`)

	var persisted MediaJob
	require.NoError(t, db.First(&persisted, "id = ?", job.ID).Error)
	assert.Equal(t, JobStatusCancelled, persisted.Status)

	// Late markJobTerminal(failed) from exiting FFmpeg process MUST NOT overwrite cancelled status
	worker.markJobTerminal(db, job.ID, JobStatusFailed, "", "", 0, "", "", "signal: killed")
	require.NoError(t, db.First(&persisted, "id = ?", job.ID).Error)
	assert.Equal(t, JobStatusCancelled, persisted.Status)
}
