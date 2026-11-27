package controller

import (
	"bytes"
	"context"
	"encoding/json"
	"image"
	"image/color"
	"image/png"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/i18n"
	"github.com/QuantumNous/new-api/internal/mowan/studios"
	"github.com/QuantumNous/new-api/internal/mowan/workspace"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting"
	"github.com/QuantumNous/new-api/setting/ratio_setting"
	"github.com/QuantumNous/new-api/setting/system_setting"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func setupStudioRelayTestEnv(t *testing.T) *gorm.DB {
	t.Helper()
	require.NoError(t, i18n.Init())
	db := modelManagementDB(t, "sqlite", "")
	require.NoError(t, db.AutoMigrate(
		&model.Option{},
		&model.Token{},
		&model.Log{},
		&model.Task{},
		&model.Midjourney{},
		&model.QuotaData{},
		&model.UserSubscription{},
		&model.SubscriptionPlan{},
		&model.SubscriptionPreConsumeRecord{},
	))
	require.NoError(t, workspace.Migrate(db))

	prevLogDB := model.LOG_DB
	prevRedis := common.RedisEnabled
	prevGroups := setting.UserUsableGroups2JSONString()
	prevModelRatios := ratio_setting.ModelRatio2JSONString()
	prevModelPrices := ratio_setting.ModelPrice2JSONString()
	prevGroupRatios := ratio_setting.GroupRatio2JSONString()
	fetchSettings := system_setting.GetFetchSetting()
	prevFetchSettings := *fetchSettings

	model.LOG_DB = db
	common.RedisEnabled = false
	fetchSettings.AllowPrivateIp = true
	fetchSettings.AllowedPorts = []string{"1-65535"}

	t.Cleanup(func() {
		model.LOG_DB = prevLogDB
		common.RedisEnabled = prevRedis
		*fetchSettings = prevFetchSettings
		_ = setting.UpdateUserUsableGroupsByJSONString(prevGroups)
		_ = ratio_setting.UpdateModelRatioByJSONString(prevModelRatios)
		_ = ratio_setting.UpdateModelPriceByJSONString(prevModelPrices)
		_ = ratio_setting.UpdateGroupRatioByJSONString(prevGroupRatios)
		service.InitHttpClient()
	})
	service.InitHttpClient()
	require.NoError(t, setting.UpdateUserUsableGroupsByJSONString(`{"default":"Default"}`))
	require.NoError(t, ratio_setting.UpdateGroupRatioByJSONString(`{"default":1}`))
	require.NoError(t, ratio_setting.UpdateModelPriceByJSONString(`{
		"doubao-seedance-2-5-260628": 0.25,
		"sora-2": 0.10,
		"suno_music": 0.08,
		"music-2.5-plus": 0.06,
		"gpt-image-1": 0.04
	}`))
	return db
}

func makeTestPNGBytes(t *testing.T) []byte {
	t.Helper()
	img := image.NewRGBA(image.Rect(0, 0, 8, 8))
	for y := 0; y < 8; y++ {
		for x := 0; x < 8; x++ {
			img.Set(x, y, color.RGBA{R: 40, G: 120, B: 220, A: 255})
		}
	}
	var buf bytes.Buffer
	require.NoError(t, png.Encode(&buf, img))
	return buf.Bytes()
}

// TestStudioVideoRelayType61DoubaoSmartDurationAndSoraFallback verifies A12 & A14 end-to-end
// through REAL middleware (RouteTaskPluginEndpoint + PrepareTaskPluginEndpoint + Distribute + RelayTask)
// against live httptest.Server upstreams — zero executor mocks!
func TestStudioVideoRelayType61DoubaoSmartDurationAndSoraFallback(t *testing.T) {
	db := setupStudioRelayTestEnv(t)

	var (
		mu            sync.Mutex
		gotDoubaoPath string
		gotDoubaoBody map[string]any
		gotSoraPath   string
		gotSoraBody   map[string]any
	)
	doubaoUpstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		raw, _ := io.ReadAll(r.Body)
		var body map[string]any
		_ = json.Unmarshal(raw, &body)
		mu.Lock()
		gotDoubaoPath = r.URL.Path
		gotDoubaoBody = body
		mu.Unlock()
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = io.WriteString(w, `{"id":"ark-cgt-991"}`)
	}))
	defer doubaoUpstream.Close()

	soraUpstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		raw, _ := io.ReadAll(r.Body)
		var body map[string]any
		_ = json.Unmarshal(raw, &body)
		mu.Lock()
		gotSoraPath = r.URL.Path
		gotSoraBody = body
		mu.Unlock()
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = io.WriteString(w, `{"id":"sora-vid-772","status":"queued"}`)
	}))
	defer soraUpstream.Close()

	user := model.User{
		Id:       810,
		Username: "studio_video_real",
		AffCode:  "SVID810",
		Group:    "default",
		Status:   common.UserStatusEnabled,
		Role:     common.RoleCommonUser,
		Quota:    5_000_000,
	}
	require.NoError(t, db.Create(&user).Error)

	doubaoURL := doubaoUpstream.URL
	doubaoSetting := `{"task_plugin_key":"doubao"}`
	chDoubao := model.Channel{
		Id:       911,
		Name:     "local-doubao-plugin",
		Type:     constant.ChannelTypeTaskPlugin,
		Key:      "ark-test-key",
		BaseURL:  &doubaoURL,
		Setting:  &doubaoSetting,
		Status:   common.ChannelStatusEnabled,
		Models:   "doubao-seedance-2-5-260628",
		Group:    "default",
		Priority: common.GetPointer(int64(10)),
		Weight:   common.GetPointer(uint(1)),
	}
	require.NoError(t, db.Create(&chDoubao).Error)
	require.NoError(t, chDoubao.AddAbilities(db))

	soraURL := soraUpstream.URL
	soraSetting := `{"task_plugin_key":"sora"}`
	chSora := model.Channel{
		Id:       912,
		Name:     "local-sora-plugin",
		Type:     constant.ChannelTypeTaskPlugin,
		Key:      "sora-test-key",
		BaseURL:  &soraURL,
		Setting:  &soraSetting,
		Status:   common.ChannelStatusEnabled,
		Models:   "sora-2",
		Group:    "default",
		Priority: common.GetPointer(int64(10)),
		Weight:   common.GetPointer(uint(1)),
	}
	require.NoError(t, db.Create(&chSora).Error)
	require.NoError(t, chSora.AddAbilities(db))
	model.InitChannelCache()

	// 1. Doubao Seedance 2.5 Smart Duration (-1) via POST /v1/videos -> Type-61 plugin matches cleanly!
	doubaoRes, err := executeStudioVideo(context.Background(), studios.VideoSubmitRequest{
		UserID:              user.Id,
		ModelName:           "doubao-seedance-2-5-260628",
		Flow:                "text",
		Prompt:              "Cyberpunk rain aerial shot",
		DurationSec:         -1,
		SmartDuration:       true,
		SmartDurationMaxSec: 30,
		AspectRatio:         "16:9",
		Resolution:          "1080p",
	})
	require.NoError(t, err)
	require.NotNil(t, doubaoRes)
	assert.Equal(t, chDoubao.Id, doubaoRes.ChannelID)
	assert.NotEmpty(t, doubaoRes.GatewayTaskID)
	assert.True(t, doubaoRes.GatewayBilled)
	assert.Greater(t, doubaoRes.PreDeductedQuota, int64(0), "must capture real persisted model.Task.Quota")

	gwDoubaoTask, exists, err := model.GetByTaskId(user.Id, doubaoRes.GatewayTaskID)
	require.NoError(t, err)
	require.True(t, exists)
	assert.Equal(t, int64(gwDoubaoTask.Quota), doubaoRes.PreDeductedQuota)

	mu.Lock()
	assert.Equal(t, "/api/v3/contents/generations/tasks", gotDoubaoPath)
	assert.Equal(t, float64(-1), gotDoubaoBody["duration"])
	mu.Unlock()

	// 2. Non-Doubao Sora plugin with Smart Duration (-1) -> translates to positive cap seconds (15) so it NEVER 400s!
	soraRes, err := executeStudioVideo(context.Background(), studios.VideoSubmitRequest{
		UserID:              user.Id,
		ModelName:           "sora-2",
		Flow:                "text",
		Prompt:              "Sunrise over ocean cliffs",
		DurationSec:         -1,
		SmartDuration:       true,
		SmartDurationMaxSec: 15,
		AspectRatio:         "16:9",
		Resolution:          "720p",
	})
	require.NoError(t, err)
	require.NotNil(t, soraRes)
	assert.Equal(t, chSora.Id, soraRes.ChannelID)
	assert.NotEmpty(t, soraRes.GatewayTaskID)
	assert.True(t, soraRes.GatewayBilled)
	assert.Greater(t, soraRes.PreDeductedQuota, int64(0))

	mu.Lock()
	assert.Equal(t, "/v1/videos", gotSoraPath)
	assert.Equal(t, float64(15), gotSoraBody["seconds"])
	mu.Unlock()
}

// TestStudioVideoRemixPreservesOriginChannelLockOverManualPin verifies that executeStudioVideoRemix
// does NOT attach manual channel pins from user routing prefs, allowing ResolveOriginTask to lock
// strictly to the origin task's original channel.
func TestStudioVideoRemixPreservesOriginChannelLockOverManualPin(t *testing.T) {
	db := setupStudioRelayTestEnv(t)

	var (
		mu              sync.Mutex
		originHitPath   string
		wrongChannelHit bool
	)
	originUpstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		originHitPath = r.URL.Path
		mu.Unlock()
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = io.WriteString(w, `{"id":"sora-remix-out-1","status":"queued"}`)
	}))
	defer originUpstream.Close()

	wrongUpstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		wrongChannelHit = true
		mu.Unlock()
		w.WriteHeader(http.StatusInternalServerError)
	}))
	defer wrongUpstream.Close()

	user := model.User{
		Id:       811,
		Username: "studio_remix_real",
		AffCode:  "SREM811",
		Group:    "default",
		Status:   common.UserStatusEnabled,
		Role:     common.RoleCommonUser,
		Quota:    5_000_000,
	}
	require.NoError(t, db.Create(&user).Error)

	originURL := originUpstream.URL
	wrongURL := wrongUpstream.URL
	soraSetting := `{"task_plugin_key":"sora"}`
	chOrigin := model.Channel{
		Id:       921,
		Name:     "sora-origin-channel",
		Type:     constant.ChannelTypeTaskPlugin,
		Key:      "sora-origin-key",
		BaseURL:  &originURL,
		Setting:  &soraSetting,
		Status:   common.ChannelStatusEnabled,
		Models:   "sora-2",
		Group:    "default",
		Priority: common.GetPointer(int64(1)),
		Weight:   common.GetPointer(uint(1)),
	}
	chWrong := model.Channel{
		Id:       922,
		Name:     "sora-wrong-manual-channel",
		Type:     constant.ChannelTypeTaskPlugin,
		Key:      "sora-wrong-key",
		BaseURL:  &wrongURL,
		Setting:  &soraSetting,
		Status:   common.ChannelStatusEnabled,
		Models:   "sora-2",
		Group:    "default",
		Priority: common.GetPointer(int64(100)),
		Weight:   common.GetPointer(uint(1)),
	}
	require.NoError(t, db.Create(&chOrigin).Error)
	require.NoError(t, chOrigin.AddAbilities(db))
	require.NoError(t, db.Create(&chWrong).Error)
	require.NoError(t, chWrong.AddAbilities(db))
	model.InitChannelCache()

	originTask := &model.Task{
		TaskID:    "task_origin_vid_01",
		UserId:    user.Id,
		Group:     "default",
		ChannelId: chOrigin.Id,
		Platform:  constant.TaskPlatform("sora"),
		Status:    model.TaskStatusSuccess,
		Properties: model.Properties{
			OriginModelName:   "sora-2",
			UpstreamModelName: "sora-2",
		},
		PrivateData: model.TaskPrivateData{
			UpstreamTaskID: "upstream_origin_999",
		},
	}
	require.NoError(t, db.Create(originTask).Error)

	wrongID := chWrong.Id
	res, err := executeStudioVideoRemix(context.Background(), studios.VideoRemixRequest{
		UserID:        user.Id,
		ModelName:     "sora-2",
		OriginVideoID: originTask.TaskID,
		Prompt:        "Make the lighting golden hour",
		Routing: &workspace.ResolvedUserRouting{
			Strategy:        "manual",
			ManualChannelID: &wrongID,
		},
	})
	require.NoError(t, err)
	require.NotNil(t, res)
	assert.NotEmpty(t, res.GatewayTaskID)
	assert.True(t, res.GatewayBilled)
	assert.Greater(t, res.PreDeductedQuota, int64(0))

	mu.Lock()
	assert.False(t, wrongChannelHit, "manual pin must NOT override ResolveOriginTask origin channel")
	assert.Equal(t, "/v1/videos/task_origin_vid_01/remix", originHitPath)
	mu.Unlock()
}

// TestStudioAudioMusicRelaySunoTaskActionAndHailuoInstrumental verifies A12 & A15 end-to-end
// through REAL PrepareTaskPluginSubmit + Distribute + RelayTask against live httptest.Server upstreams.
func TestStudioAudioMusicRelaySunoTaskActionAndHailuoInstrumental(t *testing.T) {
	db := setupStudioRelayTestEnv(t)

	var (
		mu            sync.Mutex
		gotSunoPath   string
		gotSunoBody   map[string]any
		gotHailuoPath string
		gotHailuoBody map[string]any
	)
	sunoUpstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		raw, _ := io.ReadAll(r.Body)
		var body map[string]any
		_ = json.Unmarshal(raw, &body)
		mu.Lock()
		gotSunoPath = r.URL.Path
		gotSunoBody = body
		mu.Unlock()
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = io.WriteString(w, `{"code":"success","message":"ok","data":"suno-job-501"}`)
	}))
	defer sunoUpstream.Close()

	hailuoUpstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		raw, _ := io.ReadAll(r.Body)
		var body map[string]any
		_ = json.Unmarshal(raw, &body)
		mu.Lock()
		gotHailuoPath = r.URL.Path
		gotHailuoBody = body
		mu.Unlock()
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = io.WriteString(w, `{"task_id":"hailuo-job-602","base_resp":{"status_code":0,"status_msg":"success"}}`)
	}))
	defer hailuoUpstream.Close()

	user := model.User{
		Id:       812,
		Username: "studio_music_real",
		AffCode:  "SMUS812",
		Group:    "default",
		Status:   common.UserStatusEnabled,
		Role:     common.RoleCommonUser,
		Quota:    5_000_000,
	}
	require.NoError(t, db.Create(&user).Error)

	sunoURL := sunoUpstream.URL
	sunoSetting := `{"task_plugin_key":"sunoapi"}`
	chSuno := model.Channel{
		Id:       931,
		Name:     "local-suno-plugin",
		Type:     constant.ChannelTypeTaskPlugin,
		Key:      "suno-test-key",
		BaseURL:  &sunoURL,
		Setting:  &sunoSetting,
		Status:   common.ChannelStatusEnabled,
		Models:   "suno_music",
		Group:    "default",
		Priority: common.GetPointer(int64(10)),
		Weight:   common.GetPointer(uint(1)),
	}
	require.NoError(t, db.Create(&chSuno).Error)
	require.NoError(t, chSuno.AddAbilities(db))

	hailuoURL := hailuoUpstream.URL
	hailuoSetting := `{"task_plugin_key":"mowan-hailuo-music"}`
	chHailuo := model.Channel{
		Id:       932,
		Name:     "local-hailuo-music-plugin",
		Type:     constant.ChannelTypeTaskPlugin,
		Key:      "hailuo-test-key",
		BaseURL:  &hailuoURL,
		Setting:  &hailuoSetting,
		Status:   common.ChannelStatusEnabled,
		Models:   "music-2.5-plus",
		Group:    "default",
		Priority: common.GetPointer(int64(10)),
		Weight:   common.GetPointer(uint(1)),
	}
	require.NoError(t, db.Create(&chHailuo).Error)
	require.NoError(t, chHailuo.AddAbilities(db))
	model.InitChannelCache()

	// 1. Suno submission -> task_action=MUSIC MUST be set so sunoapi/plugin.js posts to /suno/submit/MUSIC!
	sunoRes, err := executeStudioAudioMusic(context.Background(), studios.AudioMusicSubmitRequest{
		UserID:      user.Id,
		ModelName:   "suno_music",
		Mode:        "song",
		Title:       "Midnight Neon",
		Lyrics:      "[Verse]\nRain on glass",
		Style:       "Synthwave",
		Version:     "chirp-v4",
		VocalGender: "female",
		SampleRate:  44100,
		Bitrate:     256000,
		Count:       1,
	})
	require.NoError(t, err)
	require.NotNil(t, sunoRes)
	assert.Equal(t, chSuno.Id, sunoRes.ChannelID)
	assert.NotEmpty(t, sunoRes.GatewayTaskID)
	assert.True(t, sunoRes.GatewayBilled)
	assert.Greater(t, sunoRes.PreDeductedQuota, int64(0))

	mu.Lock()
	assert.Equal(t, "/suno/submit/MUSIC", gotSunoPath)
	assert.Equal(t, "chirp-v4", gotSunoBody["mv"])
	assert.Equal(t, "f", gotSunoBody["vocal_gender"])
	mu.Unlock()

	// 2. Hailuo Music instrumental mode -> MUST pass mode:"instrumental" / instrumental:true so plugin sends is_instrumental:true!
	hailuoRes, err := executeStudioAudioMusic(context.Background(), studios.AudioMusicSubmitRequest{
		UserID:     user.Id,
		ModelName:  "music-2.5-plus",
		Mode:       "instrumental",
		Title:      "Lo-Fi Drift",
		Style:      "Warm ambient piano and dusty vinyl beats",
		SampleRate: 44100,
		Bitrate:    192000,
		Count:      2,
	})
	require.NoError(t, err)
	require.NotNil(t, hailuoRes)
	assert.Equal(t, chHailuo.Id, hailuoRes.ChannelID)
	assert.NotEmpty(t, hailuoRes.GatewayTaskID)
	assert.True(t, hailuoRes.GatewayBilled)
	assert.Greater(t, hailuoRes.PreDeductedQuota, int64(0))

	mu.Lock()
	assert.Equal(t, "/v1/music_generation", gotHailuoPath)
	assert.Equal(t, true, gotHailuoBody["is_instrumental"])
	_, hasLyrics := gotHailuoBody["lyrics"]
	assert.False(t, hasLyrics, "instrumental Hailuo request must NOT include synthetic lyrics")
	assert.Equal(t, float64(2), gotHailuoBody["count"])
	mu.Unlock()
}

// TestStudioImageRelayResolvesWorkspaceAssetBytesForEdit verifies A13 end-to-end:
// local mowan_workspace_assets references are loaded via workspace.ReadAssetBytes and sent
// as real multipart image bytes to /v1/images/edits (NEVER leaking relative /api/... URLs!).
func TestStudioImageRelayResolvesWorkspaceAssetBytesForEdit(t *testing.T) {
	db := setupStudioRelayTestEnv(t)

	prevStore := workspace.DefaultBlobStore()
	tmpStore, err := workspace.NewLocalFSBlobStore(t.TempDir())
	require.NoError(t, err)
	workspace.SetDefaultBlobStore(tmpStore)
	t.Cleanup(func() { workspace.SetDefaultBlobStore(prevStore) })

	var (
		mu             sync.Mutex
		gotPath        string
		gotContentType string
		gotModel       string
		gotPrompt      string
		gotImageBytes  []byte
		rawDump        string
	)
	imgUpstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		require.NoError(t, r.ParseMultipartForm(10<<20))
		f, _, fErr := r.FormFile("image")
		require.NoError(t, fErr)
		defer f.Close()
		imgBytes, _ := io.ReadAll(f)

		mu.Lock()
		gotPath = r.URL.Path
		gotContentType = r.Header.Get("Content-Type")
		gotModel = r.FormValue("model")
		gotPrompt = r.FormValue("prompt")
		gotImageBytes = imgBytes
		rawDump = r.FormValue("prompt") + "|" + r.FormValue("image_urls")
		mu.Unlock()

		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = io.WriteString(w, `{"created":1700000000,"data":[{"url":"https://cdn.example.com/edited-out.png"}]}`)
	}))
	defer imgUpstream.Close()

	user := model.User{
		Id:       813,
		Username: "studio_image_real",
		AffCode:  "SIMG813",
		Group:    "default",
		Status:   common.UserStatusEnabled,
		Role:     common.RoleCommonUser,
		Quota:    5_000_000,
	}
	require.NoError(t, db.Create(&user).Error)

	pngBytes := makeTestPNGBytes(t)
	savedAsset, err := workspace.SaveAssetRecord(context.Background(), db, tmpStore, workspace.SaveAssetInput{
		UserID:              user.Id,
		Filename:            "portrait-ref.png",
		DeclaredContentType: "image/png",
		Name:                "Portrait Ref",
		Data:                pngBytes,
	})
	require.NoError(t, err)

	imgURL := imgUpstream.URL
	chImg := model.Channel{
		Id:       941,
		Name:     "local-openai-image",
		Type:     constant.ChannelTypeOpenAI,
		Key:      "sk-test-img",
		BaseURL:  &imgURL,
		Status:   common.ChannelStatusEnabled,
		Models:   "gpt-image-1",
		Group:    "default",
		Priority: common.GetPointer(int64(10)),
		Weight:   common.GetPointer(uint(1)),
	}
	require.NoError(t, db.Create(&chImg).Error)
	require.NoError(t, chImg.AddAbilities(db))
	model.InitChannelCache()

	res, err := executeStudioImage(context.Background(), studios.ImageSubmitRequest{
		UserID:       user.Id,
		ModelName:    "gpt-image-1",
		Prompt:       "Turn into oil painting",
		Count:        1,
		Size:         "1024x1024",
		OutputFormat: "PNG",
		ReferenceAssets: []studios.StudioRefAsset{{
			AssetID: savedAsset.ID,
			URL:     "/api/mowan/workspace/assets/" + savedAsset.ID + "/content",
			Kind:    "image",
			Slot:    "reference",
		}},
	})
	require.NoError(t, err)
	require.NotNil(t, res)
	assert.Equal(t, chImg.Id, res.ChannelID)
	require.Len(t, res.Outputs, 1)
	assert.Equal(t, "https://cdn.example.com/edited-out.png", res.Outputs[0].URL)
	assert.Greater(t, res.SettledQuota, int64(0))

	mu.Lock()
	defer mu.Unlock()
	assert.Equal(t, "/v1/images/edits", gotPath)
	assert.Contains(t, gotContentType, "multipart/form-data")
	assert.Equal(t, "gpt-image-1", gotModel)
	assert.Equal(t, "Turn into oil painting", gotPrompt)
	assert.Equal(t, pngBytes, gotImageBytes, "upstream must receive exact resolved workspace asset PNG bytes")
	assert.NotContains(t, rawDump, "/api/mowan/workspace/assets/")
}

func TestStudioTaskSyncCheckedDurationParsing(t *testing.T) {
	db := setupStudioRelayTestEnv(t)
	userID := 814

	require.NoError(t, db.Create(&model.Task{
		TaskID: "task_dur_normal",
		UserId: userID,
		Status: model.TaskStatusSuccess,
		Quota:  12_000,
		Data:   json.RawMessage(`{"duration":12.6}`),
	}).Error)
	require.NoError(t, db.Create(&model.Task{
		TaskID: "task_dur_huge",
		UserId: userID,
		Status: model.TaskStatusSuccess,
		Quota:  12_000,
		Data:   json.RawMessage(`{"duration":9999999}`),
	}).Error)

	normalRes, err := executeStudioTaskSync(context.Background(), userID, "task_plugin", "task_dur_normal")
	require.NoError(t, err)
	require.True(t, normalRes.Found)
	assert.Equal(t, 13, normalRes.ActualDurationSec)

	hugeRes, err := executeStudioTaskSync(context.Background(), userID, "task_plugin", "task_dur_huge")
	require.NoError(t, err)
	require.True(t, hugeRes.Found)
	assert.Equal(t, int(studios.MaxVideoSlotDurationSec), hugeRes.ActualDurationSec)
}

func TestStudioImageRelayFallsBackToJSONEditWhenGatewayRejectsMultipartUploads(t *testing.T) {
	db := setupStudioRelayTestEnv(t)

	prevStore := workspace.DefaultBlobStore()
	tmpStore, err := workspace.NewLocalFSBlobStore(t.TempDir())
	require.NoError(t, err)
	workspace.SetDefaultBlobStore(tmpStore)
	t.Cleanup(func() { workspace.SetDefaultBlobStore(prevStore) })

	var (
		mu             sync.Mutex
		attempts       int
		gotContentType string
		gotJSONBody    map[string]any
	)
	imgUpstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		attempts++
		ct := r.Header.Get("Content-Type")
		mu.Unlock()

		if strings.Contains(ct, "multipart/form-data") {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusBadRequest)
			_, _ = io.WriteString(w, `{"error":{"message":"reference image uploads are not supported by this gateway","type":"invalid_request_error"}}`)
			return
		}
		raw, _ := io.ReadAll(r.Body)
		var body map[string]any
		require.NoError(t, json.Unmarshal(raw, &body))

		mu.Lock()
		gotContentType = ct
		gotJSONBody = body
		mu.Unlock()

		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = io.WriteString(w, `{"created":1700000000,"data":[{"url":"https://cdn.example.com/json-edited-out.png"}]}`)
	}))
	defer imgUpstream.Close()

	user := model.User{
		Id:       815,
		Username: "studio_image_json_fallback",
		AffCode:  "SIMG815",
		Group:    "default",
		Status:   common.UserStatusEnabled,
		Role:     common.RoleCommonUser,
		Quota:    5_000_000,
	}
	require.NoError(t, db.Create(&user).Error)

	pngBytes := makeTestPNGBytes(t)
	savedAsset, err := workspace.SaveAssetRecord(context.Background(), db, tmpStore, workspace.SaveAssetInput{
		UserID:              user.Id,
		Filename:            "cat-ref.png",
		DeclaredContentType: "image/png",
		Name:                "Cat Ref",
		Data:                pngBytes,
	})
	require.NoError(t, err)

	imgURL := imgUpstream.URL
	chImg := model.Channel{
		Id:       942,
		Name:     "newapi-json-edit-only",
		Type:     constant.ChannelTypeNewAPI,
		Key:      "sk-test-img-json",
		BaseURL:  &imgURL,
		Status:   common.ChannelStatusEnabled,
		Models:   "gpt-image-2.5-flare",
		Group:    "default",
		Priority: common.GetPointer(int64(10)),
		Weight:   common.GetPointer(uint(1)),
	}
	require.NoError(t, db.Create(&chImg).Error)
	require.NoError(t, chImg.AddAbilities(db))
	model.InitChannelCache()

	res, err := executeStudioImage(context.Background(), studios.ImageSubmitRequest{
		UserID:       user.Id,
		ModelName:    "gpt-image-2.5-flare",
		Prompt:       "Change background to sunset beach",
		Count:        1,
		Size:         "1024x1024",
		OutputFormat: "PNG",
		ReferenceAssets: []studios.StudioRefAsset{{
			AssetID: savedAsset.ID,
			URL:     "/api/mowan/workspace/assets/" + savedAsset.ID + "/content",
			Kind:    "image",
			Slot:    "reference",
		}},
	})
	require.NoError(t, err)
	require.NotNil(t, res)
	assert.Equal(t, studios.TaskStatusSucceeded, res.Status)
	require.Len(t, res.Outputs, 1)
	assert.Equal(t, "https://cdn.example.com/json-edited-out.png", res.Outputs[0].URL)

	mu.Lock()
	defer mu.Unlock()
	assert.Equal(t, 2, attempts, "must retry once with JSON /v1/images/edits after multipart upload rejection")
	assert.Contains(t, gotContentType, "application/json")
	assert.Equal(t, "gpt-image-2.5-flare", gotJSONBody["model"])
	imagesList, ok := gotJSONBody["images"].([]any)
	require.True(t, ok, "JSON edit payload must carry images array")
	require.Len(t, imagesList, 1)
	firstImg, ok := imagesList[0].(map[string]any)
	require.True(t, ok)
	imgURLVal, _ := firstImg["image_url"].(string)
	assert.True(t, strings.HasPrefix(imgURLVal, "data:image/png;base64,"), "JSON edit images[0].image_url must contain base64 data URI")
}
