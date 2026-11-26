package studios

import (
	"context"
	"math"
	"path/filepath"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/internal/mowan/workspace"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting/ratio_setting"
	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
	"time"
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

	require.NoError(t, db.AutoMigrate(
		&model.User{},
		&model.Token{},
		&model.Log{},
		&model.Ability{},
		&model.Channel{},
		&model.Model{},
		&model.Task{},
		&model.Midjourney{},
		&model.SubscriptionPlan{},
		&model.UserSubscription{},
		&model.RoutingHealth{},
		&model.RoutingHealthEvent{},
		&model.RoutingTerminalObservation{},
		&model.RoutingMetricBucket{},
		&model.RoutingMetricLease{},
	))
	require.NoError(t, model.MigrateRoutingFunding(db))
	require.NoError(t, workspace.Migrate(db))

	// Seed one enabled test channel + abilities so real workspace.ResolveUserModelRouting
	// authorizes our test models in group "default".
	ch := &model.Channel{
		Id:     1,
		Name:   "TestGatewayChannel",
		Status: common.ChannelStatusEnabled,
		Group:  "default",
		Models: "gpt-4o,gpt-image-1,seedance-2.0,doubao-seedance-1-5-pro-251215,doubao-seedance-2-0-260128,doubao-seedance-2-5-260628,tts-1-hd,suno-v4,music-2.5-plus",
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
		SmartDurationMaxSec: 30, // Server resolves seedance-2.0 true cap = 15s (NOT hardcoded 30s!)
	})
	require.NoError(t, err)
	assert.Equal(t, 15, taskServerPriced.SmartDurationMaxSec)
	assert.Equal(t, int64(15_000), taskServerPriced.PreDeductedQuota)
	var afterServerPriced model.User
	require.NoError(t, db.First(&afterServerPriced, user.Id).Error)
	assert.Equal(t, 485_000, afterServerPriced.Quota)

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

// TestGatewayRoutingFundingSyncCancelSubscriptionAndSmartDuration verifies BILL-1, BILL-2, and BILL-3:
//  1. BILL-1: SyncStudioTask NEVER double-refunds a smart-routed task against FinalizeTaskFunding;
//     unconfirmed local failures stay refund_status='pending' without touching users.quota, and
//     confirmed failures finalize through service.RefundTaskQuota / model.FinalizeTaskFunding ONCE.
//  2. BILL-2: CancelStudioTask respects mowan_routing_funding_sessions (Case B + Case C -> zero
//     double-refund, zero ErrRoutingTerminalUnconfirmed on ObserveRoutingTerminal) AND returns
//     subscription-funded quota to UserSubscription (NEVER minting cash users.quota!).
//  3. BILL-3: ResolveSmartDurationMaxSec aligns with Doubao Seedance caps (1.5=12s, 2.0=15s, 2.5=30s);
//     a 15s Seedance 2.0 producing full 15s yields 0 refund (NOT 50%), and 6s actual output refunds
//     exact 9s ONCE via FinalizeTaskFunding with zero double-refund against RoutingFundingSession.
func TestGatewayRoutingFundingSyncCancelSubscriptionAndSmartDuration(t *testing.T) {
	ctx := context.Background()
	db := newStudiosTestDB(t)
	now := time.Now().Unix()

	// Verify per-model server Smart Duration caps (BILL-3).
	assert.Equal(t, 12, ResolveSmartDurationMaxSec("doubao-seedance-1-5-pro-251215"))
	assert.Equal(t, 12, ResolveSmartDurationMaxSec("doubao-seedance-1-0-pro-250528"))
	assert.Equal(t, 15, ResolveSmartDurationMaxSec("doubao-seedance-2-0-260128"))
	assert.Equal(t, 30, ResolveSmartDurationMaxSec("doubao-seedance-2-5-260628"))

	// Helper to seed a smart-routed task with real RoutingSubmission + RoutingFundingSession (+ optional observation).
	seedSmartRoutedTask := func(
		userID int,
		taskID string,
		upstreamID string,
		fundID string,
		subID string,
		status model.TaskStatus,
		quota int,
		source string,
		subscriptionID int,
		confirmed bool,
		withObservation bool,
	) *model.Task {
		t.Helper()
		var receipt *model.RoutingTaskTerminalReceipt
		if confirmed && (status == model.TaskStatusFailure || status == model.TaskStatusSuccess) {
			receipt = &model.RoutingTaskTerminalReceipt{
				Status:     string(status),
				ObservedAt: now,
			}
		}
		gw := &model.Task{
			TaskID:     taskID,
			UserId:     userID,
			Group:      "default",
			ChannelId:  1,
			Status:     status,
			Quota:      quota,
			SubmitTime: now - 30,
			Properties: model.Properties{
				OriginModelName: "doubao-seedance-2-0-260128",
			},
			PrivateData: model.TaskPrivateData{
				UpstreamTaskID:  upstreamID,
				BillingSource:   source,
				SubscriptionId:  subscriptionID,
				RoutingTerminal: receipt,
			},
		}
		require.NoError(t, db.Create(gw).Error)

		fund := &model.RoutingFundingSession{
			FundingID:      fundID,
			UserID:         userID,
			TokenID:        0,
			Source:         source,
			SubscriptionID: subscriptionID,
			Quota:          quota,
			Status:         "reserved",
		}
		require.NoError(t, db.Create(fund).Error)

		metricKey := model.RoutingMetricKey{
			ClientModel:   "doubao-seedance-2-0-260128",
			BusinessGroup: "default",
			ProtocolClass: "async",
			ProviderKey:   "plugin:doubao:1",
			OperationKey:  "video.create",
		}
		submission := &model.RoutingSubmission{
			SubmissionID:   subID,
			RequestID:      "req_" + subID,
			AttemptNo:      1,
			FundingID:      fundID,
			OperationID:    fundID + ":reserve",
			UserID:         userID,
			ClientModel:    metricKey.ClientModel,
			BusinessGroup:  metricKey.BusinessGroup,
			ProtocolClass:  metricKey.ProtocolClass,
			ProviderKey:    metricKey.ProviderKey,
			OperationKey:   metricKey.OperationKey,
			ChannelID:      1,
			State:          "accepted",
			Version:        2,
			Quota:          quota,
			UpstreamTaskID: upstreamID,
			LocalTaskID:    gw.ID,
			LocalTaskKind:  "task",
		}
		require.NoError(t, db.Create(submission).Error)

		if withObservation {
			require.NoError(t, (model.RoutingMetricsStore{DB: db}).SaveTerminalSubmission(metricKey, subID, 1, "accepted", taskID, time.Time{}))
		}
		return gw
	}

	// =========================================================================
	// 1. BILL-1: SyncStudioTask race vs FinalizeTaskFunding
	// =========================================================================
	user1 := seedTestUser(t, db, 111, 100_000)

	// 1a. Unconfirmed FAILURE (RoutingTerminal == nil, RoutingFundingSession still reserved):
	// SyncStudioTask MUST mark refund_status='pending' and NOT touch users.quota!
	gwUnconfirmed := seedSmartRoutedTask(user1.Id, "gw_b1_unconf", "up_b1_unconf", "fund_b1_unconf", "sub_b1_unconf",
		model.TaskStatusFailure, 9_000, "wallet", 0, false, false)
	stUnconfirmed := &StudioTask{
		ID: "svid_b1_unconf", UserID: user1.Id, Category: "video", ModelName: "doubao-seedance-2-0-260128",
		GatewayTaskID: gwUnconfirmed.TaskID, Protocol: "task_plugin", Status: TaskStatusRunning,
		PreDeductedQuota: 9_000, RefundStatus: RefundStatusNone,
	}
	require.NoError(t, db.Create(stUnconfirmed).Error)

	prevExecs := ReplaceExecutors(ExecutorSet{
		TaskSync: func(_ context.Context, _ int, _ string, gwID string) (*GatewayTaskSyncResult, error) {
			var tRow model.Task
			if err := db.First(&tRow, "task_id = ?", gwID).Error; err != nil {
				return &GatewayTaskSyncResult{Found: false}, nil
			}
			_, hasSess, fStatus, fQuota, _ := inspectGatewayFundingSession(ctx, db, tRow.ID, "task")
			res := &GatewayTaskSyncResult{
				Found:            true,
				FundingFinalized: hasSess && (fStatus == "refunded" || fStatus == "settled"),
				GatewayRefunded:  hasSess && fStatus == "refunded",
				SettledQuota:     fQuota,
			}
			if tRow.Status == model.TaskStatusFailure {
				res.Status = TaskStatusFailed
				res.Progress = 100
				res.UpstreamError = "upstream timeout"
			} else if tRow.Status == model.TaskStatusSuccess {
				res.Status = TaskStatusSucceeded
				res.Progress = 100
			} else {
				res.Status = TaskStatusRunning
			}
			return res, nil
		},
	})
	t.Cleanup(func() { ReplaceExecutors(prevExecs) })

	require.NoError(t, SyncStudioTask(ctx, db, stUnconfirmed))
	assert.Equal(t, TaskStatusFailed, stUnconfirmed.Status)
	assert.Equal(t, RefundStatusPending, stUnconfirmed.RefundStatus, "unconfirmed journaled failure must remain pending")
	var u1AfterUnconf model.User
	require.NoError(t, db.First(&u1AfterUnconf, user1.Id).Error)
	assert.Equal(t, 100_000, u1AfterUnconf.Quota, "must NOT directly credit users.quota while funding is unconfirmed")

	// 1b. Confirmed FAILURE (RoutingTerminal != nil, RoutingFundingSession still reserved):
	// SyncStudioTask delegates through service.RefundTaskQuota -> FinalizeTaskFunding ONCE;
	// subsequent gateway polling RefundTaskQuota / FinalizeTaskFunding MUST replay (0 double-refund!).
	gwConfirmed := seedSmartRoutedTask(user1.Id, "gw_b1_conf", "up_b1_conf", "fund_b1_conf", "sub_b1_conf",
		model.TaskStatusFailure, 9_000, "wallet", 0, true, false)
	stConfirmed := &StudioTask{
		ID: "svid_b1_conf", UserID: user1.Id, Category: "video", ModelName: "doubao-seedance-2-0-260128",
		GatewayTaskID: gwConfirmed.TaskID, Protocol: "task_plugin", Status: TaskStatusRunning,
		PreDeductedQuota: 9_000, RefundStatus: RefundStatusNone,
	}
	require.NoError(t, db.Create(stConfirmed).Error)

	require.NoError(t, SyncStudioTask(ctx, db, stConfirmed))
	assert.Equal(t, RefundStatusRefunded, stConfirmed.RefundStatus)
	var u1AfterConf model.User
	require.NoError(t, db.First(&u1AfterConf, user1.Id).Error)
	assert.Equal(t, 109_000, u1AfterConf.Quota, "exact single refund (+9,000)")

	var fundB1 model.RoutingFundingSession
	require.NoError(t, db.First(&fundB1, "funding_id = ?", "fund_b1_conf").Error)
	assert.Equal(t, "refunded", fundB1.Status)
	assert.Equal(t, 0, fundB1.Quota)

	// Simulate gateway task_polling calling RefundTaskQuota right afterward -> MUST replay with 0 extra credit!
	assert.True(t, service.RefundTaskQuota(ctx, gwConfirmed, "polling failure"))
	var u1AfterPollReplay model.User
	require.NoError(t, db.First(&u1AfterPollReplay, user1.Id).Error)
	assert.Equal(t, 109_000, u1AfterPollReplay.Quota, "gateway polling replay MUST NOT double-refund")

	// =========================================================================
	// 2. BILL-2: CancelStudioTask with RoutingFundingSession + Observation + Subscription
	// =========================================================================
	user2 := seedTestUser(t, db, 112, 200_000)

	// 2a. Case B (already FAILURE, confirmed RoutingTerminal, FundingSession still reserved):
	gwCaseB := seedSmartRoutedTask(user2.Id, "gw_b2_caseb", "up_b2_caseb", "fund_b2_caseb", "sub_b2_caseb",
		model.TaskStatusFailure, 8_000, "wallet", 0, true, false)
	stCaseB := &StudioTask{
		ID: "svid_b2_caseb", UserID: user2.Id, Category: "video", ModelName: "doubao-seedance-2-0-260128",
		GatewayTaskID: gwCaseB.TaskID, Protocol: "task_plugin", Status: TaskStatusRunning,
		PreDeductedQuota: 8_000, RefundStatus: RefundStatusNone,
	}
	require.NoError(t, db.Create(stCaseB).Error)

	cancelledCaseB, err := CancelStudioTask(ctx, db, user2.Id, stCaseB.ID)
	require.NoError(t, err)
	assert.Equal(t, TaskStatusCancelled, cancelledCaseB.Status)
	assert.Equal(t, RefundStatusRefunded, cancelledCaseB.RefundStatus)
	var u2AfterB model.User
	require.NoError(t, db.First(&u2AfterB, user2.Id).Error)
	assert.Equal(t, 208_000, u2AfterB.Quota)
	opB, err := model.FinalizeTaskFunding(gwCaseB, 0, true)
	require.NoError(t, err)
	assert.True(t, opB.Replay, "subsequent FinalizeTaskFunding must replay cleanly")
	require.NoError(t, db.First(&u2AfterB, user2.Id).Error)
	assert.Equal(t, 208_000, u2AfterB.Quota, "zero double-refund on Case B")

	// 2b. Case C (active IN_PROGRESS, RoutingSubmission + FundingSession + TerminalObservation):
	gwCaseC := seedSmartRoutedTask(user2.Id, "gw_b2_casec", "up_b2_casec", "fund_b2_casec", "sub_b2_casec",
		model.TaskStatusInProgress, 11_000, "wallet", 0, false, true)
	stCaseC := &StudioTask{
		ID: "svid_b2_casec", UserID: user2.Id, Category: "video", ModelName: "doubao-seedance-2-0-260128",
		GatewayTaskID: gwCaseC.TaskID, Protocol: "task_plugin", Status: TaskStatusRunning,
		PreDeductedQuota: 11_000, RefundStatus: RefundStatusNone,
	}
	require.NoError(t, db.Create(stCaseC).Error)

	cancelledCaseC, err := CancelStudioTask(ctx, db, user2.Id, stCaseC.ID)
	require.NoError(t, err)
	assert.Equal(t, TaskStatusCancelled, cancelledCaseC.Status)
	assert.Equal(t, RefundStatusRefunded, cancelledCaseC.RefundStatus)

	var fundC model.RoutingFundingSession
	require.NoError(t, db.First(&fundC, "funding_id = ?", "fund_b2_casec").Error)
	assert.Equal(t, "refunded", fundC.Status, "FundingSession MUST be finalized to refunded on Case C cancel")
	assert.Equal(t, 0, fundC.Quota)

	var u2AfterC model.User
	require.NoError(t, db.First(&u2AfterC, user2.Id).Error)
	assert.Equal(t, 219_000, u2AfterC.Quota, "exact single refund (+11,000)")

	// Routing recovery ObserveRoutingTerminal MUST succeed with ZERO ErrRoutingTerminalUnconfirmed!
	recorded, obsErr := (model.RoutingMetricsStore{DB: db}).ObserveRoutingTerminal("sub_b2_casec", "test-boot-1", nil, time.Time{})
	require.NoError(t, obsErr, "Case C cancel MUST write valid RoutingTerminal receipt so recovery never fails")
	assert.True(t, recorded)

	// 2c. Subscription-funded task cancel: MUST return quota to UserSubscription and NEVER mint cash users.quota!
	userSub := seedTestUser(t, db, 113, 50_000)
	plan := &model.SubscriptionPlan{Title: "Pro", TotalAmount: 100_000, Enabled: true}
	require.NoError(t, db.Create(plan).Error)
	subRow := &model.UserSubscription{
		UserId:      userSub.Id,
		PlanId:      plan.Id,
		Status:      "active",
		AmountTotal: 100_000,
		AmountUsed:  12_000, // 12,000 pre-consumed for this task
		StartTime:   now - 3600,
		EndTime:     now + 86400,
	}
	require.NoError(t, db.Create(subRow).Error)
	require.NoError(t, db.Create(&model.SubscriptionPreConsumeRecord{
		RequestId:          "fund_b2_sub",
		UserId:             userSub.Id,
		UserSubscriptionId: subRow.Id,
		PreConsumed:        12_000,
		Status:             "consumed",
	}).Error)

	gwSub := seedSmartRoutedTask(userSub.Id, "gw_b2_sub", "up_b2_sub", "fund_b2_sub", "sub_b2_sub",
		model.TaskStatusInProgress, 12_000, "subscription", subRow.Id, false, false)
	stSub := &StudioTask{
		ID: "svid_b2_sub", UserID: userSub.Id, Category: "video", ModelName: "doubao-seedance-2-0-260128",
		GatewayTaskID: gwSub.TaskID, Protocol: "task_plugin", Status: TaskStatusRunning,
		PreDeductedQuota: 12_000, RefundStatus: RefundStatusNone,
	}
	require.NoError(t, db.Create(stSub).Error)

	cancelledSub, err := CancelStudioTask(ctx, db, userSub.Id, stSub.ID)
	require.NoError(t, err)
	assert.Equal(t, TaskStatusCancelled, cancelledSub.Status)
	assert.Equal(t, RefundStatusRefunded, cancelledSub.RefundStatus)

	var uSubAfter model.User
	require.NoError(t, db.First(&uSubAfter, userSub.Id).Error)
	assert.Equal(t, 50_000, uSubAfter.Quota, "cancelling subscription-funded task MUST NOT mint cash users.quota!")
	var subAfter model.UserSubscription
	require.NoError(t, db.First(&subAfter, subRow.Id).Error)
	assert.Equal(t, int64(0), subAfter.AmountUsed, "subscription quota MUST be returned to UserSubscription")

	// =========================================================================
	// 3. BILL-3: Seedance 2.0 (15s cap) Full 15s (0 refund) & Short 6s (9s refund ONCE)
	// =========================================================================
	user3 := seedTestUser(t, db, 114, 300_000)

	// 3a. 15s Seedance 2.0 produces full 15s output -> 0 refund (NOT 50%!)
	gwFull15 := seedSmartRoutedTask(user3.Id, "gw_b3_full15", "up_b3_full15", "fund_b3_full15", "sub_b3_full15",
		model.TaskStatusSuccess, 15_000, "wallet", 0, true, false)
	stFull15 := &StudioTask{
		ID: "svid_b3_full15", UserID: user3.Id, Category: "video", ModelName: "doubao-seedance-2-0-260128",
		GatewayTaskID: gwFull15.TaskID, Protocol: "task_plugin", Status: TaskStatusRunning,
		SmartDuration: true, SmartDurationMaxSec: ResolveSmartDurationMaxSec("doubao-seedance-2-0-260128"),
		PreDeductedQuota: 15_000, RefundStatus: RefundStatusNone,
	}
	require.NoError(t, db.Create(stFull15).Error)

	// 3b. 15s Seedance 2.0 produces short 6s output -> exact 9s (9,000 quota) refund ONCE via FinalizeTaskFunding!
	gwShort6 := seedSmartRoutedTask(user3.Id, "gw_b3_short6", "up_b3_short6", "fund_b3_short6", "sub_b3_short6",
		model.TaskStatusSuccess, 15_000, "wallet", 0, true, false)
	stShort6 := &StudioTask{
		ID: "svid_b3_short6", UserID: user3.Id, Category: "video", ModelName: "doubao-seedance-2-0-260128",
		GatewayTaskID: gwShort6.TaskID, Protocol: "task_plugin", Status: TaskStatusRunning,
		SmartDuration: true, SmartDurationMaxSec: ResolveSmartDurationMaxSec("doubao-seedance-2-0-260128"),
		PreDeductedQuota: 15_000, RefundStatus: RefundStatusNone,
	}
	require.NoError(t, db.Create(stShort6).Error)

	ReplaceExecutors(ExecutorSet{
		TaskSync: func(_ context.Context, _ int, _ string, gwID string) (*GatewayTaskSyncResult, error) {
			if gwID == gwFull15.TaskID {
				return &GatewayTaskSyncResult{
					Found:             true,
					Status:            TaskStatusSucceeded,
					Progress:          100,
					ActualDurationSec: 15,
					SettledQuota:      15_000,
				}, nil
			}
			if gwID == gwShort6.TaskID {
				return &GatewayTaskSyncResult{
					Found:             true,
					Status:            TaskStatusSucceeded,
					Progress:          100,
					ActualDurationSec: 6,
					SettledQuota:      15_000,
				}, nil
			}
			return &GatewayTaskSyncResult{Found: false}, nil
		},
	})

	require.NoError(t, SyncStudioTask(ctx, db, stFull15))
	assert.Equal(t, 15, stFull15.ActualDurationSec)
	assert.Equal(t, int64(15_000), stFull15.SettledQuota)
	assert.Equal(t, int64(0), stFull15.RefundedQuota, "15s Seedance 2.0 producing 15s video MUST yield 0 refund")
	assert.Equal(t, RefundStatusNone, stFull15.RefundStatus)
	var u3After15 model.User
	require.NoError(t, db.First(&u3After15, user3.Id).Error)
	assert.Equal(t, 300_000, u3After15.Quota)
	var fundFull15 model.RoutingFundingSession
	require.NoError(t, db.First(&fundFull15, "funding_id = ?", "fund_b3_full15").Error)
	assert.Equal(t, "settled", fundFull15.Status)
	assert.Equal(t, 15_000, fundFull15.Quota)

	require.NoError(t, SyncStudioTask(ctx, db, stShort6))
	assert.Equal(t, 6, stShort6.ActualDurationSec)
	assert.Equal(t, int64(6_000), stShort6.SettledQuota)
	assert.Equal(t, int64(9_000), stShort6.RefundedQuota, "15s Seedance 2.0 producing 6s video MUST refund exact 9s (9,000 quota)")
	assert.Equal(t, RefundStatusPartialRefunded, stShort6.RefundStatus)
	var u3After6 model.User
	require.NoError(t, db.First(&u3After6, user3.Id).Error)
	assert.Equal(t, 309_000, u3After6.Quota, "exact single +9,000 wallet credit")
	var fundShort6 model.RoutingFundingSession
	require.NoError(t, db.First(&fundShort6, "funding_id = ?", "fund_b3_short6").Error)
	assert.Equal(t, "settled", fundShort6.Status)
	assert.Equal(t, 6_000, fundShort6.Quota)

	// Replaying FinalizeTaskFunding after SyncStudioTask MUST replay cleanly with 0 double-refund!
	opShort6, err := model.FinalizeTaskFunding(gwShort6, 6_000, false)
	require.NoError(t, err)
	assert.True(t, opShort6.Replay)
	require.NoError(t, db.First(&u3After6, user3.Id).Error)
	assert.Equal(t, 309_000, u3After6.Quota)
}
