package controller

import (
	"context"
	"encoding/base64"
	"io"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"sync"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/i18n"
	"github.com/QuantumNous/new-api/internal/mowan/agentkit"
	"github.com/QuantumNous/new-api/internal/mowan/studios"
	"github.com/QuantumNous/new-api/internal/mowan/workspace"
	"github.com/QuantumNous/new-api/model"
	pluginruntime "github.com/QuantumNous/new-api/pkg/jsplugin"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting"
	"github.com/QuantumNous/new-api/setting/ratio_setting"
	"github.com/QuantumNous/new-api/setting/system_setting"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
)

// TestBuildEmbeddingAbilityQueryPortableQuoting verifies A17-1:
// findAvailableEmbeddingModel's query quotes the reserved `group` column using
// the active GORM dialector (double quotes on PostgreSQL) with ZERO hardcoded backticks.
func TestBuildEmbeddingAbilityQueryPortableQuoting(t *testing.T) {
	pgDB, err := gorm.Open(postgres.New(postgres.Config{
		DSN:                  "host=127.0.0.1 user=test dbname=test",
		PreferSimpleProtocol: true,
	}), &gorm.Config{
		DryRun:               true,
		DisableAutomaticPing: true,
	})
	require.NoError(t, err)

	var abilities []model.Ability
	stmt := buildEmbeddingAbilityQuery(context.Background(), pgDB, "vip").Find(&abilities).Statement
	sqlStr := stmt.SQL.String()
	assert.Contains(t, sqlStr, `"group" IN`, "PostgreSQL SQL must double-quote reserved column group")
	assert.NotContains(t, sqlStr, "`group`", "PostgreSQL SQL must NEVER contain MySQL/SQLite backticks")
}

// TestWorkspaceAgentKitRealGatewayRoutes verifies A16-1 and A17 without mocks:
// exercises /v1/tools/search, /v1/tools/fetch, /v1/embeddings, /v1/images/generations
// (both native OpenAI and task-plugin-claimed), /v1/audio/speech, and /v1/video/generations
// through real middleware.Distribute() + Relay / RelayTask / RelayTaskPluginEndpoint against
// live httptest.Server upstreams.
func TestWorkspaceAgentKitRealGatewayRoutes(t *testing.T) {
	require.NoError(t, i18n.Init())
	db := modelManagementDB(t, "sqlite", "")
	require.NoError(t, db.AutoMigrate(
		&model.Option{},
		&model.Token{},
		&model.Log{},
		&model.QuotaData{},
		&model.Task{},
		&model.UserSubscription{},
		&model.SubscriptionPlan{},
		&model.SubscriptionPreConsumeRecord{},
	))
	require.NoError(t, workspace.Migrate(db))

	blobStore, err := workspace.NewLocalFSBlobStore(filepath.Join(t.TempDir(), "agentkit-relay-blobs"))
	require.NoError(t, err)
	prevBlobStore := workspace.DefaultBlobStore()
	workspace.SetDefaultBlobStore(blobStore)

	prevLogDB := model.LOG_DB
	model.LOG_DB = db
	previousGroups := setting.UserUsableGroups2JSONString()
	previousModelRatios := ratio_setting.ModelRatio2JSONString()
	previousModelPrices := ratio_setting.ModelPrice2JSONString()
	previousGroupRatios := ratio_setting.GroupRatio2JSONString()
	fetchSettings := system_setting.GetFetchSetting()
	previousFetchSettings := *fetchSettings
	fetchSettings.AllowPrivateIp = true
	fetchSettings.AllowedPorts = []string{"1-65535"}

	// Compile & install a lightweight test JS task plugin claiming:
	// - video model "demo-video-v1" on ChannelTypeKling (/v1/video/generations -> RelayTask)
	// - image model "plugin-image-v1" via openai_image protocol (/v1/images/generations -> RelayTaskPluginEndpoint)
	pluginSrc := `
export const meta = {
  apiVersion: 1,
  key: "kling",
  name: "AgentKit Test Media Plugin",
  version: "1.0.0",
  author: { name: "Test" },
  channelTypes: [50],
  models: ["demo-video-v1", "plugin-image-v1"],
  fetchMode: "per_task",
  protocols: [
    { name: "openai_image", models: ["plugin-image-v1"] }
  ]
};
export const protocols = {
  openai_image: {
    decodeRequest: function(ctx) {
      return { kind: "submit", model: ctx.model, requestBody: ctx.body.value };
    },
    render: function(ctx, task) {
      return { created: 1700000000, data: [{ url: "https://cdn.example.com/plugin-img.png" }] };
    }
  }
};
export function buildSubmitRequest(ctx) {
  return {
    method: "POST",
    url: ctx.baseUrl + "/plugin/submit",
    headers: { "Content-Type": "application/json", "Authorization": "Bearer " + ctx.apiKey },
    body: { model: ctx.model, prompt: (ctx.requestBody && ctx.requestBody.prompt) || "" }
  };
}
export function parseSubmitResponse(ctx, resp) {
  var d = (resp && resp.body) || {};
  if (ctx.model === "plugin-image-v1") {
    return {
      taskId: d.upstream_task_id || "up_img_001",
      taskData: d,
      immediate: { status: "SUCCESS", progress: "100%", url: "https://cdn.example.com/plugin-img.png" }
    };
  }
  return { taskId: d.upstream_task_id || "up_vid_001", taskData: d };
}
export function buildQueryRequest(ctx) {
  return {
    method: "GET",
    url: ctx.baseUrl + "/plugin/tasks/" + ctx.upstreamTaskId,
    headers: { "Authorization": "Bearer " + ctx.apiKey }
  };
}
export function parseTaskResult(ctx, resp) {
  return { status: "SUCCESS", progress: "100%", resultUrl: "https://cdn.example.com/plugin-img.png" };
}
`
	compiledPlugin, compileErr := pluginruntime.CompilePlugin(pluginSrc, pluginruntime.Options{
		Key:     "kling",
		Version: "1.0.0",
	})
	require.NoError(t, compileErr)
	prevRegistry := pluginruntime.DefaultRegistry
	testRegistry := pluginruntime.NewRegistry()
	require.NoError(t, testRegistry.ReplaceOverrides([]*pluginruntime.LoadedPlugin{compiledPlugin}))
	pluginruntime.DefaultRegistry = testRegistry

	t.Cleanup(func() {
		pluginruntime.DefaultRegistry = prevRegistry
		workspace.SetDefaultBlobStore(prevBlobStore)
		model.LOG_DB = prevLogDB
		*fetchSettings = previousFetchSettings
		_ = setting.UpdateUserUsableGroupsByJSONString(previousGroups)
		_ = ratio_setting.UpdateModelRatioByJSONString(previousModelRatios)
		_ = ratio_setting.UpdateModelPriceByJSONString(previousModelPrices)
		_ = ratio_setting.UpdateGroupRatioByJSONString(previousGroupRatios)
		service.InitHttpClient()
	})

	service.InitHttpClient()
	require.NoError(t, setting.UpdateUserUsableGroupsByJSONString(`{"default":"Default"}`))
	require.NoError(t, ratio_setting.UpdateGroupRatioByJSONString(`{"default":1}`))
	require.NoError(t, ratio_setting.UpdateModelRatioByJSONString(`{"text-embedding-3-small":0.01,"tts-1":15,"dall-e-3":1,"deepseek-search":0.01,"deepseek-fetch":0.01}`))
	require.NoError(t, ratio_setting.UpdateModelPriceByJSONString(`{"dall-e-3":0.04,"demo-video-v1":0.05,"plugin-image-v1":0.02,"deepseek-search":0.001,"deepseek-fetch":0.001}`))

	var (
		mu       sync.Mutex
		hitPaths = map[string]int{}
	)
	recordPath := func(p string) {
		mu.Lock()
		hitPaths[p]++
		mu.Unlock()
	}

	tinyPNG := []byte{
		0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
		0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
		0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
		0x08, 0x02, 0x00, 0x00, 0x00, 0x90, 0x77, 0x53,
		0xde, 0x00, 0x00, 0x00, 0x0c, 0x49, 0x44, 0x41,
		0x54, 0x08, 0xd7, 0x63, 0xf8, 0xcf, 0xc0, 0x00,
		0x00, 0x03, 0x01, 0x01, 0x00, 0x18, 0xdd, 0x8d,
		0xb0, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e,
		0x44, 0xae, 0x42, 0x60, 0x82,
	}

	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		recordPath(r.URL.Path)
		switch r.URL.Path {
		case "/v1/tools/search":
			w.Header().Set("Content-Type", "application/json")
			_, _ = io.WriteString(w, `{"results":[{"title":"Mowan Docs","url":"https://example.com/docs","snippet":"Gateway guide"}]}`)
		case "/v1/tools/fetch":
			w.Header().Set("Content-Type", "application/json")
			_, _ = io.WriteString(w, `{"title":"Mowan Guide","content":"Full page body text"}`)
		case "/v1/embeddings":
			w.Header().Set("Content-Type", "application/json")
			_, _ = io.WriteString(w, `{"object":"list","data":[{"object":"embedding","index":0,"embedding":[0.25,0.75]},{"object":"embedding","index":1,"embedding":[0.6,0.8]}],"model":"text-embedding-3-small","usage":{"prompt_tokens":8,"total_tokens":8}}`)
		case "/v1/images/generations":
			w.Header().Set("Content-Type", "application/json")
			respRaw, _ := common.Marshal(map[string]any{
				"created": 1700000000,
				"data": []map[string]any{
					{"b64_json": base64.StdEncoding.EncodeToString(tinyPNG)},
				},
			})
			_, _ = w.Write(respRaw)
		case "/v1/audio/speech":
			w.Header().Set("Content-Type", "audio/mpeg")
			// Minimal ID3 header so asset mime validation recognizes audio/mpeg cleanly
			_, _ = w.Write([]byte("ID3\x03\x00\x00\x00\x00\x00\x00fake-mp3-frame-payload"))
		case "/plugin/submit":
			rawBody, _ := io.ReadAll(r.Body)
			var reqBody map[string]any
			_ = common.Unmarshal(rawBody, &reqBody)
			w.Header().Set("Content-Type", "application/json")
			if reqBody["model"] == "plugin-image-v1" {
				_, _ = io.WriteString(w, `{"upstream_task_id":"up_img_001","status":"SUCCESS"}`)
			} else {
				_, _ = io.WriteString(w, `{"upstream_task_id":"up_vid_001","status":"SUBMITTED"}`)
			}
		case "/plugin/tasks/up_img_001":
			w.Header().Set("Content-Type", "application/json")
			_, _ = io.WriteString(w, `{"status":"SUCCESS","url":"https://cdn.example.com/plugin-img.png"}`)
		default:
			w.WriteHeader(http.StatusNotFound)
			_, _ = io.WriteString(w, `{"error":{"message":"unexpected upstream path: `+r.URL.Path+`"}}`)
		}
	}))
	defer upstream.Close()

	user := model.User{
		Id:       881,
		Username: "agentkit_relay_tester",
		AffCode:  "AK881",
		Group:    "default",
		Status:   common.UserStatusEnabled,
		Role:     common.RoleCommonUser,
		Quota:    5_000_000,
	}
	require.NoError(t, db.Create(&user).Error)

	baseURL := upstream.URL
	channels := []model.Channel{
		{
			Id:       911,
			Name:     "openai-real-upstream",
			Type:     constant.ChannelTypeOpenAI,
			Key:      "sk-test-oai",
			BaseURL:  &baseURL,
			Status:   common.ChannelStatusEnabled,
			Models:   "text-embedding-3-small,dall-e-3,tts-1",
			Group:    "default",
			Priority: common.GetPointer(int64(10)),
			Weight:   common.GetPointer(uint(1)),
		},
		{
			Id:       912,
			Name:     "deepseek-tools-upstream",
			Type:     constant.ChannelTypeDeepSeek,
			Key:      "sk-test-ds",
			BaseURL:  &baseURL,
			Status:   common.ChannelStatusEnabled,
			Models:   constant.DeepSeekSearchModel + "," + constant.DeepSeekFetchModel,
			Group:    "default",
			Priority: common.GetPointer(int64(10)),
			Weight:   common.GetPointer(uint(1)),
		},
		{
			Id:       913,
			Name:     "plugin-media-upstream",
			Type:     constant.ChannelTypeKling, // Matches compiledPlugin channelTypes: [50] & key "kling"
			Key:      "sk-test-plugin",
			BaseURL:  &baseURL,
			Status:   common.ChannelStatusEnabled,
			Models:   "demo-video-v1,plugin-image-v1",
			Group:    "default",
			Priority: common.GetPointer(int64(10)),
			Weight:   common.GetPointer(uint(1)),
		},
	}
	for i := range channels {
		require.NoError(t, db.Create(&channels[i]).Error)
		require.NoError(t, channels[i].AddAbilities(db))
	}
	model.InitChannelCache()

	ctx := context.Background()

	// 1. Real /v1/tools/search
	searchRes, err := executeAgentKitWebSearch(ctx, agentkit.WebSearchRequest{
		UserID: user.Id,
		Query:  "mowan gateway",
		Count:  3,
	})
	require.NoError(t, err)
	assert.Contains(t, searchRes.RawJSON, "Mowan Docs")

	// 2. Real /v1/tools/fetch
	fetchRes, err := executeAgentKitWebFetch(ctx, agentkit.WebFetchRequest{
		UserID: user.Id,
		URL:    "https://example.com/docs",
	})
	require.NoError(t, err)
	assert.Equal(t, "Mowan Guide", fetchRes.Title)
	assert.Equal(t, "Full page body text", fetchRes.Content)

	// 3. Real /v1/embeddings (also verifies findAvailableEmbeddingModel with portable quoting on SQLite)
	embModel, vecs, err := executeAgentKitEmbedding(ctx, user.Id, []string{"hello", "world"})
	require.NoError(t, err)
	assert.Equal(t, "text-embedding-3-small", embModel)
	require.Len(t, vecs, 2)
	assert.InDelta(t, 0.25, vecs[0][0], 1e-6)
	assert.InDelta(t, 0.8, vecs[1][1], 1e-6)

	// 4a. Real /v1/images/generations (native OpenAI image model)
	imgRes, err := executeAgentKitMediaGeneration(ctx, agentkit.MediaGenerationRequest{
		UserID:         user.Id,
		ConversationID: "conv_media_1",
		Kind:           "image",
		ModelName:      "dall-e-3",
		Prompt:         "a sunset lighthouse",
		Count:          1,
	})
	require.NoError(t, err)
	require.Len(t, imgRes.Items, 1)
	assert.NotEmpty(t, imgRes.Items[0].AssetID, "b64_json image should persist to workspace assets")

	// 4b. Real /v1/images/generations (task-plugin-claimed openai_image model!)
	pluginImgRes, err := executeAgentKitMediaGeneration(ctx, agentkit.MediaGenerationRequest{
		UserID:         user.Id,
		ConversationID: "conv_media_1",
		Kind:           "image",
		ModelName:      "plugin-image-v1",
		Prompt:         "a cyberpunk skyline",
		Count:          1,
	})
	require.NoError(t, err)
	require.Len(t, pluginImgRes.Items, 1)
	assert.Equal(t, "https://cdn.example.com/plugin-img.png", pluginImgRes.Items[0].URL)

	// 5. Real /v1/audio/speech
	audRes, err := executeAgentKitMediaGeneration(ctx, agentkit.MediaGenerationRequest{
		UserID:         user.Id,
		ConversationID: "conv_media_1",
		Kind:           "audio",
		ModelName:      "tts-1",
		Prompt:         "Welcome to Mowan Workspace",
		Voice:          "alloy",
	})
	require.NoError(t, err)
	require.Len(t, audRes.Items, 1)
	assert.NotEmpty(t, audRes.Items[0].AssetID, "generated audio should persist to workspace assets")

	// 6. Real /v1/video/generations via PinTaskPluginEndpoint + RelayTask (MUST NOT return HTTP 400 unsupported relay format: task!)
	vidRes, err := executeAgentKitMediaGeneration(ctx, agentkit.MediaGenerationRequest{
		UserID:         user.Id,
		ConversationID: "conv_media_1",
		Kind:           "video",
		ModelName:      "demo-video-v1",
		Prompt:         "ocean waves at dawn",
		DurationSec:    5,
	})
	require.NoError(t, err)
	assert.Equal(t, "video", vidRes.Kind)
	assert.NotEmpty(t, vidRes.TaskID)

	// Confirm RelayTask persisted the video task and executeAgentKitMediaGeneration did NOT create a duplicate model.Task row!
	var vidTaskCount int64
	require.NoError(t, db.Model(&model.Task{}).Where("task_id = ?", vidRes.TaskID).Count(&vidTaskCount).Error)
	assert.Equal(t, int64(1), vidTaskCount, "video generation must persist exactly 1 model.Task row without duplication")

	mu.Lock()
	defer mu.Unlock()
	assert.Equal(t, 1, hitPaths["/v1/tools/search"])
	assert.Equal(t, 1, hitPaths["/v1/tools/fetch"])
	assert.Equal(t, 1, hitPaths["/v1/embeddings"])
	assert.Equal(t, 1, hitPaths["/v1/images/generations"])
	assert.Equal(t, 1, hitPaths["/v1/audio/speech"])
	assert.Equal(t, 2, hitPaths["/plugin/submit"], "both plugin-image-v1 and demo-video-v1 must route through real task plugin submission")
}

// TestExecuteAgentKitMediaGenerationPersistsExternalImageURLToWorkspaceAsset reproduces the
// production bug where image channels returning external `url` (without `b64_json`) produced
// empty AssetIDs and broke downstream generate_document PPTX image_asset_id embedding.
func TestExecuteAgentKitMediaGenerationPersistsExternalImageURLToWorkspaceAsset(t *testing.T) {
	require.NoError(t, i18n.Init())
	db := modelManagementDB(t, "sqlite", "")
	require.NoError(t, db.AutoMigrate(
		&model.Option{},
		&model.Token{},
		&model.Log{},
		&model.QuotaData{},
		&model.Task{},
		&model.UserSubscription{},
		&model.SubscriptionPlan{},
		&model.SubscriptionPreConsumeRecord{},
	))
	require.NoError(t, workspace.Migrate(db))

	blobStore, err := workspace.NewLocalFSBlobStore(filepath.Join(t.TempDir(), "agentkit-url-img-blobs"))
	require.NoError(t, err)
	prevBlobStore := workspace.DefaultBlobStore()
	workspace.SetDefaultBlobStore(blobStore)

	prevLogDB := model.LOG_DB
	model.LOG_DB = db
	previousGroups := setting.UserUsableGroups2JSONString()
	previousModelRatios := ratio_setting.ModelRatio2JSONString()
	previousModelPrices := ratio_setting.ModelPrice2JSONString()
	previousGroupRatios := ratio_setting.GroupRatio2JSONString()
	fetchSettings := system_setting.GetFetchSetting()
	previousFetchSettings := *fetchSettings
	fetchSettings.AllowPrivateIp = true
	fetchSettings.AllowedPorts = []string{"1-65535"}

	t.Cleanup(func() {
		workspace.SetDefaultBlobStore(prevBlobStore)
		model.LOG_DB = prevLogDB
		*fetchSettings = previousFetchSettings
		_ = setting.UpdateUserUsableGroupsByJSONString(previousGroups)
		_ = ratio_setting.UpdateModelRatioByJSONString(previousModelRatios)
		_ = ratio_setting.UpdateModelPriceByJSONString(previousModelPrices)
		_ = ratio_setting.UpdateGroupRatioByJSONString(previousGroupRatios)
		service.InitHttpClient()
	})

	service.InitHttpClient()
	require.NoError(t, setting.UpdateUserUsableGroupsByJSONString(`{"default":"Default"}`))
	require.NoError(t, ratio_setting.UpdateGroupRatioByJSONString(`{"default":1}`))
	require.NoError(t, ratio_setting.UpdateModelRatioByJSONString(`{"gpt-image-url-test":1}`))
	require.NoError(t, ratio_setting.UpdateModelPriceByJSONString(`{"gpt-image-url-test":0.03}`))

	tinyPNG := []byte{
		0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
		0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
		0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
		0x08, 0x02, 0x00, 0x00, 0x00, 0x90, 0x77, 0x53,
		0xde, 0x00, 0x00, 0x00, 0x0c, 0x49, 0x44, 0x41,
		0x54, 0x08, 0xd7, 0x63, 0xf8, 0xcf, 0xc0, 0x00,
		0x00, 0x03, 0x01, 0x01, 0x00, 0x18, 0xdd, 0x8d,
		0xb0, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e,
		0x44, 0xae, 0x42, 0x60, 0x82,
	}

	var mode string
	var upstream *httptest.Server
	upstream = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/v1/images/generations":
			w.Header().Set("Content-Type", "application/json")
			var itemURL string
			switch mode {
			case "remote_png":
				itemURL = upstream.URL + "/api/images/store/generated-1.png"
			case "data_uri":
				itemURL = "data:image/png;base64," + base64.StdEncoding.EncodeToString(tinyPNG)
			case "html_error":
				itemURL = upstream.URL + "/api/images/store/not-an-image.png"
			}
			respRaw, _ := common.Marshal(map[string]any{
				"created": 1700000000,
				"data": []map[string]any{
					{"url": itemURL},
				},
			})
			_, _ = w.Write(respRaw)
		case "/api/images/store/generated-1.png":
			w.Header().Set("Content-Type", "image/png")
			_, _ = w.Write(tinyPNG)
		case "/api/images/store/not-an-image.png":
			w.Header().Set("Content-Type", "text/html")
			_, _ = io.WriteString(w, "<html><body>blocked</body></html>")
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer upstream.Close()

	user := model.User{
		Id:       882,
		Username: "url_image_tester",
		AffCode:  "UI882",
		Group:    "default",
		Status:   common.UserStatusEnabled,
		Role:     common.RoleCommonUser,
		Quota:    5_000_000,
	}
	require.NoError(t, db.Create(&user).Error)

	baseURL := upstream.URL
	ch := model.Channel{
		Id:       921,
		Name:     "url-image-upstream",
		Type:     constant.ChannelTypeOpenAI,
		Key:      "sk-test-url-img",
		BaseURL:  &baseURL,
		Status:   common.ChannelStatusEnabled,
		Models:   "gpt-image-url-test",
		Group:    "default",
		Priority: common.GetPointer(int64(10)),
		Weight:   common.GetPointer(uint(1)),
	}
	require.NoError(t, db.Create(&ch).Error)
	require.NoError(t, ch.AddAbilities(db))
	model.InitChannelCache()

	ctx := context.Background()

	t.Run("downloads external image URL and persists workspace asset with synced studio task", func(t *testing.T) {
		mode = "remote_png"
		res, genErr := executeAgentKitMediaGeneration(ctx, agentkit.MediaGenerationRequest{
			UserID:         user.Id,
			ConversationID: "conv_url_img_1",
			Kind:           "image",
			ModelName:      "gpt-image-url-test",
			Prompt:         "Modern healthcare visualization",
			Count:          1,
			Size:           "1536x1024",
		})
		require.NoError(t, genErr)
		require.Len(t, res.Items, 1)

		item := res.Items[0]
		require.NotEmpty(t, item.AssetID, "external URL image must be persisted to workspace assets with asset_id")
		assert.True(t, strings.HasPrefix(item.AssetID, "ast_"))
		assert.Contains(t, item.URL, "/api/mowan/workspace/assets/"+item.AssetID+"/content")
		assert.Equal(t, "image/png", item.MimeType)

		assetRec, rawBytes, rErr := workspace.ReadAssetBytes(ctx, db, blobStore, user.Id, item.AssetID, workspace.MaxAssetImageBytes)
		require.NoError(t, rErr)
		require.NotNil(t, assetRec)
		assert.Equal(t, "image", assetRec.Kind)
		assert.Equal(t, tinyPNG, rawBytes)

		// Studio task output must also carry the persisted asset_id!
		tasks, lErr := studios.ListStudioTasks(ctx, db, user.Id, studios.TaskListQuery{Scope: "all"})
		require.NoError(t, lErr)
		require.NotEmpty(t, tasks)
		var matchedTask *studios.StudioTaskDTO
		for i := range tasks {
			if tasks[i].ID == res.StudioTaskID {
				matchedTask = &tasks[i]
				break
			}
		}
		require.NotNil(t, matchedTask)
		require.Len(t, matchedTask.Outputs, 1)
		assert.Equal(t, item.AssetID, matchedTask.Outputs[0].AssetID)
	})

	t.Run("decodes data URI in url field and persists workspace asset", func(t *testing.T) {
		mode = "data_uri"
		res, genErr := executeAgentKitMediaGeneration(ctx, agentkit.MediaGenerationRequest{
			UserID:         user.Id,
			ConversationID: "conv_url_img_2",
			Kind:           "image",
			ModelName:      "gpt-image-url-test",
			Prompt:         "Data URI image",
			Count:          1,
		})
		require.NoError(t, genErr)
		require.Len(t, res.Items, 1)
		require.NotEmpty(t, res.Items[0].AssetID, "data URI image must be persisted to workspace assets")
		_, rawBytes, rErr := workspace.ReadAssetBytes(ctx, db, blobStore, user.Id, res.Items[0].AssetID, workspace.MaxAssetImageBytes)
		require.NoError(t, rErr)
		assert.Equal(t, tinyPNG, rawBytes)
	})

	t.Run("rejects non-image HTML response cleanly and falls back to original URL", func(t *testing.T) {
		mode = "html_error"
		res, genErr := executeAgentKitMediaGeneration(ctx, agentkit.MediaGenerationRequest{
			UserID:         user.Id,
			ConversationID: "conv_url_img_3",
			Kind:           "image",
			ModelName:      "gpt-image-url-test",
			Prompt:         "HTML error fallback",
			Count:          1,
		})
		require.NoError(t, genErr)
		require.Len(t, res.Items, 1)
		assert.Empty(t, res.Items[0].AssetID, "HTML payload must never be persisted as an image asset")
		assert.Equal(t, upstream.URL+"/api/images/store/not-an-image.png", res.Items[0].URL)
	})
}
