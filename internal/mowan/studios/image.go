package studios

import (
	"context"
	"errors"
	"fmt"
	"math"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/internal/mowan/workspace"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

const (
	MaxImagePromptRunes   = 8000
	MaxImageRefCount      = 16
	MaxCustomRatioSideVal = 100
)

// ImageGenerateRequest is the structured submission contract for Image Studio (A13).
type ImageGenerateRequest struct {
	ModelName       string           `json:"model_name"`
	Prompt          string           `json:"prompt"`
	Count           int              `json:"count"`
	Version         string           `json:"version"`
	AspectRatio     string           `json:"aspect_ratio"` // adaptive | 1:1 | 16:9 | ... | custom
	CustomRatioW    float64          `json:"custom_ratio_w"`
	CustomRatioH    float64          `json:"custom_ratio_h"`
	Resolution      string           `json:"resolution"` // adaptive | 1K | 2K | 4K
	Quality         string           `json:"quality"`
	Complexity      string           `json:"complexity"`
	Transparent     bool             `json:"transparent"`
	OutputFormat    string           `json:"output_format"` // PNG | JPEG | WebP | SVG | GIF
	Mode            string           `json:"mode"`          // generate | edit | gif | text_to_image | image_to_image
	GIFFrames       int              `json:"gif_frames"`
	GIFIntervalMS   int              `json:"gif_interval_ms"`
	WebSearch       bool             `json:"web_search"`
	Thinking        string           `json:"thinking"`
	MJStyle         string           `json:"mj_style"`
	MJQuality       string           `json:"mj_quality"`
	MJStylize       int              `json:"mj_stylize"`
	MJChaos         int              `json:"mj_chaos"`
	ReferenceMax    int              `json:"reference_max"`
	ReferenceAssets []StudioRefAsset `json:"reference_assets"`
	ExtraParams     map[string]any   `json:"extra_params"`
	ClientTaskID    string           `json:"client_task_id,omitempty"`
}

// ValidateAndNormalizeImageRequest enforces all A13 billing bounds, <= 3:1 custom ratio,
// adaptive ratio <-> adaptive resolution -> 1K default, transparent -> PNG lock, and GIF lock.
func ValidateAndNormalizeImageRequest(req *ImageGenerateRequest) (resolvedSize string, err error) {
	if req == nil {
		return "", common.NewMessage("Request payload is required")
	}
	req.ModelName = strings.TrimSpace(req.ModelName)
	if req.ModelName == "" {
		return "", common.NewMessage("Model name is required")
	}
	req.Prompt = strings.TrimSpace(req.Prompt)
	if req.Prompt == "" && len(req.ReferenceAssets) == 0 {
		return "", common.NewMessage("Prompt or reference image is required")
	}
	if utf8.RuneCountInString(req.Prompt) > MaxImagePromptRunes {
		return "", common.NewMessage("Prompt exceeds maximum length of 8000 characters")
	}

	// Hard count bound 1..50 (<= dto.MaxImageN per .agents/rules/billing.md)
	if req.Count == 0 {
		req.Count = 1
	}
	if req.Count < 1 || req.Count > MaxStudioImageCount {
		return "", common.NewMessage("Image generation count must be between 1 and {{max}}", map[string]any{
			"max": MaxStudioImageCount,
		})
	}

	refLimit := req.ReferenceMax
	if refLimit <= 0 || refLimit > MaxImageRefCount {
		refLimit = MaxImageRefCount
	}
	if len(req.ReferenceAssets) > refLimit {
		return "", common.NewMessage("Reference image count exceeds model limit ({{max}})", map[string]any{
			"max": refLimit,
		})
	}

	req.AspectRatio = strings.TrimSpace(req.AspectRatio)
	if req.AspectRatio == "" {
		req.AspectRatio = "adaptive"
	}
	req.Resolution = strings.TrimSpace(req.Resolution)
	if req.Resolution == "" {
		req.Resolution = "adaptive"
	}

	// Custom aspect ratio validation: strictly <= 3:1 (both W/H and H/W <= 3.0)
	if strings.EqualFold(req.AspectRatio, "custom") {
		if math.IsNaN(req.CustomRatioW) || math.IsInf(req.CustomRatioW, 0) ||
			math.IsNaN(req.CustomRatioH) || math.IsInf(req.CustomRatioH, 0) ||
			req.CustomRatioW <= 0 || req.CustomRatioH <= 0 ||
			req.CustomRatioW > MaxCustomRatioSideVal || req.CustomRatioH > MaxCustomRatioSideVal {
			return "", common.NewMessage("Custom aspect ratio width and height must be positive numbers within 100")
		}
		factor := math.Max(req.CustomRatioW/req.CustomRatioH, req.CustomRatioH/req.CustomRatioW)
		if factor > MaxAspectRatioFactor+1e-9 {
			return "", common.NewMessage("Custom aspect ratio cannot exceed 3:1")
		}
		req.AspectRatio = fmt.Sprintf("%g:%g", req.CustomRatioW, req.CustomRatioH)
	}

	// Output format & mode normalization with exact A13 cascades:
	req.Mode = strings.ToLower(strings.TrimSpace(req.Mode))
	req.OutputFormat = strings.ToUpper(strings.TrimSpace(req.OutputFormat))
	if req.Mode == "gif" && !req.Transparent {
		req.OutputFormat = "GIF"
	}
	if req.OutputFormat == "" {
		req.OutputFormat = "PNG"
	}
	switch req.OutputFormat {
	case "PNG", "JPEG", "JPG", "WEBP", "SVG", "GIF":
		if req.OutputFormat == "JPG" {
			req.OutputFormat = "JPEG"
		}
	default:
		return "", common.NewMessage("Unsupported image output format")
	}

	// Cascade 1: Transparent background ON -> automatically lock output format to PNG!
	if req.Transparent {
		req.OutputFormat = "PNG"
		if req.Mode == "gif" {
			req.Mode = "generate"
		}
	}

	// Cascade 2: GIF mode -> lock format to GIF & disable manual aspect/resolution override.
	if req.OutputFormat == "GIF" {
		req.Mode = "gif"
		req.Transparent = false
		req.AspectRatio = "adaptive"
		req.Resolution = "adaptive"
		if req.GIFFrames <= 0 {
			req.GIFFrames = 9
		}
		if req.GIFFrames < 2 || req.GIFFrames > 32 {
			return "", common.NewMessage("GIF frame count must be between 2 and 32")
		}
		if req.GIFIntervalMS <= 0 {
			req.GIFIntervalMS = 200
		}
		if req.GIFIntervalMS < 50 || req.GIFIntervalMS > 2000 {
			return "", common.NewMessage("GIF frame interval must be between 50 and 2000 ms")
		}
	}

	if req.Mode == "" {
		if len(req.ReferenceAssets) > 0 {
			req.Mode = "edit"
		} else {
			req.Mode = "generate"
		}
	}

	// Cascade 3: Adaptive ratio + adaptive/unspecified resolution -> effective resolution defaults to model minimum (1K, or 2K for Seedream 5.0/4.5).
	minRes := modelMinImageResolution(req.ModelName)
	effectiveResolution := req.Resolution
	if strings.EqualFold(req.AspectRatio, "adaptive") &&
		(effectiveResolution == "" || strings.EqualFold(effectiveResolution, "adaptive")) {
		effectiveResolution = minRes
	} else if minRes == "2K" && (effectiveResolution == "" || strings.EqualFold(effectiveResolution, "adaptive") || strings.EqualFold(effectiveResolution, "1K")) {
		effectiveResolution = "2K"
	}

	resolvedSize = resolveImageDimensions(req.AspectRatio, effectiveResolution)
	return resolvedSize, nil
}

func modelMinImageResolution(modelName string) string {
	lower := strings.ToLower(strings.TrimSpace(modelName))
	if strings.Contains(lower, "doubao-seedream-5-0-260128") ||
		strings.Contains(lower, "doubao-seedream-5-0-lite") ||
		strings.Contains(lower, "doubao-seedream-4-5") {
		return "2K"
	}
	return "1K"
}

func resolveImageDimensions(aspectRatio, resolution string) string {
	resUpper := strings.ToUpper(strings.TrimSpace(resolution))
	switch resUpper {
	case "1.5K":
		switch strings.TrimSpace(aspectRatio) {
		case "16:9":
			return "1920x1080"
		case "9:16":
			return "1080x1920"
		case "4:3":
			return "1728x1296"
		case "3:4":
			return "1296x1728"
		case "3:2":
			return "1824x1216"
		case "2:3":
			return "1216x1824"
		case "21:9":
			return "2268x972"
		default:
			return "1536x1536"
		}
	case "2K":
		switch strings.TrimSpace(aspectRatio) {
		case "16:9":
			return "2560x1440"
		case "9:16":
			return "1440x2560"
		case "4:3":
			return "2304x1728"
		case "3:4":
			return "1728x2304"
		case "3:2":
			return "2496x1664"
		case "2:3":
			return "1664x2496"
		case "21:9":
			return "3024x1296"
		default:
			return "2048x2048"
		}
	case "3K":
		switch strings.TrimSpace(aspectRatio) {
		case "16:9":
			return "3840x2160"
		case "9:16":
			return "2160x3840"
		case "4:3":
			return "3456x2592"
		case "3:4":
			return "2592x3456"
		case "3:2":
			return "3744x2496"
		case "2:3":
			return "2496x3744"
		case "21:9":
			return "4536x1944"
		default:
			return "3072x3072"
		}
	case "4K":
		switch strings.TrimSpace(aspectRatio) {
		case "16:9":
			return "3840x2160"
		case "9:16":
			return "2160x3840"
		case "4:3":
			return "4096x3072"
		case "3:4":
			return "3072x4096"
		case "3:2":
			return "4096x2730"
		case "2:3":
			return "2730x4096"
		case "21:9":
			return "4096x1756"
		default:
			return "3840x3840"
		}
	default:
		switch strings.TrimSpace(aspectRatio) {
		case "16:9":
			return "1344x768"
		case "9:16":
			return "768x1344"
		case "4:3":
			return "1152x896"
		case "3:4":
			return "896x1152"
		case "3:2":
			return "1216x832"
		case "2:3":
			return "832x1216"
		case "21:9":
			return "1536x640"
		default:
			return "1024x1024"
		}
	}
}

func effectiveImageResolution(req ImageGenerateRequest) string {
	minRes := modelMinImageResolution(req.ModelName)
	effectiveRes := req.Resolution
	if strings.EqualFold(req.AspectRatio, "adaptive") &&
		(effectiveRes == "" || strings.EqualFold(effectiveRes, "adaptive")) {
		return minRes
	}
	if minRes == "2K" && (effectiveRes == "" || strings.EqualFold(effectiveRes, "adaptive") || strings.EqualFold(effectiveRes, "1K")) {
		return "2K"
	}
	return effectiveRes
}

func buildImageParamsSnapshot(req ImageGenerateRequest, effectiveRes, resolvedSize string) map[string]any {
	return map[string]any{
		"mode":                 req.Mode,
		"count":                req.Count,
		"version":              req.Version,
		"aspect_ratio":         req.AspectRatio,
		"custom_ratio_w":       req.CustomRatioW,
		"custom_ratio_h":       req.CustomRatioH,
		"resolution":           req.Resolution,
		"effective_resolution": effectiveRes,
		"size":                 resolvedSize,
		"quality":              req.Quality,
		"complexity":           req.Complexity,
		"transparent":          req.Transparent,
		"output_format":        req.OutputFormat,
		"gif_frames":           req.GIFFrames,
		"gif_interval_ms":      req.GIFIntervalMS,
		"web_search":           req.WebSearch,
		"thinking":             req.Thinking,
		"mj_style":             req.MJStyle,
		"mj_quality":           req.MJQuality,
		"mj_stylize":           req.MJStylize,
		"mj_chaos":             req.MJChaos,
	}
}

func initialImageProtocol(modelName string) string {
	lower := strings.ToLower(strings.TrimSpace(modelName))
	if strings.Contains(lower, "midjourney") || strings.HasPrefix(lower, "mj") {
		return "midjourney"
	}
	return "openai_images"
}

// SubmitImageGenerationAsync validates parameters and model permission quickly, immediately
// persists a queued StudioTask row (with optional client_task_id idempotency), and executes
// routing + image generation in a detached background goroutine so HTTP returns in ~20ms.
func SubmitImageGenerationAsync(ctx context.Context, db *gorm.DB, userID int, req ImageGenerateRequest) (*StudioTaskDTO, error) {
	if db == nil {
		return nil, errors.New("studios database unavailable")
	}
	resolvedSize, err := ValidateAndNormalizeImageRequest(&req)
	if err != nil {
		return nil, err
	}
	if utf8.RuneCountInString(strings.TrimSpace(req.ClientTaskID)) > maxClientTaskIDRunes {
		return nil, common.NewMessage("Client task ID is too long")
	}
	exec := getExecutors().Image
	if exec == nil {
		return nil, common.NewMessage("Image generation executor is unavailable")
	}
	if _, err := workspace.GetPermittedWorkspaceModel(ctx, db, userID, req.ModelName); err != nil {
		return nil, err
	}

	effectiveRes := effectiveImageResolution(req)
	paramsSnapshot := buildImageParamsSnapshot(req, effectiveRes, resolvedSize)
	taskID, deterministic := resolveStudioTaskID(userID, "image", req.ClientTaskID)
	proto := initialImageProtocol(req.ModelName)
	task := &StudioTask{
		ID:           taskID,
		UserID:       userID,
		Category:     "image",
		ModelName:    req.ModelName,
		Protocol:     proto,
		Status:       TaskStatusQueued,
		Progress:     5,
		Prompt:       req.Prompt,
		RefundStatus: RefundStatusNone,
	}

	dto, created, err := createOrReplayQueuedStudioTask(ctx, db, task, paramsSnapshot, req.ReferenceAssets, deterministic)
	if err != nil {
		return nil, err
	}
	if !created {
		return dto, nil
	}

	reqCopy := req
	launchAsyncStudioTask(db, SnapshotStudioTask{
		ID:        task.ID,
		UserID:    userID,
		Category:  "image",
		ModelName: reqCopy.ModelName,
		Protocol:  proto,
	}, asyncStudioPostConfig{
		DefaultProtocol:      proto,
		DefaultSuccessStatus: TaskStatusSucceeded,
	}, func(runCtx context.Context, routing *workspace.ResolvedUserRouting) (*StudioExecutionResult, error) {
		return exec(runCtx, ImageSubmitRequest{
			UserID:          userID,
			ModelName:       reqCopy.ModelName,
			Prompt:          reqCopy.Prompt,
			Count:           reqCopy.Count,
			Ratio:           reqCopy.AspectRatio,
			Resolution:      effectiveRes,
			Size:            resolvedSize,
			Quality:         reqCopy.Quality,
			Complexity:      reqCopy.Complexity,
			Transparent:     reqCopy.Transparent,
			OutputFormat:    reqCopy.OutputFormat,
			Mode:            reqCopy.Mode,
			Version:         reqCopy.Version,
			WebSearch:       reqCopy.WebSearch,
			Thinking:        reqCopy.Thinking,
			MJStyle:         reqCopy.MJStyle,
			MJQuality:       reqCopy.MJQuality,
			MJStylize:       reqCopy.MJStylize,
			MJChaos:         reqCopy.MJChaos,
			ReferenceAssets: reqCopy.ReferenceAssets,
			ExtraParams:     reqCopy.ExtraParams,
			Routing:         routing,
		})
	})
	return dto, nil
}

// SubmitImageGeneration validates, resolves routing, invokes the gateway image executor,
// persists a lossless StudioTask row, and surfaces refund/site-message notifications on failure.
func SubmitImageGeneration(ctx context.Context, db *gorm.DB, userID int, req ImageGenerateRequest) (*StudioTaskDTO, error) {
	if db == nil {
		return nil, errors.New("studios database unavailable")
	}
	resolvedSize, err := ValidateAndNormalizeImageRequest(&req)
	if err != nil {
		return nil, err
	}
	routing, err := workspace.ResolveUserModelRouting(ctx, db, userID, req.ModelName)
	if err != nil {
		return nil, err
	}
	exec := getExecutors().Image
	if exec == nil {
		return nil, common.NewMessage("Image generation executor is unavailable")
	}

	effectiveRes := effectiveImageResolution(req)
	paramsSnapshot := buildImageParamsSnapshot(req, effectiveRes, resolvedSize)

	execRes, execErr := exec(ctx, ImageSubmitRequest{
		UserID:          userID,
		ModelName:       req.ModelName,
		Prompt:          req.Prompt,
		Count:           req.Count,
		Ratio:           req.AspectRatio,
		Resolution:      effectiveRes,
		Size:            resolvedSize,
		Quality:         req.Quality,
		Complexity:      req.Complexity,
		Transparent:     req.Transparent,
		OutputFormat:    req.OutputFormat,
		Mode:            req.Mode,
		Version:         req.Version,
		WebSearch:       req.WebSearch,
		Thinking:        req.Thinking,
		MJStyle:         req.MJStyle,
		MJQuality:       req.MJQuality,
		MJStylize:       req.MJStylize,
		MJChaos:         req.MJChaos,
		ReferenceAssets: req.ReferenceAssets,
		ExtraParams:     req.ExtraParams,
		Routing:         routing,
	})

	task := &StudioTask{
		ID:           newStudioTaskID("image"),
		UserID:       userID,
		Category:     "image",
		ModelName:    req.ModelName,
		Protocol:     "openai_images",
		Status:       TaskStatusQueued,
		Prompt:       req.Prompt,
		RefundStatus: RefundStatusNone,
	}
	var outputs []StudioTaskOutput
	if execErr != nil {
		task.Status = TaskStatusFailed
		task.Progress = 100
		task.UpstreamError = execErr.Error()
		task.FinishedAt = time.Now().Unix()
		if execRes != nil {
			task.Protocol = firstNonEmpty(execRes.Protocol, task.Protocol)
			task.ChannelID = execRes.ChannelID
			task.ChannelName = execRes.ChannelName
			task.PreDeductedQuota = execRes.PreDeductedQuota
		}
		if err := persistStudioTask(ctx, db, task, paramsSnapshot, req.ReferenceAssets, nil); err != nil {
			return nil, err
		}
		if task.PreDeductedQuota > 0 {
			_, _ = RefundStudioTaskQuota(ctx, db, task, task.UpstreamError)
		}
		dto := toStudioTaskDTO(task)
		return &dto, nil
	}

	if execRes != nil {
		task.GatewayTaskID = execRes.GatewayTaskID
		task.Protocol = firstNonEmpty(execRes.Protocol, "openai_images")
		task.Status = firstNonEmpty(execRes.Status, TaskStatusQueued)
		task.Progress = execRes.Progress
		task.ChannelID = execRes.ChannelID
		task.ChannelName = execRes.ChannelName
		task.PreDeductedQuota = execRes.PreDeductedQuota
		task.SettledQuota = execRes.SettledQuota
		task.UpstreamError = execRes.UpstreamError
		outputs = execRes.Outputs
		if task.Status == TaskStatusSucceeded || task.Status == TaskStatusFailed {
			task.FinishedAt = time.Now().Unix()
			if task.Progress < 100 {
				task.Progress = 100
			}
		}
	}

	if err := persistStudioTask(ctx, db, task, paramsSnapshot, req.ReferenceAssets, outputs); err != nil {
		return nil, err
	}
	dto := toStudioTaskDTO(task)
	return &dto, nil
}

func HandleImageGenerate(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 1024*1024)
	var req ImageGenerateRequest
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Invalid JSON payload"))
		return
	}
	dto, err := SubmitImageGenerationAsync(c.Request.Context(), model.DB, userID, req)
	if err != nil {
		writeStudioError(c, err)
		return
	}
	common.ApiSuccess(c, dto)
}
