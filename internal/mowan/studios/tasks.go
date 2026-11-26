package studios

import (
	"context"
	"encoding/base64"
	"errors"
	"fmt"
	"net/http"
	"path/filepath"
	"slices"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/internal/mowan/workspace"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

// StudioTaskDTO is the API response payload for mowan_studio_tasks with parsed JSON fields
// enabling 100% lossless Re-Edit backfill on the frontend (A12).
type StudioTaskDTO struct {
	ID                  string             `json:"id"`
	UserID              int                `json:"user_id"`
	Category            string             `json:"category"`
	ModelName           string             `json:"model_name"`
	GatewayTaskID       string             `json:"gateway_task_id"`
	Protocol            string             `json:"protocol"`
	Status              string             `json:"status"`
	Prompt              string             `json:"prompt"`
	Params              map[string]any     `json:"params"`
	Outputs             []StudioTaskOutput `json:"outputs"`
	ReferenceAssets     []StudioRefAsset   `json:"reference_assets"`
	ChannelID           int                `json:"channel_id"`
	ChannelName         string             `json:"channel_name"`
	PreDeductedQuota    int64              `json:"pre_deducted_quota"`
	SettledQuota        int64              `json:"settled_quota"`
	RefundedQuota       int64              `json:"refunded_quota"`
	RefundStatus        string             `json:"refund_status"`
	SmartDuration       bool               `json:"smart_duration"`
	SmartDurationMaxSec int                `json:"smart_duration_max_sec"`
	ActualDurationSec   int                `json:"actual_duration_sec"`
	UpstreamError       string             `json:"upstream_error"`
	Progress            int                `json:"progress"`
	CreatedAt           int64              `json:"created_at"`
	UpdatedAt           int64              `json:"updated_at"`
	FinishedAt          int64              `json:"finished_at"`
}

func toStudioTaskDTO(row *StudioTask) StudioTaskDTO {
	dto := StudioTaskDTO{
		ID:                  row.ID,
		UserID:              row.UserID,
		Category:            row.Category,
		ModelName:           row.ModelName,
		GatewayTaskID:       row.GatewayTaskID,
		Protocol:            row.Protocol,
		Status:              row.Status,
		Prompt:              row.Prompt,
		Params:              map[string]any{},
		Outputs:             []StudioTaskOutput{},
		ReferenceAssets:     []StudioRefAsset{},
		ChannelID:           row.ChannelID,
		ChannelName:         row.ChannelName,
		PreDeductedQuota:    row.PreDeductedQuota,
		SettledQuota:        row.SettledQuota,
		RefundedQuota:       row.RefundedQuota,
		RefundStatus:        row.RefundStatus,
		SmartDuration:       row.SmartDuration,
		SmartDurationMaxSec: row.SmartDurationMaxSec,
		ActualDurationSec:   row.ActualDurationSec,
		UpstreamError:       row.UpstreamError,
		Progress:            row.Progress,
		CreatedAt:           row.CreatedAt,
		UpdatedAt:           row.UpdatedAt,
		FinishedAt:          row.FinishedAt,
	}
	if strings.TrimSpace(row.ParamsJSON) != "" {
		_ = common.UnmarshalJsonStr(row.ParamsJSON, &dto.Params)
	}
	if strings.TrimSpace(row.OutputsJSON) != "" {
		_ = common.UnmarshalJsonStr(row.OutputsJSON, &dto.Outputs)
	}
	if strings.TrimSpace(row.ReferenceAssetsJSON) != "" {
		_ = common.UnmarshalJsonStr(row.ReferenceAssetsJSON, &dto.ReferenceAssets)
	}
	if dto.Params == nil {
		dto.Params = map[string]any{}
	}
	if dto.Outputs == nil {
		dto.Outputs = []StudioTaskOutput{}
	}
	if dto.ReferenceAssets == nil {
		dto.ReferenceAssets = []StudioRefAsset{}
	}
	return dto
}

// TaskListQuery captures all static and dynamic category filters for GET /studios/tasks (A12).
type TaskListQuery struct {
	Scope       string // current | all
	ModelName   string
	Category    string // image | video | audio | ""
	Q           string
	Date        string // YYYY-MM-DD
	DateFrom    string
	DateTo      string
	DateRange   string // all | today | 7d | 30d
	Status      string // all | queued | running | succeeded | failed | cancelled
	Sort        string // newest | oldest
	Mode        string
	RefMode     string
	Duration    string
	AspectRatio string
	Resolution  string
	WebSearch   string // on | off | ""
	SampleRate  string
	Bitrate     string
	VoiceGender string
	Limit       int
}

func newStudioTaskID(category string) string {
	prefix := "stk"
	switch category {
	case "image":
		prefix = "simg"
	case "video":
		prefix = "svid"
	case "audio":
		prefix = "saud"
	}
	return prefix + "_" + strings.ReplaceAll(common.GetUUID(), "-", "")[:18]
}

func persistStudioTask(ctx context.Context, db *gorm.DB, row *StudioTask, params map[string]any, refs []StudioRefAsset, outputs []StudioTaskOutput) error {
	if params == nil {
		params = map[string]any{}
	}
	if refs == nil {
		refs = []StudioRefAsset{}
	}
	if outputs == nil {
		outputs = []StudioTaskOutput{}
	}
	if raw, err := common.Marshal(params); err == nil {
		row.ParamsJSON = string(raw)
	}
	if raw, err := common.Marshal(refs); err == nil {
		row.ReferenceAssetsJSON = string(raw)
	}
	if raw, err := common.Marshal(outputs); err == nil {
		row.OutputsJSON = string(raw)
	}
	return db.WithContext(ctx).Create(row).Error
}

// SyncStudioTask refreshes an unfinished task's live status/outputs/refund from the gateway
// Task/Midjourney tables, triggers Smart Duration settlement on success, and sends a site message on failure/refund.
func SyncStudioTask(ctx context.Context, db *gorm.DB, row *StudioTask) error {
	if db == nil || row == nil {
		return nil
	}
	if row.Status != TaskStatusQueued && row.Status != TaskStatusRunning {
		return nil
	}
	if strings.TrimSpace(row.GatewayTaskID) == "" {
		return nil
	}
	syncFn := getExecutors().TaskSync
	if syncFn == nil {
		return nil
	}
	synced, err := syncFn(ctx, row.UserID, row.Protocol, row.GatewayTaskID)
	if err != nil || synced == nil || !synced.Found {
		return err
	}

	changed := false
	updates := map[string]any{}
	if synced.Status != "" && synced.Status != row.Status {
		row.Status = synced.Status
		updates["status"] = synced.Status
		changed = true
	}
	if synced.Progress > row.Progress {
		row.Progress = min(100, synced.Progress)
		updates["progress"] = row.Progress
		changed = true
	}
	if len(synced.Outputs) > 0 {
		if encoded, mErr := common.Marshal(synced.Outputs); mErr == nil {
			row.OutputsJSON = string(encoded)
			updates["outputs_json"] = row.OutputsJSON
			changed = true
		}
	}
	if synced.UpstreamError != "" && synced.UpstreamError != row.UpstreamError {
		row.UpstreamError = synced.UpstreamError
		updates["upstream_error"] = synced.UpstreamError
		changed = true
	}
	if synced.Status == TaskStatusSucceeded || synced.Status == TaskStatusFailed {
		now := time.Now().Unix()
		row.FinishedAt = now
		row.Progress = 100
		updates["finished_at"] = now
		updates["progress"] = 100
		changed = true
	}
	if synced.GatewayRefunded && row.RefundStatus == RefundStatusNone {
		row.RefundStatus = RefundStatusRefunded
		if synced.RefundedQuota > 0 {
			row.RefundedQuota = synced.RefundedQuota
		} else {
			row.RefundedQuota = row.PreDeductedQuota
		}
		row.SettledQuota = 0
		updates["refund_status"] = row.RefundStatus
		updates["refunded_quota"] = row.RefundedQuota
		updates["settled_quota"] = 0
		changed = true
		_, _ = workspace.SendSiteMessage(
			db.WithContext(ctx),
			row.UserID,
			"task",
			"任务失败额度已退回",
			fmt.Sprintf("任务 %s（%s）上游执行失败：%s。已退回额度 %d。",
				row.ID, row.ModelName, firstNonEmpty(row.UpstreamError, "上游任务异常"), row.RefundedQuota),
			0,
		)
	} else if synced.Status == TaskStatusFailed && row.PreDeductedQuota > 0 && row.RefundStatus == RefundStatusNone {
		// Task failed without gateway refund yet -> trigger safe idempotent refund.
		_, _ = RefundStudioTaskQuota(ctx, db, row, row.UpstreamError)
	}

	if synced.Status == TaskStatusSucceeded {
		if row.SmartDuration && synced.ActualDurationSec > 0 && row.ActualDurationSec == 0 {
			// If gateway task polling already reduced task.Quota below pre_deducted_quota,
			// mirror that settlement without issuing a duplicate wallet credit.
			if synced.SettledQuota > 0 && row.PreDeductedQuota > 0 && synced.SettledQuota < row.PreDeductedQuota {
				row.ActualDurationSec = synced.ActualDurationSec
				row.SettledQuota = synced.SettledQuota
				row.RefundedQuota = row.PreDeductedQuota - synced.SettledQuota
				row.RefundStatus = RefundStatusPartialRefunded
				updates["actual_duration_sec"] = row.ActualDurationSec
				updates["settled_quota"] = row.SettledQuota
				updates["refunded_quota"] = row.RefundedQuota
				updates["refund_status"] = row.RefundStatus
				changed = true
				_, _ = workspace.SendSiteMessage(
					db.WithContext(ctx),
					row.UserID,
					"task",
					"视频智能时长差额已退回",
					fmt.Sprintf("任务 %s（%s）按上限 %ds 预扣，实际出片 %ds，已自动退回差额额度 %d。",
						row.ID, row.ModelName, row.SmartDurationMaxSec, row.ActualDurationSec, row.RefundedQuota),
					0,
				)
			} else {
				unitPerSec := 0.0
				if row.SmartDurationMaxSec > 0 && row.PreDeductedQuota > 0 {
					unitPerSec = float64(row.PreDeductedQuota) / float64(row.SmartDurationMaxSec)
				}
				_, _ = SettleSmartDurationTask(ctx, db, row, synced.ActualDurationSec, unitPerSec, 1.0)
			}
		} else if synced.SettledQuota > 0 && row.SettledQuota != synced.SettledQuota {
			row.SettledQuota = synced.SettledQuota
			updates["settled_quota"] = synced.SettledQuota
			if row.PreDeductedQuota > synced.SettledQuota && row.RefundStatus == RefundStatusNone {
				row.RefundedQuota = row.PreDeductedQuota - synced.SettledQuota
				row.RefundStatus = RefundStatusPartialRefunded
				updates["refunded_quota"] = row.RefundedQuota
				updates["refund_status"] = row.RefundStatus
			}
			changed = true
		}
	}

	if changed && len(updates) > 0 {
		updates["updated_at"] = time.Now().Unix()
		return db.WithContext(ctx).Model(&StudioTask{}).Where("id = ? AND user_id = ?", row.ID, row.UserID).Updates(updates).Error
	}
	return nil
}

func paramString(params map[string]any, keys ...string) string {
	for _, k := range keys {
		if raw, ok := params[k]; ok && raw != nil {
			s := strings.TrimSpace(fmt.Sprint(raw))
			if s != "" && s != "<nil>" {
				return s
			}
		}
	}
	return ""
}

func matchesDynamicTaskFilters(dto StudioTaskDTO, q TaskListQuery) bool {
	if q.Mode != "" && q.Mode != "all" {
		m := paramString(dto.Params, "mode", "flow")
		if !strings.EqualFold(m, q.Mode) {
			return false
		}
	}
	if q.RefMode != "" && q.RefMode != "all" {
		switch strings.ToLower(q.RefMode) {
		case "reference", "with_ref":
			if len(dto.ReferenceAssets) == 0 {
				return false
			}
		case "none", "text_only":
			if len(dto.ReferenceAssets) > 0 {
				return false
			}
		default:
			matched := false
			for _, ref := range dto.ReferenceAssets {
				if strings.EqualFold(ref.Slot, q.RefMode) || strings.EqualFold(ref.Kind, q.RefMode) {
					matched = true
					break
				}
			}
			if !matched && !strings.EqualFold(paramString(dto.Params, "ref_mode", "flow"), q.RefMode) {
				return false
			}
		}
	}
	if q.Duration != "" && q.Duration != "all" {
		dur := paramString(dto.Params, "duration", "duration_sec")
		if q.Duration == "-1" || strings.EqualFold(q.Duration, "smart") {
			if !dto.SmartDuration && dur != "-1" {
				return false
			}
		} else if !strings.EqualFold(strings.TrimSuffix(dur, "s"), strings.TrimSuffix(q.Duration, "s")) {
			return false
		}
	}
	if q.AspectRatio != "" && q.AspectRatio != "all" {
		ar := paramString(dto.Params, "aspect_ratio", "ratio", "aspect")
		if !strings.EqualFold(ar, q.AspectRatio) {
			return false
		}
	}
	if q.Resolution != "" && q.Resolution != "all" {
		res := paramString(dto.Params, "resolution")
		if !strings.EqualFold(res, q.Resolution) {
			return false
		}
	}
	if q.WebSearch != "" && q.WebSearch != "all" {
		wsRaw, hasWS := dto.Params["web_search"]
		wsBool := false
		if hasWS {
			switch v := wsRaw.(type) {
			case bool:
				wsBool = v
			case string:
				wsBool = strings.EqualFold(v, "true") || strings.EqualFold(v, "on") || v == "1"
			}
		}
		if (q.WebSearch == "on" || q.WebSearch == "true") && !wsBool {
			return false
		}
		if (q.WebSearch == "off" || q.WebSearch == "false") && wsBool {
			return false
		}
	}
	if q.SampleRate != "" && q.SampleRate != "all" {
		if !strings.EqualFold(paramString(dto.Params, "sample_rate"), q.SampleRate) {
			return false
		}
	}
	if q.Bitrate != "" && q.Bitrate != "all" {
		if !strings.EqualFold(paramString(dto.Params, "bitrate"), q.Bitrate) {
			return false
		}
	}
	if q.VoiceGender != "" && q.VoiceGender != "all" {
		if !strings.EqualFold(paramString(dto.Params, "voice_gender", "gender"), q.VoiceGender) {
			return false
		}
	}
	return true
}

// ListStudioTasks queries user-owned tasks with live gateway sync and rich static + dynamic filters.
func ListStudioTasks(ctx context.Context, db *gorm.DB, userID int, q TaskListQuery) ([]StudioTaskDTO, error) {
	if db == nil {
		return nil, errors.New("studios database unavailable")
	}
	tx := db.WithContext(ctx).Model(&StudioTask{}).Where("user_id = ?", userID)
	if q.Scope == "current" && strings.TrimSpace(q.ModelName) != "" {
		tx = tx.Where("model_name = ?", strings.TrimSpace(q.ModelName))
	}
	if slices.Contains([]string{"image", "video", "audio"}, strings.TrimSpace(q.Category)) {
		tx = tx.Where("category = ?", strings.TrimSpace(q.Category))
	}
	if st := strings.TrimSpace(strings.ToLower(q.Status)); st != "" && st != "all" {
		if st == "active" {
			tx = tx.Where("status IN ?", []string{TaskStatusQueued, TaskStatusRunning})
		} else {
			tx = tx.Where("status = ?", st)
		}
	}
	if kw := strings.TrimSpace(q.Q); kw != "" {
		like := "%" + strings.ToLower(kw) + "%"
		tx = tx.Where("LOWER(prompt) LIKE ? OR LOWER(model_name) LIKE ?", like, like)
	}

	now := time.Now()
	switch strings.TrimSpace(strings.ToLower(q.DateRange)) {
	case "today":
		start := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, now.Location()).Unix()
		tx = tx.Where("created_at >= ?", start)
	case "7d":
		tx = tx.Where("created_at >= ?", now.Add(-7*24*time.Hour).Unix())
	case "30d":
		tx = tx.Where("created_at >= ?", now.Add(-30*24*time.Hour).Unix())
	}
	if dateStr := strings.TrimSpace(q.Date); dateStr != "" {
		if day, err := time.ParseInLocation("2006-01-02", dateStr, now.Location()); err == nil {
			tx = tx.Where("created_at >= ? AND created_at < ?", day.Unix(), day.Add(24*time.Hour).Unix())
		}
	}
	if df := strings.TrimSpace(q.DateFrom); df != "" {
		if day, err := time.ParseInLocation("2006-01-02", df, now.Location()); err == nil {
			tx = tx.Where("created_at >= ?", day.Unix())
		}
	}
	if dt := strings.TrimSpace(q.DateTo); dt != "" {
		if day, err := time.ParseInLocation("2006-01-02", dt, now.Location()); err == nil {
			tx = tx.Where("created_at < ?", day.Add(24*time.Hour).Unix())
		}
	}

	order := "created_at desc, id desc"
	if strings.EqualFold(strings.TrimSpace(q.Sort), "oldest") || strings.EqualFold(strings.TrimSpace(q.Sort), "old") {
		order = "created_at asc, id asc"
	}
	limit := q.Limit
	if limit <= 0 || limit > 200 {
		limit = 100
	}

	var rows []StudioTask
	if err := tx.Order(order).Limit(limit).Find(&rows).Error; err != nil {
		return nil, err
	}

	out := make([]StudioTaskDTO, 0, len(rows))
	for i := range rows {
		if rows[i].Status == TaskStatusQueued || rows[i].Status == TaskStatusRunning {
			_ = SyncStudioTask(ctx, db, &rows[i])
		}
		dto := toStudioTaskDTO(&rows[i])
		if matchesDynamicTaskFilters(dto, q) {
			out = append(out, dto)
		}
	}
	return out, nil
}

// CancelStudioTask atomically cancels a queued or running task owned by userID inside ONE DB transaction,
// verifying & transitioning any linked gateway model.Task / model.Midjourney so completed or already-refunded
// gateway tasks can never be double-refunded or exploited for free generations.
func CancelStudioTask(ctx context.Context, db *gorm.DB, userID int, taskID string) (*StudioTaskDTO, error) {
	if db == nil {
		return nil, errors.New("studios database unavailable")
	}

	var (
		row              StudioTask
		refundedWallet   int64
		emitRefundNotice bool
	)
	now := time.Now().Unix()

	err := db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := tx.First(&row, "id = ? AND user_id = ?", strings.TrimSpace(taskID), userID).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return common.NewMessage("Task not found")
			}
			return err
		}
		if row.Status != TaskStatusQueued && row.Status != TaskStatusRunning {
			return common.NewMessage("Only queued or running tasks can be cancelled")
		}

		// Determine refundable quota safely while guarding any linked gateway task row.
		var creditAmount int64
		markRefunded := false
		if gwID := strings.TrimSpace(row.GatewayTaskID); gwID != "" {
			if row.Protocol == "midjourney" && tx.Migrator().HasTable(&model.Midjourney{}) {
				var mj model.Midjourney
				if err := tx.First(&mj, "mj_id = ? AND user_id = ?", gwID, userID).Error; err == nil {
					upperStatus := strings.ToUpper(strings.TrimSpace(mj.Status))
					if upperStatus == "SUCCESS" {
						return common.NewMessage("Task has already completed and cannot be cancelled")
					}
					if upperStatus == "FAILURE" {
						if mj.Quota > 0 {
							cas := tx.Model(&model.Midjourney{}).
								Where("id = ? AND quota > 0", mj.Id).
								Update("quota", 0)
							if cas.Error != nil {
								return cas.Error
							}
							if cas.RowsAffected == 1 {
								creditAmount = int64(mj.Quota)
							}
						}
						if row.PreDeductedQuota > 0 || creditAmount > 0 {
							markRefunded = true
						}
					} else {
						cas := tx.Model(&model.Midjourney{}).
							Where("id = ? AND status NOT IN ?", mj.Id, []string{"SUCCESS", "FAILURE"}).
							Updates(map[string]any{
								"status":      "FAILURE",
								"fail_reason": "Cancelled by user",
								"quota":       0,
							})
						if cas.Error != nil {
							return cas.Error
						}
						if cas.RowsAffected == 0 {
							return common.NewMessage("Task has already finished and cannot be cancelled")
						}
						if mj.Quota > 0 {
							creditAmount = int64(mj.Quota)
							markRefunded = true
						}
					}
				} else if !errors.Is(err, gorm.ErrRecordNotFound) {
					return err
				}
			} else if tx.Migrator().HasTable(&model.Task{}) {
				var gwTask model.Task
				if err := tx.First(&gwTask, "task_id = ? AND user_id = ?", gwID, userID).Error; err == nil {
					if gwTask.Status == model.TaskStatusSuccess {
						return common.NewMessage("Task has already completed and cannot be cancelled")
					}
					if gwTask.Status == model.TaskStatusFailure {
						if gwTask.Quota > 0 {
							cas := tx.Model(&model.Task{}).
								Where("id = ? AND quota > 0", gwTask.ID).
								Update("quota", 0)
							if cas.Error != nil {
								return cas.Error
							}
							if cas.RowsAffected == 1 {
								creditAmount = int64(gwTask.Quota)
							}
						}
						if row.PreDeductedQuota > 0 || creditAmount > 0 {
							markRefunded = true
						}
					} else {
						cas := tx.Model(&model.Task{}).
							Where("id = ? AND status NOT IN ?", gwTask.ID, []model.TaskStatus{model.TaskStatusSuccess, model.TaskStatusFailure}).
							Updates(map[string]any{
								"status":      model.TaskStatusFailure,
								"fail_reason": "Cancelled by user",
								"quota":       0,
								"finish_time": now,
								"updated_at":  now,
							})
						if cas.Error != nil {
							return cas.Error
						}
						if cas.RowsAffected == 0 {
							return common.NewMessage("Task has already finished and cannot be cancelled")
						}
						if gwTask.Quota > 0 {
							creditAmount = int64(gwTask.Quota)
							markRefunded = true
						}
					}
				} else if !errors.Is(err, gorm.ErrRecordNotFound) {
					return err
				}
			}
		} else if row.PreDeductedQuota > 0 && row.RefundStatus != RefundStatusRefunded {
			// Unlinked studio-managed task (no gateway Task/Midjourney row).
			remaining := row.PreDeductedQuota - row.RefundedQuota
			if remaining > 0 {
				creditAmount = remaining
				markRefunded = true
			}
		}

		if creditAmount > int64(common.MaxQuota) {
			creditAmount = int64(common.MaxQuota)
		}

		studioUpdates := map[string]any{
			"status":      TaskStatusCancelled,
			"finished_at": now,
			"updated_at":  now,
		}
		if markRefunded && (row.RefundStatus == RefundStatusNone || row.RefundStatus == RefundStatusPending) {
			refundTotal := row.PreDeductedQuota
			if refundTotal < creditAmount {
				refundTotal = creditAmount
			}
			studioUpdates["refund_status"] = RefundStatusRefunded
			studioUpdates["refunded_quota"] = refundTotal
			studioUpdates["settled_quota"] = 0
		}

		res := tx.Model(&StudioTask{}).
			Where("id = ? AND user_id = ? AND status IN ?", row.ID, userID, []string{TaskStatusQueued, TaskStatusRunning}).
			Updates(studioUpdates)
		if res.Error != nil {
			return res.Error
		}
		if res.RowsAffected == 0 {
			return common.NewMessage("Only queued or running tasks can be cancelled")
		}

		if creditAmount > 0 && (row.RefundStatus == RefundStatusNone || row.RefundStatus == RefundStatusPending) {
			if err := mutateUserQuotaTx(ctx, tx, userID, int(creditAmount)); err != nil {
				return err
			}
			refundedWallet = creditAmount
			emitRefundNotice = true
		}

		row.Status = TaskStatusCancelled
		row.FinishedAt = now
		row.UpdatedAt = now
		if markRefunded && (row.RefundStatus == RefundStatusNone || row.RefundStatus == RefundStatusPending) {
			row.RefundStatus = RefundStatusRefunded
			if row.PreDeductedQuota < creditAmount {
				row.RefundedQuota = creditAmount
			} else {
				row.RefundedQuota = row.PreDeductedQuota
			}
			row.SettledQuota = 0
		}
		return nil
	})
	if err != nil {
		return nil, err
	}

	if emitRefundNotice && refundedWallet > 0 {
		invalidateStudioUserQuotaCache(db, userID)
		recordStudioBillingLog(ctx, db, userID, model.LogTypeRefund, row.ModelName, int(refundedWallet), "studio_task_cancel_refund", nil, map[string]any{
			"studio_task_id": row.ID,
			"reason":         "Cancelled by user",
		})
		_, _ = workspace.SendSiteMessage(
			db.WithContext(ctx),
			userID,
			"task",
			"任务取消额度已退回",
			fmt.Sprintf("任务 %s（%s）已取消，预扣额度 %d 已退回您的账户。", row.ID, row.ModelName, refundedWallet),
			0,
		)
	}

	dto := toStudioTaskDTO(&row)
	return &dto, nil
}

func BatchDeleteStudioTasks(ctx context.Context, db *gorm.DB, userID int, ids []string) (int64, error) {
	if db == nil {
		return 0, errors.New("studios database unavailable")
	}
	clean := make([]string, 0, len(ids))
	for _, id := range ids {
		trimmed := strings.TrimSpace(id)
		if trimmed != "" && len(clean) < 200 {
			clean = append(clean, trimmed)
		}
	}
	if len(clean) == 0 {
		return 0, nil
	}
	res := db.WithContext(ctx).Where("user_id = ? AND id IN ?", userID, clean).Delete(&StudioTask{})
	return res.RowsAffected, res.Error
}

func ClearStudioTasks(ctx context.Context, db *gorm.DB, userID int, scope, category, modelName string) (int64, error) {
	if db == nil {
		return 0, errors.New("studios database unavailable")
	}
	scope = strings.TrimSpace(strings.ToLower(scope))
	if scope != "failed" && scope != "all" {
		return 0, common.NewMessage("Clear scope must be failed or all")
	}
	tx := db.WithContext(ctx).Where("user_id = ?", userID)
	if scope == "failed" {
		tx = tx.Where("status IN ?", []string{TaskStatusFailed, TaskStatusCancelled})
	}
	if slices.Contains([]string{"image", "video", "audio"}, strings.TrimSpace(category)) {
		tx = tx.Where("category = ?", strings.TrimSpace(category))
	}
	if strings.TrimSpace(modelName) != "" {
		tx = tx.Where("model_name = ?", strings.TrimSpace(modelName))
	}
	res := tx.Delete(&StudioTask{})
	return res.RowsAffected, res.Error
}

// ============================================================================
// Wave-1 Profile Center "My Works" Provider & Deleter Integration (A12)
// ============================================================================

func listStudioWorks(ctx context.Context, db *gorm.DB, userID int) ([]workspace.WorkItem, error) {
	if db == nil || userID <= 0 {
		return nil, nil
	}
	var tasks []StudioTask
	if err := db.WithContext(ctx).
		Where("user_id = ? AND status = ?", userID, TaskStatusSucceeded).
		Order("created_at desc").
		Limit(200).
		Find(&tasks).Error; err != nil {
		return nil, err
	}
	items := make([]workspace.WorkItem, 0, len(tasks))
	for i := range tasks {
		dto := toStudioTaskDTO(&tasks[i])
		for idx, out := range dto.Outputs {
			if strings.TrimSpace(out.URL) == "" {
				continue
			}
			kind := out.Kind
			if kind != "image" && kind != "video" && kind != "audio" {
				kind = dto.Category
			}
			title := strings.TrimSpace(out.Title)
			if title == "" {
				title = strings.TrimSpace(dto.Prompt)
			}
			if title == "" {
				title = dto.ModelName
			}
			runes := []rune(title)
			if len(runes) > 48 {
				title = string(runes[:48])
			}
			ts := dto.FinishedAt
			if ts <= 0 {
				ts = dto.CreatedAt
			}
			items = append(items, workspace.WorkItem{
				Key:       fmt.Sprintf("studio:%s:%d", dto.ID, idx),
				Kind:      kind,
				Title:     title,
				ModelName: dto.ModelName,
				URL:       out.URL,
				CreatedAt: ts,
				Source:    "generation",
			})
		}
	}
	return items, nil
}

func deleteStudioWorks(ctx context.Context, db *gorm.DB, userID int, keys []string) error {
	if db == nil || userID <= 0 || len(keys) == 0 {
		return nil
	}
	taskIDs := make([]string, 0)
	for _, k := range keys {
		if rest, ok := strings.CutPrefix(k, "studio:"); ok {
			if tid, _, hasIdx := strings.Cut(rest, ":"); hasIdx && tid != "" {
				taskIDs = append(taskIDs, tid)
			}
		}
	}
	if len(taskIDs) == 0 {
		return nil
	}
	return db.WithContext(ctx).Where("user_id = ? AND id IN ?", userID, taskIDs).Delete(&StudioTask{}).Error
}

// ============================================================================
// HTTP Handlers (A12)
// ============================================================================

func HandleListTasks(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	q := TaskListQuery{
		Scope:       strings.TrimSpace(c.DefaultQuery("scope", "all")),
		ModelName:   strings.TrimSpace(c.Query("model")),
		Category:    strings.TrimSpace(c.Query("category")),
		Q:           strings.TrimSpace(c.Query("q")),
		Date:        strings.TrimSpace(c.Query("date")),
		DateFrom:    strings.TrimSpace(c.Query("date_from")),
		DateTo:      strings.TrimSpace(c.Query("date_to")),
		DateRange:   strings.TrimSpace(c.DefaultQuery("date_range", "all")),
		Status:      strings.TrimSpace(c.DefaultQuery("status", "all")),
		Sort:        strings.TrimSpace(c.DefaultQuery("sort", "newest")),
		Mode:        strings.TrimSpace(c.Query("mode")),
		RefMode:     strings.TrimSpace(c.Query("ref_mode")),
		Duration:    strings.TrimSpace(c.Query("duration")),
		AspectRatio: strings.TrimSpace(c.Query("aspect_ratio")),
		Resolution:  strings.TrimSpace(c.Query("resolution")),
		WebSearch:   strings.TrimSpace(c.Query("web_search")),
		SampleRate:  strings.TrimSpace(c.Query("sample_rate")),
		Bitrate:     strings.TrimSpace(c.Query("bitrate")),
		VoiceGender: strings.TrimSpace(c.Query("voice_gender")),
	}
	items, err := ListStudioTasks(c.Request.Context(), model.DB, userID, q)
	if err != nil {
		writeStudioError(c, err)
		return
	}
	common.ApiSuccess(c, gin.H{"items": items, "total": len(items)})
}

func HandleGetTask(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	var row StudioTask
	if err := model.DB.WithContext(c.Request.Context()).First(&row, "id = ? AND user_id = ?", strings.TrimSpace(c.Param("id")), userID).Error; err != nil {
		common.ApiErrorStatus(c, http.StatusNotFound, common.NewMessage("Task not found"))
		return
	}
	_ = SyncStudioTask(c.Request.Context(), model.DB, &row)
	common.ApiSuccess(c, toStudioTaskDTO(&row))
}

func HandleCancelTask(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	dto, err := CancelStudioTask(c.Request.Context(), model.DB, userID, strings.TrimSpace(c.Param("id")))
	if err != nil {
		writeStudioError(c, err)
		return
	}
	common.ApiSuccess(c, dto)
}

func HandleBatchDeleteTasks(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 256*1024)
	var req struct {
		IDs []string `json:"ids"`
	}
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Invalid JSON payload"))
		return
	}
	deleted, err := BatchDeleteStudioTasks(c.Request.Context(), model.DB, userID, req.IDs)
	if err != nil {
		writeStudioError(c, err)
		return
	}
	common.ApiSuccess(c, gin.H{"deleted": deleted})
}

func HandleClearTasks(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 64*1024)
	var req struct {
		Scope     string `json:"scope"`
		Category  string `json:"category"`
		ModelName string `json:"model_name"`
	}
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Invalid JSON payload"))
		return
	}
	deleted, err := ClearStudioTasks(c.Request.Context(), model.DB, userID, req.Scope, req.Category, req.ModelName)
	if err != nil {
		writeStudioError(c, err)
		return
	}
	common.ApiSuccess(c, gin.H{"deleted": deleted})
}

// HandleSaveTaskOutputToAssets saves a generated image/video/audio output from an owned task
// into the user's Unified Asset Library (A5/A13/A14/A15) without making arbitrary external fetches.
func HandleSaveTaskOutputToAssets(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 64*1024)
	var req struct {
		OutputIndex int    `json:"output_index"`
		Name        string `json:"name"`
		Description string `json:"description"`
		SemanticTag string `json:"semantic_tag"`
	}
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Invalid JSON payload"))
		return
	}
	var row StudioTask
	if err := model.DB.WithContext(c.Request.Context()).First(&row, "id = ? AND user_id = ?", strings.TrimSpace(c.Param("id")), userID).Error; err != nil {
		common.ApiErrorStatus(c, http.StatusNotFound, common.NewMessage("Task not found"))
		return
	}
	dto := toStudioTaskDTO(&row)
	if req.OutputIndex < 0 || req.OutputIndex >= len(dto.Outputs) {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Task output index out of range"))
		return
	}
	out := dto.Outputs[req.OutputIndex]
	name := strings.TrimSpace(req.Name)
	if name == "" {
		name = firstNonEmpty(strings.TrimSpace(out.Title), strings.TrimSpace(dto.ModelName)+"-"+dto.ID)
	}
	desc := strings.TrimSpace(req.Description)
	if desc == "" {
		desc = dto.Prompt
	}

	// Case 1: Output already backed by a workspace asset owned by this user -> copy or reuse cleanly.
	if out.AssetID != "" {
		existing, data, err := workspace.ReadAssetBytes(c.Request.Context(), model.DB, nil, userID, out.AssetID, workspace.MaxAssetVideoBytes)
		if err != nil {
			writeStudioError(c, err)
			return
		}
		filename := name
		if filepath.Ext(filename) == "" && existing.FileExt != "" {
			filename += existing.FileExt
		}
		saved, err := workspace.SaveAssetRecord(c.Request.Context(), model.DB, nil, workspace.SaveAssetInput{
			UserID:              userID,
			Filename:            filename,
			DeclaredContentType: existing.MimeType,
			Name:                name,
			Description:         desc,
			SemanticTag:         req.SemanticTag,
			Meta: map[string]any{
				"source":        "studio_task",
				"studio_task":   dto.ID,
				"studio_model":  dto.ModelName,
				"source_origin": "generation",
			},
			Data: data,
		})
		if err != nil {
			writeStudioError(c, err)
			return
		}
		common.ApiSuccess(c, saved)
		return
	}

	// Case 2: Data URI payload (e.g. inline base64 image/audio output) -> decode and persist.
	if strings.HasPrefix(out.URL, "data:") {
		comma := strings.IndexByte(out.URL, ',')
		if comma < 0 {
			common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Malformed data URI output"))
			return
		}
		header := out.URL[5:comma]
		mimePart, _, _ := strings.Cut(header, ";")
		rawBytes, err := base64.StdEncoding.DecodeString(out.URL[comma+1:])
		if err != nil || len(rawBytes) == 0 {
			common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Failed to decode output payload"))
			return
		}
		ext := ".png"
		switch strings.ToLower(strings.TrimSpace(mimePart)) {
		case "image/jpeg":
			ext = ".jpg"
		case "image/webp":
			ext = ".webp"
		case "image/gif":
			ext = ".gif"
		case "audio/mpeg":
			ext = ".mp3"
		case "audio/wav", "audio/x-wav":
			ext = ".wav"
		case "audio/ogg":
			ext = ".ogg"
		case "video/mp4":
			ext = ".mp4"
		}
		filename := name
		if filepath.Ext(filename) == "" {
			filename += ext
		}
		saved, err := workspace.SaveAssetRecord(c.Request.Context(), model.DB, nil, workspace.SaveAssetInput{
			UserID:              userID,
			Filename:            filename,
			DeclaredContentType: mimePart,
			Name:                name,
			Description:         desc,
			SemanticTag:         req.SemanticTag,
			Meta: map[string]any{
				"source":        "studio_task",
				"studio_task":   dto.ID,
				"studio_model":  dto.ModelName,
				"source_origin": "generation",
			},
			Data: rawBytes,
		})
		if err != nil {
			writeStudioError(c, err)
			return
		}
		common.ApiSuccess(c, saved)
		return
	}

	// Case 3: Remote URL output -> persist as a reference link text/bookmark asset (zero SSRF).
	if strings.HasPrefix(out.URL, "http://") || strings.HasPrefix(out.URL, "https://") || strings.HasPrefix(out.URL, "/") {
		saved, err := workspace.CreateTextAsset(c.Request.Context(), model.DB, userID, name, desc, out.URL)
		if err != nil {
			writeStudioError(c, err)
			return
		}
		common.ApiSuccess(c, saved)
		return
	}
	common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Output cannot be saved to asset library"))
}
