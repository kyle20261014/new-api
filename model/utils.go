package model

import (
	"errors"
	"math"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/common"

	"github.com/bytedance/gopkg/util/gopool"
	"gorm.io/gorm"
)

const (
	BatchUpdateTypeUserQuota = iota
	BatchUpdateTypeTokenQuota
	BatchUpdateTypeUsedQuota
	BatchUpdateTypeChannelUsedQuota
	BatchUpdateTypeRequestCount
	BatchUpdateTypeCount // if you add a new type, you need to add a new map and a new lock
)

var batchUpdateStores []map[int]int
var batchUpdateLocks []sync.Mutex

type unlimitedTokenStatDelta struct {
	usedQuota    int
	accessedTime int64
}

var (
	unlimitedTokenStatsMu   sync.Mutex
	unlimitedTokenStats     = make(map[int]unlimitedTokenStatDelta)
	unlimitedTokenFlusherMu sync.Mutex
	unlimitedTokenStopCh    chan struct{}
	unlimitedTokenDoneCh    chan struct{}
)

func init() {
	for range BatchUpdateTypeCount {
		batchUpdateStores = append(batchUpdateStores, make(map[int]int))
		batchUpdateLocks = append(batchUpdateLocks, sync.Mutex{})
	}
}

func InitBatchUpdater() {
	gopool.Go(func() {
		for {
			time.Sleep(time.Duration(common.BatchUpdateInterval) * time.Second)
			batchUpdate()
		}
	})
}

func addNewRecord(type_ int, id int, value int) {
	batchUpdateLocks[type_].Lock()
	defer batchUpdateLocks[type_].Unlock()
	old, ok := batchUpdateStores[type_][id]
	if !ok {
		batchUpdateStores[type_][id] = value
		return
	}

	sum := old + value
	if (value > 0 && sum < old) || (value < 0 && sum > old) {
		common.SysError(common.LogText("batch update overflow: type=%d id=%d old=%d value=%d", type_, id, old, value))
		if value > 0 {
			sum = math.MaxInt
		} else {
			sum = math.MinInt
		}
	}
	batchUpdateStores[type_][id] = sum
}

func batchUpdate() {
	// check if there's any data to update
	hasData := false
	for i := range BatchUpdateTypeCount {
		batchUpdateLocks[i].Lock()
		if len(batchUpdateStores[i]) > 0 {
			hasData = true
			batchUpdateLocks[i].Unlock()
			break
		}
		batchUpdateLocks[i].Unlock()
	}

	if !hasData {
		return
	}

	common.SysLog(common.LogText("batch update started"))
	stores := make([]map[int]int, BatchUpdateTypeCount)
	for i := range BatchUpdateTypeCount {
		batchUpdateLocks[i].Lock()
		stores[i] = batchUpdateStores[i]
		batchUpdateStores[i] = make(map[int]int)
		batchUpdateLocks[i].Unlock()
	}

	if len(stores[BatchUpdateTypeUserQuota]) > 0 || len(stores[BatchUpdateTypeTokenQuota]) > 0 {
		common.SysError(common.LogText("refusing to apply balance batch update (user=%d token=%d); primary database is authoritative", len(stores[BatchUpdateTypeUserQuota]), len(stores[BatchUpdateTypeTokenQuota])))
	}

	for key, value := range stores[BatchUpdateTypeChannelUsedQuota] {
		updateChannelUsedQuota(key, value)
	}

	usedQuotaStore := stores[BatchUpdateTypeUsedQuota]
	requestCountStore := stores[BatchUpdateTypeRequestCount]

	userIDs := make(map[int]struct{}, len(usedQuotaStore)+len(requestCountStore))
	for key := range usedQuotaStore {
		userIDs[key] = struct{}{}
	}
	for key := range requestCountStore {
		userIDs[key] = struct{}{}
	}
	for key := range userIDs {
		usedDelta := usedQuotaStore[key]
		reqDelta := requestCountStore[key]
		if usedDelta == 0 && reqDelta == 0 {
			continue
		}
		updateUserUsedQuotaAndRequestCount(key, usedDelta, reqDelta)
	}
	common.SysLog(common.LogText("batch update finished"))
}

// RecordUnlimitedTokenUsage accumulates non-balance usage statistics for an
// unlimited-quota token outside the billing transaction critical path.
func RecordUnlimitedTokenUsage(tokenID int, delta int) {
	if tokenID <= 0 || delta == 0 {
		return
	}
	now := common.GetTimestamp()
	unlimitedTokenStatsMu.Lock()
	cur := unlimitedTokenStats[tokenID]
	sum := cur.usedQuota + delta
	if (delta > 0 && sum < cur.usedQuota) || (delta < 0 && sum > cur.usedQuota) {
		common.SysError(common.LogText("unlimited token stats overflow: id=%d old=%d delta=%d", tokenID, cur.usedQuota, delta))
		if delta > 0 {
			sum = math.MaxInt
		} else {
			sum = math.MinInt
		}
	}
	if now > cur.accessedTime {
		cur.accessedTime = now
	}
	cur.usedQuota = sum
	unlimitedTokenStats[tokenID] = cur
	unlimitedTokenStatsMu.Unlock()
}

// FlushUnlimitedTokenStats persists pending unlimited-token usage statistics.
func FlushUnlimitedTokenStats() {
	unlimitedTokenStatsMu.Lock()
	if len(unlimitedTokenStats) == 0 {
		unlimitedTokenStatsMu.Unlock()
		return
	}
	pending := unlimitedTokenStats
	unlimitedTokenStats = make(map[int]unlimitedTokenStatDelta)
	unlimitedTokenStatsMu.Unlock()

	if DB == nil {
		return
	}
	for tokenID, stat := range pending {
		if stat.usedQuota == 0 && stat.accessedTime == 0 {
			continue
		}
		updates := map[string]any{
			"used_quota": gorm.Expr("used_quota + ?", stat.usedQuota),
		}
		if stat.accessedTime > 0 {
			updates["accessed_time"] = stat.accessedTime
		}
		if err := DB.Unscoped().Model(&Token{}).Where("id = ?", tokenID).Updates(updates).Error; err != nil {
			common.SysError(common.LogText("failed to flush unlimited token stats (id=%d): %s", tokenID, err.Error()))
		}
	}
}

func StartUnlimitedTokenStatsFlusher() {
	unlimitedTokenFlusherMu.Lock()
	if unlimitedTokenStopCh != nil {
		unlimitedTokenFlusherMu.Unlock()
		return
	}
	stopCh := make(chan struct{})
	doneCh := make(chan struct{})
	unlimitedTokenStopCh = stopCh
	unlimitedTokenDoneCh = doneCh
	unlimitedTokenFlusherMu.Unlock()

	interval := common.BatchUpdateInterval
	if interval <= 0 {
		interval = 5
	}
	gopool.Go(func() {
		defer close(doneCh)
		ticker := time.NewTicker(time.Duration(interval) * time.Second)
		defer ticker.Stop()
		for {
			select {
			case <-ticker.C:
				FlushUnlimitedTokenStats()
			case <-stopCh:
				FlushUnlimitedTokenStats()
				return
			}
		}
	})
}

func StopUnlimitedTokenStatsFlusher() {
	unlimitedTokenFlusherMu.Lock()
	stopCh := unlimitedTokenStopCh
	doneCh := unlimitedTokenDoneCh
	unlimitedTokenStopCh = nil
	unlimitedTokenDoneCh = nil
	unlimitedTokenFlusherMu.Unlock()
	if stopCh != nil {
		close(stopCh)
		<-doneCh
		return
	}
	FlushUnlimitedTokenStats()
}

func resetUnlimitedTokenStatsForTest() {
	unlimitedTokenStatsMu.Lock()
	unlimitedTokenStats = make(map[int]unlimitedTokenStatDelta)
	unlimitedTokenStatsMu.Unlock()
}

func RecordExist(err error) (bool, error) {
	if err == nil {
		return true, nil
	}
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return false, nil
	}
	return false, err
}

func shouldUpdateRedis(fromDB bool, err error) bool {
	return common.RedisEnabled && fromDB && err == nil
}
