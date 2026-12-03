package studios

import (
	"github.com/QuantumNous/new-api/middleware"
	"github.com/gin-gonic/gin"
)

// RegisterRoutes mounts all user-authenticated Wave-3 multimodal studio endpoints
// under /api/mowan/workspace/studios/* (inheriting DisableCache, UserAuth, audit & rate limits).
func RegisterRoutes(api *gin.RouterGroup) {
	grp := api.Group("/mowan/workspace/studios", middleware.DisableCache(), middleware.UserAuth())

	// A12 — Unified Async Task Center
	grp.GET("/tasks", HandleListTasks)
	grp.GET("/tasks/:id", HandleGetTask)
	grp.POST("/tasks/:id/cancel", HandleCancelTask)
	grp.POST("/tasks/:id/save-asset", HandleSaveTaskOutputToAssets)
	grp.POST("/tasks/batch-delete", HandleBatchDeleteTasks)
	grp.POST("/tasks/clear", HandleClearTasks)

	// A13 — Image Studio
	grp.POST("/image/generate", middleware.UserCriticalRateLimit("workspace-studio-image"), HandleImageGenerate)

	// A14 — Video Studio
	grp.POST("/video/generate", middleware.UserCriticalRateLimit("workspace-studio-video"), HandleVideoGenerate)
	grp.POST("/video/remix", middleware.UserCriticalRateLimit("workspace-studio-video"), HandleVideoRemix)

	// A13 & A14 — 3-Column AI Prompt Expert Studio
	grp.GET("/prompt-experts", HandleListPromptExperts)
	grp.POST("/prompt-experts", HandleCreatePromptExpert)
	grp.PUT("/prompt-experts/:id", HandleUpdatePromptExpert)
	grp.DELETE("/prompt-experts/:id", HandleDeletePromptExpert)
	grp.GET("/prompt-experts/history", HandleListPromptExpertHistory)
	grp.POST("/prompt-experts/generate", middleware.UserCriticalRateLimit("workspace-studio-expert"), HandleGenerateExpertPrompt)
	grp.POST("/prompt-experts/optimize", middleware.UserCriticalRateLimit("workspace-studio-expert"), HandleOptimizeExpertPrompt)

	// A15 — Audio Studio, Structured AI Lyrics, 40-Voice Picker & Dual-Slot Voice Clone
	grp.POST("/audio/generate-lyrics", middleware.UserCriticalRateLimit("workspace-studio-lyrics"), HandleGenerateLyrics)
	grp.POST("/audio/music", middleware.UserCriticalRateLimit("workspace-studio-music"), HandleMusicGenerate)
	grp.POST("/audio/tts", middleware.UserCriticalRateLimit("workspace-studio-tts"), HandleTTSGenerate)
	grp.GET("/voices", HandleListVoices)
	grp.POST("/voices/clone", middleware.UserCriticalRateLimit("workspace-studio-voice-clone"), HandleCreateClonedVoice)
	grp.DELETE("/voices/:id", HandleDeleteClonedVoice)

	// Voice preview audio accepts standard Authorization headers (including PATs with profile:read),
	// dashboard cookies, or path-bound HMAC signatures so browser <audio src="..."> plays cleanly.
	api.GET("/mowan/workspace/studios/voices/sample/:voice_id", middleware.DisableCache(), middleware.WorkspaceMediaAuth(), HandleVoicePreviewSample)
}
