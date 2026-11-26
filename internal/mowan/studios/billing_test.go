package studios

import (
	"context"
	"math"
	"path/filepath"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/internal/mowan/workspace"
	"github.com/QuantumNous/new-api/model"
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
