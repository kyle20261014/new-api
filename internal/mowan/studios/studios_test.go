package studios

import (
	"bytes"
	"context"
	"encoding/binary"
	"errors"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/internal/mowan/workspace"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// makeTestWAV creates a valid minimal PCM WAV buffer of exact durationSec seconds
// so ValidateCloneAudioFile's magic-byte mimetype + RIFF duration parser verify it natively.
func makeTestWAV(durationSec float64) []byte {
	const (
		sampleRate    = 8000
		numChannels   = 1
		bitsPerSample = 8
	)
	byteRate := uint32(sampleRate * numChannels * bitsPerSample / 8)
	dataSize := uint32(float64(byteRate) * durationSec)
	var buf bytes.Buffer
	buf.Grow(44 + int(dataSize))
	buf.WriteString("RIFF")
	_ = binary.Write(&buf, binary.LittleEndian, uint32(36+dataSize))
	buf.WriteString("WAVE")
	buf.WriteString("fmt ")
	_ = binary.Write(&buf, binary.LittleEndian, uint32(16))
	_ = binary.Write(&buf, binary.LittleEndian, uint16(1))
	_ = binary.Write(&buf, binary.LittleEndian, uint16(numChannels))
	_ = binary.Write(&buf, binary.LittleEndian, uint32(sampleRate))
	_ = binary.Write(&buf, binary.LittleEndian, byteRate)
	_ = binary.Write(&buf, binary.LittleEndian, uint16(numChannels*bitsPerSample/8))
	_ = binary.Write(&buf, binary.LittleEndian, uint16(bitsPerSample))
	buf.WriteString("data")
	_ = binary.Write(&buf, binary.LittleEndian, dataSize)
	buf.Write(make([]byte, dataSize))
	return buf.Bytes()
}

func TestStudiosMigrationIdempotentAndOfficialExpertsSeeded(t *testing.T) {
	ctx := context.Background()
	db := newStudiosTestDB(t)

	// Simulate an existing DB containing a legacy placeholder seed plus a user custom expert.
	require.NoError(t, db.Create(&PromptExpert{
		ID:           "exp_img_commercial_photo",
		Kind:         "image",
		Scope:        "official",
		Name:         "Legacy Placeholder",
		SystemPrompt: "Legacy prompt",
		Enabled:      true,
	}).Error)
	require.NoError(t, db.Create(&PromptExpert{
		ID:           "exp_user_keep_me",
		Kind:         "image",
		Scope:        "user",
		UserID:       99,
		Name:         "User Custom Expert",
		SystemPrompt: "Keep me",
		Enabled:      true,
	}).Error)

	// Running workspace.Migrate a second time MUST succeed idempotently, clean legacy seeds, and keep custom rows.
	require.NoError(t, workspace.Migrate(db))

	imgExperts, err := ListPromptExperts(ctx, db, 1, "image", "official")
	require.NoError(t, err)
	assert.Len(t, imgExperts, 34)

	vidExperts, err := ListPromptExperts(ctx, db, 1, "video", "official")
	require.NoError(t, err)
	assert.Len(t, vidExperts, 31)

	for _, exp := range append(imgExperts, vidExperts...) {
		in := PromptExpertInput{
			Kind:              exp.Kind,
			Name:              exp.Name,
			Description:       exp.Description,
			Category:          exp.Category,
			SystemPrompt:      exp.SystemPrompt,
			RequiresRef:       exp.RequiresRef,
			MinRefImages:      exp.MinRefImages,
			RequiredSlots:     []string(exp.RequiredSlots),
			SupportsCameraRec: exp.SupportsCameraRec,
			SortOrder:         exp.SortOrder,
		}
		require.NoError(t, validateExpertInput(&in), "seeded expert %s must pass validation", exp.ID)
	}

	var legacyCnt int64
	require.NoError(t, db.Model(&PromptExpert{}).Where("id IN ?", legacyDefaultPromptExpertIDs).Count(&legacyCnt).Error)
	assert.Equal(t, int64(0), legacyCnt, "legacy default expert placeholders should be replaced")

	var customCnt int64
	require.NoError(t, db.Model(&PromptExpert{}).Where("id = ?", "exp_user_keep_me").Count(&customCnt).Error)
	assert.Equal(t, int64(1), customCnt, "user custom experts must be preserved")
}

func TestA12TaskCenterFiltersSyncCancelOwnerIsolationAndWorksLinkage(t *testing.T) {
	ctx := context.Background()
	db := newStudiosTestDB(t)
	userA := seedTestUser(t, db, 201, 100_000)
	userB := seedTestUser(t, db, 202, 100_000)

	prevExecs := ReplaceExecutors(ExecutorSet{
		Image: func(_ context.Context, req ImageSubmitRequest) (*StudioExecutionResult, error) {
			return &StudioExecutionResult{
				Protocol: "openai_images",
				Status:   TaskStatusSucceeded,
				Progress: 100,
				Outputs: []StudioTaskOutput{{
					Kind:  "image",
					URL:   "https://cdn.example.com/gen-1.png",
					Title: "Cyberpunk Alley",
				}},
			}, nil
		},
		Video: func(_ context.Context, req VideoSubmitRequest) (*StudioExecutionResult, error) {
			return &StudioExecutionResult{
				GatewayTaskID:    "gw_vid_999",
				GatewayBilled:    true,
				Protocol:         "task_plugin",
				Status:           TaskStatusRunning,
				Progress:         25,
				PreDeductedQuota: 15_000,
			}, nil
		},
		TaskSync: func(_ context.Context, _ int, _ string, gatewayTaskID string) (*GatewayTaskSyncResult, error) {
			if gatewayTaskID == "gw_vid_999" {
				return &GatewayTaskSyncResult{
					Found:             true,
					Status:            TaskStatusSucceeded,
					Progress:          100,
					ActualDurationSec: 10,
					Outputs: []StudioTaskOutput{{
						Kind: "video",
						URL:  "https://cdn.example.com/vid-999.mp4",
					}},
				}, nil
			}
			return &GatewayTaskSyncResult{Found: false}, nil
		},
	})
	t.Cleanup(func() { ReplaceExecutors(prevExecs) })

	// Submit image task for User A
	imgTask, err := SubmitImageGeneration(ctx, db, userA.Id, ImageGenerateRequest{
		ModelName:    "gpt-image-1",
		Prompt:       "Cyberpunk alley neon rain",
		Count:        2,
		AspectRatio:  "16:9",
		Resolution:   "2K",
		Transparent:  true,
		OutputFormat: "JPEG", // must cascade-lock to PNG!
		ReferenceAssets: []StudioRefAsset{{
			AssetID: "ast_ref_1",
			URL:     "/api/mowan/workspace/assets/ast_ref_1/content",
			Kind:    "image",
			Slot:    "reference",
		}},
	})
	require.NoError(t, err)
	assert.Equal(t, TaskStatusSucceeded, imgTask.Status)
	assert.Equal(t, "PNG", imgTask.Params["output_format"])
	assert.Len(t, imgTask.ReferenceAssets, 1)

	// Submit running Smart Duration video task for User A
	vidTask, err := SubmitVideoGeneration(ctx, db, userA.Id, VideoGenerateRequest{
		ModelName:           "seedance-2.0",
		Flow:                "text",
		Prompt:              "Drone flyover snow peaks",
		Duration:            -1,
		SmartDurationMaxSec: 30,
		AspectRatio:         "16:9",
		Resolution:          "1080p",
		Cameras:             []string{"drone", "push_in"},
	})
	require.NoError(t, err)
	assert.True(t, vidTask.SmartDuration)
	assert.Equal(t, int64(15_000), vidTask.PreDeductedQuota)

	// List tasks with scope=current + dynamic filters; listing syncs running video task to succeeded + settles 10s!
	allTasks, err := ListStudioTasks(ctx, db, userA.Id, TaskListQuery{Scope: "all"})
	require.NoError(t, err)
	assert.Len(t, allTasks, 2)

	byRatio, err := ListStudioTasks(ctx, db, userA.Id, TaskListQuery{
		Scope:       "current",
		ModelName:   "gpt-image-1",
		Category:    "image",
		AspectRatio: "16:9",
		Resolution:  "2K",
	})
	require.NoError(t, err)
	require.Len(t, byRatio, 1)
	assert.Equal(t, imgTask.ID, byRatio[0].ID)

	// Owner isolation: User B sees 0 tasks & cannot cancel User A's task
	userBTasks, err := ListStudioTasks(ctx, db, userB.Id, TaskListQuery{Scope: "all"})
	require.NoError(t, err)
	assert.Empty(t, userBTasks)

	// Profile Center "My Works" linkage (Wave-1 RegisterWorksProvider + RegisterWorksDeleter)
	works, err := workspace.ListUserWorks(ctx, db, userA.Id, "all", "all")
	require.NoError(t, err)
	assert.GreaterOrEqual(t, len(works), 2)

	// Create a queued task to verify CancelStudioTask + refund
	queued := &StudioTask{
		ID:               "svid_cancel_me",
		UserID:           userA.Id,
		Category:         "video",
		ModelName:        "seedance-2.0",
		Status:           TaskStatusQueued,
		PreDeductedQuota: 4_000,
		RefundStatus:     RefundStatusNone,
	}
	require.NoError(t, db.Create(queued).Error)
	_, err = CancelStudioTask(ctx, db, userB.Id, queued.ID)
	require.Error(t, err, "user B must not cancel user A task")

	cancelled, err := CancelStudioTask(ctx, db, userA.Id, queued.ID)
	require.NoError(t, err)
	assert.Equal(t, TaskStatusCancelled, cancelled.Status)
	assert.Equal(t, RefundStatusRefunded, cancelled.RefundStatus)

	// Clear failed/cancelled tasks leaves succeeded intact
	cleared, err := ClearStudioTasks(ctx, db, userA.Id, "failed", "", "")
	require.NoError(t, err)
	assert.Equal(t, int64(1), cleared)

	// Delete work via Wave-1 BatchDeleteUserWorks removes underlying studio task cleanly
	_, err = workspace.BatchDeleteUserWorks(ctx, db, userA.Id, []string{"studio:" + imgTask.ID + ":0"})
	require.NoError(t, err)
	remaining, err := ListStudioTasks(ctx, db, userA.Id, TaskListQuery{Scope: "all", Category: "image"})
	require.NoError(t, err)
	assert.Empty(t, remaining)
}

func TestA13ImageValidationCascadesAndPromptExpertMissingRefGuard(t *testing.T) {
	ctx := context.Background()
	db := newStudiosTestDB(t)
	user := seedTestUser(t, db, 203, 50_000)

	// Count hard cap 1..50
	_, err := ValidateAndNormalizeImageRequest(&ImageGenerateRequest{ModelName: "img", Prompt: "cat", Count: 51})
	require.Error(t, err)
	_, err = ValidateAndNormalizeImageRequest(&ImageGenerateRequest{ModelName: "img", Prompt: "cat", Count: -1})
	require.Error(t, err)
	_, err = ValidateAndNormalizeImageRequest(&ImageGenerateRequest{ModelName: "img", Prompt: "cat", Count: 50})
	require.NoError(t, err)

	// Custom aspect ratio <= 3:1
	_, err = ValidateAndNormalizeImageRequest(&ImageGenerateRequest{
		ModelName: "img", Prompt: "panoramic", AspectRatio: "custom", CustomRatioW: 4, CustomRatioH: 1,
	})
	require.Error(t, err)
	_, err = ValidateAndNormalizeImageRequest(&ImageGenerateRequest{
		ModelName: "img", Prompt: "tall", AspectRatio: "custom", CustomRatioW: 1, CustomRatioH: 4,
	})
	require.Error(t, err)
	okCustom := &ImageGenerateRequest{
		ModelName: "img", Prompt: "ok", AspectRatio: "custom", CustomRatioW: 3, CustomRatioH: 1,
	}
	_, err = ValidateAndNormalizeImageRequest(okCustom)
	require.NoError(t, err)
	assert.Equal(t, "3:1", okCustom.AspectRatio)

	// Adaptive ratio + adaptive res -> resolves 1K default; Transparent -> PNG lock; GIF -> GIF lock
	reqAdaptive := &ImageGenerateRequest{ModelName: "img", Prompt: "test", AspectRatio: "adaptive", Resolution: "adaptive"}
	sz, err := ValidateAndNormalizeImageRequest(reqAdaptive)
	require.NoError(t, err)
	assert.Equal(t, "1024x1024", sz)

	reqTrans := &ImageGenerateRequest{ModelName: "img", Prompt: "icon", Transparent: true, OutputFormat: "WEBP"}
	_, err = ValidateAndNormalizeImageRequest(reqTrans)
	require.NoError(t, err)
	assert.Equal(t, "PNG", reqTrans.OutputFormat)

	reqGif := &ImageGenerateRequest{ModelName: "img", Prompt: "loop", OutputFormat: "GIF", Transparent: true}
	_, err = ValidateAndNormalizeImageRequest(reqGif)
	require.NoError(t, err)
	// Transparent takes priority before GIF lock when both set; without transparent, GIF locks adaptive
	reqGifPure := &ImageGenerateRequest{ModelName: "img", Prompt: "loop", OutputFormat: "GIF"}
	_, err = ValidateAndNormalizeImageRequest(reqGifPure)
	require.NoError(t, err)
	assert.Equal(t, "GIF", reqGifPure.OutputFormat)
	assert.Equal(t, "adaptive", reqGifPure.AspectRatio)

	// 3-Column Prompt Expert CRUD + Missing-Ref Guard + Real Text Completion + History
	prevExecs := ReplaceExecutors(ExecutorSet{
		TextCompletion: func(_ context.Context, req TextCompletionRequest) (*TextCompletionResult, error) {
			return &TextCompletionResult{
				Text:      "Ultra-detailed studio product shot, rim lighting\nRECOMMENDED_CAMERAS: push_in, orbit_360",
				ModelName: req.ModelName,
				QuotaCost: 120,
			}, nil
		},
	})
	t.Cleanup(func() { ReplaceExecutors(prevExecs) })

	customExp, err := CreateUserPromptExpert(ctx, db, user.Id, PromptExpertInput{
		Kind:         "video",
		Name:         "Two-Ref Director",
		Description:  "Needs 2 reference frames",
		SystemPrompt: "Write cinematic video prompts.",
		RequiresRef:  true,
		MinRefImages: 2,
	})
	require.NoError(t, err)

	// Missing-ref guard rejects when fewer than 2 refs attached!
	_, err = GenerateExpertPrompt(ctx, db, user.Id, GenerateExpertPromptRequest{
		Kind:            "video",
		ExpertID:        customExp.ID,
		Idea:            "Hero leaps across rooftops",
		ModelName:       "gpt-4o",
		ReferenceAssets: []StudioRefAsset{{URL: "/ref1.png"}},
		RecommendCamera: true,
	})
	require.Error(t, err)

	// With 2 refs attached -> succeeds, parses recommended cameras, and writes versioned history!
	genRes, err := GenerateExpertPrompt(ctx, db, user.Id, GenerateExpertPromptRequest{
		Kind:            "video",
		ExpertID:        customExp.ID,
		Idea:            "Hero leaps across rooftops",
		ModelName:       "gpt-4o",
		ReferenceAssets: []StudioRefAsset{{URL: "/ref1.png"}, {URL: "/ref2.png"}},
		RecommendCamera: true,
	})
	require.NoError(t, err)
	assert.Contains(t, genRes.Prompt, "Ultra-detailed")
	assert.Equal(t, []string{"push_in", "orbit_360"}, genRes.RecommendedCameras)

	var hist []PromptExpertHistory
	require.NoError(t, db.Where("user_id = ? AND kind = ?", user.Id, "video").Find(&hist).Error)
	require.Len(t, hist, 1)
	assert.Equal(t, customExp.ID, hist[0].ExpertID)
}

func TestA14Video12FlowsAndCameraPlazaRules(t *testing.T) {
	assert.Len(t, AllowedVideoFlows, 12)
	assert.Len(t, ValidCameraPresetKeys, 23)

	// Fixed camera mutual exclusion & max 3 cap
	_, err := ValidateCameraMovements([]string{"fixed", "push_in"})
	require.Error(t, err)
	_, err = ValidateCameraMovements([]string{"push_in", "pan_left", "rise", "drone"})
	require.Error(t, err)
	cams, err := ValidateCameraMovements([]string{"push_in", "pan_left", "rise"})
	require.NoError(t, err)
	assert.Equal(t, []string{"push_in", "pan_left", "rise"}, cams)

	// Flow slot checks: first-last missing lastFrame -> error; with both -> ok
	_, _, err = ValidateVideoRequest(&VideoGenerateRequest{
		ModelName: "kling", Flow: "first-last", Prompt: "morph", Duration: 5,
		ReferenceAssets: []StudioRefAsset{{Slot: "firstFrame", Kind: "image", URL: "/a.png"}},
	})
	require.Error(t, err)

	_, _, err = ValidateVideoRequest(&VideoGenerateRequest{
		ModelName: "kling", Flow: "first-last", Prompt: "morph", Duration: 5,
		ReferenceAssets: []StudioRefAsset{
			{Slot: "firstFrame", Kind: "image", URL: "/a.png"},
			{Slot: "lastFrame", Kind: "image", URL: "/b.png"},
		},
	})
	require.NoError(t, err)

	// Single reference media duration > 300s rejected; == 300s accepted
	_, _, err = ValidateVideoRequest(&VideoGenerateRequest{
		ModelName: "kling", Flow: "edit", Prompt: "cyberpunk", Duration: 5,
		ReferenceAssets: []StudioRefAsset{{Slot: "referenceVideo", Kind: "video", URL: "/v.mp4", DurationSec: 301}},
	})
	require.Error(t, err)

	_, _, err = ValidateVideoRequest(&VideoGenerateRequest{
		ModelName: "kling", Flow: "extend", Prompt: "continue", Duration: 5,
		ReferenceAssets: []StudioRefAsset{{Slot: "referenceVideo", Kind: "video", URL: "/v.mp4", DurationSec: 300}},
	})
	require.NoError(t, err)
}

func TestA15LyricsCatalogDualSlotVoiceCloneActivationAnd7DayExpiry(t *testing.T) {
	ctx := context.Background()
	db := newStudiosTestDB(t)
	user := seedTestUser(t, db, 204, 1_000_000)

	// Configure Stage-1 creation fee ($0.10 = 50,000 quota) & Stage-2 activation fee ($0.50 = 250,000 quota)
	fees, err := SaveVoiceCloneFeeConfig(db, 0.10, 0.50, 7)
	require.NoError(t, err)
	assert.Equal(t, int64(50_000), fees.CreationQuota)
	assert.Equal(t, int64(250_000), fees.ActivationQuota)

	// 1. Catalog invariants (>= 38 preset voices across 7 categories) & CJK 2-char billing counter
	assert.GreaterOrEqual(t, len(PresetVoices), 38)
	assert.Equal(t, 6, EstimateTTSBillableChars("你好AB"))

	// 2. Structured AI Lyrics generation
	prevExecs := ReplaceExecutors(ExecutorSet{
		TextCompletion: func(_ context.Context, req TextCompletionRequest) (*TextCompletionResult, error) {
			return &TextCompletionResult{
				Text:      "Title: Neon Horizon\n[Verse 1]\nCity lights reflect the rain\n[Chorus]\nDriving through the neon dawn",
				ModelName: req.ModelName,
				QuotaCost: 80,
			}, nil
		},
		AudioTTS: func(_ context.Context, req AudioTTSSubmitRequest) (*StudioExecutionResult, error) {
			return &StudioExecutionResult{
				Protocol: "tts",
				Status:   TaskStatusSucceeded,
				Progress: 100,
				Outputs:  []StudioTaskOutput{{Kind: "audio", URL: "/api/mowan/workspace/assets/tts-1/content"}},
			}, nil
		},
	})
	t.Cleanup(func() { ReplaceExecutors(prevExecs) })

	lyricsRes, err := GenerateStructuredLyrics(ctx, db, user.Id, GenerateLyricsRequest{
		ModelName:   "gpt-4o",
		Description: "synthwave midnight drive",
	})
	require.NoError(t, err)
	assert.Equal(t, "Neon Horizon", lyricsRes.Title)
	assert.Contains(t, lyricsRes.Lyrics, "[Chorus]")

	// 3. Dual-slot voice clone strict validation:
	store, err := workspace.NewLocalFSBlobStore(t.TempDir())
	require.NoError(t, err)
	shortWAV := makeTestWAV(5.0)  // < 10s -> rejected
	validSrc := makeTestWAV(15.0) // 10s..300s -> valid
	longPrompt := makeTestWAV(10.0)
	validPrompt := makeTestWAV(4.0)

	// 3a. Source < 10s rejected
	_, err = CreateClonedVoice(ctx, db, store, CreateClonedVoiceInput{
		UserID: user.Id, Name: "TooShort", SourceFilename: "short.wav", SourceBytes: shortWAV,
	})
	require.Error(t, err)

	// 3b. Spoofed HTML/text file rejected
	_, err = CreateClonedVoice(ctx, db, store, CreateClonedVoiceInput{
		UserID: user.Id, Name: "Spoof", SourceFilename: "fake.mp3", SourceBytes: []byte("<html><script>alert(1)</script></html>"),
	})
	require.Error(t, err)

	// 3c. Prompt audio without mandatory risk warning ack -> rejected!
	_, err = CreateClonedVoice(ctx, db, store, CreateClonedVoiceInput{
		UserID: user.Id, Name: "NoAck", SourceFilename: "src.wav", SourceBytes: validSrc,
		PromptFilename: "prompt.wav", PromptBytes: validPrompt, PromptWarningAcked: false,
	})
	require.Error(t, err)

	// 3d. Prompt audio > 8s even with ack -> rejected!
	_, err = CreateClonedVoice(ctx, db, store, CreateClonedVoiceInput{
		UserID: user.Id, Name: "LongPrompt", SourceFilename: "src.wav", SourceBytes: validSrc,
		PromptFilename: "prompt.wav", PromptBytes: longPrompt, PromptWarningAcked: true,
	})
	require.Error(t, err)

	// 3e. Valid dual-slot clone with ack -> succeeds, charges Stage-1 creation fee (50,000), sets pending_activation + 7-day expiry!
	baseTime := time.Date(2026, 6, 1, 12, 0, 0, 0, time.UTC)
	cloned, err := CreateClonedVoice(ctx, db, store, CreateClonedVoiceInput{
		UserID: user.Id, Name: "Studio Host", SourceFilename: "src.wav", SourceBytes: validSrc,
		PromptFilename: "prompt.wav", PromptBytes: validPrompt, PromptWarningAcked: true, Now: baseTime,
	})
	require.NoError(t, err)
	assert.Equal(t, VoiceStatusPendingActivation, cloned.Status)
	require.NotNil(t, cloned.ExpiresAt)
	assert.True(t, cloned.PromptWarningAcked)

	var uAfterCreate model.User
	require.NoError(t, db.First(&uAfterCreate, user.Id).Error)
	assert.Equal(t, 950_000, uAfterCreate.Quota)

	// 4. Concurrent / repeated Stage-2 activation charges ONCE (250,000) and promotes permanently!
	var wg sync.WaitGroup
	var chargedTotal int64
	var mu sync.Mutex
	for range 3 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			_, charged, actErr := ActivateClonedVoiceForSynthesis(ctx, db, user.Id, cloned.ID, baseTime.Add(24*time.Hour))
			if actErr == nil {
				mu.Lock()
				chargedTotal += charged
				mu.Unlock()
			}
		}()
	}
	wg.Wait()
	assert.Equal(t, int64(250_000), chargedTotal, "activation fee MUST be charged strictly once")

	// Subsequent TTS call with activated voice charges 0 activation fee and keeps ExpiresAt == nil!
	_, err = SubmitTTSSynthesis(ctx, db, user.Id, TTSGenerateRequest{
		ModelName:     "tts-1-hd",
		Text:          "Hello cloned voice",
		ClonedVoiceID: cloned.ID,
		Speed:         1.1,
		OutputFormat:  "mp3",
	})
	require.NoError(t, err)

	var activatedRow ClonedVoice
	require.NoError(t, db.First(&activatedRow, "id = ?", cloned.ID).Error)
	assert.Equal(t, VoiceStatusActivePermanent, activatedRow.Status)
	assert.Nil(t, activatedRow.ExpiresAt)

	// 5. Create a second unused cloned voice -> advance clock past 7 days -> ExpireUnusedClonedVoices marks ONLY unused expired!
	unused, err := CreateClonedVoice(ctx, db, store, CreateClonedVoiceInput{
		UserID: user.Id, Name: "Unused Voice", SourceFilename: "src2.wav", SourceBytes: validSrc, Now: baseTime,
	})
	require.NoError(t, err)

	expiredCount, err := ExpireUnusedClonedVoices(ctx, db, baseTime.Add(8*24*time.Hour))
	require.NoError(t, err)
	assert.Equal(t, int64(1), expiredCount)

	// Unused voice is now expired and blocked from TTS
	_, _, err = ActivateClonedVoiceForSynthesis(ctx, db, user.Id, unused.ID, baseTime.Add(8*24*time.Hour))
	require.Error(t, err)
	assert.True(t, errors.Is(err, err) && err.Error() != "")

	// Permanently activated voice is NEVER expired!
	var stillPerm ClonedVoice
	require.NoError(t, db.First(&stillPerm, "id = ?", cloned.ID).Error)
	assert.Equal(t, VoiceStatusActivePermanent, stillPerm.Status)
}

func TestHandleCreateClonedVoicePromptAudioOversizeReturns400(t *testing.T) {
	gin.SetMode(gin.TestMode)
	db := newStudiosTestDB(t)
	user := seedTestUser(t, db, 209, 1_000_000)

	var body bytes.Buffer
	writer := multipart.NewWriter(&body)
	require.NoError(t, writer.WriteField("name", "OversizePromptVoice"))
	require.NoError(t, writer.WriteField("prompt_warning_acked", "true"))

	srcPart, err := writer.CreateFormFile("source_audio", "source.wav")
	require.NoError(t, err)
	_, err = srcPart.Write(makeTestWAV(15.0))
	require.NoError(t, err)

	// Upload a >20MB prompt_audio file — MUST return HTTP 400 (never silently swallowed!)
	promptPart, err := writer.CreateFormFile("prompt_audio", "huge_prompt.wav")
	require.NoError(t, err)
	oversize := make([]byte, CloneMaxFileBytes+1024)
	copy(oversize, makeTestWAV(2.0))
	_, err = promptPart.Write(oversize)
	require.NoError(t, err)
	require.NoError(t, writer.Close())

	rec := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(rec)
	c.Set("id", user.Id)
	req := httptest.NewRequest(http.MethodPost, "/api/mowan/workspace/studios/voices/clone", &body)
	req.Header.Set("Content-Type", writer.FormDataContentType())
	c.Request = req

	HandleCreateClonedVoice(c)
	assert.Equal(t, http.StatusBadRequest, rec.Code)
	assert.Contains(t, rec.Body.String(), "20 MB")
}

func TestImageModeAndTTSVoiceGenderPersistence(t *testing.T) {
	ctx := context.Background()
	db := newStudiosTestDB(t)
	user := seedTestUser(t, db, 210, 500_000)

	prevExecs := ReplaceExecutors(ExecutorSet{
		Image: func(_ context.Context, req ImageSubmitRequest) (*StudioExecutionResult, error) {
			return &StudioExecutionResult{Protocol: "openai_images", Status: TaskStatusSucceeded, Progress: 100}, nil
		},
		AudioTTS: func(_ context.Context, req AudioTTSSubmitRequest) (*StudioExecutionResult, error) {
			return &StudioExecutionResult{Protocol: "tts", Status: TaskStatusSucceeded, Progress: 100}, nil
		},
	})
	t.Cleanup(func() { ReplaceExecutors(prevExecs) })

	gifTask, err := SubmitImageGeneration(ctx, db, user.Id, ImageGenerateRequest{
		ModelName: "gpt-image-1",
		Prompt:    "Dancing neon cat",
		Mode:      "gif",
	})
	require.NoError(t, err)
	assert.Equal(t, "gif", gifTask.Params["mode"])
	assert.Equal(t, "GIF", gifTask.Params["output_format"])

	ttsTask, err := SubmitTTSSynthesis(ctx, db, user.Id, TTSGenerateRequest{
		ModelName:   "tts-1-hd",
		Text:        "Hello world",
		VoiceID:     "voice-01",
		VoiceGender: "f",
		Pitch:       "bright",
		SoundEffect: "robotic",
	})
	require.NoError(t, err)
	assert.Equal(t, "female", ttsTask.Params["voice_gender"])
	assert.Equal(t, "bright", ttsTask.Params["pitch"])
	assert.Equal(t, "robotic", ttsTask.Params["sound_effect"])
}

func performStudioJSONRequest(t *testing.T, userID int, method, path string, handler gin.HandlerFunc, body map[string]any) *httptest.ResponseRecorder {
	t.Helper()
	raw, err := common.Marshal(body)
	require.NoError(t, err)
	rec := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(rec)
	c.Set("id", userID)
	req := httptest.NewRequest(method, path, bytes.NewReader(raw))
	req.Header.Set("Content-Type", "application/json")
	c.Request = req
	handler(c)
	return rec
}

func TestAsyncStudioSubmissionsImmediateAckIdempotencyCancelRefundAndStaleRecovery(t *testing.T) {
	gin.SetMode(gin.TestMode)
	ctx := context.Background()
	db := newStudiosTestDB(t)
	user := seedTestUser(t, db, 220, 100_000)

	var (
		imgCalls     atomic.Int32
		imgEntered   = make(chan struct{}, 1)
		releaseImage = make(chan struct{})

		vidEntered   = make(chan struct{}, 1)
		releaseVideo = make(chan struct{})

		musicCalls atomic.Int32
		ttsCalls   atomic.Int32
	)

	prevExecs := ReplaceExecutors(ExecutorSet{
		Image: func(_ context.Context, req ImageSubmitRequest) (*StudioExecutionResult, error) {
			imgCalls.Add(1)
			select {
			case imgEntered <- struct{}{}:
			default:
			}
			<-releaseImage
			return &StudioExecutionResult{
				Protocol: "openai_images",
				Status:   TaskStatusSucceeded,
				Progress: 100,
				Outputs: []StudioTaskOutput{{
					Kind:  "image",
					URL:   "https://cdn.example.com/async-img.png",
					Title: req.ModelName + " #1",
				}},
			}, nil
		},
		Video: func(_ context.Context, req VideoSubmitRequest) (*StudioExecutionResult, error) {
			// Simulate gateway creating model.Task and pre-deducting 12,000 quota BEFORE returning GatewayTaskID.
			gwTask := &model.Task{
				TaskID:     "gw_late_cancel_1",
				UserId:     user.Id,
				Platform:   "doubao",
				Action:     "video",
				Status:     model.TaskStatusInProgress,
				Progress:   "10%",
				Quota:      12_000,
				SubmitTime: time.Now().Unix(),
			}
			_ = db.Create(gwTask).Error
			_ = db.Model(&model.User{}).Where("id = ?", user.Id).Update("quota", 88_000).Error

			select {
			case vidEntered <- struct{}{}:
			default:
			}
			<-releaseVideo
			return &StudioExecutionResult{
				GatewayTaskID:    "gw_late_cancel_1",
				GatewayBilled:    true,
				Protocol:         "task_plugin",
				Status:           TaskStatusRunning,
				Progress:         15,
				PreDeductedQuota: 12_000,
			}, nil
		},
		AudioMusic: func(_ context.Context, _ AudioMusicSubmitRequest) (*StudioExecutionResult, error) {
			musicCalls.Add(1)
			return nil, errors.New("upstream suno busy")
		},
		AudioTTS: func(_ context.Context, req AudioTTSSubmitRequest) (*StudioExecutionResult, error) {
			ttsCalls.Add(1)
			return &StudioExecutionResult{
				Protocol: "tts",
				Status:   TaskStatusSucceeded,
				Progress: 100,
				Outputs: []StudioTaskOutput{{
					Kind:  "audio",
					URL:   "/api/mowan/workspace/assets/tts-async/content",
					Title: req.ModelName,
				}},
			}, nil
		},
	})
	t.Cleanup(func() {
		select {
		case <-releaseImage:
		default:
			close(releaseImage)
		}
		select {
		case <-releaseVideo:
		default:
			close(releaseVideo)
		}
		WaitAllAsyncStudioRunsForTest()
		ReplaceExecutors(prevExecs)
	})

	// 1. Zero-orphan rejection on unauthorized model & invalid count.
	badModelRec := performStudioJSONRequest(t, user.Id, http.MethodPost, "/api/mowan/workspace/studios/image/generate", HandleImageGenerate, map[string]any{
		"model_name": "unauthorized-image-model",
		"prompt":     "Should fail before task insert",
	})
	require.Equal(t, http.StatusBadRequest, badModelRec.Code)
	badCountRec := performStudioJSONRequest(t, user.Id, http.MethodPost, "/api/mowan/workspace/studios/image/generate", HandleImageGenerate, map[string]any{
		"model_name": "gpt-image-1",
		"prompt":     "Invalid count",
		"count":      999,
	})
	require.Equal(t, http.StatusBadRequest, badCountRec.Code)
	var orphanCount int64
	require.NoError(t, db.Model(&StudioTask{}).Where("user_id = ?", user.Id).Count(&orphanCount).Error)
	assert.Equal(t, int64(0), orphanCount, "validation/permission errors must never create orphan studio tasks")

	// 2. Image async immediate HTTP 200 ack + 5-way concurrent double-click idempotency!
	const imgClientID = "cli_img_idem_001"
	const concurrency = 5
	type httpRes struct {
		code int
		id   string
		st   string
	}
	results := make([]httpRes, concurrency)
	var wg sync.WaitGroup
	start := time.Now()
	for i := range concurrency {
		idx := i
		wg.Add(1)
		go func() {
			defer wg.Done()
			raw, _ := common.Marshal(map[string]any{
				"model_name":     "gpt-image-1",
				"prompt":         "Golden sunset lighthouse",
				"aspect_ratio":   "16:9",
				"resolution":     "2K",
				"client_task_id": imgClientID,
			})
			rec := httptest.NewRecorder()
			c, _ := gin.CreateTestContext(rec)
			c.Set("id", user.Id)
			req := httptest.NewRequest(http.MethodPost, "/api/mowan/workspace/studios/image/generate", bytes.NewReader(raw))
			req.Header.Set("Content-Type", "application/json")
			c.Request = req
			HandleImageGenerate(c)
			var env struct {
				Success bool          `json:"success"`
				Data    StudioTaskDTO `json:"data"`
			}
			_ = common.Unmarshal(rec.Body.Bytes(), &env)
			results[idx] = httpRes{code: rec.Code, id: env.Data.ID, st: env.Data.Status}
		}()
	}
	wg.Wait()
	elapsed := time.Since(start)
	assert.Less(t, elapsed, 2*time.Second, "HandleImageGenerate must return immediately without blocking on upstream generation")

	firstID := results[0].id
	require.NotEmpty(t, firstID)
	for i, r := range results {
		require.Equal(t, http.StatusOK, r.code, "goroutine %d should succeed", i)
		assert.Equal(t, firstID, r.id, "all concurrent double-clicks must map to the exact same deterministic task ID")
		assert.Contains(t, []string{TaskStatusQueued, TaskStatusRunning}, r.st)
	}

	select {
	case <-imgEntered:
	case <-time.After(2 * time.Second):
		t.Fatal("timed out waiting for background image executor")
	}
	close(releaseImage)
	WaitAllAsyncStudioRunsForTest()
	assert.Equal(t, int32(1), imgCalls.Load(), "image executor must be called strictly once across 5 concurrent double-clicks")

	var doneImg StudioTask
	require.NoError(t, db.First(&doneImg, "id = ?", firstID).Error)
	assert.Equal(t, TaskStatusSucceeded, doneImg.Status)
	assert.Equal(t, 100, doneImg.Progress)
	doneImgDTO := toStudioTaskDTO(&doneImg)
	require.Len(t, doneImgDTO.Outputs, 1)
	assert.Equal(t, "https://cdn.example.com/async-img.png", doneImgDTO.Outputs[0].URL)

	// 3. Video async submission cancelled MID-FLIGHT while gateway task is being created -> zero leaked quota!
	vidRec := performStudioJSONRequest(t, user.Id, http.MethodPost, "/api/mowan/workspace/studios/video/generate", HandleVideoGenerate, map[string]any{
		"model_name":     "seedance-2.0",
		"flow":           "text",
		"prompt":         "Aerial mountain clouds",
		"duration":       5,
		"client_task_id": "cli_vid_cancel_001",
	})
	require.Equal(t, http.StatusOK, vidRec.Code)
	var vidEnv struct {
		Success bool          `json:"success"`
		Data    StudioTaskDTO `json:"data"`
	}
	require.NoError(t, common.Unmarshal(vidRec.Body.Bytes(), &vidEnv))
	require.Equal(t, TaskStatusQueued, vidEnv.Data.Status)

	select {
	case <-vidEntered:
	case <-time.After(2 * time.Second):
		t.Fatal("timed out waiting for background video executor")
	}

	// User clicks Cancel BEFORE executeStudioVideo returns GatewayTaskID!
	cancelledDTO, err := CancelStudioTask(ctx, db, user.Id, vidEnv.Data.ID)
	require.NoError(t, err)
	assert.Equal(t, TaskStatusCancelled, cancelledDTO.Status)

	// Now release executeStudioVideo returning GatewayTaskID="gw_late_cancel_1" with PreDeductedQuota=12,000.
	close(releaseVideo)
	WaitAllAsyncStudioRunsForTest()

	var reconciledVid StudioTask
	require.NoError(t, db.First(&reconciledVid, "id = ?", vidEnv.Data.ID).Error)
	assert.Equal(t, TaskStatusCancelled, reconciledVid.Status, "late upstream response must never overwrite cancelled status")
	assert.Equal(t, "gw_late_cancel_1", reconciledVid.GatewayTaskID)
	assert.Equal(t, RefundStatusRefunded, reconciledVid.RefundStatus)
	assert.Equal(t, int64(12_000), reconciledVid.RefundedQuota)

	var gwRow model.Task
	require.NoError(t, db.First(&gwRow, "task_id = ?", "gw_late_cancel_1").Error)
	assert.Equal(t, string(model.TaskStatusFailure), string(gwRow.Status))

	var userAfterRefund model.User
	require.NoError(t, db.First(&userAfterRefund, user.Id).Error)
	assert.Equal(t, 100_000, userAfterRefund.Quota, "late cancel must refund pre-deducted gateway quota back to full balance")

	// 4. Audio Music async failure & Audio TTS async success + idempotent replay.
	musicRec := performStudioJSONRequest(t, user.Id, http.MethodPost, "/api/mowan/workspace/studios/audio/music", HandleMusicGenerate, map[string]any{
		"model_name":     "suno-v4",
		"mode":           "song",
		"title":          "Night Drive",
		"lyrics":         "[Verse]\nNeon rain",
		"style":          "Synthwave",
		"client_task_id": "cli_music_001",
	})
	require.Equal(t, http.StatusOK, musicRec.Code)
	var musicEnv struct {
		Data StudioTaskDTO `json:"data"`
	}
	require.NoError(t, common.Unmarshal(musicRec.Body.Bytes(), &musicEnv))
	assert.Equal(t, TaskStatusQueued, musicEnv.Data.Status)

	ttsRec1 := performStudioJSONRequest(t, user.Id, http.MethodPost, "/api/mowan/workspace/studios/audio/tts", HandleTTSGenerate, map[string]any{
		"model_name":     "tts-1-hd",
		"text":           "Async speech synthesis",
		"voice_id":       "voice-01",
		"client_task_id": "cli_tts_001",
	})
	require.Equal(t, http.StatusOK, ttsRec1.Code)
	var ttsEnv1 struct {
		Data StudioTaskDTO `json:"data"`
	}
	require.NoError(t, common.Unmarshal(ttsRec1.Body.Bytes(), &ttsEnv1))
	WaitAllAsyncStudioRunsForTest()

	// Replay same client_task_id for TTS must not invoke AudioTTS a second time.
	ttsRec2 := performStudioJSONRequest(t, user.Id, http.MethodPost, "/api/mowan/workspace/studios/audio/tts", HandleTTSGenerate, map[string]any{
		"model_name":     "tts-1-hd",
		"text":           "Async speech synthesis",
		"voice_id":       "voice-01",
		"client_task_id": "cli_tts_001",
	})
	require.Equal(t, http.StatusOK, ttsRec2.Code)
	var ttsEnv2 struct {
		Data StudioTaskDTO `json:"data"`
	}
	require.NoError(t, common.Unmarshal(ttsRec2.Body.Bytes(), &ttsEnv2))
	assert.Equal(t, ttsEnv1.Data.ID, ttsEnv2.Data.ID)
	assert.Equal(t, TaskStatusSucceeded, ttsEnv2.Data.Status)
	assert.Equal(t, int32(1), ttsCalls.Load())
	assert.Equal(t, int32(1), musicCalls.Load())

	var failedMusic StudioTask
	require.NoError(t, db.First(&failedMusic, "id = ?", musicEnv.Data.ID).Error)
	assert.Equal(t, TaskStatusFailed, failedMusic.Status)
	assert.Contains(t, failedMusic.UpstreamError, "upstream suno busy")

	// 5. Stale local task (GatewayTaskID == "" and UpdatedAt older than grace window) reconciles cleanly on ListStudioTasks.
	staleTime := time.Now().Unix() - staleLocalStudioTaskGraceSec - 60
	staleTask := &StudioTask{
		ID:        "simg_stale_orphan",
		UserID:    user.Id,
		Category:  "image",
		ModelName: "gpt-image-1",
		Protocol:  "openai_images",
		Status:    TaskStatusRunning,
		Progress:  10,
		Prompt:    "Interrupted by restart",
		CreatedAt: staleTime,
		UpdatedAt: staleTime,
	}
	require.NoError(t, db.Create(staleTask).Error)
	listed, err := ListStudioTasks(ctx, db, user.Id, TaskListQuery{Scope: "all", Category: "image"})
	require.NoError(t, err)
	var foundStale *StudioTaskDTO
	for i := range listed {
		if listed[i].ID == "simg_stale_orphan" {
			foundStale = &listed[i]
			break
		}
	}
	require.NotNil(t, foundStale)
	assert.Equal(t, TaskStatusFailed, foundStale.Status)
	assert.Contains(t, foundStale.UpstreamError, "interrupted")

	// 6. Immediate context.Canceled executor on CancelStudioTask MUST NOT race to overwrite status with failed,
	//    and BatchDeleteStudioTasks MUST cancel in-flight local studio runs.
	ctxEntered := make(chan struct{})
	delEntered := make(chan struct{})
	delCancelled := make(chan struct{})
	ReplaceExecutors(ExecutorSet{
		Image: func(runCtx context.Context, req ImageSubmitRequest) (*StudioExecutionResult, error) {
			if req.Prompt == "Cancel race probe" {
				close(ctxEntered)
				<-runCtx.Done()
				return nil, runCtx.Err()
			}
			close(delEntered)
			<-runCtx.Done()
			close(delCancelled)
			return nil, runCtx.Err()
		},
	})
	cancelRaceDTO, err := SubmitImageGenerationAsync(ctx, db, user.Id, ImageGenerateRequest{
		ModelName:    "gpt-image-1",
		Prompt:       "Cancel race probe",
		ClientTaskID: "cli_cancel_race_probe",
	})
	require.NoError(t, err)
	select {
	case <-ctxEntered:
	case <-time.After(2 * time.Second):
		t.Fatal("timed out waiting for cancel race executor")
	}
	cancelledRace, err := CancelStudioTask(ctx, db, user.Id, cancelRaceDTO.ID)
	require.NoError(t, err, "CancelStudioTask must commit status=cancelled before cancelling runCtx")
	assert.Equal(t, TaskStatusCancelled, cancelledRace.Status)
	WaitAllAsyncStudioRunsForTest()
	var afterCancelRace StudioTask
	require.NoError(t, db.First(&afterCancelRace, "id = ?", cancelRaceDTO.ID).Error)
	assert.Equal(t, TaskStatusCancelled, afterCancelRace.Status, "background context.Canceled must never overwrite cancelled status with failed")

	delRaceDTO, err := SubmitImageGenerationAsync(ctx, db, user.Id, ImageGenerateRequest{
		ModelName:    "gpt-image-1",
		Prompt:       "Delete cancels run",
		ClientTaskID: "cli_delete_cancels_run",
	})
	require.NoError(t, err)
	select {
	case <-delEntered:
	case <-time.After(2 * time.Second):
		t.Fatal("timed out waiting for delete cancel executor")
	}
	deletedCount, err := BatchDeleteStudioTasks(ctx, db, user.Id, []string{delRaceDTO.ID})
	require.NoError(t, err)
	assert.Equal(t, int64(1), deletedCount)
	select {
	case <-delCancelled:
	case <-time.After(2 * time.Second):
		t.Fatal("BatchDeleteStudioTasks must cancel in-flight active studio run")
	}
	WaitAllAsyncStudioRunsForTest()
}

func TestRealPresetVoicePreviewPipelineW42(t *testing.T) {
	gin.SetMode(gin.TestMode)
	staticDir := t.TempDir()
	cacheDir := t.TempDir()
	ConfigureVoicePreviewPaths(staticDir, cacheDir, "")
	t.Cleanup(func() {
		ConfigureVoicePreviewPaths("", "", "")
		SetVoicePreviewHTTPClient(nil)
	})
	prevExecs := ReplaceExecutors(ExecutorSet{})
	t.Cleanup(func() { ReplaceExecutors(prevExecs) })

	serveSample := func(voiceID string, rangeHeader string) *httptest.ResponseRecorder {
		rec := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(rec)
		c.Set("id", 501)
		c.Params = gin.Params{{Key: "voice_id", Value: voiceID}}
		req := httptest.NewRequest(http.MethodGet, "/api/mowan/workspace/studios/voices/sample/"+voiceID, nil)
		if rangeHeader != "" {
			req.Header.Set("Range", rangeHeader)
		}
		c.Request = req
		HandleVoicePreviewSample(c)
		return rec
	}

	// 1. Unprovisioned voice returns clean 503 JSON error (NEVER synthetic sine-wave beep!)
	unavailRec := serveSample("voice-01", "")
	assert.Equal(t, http.StatusServiceUnavailable, unavailRec.Code)
	assert.Equal(t, "unavailable", unavailRec.Header().Get("X-Voice-Preview-Status"))
	assert.Contains(t, unavailRec.Header().Get("Content-Type"), "application/json")

	// Unknown voice returns 404
	notFoundRec := serveSample("voice-nonexistent", "")
	assert.Equal(t, http.StatusNotFound, notFoundRec.Code)

	// 2. Local static preset audio file takes top priority and supports HTTP Range requests
	wavSample := makeTestWAV(1.0)
	require.NoError(t, os.WriteFile(filepath.Join(staticDir, "voice-01.wav"), wavSample, 0o600))
	staticRec := serveSample("voice-01", "bytes=0-11")
	require.Equal(t, http.StatusPartialContent, staticRec.Code)
	assert.Equal(t, "static", staticRec.Header().Get("X-Voice-Preview-Source"))
	assert.Equal(t, "audio/wav", staticRec.Header().Get("Content-Type"))
	assert.Equal(t, wavSample[:12], staticRec.Body.Bytes())

	// 3. Optional first-time upstream TTS preview synthesizes once, persists to disk cache, and serves cache thereafter
	var synthCalls atomic.Int32
	ReplaceExecutors(ExecutorSet{
		VoicePreviewTTS: func(_ context.Context, req VoicePreviewTTSRequest) (*VoicePreviewTTSResult, error) {
			synthCalls.Add(1)
			assert.Equal(t, "voice-02", req.VoiceID)
			assert.NotEmpty(t, req.Text)
			return &VoicePreviewTTSResult{
				AudioBytes:  wavSample,
				ContentType: "audio/wav",
			}, nil
		},
	})
	firstTTSRec := serveSample("voice-02", "")
	require.Equal(t, http.StatusOK, firstTTSRec.Code)
	assert.Equal(t, "tts_cached", firstTTSRec.Header().Get("X-Voice-Preview-Source"))
	assert.Equal(t, int32(1), synthCalls.Load())

	// Second request hits persistent disk cache directly without invoking TTS again
	secondTTSRec := serveSample("voice-02", "")
	require.Equal(t, http.StatusOK, secondTTSRec.Code)
	assert.Equal(t, "cache", secondTTSRec.Header().Get("X-Voice-Preview-Source"))
	assert.Equal(t, int32(1), synthCalls.Load())

	// 4. Optional configured CDN base URL fetches & caches valid audio while rejecting non-audio payloads
	ReplaceExecutors(ExecutorSet{})
	cdnSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/voice-03.wav":
			w.Header().Set("Content-Type", "audio/wav")
			_, _ = w.Write(wavSample)
		case "/voice-04.mp3":
			w.Header().Set("Content-Type", "text/html")
			_, _ = w.Write([]byte("<html>error page</html>"))
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer cdnSrv.Close()
	ConfigureVoicePreviewPaths(staticDir, cacheDir, cdnSrv.URL)
	SetVoicePreviewHTTPClient(cdnSrv.Client())

	cdnRec := serveSample("voice-03", "")
	require.Equal(t, http.StatusOK, cdnRec.Code)
	assert.Equal(t, "cdn_cached", cdnRec.Header().Get("X-Voice-Preview-Source"))
	assert.Equal(t, wavSample, cdnRec.Body.Bytes())

	// Non-audio HTML response from CDN MUST be rejected cleanly with 503
	badCDNRec := serveSample("voice-04", "")
	assert.Equal(t, http.StatusServiceUnavailable, badCDNRec.Code)
}

func TestPromptExpertsUpgradeSeedMigrationRefOnlyOptimizeAndBatch(t *testing.T) {
	gin.SetMode(gin.TestMode)
	ctx := context.Background()
	db := newStudiosTestDB(t)
	user := seedTestUser(t, db, 260, 500_000)

	// 1. Verify all 65 official experts (34 image + 31 video) carry local static cover/avatar, tags, ref_note,
	//    and every referenced file exists under web/public/images/mowan/workspace/experts/.
	var official []PromptExpert
	require.NoError(t, db.Where("scope = ?", "official").Order("sort_order asc, id asc").Find(&official).Error)
	require.Len(t, official, 65)

	var imgCount, vidCount int
	repoRoot := filepath.Join("..", "..", "..")
	for _, exp := range official {
		if exp.Kind == "image" {
			imgCount++
		} else if exp.Kind == "video" {
			vidCount++
		}
		assert.True(t, strings.HasPrefix(exp.CoverURL, "/images/mowan/workspace/experts/"), "expert %s missing local cover_url", exp.ID)
		assert.True(t, strings.HasPrefix(exp.AvatarURL, "/images/mowan/workspace/experts/"), "expert %s missing local avatar_url", exp.ID)
		assert.NotEmpty(t, exp.Tags, "expert %s missing tags", exp.ID)
		assert.NotEmpty(t, exp.RefNote, "expert %s missing ref_note", exp.ID)

		coverDisk := filepath.Join(repoRoot, "web", "public", filepath.FromSlash(strings.TrimPrefix(exp.CoverURL, "/")))
		avatarDisk := filepath.Join(repoRoot, "web", "public", filepath.FromSlash(strings.TrimPrefix(exp.AvatarURL, "/")))
		_, errCover := os.Stat(coverDisk)
		_, errAvatar := os.Stat(avatarDisk)
		assert.NoError(t, errCover, "cover file missing on disk for %s: %s", exp.ID, coverDisk)
		assert.NoError(t, errAvatar, "avatar file missing on disk for %s: %s", exp.ID, avatarDisk)
	}
	assert.Equal(t, 34, imgCount)
	assert.Equal(t, 31, vidCount)

	// 2. Non-destructive metadata backfill on existing official rows preserves admin-edited system_prompt across repeated Migrate.
	target := official[0]
	const customAdminPrompt = "ADMIN CUSTOMIZED SYSTEM PROMPT MUST SURVIVE MIGRATION"
	require.NoError(t, db.Model(&PromptExpert{}).Where("id = ?", target.ID).Updates(map[string]any{
		"cover_url":     "",
		"avatar_url":    "",
		"tags_json":     "[]",
		"ref_note":      "",
		"system_prompt": customAdminPrompt,
	}).Error)
	require.NoError(t, Migrate(db))
	require.NoError(t, Migrate(db)) // idempotent 2nd run

	var reloaded PromptExpert
	require.NoError(t, db.First(&reloaded, "id = ?", target.ID).Error)
	assert.Equal(t, customAdminPrompt, reloaded.SystemPrompt, "migration backfill must never overwrite admin-customized system_prompt")
	assert.True(t, strings.HasPrefix(reloaded.CoverURL, "/images/mowan/workspace/experts/"))
	assert.True(t, strings.HasPrefix(reloaded.AvatarURL, "/images/mowan/workspace/experts/"))
	assert.NotEmpty(t, reloaded.Tags)
	assert.NotEmpty(t, reloaded.RefNote)

	// 3. 20,000 rune limit & max_ref_images validation.
	assert.Equal(t, 20000, MaxExpertPromptRunes)
	okInput := PromptExpertInput{
		Kind:         "image",
		Name:         "Long Prompt Expert",
		Category:     "任务型",
		SystemPrompt: strings.Repeat("创", 12000),
		MinRefImages: 1,
		MaxRefImages: 4,
		Tags:         []string{"写实", "电商"},
		RefNote:      "请上传一张清晰主体图",
	}
	require.NoError(t, validateExpertInput(&okInput))

	overLimit := okInput
	overLimit.SystemPrompt = strings.Repeat("a", MaxExpertPromptRunes+1)
	require.Error(t, validateExpertInput(&overLimit))

	badMax := okInput
	badMax.MinRefImages = 3
	badMax.MaxRefImages = 2
	require.Error(t, validateExpertInput(&badMax))

	// 4. Pure reference-image generation (blank idea + valid ref asset) & max_ref_images upper bound.
	boundedExpert := &PromptExpert{
		ID:           "exp_user_bounded_1",
		Kind:         "image",
		Scope:        "user",
		UserID:       user.Id,
		Name:         "Ref Only Bounded Expert",
		Category:     "任务型",
		SystemPrompt: "Write a clean visual prompt from reference images.",
		RequiresRef:  true,
		MinRefImages: 1,
		MaxRefImages: 2,
		Enabled:      true,
	}
	require.NoError(t, db.Create(boundedExpert).Error)

	var seenOptModel string
	prevExecs := ReplaceExecutors(ExecutorSet{
		TextCompletion: func(_ context.Context, req TextCompletionRequest) (*TextCompletionResult, error) {
			seenOptModel = req.ModelName
			return &TextCompletionResult{
				Text:      "Detailed cinematic prompt derived from uploaded references.",
				ModelName: req.ModelName,
				QuotaCost: 120,
			}, nil
		},
	})
	t.Cleanup(func() { ReplaceExecutors(prevExecs) })

	// Blank idea + 1 ref succeeds.
	genRes, err := GenerateExpertPrompt(ctx, db, user.Id, GenerateExpertPromptRequest{
		Kind:      "image",
		ExpertID:  boundedExpert.ID,
		Idea:      "   ",
		ModelName: "gpt-4o",
		ReferenceAssets: []StudioRefAsset{
			{AssetID: "a1", URL: "https://cdn.example.com/r1.png", Kind: "image", Slot: "referenceImage"},
		},
	})
	require.NoError(t, err)
	assert.Contains(t, genRes.Prompt, "Detailed cinematic prompt")
	assert.Equal(t, int64(120), genRes.QuotaCost)

	// Blank idea + 0 refs rejected.
	_, err = GenerateExpertPrompt(ctx, db, user.Id, GenerateExpertPromptRequest{
		Kind:      "image",
		ExpertID:  target.ID,
		Idea:      "",
		ModelName: "gpt-4o",
	})
	require.Error(t, err)

	// Exceeding max_ref_images (3 > 2) rejected.
	_, err = GenerateExpertPrompt(ctx, db, user.Id, GenerateExpertPromptRequest{
		Kind:      "image",
		ExpertID:  boundedExpert.ID,
		Idea:      "test",
		ModelName: "gpt-4o",
		ReferenceAssets: []StudioRefAsset{
			{AssetID: "a1", Kind: "image"},
			{AssetID: "a2", Kind: "image"},
			{AssetID: "a3", Kind: "image"},
		},
	})
	require.Error(t, err)

	// 4b. Follow-up refinement against an existing draft prompt + validation bounds.
	var seenFollowUpUserPrompt string
	prevFollowExecs := ReplaceExecutors(ExecutorSet{
		TextCompletion: func(_ context.Context, req TextCompletionRequest) (*TextCompletionResult, error) {
			seenFollowUpUserPrompt = req.UserPrompt
			seenOptModel = req.ModelName
			return &TextCompletionResult{
				Text:      "Revised sunset scene with a ginger cat sitting by the window.",
				ModelName: req.ModelName,
				QuotaCost: 135,
			}, nil
		},
	})

	followRes, err := GenerateExpertPrompt(ctx, db, user.Id, GenerateExpertPromptRequest{
		Kind:                "image",
		ExpertID:            target.ID,
		Idea:                "a girl by the sea",
		PreviousPrompt:      "A sunlit beach portrait with soft waves.",
		FollowUpInstruction: "把时间改成黄昏、加一只橘猫",
		ModelName:           "gpt-4o",
	})
	require.NoError(t, err)
	assert.Contains(t, seenFollowUpUserPrompt, "Current draft prompt:")
	assert.Contains(t, seenFollowUpUserPrompt, "A sunlit beach portrait with soft waves.")
	assert.Contains(t, seenFollowUpUserPrompt, "把时间改成黄昏、加一只橘猫")
	assert.Contains(t, followRes.Prompt, "Revised sunset scene")
	assert.Equal(t, int64(135), followRes.QuotaCost)
	assert.Contains(t, followRes.HistoryItem.Idea, "把时间改成黄昏、加一只橘猫")

	// Follow-up without previous prompt rejected.
	_, err = GenerateExpertPrompt(ctx, db, user.Id, GenerateExpertPromptRequest{
		Kind:                "image",
		ExpertID:            target.ID,
		FollowUpInstruction: "make it darker",
		ModelName:           "gpt-4o",
	})
	require.Error(t, err)

	// Over-limit follow-up instruction rejected.
	_, err = GenerateExpertPrompt(ctx, db, user.Id, GenerateExpertPromptRequest{
		Kind:                "image",
		ExpertID:            target.ID,
		PreviousPrompt:      "Draft prompt",
		FollowUpInstruction: strings.Repeat("x", MaxExpertFollowUpRunes+1),
		ModelName:           "gpt-4o",
	})
	require.Error(t, err)
	ReplaceExecutors(prevFollowExecs)

	// 5. AI Optimize Expert System Prompt (custom model, real gateway billing, input bound).
	optRes, err := OptimizeExpertPrompt(ctx, db, user.Id, OptimizeExpertPromptRequest{
		Kind:         "image",
		Name:         "Editorial Fashion",
		Description:  "Magazine photography prompt helper",
		SystemPrompt: "Write good fashion prompts.",
		ModelName:    "gpt-4o",
	})
	require.NoError(t, err)
	assert.Equal(t, "gpt-4o", seenOptModel)
	assert.Equal(t, "Write good fashion prompts.", optRes.OriginalPrompt)
	assert.NotEmpty(t, optRes.OptimizedPrompt)
	assert.Equal(t, int64(120), optRes.QuotaCost)

	_, err = OptimizeExpertPrompt(ctx, db, user.Id, OptimizeExpertPromptRequest{
		Kind:         "image",
		SystemPrompt: strings.Repeat("x", MaxExpertPromptRunes+1),
		ModelName:    "gpt-4o",
	})
	require.Error(t, err)

	// 6. Admin batch enable/disable official experts.
	batchIDs := []string{official[0].ID, official[1].ID}
	batchOffRec := performStudioJSONRequest(t, 1, http.MethodPost, "/api/mowan/admin/workspace/prompt-experts/batch", AdminBatchUpdatePromptExperts, map[string]any{
		"ids":     batchIDs,
		"enabled": false,
	})
	require.Equal(t, http.StatusOK, batchOffRec.Code, batchOffRec.Body.String())

	var disabledCount int64
	require.NoError(t, db.Model(&PromptExpert{}).Where("id IN ? AND enabled = ?", batchIDs, false).Count(&disabledCount).Error)
	assert.Equal(t, int64(2), disabledCount)

	batchOnRec := performStudioJSONRequest(t, 1, http.MethodPost, "/api/mowan/admin/workspace/prompt-experts/batch", AdminBatchUpdatePromptExperts, map[string]any{
		"ids":     batchIDs,
		"enabled": true,
	})
	require.Equal(t, http.StatusOK, batchOnRec.Code, batchOnRec.Body.String())
	var reEnabledCount int64
	require.NoError(t, db.Model(&PromptExpert{}).Where("id IN ? AND enabled = ?", batchIDs, true).Count(&reEnabledCount).Error)
	assert.Equal(t, int64(2), reEnabledCount)
}
