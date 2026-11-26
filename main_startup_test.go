package main

import (
	"bytes"
	"path/filepath"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestStartupOutOfTheBoxWithoutFundingEnvGates(t *testing.T) {
	dir := t.TempDir()
	dbPath := filepath.Join(dir, "startup-out-of-box.db")

	oldSQLitePath := common.SQLitePath
	oldMaster := common.IsMasterNode
	oldRedis := common.RedisEnabled
	oldBatch := common.BatchUpdateEnabled
	common.SQLitePath = dbPath
	common.IsMasterNode = true
	common.RedisEnabled = false
	t.Setenv("SQL_DSN", "local")
	t.Setenv("LOG_SQL_DSN", "")
	t.Setenv("REDIS_CONN_STRING", "")
	t.Setenv("MEMORY_CACHE_ENABLED", "true")
	t.Setenv("SESSION_SECRET", "startup-test-session-secret-0123456789")
	t.Setenv("CRYPTO_SECRET", "startup-test-crypto-secret-0123456789")

	// Explicitly clear all legacy MOWAN_FUNDING_* env vars.
	for _, key := range []string{
		"MOWAN_FUNDING_MODE",
		"MOWAN_FUNDING_NODE_COUNT",
		"MOWAN_FUNDING_DEPLOYMENT_ID",
		"MOWAN_FUNDING_CANDIDATE_COMMIT",
		"MOWAN_FUNDING_RECONCILIATION_RECEIPT",
		"MOWAN_FUNDING_CAPACITY_RECEIPT",
	} {
		t.Setenv(key, "")
	}

	t.Cleanup(func() {
		common.SQLitePath = oldSQLitePath
		common.IsMasterNode = oldMaster
		common.RedisEnabled = oldRedis
		common.BatchUpdateEnabled = oldBatch
	})

	closeCurrentPools := func() {
		if model.LOG_DB != nil && model.LOG_DB != model.DB {
			if sqlDB, err := model.LOG_DB.DB(); err == nil {
				_ = sqlDB.Close()
			}
		}
		if model.DB != nil {
			if sqlDB, err := model.DB.DB(); err == nil {
				_ = sqlDB.Close()
			}
		}
	}
	t.Cleanup(closeCurrentPools)

	// 1. Fresh master startup initializes sync_db_v1 automatically.
	require.NoError(t, InitResources())
	var mode model.RoutingFundingMode
	require.NoError(t, model.DB.First(&mode, 1).Error)
	assert.Equal(t, model.RoutingFundingSyncDBMode, mode.Mode)
	closeCurrentPools()

	// 2. Peer node startup validates sync_db_v1 without receipts or node-count flags.
	common.IsMasterNode = false
	require.NoError(t, InitResources())
	closeCurrentPools()

	// 3. Startup warning & balance-batch prohibition when BATCH_UPDATE_ENABLED=true.
	var logBuf bytes.Buffer
	common.LogWriterMu.Lock()
	prevWriter := gin.DefaultWriter
	gin.DefaultWriter = &logBuf
	common.LogWriterMu.Unlock()
	t.Cleanup(func() {
		common.LogWriterMu.Lock()
		gin.DefaultWriter = prevWriter
		common.LogWriterMu.Unlock()
	})
	t.Setenv("BATCH_UPDATE_ENABLED", "true")
	startedUpdater := false
	initBatchUpdaterFromEnv(func() { startedUpdater = true })
	assert.True(t, common.BatchUpdateEnabled)
	assert.True(t, startedUpdater)
	assert.Contains(t, logBuf.String(), "WARNING: BATCH_UPDATE_ENABLED=true detected")
	assert.Contains(t, logBuf.String(), "balance batching is permanently disabled")
	assert.True(t, model.FundingDBOnly())
}
