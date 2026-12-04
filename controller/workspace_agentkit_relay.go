package controller

import (
	"bytes"
	"context"
	"encoding/base64"
	"errors"
	"fmt"
	"io"
	"net/http"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	hostdto "github.com/QuantumNous/new-api/dto"
	"github.com/QuantumNous/new-api/internal/mowan/agentkit"
	"github.com/QuantumNous/new-api/internal/mowan/studios"
	"github.com/QuantumNous/new-api/internal/mowan/workspace"
	"github.com/QuantumNous/new-api/middleware"
	"github.com/QuantumNous/new-api/model"
	relaycommon "github.com/QuantumNous/new-api/relay/common"
	kitdto "github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting/system_setting"
	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

var registerAgentKitExecutorsOnce sync.Once

// RegisterWorkspaceAgentKitExecutors wires the Wave-3 Eino agentkit kernel into the real
// in-process gateway Relay (chat, embeddings, /v1/tools/search, /v1/tools/fetch, image/video/audio)
// and attaches ChatExecutionHooks onto Wave-2 cloud chat streaming.
func RegisterWorkspaceAgentKitExecutors() {
	registerAgentKitExecutorsOnce.Do(func() {
		agentkit.SetToolChatRelayExecutor(executeAgentKitToolChatRelay)
		agentkit.SetEmbeddingExecutor(executeAgentKitEmbedding)
		agentkit.SetWebSearchExecutor(executeAgentKitWebSearch)
		agentkit.SetWebFetchExecutor(executeAgentKitWebFetch)
		agentkit.SetMediaGenerationExecutor(executeAgentKitMediaGeneration)
		agentkit.RegisterWorkspaceChatHooks()
	})
}

func executeAgentKitToolChatRelay(ctx context.Context, req agentkit.InternalToolChatRelayRequest) (*agentkit.InternalToolChatRelayResult, error) {
	res, err := executeWorkspaceChatRelay(ctx, workspace.InternalChatRelayRequest{
		UserID:           req.UserID,
		ModelName:        req.ModelName,
		Protocol:         req.Protocol,
		SessionKey:       req.SessionKey,
		FailoverRetries:  req.FailoverRetries,
		Headers:          req.Headers,
		RoutingStrategy:  req.RoutingStrategy,
		ManualChannelID:  req.ManualChannelID,
		ParticipatingIDs: req.ParticipatingIDs,
		OrderedGroups:    req.OrderedGroups,
		SpeedTier:        req.SpeedTier,
		PayloadJSON:      req.PayloadJSON,
		OnRawSSELine:     req.OnRawSSELine,
	})
	if res == nil {
		return nil, err
	}
	return &agentkit.InternalToolChatRelayResult{
		ChannelID:           res.ChannelID,
		ChannelName:         res.ChannelName,
		UsingGroup:          res.UsingGroup,
		PromptTokens:        res.PromptTokens,
		CompletionTokens:    res.CompletionTokens,
		ReasoningTokens:     res.ReasoningTokens,
		CacheReadTokens:     res.CacheReadTokens,
		CacheCreationTokens: res.CacheCreationTokens,
		TotalTokens:         res.TotalTokens,
		QuotaCost:           res.QuotaCost,
		ErrorMessage:        res.ErrorMessage,
		StatusCode:          res.StatusCode,
	}, err
}

func executeInternalGatewayRoute(
	ctx context.Context,
	userID int,
	tokenName string,
	path string,
	overrideModel string,
	body []byte,
	routeHandlers ...gin.HandlerFunc,
) (respBody []byte, statusCode int, quotaCost int64, channelID int, err error) {
	return executeInternalGatewayRouteWithGroup(ctx, userID, "", tokenName, path, overrideModel, body, routeHandlers...)
}

func executeInternalGatewayRouteWithGroup(
	ctx context.Context,
	userID int,
	usingGroupOverride string,
	tokenName string,
	path string,
	overrideModel string,
	body []byte,
	routeHandlers ...gin.HandlerFunc,
) (respBody []byte, statusCode int, quotaCost int64, channelID int, err error) {
	user, uErr := model.GetUserById(userID, false)
	if uErr != nil {
		return nil, http.StatusUnauthorized, 0, 0, fmt.Errorf("load workspace user: %w", uErr)
	}
	if user.Status != common.UserStatusEnabled {
		return nil, http.StatusForbidden, 0, 0, errors.New("user account is disabled")
	}

	effectiveGroup := strings.TrimSpace(usingGroupOverride)
	if effectiveGroup == "" {
		effectiveGroup = user.Group
	}

	httpReq, reqErr := http.NewRequestWithContext(ctx, http.MethodPost, path, bytes.NewReader(body))
	if reqErr != nil {
		return nil, http.StatusInternalServerError, 0, 0, reqErr
	}
	httpReq.RequestURI = path
	httpReq.Header.Set("Content-Type", "application/json")
	httpReq.RemoteAddr = "127.0.0.1:0"

	rec := newStreamingRelayWriter(nil)
	engine := gin.New()
	handlers := make([]gin.HandlerFunc, 0, 3+len(routeHandlers))
	handlers = append(handlers,
		middleware.RouteTag("relay"),
		middleware.BodyStorageCleanup(),
		func(c *gin.Context) {
			c.Set("id", user.Id)
			c.Set("role", user.Role)
			c.Set("mowan_workspace_internal_relay", true)
			c.Set(common.RequestIdKey, common.GetUUID())
			user.ToBaseUser().WriteContext(c)
			_ = middleware.SetupContextForToken(c, &model.Token{
				UserId:         user.Id,
				Name:           tokenName,
				Group:          effectiveGroup,
				Status:         common.TokenStatusEnabled,
				ExpiredTime:    -1,
				UnlimitedQuota: true,
			})
			common.SetContextKey(c, constant.ContextKeyUsingGroup, effectiveGroup)
			if overrideModel != "" {
				common.SetContextKey(c, constant.ContextKeyOriginalModel, overrideModel)
			}
			c.Next()
			channelID = c.GetInt("channel_id")
			quotaCost = int64(c.GetInt("mowan_settled_quota"))
		},
	)
	handlers = append(handlers, routeHandlers...)
	engine.POST(path, handlers...)

	engine.ServeHTTP(rec, httpReq)
	raw := rec.jsonBuf.Bytes()
	if rec.status >= 400 {
		return raw, rec.status, quotaCost, channelID, errors.New(extractRelayErrorMessage(raw, rec.status))
	}
	return raw, rec.status, quotaCost, channelID, nil
}

func resolveUsableGroupForToolModel(ctx context.Context, userGroup, modelName string) string {
	if model.DB == nil {
		return strings.TrimSpace(userGroup)
	}
	usable := service.GetUserUsableGroups(userGroup)
	ordered := make([]string, 0, len(usable)+2)
	seen := map[string]bool{}
	add := func(g string) {
		g = strings.TrimSpace(g)
		if g != "" && !seen[g] {
			seen[g] = true
			ordered = append(ordered, g)
		}
	}
	add(userGroup)
	add("default")
	extra := make([]string, 0, len(usable))
	for g := range usable {
		if !seen[strings.TrimSpace(g)] {
			extra = append(extra, strings.TrimSpace(g))
		}
	}
	sort.Strings(extra)
	for _, g := range extra {
		add(g)
	}
	if len(ordered) == 0 {
		return ""
	}
	var abilities []model.Ability
	groupCol := model.DB.Statement.Quote("group")
	if err := model.DB.WithContext(ctx).Model(&model.Ability{}).
		Select(groupCol).
		Where("enabled = ? AND model = ? AND "+groupCol+" IN ?", true, modelName, ordered).
		Find(&abilities).Error; err != nil || len(abilities) == 0 {
		return ""
	}
	avail := make(map[string]bool, len(abilities))
	for _, a := range abilities {
		avail[strings.TrimSpace(a.Group)] = true
	}
	for _, g := range ordered {
		if avail[g] {
			return g
		}
	}
	return ""
}

func executeInternalGatewayPost(
	ctx context.Context,
	userID int,
	tokenName string,
	path string,
	relayFormat types.RelayFormat,
	overrideModel string,
	body []byte,
) (respBody []byte, statusCode int, quotaCost int64, channelID int, err error) {
	return executeInternalGatewayRoute(
		ctx,
		userID,
		tokenName,
		path,
		overrideModel,
		body,
		middleware.SystemPerformanceCheck(),
		middleware.RoutingModelRequestRateLimit(),
		middleware.Distribute(),
		func(c *gin.Context) {
			Relay(c, relayFormat)
		},
	)
}

func buildEmbeddingAbilityQuery(ctx context.Context, db *gorm.DB, userGroup string) *gorm.DB {
	q := db.WithContext(ctx).Model(&model.Ability{}).Select("model").Where("enabled = ?", true)
	trimmedGroup := strings.TrimSpace(userGroup)
	if trimmedGroup != "" {
		groups := []string{trimmedGroup}
		if trimmedGroup != "default" {
			groups = append(groups, "default")
		}
		groupCol := db.Statement.Quote("group")
		q = q.Where(groupCol+" IN ?", groups)
	}
	return q.Where("model LIKE ? OR model LIKE ?", "%embedding%", "%bge%").Limit(50)
}

func findAvailableEmbeddingModel(ctx context.Context, userGroup string) string {
	if model.DB == nil {
		return ""
	}
	preferred := []string{
		"text-embedding-3-small",
		"text-embedding-3-large",
		"text-embedding-ada-002",
		"text-embedding-v3",
		"bge-m3",
		"BAAI/bge-m3",
	}
	var abilities []model.Ability
	if err := buildEmbeddingAbilityQuery(ctx, model.DB, userGroup).Find(&abilities).Error; err != nil || len(abilities) == 0 {
		return ""
	}
	avail := make(map[string]bool, len(abilities))
	for _, a := range abilities {
		avail[a.Model] = true
	}
	for _, p := range preferred {
		if avail[p] {
			return p
		}
	}
	return abilities[0].Model
}

func executeAgentKitEmbedding(ctx context.Context, userID int, texts []string) (string, [][]float32, error) {
	if len(texts) == 0 {
		return "", nil, nil
	}
	user, err := model.GetUserById(userID, false)
	if err != nil {
		return "", nil, agentkit.ErrNoEmbeddingChannel
	}
	embModel := findAvailableEmbeddingModel(ctx, user.Group)
	if embModel == "" {
		return "", nil, agentkit.ErrNoEmbeddingChannel
	}

	payload, err := common.Marshal(map[string]any{
		"model": embModel,
		"input": texts,
	})
	if err != nil {
		return "", nil, err
	}
	raw, _, _, _, err := executeInternalGatewayPost(ctx, userID, "workspace-agent-embedding", "/v1/embeddings", types.RelayFormatEmbedding, embModel, payload)
	if err != nil {
		return "", nil, err
	}

	var parsed struct {
		Data []struct {
			Index     int       `json:"index"`
			Embedding []float32 `json:"embedding"`
		} `json:"data"`
	}
	if err := common.Unmarshal(raw, &parsed); err != nil || len(parsed.Data) != len(texts) {
		return "", nil, errors.New("invalid embedding response")
	}
	out := make([][]float32, len(texts))
	for i, d := range parsed.Data {
		idx := d.Index
		if idx < 0 || idx >= len(out) {
			idx = i
		}
		out[idx] = d.Embedding
	}
	return embModel, out, nil
}

func executeAgentKitWebSearch(ctx context.Context, req agentkit.WebSearchRequest) (*agentkit.WebSearchResult, error) {
	user, err := model.GetUserById(req.UserID, false)
	if err != nil {
		return nil, fmt.Errorf("load workspace user: %w", err)
	}
	group := resolveUsableGroupForToolModel(ctx, user.Group, constant.DeepSeekSearchModel)
	if group == "" {
		return nil, fmt.Errorf("web_search is currently unavailable: no enabled channel provides %s in accessible groups; answer directly using available context and active skills without retrying web_search", constant.DeepSeekSearchModel)
	}
	count := req.Count
	if count <= 0 || count > 10 {
		count = 5
	}
	payload, err := common.Marshal(map[string]any{
		"query": req.Query,
		"count": count,
	})
	if err != nil {
		return nil, err
	}
	raw, _, quota, _, err := executeInternalGatewayRouteWithGroup(
		ctx, req.UserID, group, "workspace-agent-search",
		"/v1/tools/search", constant.DeepSeekSearchModel, payload,
		middleware.SystemPerformanceCheck(),
		middleware.RoutingModelRequestRateLimit(),
		middleware.Distribute(),
		func(c *gin.Context) {
			Relay(c, types.RelayFormatDeepSeekTools)
		},
	)
	if err != nil {
		return nil, err
	}
	return &agentkit.WebSearchResult{
		RawJSON:   string(raw),
		QuotaCost: quota,
	}, nil
}

func executeAgentKitWebFetch(ctx context.Context, req agentkit.WebFetchRequest) (*agentkit.WebFetchResult, error) {
	user, err := model.GetUserById(req.UserID, false)
	if err != nil {
		return nil, fmt.Errorf("load workspace user: %w", err)
	}
	group := resolveUsableGroupForToolModel(ctx, user.Group, constant.DeepSeekFetchModel)
	if group == "" {
		return nil, fmt.Errorf("web_fetch is currently unavailable: no enabled channel provides %s in accessible groups; answer directly using available context without retrying web_fetch", constant.DeepSeekFetchModel)
	}
	payload, err := common.Marshal(map[string]any{
		"url": req.URL,
	})
	if err != nil {
		return nil, err
	}
	raw, _, quota, _, err := executeInternalGatewayRouteWithGroup(
		ctx, req.UserID, group, "workspace-agent-fetch",
		"/v1/tools/fetch", constant.DeepSeekFetchModel, payload,
		middleware.SystemPerformanceCheck(),
		middleware.RoutingModelRequestRateLimit(),
		middleware.Distribute(),
		func(c *gin.Context) {
			Relay(c, types.RelayFormatDeepSeekTools)
		},
	)
	if err != nil {
		return nil, err
	}
	var parsed struct {
		Title   string `json:"title"`
		Content string `json:"content"`
	}
	_ = common.Unmarshal(raw, &parsed)
	return &agentkit.WebFetchResult{
		Title:     parsed.Title,
		Content:   parsed.Content,
		RawJSON:   string(raw),
		QuotaCost: quota,
	}, nil
}

// executeAgentKitMediaGeneration bridges in-chat generate_image / generate_video / generate_audio
// through real gateway Relay (strictly obeying .agents/rules/billing.md bounds) and records
// artifacts into the user's asset library & task table so they sync into the Task Center.
func executeAgentKitMediaGeneration(ctx context.Context, req agentkit.MediaGenerationRequest) (*agentkit.MediaGenerationResult, error) {
	now := time.Now().Unix()
	if model.DB != nil {
		if _, pErr := workspace.GetPermittedWorkspaceModel(ctx, model.DB, req.UserID, req.ModelName); pErr != nil {
			return nil, pErr
		}
	}
	user, err := model.GetUserById(req.UserID, false)
	if err != nil {
		return nil, fmt.Errorf("load workspace user: %w", err)
	}
	resolvedGroup := resolveUsableGroupForToolModel(ctx, user.Group, req.ModelName)
	if resolvedGroup == "" {
		resolvedGroup = user.Group
	}
	switch req.Kind {
	case "image":
		n := req.Count
		if n <= 0 {
			n = 1
		}
		if n > kitdto.MaxImageN {
			n = kitdto.MaxImageN
		}
		bodyMap := map[string]any{
			"model":  req.ModelName,
			"prompt": req.Prompt,
			"n":      n,
		}
		if isSeedreamModel(req.ModelName) && n > 1 {
			bodyMap["n"] = 1
			bodyMap["sequential_image_generation"] = "auto"
			bodyMap["sequential_image_generation_options"] = map[string]any{
				"max_images": n,
			}
		}
		sizeVal := strings.TrimSpace(req.Size)
		if sizeVal != "" {
			if isOpenAIGPTImageModel(req.ModelName) {
				sizeVal = normalizeOpenAIGPTImageSize(sizeVal, sizeVal)
			}
			bodyMap["size"] = sizeVal
		}
		payload, _ := common.Marshal(bodyMap)
		// Match router/task-plugin-protocol-router.go openai_image.generate chain so both
		// task-plugin-claimed image models (e.g. Wan/Qwen-Image) and native OpenAI image channels work!
		raw, _, quota, chID, err := executeInternalGatewayRouteWithGroup(
			ctx, req.UserID, resolvedGroup, "workspace-agent-image",
			"/v1/images/generations", req.ModelName, payload,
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
		if err != nil {
			return nil, err
		}
		var parsed struct {
			Data []struct {
				URL     string `json:"url"`
				B64JSON string `json:"b64_json"`
			} `json:"data"`
		}
		_ = common.Unmarshal(raw, &parsed)

		taskID := "chat_img_" + strings.ReplaceAll(common.GetUUID(), "-", "")
		items := make([]agentkit.MediaGenerationItem, 0, len(parsed.Data))
		firstURL := ""
		for i, d := range parsed.Data {
			item := agentkit.MediaGenerationItem{
				URL:       strings.TrimSpace(d.URL),
				MimeType:  "image/png",
				Filename:  fmt.Sprintf("chat-image-%d.png", i+1),
				TaskID:    taskID,
				Status:    "succeeded",
				ModelName: req.ModelName,
			}
			if model.DB != nil && (strings.TrimSpace(d.B64JSON) != "" || item.URL != "") {
				if saved, pErr := persistAgentKitGeneratedImage(ctx, req, taskID, i+1, d.B64JSON, item.URL); pErr == nil && saved != nil {
					item.AssetID = saved.ID
					if saved.MimeType != "" {
						item.MimeType = saved.MimeType
					}
					if saved.FileExt != "" {
						item.Filename = fmt.Sprintf("chat-image-%d%s", i+1, saved.FileExt)
					}
					item.URL = workspace.SignedAssetContentURL(saved.ID, req.UserID)
				} else if pErr != nil {
					common.SysLog(common.LogText("workspace agent image asset persistence skipped: model=%s index=%d err=%v", req.ModelName, i+1, pErr))
				}
			}
			if firstURL == "" && item.URL != "" {
				firstURL = item.URL
			}
			items = append(items, item)
		}

		studioTaskID := syncChatMediaToStudioTask(
			ctx, model.DB, req, taskID, "openai_images", studios.TaskStatusSucceeded,
			quota, chID, items, map[string]any{"n": n, "size": strings.TrimSpace(req.Size)},
		)

		// Sync into unified model.Task so Task Center & Profile Center My Works show in-chat creations!
		if model.DB != nil {
			taskRow := &model.Task{
				CreatedAt:  now,
				UpdatedAt:  now,
				TaskID:     taskID,
				Platform:   constant.TaskPlatform("image"),
				UserId:     req.UserID,
				ChannelId:  chID,
				Quota:      int(quota),
				Action:     "image_generate",
				Status:     model.TaskStatusSuccess,
				SubmitTime: now,
				StartTime:  now,
				FinishTime: now,
				Progress:   "100%",
				Properties: model.Properties{
					Input:           req.Prompt,
					OriginModelName: req.ModelName,
				},
				PrivateData: model.TaskPrivateData{
					ResultURL: firstURL,
				},
			}
			taskRow.SetData(map[string]any{"items": items, "conversation_id": req.ConversationID, "studio_task_id": studioTaskID})
			_ = model.DB.WithContext(ctx).Create(taskRow).Error
		}
		return &agentkit.MediaGenerationResult{
			Kind:         "image",
			ModelName:    req.ModelName,
			TaskID:       taskID,
			StudioTaskID: studioTaskID,
			Status:       "succeeded",
			Items:        items,
			QuotaCost:    quota,
		}, nil

	case "audio":
		voice := strings.TrimSpace(req.Voice)
		if voice == "" {
			voice = "alloy"
		}
		payload, _ := common.Marshal(map[string]any{
			"model":           req.ModelName,
			"input":           req.Prompt,
			"voice":           voice,
			"response_format": "mp3",
		})
		raw, _, quota, chID, err := executeInternalGatewayRouteWithGroup(
			ctx, req.UserID, resolvedGroup, "workspace-agent-audio",
			"/v1/audio/speech", req.ModelName, payload,
			middleware.SystemPerformanceCheck(),
			middleware.RoutingModelRequestRateLimit(),
			middleware.Distribute(),
			func(c *gin.Context) {
				Relay(c, types.RelayFormatOpenAIAudio)
			},
		)
		if err != nil {
			return nil, err
		}
		taskID := "chat_aud_" + strings.ReplaceAll(common.GetUUID(), "-", "")
		item := agentkit.MediaGenerationItem{
			MimeType:  "audio/mpeg",
			Filename:  "chat-audio.mp3",
			TaskID:    taskID,
			Status:    "succeeded",
			ModelName: req.ModelName,
		}
		if len(raw) > 0 && model.DB != nil {
			if saved, sErr := workspace.SaveAssetRecord(ctx, model.DB, workspace.DefaultBlobStore(), workspace.SaveAssetInput{
				UserID:              req.UserID,
				Filename:            item.Filename,
				DeclaredContentType: "audio/mpeg",
				Name:                item.Filename,
				Data:                raw,
			}); sErr == nil && saved != nil {
				item.AssetID = saved.ID
				item.URL = workspace.SignedAssetContentURL(saved.ID, req.UserID)
			}
		}
		items := []agentkit.MediaGenerationItem{item}
		studioTaskID := syncChatMediaToStudioTask(
			ctx, model.DB, req, taskID, "tts", studios.TaskStatusSucceeded,
			quota, chID, items, map[string]any{"voice": voice, "response_format": "mp3"},
		)
		if model.DB != nil {
			taskRow := &model.Task{
				CreatedAt:  now,
				UpdatedAt:  now,
				TaskID:     taskID,
				Platform:   constant.TaskPlatform("audio"),
				UserId:     req.UserID,
				ChannelId:  chID,
				Quota:      int(quota),
				Action:     "audio_generate",
				Status:     model.TaskStatusSuccess,
				SubmitTime: now,
				StartTime:  now,
				FinishTime: now,
				Progress:   "100%",
				Properties: model.Properties{
					Input:           req.Prompt,
					OriginModelName: req.ModelName,
				},
				PrivateData: model.TaskPrivateData{
					ResultURL: items[0].URL,
				},
			}
			taskRow.SetData(map[string]any{"items": items, "conversation_id": req.ConversationID, "studio_task_id": studioTaskID})
			_ = model.DB.WithContext(ctx).Create(taskRow).Error
		}
		return &agentkit.MediaGenerationResult{
			Kind:         "audio",
			ModelName:    req.ModelName,
			TaskID:       taskID,
			StudioTaskID: studioTaskID,
			Status:       "succeeded",
			Items:        items,
			QuotaCost:    quota,
		}, nil

	case "video":
		dur := req.DurationSec
		if dur <= 0 {
			dur = 5
		}
		if dur > relaycommon.MaxTaskDurationSeconds {
			dur = relaycommon.MaxTaskDurationSeconds
		}
		payload, _ := common.Marshal(map[string]any{
			"model":    req.ModelName,
			"prompt":   req.Prompt,
			"duration": dur,
		})
		// Match router/video-router.go /v1/video/generations chain using RelayTaskPluginEndpoint(..., RelayTask)
		// (never Relay(c, RelayFormatTask), which rejects task format with HTTP 400).
		raw, _, quota, chID, err := executeInternalGatewayRouteWithGroup(
			ctx, req.UserID, resolvedGroup, "workspace-agent-video",
			"/v1/video/generations", req.ModelName, payload,
			middleware.SystemPerformanceCheck(),
			middleware.PinTaskPluginEndpoint(),
			middleware.TaskPluginEndpointOnly(middleware.RoutingModelRequestRateLimit()),
			middleware.PrepareTaskPluginEndpoint(),
			middleware.Distribute(),
			func(c *gin.Context) {
				RelayTaskPluginEndpoint(c, RelayTask)
			},
		)
		if err != nil {
			return nil, err
		}
		var parsed struct {
			TaskID string `json:"task_id"`
			ID     string `json:"id"`
			Status string `json:"status"`
			URL    string `json:"url"`
			Data   any    `json:"data"`
		}
		_ = common.Unmarshal(raw, &parsed)
		taskID := strings.TrimSpace(parsed.TaskID)
		if taskID == "" {
			taskID = strings.TrimSpace(parsed.ID)
		}
		if taskID == "" {
			switch d := parsed.Data.(type) {
			case string:
				taskID = strings.TrimSpace(d)
			case map[string]any:
				if v, ok := d["task_id"].(string); ok && strings.TrimSpace(v) != "" {
					taskID = strings.TrimSpace(v)
				} else if v, ok := d["id"].(string); ok && strings.TrimSpace(v) != "" {
					taskID = strings.TrimSpace(v)
				}
			}
		}
		if taskID == "" {
			taskID = "chat_vid_" + strings.ReplaceAll(common.GetUUID(), "-", "")
		}
		status := strings.TrimSpace(parsed.Status)
		if status == "" {
			status = "queued"
		}
		// Avoid creating duplicate model.Task rows when RelayTask already persisted the durable task record.
		if model.DB != nil && taskID != "" {
			var existing model.Task
			if model.DB.WithContext(ctx).First(&existing, "task_id = ?", taskID).Error == nil {
				if quota == 0 && existing.Quota > 0 {
					quota = int64(existing.Quota)
				}
				if parsed.URL == "" && existing.GetResultURL() != "" {
					parsed.URL = existing.GetResultURL()
				}
			} else if chID > 0 {
				taskRow := &model.Task{
					CreatedAt:  now,
					UpdatedAt:  now,
					TaskID:     taskID,
					Platform:   constant.TaskPlatform("video"),
					UserId:     req.UserID,
					ChannelId:  chID,
					Quota:      int(quota),
					Action:     "video_generate",
					Status:     model.TaskStatusSubmitted,
					SubmitTime: now,
					Progress:   "0%",
					Properties: model.Properties{
						Input:           req.Prompt,
						OriginModelName: req.ModelName,
					},
					PrivateData: model.TaskPrivateData{
						ResultURL: parsed.URL,
					},
				}
				_ = model.DB.WithContext(ctx).Create(taskRow).Error
			}
		}
		items := []agentkit.MediaGenerationItem{{
			URL:       parsed.URL,
			MimeType:  "video/mp4",
			Filename:  "chat-video.mp4",
			TaskID:    taskID,
			Status:    status,
			ModelName: req.ModelName,
		}}
		studioTaskID := syncChatMediaToStudioTask(
			ctx, model.DB, req, taskID, "task_plugin", status,
			quota, chID, items, map[string]any{"duration": dur},
		)
		return &agentkit.MediaGenerationResult{
			Kind:         "video",
			ModelName:    req.ModelName,
			TaskID:       taskID,
			StudioTaskID: studioTaskID,
			Status:       status,
			Items:        items,
			QuotaCost:    quota,
		}, nil

	default:
		return nil, fmt.Errorf("unsupported media generation kind: %s", req.Kind)
	}
}

func syncChatMediaToStudioTask(
	ctx context.Context,
	db *gorm.DB,
	req agentkit.MediaGenerationRequest,
	gatewayTaskID string,
	protocol string,
	status string,
	quota int64,
	channelID int,
	items []agentkit.MediaGenerationItem,
	extraParams map[string]any,
) string {
	if db == nil || !db.WithContext(ctx).Migrator().HasTable(&studios.StudioTask{}) {
		return ""
	}
	outputs := make([]studios.StudioTaskOutput, 0, len(items))
	for i, it := range items {
		if strings.TrimSpace(it.URL) == "" && strings.TrimSpace(it.AssetID) == "" {
			continue
		}
		outputs = append(outputs, studios.StudioTaskOutput{
			ID:       fmt.Sprintf("out_%d", i+1),
			Kind:     req.Kind,
			URL:      strings.TrimSpace(it.URL),
			MimeType: strings.TrimSpace(it.MimeType),
			Filename: strings.TrimSpace(it.Filename),
			AssetID:  strings.TrimSpace(it.AssetID),
		})
	}
	params := map[string]any{
		"source":          "chat",
		"conversation_id": strings.TrimSpace(req.ConversationID),
	}
	for k, v := range extraParams {
		if v != nil && fmt.Sprint(v) != "" {
			params[k] = v
		}
	}
	settledQuota := int64(0)
	progress := 0
	finishedAt := int64(0)
	if strings.EqualFold(status, studios.TaskStatusSucceeded) || strings.EqualFold(status, "success") {
		settledQuota = quota
		progress = 100
		finishedAt = time.Now().Unix()
	}
	st, err := studios.RecordExternalStudioTask(ctx, db, studios.ExternalStudioTaskInput{
		UserID:           req.UserID,
		Category:         req.Kind,
		ModelName:        req.ModelName,
		GatewayTaskID:    gatewayTaskID,
		Protocol:         protocol,
		Status:           status,
		Prompt:           req.Prompt,
		Params:           params,
		Outputs:          outputs,
		ChannelID:        channelID,
		PreDeductedQuota: quota,
		SettledQuota:     settledQuota,
		Progress:         progress,
		FinishedAt:       finishedAt,
	})
	if err != nil || st == nil {
		return ""
	}
	for i := range items {
		items[i].StudioTaskID = st.ID
	}
	return st.ID
}

// Compile-time check that hostdto remains aligned with channel constraints used in workspace_relay.go.
var _ = hostdto.FilterAllowedChannelIDs

const agentKitImageDownloadTimeout = 25 * time.Second

func decodeAgentKitDataURI(raw string) ([]byte, string, error) {
	trimmed := strings.TrimSpace(raw)
	if !strings.HasPrefix(strings.ToLower(trimmed), "data:") {
		return nil, "", errors.New("not a data URI")
	}
	comma := strings.IndexByte(trimmed, ',')
	if comma < 0 {
		return nil, "", errors.New("malformed data URI")
	}
	header := trimmed[5:comma]
	mimePart, metaPart, _ := strings.Cut(header, ";")
	mimeType := strings.ToLower(strings.TrimSpace(mimePart))
	payload := strings.TrimSpace(trimmed[comma+1:])
	if payload == "" {
		return nil, "", errors.New("empty data URI payload")
	}
	if !strings.Contains(strings.ToLower(metaPart), "base64") {
		return nil, "", errors.New("unsupported non-base64 data URI")
	}
	rawBytes, err := base64.StdEncoding.DecodeString(payload)
	if err != nil {
		rawBytes, err = base64.RawStdEncoding.DecodeString(payload)
	}
	if err != nil || len(rawBytes) == 0 {
		return nil, "", errors.New("failed to decode base64 data URI")
	}
	return rawBytes, mimeType, nil
}

func downloadAgentKitImageURL(ctx context.Context, remoteURL string) ([]byte, string, error) {
	remoteURL = strings.TrimSpace(remoteURL)
	if remoteURL == "" {
		return nil, "", errors.New("empty image URL")
	}
	lower := strings.ToLower(remoteURL)
	if !strings.HasPrefix(lower, "http://") && !strings.HasPrefix(lower, "https://") {
		return nil, "", errors.New("unsupported image URL scheme")
	}

	var (
		resp *http.Response
		err  error
	)
	if system_setting.EnableWorker() {
		resp, err = service.DoDownloadRequest(remoteURL, "workspace-agent-image")
	} else {
		if err = service.ValidateSSRFProtectedFetchURL(remoteURL); err != nil {
			return nil, "", fmt.Errorf("image URL blocked: %w", err)
		}
		dlCtx, cancel := context.WithTimeout(ctx, agentKitImageDownloadTimeout)
		defer cancel()
		httpReq, reqErr := http.NewRequestWithContext(dlCtx, http.MethodGet, remoteURL, nil)
		if reqErr != nil {
			return nil, "", reqErr
		}
		client := service.GetSSRFProtectedHTTPClient()
		if client == nil {
			client = &http.Client{Timeout: agentKitImageDownloadTimeout}
		}
		resp, err = client.Do(httpReq)
	}
	if err != nil {
		return nil, "", fmt.Errorf("download image from %s: %w", common.MaskSensitiveInfo(remoteURL), err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return nil, "", fmt.Errorf("download image HTTP %d from %s", resp.StatusCode, common.MaskSensitiveInfo(remoteURL))
	}
	if resp.ContentLength > workspace.MaxAssetImageBytes {
		return nil, "", fmt.Errorf("image size %d exceeds %d byte limit", resp.ContentLength, workspace.MaxAssetImageBytes)
	}
	declaredCT := strings.ToLower(strings.TrimSpace(resp.Header.Get("Content-Type")))
	if baseCT, _, ok := strings.Cut(declaredCT, ";"); ok {
		declaredCT = strings.TrimSpace(baseCT)
	}
	if declaredCT != "" && declaredCT != "application/octet-stream" && !strings.HasPrefix(declaredCT, "image/") {
		return nil, "", fmt.Errorf("unexpected image content type: %s", declaredCT)
	}

	rawBytes, readErr := io.ReadAll(io.LimitReader(resp.Body, workspace.MaxAssetImageBytes+1))
	if readErr != nil {
		return nil, "", fmt.Errorf("read image body: %w", readErr)
	}
	if len(rawBytes) == 0 {
		return nil, "", errors.New("downloaded image is empty")
	}
	if int64(len(rawBytes)) > workspace.MaxAssetImageBytes {
		return nil, "", fmt.Errorf("downloaded image exceeds %d byte limit", workspace.MaxAssetImageBytes)
	}
	return rawBytes, declaredCT, nil
}

func persistAgentKitGeneratedImage(
	ctx context.Context,
	req agentkit.MediaGenerationRequest,
	taskID string,
	index int,
	b64Data string,
	remoteURL string,
) (*workspace.WorkspaceAsset, error) {
	if model.DB == nil {
		return nil, errors.New("workspace database unavailable")
	}
	var (
		rawImg     []byte
		declaredCT string
		err        error
	)
	b64Trimmed := strings.TrimSpace(b64Data)
	urlTrimmed := strings.TrimSpace(remoteURL)
	switch {
	case b64Trimmed != "":
		if strings.HasPrefix(strings.ToLower(b64Trimmed), "data:") {
			rawImg, declaredCT, err = decodeAgentKitDataURI(b64Trimmed)
		} else {
			rawImg, err = base64.StdEncoding.DecodeString(b64Trimmed)
			if err != nil {
				rawImg, err = base64.RawStdEncoding.DecodeString(b64Trimmed)
			}
		}
	case strings.HasPrefix(strings.ToLower(urlTrimmed), "data:"):
		rawImg, declaredCT, err = decodeAgentKitDataURI(urlTrimmed)
	case strings.HasPrefix(strings.ToLower(urlTrimmed), "http://") || strings.HasPrefix(strings.ToLower(urlTrimmed), "https://"):
		rawImg, declaredCT, err = downloadAgentKitImageURL(ctx, urlTrimmed)
	default:
		return nil, errors.New("no persistable image payload")
	}
	if err != nil || len(rawImg) == 0 {
		if err == nil {
			err = errors.New("empty decoded image payload")
		}
		return nil, err
	}
	if declaredCT == "" {
		declaredCT = "application/octet-stream"
	}
	ext := ".png"
	sniffCT := declaredCT
	if sniffCT == "application/octet-stream" {
		sniffCT = strings.ToLower(strings.TrimSpace(http.DetectContentType(rawImg)))
	}
	switch {
	case strings.Contains(sniffCT, "jpeg"), strings.Contains(sniffCT, "jpg"):
		ext = ".jpg"
	case strings.Contains(sniffCT, "webp"):
		ext = ".webp"
	case strings.Contains(sniffCT, "gif"):
		ext = ".gif"
	case strings.Contains(sniffCT, "bmp"):
		ext = ".bmp"
	}
	fallbackName := fmt.Sprintf("chat-image-%d%s", index, ext)
	saved, saveErr := workspace.SaveAssetRecord(ctx, model.DB, workspace.DefaultBlobStore(), workspace.SaveAssetInput{
		UserID:              req.UserID,
		Filename:            fallbackName,
		DeclaredContentType: declaredCT,
		Name:                fallbackName,
		Meta: map[string]any{
			"source":          "chat_generated_image",
			"model_name":      req.ModelName,
			"task_id":         taskID,
			"conversation_id": strings.TrimSpace(req.ConversationID),
		},
		Data: rawImg,
	})
	if saveErr != nil {
		return nil, saveErr
	}
	if saved == nil || saved.Kind != "image" {
		return nil, errors.New("persisted asset is not an image")
	}
	return saved, nil
}
