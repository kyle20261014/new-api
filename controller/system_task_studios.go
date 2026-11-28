package controller

import (
	"context"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/internal/mowan/studios"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/service"
)

type clonedVoiceExpiryHandler struct{}

func (clonedVoiceExpiryHandler) Type() string { return studios.SystemTaskTypeClonedVoiceExpiry }

func (clonedVoiceExpiryHandler) Enabled() bool {
	return common.GetEnvOrDefaultBool("WORKSPACE_CLONED_VOICE_EXPIRY_ENABLED", true)
}

func (clonedVoiceExpiryHandler) Interval() time.Duration {
	minutes := common.GetEnvOrDefault("WORKSPACE_CLONED_VOICE_EXPIRY_INTERVAL_MINUTES", 60)
	if minutes < 5 {
		minutes = 5
	}
	return time.Duration(minutes) * time.Minute
}

func (clonedVoiceExpiryHandler) NewPayload() any { return nil }

func (clonedVoiceExpiryHandler) Run(ctx context.Context, task *model.SystemTask, runnerID string) {
	expiredCount, err := studios.ExpireUnusedClonedVoices(ctx, model.DB, time.Now())
	if err != nil {
		finishSystemTaskHandler(task, runnerID, model.SystemTaskStatusFailed, nil, err)
		return
	}
	finishSystemTaskHandler(task, runnerID, model.SystemTaskStatusSucceeded, map[string]any{
		"expired_cloned_voices": expiredCount,
	}, nil)
}

// RegisterStudiosSystemTasks registers the 7-day unused cloned voice expiry cleanup job (A15).
func RegisterStudiosSystemTasks() {
	service.RegisterSystemTaskHandler(clonedVoiceExpiryHandler{})
}
