package controller

import (
	"bytes"
	"context"
	"encoding/base64"
	"errors"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	hostdto "github.com/QuantumNous/new-api/dto"
	"github.com/QuantumNous/new-api/internal/mowan/mediaworker"
	"github.com/QuantumNous/new-api/internal/mowan/smartrouting"
	"github.com/QuantumNous/new-api/internal/mowan/studios"
	"github.com/QuantumNous/new-api/internal/mowan/workspace"
	"github.com/QuantumNous/new-api/middleware"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/QuantumNous/new-api/service"
	"github.com/gin-gonic/gin"
)

var registerWorkspaceStudiosOnce sync.Once

// RegisterWorkspaceStudiosExecutors wires Wave-3 multimodal studios to the real
// in-process gateway Relay, Task Plugin, Midjourney, Video, Audio TTS, Smart Routing,
// and media probing layers (zero long-lived API keys leaked to browsers).
func RegisterWorkspaceStudiosExecutors() {
	registerWorkspaceStudiosOnce.Do(func() {
		studios.SetExecutors(studios.ExecutorSet{
			Image:          executeStudioImage,
			Video:          executeStudioVideo,
			VideoRemix:     executeStudioVideoRemix,
			AudioMusic:     executeStudioAudioMusic,
			AudioTTS:       executeStudioAudioTTS,
			TextCompletion: executeStudioTextCompletion,
			TaskSync:       executeStudioTaskSync,
			ProbeDuration:  executeStudioProbeAudioDuration,
		})
	})
}

func buildStudioRoutingPolicy(modelName string, routing *workspace.ResolvedUserRouting) *model.TokenRouting {
	if routing == nil || routing.Strategy == "manual" || len(routing.OrderedCandidateGroups) == 0 {
		return nil
	}
	strat := routing.Strategy
	switch strat {
	case "balanced", "price", "speed", "success":
	default:
		strat = "balanced"
	}
	policy := smartrouting.Policy{
		SchemaVersion: 1,
		Mode:          "smart",
		Strategy:      "custom",
		Models: map[string]smartrouting.ModelPolicy{
			modelName: {
				Strategy: strat,
				Groups:   routing.OrderedCandidateGroups,
			},
		},
	}
	canonical, err := policy.CanonicalJSON()
	if err != nil {
		return nil
	}
	return &model.TokenRouting{
		SchemaVersion: 1,
		Mode:          "smart",
		PolicyJSON:    canonical,
		Version:       1,
	}
}

func attachStudioContext(c *gin.Context, user *model.User, tokenName string, modelName string, routing *workspace.ResolvedUserRouting) {
	c.Set("id", user.Id)
	c.Set("role", user.Role)
	c.Set("mowan_workspace_internal_relay", true)
	c.Set(common.RequestIdKey, common.GetUUID())
	user.ToBaseUser().WriteContext(c)
	_ = middleware.SetupContextForToken(c, &model.Token{
		UserId:         user.Id,
		Name:           tokenName,
		Group:          user.Group,
		Status:         common.TokenStatusEnabled,
		ExpiredTime:    -1,
		UnlimitedQuota: true,
	})
	usingGroup := user.Group
	if routing != nil && len(routing.OrderedCandidateGroups) > 0 {
		usingGroup = routing.OrderedCandidateGroups[0]
	}
	common.SetContextKey(c, constant.ContextKeyUsingGroup, usingGroup)

	constraints := service.GetChannelConstraints(c)
	if routing != nil {
		if routing.ManualChannelID != nil && *routing.ManualChannelID > 0 {
			constraints.AddPin(hostdto.ChannelPin{
				ChannelId: *routing.ManualChannelID,
				Source:    hostdto.PinSourceToken,
				Rank:      hostdto.PinRankToken,
				RetryMode: hostdto.PinRetrySingleAttempt,
			})
		} else if len(routing.ParticipatingChannels) > 0 {
			constraints.AddFilter(hostdto.ChannelFilter{
				Kind:              hostdto.FilterAllowedChannelIDs,
				AllowedChannelIDs: routing.ParticipatingChannels,
			})
		}
		if routingRow := buildStudioRoutingPolicy(modelName, routing); routingRow != nil && (routing.ManualChannelID == nil || *routing.ManualChannelID <= 0) {
			c.Set("mowan_routing_playground", true)
			c.Set(smartrouting.ContextKey, routingRow)
		}
	}
}

func loadEnabledStudioUser(userID int) (*model.User, error) {
	user, err := model.GetUserById(userID, false)
	if err != nil {
		return nil, fmt.Errorf("load workspace user: %w", err)
	}
	if user.Status != common.UserStatusEnabled {
		return nil, errors.New("user account is disabled")
	}
	return user, nil
}

func isMidjourneyModel(modelName string) bool {
	lower := strings.ToLower(strings.TrimSpace(modelName))
	return strings.HasPrefix(lower, "mj") || strings.Contains(lower, "midjourney")
}

func executeStudioImage(ctx context.Context, req studios.ImageSubmitRequest) (*studios.StudioExecutionResult, error) {
	user, err := loadEnabledStudioUser(req.UserID)
	if err != nil {
		return nil, err
	}

	if isMidjourneyModel(req.ModelName) {
		return executeStudioMidjourney(ctx, user, req)
	}

	payload := map[string]any{
		"model":  req.ModelName,
		"prompt": req.Prompt,
		"n":      req.Count,
	}
	if req.Size != "" {
		payload["size"] = req.Size
	}
	if req.Quality != "" {
		payload["quality"] = req.Quality
	}
	if req.Ratio != "" && req.Ratio != "adaptive" {
		payload["aspect_ratio"] = req.Ratio
	}
	if req.Resolution != "" && req.Resolution != "adaptive" {
		payload["resolution"] = req.Resolution
	}
	if req.OutputFormat != "" {
		payload["output_format"] = strings.ToLower(req.OutputFormat)
	}
	if req.Transparent {
		payload["background"] = "transparent"
	}
	if req.WebSearch {
		payload["web_search"] = true
	}
	if req.Thinking != "" {
		payload["thinking"] = req.Thinking
	}
	if len(req.ReferenceAssets) > 0 {
		imgRefs := make([]string, 0, len(req.ReferenceAssets))
		for _, ref := range req.ReferenceAssets {
			if strings.TrimSpace(ref.URL) != "" {
				imgRefs = append(imgRefs, ref.URL)
			}
		}
		if len(imgRefs) > 0 {
			payload["image_urls"] = imgRefs
		}
	}
	for k, v := range req.ExtraParams {
		if _, exists := payload[k]; !exists {
			payload[k] = v
		}
	}

	rawBody, err := common.Marshal(payload)
	if err != nil {
		return nil, err
	}
	path := "/v1/images/generations"
	httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, path, bytes.NewReader(rawBody))
	if err != nil {
		return nil, err
	}
	httpReq.RequestURI = path
	httpReq.Header.Set("Content-Type", "application/json")
	httpReq.RemoteAddr = "127.0.0.1:0"

	res := &studios.StudioExecutionResult{
		Protocol: "openai_images",
		Status:   studios.TaskStatusSucceeded,
		Progress: 100,
	}
	rec := newStreamingRelayWriter(nil)

	engine := gin.New()
	engine.POST(path,
		middleware.BodyStorageCleanup(),
		func(c *gin.Context) {
			attachStudioContext(c, user, "workspace-studio-image", req.ModelName, req.Routing)
			c.Next()
			res.ChannelID = c.GetInt("channel_id")
			res.ChannelName = c.GetString("channel_name")
			res.SettledQuota = int64(c.GetInt("mowan_settled_quota"))
		},
		middleware.SystemPerformanceCheck(),
		middleware.RoutingModelRequestRateLimit(),
		middleware.RouteTaskPluginEndpoint(),
		middleware.PrepareTaskPluginEndpoint(),
		middleware.Distribute(),
		func(c *gin.Context) {
			RelayTaskPluginEndpoint(c, func(c *gin.Context) {
				Relay(c, types.RelayFormatOpenAIImage)
			})
		},
	)

	engine.ServeHTTP(rec, httpReq)
	rawResp := rec.jsonBuf.Bytes()
	if rec.status >= 400 {
		msg := extractRelayErrorMessage(rawResp, rec.status)
		res.Status = studios.TaskStatusFailed
		res.UpstreamError = msg
		return res, errors.New(msg)
	}

	var parsed struct {
		TaskID string `json:"task_id"`
		ID     string `json:"id"`
		Data   []struct {
			URL           string `json:"url"`
			B64JSON       string `json:"b64_json"`
			RevisedPrompt string `json:"revised_prompt"`
		} `json:"data"`
	}
	if err := common.Unmarshal(rawResp, &parsed); err == nil {
		if len(parsed.Data) > 0 {
			for i, item := range parsed.Data {
				if strings.TrimSpace(item.URL) != "" {
					res.Outputs = append(res.Outputs, studios.StudioTaskOutput{
						Kind:  "image",
						URL:   strings.TrimSpace(item.URL),
						Title: fmt.Sprintf("%s #%d", req.ModelName, i+1),
					})
					continue
				}
				if strings.TrimSpace(item.B64JSON) != "" {
					imgBytes, decErr := base64.StdEncoding.DecodeString(strings.TrimSpace(item.B64JSON))
					if decErr == nil && len(imgBytes) > 0 {
						ext := ".png"
						mimeStr := "image/png"
						switch strings.ToUpper(req.OutputFormat) {
						case "JPEG", "JPG":
							ext = ".jpg"
							mimeStr = "image/jpeg"
						case "WEBP":
							ext = ".webp"
							mimeStr = "image/webp"
						case "GIF":
							ext = ".gif"
							mimeStr = "image/gif"
						}
						if saved, sErr := workspace.SaveAssetRecord(ctx, model.DB, nil, workspace.SaveAssetInput{
							UserID:              req.UserID,
							Filename:            fmt.Sprintf("studio-image-%d%s", i+1, ext),
							DeclaredContentType: mimeStr,
							Name:                fmt.Sprintf("%s #%d", req.ModelName, i+1),
							Description:         req.Prompt,
							Data:                imgBytes,
						}); sErr == nil {
							res.Outputs = append(res.Outputs, studios.StudioTaskOutput{
								Kind:     "image",
								URL:      fmt.Sprintf("/api/mowan/workspace/assets/%s/content", saved.ID),
								MimeType: saved.MimeType,
								AssetID:  saved.ID,
								Title:    saved.Name,
							})
						} else {
							res.Outputs = append(res.Outputs, studios.StudioTaskOutput{
								Kind:     "image",
								URL:      fmt.Sprintf("data:%s;base64,%s", mimeStr, strings.TrimSpace(item.B64JSON)),
								MimeType: mimeStr,
								Title:    fmt.Sprintf("%s #%d", req.ModelName, i+1),
							})
						}
					}
				}
			}
		} else if tid := firstNonEmptyStr(parsed.TaskID, parsed.ID); tid != "" {
			res.Protocol = "task_plugin"
			res.GatewayTaskID = tid
			res.Status = studios.TaskStatusQueued
			res.Progress = 5
		}
	}
	return res, nil
}

func executeStudioMidjourney(ctx context.Context, user *model.User, req studios.ImageSubmitRequest) (*studios.StudioExecutionResult, error) {
	prompt := req.Prompt
	if req.Ratio != "" && req.Ratio != "adaptive" && !strings.Contains(prompt, "--ar") {
		prompt += " --ar " + req.Ratio
	}
	if req.Version != "" && !strings.Contains(prompt, "--v") && !strings.Contains(prompt, "--niji") {
		if strings.HasPrefix(strings.ToLower(req.Version), "niji") {
			prompt += " --" + strings.ToLower(req.Version)
		} else {
			prompt += " --v " + strings.TrimPrefix(strings.ToLower(req.Version), "v")
		}
	}
	if req.MJStyle == "raw" && !strings.Contains(prompt, "--style") {
		prompt += " --style raw"
	}
	if req.MJStylize > 0 && !strings.Contains(prompt, "--s") {
		prompt += fmt.Sprintf(" --s %d", req.MJStylize)
	}
	if req.MJChaos > 0 && !strings.Contains(prompt, "--c") {
		prompt += fmt.Sprintf(" --c %d", req.MJChaos)
	}

	payload := map[string]any{
		"prompt": prompt,
	}
	rawBody, err := common.Marshal(payload)
	if err != nil {
		return nil, err
	}
	path := "/mj/submit/imagine"
	httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, path, bytes.NewReader(rawBody))
	if err != nil {
		return nil, err
	}
	httpReq.RequestURI = path
	httpReq.Header.Set("Content-Type", "application/json")
	httpReq.RemoteAddr = "127.0.0.1:0"

	res := &studios.StudioExecutionResult{
		Protocol: "midjourney",
		Status:   studios.TaskStatusQueued,
		Progress: 5,
	}
	rec := newStreamingRelayWriter(nil)

	engine := gin.New()
	engine.POST(path,
		middleware.BodyStorageCleanup(),
		func(c *gin.Context) {
			attachStudioContext(c, user, "workspace-studio-mj", req.ModelName, req.Routing)
			c.Next()
			res.ChannelID = c.GetInt("channel_id")
			res.ChannelName = c.GetString("channel_name")
			res.PreDeductedQuota = int64(c.GetInt("mowan_settled_quota"))
		},
		middleware.SystemPerformanceCheck(),
		middleware.RoutingModelRequestRateLimit(),
		middleware.Distribute(),
		RelayMidjourney,
	)

	engine.ServeHTTP(rec, httpReq)
	rawResp := rec.jsonBuf.Bytes()
	if rec.status >= 400 {
		msg := extractRelayErrorMessage(rawResp, rec.status)
		res.Status = studios.TaskStatusFailed
		res.UpstreamError = msg
		return res, errors.New(msg)
	}
	var parsed struct {
		Result string `json:"result"`
		Code   int    `json:"code"`
		Desc   string `json:"description"`
	}
	if err := common.Unmarshal(rawResp, &parsed); err == nil {
		if parsed.Result != "" {
			res.GatewayTaskID = parsed.Result
		} else if parsed.Code != 0 && parsed.Code != 1 && parsed.Code != 22 {
			res.Status = studios.TaskStatusFailed
			res.UpstreamError = firstNonEmptyStr(parsed.Desc, "Midjourney submission rejected")
			return res, errors.New(res.UpstreamError)
		}
	}
	return res, nil
}

func executeStudioVideo(ctx context.Context, req studios.VideoSubmitRequest) (*studios.StudioExecutionResult, error) {
	user, err := loadEnabledStudioUser(req.UserID)
	if err != nil {
		return nil, err
	}

	prompt := req.Prompt
	if len(req.Cameras) > 0 {
		prompt = strings.TrimSpace(prompt + "\n[Camera Movements: " + strings.Join(req.Cameras, ", ") + "]")
	}

	payload := map[string]any{
		"model":  req.ModelName,
		"prompt": prompt,
	}
	if req.SmartDuration {
		payload["duration"] = -1
	} else if req.DurationSec > 0 {
		payload["duration"] = req.DurationSec
	}
	if req.AspectRatio != "" && req.AspectRatio != "adaptive" {
		payload["aspect_ratio"] = req.AspectRatio
		payload["ratio"] = req.AspectRatio
	}
	if req.Resolution != "" {
		payload["resolution"] = req.Resolution
	}
	if req.Count > 1 {
		payload["n"] = req.Count
	}
	if req.Flow != "" {
		payload["flow"] = req.Flow
	}
	images := make([]string, 0)
	for _, ref := range req.ReferenceAssets {
		if strings.TrimSpace(ref.URL) == "" {
			continue
		}
		switch ref.Slot {
		case "firstFrame":
			payload["first_frame_image"] = ref.URL
			images = append(images, ref.URL)
		case "lastFrame":
			payload["last_frame_image"] = ref.URL
			images = append(images, ref.URL)
		case "referenceVideo", "lipReference":
			payload["video_url"] = ref.URL
		case "referenceAudio":
			payload["audio_url"] = ref.URL
		default:
			images = append(images, ref.URL)
		}
	}
	if len(images) > 0 {
		payload["images"] = images
		if _, ok := payload["image"]; !ok {
			payload["image"] = images[0]
		}
	}
	if req.ReferenceLink != "" {
		payload["reference_link"] = req.ReferenceLink
	}
	for k, v := range req.ExtraParams {
		if _, exists := payload[k]; !exists {
			payload[k] = v
		}
	}

	rawBody, err := common.Marshal(payload)
	if err != nil {
		return nil, err
	}
	path := "/v1/video/generations"
	httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, path, bytes.NewReader(rawBody))
	if err != nil {
		return nil, err
	}
	httpReq.RequestURI = path
	httpReq.Header.Set("Content-Type", "application/json")
	httpReq.RemoteAddr = "127.0.0.1:0"

	res := &studios.StudioExecutionResult{
		Protocol: "task_plugin",
		Status:   studios.TaskStatusQueued,
		Progress: 5,
	}
	rec := newStreamingRelayWriter(nil)

	engine := gin.New()
	engine.POST(path,
		middleware.BodyStorageCleanup(),
		func(c *gin.Context) {
			attachStudioContext(c, user, "workspace-studio-video", req.ModelName, req.Routing)
			c.Next()
			res.ChannelID = c.GetInt("channel_id")
			res.ChannelName = c.GetString("channel_name")
			res.PreDeductedQuota = int64(c.GetInt("mowan_settled_quota"))
		},
		middleware.SystemPerformanceCheck(),
		middleware.PinTaskPluginEndpoint(),
		middleware.TaskPluginEndpointOnly(middleware.RoutingModelRequestRateLimit()),
		middleware.PrepareTaskPluginEndpoint(),
		middleware.Distribute(),
		func(c *gin.Context) {
			RelayTaskPluginEndpoint(c, RelayTask)
		},
	)

	engine.ServeHTTP(rec, httpReq)
	rawResp := rec.jsonBuf.Bytes()
	if rec.status >= 400 {
		msg := extractRelayErrorMessage(rawResp, rec.status)
		res.Status = studios.TaskStatusFailed
		res.UpstreamError = msg
		return res, errors.New(msg)
	}
	var parsed struct {
		TaskID string `json:"task_id"`
		ID     string `json:"id"`
		Data   struct {
			TaskID string `json:"task_id"`
			ID     string `json:"id"`
		} `json:"data"`
	}
	if err := common.Unmarshal(rawResp, &parsed); err == nil {
		res.GatewayTaskID = firstNonEmptyStr(parsed.TaskID, parsed.ID, parsed.Data.TaskID, parsed.Data.ID)
	}
	return res, nil
}

func executeStudioVideoRemix(ctx context.Context, req studios.VideoRemixRequest) (*studios.StudioExecutionResult, error) {
	user, err := loadEnabledStudioUser(req.UserID)
	if err != nil {
		return nil, err
	}
	payload := map[string]any{
		"model":  req.ModelName,
		"prompt": req.Prompt,
	}
	rawBody, err := common.Marshal(payload)
	if err != nil {
		return nil, err
	}
	path := fmt.Sprintf("/v1/videos/%s/remix", req.OriginVideoID)
	httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, path, bytes.NewReader(rawBody))
	if err != nil {
		return nil, err
	}
	httpReq.RequestURI = path
	httpReq.Header.Set("Content-Type", "application/json")
	httpReq.RemoteAddr = "127.0.0.1:0"

	res := &studios.StudioExecutionResult{
		Protocol: "video_remix",
		Status:   studios.TaskStatusQueued,
		Progress: 5,
	}
	rec := newStreamingRelayWriter(nil)

	engine := gin.New()
	engine.POST("/v1/videos/:video_id/remix",
		middleware.BodyStorageCleanup(),
		func(c *gin.Context) {
			attachStudioContext(c, user, "workspace-studio-video-remix", req.ModelName, req.Routing)
			c.Next()
			res.ChannelID = c.GetInt("channel_id")
			res.ChannelName = c.GetString("channel_name")
			res.PreDeductedQuota = int64(c.GetInt("mowan_settled_quota"))
		},
		middleware.SystemPerformanceCheck(),
		middleware.Distribute(),
		RelayTask,
	)

	engine.ServeHTTP(rec, httpReq)
	rawResp := rec.jsonBuf.Bytes()
	if rec.status >= 400 {
		msg := extractRelayErrorMessage(rawResp, rec.status)
		res.Status = studios.TaskStatusFailed
		res.UpstreamError = msg
		return res, errors.New(msg)
	}
	var parsed struct {
		ID     string `json:"id"`
		TaskID string `json:"task_id"`
	}
	if err := common.Unmarshal(rawResp, &parsed); err == nil {
		res.GatewayTaskID = firstNonEmptyStr(parsed.TaskID, parsed.ID)
	}
	return res, nil
}

func executeStudioAudioMusic(ctx context.Context, req studios.AudioMusicSubmitRequest) (*studios.StudioExecutionResult, error) {
	user, err := loadEnabledStudioUser(req.UserID)
	if err != nil {
		return nil, err
	}
	lowerModel := strings.ToLower(strings.TrimSpace(req.ModelName))
	isHailuo := strings.Contains(lowerModel, "music-2.5") || strings.Contains(lowerModel, "hailuo") || strings.Contains(lowerModel, "minimax")
	pluginKey := "sunoapi"
	protocol := "suno"
	payload := map[string]any{
		"model": req.ModelName,
		"title": req.Title,
		"tags":  req.Style,
	}
	if isHailuo {
		pluginKey = "mowan-hailuo-music"
		protocol = "hailuo_music"
		payload = map[string]any{
			"model":  req.ModelName,
			"prompt": req.Style,
			"lyrics": req.Lyrics,
			"audio_setting": map[string]any{
				"sample_rate": req.SampleRate,
				"bitrate":     req.Bitrate,
				"format":      "mp3",
			},
			"n": req.Count,
		}
		if req.Mode == "instrumental" {
			payload["lyrics"] = "[Instrumental]"
		}
	} else {
		payload["prompt"] = req.Lyrics
		payload["make_instrumental"] = req.Mode == "instrumental"
		if req.Version != "" {
			payload["mv"] = req.Version
		}
		if req.VocalGender != "" {
			payload["vocal_gender"] = req.VocalGender
		}
	}
	for k, v := range req.ExtraParams {
		if _, exists := payload[k]; !exists {
			payload[k] = v
		}
	}

	rawBody, err := common.Marshal(payload)
	if err != nil {
		return nil, err
	}
	path := "/v1/tasks/" + pluginKey
	httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, path, bytes.NewReader(rawBody))
	if err != nil {
		return nil, err
	}
	httpReq.RequestURI = path
	httpReq.Header.Set("Content-Type", "application/json")
	httpReq.RemoteAddr = "127.0.0.1:0"

	res := &studios.StudioExecutionResult{
		Protocol: protocol,
		Status:   studios.TaskStatusQueued,
		Progress: 5,
	}
	rec := newStreamingRelayWriter(nil)

	engine := gin.New()
	engine.POST("/v1/tasks/:key",
		middleware.BodyStorageCleanup(),
		func(c *gin.Context) {
			attachStudioContext(c, user, "workspace-studio-music", req.ModelName, req.Routing)
			c.Next()
			res.ChannelID = c.GetInt("channel_id")
			res.ChannelName = c.GetString("channel_name")
			res.PreDeductedQuota = int64(c.GetInt("mowan_settled_quota"))
		},
		middleware.SystemPerformanceCheck(),
		middleware.PrepareTaskPluginSubmit(),
		middleware.Distribute(),
		RelayTask,
	)

	engine.ServeHTTP(rec, httpReq)
	rawResp := rec.jsonBuf.Bytes()
	if rec.status >= 400 {
		msg := extractRelayErrorMessage(rawResp, rec.status)
		res.Status = studios.TaskStatusFailed
		res.UpstreamError = msg
		return res, errors.New(msg)
	}
	var parsed struct {
		TaskID string `json:"task_id"`
		ID     string `json:"id"`
		Data   any    `json:"data"`
	}
	if err := common.Unmarshal(rawResp, &parsed); err == nil {
		res.GatewayTaskID = firstNonEmptyStr(parsed.TaskID, parsed.ID)
		if res.GatewayTaskID == "" {
			if s, ok := parsed.Data.(string); ok {
				res.GatewayTaskID = strings.TrimSpace(s)
			}
		}
	}
	return res, nil
}

func executeStudioAudioTTS(ctx context.Context, req studios.AudioTTSSubmitRequest) (*studios.StudioExecutionResult, error) {
	user, err := loadEnabledStudioUser(req.UserID)
	if err != nil {
		return nil, err
	}
	voice := firstNonEmptyStr(req.RemoteVoiceID, req.VoiceID, "alloy")
	format := strings.ToLower(strings.TrimSpace(req.OutputFormat))
	if format == "" {
		format = "mp3"
	}
	payload := map[string]any{
		"model":           req.ModelName,
		"input":           req.Text,
		"voice":           voice,
		"speed":           req.Speed,
		"response_format": format,
	}
	if req.Pitch != "" {
		payload["pitch"] = req.Pitch
	}
	if req.Emotion != "" {
		payload["emotion"] = req.Emotion
	}
	if req.SoundEffect != "" {
		payload["sound_effect"] = req.SoundEffect
	}
	if req.QualityTier != "" {
		payload["quality_tier"] = req.QualityTier
	}

	rawBody, err := common.Marshal(payload)
	if err != nil {
		return nil, err
	}
	path := "/v1/audio/speech"
	httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, path, bytes.NewReader(rawBody))
	if err != nil {
		return nil, err
	}
	httpReq.RequestURI = path
	httpReq.Header.Set("Content-Type", "application/json")
	httpReq.RemoteAddr = "127.0.0.1:0"

	res := &studios.StudioExecutionResult{
		Protocol: "tts",
		Status:   studios.TaskStatusSucceeded,
		Progress: 100,
	}
	rec := newStreamingRelayWriter(nil)

	engine := gin.New()
	engine.POST(path,
		middleware.BodyStorageCleanup(),
		func(c *gin.Context) {
			attachStudioContext(c, user, "workspace-studio-tts", req.ModelName, req.Routing)
			c.Next()
			res.ChannelID = c.GetInt("channel_id")
			res.ChannelName = c.GetString("channel_name")
			res.SettledQuota = int64(c.GetInt("mowan_settled_quota"))
		},
		middleware.SystemPerformanceCheck(),
		middleware.RoutingModelRequestRateLimit(),
		middleware.Distribute(),
		func(c *gin.Context) {
			Relay(c, types.RelayFormatOpenAIAudio)
		},
	)

	engine.ServeHTTP(rec, httpReq)
	audioBytes := rec.jsonBuf.Bytes()
	if rec.status >= 400 {
		msg := extractRelayErrorMessage(audioBytes, rec.status)
		res.Status = studios.TaskStatusFailed
		res.UpstreamError = msg
		return res, errors.New(msg)
	}
	if len(audioBytes) == 0 {
		return nil, errors.New("upstream TTS returned empty audio")
	}
	mimeStr := "audio/mpeg"
	ext := ".mp3"
	switch format {
	case "wav":
		mimeStr = "audio/wav"
		ext = ".wav"
	case "ogg":
		mimeStr = "audio/ogg"
		ext = ".ogg"
	}
	saved, saveErr := workspace.SaveAssetRecord(ctx, model.DB, nil, workspace.SaveAssetInput{
		UserID:              req.UserID,
		Filename:            "tts-" + common.GetUUID()[:8] + ext,
		DeclaredContentType: mimeStr,
		Name:                fmt.Sprintf("TTS (%s)", req.ModelName),
		Description:         req.Text,
		Meta: map[string]any{
			"source":        "studio_tts",
			"model":         req.ModelName,
			"voice":         voice,
			"source_origin": "generation",
		},
		Data: audioBytes,
	})
	if saveErr == nil {
		res.Outputs = []studios.StudioTaskOutput{{
			Kind:     "audio",
			URL:      fmt.Sprintf("/api/mowan/workspace/assets/%s/content", saved.ID),
			MimeType: saved.MimeType,
			AssetID:  saved.ID,
			Title:    saved.Name,
		}}
	} else {
		res.Outputs = []studios.StudioTaskOutput{{
			Kind:     "audio",
			URL:      fmt.Sprintf("data:%s;base64,%s", mimeStr, base64.StdEncoding.EncodeToString(audioBytes)),
			MimeType: mimeStr,
			Title:    fmt.Sprintf("TTS (%s)", req.ModelName),
		}}
	}
	return res, nil
}

func executeStudioTextCompletion(ctx context.Context, req studios.TextCompletionRequest) (*studios.TextCompletionResult, error) {
	messages := make([]map[string]any, 0, 2)
	if strings.TrimSpace(req.SystemPrompt) != "" {
		messages = append(messages, map[string]any{
			"role":    "system",
			"content": req.SystemPrompt,
		})
	}
	messages = append(messages, map[string]any{
		"role":    "user",
		"content": req.UserPrompt,
	})
	bodyMap := map[string]any{
		"model":    req.ModelName,
		"messages": messages,
		"stream":   false,
	}
	if req.MaxTokens > 0 {
		bodyMap["max_tokens"] = req.MaxTokens
	}
	payloadJSON, err := common.Marshal(bodyMap)
	if err != nil {
		return nil, err
	}

	var collected strings.Builder
	internalReq := workspace.InternalChatRelayRequest{
		UserID:          req.UserID,
		ModelName:       req.ModelName,
		RoutingStrategy: req.RoutingStrategy,
		PayloadJSON:     payloadJSON,
		OnRawSSELine: func(raw []byte) error {
			trimmed := strings.TrimSpace(string(raw))
			if trimmed == "" || trimmed == "[DONE]" {
				return nil
			}
			var chunk struct {
				Choices []struct {
					Message struct {
						Content string `json:"content"`
					} `json:"message"`
					Delta struct {
						Content string `json:"content"`
					} `json:"delta"`
				} `json:"choices"`
			}
			if common.Unmarshal(raw, &chunk) == nil && len(chunk.Choices) > 0 {
				if chunk.Choices[0].Message.Content != "" {
					collected.WriteString(chunk.Choices[0].Message.Content)
				} else if chunk.Choices[0].Delta.Content != "" {
					collected.WriteString(chunk.Choices[0].Delta.Content)
				}
			}
			return nil
		},
	}
	if req.Routing != nil {
		internalReq.RoutingStrategy = req.Routing.Strategy
		internalReq.ManualChannelID = req.Routing.ManualChannelID
		internalReq.ParticipatingIDs = req.Routing.ParticipatingChannels
		internalReq.OrderedGroups = req.Routing.OrderedCandidateGroups
	}

	relayRes, err := executeWorkspaceChatRelay(ctx, internalReq)
	if err != nil {
		return nil, err
	}
	return &studios.TextCompletionResult{
		Text:        strings.TrimSpace(collected.String()),
		ModelName:   req.ModelName,
		ChannelID:   relayRes.ChannelID,
		ChannelName: relayRes.ChannelName,
		QuotaCost:   relayRes.QuotaCost,
	}, nil
}

func executeStudioTaskSync(ctx context.Context, userID int, protocol, gatewayTaskID string) (*studios.GatewayTaskSyncResult, error) {
	if strings.TrimSpace(gatewayTaskID) == "" {
		return &studios.GatewayTaskSyncResult{Found: false}, nil
	}
	if protocol == "midjourney" {
		mj := model.GetByMJId(userID, gatewayTaskID)
		if mj == nil {
			return &studios.GatewayTaskSyncResult{Found: false}, nil
		}
		res := &studios.GatewayTaskSyncResult{
			Found:         true,
			Progress:      parseProgressPercent(mj.Progress),
			UpstreamError: strings.TrimSpace(mj.FailReason),
			SettledQuota:  int64(mj.Quota),
		}
		switch strings.ToUpper(strings.TrimSpace(mj.Status)) {
		case "SUCCESS":
			res.Status = studios.TaskStatusSucceeded
			res.Progress = 100
			if strings.TrimSpace(mj.ImageUrl) != "" {
				res.Outputs = append(res.Outputs, studios.StudioTaskOutput{
					Kind: "image",
					URL:  strings.TrimSpace(mj.ImageUrl),
				})
			}
			if strings.TrimSpace(mj.VideoUrl) != "" {
				res.Outputs = append(res.Outputs, studios.StudioTaskOutput{
					Kind: "video",
					URL:  strings.TrimSpace(mj.VideoUrl),
				})
			}
		case "FAILURE":
			res.Status = studios.TaskStatusFailed
			res.Progress = 100
			if mj.Quota == 0 {
				res.GatewayRefunded = true
			}
		case "IN_PROGRESS":
			res.Status = studios.TaskStatusRunning
		default:
			res.Status = studios.TaskStatusQueued
		}
		return res, nil
	}

	task, exists, err := model.GetByTaskId(userID, gatewayTaskID)
	if err != nil || !exists || task == nil {
		return &studios.GatewayTaskSyncResult{Found: false}, err
	}
	res := &studios.GatewayTaskSyncResult{
		Found:         true,
		Progress:      parseProgressPercent(task.Progress),
		UpstreamError: strings.TrimSpace(task.FailReason),
		SettledQuota:  int64(task.Quota),
	}
	switch task.Status {
	case model.TaskStatusSuccess:
		res.Status = studios.TaskStatusSucceeded
		res.Progress = 100
		if taskFailReasonIsLegacyResultURL(task.FailReason) {
			res.UpstreamError = ""
		}
		if artifacts, pErr := projectTaskArtifacts(task); pErr == nil && len(artifacts) > 0 {
			for _, art := range artifacts {
				contentURL, uErr := service.BuildTaskArtifactContentURL(task.TaskID, art.Key)
				if uErr != nil {
					continue
				}
				res.Outputs = append(res.Outputs, studios.StudioTaskOutput{
					Kind:     art.Type,
					URL:      contentURL,
					MimeType: art.MimeType,
					Title:    art.Key,
				})
			}
		} else if task.Platform == constant.TaskPlatformSuno {
			for _, clip := range legacySunoAudioClips(task.Data) {
				if u, ok := clip["audio_url"].(string); ok && strings.TrimSpace(u) != "" {
					title, _ := clip["title"].(string)
					res.Outputs = append(res.Outputs, studios.StudioTaskOutput{
						Kind:  "audio",
						URL:   strings.TrimSpace(u),
						Title: title,
					})
				}
			}
		}
		if len(res.Outputs) == 0 && strings.TrimSpace(task.GetResultURL()) != "" {
			kind := "video"
			if protocol == "suno" || protocol == "hailuo_music" || protocol == "tts" {
				kind = "audio"
			} else if protocol == "openai_images" {
				kind = "image"
			}
			res.Outputs = append(res.Outputs, studios.StudioTaskOutput{
				Kind: kind,
				URL:  strings.TrimSpace(task.GetResultURL()),
			})
		}
		// Extract actual_duration / duration from task.Data when present for Smart Duration settlement.
		if len(task.Data) > 0 {
			var meta map[string]any
			if common.Unmarshal(task.Data, &meta) == nil {
				for _, k := range []string{"actual_duration", "duration", "duration_sec"} {
					if v, ok := meta[k]; ok {
						if f, okF := v.(float64); okF && f > 0 {
							res.ActualDurationSec = int(f + 0.5)
							break
						}
					}
				}
			}
		}
	case model.TaskStatusFailure:
		res.Status = studios.TaskStatusFailed
		res.Progress = 100
		if task.Quota == 0 {
			res.GatewayRefunded = true
		}
	case model.TaskStatusInProgress:
		res.Status = studios.TaskStatusRunning
	default:
		res.Status = studios.TaskStatusQueued
	}
	return res, nil
}

func executeStudioProbeAudioDuration(ctx context.Context, filename, _ string, data []byte) (float64, error) {
	tmpRoot, err := os.MkdirTemp("", "mowan-studio-probe-*")
	if err != nil {
		return 0, err
	}
	defer os.RemoveAll(tmpRoot)

	ext := strings.ToLower(filepath.Ext(strings.TrimSpace(filename)))
	if ext != ".mp3" && ext != ".m4a" && ext != ".wav" {
		ext = ".audio"
	}
	target := filepath.Join(tmpRoot, "input"+ext)
	if err := os.WriteFile(target, data, 0o600); err != nil {
		return 0, err
	}
	runner := mediaworker.NewFFmpegRunner(tmpRoot)
	info, err := runner.Probe(ctx, target)
	if err != nil || info == nil {
		return 0, err
	}
	return info.DurationSec, nil
}

func parseProgressPercent(raw string) int {
	trimmed := strings.TrimSpace(strings.TrimSuffix(strings.TrimSpace(raw), "%"))
	if trimmed == "" {
		return 0
	}
	v, err := strconv.Atoi(trimmed)
	if err != nil {
		return 0
	}
	if v < 0 {
		return 0
	}
	if v > 100 {
		return 100
	}
	return v
}

func firstNonEmptyStr(vals ...string) string {
	for _, v := range vals {
		if t := strings.TrimSpace(v); t != "" {
			return t
		}
	}
	return ""
}
