package controller

import (
	"bytes"
	"context"
	"encoding/base64"
	"errors"
	"fmt"
	"math"
	"mime/multipart"
	"net/http"
	"net/textproto"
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
	pluginruntime "github.com/QuantumNous/new-api/pkg/jsplugin"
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
			Image:           executeStudioImage,
			Video:           executeStudioVideo,
			VideoRemix:      executeStudioVideoRemix,
			AudioMusic:      executeStudioAudioMusic,
			AudioTTS:        executeStudioAudioTTS,
			VoicePreviewTTS: executeStudioVoicePreviewTTS,
			TextCompletion:  executeStudioTextCompletion,
			TaskSync:        executeStudioTaskSync,
			ProbeDuration:   executeStudioProbeAudioDuration,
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

type resolvedStudioImageRef struct {
	Filename    string
	MimeType    string
	Bytes       []byte
	DataURI     string
	ExternalURL string
}

func extractWorkspaceAssetID(ref studios.StudioRefAsset) string {
	if id := strings.TrimSpace(ref.AssetID); id != "" {
		return id
	}
	u := strings.TrimSpace(ref.URL)
	u, _, _ = strings.Cut(u, "?")
	const prefix = "/api/mowan/workspace/assets/"
	const suffix = "/content"
	if strings.HasPrefix(u, prefix) && strings.HasSuffix(u, suffix) {
		trimmed := strings.TrimSuffix(strings.TrimPrefix(u, prefix), suffix)
		if trimmed != "" && !strings.Contains(trimmed, "/") {
			return trimmed
		}
	}
	return ""
}

func extForImageMime(mimeType string) string {
	switch strings.ToLower(strings.TrimSpace(mimeType)) {
	case "image/jpeg", "image/jpg":
		return ".jpg"
	case "image/webp":
		return ".webp"
	case "image/gif":
		return ".gif"
	case "image/svg+xml":
		return ".svg"
	default:
		return ".png"
	}
}

func resolveStudioImageRefs(ctx context.Context, userID int, refs []studios.StudioRefAsset) ([]resolvedStudioImageRef, error) {
	out := make([]resolvedStudioImageRef, 0, len(refs))
	for i, ref := range refs {
		if assetID := extractWorkspaceAssetID(ref); assetID != "" {
			asset, data, err := workspace.ReadAssetBytes(ctx, model.DB, workspace.DefaultBlobStore(), userID, assetID, workspace.MaxAssetImageBytes)
			if err != nil {
				return nil, fmt.Errorf("load reference asset %s: %w", assetID, err)
			}
			mimeType := firstNonEmptyStr(asset.MimeType, ref.MimeType)
			if mimeType == "" || !strings.HasPrefix(strings.ToLower(mimeType), "image/") {
				detected := http.DetectContentType(data)
				if strings.HasPrefix(strings.ToLower(detected), "image/") {
					mimeType = detected
				} else {
					mimeType = "image/png"
				}
			}
			ext := strings.TrimSpace(asset.FileExt)
			if ext == "" {
				ext = extForImageMime(mimeType)
			}
			filename := strings.TrimSpace(asset.Name)
			if filename == "" {
				filename = fmt.Sprintf("reference-%d", i+1)
			}
			if !strings.HasSuffix(strings.ToLower(filename), strings.ToLower(ext)) {
				filename += ext
			}
			out = append(out, resolvedStudioImageRef{
				Filename: filename,
				MimeType: mimeType,
				Bytes:    data,
				DataURI:  fmt.Sprintf("data:%s;base64,%s", mimeType, base64.StdEncoding.EncodeToString(data)),
			})
			continue
		}
		u := strings.TrimSpace(ref.URL)
		if u == "" {
			continue
		}
		if strings.HasPrefix(strings.ToLower(u), "data:") {
			if header, b64Payload, ok := strings.Cut(u, ","); ok && strings.Contains(strings.ToLower(header), ";base64") {
				mimePart := strings.TrimPrefix(strings.TrimSuffix(header, ";base64"), "data:")
				if raw, decErr := base64.StdEncoding.DecodeString(strings.TrimSpace(b64Payload)); decErr == nil && len(raw) > 0 {
					mimeType := firstNonEmptyStr(mimePart, "image/png")
					out = append(out, resolvedStudioImageRef{
						Filename: fmt.Sprintf("reference-%d%s", i+1, extForImageMime(mimeType)),
						MimeType: mimeType,
						Bytes:    raw,
						DataURI:  u,
					})
					continue
				}
			}
			out = append(out, resolvedStudioImageRef{DataURI: u})
			continue
		}
		if strings.HasPrefix(strings.ToLower(u), "http://") || strings.HasPrefix(strings.ToLower(u), "https://") {
			out = append(out, resolvedStudioImageRef{ExternalURL: u})
			continue
		}
		return nil, fmt.Errorf("reference asset URL %q is not an accessible asset or public URL", u)
	}
	return out, nil
}

func resolveStudioMediaRefURL(ctx context.Context, userID int, ref studios.StudioRefAsset) (string, error) {
	if assetID := extractWorkspaceAssetID(ref); assetID != "" {
		asset, data, err := workspace.ReadAssetBytes(ctx, model.DB, workspace.DefaultBlobStore(), userID, assetID, workspace.MaxAssetImageBytes)
		if err != nil {
			return "", fmt.Errorf("load reference asset %s: %w", assetID, err)
		}
		mimeType := firstNonEmptyStr(asset.MimeType, ref.MimeType, http.DetectContentType(data))
		return fmt.Sprintf("data:%s;base64,%s", mimeType, base64.StdEncoding.EncodeToString(data)), nil
	}
	u := strings.TrimSpace(ref.URL)
	if u == "" {
		return "", nil
	}
	lower := strings.ToLower(u)
	if strings.HasPrefix(lower, "http://") || strings.HasPrefix(lower, "https://") || strings.HasPrefix(lower, "data:") {
		return u, nil
	}
	return "", fmt.Errorf("reference asset URL %q is not an accessible asset or public URL", u)
}

func videoPluginAcceptsNativeSmartDuration(modelName string) bool {
	gen := pluginruntime.DefaultRegistry.Generation()
	if gen == nil {
		return false
	}
	lookupModel := strings.TrimSpace(modelName)
	if declared, ok := gen.CanonicalModel(lookupModel); ok {
		lookupModel = declared
	} else if target, ok := model.ResolveTaskModelAlias(gen, lookupModel); ok && target.Declared != "" {
		lookupModel = target.Declared
	}
	candidates := gen.LookupEndpointCandidates(http.MethodPost, "/v1/videos", lookupModel)
	for _, cand := range candidates {
		if cand.Plugin != nil && cand.Plugin.Meta.Key == "doubao" {
			return true
		}
	}
	return false
}

func hydrateGatewayTaskQuota(userID int, protocol string, res *studios.StudioExecutionResult) {
	if res == nil || strings.TrimSpace(res.GatewayTaskID) == "" {
		return
	}
	if protocol == "midjourney" {
		if mj := model.GetByMJId(userID, res.GatewayTaskID); mj != nil {
			res.PreDeductedQuota = int64(mj.Quota)
			res.GatewayBilled = true
		}
		return
	}
	if task, exists, err := model.GetByTaskId(userID, res.GatewayTaskID); err == nil && exists && task != nil {
		res.PreDeductedQuota = int64(task.Quota)
		res.GatewayBilled = true
		if task.Status == model.TaskStatusSuccess {
			res.Status = studios.TaskStatusSucceeded
			res.Progress = 100
			res.SettledQuota = int64(task.Quota)
		}
	}
}

func isOpenAIGPTImageModel(modelName string) bool {
	lower := strings.ToLower(strings.TrimSpace(modelName))
	return strings.Contains(lower, "gpt-image") || strings.Contains(lower, "chatgpt-image")
}

func normalizeOpenAIGPTImageQuality(raw string) string {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "", "standard":
		return "auto"
	case "hd":
		return "high"
	case "low", "medium", "high", "auto":
		return strings.ToLower(strings.TrimSpace(raw))
	default:
		return "auto"
	}
}

func normalizeOpenAIGPTImageSize(size, ratio string) string {
	switch strings.ToLower(strings.TrimSpace(size)) {
	case "1024x1024", "1536x1024", "1024x1536", "auto":
		return strings.ToLower(strings.TrimSpace(size))
	}
	switch strings.TrimSpace(ratio) {
	case "16:9", "4:3", "3:2", "21:9":
		return "1536x1024"
	case "9:16", "3:4", "2:3":
		return "1024x1536"
	case "adaptive":
		return "auto"
	default:
		return "1024x1024"
	}
}

func isSeedreamModel(modelName string) bool {
	return strings.Contains(strings.ToLower(strings.TrimSpace(modelName)), "seedream")
}

func isMultipartImageEditRejected(status int, msg string) bool {
	switch status {
	case http.StatusBadRequest, http.StatusUnsupportedMediaType, http.StatusUnprocessableEntity, http.StatusNotImplemented:
	default:
		return false
	}
	lower := strings.ToLower(strings.TrimSpace(msg))
	for _, needle := range []string{
		"reference image uploads are not supported",
		"uploads are not supported",
		"unsupported media type",
		"multipart",
		"not supported by this gateway",
	} {
		if strings.Contains(lower, needle) {
			return true
		}
	}
	return false
}

func buildStudioImageEditJSONPayload(req studios.ImageSubmitRequest, fileRefs []resolvedStudioImageRef, urlRefs []string) ([]byte, error) {
	isGPTImage := isOpenAIGPTImageModel(req.ModelName)
	payload := map[string]any{
		"model":  req.ModelName,
		"prompt": req.Prompt,
	}
	if req.Count > 0 {
		if isSeedreamModel(req.ModelName) && req.Count > 1 {
			payload["n"] = 1
			payload["sequential_image_generation"] = "auto"
			payload["sequential_image_generation_options"] = map[string]any{
				"max_images": req.Count,
			}
		} else {
			payload["n"] = req.Count
		}
	}
	if req.Size != "" {
		if isGPTImage {
			payload["size"] = normalizeOpenAIGPTImageSize(req.Size, req.Ratio)
		} else {
			payload["size"] = req.Size
		}
	}
	if req.Quality != "" {
		if isGPTImage {
			payload["quality"] = normalizeOpenAIGPTImageQuality(req.Quality)
		} else {
			payload["quality"] = req.Quality
		}
	}
	if req.OutputFormat != "" {
		payload["output_format"] = strings.ToLower(req.OutputFormat)
	}
	if req.Transparent {
		payload["background"] = "transparent"
	}

	imageObjs := make([]map[string]any, 0, len(fileRefs)+len(urlRefs))
	seen := make(map[string]bool, len(fileRefs)+len(urlRefs))
	for _, ref := range fileRefs {
		u := firstNonEmptyStr(ref.DataURI, ref.ExternalURL)
		if u != "" && !seen[u] {
			seen[u] = true
			imageObjs = append(imageObjs, map[string]any{"image_url": u})
		}
	}
	for _, u := range urlRefs {
		u = strings.TrimSpace(u)
		if u != "" && !seen[u] {
			seen[u] = true
			imageObjs = append(imageObjs, map[string]any{"image_url": u})
		}
	}
	if len(imageObjs) > 0 {
		payload["images"] = imageObjs
	}
	return common.Marshal(payload)
}

func dispatchStudioImageRelay(
	ctx context.Context,
	user *model.User,
	req studios.ImageSubmitRequest,
	path string,
	contentType string,
	bodyBytes []byte,
	res *studios.StudioExecutionResult,
) ([]byte, int, error) {
	httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, path, bytes.NewReader(bodyBytes))
	if err != nil {
		return nil, 0, err
	}
	httpReq.RequestURI = path
	httpReq.Header.Set("Content-Type", contentType)
	httpReq.RemoteAddr = "127.0.0.1:0"

	rec := newStreamingRelayWriter(nil)
	engine := gin.New()
	engine.POST(path,
		middleware.BodyStorageCleanup(),
		func(c *gin.Context) {
			attachStudioContext(c, user, "workspace-studio-image", req.ModelName, req.Routing)
			c.Next()
			res.ChannelID = c.GetInt("channel_id")
			res.ChannelName = c.GetString("channel_name")
			if settled := c.GetInt("mowan_settled_quota"); settled > 0 {
				res.SettledQuota = int64(settled)
				res.GatewayBilled = true
			}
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
	return rec.jsonBuf.Bytes(), rec.status, nil
}

func executeStudioImage(ctx context.Context, req studios.ImageSubmitRequest) (*studios.StudioExecutionResult, error) {
	user, err := loadEnabledStudioUser(req.UserID)
	if err != nil {
		return nil, err
	}

	if isMidjourneyModel(req.ModelName) {
		return executeStudioMidjourney(ctx, user, req)
	}

	resolvedRefs, err := resolveStudioImageRefs(ctx, req.UserID, req.ReferenceAssets)
	if err != nil {
		return nil, err
	}
	fileRefs := make([]resolvedStudioImageRef, 0, len(resolvedRefs))
	urlRefs := make([]string, 0, len(resolvedRefs))
	for _, ref := range resolvedRefs {
		if len(ref.Bytes) > 0 {
			fileRefs = append(fileRefs, ref)
		}
		if ref.DataURI != "" {
			urlRefs = append(urlRefs, ref.DataURI)
		} else if ref.ExternalURL != "" {
			urlRefs = append(urlRefs, ref.ExternalURL)
		}
	}

	var (
		path        string
		bodyBytes   []byte
		contentType string
	)
	if len(fileRefs) > 0 {
		// Use OpenAI-standard multipart /v1/images/edits so BOTH standard OpenAI image channels
		// (relay/channel/openai ConvertImageRequest) AND task plugins claiming openai_image.edit
		// receive real reference image bytes instead of unreachable relative workspace URLs.
		path = "/v1/images/edits"
		var bodyBuf bytes.Buffer
		writer := multipart.NewWriter(&bodyBuf)
		_ = writer.WriteField("model", req.ModelName)
		_ = writer.WriteField("prompt", req.Prompt)
		if req.Count > 0 {
			if isSeedreamModel(req.ModelName) && req.Count > 1 {
				_ = writer.WriteField("n", "1")
				_ = writer.WriteField("sequential_image_generation", "auto")
				_ = writer.WriteField("sequential_image_generation_options", fmt.Sprintf(`{"max_images":%d}`, req.Count))
			} else {
				_ = writer.WriteField("n", strconv.Itoa(req.Count))
			}
		}
		if req.Size != "" {
			if isOpenAIGPTImageModel(req.ModelName) {
				_ = writer.WriteField("size", normalizeOpenAIGPTImageSize(req.Size, req.Ratio))
			} else {
				_ = writer.WriteField("size", req.Size)
			}
		}
		if req.Quality != "" {
			if isOpenAIGPTImageModel(req.ModelName) {
				_ = writer.WriteField("quality", normalizeOpenAIGPTImageQuality(req.Quality))
			} else {
				_ = writer.WriteField("quality", req.Quality)
			}
		}
		if req.OutputFormat != "" {
			_ = writer.WriteField("output_format", strings.ToLower(req.OutputFormat))
		}
		if req.Transparent {
			_ = writer.WriteField("background", "transparent")
		}
		fieldName := "image"
		if len(fileRefs) > 1 {
			fieldName = "image[]"
		}
		for _, ref := range fileRefs {
			h := make(textproto.MIMEHeader)
			h.Set("Content-Disposition", fmt.Sprintf(`form-data; name="%s"; filename="%s"`, fieldName, ref.Filename))
			h.Set("Content-Type", firstNonEmptyStr(ref.MimeType, "image/png"))
			part, pErr := writer.CreatePart(h)
			if pErr != nil {
				return nil, pErr
			}
			if _, wErr := part.Write(ref.Bytes); wErr != nil {
				return nil, wErr
			}
		}
		if err := writer.Close(); err != nil {
			return nil, err
		}
		contentType = writer.FormDataContentType()
		bodyBytes = bodyBuf.Bytes()
	} else {
		path = "/v1/images/generations"
		payload := map[string]any{
			"model":  req.ModelName,
			"prompt": req.Prompt,
			"n":      req.Count,
		}
		if isSeedreamModel(req.ModelName) && req.Count > 1 {
			payload["n"] = 1
			payload["sequential_image_generation"] = "auto"
			payload["sequential_image_generation_options"] = map[string]any{
				"max_images": req.Count,
			}
		}
		isGPTImage := isOpenAIGPTImageModel(req.ModelName)
		if req.Size != "" {
			if isGPTImage {
				payload["size"] = normalizeOpenAIGPTImageSize(req.Size, req.Ratio)
			} else {
				payload["size"] = req.Size
			}
		}
		if req.Quality != "" {
			if isGPTImage {
				payload["quality"] = normalizeOpenAIGPTImageQuality(req.Quality)
			} else {
				payload["quality"] = req.Quality
			}
		}
		if !isGPTImage && req.Ratio != "" && req.Ratio != "adaptive" {
			payload["aspect_ratio"] = req.Ratio
		}
		if !isGPTImage && req.Resolution != "" && req.Resolution != "adaptive" {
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
		if len(urlRefs) > 0 {
			payload["image"] = urlRefs
			payload["image_urls"] = urlRefs
		}
		for k, v := range req.ExtraParams {
			if _, exists := payload[k]; !exists {
				payload[k] = v
			}
		}
		rawBody, mErr := common.Marshal(payload)
		if mErr != nil {
			return nil, mErr
		}
		contentType = "application/json"
		bodyBytes = rawBody
	}

	res := &studios.StudioExecutionResult{
		Protocol: "openai_images",
		Status:   studios.TaskStatusSucceeded,
		Progress: 100,
	}

	rawResp, statusCode, err := dispatchStudioImageRelay(ctx, user, req, path, contentType, bodyBytes, res)
	if err != nil {
		return nil, err
	}
	if statusCode >= 400 {
		msg := extractRelayErrorMessage(rawResp, statusCode)
		// Upstream gateways (such as New API relays for gpt-image-*) may reject multipart
		// file uploads on /v1/images/edits while supporting OpenAI's JSON images[] format.
		if len(fileRefs) > 0 && isMultipartImageEditRejected(statusCode, msg) {
			if jsonBody, jErr := buildStudioImageEditJSONPayload(req, fileRefs, urlRefs); jErr == nil {
				res.SettledQuota = 0
				res.GatewayBilled = false
				res.Status = studios.TaskStatusSucceeded
				res.UpstreamError = ""
				rawResp, statusCode, err = dispatchStudioImageRelay(ctx, user, req, "/v1/images/edits", "application/json", jsonBody, res)
				if err != nil {
					return nil, err
				}
				if statusCode >= 400 {
					msg = extractRelayErrorMessage(rawResp, statusCode)
					res.Status = studios.TaskStatusFailed
					res.UpstreamError = msg
					return res, errors.New(msg)
				}
			} else {
				res.Status = studios.TaskStatusFailed
				res.UpstreamError = msg
				return res, errors.New(msg)
			}
		} else {
			res.Status = studios.TaskStatusFailed
			res.UpstreamError = msg
			return res, errors.New(msg)
		}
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
						case "SVG":
							ext = ".svg"
							mimeStr = "image/svg+xml"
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
			hydrateGatewayTaskQuota(req.UserID, res.Protocol, res)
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
	if q := strings.TrimSpace(req.MJQuality); q != "" && !strings.Contains(prompt, "--q ") && !strings.Contains(prompt, "--quality") {
		prompt += " --q " + q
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
			hydrateGatewayTaskQuota(req.UserID, "midjourney", res)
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
		capSec := req.SmartDurationMaxSec
		if capSec <= 0 || capSec > studios.MaxSmartDurationCapSec {
			capSec = studios.DefaultSmartDurationCap
		}
		if videoPluginAcceptsNativeSmartDuration(req.ModelName) {
			payload["seconds"] = -1
			payload["duration"] = -1
		} else {
			// Non-Doubao plugins and built-in ValidateBasicTaskRequest require positive seconds;
			// send the server-resolved cap duration while preserving smart_duration intent in metadata.
			payload["seconds"] = capSec
			payload["duration"] = capSec
			payload["metadata"] = map[string]any{
				"smart_duration":         true,
				"smart_duration_max_sec": capSec,
			}
		}
	} else if req.DurationSec > 0 {
		payload["seconds"] = req.DurationSec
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
		resolvedURL, rErr := resolveStudioMediaRefURL(ctx, req.UserID, ref)
		if rErr != nil {
			return nil, rErr
		}
		if resolvedURL == "" {
			continue
		}
		switch ref.Slot {
		case "firstFrame":
			payload["first_frame_image"] = resolvedURL
			images = append(images, resolvedURL)
		case "lastFrame":
			payload["last_frame_image"] = resolvedURL
			images = append(images, resolvedURL)
		case "referenceVideo", "lipReference":
			payload["video_url"] = resolvedURL
		case "referenceAudio":
			payload["audio_url"] = resolvedURL
		default:
			images = append(images, resolvedURL)
		}
	}
	if len(images) > 0 {
		payload["images"] = images
		if _, ok := payload["image"]; !ok {
			payload["image"] = images[0]
		}
		if _, ok := payload["input_reference"]; !ok {
			payload["input_reference"] = images[0]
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
	// Route to POST /v1/videos (the exact host protocol path bound to openai_video.create in
	// pkg/jsplugin/routing.go) so ChannelTypeTaskPlugin (type 61) channels and plugin decoders match.
	path := "/v1/videos"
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
		},
		middleware.SystemPerformanceCheck(),
		middleware.RouteTaskPluginEndpoint(),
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
		hydrateGatewayTaskQuota(req.UserID, res.Protocol, res)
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
			// Pass nil routing so manual channel pins/filters NEVER override ResolveOriginTask's origin-channel lock.
			attachStudioContext(c, user, "workspace-studio-video-remix", req.ModelName, nil)
			c.Next()
			res.ChannelID = c.GetInt("channel_id")
			res.ChannelName = c.GetString("channel_name")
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
		hydrateGatewayTaskQuota(req.UserID, res.Protocol, res)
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
	isInstrumental := strings.EqualFold(strings.TrimSpace(req.Mode), "instrumental")
	payload := map[string]any{
		"model": req.ModelName,
		"title": req.Title,
		"tags":  req.Style,
	}
	if isHailuo {
		pluginKey = "mowan-hailuo-music"
		protocol = "hailuo_music"
		modeStr := "vocal"
		if isInstrumental {
			modeStr = "instrumental"
		}
		payload = map[string]any{
			"model":             req.ModelName,
			"mode":              modeStr,
			"instrumental":      isInstrumental,
			"make_instrumental": isInstrumental,
			"prompt":            req.Style,
			"audio_setting": map[string]any{
				"sample_rate": req.SampleRate,
				"bitrate":     req.Bitrate,
				"format":      "mp3",
			},
			"count": req.Count,
			"n":     req.Count,
		}
		if req.Title != "" {
			payload["title"] = req.Title
		}
		if !isInstrumental && strings.TrimSpace(req.Lyrics) != "" {
			payload["lyrics"] = req.Lyrics
		}
	} else {
		payload["prompt"] = req.Lyrics
		payload["make_instrumental"] = isInstrumental
		if req.Version != "" {
			payload["mv"] = req.Version
		}
		switch strings.ToLower(strings.TrimSpace(req.VocalGender)) {
		case "female", "f":
			payload["vocal_gender"] = "f"
		case "male", "m":
			payload["vocal_gender"] = "m"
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
			// sunoapi/plugin.js requires ctx.action === "MUSIC" (or "LYRICS"); set explicitly on legacy submit.
			if !isHailuo {
				c.Set("task_action", "MUSIC")
			}
			c.Next()
			res.ChannelID = c.GetInt("channel_id")
			res.ChannelName = c.GetString("channel_name")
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
		hydrateGatewayTaskQuota(req.UserID, res.Protocol, res)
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

// executeStudioVoicePreviewTTS performs a one-time, admin-configured upstream TTS synthesis
// for preset voice preview caching when MOWAN_WORKSPACE_VOICE_PREVIEW_MODEL is explicitly set (W-42).
// It bills the configured system/admin preview account (never random end users) and returns raw audio
// bytes that studios/voice_preview.go persists permanently to disk cache.
func executeStudioVoicePreviewTTS(ctx context.Context, req studios.VoicePreviewTTSRequest) (*studios.VoicePreviewTTSResult, error) {
	previewModel := strings.TrimSpace(os.Getenv(studios.EnvWorkspaceVoicePreviewModel))
	if previewModel == "" {
		return nil, studios.ErrVoicePreviewUnavailable
	}
	var previewUser *model.User
	if rawUID := strings.TrimSpace(os.Getenv("MOWAN_WORKSPACE_VOICE_PREVIEW_USER_ID")); rawUID != "" {
		if uid, err := strconv.Atoi(rawUID); err == nil && uid > 0 {
			u, uErr := loadEnabledStudioUser(uid)
			if uErr == nil {
				previewUser = u
			}
		}
	}
	if previewUser == nil && model.DB != nil {
		var adminUser model.User
		if err := model.DB.WithContext(ctx).
			Where("role >= ? AND status = ?", common.RoleAdminUser, common.UserStatusEnabled).
			Order("role desc, id asc").
			First(&adminUser).Error; err == nil {
			previewUser = &adminUser
		}
	}
	if previewUser == nil {
		return nil, studios.ErrVoicePreviewUnavailable
	}

	voice := firstNonEmptyStr(req.UpstreamVoiceID, req.VoiceID, "alloy")
	format := strings.ToLower(strings.TrimSpace(req.OutputFormat))
	if format != "wav" && format != "ogg" {
		format = "mp3"
	}
	payload := map[string]any{
		"model":           previewModel,
		"input":           req.Text,
		"voice":           voice,
		"speed":           1.0,
		"response_format": format,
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

	rec := newStreamingRelayWriter(nil)
	engine := gin.New()
	engine.POST(path,
		middleware.BodyStorageCleanup(),
		func(c *gin.Context) {
			attachStudioContext(c, previewUser, "workspace-voice-preview-cache", previewModel, nil)
			c.Next()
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
	if rec.status >= 400 || len(audioBytes) == 0 {
		return nil, studios.ErrVoicePreviewUnavailable
	}
	ct := "audio/mpeg"
	switch format {
	case "wav":
		ct = "audio/wav"
	case "ogg":
		ct = "audio/ogg"
	}
	return &studios.VoicePreviewTTSResult{
		AudioBytes:  audioBytes,
		ContentType: ct,
	}, nil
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

// resolveGatewayFundingState inspects mowan_routing_submissions + mowan_routing_funding_sessions
// so Studio task sync never mistakes a still-reserved funding session for an already-completed refund/settlement.
func resolveGatewayFundingState(ctx context.Context, localTaskID int64, taskKind string, taskQuota int, isFailure bool) (finalized bool, gatewayRefunded bool, settledQuota int64, refundedQuota int64) {
	if model.DB == nil || localTaskID <= 0 {
		if isFailure {
			return taskQuota == 0, taskQuota == 0, 0, 0
		}
		return false, false, int64(taskQuota), 0
	}
	db := model.DB.WithContext(ctx)
	fundID := fmt.Sprintf("task:%d", localTaskID)
	if taskKind == "midjourney" {
		fundID = fmt.Sprintf("midjourney:%d", localTaskID)
	}
	hasSubmission := false
	if db.Migrator().HasTable(&model.RoutingSubmission{}) {
		var sub model.RoutingSubmission
		q := db.Where("local_task_id = ?", localTaskID)
		if taskKind == "midjourney" {
			q = q.Where("local_task_kind = ?", "midjourney")
		} else {
			q = q.Where("local_task_kind = ? OR local_task_kind = ? OR local_task_kind IS NULL", "task", "")
		}
		if res := q.Find(&sub); res.Error == nil && res.RowsAffected > 0 {
			hasSubmission = true
			fundID = sub.FundingID
		}
	}
	if db.Migrator().HasTable(&model.RoutingFundingSession{}) {
		var fund model.RoutingFundingSession
		if res := db.Where("funding_id = ?", fundID).Find(&fund); res.Error == nil && res.RowsAffected > 0 {
			switch fund.Status {
			case "refunded":
				var op model.RoutingFundingOperation
				if db.Migrator().HasTable(&model.RoutingFundingOperation{}) {
					if opRes := db.Where("operation_id = ?", fundID+":terminal:refund").Find(&op); opRes.Error == nil && opRes.RowsAffected > 0 && op.Delta < 0 {
						refundedQuota = int64(-op.Delta)
					}
				}
				return true, true, 0, refundedQuota
			case "settled":
				return true, false, int64(fund.Quota), 0
			default:
				// Status == "reserved": gateway finalizer has NOT committed yet!
				return false, false, int64(fund.Quota), 0
			}
		}
	}
	if hasSubmission {
		// Journaled submission exists without finalized session -> not finalized.
		return false, false, int64(taskQuota), 0
	}
	// Legacy non-journaled task without funding session row.
	if isFailure {
		return taskQuota == 0, taskQuota == 0, 0, 0
	}
	return false, false, int64(taskQuota), 0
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
			finalized, _, settled, _ := resolveGatewayFundingState(ctx, int64(mj.Id), "midjourney", mj.Quota, false)
			res.FundingFinalized = finalized
			res.SettledQuota = settled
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
			finalized, refunded, settled, refundedQ := resolveGatewayFundingState(ctx, int64(mj.Id), "midjourney", mj.Quota, true)
			res.FundingFinalized = finalized
			res.GatewayRefunded = refunded
			res.SettledQuota = settled
			res.RefundedQuota = refundedQ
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
		finalized, _, settled, _ := resolveGatewayFundingState(ctx, task.ID, "task", task.Quota, false)
		res.FundingFinalized = finalized
		res.SettledQuota = settled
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
		// Strictly validate finite positive values, clamp to MaxVideoSlotDurationSec, and convert via checked rounding.
		if len(task.Data) > 0 {
			var meta map[string]any
			if common.Unmarshal(task.Data, &meta) == nil {
				for _, k := range []string{"actual_duration", "duration", "duration_sec"} {
					if v, ok := meta[k]; ok {
						if f, okF := v.(float64); okF && !math.IsNaN(f) && !math.IsInf(f, 0) && f > 0 {
							clamped := math.Min(f, studios.MaxVideoSlotDurationSec)
							rounded, _ := common.QuotaRoundChecked(clamped)
							if rounded > 0 {
								res.ActualDurationSec = rounded
								break
							}
						}
					}
				}
			}
		}
	case model.TaskStatusFailure:
		res.Status = studios.TaskStatusFailed
		res.Progress = 100
		finalized, refunded, settled, refundedQ := resolveGatewayFundingState(ctx, task.ID, "task", task.Quota, true)
		res.FundingFinalized = finalized
		res.GatewayRefunded = refunded
		res.SettledQuota = settled
		res.RefundedQuota = refundedQ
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
