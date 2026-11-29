package workspace

import (
	"github.com/QuantumNous/new-api/middleware"
	"github.com/gin-gonic/gin"
)

// RegisterChatAssetRoutes mounts Wave-2 cloud-chat-and-assets endpoints onto the
// authenticated /api/mowan/workspace router group (inheriting DisableCache, UserAuth,
// audit, and rate-limit middleware cleanly).
func RegisterChatAssetRoutes(ws *gin.RouterGroup) {
	// A5 — Unified User Asset Library (W-35 batch delete & reference check, W-53 QR upload sessions)
	ws.GET("/assets", ListAssets)
	ws.POST("/assets/upload", middleware.UserCriticalRateLimit("workspace-asset-upload"), UploadAsset)
	ws.POST("/assets/text", middleware.UserCriticalRateLimit("workspace-asset-text"), CreateTextAssetHandler)
	ws.POST("/assets/batch-delete", BatchDeleteAssets)
	ws.POST("/assets/references", BatchCheckAssetReferences)
	ws.POST("/assets/qr-sessions", middleware.UserCriticalRateLimit("workspace-qr-session"), CreateQRUploadSessionHandler)
	ws.GET("/assets/qr-sessions/:token", GetQRUploadSessionHandler)
	ws.GET("/assets/:id/references", GetAssetReferences)
	ws.GET("/assets/:id", GetAsset)
	ws.PUT("/assets/:id", UpdateAsset)
	ws.DELETE("/assets/:id", DeleteAsset)

	// A6 / A7 / A8 — Cloud Multi-Conversation Streaming, Message Actions, History & Export
	ws.GET("/conversations", ListConversations)
	ws.POST("/conversations", CreateConversation)
	ws.POST("/conversations/stream", CreateAndSendMessageStream)
	ws.POST("/conversations/batch-delete", BatchDeleteConversations)
	ws.POST("/conversations/merge", MergeConversations)
	ws.GET("/conversations/:id", GetConversation)
	ws.PUT("/conversations/:id", UpdateConversation)
	ws.DELETE("/conversations/:id", DeleteConversation)
	ws.POST("/conversations/:id/transfer", TransferConversation)
	ws.POST("/conversations/:id/turns/batch-delete", BatchDeleteTurns)
	ws.GET("/conversations/:id/export", ExportConversation)
	ws.POST("/conversations/:id/messages/stream", SendMessageStream)
	ws.POST("/conversations/:id/messages/:msgId/stop", StopMessageStream)
	ws.DELETE("/conversations/:id/messages/:msgId", DeleteMessage)

	// A7 — Long-press Voice-to-Text via internal gateway /v1/audio/transcriptions
	ws.POST("/audio/transcriptions", middleware.UserCriticalRateLimit("workspace-audio-stt"), TranscribeAudioHandler)

	// A8 — Multi-Model Side-by-Side Compare
	ws.POST("/compare/stream", CompareStreamHandler)
	ws.POST("/compare/column/stream", CompareColumnStreamHandler)
	ws.POST("/compare/runs/:runId/stop", StopCompareRun)
}
