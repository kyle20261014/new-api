package controller

import (
	"context"
	"encoding/binary"
	"io"
	"net/http"
	"net/http/httptest"
	"sync"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/i18n"
	"github.com/QuantumNous/new-api/internal/mowan/workspace"
	"github.com/QuantumNous/new-api/model"
	relayconstant "github.com/QuantumNous/new-api/relay/constant"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting"
	"github.com/QuantumNous/new-api/setting/ratio_setting"
	"github.com/QuantumNous/new-api/setting/system_setting"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func makeTestWAVClip() []byte {
	buf := make([]byte, 44+160)
	copy(buf[0:4], "RIFF")
	binary.LittleEndian.PutUint32(buf[4:8], uint32(len(buf)-8))
	copy(buf[8:12], "WAVE")
	copy(buf[12:16], "fmt ")
	binary.LittleEndian.PutUint32(buf[16:20], 16)
	binary.LittleEndian.PutUint16(buf[20:22], 1)
	binary.LittleEndian.PutUint16(buf[22:24], 1)
	binary.LittleEndian.PutUint32(buf[24:28], 16000)
	binary.LittleEndian.PutUint32(buf[28:32], 32000)
	binary.LittleEndian.PutUint16(buf[32:34], 2)
	binary.LittleEndian.PutUint16(buf[34:36], 16)
	copy(buf[36:40], "data")
	binary.LittleEndian.PutUint32(buf[40:44], 160)
	return buf
}

// TestExecuteWorkspaceAudioTranscribeRealDistributeAndRelay verifies A7-CRITICAL-1 without mocks:
// executeWorkspaceAudioTranscribe dispatches to /v1/audio/transcriptions through real
// middleware.Distribute() + Relay(c, types.RelayFormatOpenAIAudio) against a live httptest.Server.
func TestExecuteWorkspaceAudioTranscribeRealDistributeAndRelay(t *testing.T) {
	require.Equal(t, relayconstant.RelayModeAudioTranscription, relayconstant.Path2RelayMode("/v1/audio/transcriptions"))

	require.NoError(t, i18n.Init())
	db := modelManagementDB(t, "sqlite", "")
	require.NoError(t, db.AutoMigrate(
		&model.Option{},
		&model.Token{},
		&model.Log{},
		&model.QuotaData{},
		&model.UserSubscription{},
		&model.SubscriptionPlan{},
		&model.SubscriptionPreConsumeRecord{},
	))
	prevLogDB := model.LOG_DB
	model.LOG_DB = db
	previousGroups := setting.UserUsableGroups2JSONString()
	previousModelRatios := ratio_setting.ModelRatio2JSONString()
	previousGroupRatios := ratio_setting.GroupRatio2JSONString()
	fetchSettings := system_setting.GetFetchSetting()
	previousFetchSettings := *fetchSettings
	fetchSettings.AllowPrivateIp = true
	fetchSettings.AllowedPorts = []string{"1-65535"}
	t.Cleanup(func() {
		model.LOG_DB = prevLogDB
		*fetchSettings = previousFetchSettings
		_ = setting.UpdateUserUsableGroupsByJSONString(previousGroups)
		_ = ratio_setting.UpdateModelRatioByJSONString(previousModelRatios)
		_ = ratio_setting.UpdateGroupRatioByJSONString(previousGroupRatios)
		service.InitHttpClient()
	})
	service.InitHttpClient()
	require.NoError(t, setting.UpdateUserUsableGroupsByJSONString(`{"default":"Default"}`))
	require.NoError(t, ratio_setting.UpdateGroupRatioByJSONString(`{"default":1}`))
	require.NoError(t, ratio_setting.UpdateModelRatioByJSONString(`{"whisper-1":15,"gpt-4o-mini-transcribe":15}`))

	var (
		mu             sync.Mutex
		gotPath        string
		gotContentType string
		gotModel       string
		gotLanguage    string
		gotFileName    string
		gotFileBytes   []byte
	)
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		require.NoError(t, r.ParseMultipartForm(10<<20))
		f, hdr, err := r.FormFile("file")
		require.NoError(t, err)
		defer f.Close()
		raw, readErr := io.ReadAll(f)
		require.NoError(t, readErr)

		mu.Lock()
		gotPath = r.URL.Path
		gotContentType = r.Header.Get("Content-Type")
		gotModel = r.FormValue("model")
		gotLanguage = r.FormValue("language")
		gotFileName = hdr.Filename
		gotFileBytes = raw
		mu.Unlock()

		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = io.WriteString(w, `{"text":"Hello from real Whisper relay"}`)
	}))
	defer upstream.Close()

	user := model.User{
		Id:       771,
		Username: "stt_real_user",
		AffCode:  "STT771",
		Group:    "default",
		Status:   common.UserStatusEnabled,
		Role:     common.RoleCommonUser,
		Quota:    1000000,
	}
	require.NoError(t, db.Create(&user).Error)

	baseURL := upstream.URL
	ch := model.Channel{
		Id:       901,
		Name:     "local-whisper-upstream",
		Type:     constant.ChannelTypeOpenAI,
		Key:      "sk-test-whisper",
		BaseURL:  &baseURL,
		Status:   common.ChannelStatusEnabled,
		Models:   "whisper-1,gpt-4o-mini-transcribe",
		Group:    "default",
		Priority: common.GetPointer(int64(10)),
		Weight:   common.GetPointer(uint(1)),
	}
	require.NoError(t, db.Create(&ch).Error)
	require.NoError(t, ch.AddAbilities(db))
	model.InitChannelCache()

	wav := makeTestWAVClip()
	res, err := executeWorkspaceAudioTranscribe(context.Background(), workspace.InternalAudioTranscribeRequest{
		UserID:      user.Id,
		ModelName:   "gpt-4o-mini-transcribe",
		Filename:    "voice.wav",
		ContentType: "audio/wav",
		AudioBytes:  wav,
		Language:    "en",
	})
	require.NoError(t, err)
	require.NotNil(t, res)

	assert.Equal(t, "Hello from real Whisper relay", res.Text)
	assert.Equal(t, ch.Id, res.ChannelID)
	assert.Equal(t, ch.Name, res.ChannelName)

	mu.Lock()
	defer mu.Unlock()
	assert.Equal(t, "/v1/audio/transcriptions", gotPath)
	assert.Contains(t, gotContentType, "multipart/form-data")
	assert.Equal(t, "gpt-4o-mini-transcribe", gotModel)
	assert.Equal(t, "en", gotLanguage)
	assert.Equal(t, "voice.wav", gotFileName)
	assert.Equal(t, wav, gotFileBytes)
}
