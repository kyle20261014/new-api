package studios

import (
	"context"
	"errors"
	"net/http"
	"slices"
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
	MaxVideoPromptRunes = 4000
	MaxCameraSelections = 3
)

// AllowedVideoFlows enumerates all 12 required VideoFlow modes (A14).
var AllowedVideoFlows = []string{
	"text",
	"reference",
	"first-last",
	"omni",
	"digital-human",
	"motion",
	"replace",
	"upscale",
	"mv",
	"drama",
	"edit",
	"extend",
}

// ValidCameraPresetKeys enumerates all 23 Camera Plaza presets backed by the 46 local WebP files.
var ValidCameraPresetKeys = []string{
	"fixed",
	"push_in",
	"pull_out",
	"zoom_in",
	"zoom_out",
	"dolly_zoom",
	"pan_left",
	"pan_right",
	"tilt_up",
	"tilt_down",
	"truck_left",
	"truck_right",
	"rise",
	"descend",
	"orbit_360",
	"orbit_up",
	"orbit_down",
	"roll_push",
	"follow",
	"handheld",
	"aerial",
	"drone",
	"first_person",
}

// VideoGenerateRequest is the structured submission contract for Video Studio (A14).
// All pricing is strictly server-resolved from gateway ratio/price settings; clients NEVER supply prices.
type VideoGenerateRequest struct {
	ModelName           string           `json:"model_name"`
	Flow                string           `json:"flow"`
	Prompt              string           `json:"prompt"`
	Duration            int              `json:"duration"` // -1 for Smart Duration, or 1..300
	SmartDurationMaxSec int              `json:"smart_duration_max_sec"`
	AspectRatio         string           `json:"aspect_ratio"`
	Resolution          string           `json:"resolution"`
	Count               int              `json:"count"`
	Version             string           `json:"version"`
	Cameras             []string         `json:"cameras"`
	ReferenceAssets     []StudioRefAsset `json:"reference_assets"`
	ReferenceLink       string           `json:"reference_link"`
	ExtraParams         map[string]any   `json:"extra_params"`
	ClientTaskID        string           `json:"client_task_id,omitempty"`
}

// ValidateCameraMovements enforces the 23 valid keys, max 3 selections, and "fixed" mutual exclusion.
func ValidateCameraMovements(cameras []string) ([]string, error) {
	clean := make([]string, 0, len(cameras))
	for _, raw := range cameras {
		k := strings.TrimSpace(strings.ToLower(raw))
		if k == "" {
			continue
		}
		if !slices.Contains(ValidCameraPresetKeys, k) {
			return nil, common.NewMessage("Unknown camera movement preset: {{key}}", map[string]any{"key": k})
		}
		if !slices.Contains(clean, k) {
			clean = append(clean, k)
		}
	}
	if len(clean) > MaxCameraSelections {
		return nil, common.NewMessage("At most 3 camera movements can be selected")
	}
	if len(clean) > 1 && slices.Contains(clean, "fixed") {
		return nil, common.NewMessage("Fixed camera cannot be combined with other camera movements")
	}
	return clean, nil
}

// ValidateVideoRequest enforces all 12 VideoFlow slot rules, <= 300s single media duration,
// camera movement constraints, and Smart Duration (-1) bounds.
func ValidateVideoRequest(req *VideoGenerateRequest) (isSmart bool, effectiveCap int, err error) {
	if req == nil {
		return false, 0, common.NewMessage("Request payload is required")
	}
	req.ModelName = strings.TrimSpace(req.ModelName)
	if req.ModelName == "" {
		return false, 0, common.NewMessage("Model name is required")
	}
	req.Flow = strings.TrimSpace(strings.ToLower(req.Flow))
	if req.Flow == "" {
		req.Flow = "text"
	}
	if !slices.Contains(AllowedVideoFlows, req.Flow) {
		return false, 0, common.NewMessage("Unsupported video workflow: {{flow}}", map[string]any{"flow": req.Flow})
	}
	req.Prompt = strings.TrimSpace(req.Prompt)
	if utf8.RuneCountInString(req.Prompt) > MaxVideoPromptRunes {
		return false, 0, common.NewMessage("Video prompt exceeds maximum length of 4000 characters")
	}

	if req.Count == 0 {
		req.Count = 1
	}
	if req.Count < 1 || req.Count > MaxStudioVideoCount {
		return false, 0, common.NewMessage("Video generation count must be between 1 and {{max}}", map[string]any{
			"max": MaxStudioVideoCount,
		})
	}

	if req.Duration == 0 {
		req.Duration = 5
	}
	isSmart, effectiveCap, err = ValidateSmartDurationInput(req.Duration, req.SmartDurationMaxSec)
	if err != nil {
		return false, 0, err
	}
	if isSmart {
		// Always bind Smart Duration cap strictly to the server-side model profile
		// (e.g. Seedance 1.0/1.5 = 12s, Seedance 2.0 / Sora = 15s, Seedance 2.5 = 30s).
		effectiveCap = ResolveSmartDurationMaxSec(req.ModelName)
		req.SmartDurationMaxSec = effectiveCap
	}

	cleanCameras, camErr := ValidateCameraMovements(req.Cameras)
	if camErr != nil {
		return false, 0, camErr
	}
	req.Cameras = cleanCameras

	// Validate single media slot duration <= 300s and collect slot counts
	slotCounts := map[string]int{}
	kindCounts := map[string]int{}
	for _, ref := range req.ReferenceAssets {
		if ref.DurationSec < 0 {
			return false, 0, common.NewMessage("Reference media duration cannot be negative")
		}
		if ref.DurationSec > MaxVideoSlotDurationSec {
			return false, 0, common.NewMessage("Single reference media duration cannot exceed 300 seconds")
		}
		slotCounts[strings.TrimSpace(ref.Slot)]++
		kindCounts[strings.TrimSpace(strings.ToLower(ref.Kind))]++
	}

	// Flow-specific required slot enforcement (A14)
	switch req.Flow {
	case "text":
		if req.Prompt == "" {
			return false, 0, common.NewMessage("Prompt is required for text-to-video")
		}
	case "first-last":
		if slotCounts["firstFrame"] < 1 || slotCounts["lastFrame"] < 1 {
			return false, 0, common.NewMessage("First-and-last frame workflow requires both firstFrame and lastFrame images")
		}
	case "digital-human":
		if (slotCounts["personImage"] < 1 && slotCounts["referenceImage"] < 1) || (slotCounts["referenceAudio"] < 1 && kindCounts["audio"] < 1) {
			return false, 0, common.NewMessage("Digital human workflow requires a portrait image and a driving audio track")
		}
	case "motion", "replace", "upscale", "edit", "extend":
		if slotCounts["referenceVideo"] < 1 && kindCounts["video"] < 1 {
			return false, 0, common.NewMessage("Selected video workflow requires a reference video")
		}
	case "mv":
		if (slotCounts["referenceImage"] < 1 && kindCounts["image"] < 1) || (slotCounts["referenceAudio"] < 1 && kindCounts["audio"] < 1) {
			return false, 0, common.NewMessage("MV workflow requires reference image(s) and a song audio track")
		}
	case "reference", "omni", "drama":
		if req.Prompt == "" && len(req.ReferenceAssets) == 0 {
			return false, 0, common.NewMessage("Prompt or reference media is required")
		}
	}

	if req.AspectRatio == "" {
		req.AspectRatio = "16:9"
	}
	if req.Resolution == "" {
		req.Resolution = "720p"
	}
	return isSmart, effectiveCap, nil
}

func buildVideoParamsSnapshot(req VideoGenerateRequest, isSmart bool, effectiveCap int) map[string]any {
	return map[string]any{
		"flow":                   req.Flow,
		"mode":                   req.Flow,
		"duration":               req.Duration,
		"smart_duration":         isSmart,
		"smart_duration_max_sec": effectiveCap,
		"aspect_ratio":           req.AspectRatio,
		"resolution":             req.Resolution,
		"count":                  req.Count,
		"version":                req.Version,
		"cameras":                req.Cameras,
		"reference_link":         req.ReferenceLink,
	}
}

// SubmitVideoGenerationAsync validates flow slots, duration bounds, and single-model permission
// quickly, persists a queued StudioTask row immediately (with optional client_task_id idempotency),
// and executes routing + reference resolution + upstream submission in a detached goroutine.
func SubmitVideoGenerationAsync(ctx context.Context, db *gorm.DB, userID int, req VideoGenerateRequest) (*StudioTaskDTO, error) {
	if db == nil {
		return nil, errors.New("studios database unavailable")
	}
	isSmart, effectiveCap, err := ValidateVideoRequest(&req)
	if err != nil {
		return nil, err
	}
	if utf8.RuneCountInString(strings.TrimSpace(req.ClientTaskID)) > maxClientTaskIDRunes {
		return nil, common.NewMessage("Client task ID is too long")
	}
	exec := getExecutors().Video
	if exec == nil {
		return nil, common.NewMessage("Video generation executor is unavailable")
	}
	if _, err := workspace.GetPermittedWorkspaceModel(ctx, db, userID, req.ModelName); err != nil {
		return nil, err
	}

	paramsSnapshot := buildVideoParamsSnapshot(req, isSmart, effectiveCap)
	taskID, deterministic := resolveStudioTaskID(userID, "video", req.ClientTaskID)
	task := &StudioTask{
		ID:                  taskID,
		UserID:              userID,
		Category:            "video",
		ModelName:           req.ModelName,
		Protocol:            "task_plugin",
		Status:              TaskStatusQueued,
		Progress:            5,
		Prompt:              req.Prompt,
		RefundStatus:        RefundStatusNone,
		SmartDuration:       isSmart,
		SmartDurationMaxSec: effectiveCap,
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
		ID:                  task.ID,
		UserID:              userID,
		Category:            "video",
		ModelName:           reqCopy.ModelName,
		Protocol:            "task_plugin",
		SmartDuration:       isSmart,
		SmartDurationMaxSec: effectiveCap,
	}, asyncStudioPostConfig{
		DefaultProtocol:      "task_plugin",
		DefaultSuccessStatus: TaskStatusQueued,
		IsSmartVideo:         isSmart,
		SmartCapSec:          effectiveCap,
	}, func(runCtx context.Context, routing *workspace.ResolvedUserRouting) (*StudioExecutionResult, error) {
		return exec(runCtx, VideoSubmitRequest{
			UserID:              userID,
			ModelName:           reqCopy.ModelName,
			Flow:                reqCopy.Flow,
			Prompt:              reqCopy.Prompt,
			DurationSec:         reqCopy.Duration,
			SmartDuration:       isSmart,
			SmartDurationMaxSec: effectiveCap,
			AspectRatio:         reqCopy.AspectRatio,
			Resolution:          reqCopy.Resolution,
			Count:               reqCopy.Count,
			Version:             reqCopy.Version,
			Cameras:             reqCopy.Cameras,
			ReferenceAssets:     reqCopy.ReferenceAssets,
			ReferenceLink:       reqCopy.ReferenceLink,
			ExtraParams:         reqCopy.ExtraParams,
			Routing:             routing,
		})
	})
	return dto, nil
}

// SubmitVideoGeneration validates flow slots, <= 300s durations, Smart Duration (-1) pre-deduction,
// executes through the gateway video/task plugin bridge, and persists a StudioTask row.
func SubmitVideoGeneration(ctx context.Context, db *gorm.DB, userID int, req VideoGenerateRequest) (*StudioTaskDTO, error) {
	if db == nil {
		return nil, errors.New("studios database unavailable")
	}
	isSmart, effectiveCap, err := ValidateVideoRequest(&req)
	if err != nil {
		return nil, err
	}
	routing, err := workspace.ResolveUserModelRouting(ctx, db, userID, req.ModelName)
	if err != nil {
		return nil, err
	}

	exec := getExecutors().Video
	if exec == nil {
		return nil, common.NewMessage("Video generation executor is unavailable")
	}

	paramsSnapshot := buildVideoParamsSnapshot(req, isSmart, effectiveCap)

	execRes, execErr := exec(ctx, VideoSubmitRequest{
		UserID:              userID,
		ModelName:           req.ModelName,
		Flow:                req.Flow,
		Prompt:              req.Prompt,
		DurationSec:         req.Duration,
		SmartDuration:       isSmart,
		SmartDurationMaxSec: effectiveCap,
		AspectRatio:         req.AspectRatio,
		Resolution:          req.Resolution,
		Count:               req.Count,
		Version:             req.Version,
		Cameras:             req.Cameras,
		ReferenceAssets:     req.ReferenceAssets,
		ReferenceLink:       req.ReferenceLink,
		ExtraParams:         req.ExtraParams,
		Routing:             routing,
	})

	task := &StudioTask{
		ID:                  newStudioTaskID("video"),
		UserID:              userID,
		Category:            "video",
		ModelName:           req.ModelName,
		Protocol:            "task_plugin",
		Status:              TaskStatusQueued,
		Prompt:              req.Prompt,
		RefundStatus:        RefundStatusNone,
		SmartDuration:       isSmart,
		SmartDurationMaxSec: effectiveCap,
	}

	var outputs []StudioTaskOutput
	if execErr != nil {
		task.Status = TaskStatusFailed
		task.Progress = 100
		task.UpstreamError = execErr.Error()
		task.FinishedAt = time.Now().Unix()
		gatewayBilled := false
		if execRes != nil {
			task.Protocol = firstNonEmpty(execRes.Protocol, task.Protocol)
			task.ChannelID = execRes.ChannelID
			task.ChannelName = execRes.ChannelName
			task.PreDeductedQuota = execRes.PreDeductedQuota
			gatewayBilled = execRes.GatewayBilled
		}
		if err := persistStudioTask(ctx, db, task, paramsSnapshot, req.ReferenceAssets, nil); err != nil {
			return nil, err
		}
		// Never double-refund when gateway RelayTask already rolled back its own BillingSession.
		if task.PreDeductedQuota > 0 && !gatewayBilled {
			_, _ = RefundStudioTaskQuota(ctx, db, task, task.UpstreamError)
		}
		dto := toStudioTaskDTO(task)
		return &dto, nil
	}

	gatewayBilled := false
	if execRes != nil {
		task.GatewayTaskID = execRes.GatewayTaskID
		task.Protocol = firstNonEmpty(execRes.Protocol, "task_plugin")
		task.Status = firstNonEmpty(execRes.Status, TaskStatusQueued)
		task.Progress = execRes.Progress
		task.ChannelID = execRes.ChannelID
		task.ChannelName = execRes.ChannelName
		task.PreDeductedQuota = execRes.PreDeductedQuota
		task.SettledQuota = execRes.SettledQuota
		task.UpstreamError = execRes.UpstreamError
		gatewayBilled = execRes.GatewayBilled
		outputs = execRes.Outputs
		if task.Status == TaskStatusSucceeded || task.Status == TaskStatusFailed {
			task.FinishedAt = time.Now().Unix()
			if task.Progress < 100 {
				task.Progress = 100
			}
		}
	}

	// Single authoritative pre-deduct invariant:
	// - When gateway RelayTask ran (gatewayBilled == true), model.Task.Quota is already deducted once.
	// - When a non-gateway-billed executor handles Smart Duration without pre-deducting, derive
	//   server-side pricing strictly from gateway ratio/price settings and pre-deduct once at cap.
	if isSmart && !gatewayBilled && task.PreDeductedQuota == 0 {
		usingGroup := "default"
		if routing != nil && len(routing.OrderedCandidateGroups) > 0 {
			usingGroup = routing.OrderedCandidateGroups[0]
		}
		unitPerSec, groupRatio := ResolveServerSmartDurationUnitQuota(req.ModelName, usingGroup)
		if unitPerSec > 0 && groupRatio > 0 {
			pre, preErr := ComputeSmartDurationPreDeduct(unitPerSec, groupRatio, effectiveCap)
			if preErr != nil {
				return nil, preErr
			}
			if pre.PreDeductedQuota > 0 {
				if chargeErr := ChargeUserWalletQuota(ctx, db, userID, pre.PreDeductedQuota, req.ModelName, "smart_duration_pre_deduct", pre.Clamp); chargeErr != nil {
					return nil, chargeErr
				}
				task.PreDeductedQuota = pre.PreDeductedQuota
			}
		}
	}

	if err := persistStudioTask(ctx, db, task, paramsSnapshot, req.ReferenceAssets, outputs); err != nil {
		return nil, err
	}

	// If executor returned immediate completion with actual duration on Smart Duration (-1),
	// settle once (skipping if gateway already adjusted SettledQuota below PreDeductedQuota).
	if isSmart && task.Status == TaskStatusSucceeded && execRes != nil && execRes.ActualDurationSec > 0 && task.PreDeductedQuota > 0 {
		alreadyAdjustedByGateway := gatewayBilled && execRes.SettledQuota > 0 && execRes.SettledQuota < task.PreDeductedQuota
		if !alreadyAdjustedByGateway {
			unitPerSec := float64(task.PreDeductedQuota) / float64(effectiveCap)
			_, _ = SettleSmartDurationTask(ctx, db, task, execRes.ActualDurationSec, unitPerSec, 1.0)
		}
	}

	dto := toStudioTaskDTO(task)
	return &dto, nil
}

// SubmitVideoRemixAsync validates remix arguments and model permission quickly, persists a queued
// StudioTask row immediately (with optional client_task_id idempotency), and dispatches remix in background.
func SubmitVideoRemixAsync(ctx context.Context, db *gorm.DB, userID int, originVideoID, modelName, prompt, clientTaskID string) (*StudioTaskDTO, error) {
	if db == nil {
		return nil, errors.New("studios database unavailable")
	}
	originVideoID = strings.TrimSpace(originVideoID)
	modelName = strings.TrimSpace(modelName)
	prompt = strings.TrimSpace(prompt)
	if originVideoID == "" || modelName == "" || prompt == "" {
		return nil, common.NewMessage("origin_video_id, model_name, and prompt are required for video remix")
	}
	if utf8.RuneCountInString(strings.TrimSpace(clientTaskID)) > maxClientTaskIDRunes {
		return nil, common.NewMessage("Client task ID is too long")
	}
	exec := getExecutors().VideoRemix
	if exec == nil {
		return nil, common.NewMessage("Video remix executor is unavailable")
	}
	if _, err := workspace.GetPermittedWorkspaceModel(ctx, db, userID, modelName); err != nil {
		return nil, err
	}

	taskID, deterministic := resolveStudioTaskID(userID, "video", clientTaskID)
	task := &StudioTask{
		ID:           taskID,
		UserID:       userID,
		Category:     "video",
		ModelName:    modelName,
		Protocol:     "video_remix",
		Status:       TaskStatusQueued,
		Progress:     5,
		Prompt:       prompt,
		RefundStatus: RefundStatusNone,
	}
	params := map[string]any{"flow": "edit", "mode": "remix", "origin_video_id": originVideoID}
	dto, created, err := createOrReplayQueuedStudioTask(ctx, db, task, params, nil, deterministic)
	if err != nil {
		return nil, err
	}
	if !created {
		return dto, nil
	}

	launchAsyncStudioTask(db, SnapshotStudioTask{
		ID:        task.ID,
		UserID:    userID,
		Category:  "video",
		ModelName: modelName,
		Protocol:  "video_remix",
	}, asyncStudioPostConfig{
		DefaultProtocol:      "video_remix",
		DefaultSuccessStatus: TaskStatusQueued,
	}, func(runCtx context.Context, routing *workspace.ResolvedUserRouting) (*StudioExecutionResult, error) {
		return exec(runCtx, VideoRemixRequest{
			UserID:        userID,
			ModelName:     modelName,
			OriginVideoID: originVideoID,
			Prompt:        prompt,
			Routing:       routing,
		})
	})
	return dto, nil
}

// SubmitVideoRemix bridges to /v1/videos/:video_id/remix and records a StudioTask row.
func SubmitVideoRemix(ctx context.Context, db *gorm.DB, userID int, originVideoID, modelName, prompt string) (*StudioTaskDTO, error) {
	originVideoID = strings.TrimSpace(originVideoID)
	modelName = strings.TrimSpace(modelName)
	prompt = strings.TrimSpace(prompt)
	if originVideoID == "" || modelName == "" || prompt == "" {
		return nil, common.NewMessage("origin_video_id, model_name, and prompt are required for video remix")
	}
	routing, err := workspace.ResolveUserModelRouting(ctx, db, userID, modelName)
	if err != nil {
		return nil, err
	}
	exec := getExecutors().VideoRemix
	if exec == nil {
		return nil, common.NewMessage("Video remix executor is unavailable")
	}
	execRes, execErr := exec(ctx, VideoRemixRequest{
		UserID:        userID,
		ModelName:     modelName,
		OriginVideoID: originVideoID,
		Prompt:        prompt,
		Routing:       routing,
	})
	task := &StudioTask{
		ID:           newStudioTaskID("video"),
		UserID:       userID,
		Category:     "video",
		ModelName:    modelName,
		Protocol:     "video_remix",
		Status:       TaskStatusQueued,
		Prompt:       prompt,
		RefundStatus: RefundStatusNone,
	}
	params := map[string]any{"flow": "edit", "mode": "remix", "origin_video_id": originVideoID}
	if execErr != nil {
		task.Status = TaskStatusFailed
		task.Progress = 100
		task.UpstreamError = execErr.Error()
		task.FinishedAt = time.Now().Unix()
		_ = persistStudioTask(ctx, db, task, params, nil, nil)
		dto := toStudioTaskDTO(task)
		return &dto, nil
	}
	if execRes != nil {
		task.GatewayTaskID = execRes.GatewayTaskID
		task.Status = firstNonEmpty(execRes.Status, TaskStatusQueued)
		task.Progress = execRes.Progress
		task.ChannelID = execRes.ChannelID
		task.ChannelName = execRes.ChannelName
		task.PreDeductedQuota = execRes.PreDeductedQuota
		task.SettledQuota = execRes.SettledQuota
		if err := persistStudioTask(ctx, db, task, params, nil, execRes.Outputs); err != nil {
			return nil, err
		}
	}
	dto := toStudioTaskDTO(task)
	return &dto, nil
}

func HandleVideoGenerate(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 1024*1024)
	var req VideoGenerateRequest
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Invalid JSON payload"))
		return
	}
	dto, err := SubmitVideoGenerationAsync(c.Request.Context(), model.DB, userID, req)
	if err != nil {
		writeStudioError(c, err)
		return
	}
	common.ApiSuccess(c, dto)
}

func HandleVideoRemix(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 256*1024)
	var req struct {
		OriginVideoID string `json:"origin_video_id"`
		ModelName     string `json:"model_name"`
		Prompt        string `json:"prompt"`
		ClientTaskID  string `json:"client_task_id,omitempty"`
	}
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Invalid JSON payload"))
		return
	}
	dto, err := SubmitVideoRemixAsync(c.Request.Context(), model.DB, userID, req.OriginVideoID, req.ModelName, req.Prompt, req.ClientTaskID)
	if err != nil {
		writeStudioError(c, err)
		return
	}
	common.ApiSuccess(c, dto)
}
