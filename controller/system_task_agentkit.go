package controller

import (
	"context"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/internal/mowan/agentkit"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/service"
)

const (
	SystemTaskTypeMemoryWeeklyTidy = "mowan_memory_weekly_tidy"
	defaultMemoryTidyIntervalHours = 24 * 7
)

type memoryWeeklyTidyHandler struct{}

func (memoryWeeklyTidyHandler) Type() string { return SystemTaskTypeMemoryWeeklyTidy }

func (memoryWeeklyTidyHandler) Enabled() bool {
	return common.GetEnvOrDefaultBool("WORKSPACE_MEMORY_TIDY_ENABLED", true)
}

func (memoryWeeklyTidyHandler) Interval() time.Duration {
	hours := common.GetEnvOrDefault("WORKSPACE_MEMORY_TIDY_INTERVAL_HOURS", defaultMemoryTidyIntervalHours)
	if hours < 1 {
		hours = defaultMemoryTidyIntervalHours
	}
	return time.Duration(hours) * time.Hour
}

func (memoryWeeklyTidyHandler) NewPayload() any { return nil }

func (memoryWeeklyTidyHandler) Run(ctx context.Context, task *model.SystemTask, runnerID string) {
	processed, tidied, err := agentkit.RunWeeklyBackgroundMemoryTidy(ctx, model.DB)
	if err != nil {
		finishSystemTaskHandler(task, runnerID, model.SystemTaskStatusFailed, nil, err)
		return
	}
	finishSystemTaskHandler(task, runnerID, model.SystemTaskStatusSucceeded, map[string]any{
		"processed_users": processed,
		"tidied_users":    tidied,
	}, nil)
}

func init() {
	service.RegisterSystemTaskHandler(memoryWeeklyTidyHandler{})
}
