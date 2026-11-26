package studios

import (
	"context"
	"math"
	"path/filepath"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/internal/mowan/workspace"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/ratio_setting"
	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func newStudiosTestDB(t *testing.T) *gorm.DB {
	t.Helper()
	dbPath := filepath.Join(t.TempDir(), "studios_test.db")
	db, err := gorm.Open(sqlite.Open(dbPath), &gorm.Config{})
	require.NoError(t, err)
	sqlDB, err := db.DB()
	require.NoError(t, err)
	sqlDB.SetMaxOpenConns(1)

	prevDB := model.DB
	prevLogDB := model.LOG_DB
	prevMaster := common.IsMasterNode
	prevRedis := common.RedisEnabled
	model.DB = db
	model.LOG_DB = db
	common.IsMasterNode = true
	common.RedisEnabled = false
	t.Cleanup(func() {
		model.DB = prevDB
		model.LOG_DB = prevLogDB
		common.IsMasterNode = prevMaster
		common.RedisEnabled = prevRedis
		_ = sqlDB.Close()
	})

	require.NoError(t, db.AutoMigrate(&model.User{}, &model.Log{}, &model.Ability{}, &model.Channel{}, &model.Model{}))
	require.NoError(t, workspace.Migrate(db))

	// Seed one enabled test channel + abilities so real workspace.ResolveUserModelRouting
	// authorizes our test models in group "default".
	ch := &model.Channel{
		Id:     1,
		Name:   "TestGatewayChannel",
		Status: common.ChannelStatusEnabled,
		Group:  "default",
		Models: "gpt-4o,gpt-image-1,seedance-2.0,tts-1-hd,suno-v4,music-2.5-plus",
	}
	require.NoError(t, db.Create(ch).Error)
	for _, m := range []string{"gpt-4o", "gpt-image-1", "seedance-2.0", "tts-1-hd", "suno-v4", "music-2.5-plus"} {
		require.NoError(t, db.Create(&model.Ability{
			Group:     "default",
			Model:     m,
			ChannelId: ch.Id,
			Enabled:   true,
		}).Error)
	}
	return db
}

func seedTestUser(t *testing.T, db *gorm.DB, id int, quota int) *model.User {
	t.Helper()
	u := &model.User{
		Id:       id,
		Username: "user_" + common.GetUUID()[:6],
		AffCode:  "aff_" + common.GetUUID()[:8],
		Group:    "default",
		Status:   common.UserStatusEnabled,
		Quota:    quota,
	}
	require.NoError(t, db.Create(u).Error)
	return u
}

func TestSmartDurationBillingPreDeductSettleRefundAndSaturation(t *testing.T) {
	ctx := context.Background()
	db := newStudiosTestDB(t)
	user := seedTestUser(t, db, 101, 100_000)

	// 1. Validate Smart Duration bounds: reject -2, 0, 301, oversized smart cap > 30
	isSmart, capSec, err := ValidateSmartDurationInput(-1, 30)
	require.NoError(t, err)
	assert.True(t, isSmart)
	assert.Equal(t, 30, capSec)

	_, _, err = ValidateSmartDurationInput(-1, 31)
	require.Error(t, err)
	_, _, err = ValidateSmartDurationInput(-2, 30)
	require.Error(t, err)
	_, _, err = ValidateSmartDurationInput(999999, 30)
	require.Error(t, err)

	// 2. Checked pre-deduct at 30s cap (1000 quota/sec * 30s = 30,000)
	pre, err := ComputeSmartDurationPreDeduct(1000, 1.0, 30)
	require.NoError(t, err)
	assert.Equal(t, int64(30_000), pre.PreDeductedQuota)

	// 3. Saturation & NaN/Inf/Negative rejection per .agents/rules/billing.md
	_, satErr := ComputeSmartDurationPreDeduct(math.MaxFloat64, 1.0, 30)
	require.Error(t, satErr)
	_, nanErr := ComputeSmartDurationPreDeduct(math.NaN(), 1.0, 30)
	require.Error(t, nanErr)
	_, negErr := ComputeSmartDurationPreDeduct(-10, 1.0, 30)
	require.Error(t, negErr)

	// 4. End-to-end Smart Duration settlement ("多退少补"):
	// Pre-deduct 30,000 -> actual generated duration 8s -> settle 8,000 -> refund 22,000!
	require.NoError(t, ChargeUserWalletQuota(ctx, db, user.Id, 30_000, "seedance-2.0", "smart_pre", nil))
	var afterPre model.User
	require.NoError(t, db.First(&afterPre, user.Id).Error)
	assert.Equal(t, 70_000, afterPre.Quota)

	task := &StudioTask{
		ID:                  "svid_smart_01",
		UserID:              user.Id,
		Category:            "video",
		ModelName:           "seedance-2.0",
		Protocol:            "task_plugin",
		Status:              TaskStatusSucceeded,
		SmartDuration:       true,
		SmartDurationMaxSec: 30,
		PreDeductedQuota:    30_000,
		RefundStatus:        RefundStatusNone,
	}
	require.NoError(t, db.Create(task).Error)

	settled, err := SettleSmartDurationTask(ctx, db, task, 8, 1000, 1.0)
	require.NoError(t, err)
	assert.Equal(t, int64(8_000), settled.SettledQuota)
	assert.Equal(t, int64(22_000), settled.RefundQuota)
	assert.Equal(t, RefundStatusPartialRefunded, settled.RefundStatus)

	var afterSettle model.User
	require.NoError(t, db.First(&afterSettle, user.Id).Error)
	assert.Equal(t, 92_000, afterSettle.Quota)

	// Verify a "task" category site message was emitted for the smart-duration difference refund!
	var msgs []workspace.SiteMessage
	require.NoError(t, db.Where("user_id = ? AND category = ?", user.Id, "task").Find(&msgs).Error)
	assert.GreaterOrEqual(t, len(msgs), 1)
}

func TestRefundStudioTaskQuotaIdempotentAndEmitsSiteMessage(t *testing.T) {
	ctx := context.Background()
	db := newStudiosTestDB(t)
	user := seedTestUser(t, db, 102, 50_000)

	require.NoError(t, ChargeUserWalletQuota(ctx, db, user.Id, 12_000, "kling-v2", "video_pre", nil))
	task := &StudioTask{
		ID:               "svid_fail_01",
		UserID:           user.Id,
		Category:         "video",
		ModelName:        "kling-v2",
		Status:           TaskStatusFailed,
		PreDeductedQuota: 12_000,
		RefundStatus:     RefundStatusNone,
	}
	require.NoError(t, db.Create(task).Error)

	// First refund succeeds & restores 12,000 quota
	refunded1, err := RefundStudioTaskQuota(ctx, db, task, "upstream GPU OOM")
	require.NoError(t, err)
	assert.True(t, refunded1)
	assert.Equal(t, int64(12_000), task.RefundedQuota)

	var u model.User
	require.NoError(t, db.First(&u, user.Id).Error)
	assert.Equal(t, 50_000, u.Quota)

	// Second call is strictly idempotent -> returns false, never double-credits!
	refunded2, err := RefundStudioTaskQuota(ctx, db, task, "duplicate retry")
	require.NoError(t, err)
	assert.False(t, refunded2)
	require.NoError(t, db.First(&u, user.Id).Error)
	assert.Equal(t, 50_000, u.Quota)

	var msgCount int64
	require.NoError(t, db.Model(&workspace.SiteMessage{}).Where("user_id = ? AND category = ?", user.Id, "task").Count(&msgCount).Error)
	assert.Equal(t, int64(1), msgCount)
}

func TestVoiceCloneFeeConfigValidationAndPersistence(t *testing.T) {
	db := newStudiosTestDB(t)

	def := LoadVoiceCloneFeeConfig(db)
	assert.Equal(t, 0.50, def.ActivationUSD)
	assert.Equal(t, 7, def.ExpiryDays)

	saved, err := SaveVoiceCloneFeeConfig(db, 0.25, 1.50, 14)
	require.NoError(t, err)
	assert.Equal(t, 0.25, saved.CreationUSD)
	assert.Equal(t, 1.50, saved.ActivationUSD)
	assert.Equal(t, 14, saved.ExpiryDays)

	reloaded := LoadVoiceCloneFeeConfig(db)
	assert.Equal(t, 0.25, reloaded.CreationUSD)
	assert.Equal(t, 1.50, reloaded.ActivationUSD)
	assert.Equal(t, 14, reloaded.ExpiryDays)

	_, err = SaveVoiceCloneFeeConfig(db, -1, 1, 7)
	require.Error(t, err)
	_, err = SaveVoiceCloneFeeConfig(db, math.NaN(), 1, 7)
	require.Error(t, err)
	_, err = SaveVoiceCloneFeeConfig(db, 0, 1001, 7)
	require.Error(t, err)
}

func TestSmartDurationSingleAuthoritativeBillingAndTransactionalRollback(t *testing.T) {
	ctx := context.Background()
	db := newStudiosTestDB(t)
	user := seedTestUser(t, db, 105, 500_000)

	prevPrices := ratio_setting.ModelPrice2JSONString()
	prevGroups := ratio_setting.GroupRatio2JSONString()
	t.Cleanup(func() {
		_ = ratio_setting.UpdateModelPriceByJSONString(prevPrices)
		_ = ratio_setting.UpdateGroupRatioByJSONString(prevGroups)
	})
	require.NoError(t, ratio_setting.UpdateGroupRatioByJSONString(`{"default":1}`))
	// Server-side price: $0.002/sec -> 1,000 quota/sec -> 30s cap = 30,000 quota
	require.NoError(t, ratio_setting.UpdateModelPriceByJSONString(`{"seedance-2.0":0.002}`))

	// 1. Gateway-billed executor: SubmitVideoGeneration MUST NOT double-charge users.quota!
	prevExecs := ReplaceExecutors(ExecutorSet{
		Video: func(_ context.Context, req VideoSubmitRequest) (*StudioExecutionResult, error) {
			return &StudioExecutionResult{
				GatewayTaskID:    "gw_sd_1",
				GatewayBilled:    true,
				Protocol:         "task_plugin",
				Status:           TaskStatusQueued,
				Progress:         5,
				PreDeductedQuota: 30_000,
			}, nil
		},
	})
	t.Cleanup(func() { ReplaceExecutors(prevExecs) })

	taskGW, err := SubmitVideoGeneration(ctx, db, user.Id, VideoGenerateRequest{
		ModelName:           "seedance-2.0",
		Flow:                "text",
		Prompt:              "Ocean sunset drone shot",
		Duration:            -1,
		SmartDurationMaxSec: 30,
	})
	require.NoError(t, err)
	assert.Equal(t, int64(30_000), taskGW.PreDeductedQuota)
	var afterGW model.User
	require.NoError(t, db.First(&afterGW, user.Id).Error)
	assert.Equal(t, 500_000, afterGW.Quota, "gateway-billed task must NOT trigger a second studio deduction")

	// 2. Non-gateway-billed executor: derives price strictly from server ratio_setting and pre-deducts ONCE!
	ReplaceExecutors(ExecutorSet{
		Video: func(_ context.Context, req VideoSubmitRequest) (*StudioExecutionResult, error) {
			return &StudioExecutionResult{
				GatewayBilled: false,
				Protocol:      "studio_direct",
				Status:        TaskStatusQueued,
				Progress:      5,
			}, nil
		},
	})
	taskServerPriced, err := SubmitVideoGeneration(ctx, db, user.Id, VideoGenerateRequest{
		ModelName:           "seedance-2.0",
		Flow:                "text",
		Prompt:              "Mountain clouds timelapse",
		Duration:            -1,
		SmartDurationMaxSec: 30,
	})
	require.NoError(t, err)
	assert.Equal(t, int64(30_000), taskServerPriced.PreDeductedQuota)
	var afterServerPriced model.User
	require.NoError(t, db.First(&afterServerPriced, user.Id).Error)
	assert.Equal(t, 470_000, afterServerPriced.Quota)

	// 3. Transactional rollback safety on RefundStudioTaskQuota & SettleSmartDurationTask:
	// If user wallet update fails (e.g. user already at MaxWalletQuota -> ErrWalletQuotaLimitExceeded),
	// the StudioTask row MUST roll back to refund_status='none' and actual_duration_sec=0!
	cappedUser := seedTestUser(t, db, 106, common.MaxWalletQuota)
	stuckRefund := &StudioTask{
		ID:               "svid_rb_refund",
		UserID:           cappedUser.Id,
		Category:         "video",
		ModelName:        "seedance-2.0",
		Status:           TaskStatusFailed,
		PreDeductedQuota: 10_000,
		RefundStatus:     RefundStatusNone,
	}
	require.NoError(t, db.Create(stuckRefund).Error)

	refunded, rbErr := RefundStudioTaskQuota(ctx, db, stuckRefund, "boom")
	require.Error(t, rbErr)
	assert.False(t, refunded)
	var reloadedRefund StudioTask
	require.NoError(t, db.First(&reloadedRefund, "id = ?", stuckRefund.ID).Error)
	assert.Equal(t, RefundStatusNone, reloadedRefund.RefundStatus, "DB status MUST roll back when wallet credit fails")
	assert.Equal(t, int64(0), reloadedRefund.RefundedQuota)

	stuckSettle := &StudioTask{
		ID:                  "svid_rb_settle",
		UserID:              cappedUser.Id,
		Category:            "video",
		ModelName:           "seedance-2.0",
		Status:              TaskStatusSucceeded,
		SmartDuration:       true,
		SmartDurationMaxSec: 30,
		PreDeductedQuota:    30_000,
		RefundStatus:        RefundStatusNone,
	}
	require.NoError(t, db.Create(stuckSettle).Error)

	_, settleRbErr := SettleSmartDurationTask(ctx, db, stuckSettle, 10, 1000, 1.0)
	require.Error(t, settleRbErr)
	var reloadedSettle StudioTask
	require.NoError(t, db.First(&reloadedSettle, "id = ?", stuckSettle.ID).Error)
	assert.Equal(t, 0, reloadedSettle.ActualDurationSec, "actual_duration_sec MUST roll back on wallet error")
	assert.Equal(t, RefundStatusNone, reloadedSettle.RefundStatus)
}

func TestCancelStudioTaskSafeGatewayCoordination(t *testing.T) {
	ctx := context.Background()
	db := newStudiosTestDB(t)
	require.NoError(t, db.AutoMigrate(&model.Task{}))
	user := seedTestUser(t, db, 107, 100_000)

	// Case A: Gateway task already SUCCEEDED -> cancellation refused, zero refund!
	require.NoError(t, db.Create(&model.Task{
		TaskID: "gw_done_1", UserId: user.Id, Status: model.TaskStatusSuccess, Quota: 8_000,
	}).Error)
	studioDone := &StudioTask{
		ID: "svid_gw_done", UserID: user.Id, Category: "video", ModelName: "seedance-2.0",
		GatewayTaskID: "gw_done_1", Protocol: "task_plugin", Status: TaskStatusRunning,
		PreDeductedQuota: 8_000, RefundStatus: RefundStatusNone,
	}
	require.NoError(t, db.Create(studioDone).Error)
	_, err := CancelStudioTask(ctx, db, user.Id, studioDone.ID)
	require.Error(t, err)
	var uA model.User
	require.NoError(t, db.First(&uA, user.Id).Error)
	assert.Equal(t, 100_000, uA.Quota, "already-succeeded gateway task MUST NOT be refunded")

	// Case B: Gateway task already FAILURE with Quota == 0 (already refunded by gateway polling) -> NO double refund!
	require.NoError(t, db.Create(&model.Task{
		TaskID: "gw_already_ref", UserId: user.Id, Status: model.TaskStatusFailure, Quota: 0,
	}).Error)
	studioAlreadyRef := &StudioTask{
		ID: "svid_gw_ref", UserID: user.Id, Category: "video", ModelName: "seedance-2.0",
		GatewayTaskID: "gw_already_ref", Protocol: "task_plugin", Status: TaskStatusRunning,
		PreDeductedQuota: 6_000, RefundStatus: RefundStatusNone,
	}
	require.NoError(t, db.Create(studioAlreadyRef).Error)
	cancelledB, err := CancelStudioTask(ctx, db, user.Id, studioAlreadyRef.ID)
	require.NoError(t, err)
	assert.Equal(t, TaskStatusCancelled, cancelledB.Status)
	assert.Equal(t, RefundStatusRefunded, cancelledB.RefundStatus)
	var uB model.User
	require.NoError(t, db.First(&uB, user.Id).Error)
	assert.Equal(t, 100_000, uB.Quota, "gateway-refunded task MUST NOT credit wallet a second time")

	// Case C: Active gateway task with Quota == 9,000 -> atomically fails gateway task (Quota->0) and refunds ONCE!
	require.NoError(t, db.Create(&model.Task{
		TaskID: "gw_active_1", UserId: user.Id, Status: model.TaskStatusInProgress, Quota: 9_000,
	}).Error)
	studioActive := &StudioTask{
		ID: "svid_gw_active", UserID: user.Id, Category: "video", ModelName: "seedance-2.0",
		GatewayTaskID: "gw_active_1", Protocol: "task_plugin", Status: TaskStatusRunning,
		PreDeductedQuota: 9_000, RefundStatus: RefundStatusNone,
	}
	require.NoError(t, db.Create(studioActive).Error)
	cancelledC, err := CancelStudioTask(ctx, db, user.Id, studioActive.ID)
	require.NoError(t, err)
	assert.Equal(t, TaskStatusCancelled, cancelledC.Status)
	assert.Equal(t, RefundStatusRefunded, cancelledC.RefundStatus)
	var gwAfter model.Task
	require.NoError(t, db.First(&gwAfter, "task_id = ?", "gw_active_1").Error)
	assert.Equal(t, model.TaskStatus(model.TaskStatusFailure), gwAfter.Status)
	assert.Equal(t, 0, gwAfter.Quota)
	var uC model.User
	require.NoError(t, db.First(&uC, user.Id).Error)
	assert.Equal(t, 109_000, uC.Quota)
}
