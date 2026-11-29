package studios

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"strings"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/internal/mowan/workspace"
	"github.com/QuantumNous/new-api/logger"
	"github.com/QuantumNous/new-api/model"
	"gorm.io/gorm"
)

const (
	asyncStudioTaskTimeout       = 15 * time.Minute
	asyncStudioPersistTimeout    = 30 * time.Second
	staleLocalStudioTaskGraceSec = int64(300)
	maxClientTaskIDRunes         = 128
)

type activeStudioRun struct {
	userID int
	cancel context.CancelFunc
}

var (
	activeStudioRunsMu sync.RWMutex
	activeStudioRuns   = map[string]activeStudioRun{}
	activeStudioRunsWG sync.WaitGroup
)

func registerActiveStudioRun(taskID string, userID int, cancel context.CancelFunc) {
	if strings.TrimSpace(taskID) == "" || cancel == nil {
		return
	}
	activeStudioRunsMu.Lock()
	activeStudioRuns[taskID] = activeStudioRun{userID: userID, cancel: cancel}
	activeStudioRunsMu.Unlock()
}

func unregisterActiveStudioRun(taskID string) {
	if strings.TrimSpace(taskID) == "" {
		return
	}
	activeStudioRunsMu.Lock()
	delete(activeStudioRuns, taskID)
	activeStudioRunsMu.Unlock()
}

func cancelActiveStudioRun(taskID string, userID int) bool {
	if strings.TrimSpace(taskID) == "" {
		return false
	}
	activeStudioRunsMu.RLock()
	run, ok := activeStudioRuns[taskID]
	activeStudioRunsMu.RUnlock()
	if !ok || run.userID != userID {
		return false
	}
	run.cancel()
	return true
}

func hasActiveStudioRun(taskID string) bool {
	if strings.TrimSpace(taskID) == "" {
		return false
	}
	activeStudioRunsMu.RLock()
	_, ok := activeStudioRuns[taskID]
	activeStudioRunsMu.RUnlock()
	return ok
}

// WaitAllAsyncStudioRunsForTest blocks until all in-flight async studio goroutines exit.
func WaitAllAsyncStudioRunsForTest() {
	activeStudioRunsWG.Wait()
}

// resolveStudioTaskID derives a deterministic per-(user, category, client_task_id) primary key
// when clientTaskID is supplied, preventing duplicate billable tasks across double-clicks/retries
// with zero DB schema changes.
func resolveStudioTaskID(userID int, category, clientTaskID string) (string, bool) {
	trimmed := strings.TrimSpace(clientTaskID)
	if trimmed == "" {
		return newStudioTaskID(category), false
	}
	prefix := "stk"
	switch category {
	case "image":
		prefix = "simg"
	case "video":
		prefix = "svid"
	case "audio":
		prefix = "saud"
	}
	sum := sha256.Sum256([]byte(fmt.Sprintf("studio:%d:%s:%s", userID, category, trimmed)))
	return prefix + "_" + hex.EncodeToString(sum[:12]), true
}

func findExistingDeterministicStudioTask(ctx context.Context, db *gorm.DB, userID int, taskID string) (*StudioTaskDTO, bool, error) {
	var existing StudioTask
	err := db.WithContext(ctx).First(&existing, "id = ? AND user_id = ?", taskID, userID).Error
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, false, nil
		}
		return nil, false, err
	}
	if needsGatewayTaskSync(&existing) {
		_ = SyncStudioTask(ctx, db, &existing)
	} else {
		reconcileStaleLocalStudioTask(ctx, db, &existing)
	}
	dto := toStudioTaskDTO(&existing)
	return &dto, true, nil
}

// createOrReplayQueuedStudioTask atomically inserts a queued StudioTask row, or replays the
// existing owned task when deterministic idempotency collides (e.g. concurrent double-click).
func createOrReplayQueuedStudioTask(
	ctx context.Context,
	db *gorm.DB,
	row *StudioTask,
	params map[string]any,
	refs []StudioRefAsset,
	deterministic bool,
) (*StudioTaskDTO, bool, error) {
	if deterministic {
		if existing, found, err := findExistingDeterministicStudioTask(ctx, db, row.UserID, row.ID); err != nil {
			return nil, false, err
		} else if found {
			return existing, false, nil
		}
	}

	now := time.Now().Unix()
	if row.CreatedAt == 0 {
		row.CreatedAt = now
	}
	if row.UpdatedAt == 0 {
		row.UpdatedAt = now
	}

	if err := persistStudioTask(ctx, db, row, params, refs, nil); err != nil {
		if deterministic {
			if existing, found, lookupErr := findExistingDeterministicStudioTask(ctx, db, row.UserID, row.ID); lookupErr == nil && found {
				return existing, false, nil
			}
		}
		return nil, false, err
	}
	dto := toStudioTaskDTO(row)
	return &dto, true, nil
}

type asyncStudioPostConfig struct {
	DefaultProtocol      string
	DefaultSuccessStatus string
	IsSmartVideo         bool
	SmartCapSec          int
	ActivationCharged    int64
	SkipRouting          bool
}

type asyncStudioExecFunc func(runCtx context.Context, routing *workspace.ResolvedUserRouting) (*StudioExecutionResult, error)

// launchAsyncStudioTask registers the task run synchronously BEFORE returning so immediate
// cancellation works without races, then executes routing + upstream relay in a detached goroutine.
func launchAsyncStudioTask(
	db *gorm.DB,
	task SnapshotStudioTask,
	cfg asyncStudioPostConfig,
	execFn asyncStudioExecFunc,
) {
	runCtx, cancel := context.WithTimeout(context.Background(), asyncStudioTaskTimeout)
	registerActiveStudioRun(task.ID, task.UserID, cancel)
	activeStudioRunsWG.Add(1)

	go func() {
		defer activeStudioRunsWG.Done()
		defer unregisterActiveStudioRun(task.ID)
		defer cancel()
		defer func() {
			if r := recover(); r != nil {
				errMsg := fmt.Sprintf("studio task execution panicked: %v", r)
				logger.LogError(runCtx, common.LogText("async studio task panic: task=%s user=%d model=%s err=%v", task.ID, task.UserID, task.ModelName, r))
				saveCtx, saveCancel := context.WithTimeout(context.Background(), asyncStudioPersistTimeout)
				defer saveCancel()
				now := time.Now().Unix()
				_ = db.WithContext(saveCtx).Model(&StudioTask{}).
					Where("id = ? AND user_id = ? AND status IN ?", task.ID, task.UserID, []string{TaskStatusQueued, TaskStatusRunning}).
					Updates(map[string]any{
						"status":         TaskStatusFailed,
						"progress":       100,
						"upstream_error": errMsg,
						"finished_at":    now,
						"updated_at":     now,
					}).Error
			}
		}()

		if runCtx.Err() != nil {
			return
		}

		// Conditionally claim queued -> running. If already cancelled/deleted before starting,
		// abort immediately with ZERO upstream cost.
		claimRes := db.WithContext(runCtx).Model(&StudioTask{}).
			Where("id = ? AND user_id = ? AND status = ?", task.ID, task.UserID, TaskStatusQueued).
			Updates(map[string]any{
				"status":     TaskStatusRunning,
				"progress":   10,
				"updated_at": time.Now().Unix(),
			})
		if claimRes.Error != nil {
			logger.LogWarn(runCtx, common.LogText("claim async studio task failed: task=%s err=%v", task.ID, claimRes.Error))
			return
		}
		if claimRes.RowsAffected == 0 {
			return
		}

		var routing *workspace.ResolvedUserRouting
		if !cfg.SkipRouting {
			var rErr error
			routing, rErr = workspace.ResolveUserModelRouting(runCtx, db, task.UserID, task.ModelName)
			if runCtx.Err() != nil {
				persistAsyncStudioFailure(db, task, cfg, nil, runCtx.Err())
				return
			}
			if rErr != nil {
				persistAsyncStudioFailure(db, task, cfg, nil, rErr)
				return
			}
		}

		if runCtx.Err() != nil {
			persistAsyncStudioFailure(db, task, cfg, nil, runCtx.Err())
			return
		}

		execRes, execErr := execFn(runCtx, routing)
		finalizeAsyncStudioOutcome(db, task, cfg, routing, execRes, execErr)
	}()
}

// SnapshotStudioTask captures the immutable fields needed by the background goroutine
// without sharing mutable pointers across HTTP and background execution.
type SnapshotStudioTask struct {
	ID                  string
	UserID              int
	Category            string
	ModelName           string
	Protocol            string
	SmartDuration       bool
	SmartDurationMaxSec int
}

func persistAsyncStudioFailure(
	db *gorm.DB,
	task SnapshotStudioTask,
	cfg asyncStudioPostConfig,
	execRes *StudioExecutionResult,
	execErr error,
) {
	saveCtx, saveCancel := context.WithTimeout(context.Background(), asyncStudioPersistTimeout)
	defer saveCancel()

	now := time.Now().Unix()
	errText := "Studio execution failed"
	if execErr != nil && strings.TrimSpace(execErr.Error()) != "" {
		errText = strings.TrimSpace(execErr.Error())
	}

	proto := firstNonEmpty(task.Protocol, cfg.DefaultProtocol)
	var (
		gatewayTaskID string
		channelID     int
		channelName   string
		preDeducted   int64
		gatewayBilled bool
	)
	if execRes != nil {
		proto = firstNonEmpty(execRes.Protocol, proto)
		gatewayTaskID = strings.TrimSpace(execRes.GatewayTaskID)
		channelID = execRes.ChannelID
		channelName = execRes.ChannelName
		preDeducted = execRes.PreDeductedQuota
		gatewayBilled = execRes.GatewayBilled
	}

	updates := map[string]any{
		"status":         TaskStatusFailed,
		"progress":       100,
		"upstream_error": errText,
		"finished_at":    now,
		"updated_at":     now,
		"protocol":       proto,
	}
	if gatewayTaskID != "" {
		updates["gateway_task_id"] = gatewayTaskID
	}
	if channelID != 0 {
		updates["channel_id"] = channelID
	}
	if channelName != "" {
		updates["channel_name"] = channelName
	}
	if preDeducted > 0 {
		updates["pre_deducted_quota"] = preDeducted
	}

	res := db.WithContext(saveCtx).Model(&StudioTask{}).
		Where("id = ? AND user_id = ? AND status IN ?", task.ID, task.UserID, []string{TaskStatusQueued, TaskStatusRunning}).
		Updates(updates)

	if res.Error != nil {
		logger.LogWarn(saveCtx, common.LogText("persist async studio failure failed: task=%s err=%v", task.ID, res.Error))
		return
	}

	if res.RowsAffected == 0 {
		// Task was already cancelled or deleted while upstream failed.
		if gatewayTaskID != "" {
			reconcileLateCancelledGatewayTask(saveCtx, db, task, proto, gatewayTaskID, channelID, channelName, preDeducted, now)
		} else if preDeducted > 0 && !gatewayBilled {
			refundUnpersistedLocalQuota(saveCtx, db, task, preDeducted, errText)
		}
		return
	}

	if preDeducted > 0 && !gatewayBilled {
		var updated StudioTask
		if err := db.WithContext(saveCtx).First(&updated, "id = ? AND user_id = ?", task.ID, task.UserID).Error; err == nil {
			_, _ = RefundStudioTaskQuota(saveCtx, db, &updated, errText)
		}
	}
}

func finalizeAsyncStudioOutcome(
	db *gorm.DB,
	task SnapshotStudioTask,
	cfg asyncStudioPostConfig,
	routing *workspace.ResolvedUserRouting,
	execRes *StudioExecutionResult,
	execErr error,
) {
	if execErr != nil {
		persistAsyncStudioFailure(db, task, cfg, execRes, execErr)
		return
	}

	saveCtx, saveCancel := context.WithTimeout(context.Background(), asyncStudioPersistTimeout)
	defer saveCancel()
	now := time.Now().Unix()

	proto := firstNonEmpty(task.Protocol, cfg.DefaultProtocol)
	status := firstNonEmpty(cfg.DefaultSuccessStatus, TaskStatusQueued)
	progress := 5
	var (
		gatewayTaskID     string
		channelID         int
		channelName       string
		preDeducted       int64
		settledQuota      int64
		upstreamError     string
		gatewayBilled     bool
		actualDurationSec int
		outputs           []StudioTaskOutput
	)
	if execRes != nil {
		gatewayTaskID = strings.TrimSpace(execRes.GatewayTaskID)
		proto = firstNonEmpty(execRes.Protocol, proto)
		status = firstNonEmpty(execRes.Status, status)
		progress = execRes.Progress
		channelID = execRes.ChannelID
		channelName = execRes.ChannelName
		preDeducted = execRes.PreDeductedQuota
		settledQuota = execRes.SettledQuota
		upstreamError = execRes.UpstreamError
		gatewayBilled = execRes.GatewayBilled
		actualDurationSec = execRes.ActualDurationSec
		outputs = execRes.Outputs
	}
	if cfg.ActivationCharged > 0 && status == TaskStatusSucceeded {
		settledQuota += cfg.ActivationCharged
	}
	if status == TaskStatusSucceeded || status == TaskStatusFailed {
		if progress < 100 {
			progress = 100
		}
	}

	// Single authoritative Smart Duration pre-deduct invariant for non-gateway-billed video executors:
	// verify task is still active (and outcome is not failed/cancelled) before charging wallet quota.
	if cfg.IsSmartVideo && !gatewayBilled && preDeducted == 0 && status != TaskStatusFailed && status != TaskStatusCancelled {
		var current StudioTask
		if err := db.WithContext(saveCtx).First(&current, "id = ? AND user_id = ?", task.ID, task.UserID).Error; err != nil {
			return
		}
		if current.Status != TaskStatusQueued && current.Status != TaskStatusRunning {
			return
		}
		usingGroup := "default"
		if routing != nil && len(routing.OrderedCandidateGroups) > 0 {
			usingGroup = routing.OrderedCandidateGroups[0]
		}
		unitPerSec, groupRatio := ResolveServerSmartDurationUnitQuota(task.ModelName, usingGroup)
		if unitPerSec > 0 && groupRatio > 0 {
			pre, preErr := ComputeSmartDurationPreDeduct(unitPerSec, groupRatio, cfg.SmartCapSec)
			if preErr != nil {
				persistAsyncStudioFailure(db, task, cfg, execRes, preErr)
				return
			}
			if pre.PreDeductedQuota > 0 {
				if chargeErr := ChargeUserWalletQuota(saveCtx, db, task.UserID, pre.PreDeductedQuota, task.ModelName, "smart_duration_pre_deduct", pre.Clamp); chargeErr != nil {
					persistAsyncStudioFailure(db, task, cfg, execRes, chargeErr)
					return
				}
				preDeducted = pre.PreDeductedQuota
			}
		}
	}

	if outputs == nil {
		outputs = []StudioTaskOutput{}
	}
	outputsJSON := "[]"
	if encoded, err := common.Marshal(outputs); err == nil {
		outputsJSON = string(encoded)
	}

	updates := map[string]any{
		"gateway_task_id":    gatewayTaskID,
		"protocol":           proto,
		"status":             status,
		"progress":           progress,
		"channel_id":         channelID,
		"channel_name":       channelName,
		"pre_deducted_quota": preDeducted,
		"settled_quota":      settledQuota,
		"upstream_error":     upstreamError,
		"outputs_json":       outputsJSON,
		"updated_at":         now,
	}
	if status == TaskStatusSucceeded || status == TaskStatusFailed {
		updates["finished_at"] = now
	}

	res := db.WithContext(saveCtx).Model(&StudioTask{}).
		Where("id = ? AND user_id = ? AND status IN ?", task.ID, task.UserID, []string{TaskStatusQueued, TaskStatusRunning}).
		Updates(updates)
	if res.Error != nil {
		logger.LogWarn(saveCtx, common.LogText("finalize async studio task failed: task=%s err=%v", task.ID, res.Error))
		return
	}

	if res.RowsAffected == 0 {
		// Task was cancelled or deleted while the upstream request was in flight!
		// If gateway already created an async Task/Midjourney row, cancel and refund it immediately
		// so reserved gateway quota is NEVER leaked.
		if gatewayTaskID != "" {
			reconcileLateCancelledGatewayTask(saveCtx, db, task, proto, gatewayTaskID, channelID, channelName, preDeducted, now)
		} else if !gatewayBilled && preDeducted > 0 {
			refundUnpersistedLocalQuota(saveCtx, db, task, preDeducted, "Cancelled by user")
		}
		return
	}

	// If executor returned immediate completion with actual duration on Smart Duration (-1),
	// settle once (matching synchronous SubmitVideoGeneration).
	if cfg.IsSmartVideo && status == TaskStatusSucceeded && actualDurationSec > 0 && preDeducted > 0 {
		alreadyAdjustedByGateway := gatewayBilled && settledQuota > 0 && settledQuota < preDeducted
		if !alreadyAdjustedByGateway {
			var persisted StudioTask
			if err := db.WithContext(saveCtx).First(&persisted, "id = ? AND user_id = ?", task.ID, task.UserID).Error; err == nil {
				if gatewayTaskID != "" {
					if finalized, settledQ, refundedQ := finalizeGatewaySmartDuration(saveCtx, db, &persisted, actualDurationSec); finalized {
						settleUpdates := map[string]any{
							"actual_duration_sec": actualDurationSec,
							"settled_quota":       settledQ,
							"refunded_quota":      refundedQ,
							"updated_at":          time.Now().Unix(),
						}
						if refundedQ > 0 {
							settleUpdates["refund_status"] = RefundStatusPartialRefunded
						}
						_ = db.WithContext(saveCtx).Model(&StudioTask{}).
							Where("id = ? AND user_id = ? AND actual_duration_sec = 0", persisted.ID, persisted.UserID).
							Updates(settleUpdates).Error
					}
				} else if cfg.SmartCapSec > 0 {
					unitPerSec := float64(preDeducted) / float64(cfg.SmartCapSec)
					_, _ = SettleSmartDurationTask(saveCtx, db, &persisted, actualDurationSec, unitPerSec, 1.0)
				}
			}
		}
	}
}

func refundUnpersistedLocalQuota(
	ctx context.Context,
	db *gorm.DB,
	task SnapshotStudioTask,
	preDeducted int64,
	reason string,
) {
	if db == nil || preDeducted <= 0 {
		return
	}
	var latest StudioTask
	err := db.WithContext(ctx).First(&latest, "id = ? AND user_id = ?", task.ID, task.UserID).Error
	if err == nil {
		if latest.PreDeductedQuota == 0 {
			_ = db.WithContext(ctx).Model(&StudioTask{}).
				Where("id = ? AND user_id = ?", task.ID, task.UserID).
				Update("pre_deducted_quota", preDeducted).Error
			latest.PreDeductedQuota = preDeducted
		}
		_, _ = RefundStudioTaskQuota(ctx, db, &latest, reason)
		return
	}
	if !errors.Is(err, gorm.ErrRecordNotFound) {
		return
	}
	// Task row was hard-deleted while in flight after local wallet quota was already deducted.
	refundAmt := preDeducted
	if refundAmt > int64(common.MaxQuota) {
		refundAmt = int64(common.MaxQuota)
	}
	if txErr := db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		return mutateUserQuotaTx(ctx, tx, task.UserID, int(refundAmt))
	}); txErr == nil {
		invalidateStudioUserQuotaCache(db, task.UserID)
		recordStudioBillingLog(ctx, db, task.UserID, model.LogTypeRefund, task.ModelName, int(refundAmt), "studio_deleted_task_refund", nil, map[string]any{
			"studio_task_id": task.ID,
			"reason":         strings.TrimSpace(reason),
		})
	}
}

func reconcileLateCancelledGatewayTask(
	ctx context.Context,
	db *gorm.DB,
	task SnapshotStudioTask,
	protocol, gatewayTaskID string,
	channelID int,
	channelName string,
	preDeducted int64,
	now int64,
) {
	if strings.TrimSpace(gatewayTaskID) == "" {
		return
	}
	target := &StudioTask{
		ID:               task.ID,
		UserID:           task.UserID,
		Category:         task.Category,
		ModelName:        task.ModelName,
		GatewayTaskID:    gatewayTaskID,
		Protocol:         protocol,
		Status:           TaskStatusCancelled,
		ChannelID:        channelID,
		ChannelName:      channelName,
		PreDeductedQuota: preDeducted,
		RefundStatus:     RefundStatusNone,
	}
	var existing StudioTask
	hasRow := db.WithContext(ctx).First(&existing, "id = ? AND user_id = ?", task.ID, task.UserID).Error == nil
	if hasRow {
		if existing.Status != TaskStatusCancelled {
			return
		}
		target = &existing
		target.GatewayTaskID = gatewayTaskID
		target.Protocol = firstNonEmpty(protocol, existing.Protocol)
		if target.PreDeductedQuota == 0 {
			target.PreDeductedQuota = preDeducted
		}
	}

	alreadyCompleted, refunded, refundedAmt, _ := cancelGatewayTaskRowAndRefund(ctx, db, target, now)
	if !hasRow {
		return
	}

	patch := map[string]any{
		"gateway_task_id":    gatewayTaskID,
		"protocol":           target.Protocol,
		"channel_id":         channelID,
		"channel_name":       channelName,
		"pre_deducted_quota": target.PreDeductedQuota,
		"updated_at":         now,
	}
	if alreadyCompleted {
		// Upstream already completed before cancel took effect; preserve cancelled visibility without claiming refund.
		_ = db.WithContext(ctx).Model(&StudioTask{}).Where("id = ? AND user_id = ?", task.ID, task.UserID).Updates(patch).Error
		return
	}
	emitNotice := false
	if refunded {
		if target.PreDeductedQuota > refundedAmt {
			refundedAmt = target.PreDeductedQuota
		}
		patch["refund_status"] = RefundStatusRefunded
		patch["refunded_quota"] = refundedAmt
		patch["settled_quota"] = 0
		emitNotice = refundedAmt > 0 && target.RefundStatus != RefundStatusRefunded
	} else if target.PreDeductedQuota > 0 && target.RefundStatus == RefundStatusNone {
		patch["refund_status"] = RefundStatusPending
	}
	res := db.WithContext(ctx).Model(&StudioTask{}).
		Where("id = ? AND user_id = ? AND status = ?", task.ID, task.UserID, TaskStatusCancelled).
		Updates(patch)
	if res.Error == nil && res.RowsAffected > 0 && emitNotice {
		_, _ = workspace.SendSiteMessage(
			db.WithContext(ctx),
			task.UserID,
			"task",
			"任务取消额度已退回",
			fmt.Sprintf("任务 %s（%s）已取消，预扣额度 %d 已退回您的账户。", task.ID, task.ModelName, refundedAmt),
			0,
		)
	}
}

// reconcileStaleLocalStudioTask recovers local in-flight tasks orphaned by an unexpected process restart
// after a generous grace window (so blue-green cutovers / sibling instances are never falsely failed).
func reconcileStaleLocalStudioTask(ctx context.Context, db *gorm.DB, row *StudioTask) {
	if db == nil || row == nil || strings.TrimSpace(row.GatewayTaskID) != "" {
		return
	}
	if row.Status != TaskStatusQueued && row.Status != TaskStatusRunning {
		return
	}
	if hasActiveStudioRun(row.ID) {
		return
	}
	now := time.Now().Unix()
	anchor := row.UpdatedAt
	if anchor == 0 {
		anchor = row.CreatedAt
	}
	if anchor == 0 || now-anchor < staleLocalStudioTaskGraceSec {
		return
	}

	cutoff := now - staleLocalStudioTaskGraceSec
	errMsg := "Task interrupted before completion"
	res := db.WithContext(ctx).Model(&StudioTask{}).
		Where("id = ? AND user_id = ? AND gateway_task_id = '' AND status IN ? AND updated_at <= ?",
			row.ID, row.UserID, []string{TaskStatusQueued, TaskStatusRunning}, cutoff).
		Updates(map[string]any{
			"status":         TaskStatusFailed,
			"progress":       100,
			"upstream_error": errMsg,
			"finished_at":    now,
			"updated_at":     now,
		})
	if res.Error != nil || res.RowsAffected == 0 {
		return
	}
	row.Status = TaskStatusFailed
	row.Progress = 100
	row.UpstreamError = errMsg
	row.FinishedAt = now
	row.UpdatedAt = now
	if row.PreDeductedQuota > 0 && row.RefundStatus == RefundStatusNone {
		_, _ = RefundStudioTaskQuota(ctx, db, row, errMsg)
	}
}
