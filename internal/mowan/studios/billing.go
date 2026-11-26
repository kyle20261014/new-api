package studios

import (
	"context"
	"errors"
	"fmt"
	"math"
	"net/http"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/internal/mowan/workspace"
	"github.com/QuantumNous/new-api/logger"
	"github.com/QuantumNous/new-api/model"
	relaycommon "github.com/QuantumNous/new-api/relay/common"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/QuantumNous/new-api/types"
	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

const (
	// Hard studio multiplier bounds (strictly <= gateway dto.MaxImageN / relaycommon.MaxTaskDurationSeconds).
	MaxStudioImageCount     = 50
	MaxStudioAudioCount     = 10
	MaxStudioVideoCount     = 4
	MaxVideoSlotDurationSec = 300.0
	MaxSmartDurationCapSec  = 30
	DefaultSmartDurationCap = 30
	MaxAspectRatioFactor    = 3.0

	CloneSourceMinSec       = 10.0
	CloneSourceMaxSec       = 300.0
	ClonePromptMaxSec       = 8.0
	CloneMaxFileBytes int64 = 20 * 1024 * 1024
	CloneExpiryDays         = 7

	SettingKeyVoiceCloneFees = "studio_voice_clone_fees"
)

func init() {
	// Compile-time / startup sanity invariant: studio caps never exceed gateway billing bounds.
	if MaxStudioImageCount > dto.MaxImageN {
		panic("MaxStudioImageCount exceeds dto.MaxImageN")
	}
	if MaxSmartDurationCapSec > relaycommon.MaxTaskDurationSeconds {
		panic("MaxSmartDurationCapSec exceeds relaycommon.MaxTaskDurationSeconds")
	}
}

// VoiceCloneFeeConfig defines platform-configured two-stage fees for custom voice cloning (A15).
type VoiceCloneFeeConfig struct {
	CreationUSD     float64 `json:"creation_usd"`
	ActivationUSD   float64 `json:"activation_usd"`
	CreationQuota   int64   `json:"creation_quota"`
	ActivationQuota int64   `json:"activation_quota"`
	ExpiryDays      int     `json:"expiry_days"`
}

func DefaultVoiceCloneFeeConfig() VoiceCloneFeeConfig {
	cfg := VoiceCloneFeeConfig{
		CreationUSD:   0,
		ActivationUSD: 0.50,
		ExpiryDays:    CloneExpiryDays,
	}
	cfg.CreationQuota, _ = usdToCheckedQuota(cfg.CreationUSD)
	cfg.ActivationQuota, _ = usdToCheckedQuota(cfg.ActivationUSD)
	return cfg
}

func usdToCheckedQuota(usd float64) (int64, *common.QuotaClamp) {
	if math.IsNaN(usd) || math.IsInf(usd, 0) || usd <= 0 {
		return 0, nil
	}
	q, clamp := common.QuotaRoundChecked(usd * common.QuotaPerUnit)
	if q < 0 {
		return 0, clamp
	}
	return int64(q), clamp
}

// LoadVoiceCloneFeeConfig reads admin-configured voice clone fees from mowan_workspace_settings.
func LoadVoiceCloneFeeConfig(db *gorm.DB) VoiceCloneFeeConfig {
	cfg := DefaultVoiceCloneFeeConfig()
	if db == nil {
		return cfg
	}
	var row workspace.WorkspaceSetting
	if err := db.First(&row, "setting_key = ?", SettingKeyVoiceCloneFees).Error; err != nil || strings.TrimSpace(row.ValueJSON) == "" {
		return cfg
	}
	var stored struct {
		CreationUSD   float64 `json:"creation_usd"`
		ActivationUSD float64 `json:"activation_usd"`
		ExpiryDays    int     `json:"expiry_days"`
	}
	if err := common.UnmarshalJsonStr(row.ValueJSON, &stored); err != nil {
		return cfg
	}
	if !math.IsNaN(stored.CreationUSD) && !math.IsInf(stored.CreationUSD, 0) && stored.CreationUSD >= 0 && stored.CreationUSD <= 1000 {
		cfg.CreationUSD = stored.CreationUSD
	}
	if !math.IsNaN(stored.ActivationUSD) && !math.IsInf(stored.ActivationUSD, 0) && stored.ActivationUSD >= 0 && stored.ActivationUSD <= 1000 {
		cfg.ActivationUSD = stored.ActivationUSD
	}
	if stored.ExpiryDays >= 1 && stored.ExpiryDays <= 90 {
		cfg.ExpiryDays = stored.ExpiryDays
	}
	cfg.CreationQuota, _ = usdToCheckedQuota(cfg.CreationUSD)
	cfg.ActivationQuota, _ = usdToCheckedQuota(cfg.ActivationUSD)
	return cfg
}

// SaveVoiceCloneFeeConfig persists voice clone fees with checked validation.
func SaveVoiceCloneFeeConfig(db *gorm.DB, creationUSD, activationUSD float64, expiryDays int) (VoiceCloneFeeConfig, error) {
	if db == nil {
		return VoiceCloneFeeConfig{}, errors.New("studios database unavailable")
	}
	if math.IsNaN(creationUSD) || math.IsInf(creationUSD, 0) || creationUSD < 0 || creationUSD > 1000 {
		return VoiceCloneFeeConfig{}, common.NewMessage("Voice clone creation fee must be between 0 and 1000 USD")
	}
	if math.IsNaN(activationUSD) || math.IsInf(activationUSD, 0) || activationUSD < 0 || activationUSD > 1000 {
		return VoiceCloneFeeConfig{}, common.NewMessage("Voice clone activation fee must be between 0 and 1000 USD")
	}
	if expiryDays <= 0 {
		expiryDays = CloneExpiryDays
	}
	if expiryDays > 90 {
		return VoiceCloneFeeConfig{}, common.NewMessage("Voice clone expiry days must be between 1 and 90")
	}
	cfg := VoiceCloneFeeConfig{
		CreationUSD:   creationUSD,
		ActivationUSD: activationUSD,
		ExpiryDays:    expiryDays,
	}
	cfg.CreationQuota, _ = usdToCheckedQuota(cfg.CreationUSD)
	cfg.ActivationQuota, _ = usdToCheckedQuota(cfg.ActivationUSD)
	encoded, err := common.Marshal(cfg)
	if err != nil {
		return cfg, err
	}
	row := workspace.WorkspaceSetting{
		SettingKey: SettingKeyVoiceCloneFees,
		ValueJSON:  string(encoded),
		UpdatedAt:  time.Now().Unix(),
	}
	if err := db.Clauses(clause.OnConflict{
		Columns:   []clause.Column{{Name: "setting_key"}},
		DoUpdates: clause.AssignmentColumns([]string{"value_json", "updated_at"}),
	}).Create(&row).Error; err != nil {
		return cfg, err
	}
	return cfg, nil
}

// ValidateSmartDurationInput enforces hard bounds for video duration inputs, including Smart Duration (-1).
func ValidateSmartDurationInput(duration int, smartCap int) (isSmart bool, effectiveCap int, err error) {
	if duration == -1 {
		if smartCap <= 0 {
			smartCap = DefaultSmartDurationCap
		}
		if smartCap > MaxSmartDurationCapSec || smartCap > relaycommon.MaxTaskDurationSeconds {
			return false, 0, common.NewMessage("Smart duration cap exceeds maximum allowed limit ({{max}}s)", map[string]any{
				"max": MaxSmartDurationCapSec,
			})
		}
		return true, smartCap, nil
	}
	if duration <= 0 || duration > int(MaxVideoSlotDurationSec) || duration > relaycommon.MaxTaskDurationSeconds {
		return false, 0, common.NewMessage("Video duration must be -1 (smart) or between 1 and {{max}} seconds", map[string]any{
			"max": int(MaxVideoSlotDurationSec),
		})
	}
	return false, duration, nil
}

// SmartDurationPreDeductResult holds the checked pre-deduction quota and audit clamp.
type SmartDurationPreDeductResult struct {
	MaxCapSec        int
	PreDeductedQuota int64
	Clamp            *common.QuotaClamp
}

// ComputeSmartDurationPreDeduct calculates the pre-deduction quota at the model's longest
// allowed smart-duration cap using types.PriceData.AddOtherRatio + common.QuotaRoundChecked.
// Strictly rejects negative, NaN, Inf, oversized durations, or saturated pre-deductions!
func ComputeSmartDurationPreDeduct(unitQuotaPerSec float64, groupRatio float64, maxCapSec int) (*SmartDurationPreDeductResult, error) {
	if maxCapSec < 1 || maxCapSec > MaxSmartDurationCapSec || maxCapSec > relaycommon.MaxTaskDurationSeconds {
		return nil, common.NewMessage("Smart duration cap must be between 1 and {{max}} seconds", map[string]any{
			"max": MaxSmartDurationCapSec,
		})
	}
	if math.IsNaN(unitQuotaPerSec) || math.IsInf(unitQuotaPerSec, 0) || unitQuotaPerSec < 0 {
		return nil, common.NewMessage("Invalid unit quota per second")
	}
	if math.IsNaN(groupRatio) || math.IsInf(groupRatio, 0) || groupRatio < 0 {
		return nil, common.NewMessage("Invalid group ratio")
	}
	if unitQuotaPerSec == 0 || groupRatio == 0 {
		return &SmartDurationPreDeductResult{MaxCapSec: maxCapSec, PreDeductedQuota: 0}, nil
	}

	priceData := &types.PriceData{}
	priceData.AddOtherRatio("smart_duration_cap_sec", float64(maxCapSec))
	priceData.AddOtherRatio("group_ratio", groupRatio)
	if !priceData.HasOtherRatio("smart_duration_cap_sec") || !priceData.HasOtherRatio("group_ratio") {
		return nil, common.NewMessage("Invalid billing multiplier rejected")
	}

	raw := priceData.ApplyOtherRatiosToFloat(unitQuotaPerSec)
	quota, clamp := common.QuotaRoundChecked(raw)
	if clamp != nil {
		// Billing rule invariant: a saturated oversized pre-consume MUST fail cleanly, never silently wrap.
		return &SmartDurationPreDeductResult{
			MaxCapSec:        maxCapSec,
			PreDeductedQuota: int64(quota),
			Clamp:            clamp,
		}, common.NewMessage("Computed pre-deduction quota exceeded safe billing limit")
	}
	if quota < 0 {
		return nil, common.NewMessage("Computed quota cannot be negative")
	}
	return &SmartDurationPreDeductResult{
		MaxCapSec:        maxCapSec,
		PreDeductedQuota: int64(quota),
	}, nil
}

// SmartDurationSettlementResult captures exact actual-duration settlement ("多退少补").
type SmartDurationSettlementResult struct {
	ActualDurationSec int
	SettledQuota      int64
	RefundQuota       int64
	ShortfallQuota    int64
	RefundStatus      string
	Clamp             *common.QuotaClamp
}

// ComputeSmartDurationSettlement computes actual settled quota and refund/shortfall delta
// using types.PriceData.AddOtherRatio + common.QuotaRoundChecked.
func ComputeSmartDurationSettlement(
	preDeductedQuota int64,
	unitQuotaPerSec float64,
	groupRatio float64,
	actualDurationSec int,
	maxCapSec int,
) (*SmartDurationSettlementResult, error) {
	if preDeductedQuota < 0 {
		return nil, common.NewMessage("Pre-deducted quota cannot be negative")
	}
	if maxCapSec < 1 || maxCapSec > MaxSmartDurationCapSec {
		maxCapSec = MaxSmartDurationCapSec
	}
	if actualDurationSec <= 0 || actualDurationSec > maxCapSec {
		return nil, common.NewMessage("Actual video duration must be between 1 and {{max}} seconds", map[string]any{
			"max": maxCapSec,
		})
	}
	if math.IsNaN(unitQuotaPerSec) || math.IsInf(unitQuotaPerSec, 0) || unitQuotaPerSec < 0 {
		return nil, common.NewMessage("Invalid unit quota per second")
	}
	if math.IsNaN(groupRatio) || math.IsInf(groupRatio, 0) || groupRatio < 0 {
		return nil, common.NewMessage("Invalid group ratio")
	}

	var settled int
	var clamp *common.QuotaClamp
	if unitQuotaPerSec > 0 && groupRatio > 0 {
		priceData := &types.PriceData{}
		priceData.AddOtherRatio("actual_duration_sec", float64(actualDurationSec))
		priceData.AddOtherRatio("group_ratio", groupRatio)
		raw := priceData.ApplyOtherRatiosToFloat(unitQuotaPerSec)
		settled, clamp = common.QuotaRoundChecked(raw)
	}
	if settled < 0 {
		settled = 0
	}
	settled64 := int64(settled)
	res := &SmartDurationSettlementResult{
		ActualDurationSec: actualDurationSec,
		SettledQuota:      settled64,
		RefundStatus:      RefundStatusNone,
		Clamp:             clamp,
	}
	if preDeductedQuota > settled64 {
		res.RefundQuota = preDeductedQuota - settled64
		res.RefundStatus = RefundStatusPartialRefunded
		if settled64 == 0 {
			res.RefundStatus = RefundStatusRefunded
		}
	} else if settled64 > preDeductedQuota {
		res.ShortfallQuota = settled64 - preDeductedQuota
	}
	return res, nil
}

// attachStudioQuotaSaturation records quota saturation under admin_info.quota_saturation
// and emits a request-correlated warning log (matching service/log_info_generate.go).
func attachStudioQuotaSaturation(ctx context.Context, other *model.LogOther, clamp *common.QuotaClamp, userID int, modelName string) {
	if clamp == nil {
		return
	}
	if other != nil {
		other.SetAdmin("quota_saturation", clamp.AuditMap())
	}
	logger.LogWarn(ctx, common.LogText("studio quota saturation: op=%s kind=%s original=%g clamped=%d user=%d model=%s",
		clamp.Op, clamp.Kind, clamp.Original, clamp.Clamped, userID, modelName))
}

// ChargeUserWalletQuota verifies balance, deducts quota safely, and logs a consume record.
func ChargeUserWalletQuota(ctx context.Context, db *gorm.DB, userID int, quota int64, modelName, action string, clamp *common.QuotaClamp) error {
	if quota <= 0 {
		return nil
	}
	if quota > int64(common.MaxQuota) {
		return common.NewMessage("Charge exceeds single-request billing limit")
	}
	userQuota, err := getUserBalanceDB(ctx, db, userID)
	if err != nil {
		return err
	}
	if int64(userQuota) < quota {
		return common.NewMessage("Insufficient user quota")
	}
	if err := mutateUserQuota(ctx, db, userID, -int(quota)); err != nil {
		return err
	}
	recordStudioBillingLog(ctx, db, userID, model.LogTypeConsume, modelName, int(quota), action, clamp, nil)
	return nil
}

// SettleSmartDurationTask atomically settles a completed smart-duration video task ("多退少补"),
// crediting any unused duration difference back to the user's wallet and sending a site message.
func SettleSmartDurationTask(
	ctx context.Context,
	db *gorm.DB,
	task *StudioTask,
	actualDurationSec int,
	unitQuotaPerSec float64,
	groupRatio float64,
) (*SmartDurationSettlementResult, error) {
	if db == nil || task == nil {
		return nil, errors.New("invalid smart duration settlement arguments")
	}
	// Idempotent guard: already settled or refunded.
	if task.ActualDurationSec > 0 && (task.SettledQuota > 0 || task.RefundedQuota > 0) {
		return &SmartDurationSettlementResult{
			ActualDurationSec: task.ActualDurationSec,
			SettledQuota:      task.SettledQuota,
			RefundQuota:       task.RefundedQuota,
			RefundStatus:      task.RefundStatus,
		}, nil
	}

	settlement, err := ComputeSmartDurationSettlement(task.PreDeductedQuota, unitQuotaPerSec, groupRatio, actualDurationSec, task.SmartDurationMaxSec)
	if err != nil {
		return nil, err
	}

	// Atomic conditional update to prevent double refund/settlement across concurrent polls.
	res := db.WithContext(ctx).Model(&StudioTask{}).
		Where("id = ? AND user_id = ? AND actual_duration_sec = 0", task.ID, task.UserID).
		Updates(map[string]any{
			"actual_duration_sec": settlement.ActualDurationSec,
			"settled_quota":       settlement.SettledQuota,
			"refunded_quota":      settlement.RefundQuota,
			"refund_status":       settlement.RefundStatus,
			"updated_at":          time.Now().Unix(),
		})
	if res.Error != nil {
		return nil, res.Error
	}
	if res.RowsAffected == 0 {
		return settlement, nil
	}

	task.ActualDurationSec = settlement.ActualDurationSec
	task.SettledQuota = settlement.SettledQuota
	task.RefundedQuota = settlement.RefundQuota
	task.RefundStatus = settlement.RefundStatus

	if settlement.RefundQuota > 0 {
		if err := mutateUserQuota(ctx, db, task.UserID, int(settlement.RefundQuota)); err != nil {
			return settlement, err
		}
		extra := map[string]any{
			"studio_task_id":      task.ID,
			"smart_duration":      true,
			"max_cap_sec":         task.SmartDurationMaxSec,
			"actual_duration_sec": settlement.ActualDurationSec,
			"pre_deducted_quota":  task.PreDeductedQuota,
			"settled_quota":       settlement.SettledQuota,
		}
		recordStudioBillingLog(ctx, db, task.UserID, model.LogTypeRefund, task.ModelName, int(settlement.RefundQuota), "smart_duration_refund", settlement.Clamp, extra)
		_, _ = workspace.SendSiteMessage(
			db.WithContext(ctx),
			task.UserID,
			"task",
			"视频智能时长差额已退回",
			fmt.Sprintf("任务 %s（%s）按上限 %ds 预扣，实际出片 %ds，已自动退回差额额度 %d。",
				task.ID, task.ModelName, task.SmartDurationMaxSec, settlement.ActualDurationSec, settlement.RefundQuota),
			0,
		)
	} else if settlement.ShortfallQuota > 0 {
		if err := mutateUserQuota(ctx, db, task.UserID, -int(settlement.ShortfallQuota)); err != nil {
			return settlement, err
		}
		extra := map[string]any{
			"studio_task_id":      task.ID,
			"smart_duration":      true,
			"actual_duration_sec": settlement.ActualDurationSec,
		}
		recordStudioBillingLog(ctx, db, task.UserID, model.LogTypeConsume, task.ModelName, int(settlement.ShortfallQuota), "smart_duration_shortfall", settlement.Clamp, extra)
	}
	return settlement, nil
}

// RefundStudioTaskQuota performs an idempotent full refund for a failed or cancelled studio task
// and sends a "task" category site message notifying the user.
func RefundStudioTaskQuota(ctx context.Context, db *gorm.DB, task *StudioTask, reason string) (bool, error) {
	if db == nil || task == nil {
		return false, nil
	}
	if task.PreDeductedQuota <= 0 || task.RefundStatus == RefundStatusRefunded {
		return false, nil
	}
	refundAmount := task.PreDeductedQuota - task.RefundedQuota
	if refundAmount <= 0 {
		return false, nil
	}
	if refundAmount > int64(common.MaxQuota) {
		refundAmount = int64(common.MaxQuota)
	}

	res := db.WithContext(ctx).Model(&StudioTask{}).
		Where("id = ? AND user_id = ? AND refund_status IN ?", task.ID, task.UserID, []string{RefundStatusNone, RefundStatusPending}).
		Updates(map[string]any{
			"refund_status":  RefundStatusRefunded,
			"refunded_quota": task.PreDeductedQuota,
			"settled_quota":  0,
			"updated_at":     time.Now().Unix(),
		})
	if res.Error != nil {
		return false, res.Error
	}
	if res.RowsAffected == 0 {
		return false, nil
	}

	task.RefundStatus = RefundStatusRefunded
	task.RefundedQuota = task.PreDeductedQuota
	task.SettledQuota = 0

	if err := mutateUserQuota(ctx, db, task.UserID, int(refundAmount)); err != nil {
		return false, err
	}
	extra := map[string]any{
		"studio_task_id": task.ID,
		"reason":         strings.TrimSpace(reason),
	}
	recordStudioBillingLog(ctx, db, task.UserID, model.LogTypeRefund, task.ModelName, int(refundAmount), "studio_task_refund", nil, extra)
	_, _ = workspace.SendSiteMessage(
		db.WithContext(ctx),
		task.UserID,
		"task",
		"任务失败额度已退回",
		fmt.Sprintf("任务 %s（%s）未成功完成（原因：%s），预扣额度 %d 已退回您的账户。",
			task.ID, task.ModelName, firstNonEmpty(strings.TrimSpace(reason), "上游执行失败"), refundAmount),
		0,
	)
	return true, nil
}

func getUserBalanceDB(ctx context.Context, db *gorm.DB, userID int) (int, error) {
	if db == model.DB && db != nil {
		return model.GetUserQuota(userID, false)
	}
	var user model.User
	if err := db.WithContext(ctx).Select("id", "quota").First(&user, "id = ?", userID).Error; err != nil {
		return 0, err
	}
	return user.Quota, nil
}

func mutateUserQuota(ctx context.Context, db *gorm.DB, userID int, delta int) error {
	if delta == 0 {
		return nil
	}
	if db == model.DB && db != nil {
		if delta > 0 {
			return model.IncreaseUserQuota(userID, delta, true)
		}
		return model.DecreaseUserQuota(userID, -delta, true)
	}
	if delta > 0 {
		if err := common.ValidateWalletQuota(delta); err != nil {
			return err
		}
		return db.WithContext(ctx).Model(&model.User{}).Where("id = ?", userID).
			Update("quota", gorm.Expr("quota + ?", delta)).Error
	}
	abs := -delta
	res := db.WithContext(ctx).Model(&model.User{}).Where("id = ? AND quota >= ?", userID, abs).
		Update("quota", gorm.Expr("quota - ?", abs))
	if res.Error != nil {
		return res.Error
	}
	if res.RowsAffected == 0 {
		return common.NewMessage("Insufficient user quota")
	}
	return nil
}

func recordStudioBillingLog(
	ctx context.Context,
	db *gorm.DB,
	userID int,
	logType int,
	modelName string,
	quota int,
	action string,
	clamp *common.QuotaClamp,
	extra map[string]any,
) {
	if db == nil || quota <= 0 {
		return
	}
	other := model.NewLogOther()
	other.SetPublic("is_task", true)
	other.SetPublic("studio_action", action)
	for k, v := range extra {
		other.SetPublic(k, v)
	}
	attachStudioQuotaSaturation(ctx, other, clamp, userID, modelName)
	if db == model.DB {
		model.RecordTaskBillingLog(model.RecordTaskBillingLogParams{
			UserId:    userID,
			LogType:   logType,
			Content:   []*common.Message{common.NewMessage("Studio action {{action}}", map[string]any{"action": action})},
			ModelName: modelName,
			Quota:     quota,
			Other:     other,
		})
	}
}

func firstNonEmpty(values ...string) string {
	for _, v := range values {
		if strings.TrimSpace(v) != "" {
			return strings.TrimSpace(v)
		}
	}
	return ""
}

func writeStudioError(c *gin.Context, err error) {
	var msg *common.Message
	if errors.As(err, &msg) {
		common.ApiErrorStatus(c, http.StatusBadRequest, msg)
		return
	}
	if err != nil && strings.Contains(strings.ToLower(err.Error()), "not found") {
		common.ApiErrorStatus(c, http.StatusNotFound, common.NewMessage(err.Error()))
		return
	}
	if err != nil && strings.Contains(strings.ToLower(err.Error()), "insufficient") {
		common.ApiErrorStatus(c, http.StatusForbidden, common.NewMessage(err.Error()))
		return
	}
	if err != nil {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage(err.Error()))
		return
	}
	common.ApiErrorStatus(c, http.StatusInternalServerError, common.NewMessage("Studio operation failed"))
}

// AdminGetVoiceCloneFees exposes current voice clone fee settings to workspace admins.
func AdminGetVoiceCloneFees(c *gin.Context) {
	common.ApiSuccess(c, LoadVoiceCloneFeeConfig(model.DB))
}

// AdminUpdateVoiceCloneFees updates platform voice clone creation/activation fees and expiry days.
func AdminUpdateVoiceCloneFees(c *gin.Context) {
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 16*1024)
	var req struct {
		CreationUSD   float64 `json:"creation_usd"`
		ActivationUSD float64 `json:"activation_usd"`
		ExpiryDays    int     `json:"expiry_days"`
	}
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Invalid JSON payload"))
		return
	}
	cfg, err := SaveVoiceCloneFeeConfig(model.DB, req.CreationUSD, req.ActivationUSD, req.ExpiryDays)
	if err != nil {
		writeStudioError(c, err)
		return
	}
	common.ApiSuccess(c, cfg)
}
