package router

import (
	"net/http"

	"github.com/QuantumNous/new-api/controller"
	"github.com/QuantumNous/new-api/internal/mowan/agentkit"
	"github.com/QuantumNous/new-api/internal/mowan/docproc"
	"github.com/QuantumNous/new-api/internal/mowan/idatariver"
	"github.com/QuantumNous/new-api/internal/mowan/mediaworker"
	"github.com/QuantumNous/new-api/internal/mowan/studios"
	"github.com/QuantumNous/new-api/internal/mowan/workspace"
	"github.com/QuantumNous/new-api/middleware"
	"github.com/QuantumNous/new-api/service/authz"
	"github.com/gin-gonic/gin"
)

func registerMowanRoutes(api *gin.RouterGroup) {
	diagnostics := api.Group("/mowan/model-diagnostics", middleware.DisableCache(), middleware.UserAuth(), middleware.AnonymousRequestBodyLimit())
	handlePermissionRoute(diagnostics, http.MethodGet, "/catalog", authz.DiagnosticsRead, controller.GetModelDiagnosticCatalog)
	handlePermissionRoute(diagnostics, http.MethodGet, "/reports", authz.DiagnosticsRead, controller.ListModelDiagnosticReports)
	handlePermissionRoute(diagnostics, http.MethodGet, "/reports/:id", authz.DiagnosticsRead, controller.GetModelDiagnosticReport)
	handlePermissionRoute(diagnostics, http.MethodPost, "/runs", authz.DiagnosticsCreate, middleware.UserCriticalRateLimit("model-diagnostics"), controller.StartModelDiagnostic)
	api.GET("/mowan/homepage/models", middleware.DisableCache(), middleware.HeaderNavModuleAuth("pricing"), controller.GetHomepageModels)
	routing := api.Group("/mowan/smart-routing", middleware.DisableCache(), middleware.AnonymousRequestBodyLimit())
	self := routing.Group("/self", middleware.RoutingSelfAudit(), middleware.RoutingSelfAuth(), middleware.UserCriticalRateLimit("smart-routing-self"))
	self.GET("", controller.GetRoutingSelf)
	self.PUT("", controller.PutRoutingSelf)
	self.GET("/candidates", controller.GetRoutingCandidates)
	self.GET("/models", controller.GetRoutingModels)
	console := routing.Group("", middleware.UserAuth())
	console.GET("/candidates", controller.GetRoutingCandidates)
	console.GET("/models", controller.GetRoutingModels)
	console.GET("/submissions/:submission_id", controller.GetRoutingSubmissionDetail)
	console.POST("/preview", middleware.UserCriticalRateLimit("smart-routing-preview"), controller.PreviewRouting)
	admin := routing.Group("", middleware.TokenOperationAudit(), middleware.AdminAuth())
	handlePermissionRoute(admin, http.MethodPost, "/submissions/:submission_id/reconcile", authz.RoutingReconcile,
		middleware.UserCriticalRateLimit("smart-routing-reconcile"), controller.ReconcileRoutingSubmission)
	group := api.Group("/mowan/idatariver")
	group.POST("/notify", middleware.AnonymousRequestBodyLimit(), idatariver.Notify)
	user := group.Group("", middleware.DisableCache(), middleware.UserAuth())
	user.GET("/products", idatariver.Products)
	user.POST("/order", middleware.CriticalRateLimit(), middleware.UserCriticalRateLimit("idatariver_order"), idatariver.CreateOrder)
	user.POST("/pay", middleware.CriticalRateLimit(), middleware.UserCriticalRateLimit("idatariver_pay"), idatariver.Pay)
	user.POST("/check", idatariver.Check)
	// Hand off persisted checkouts from the previous gateway. Order creation
	// remains on the new endpoint, which requires an idempotency key.
	legacy := api.Group("/user/idatariver")
	legacy.POST("/notify", middleware.AnonymousRequestBodyLimit(), idatariver.LegacyNotify)
	legacyUser := legacy.Group("", middleware.DisableCache(), middleware.UserAuth())
	legacyUser.POST("/pay", middleware.CriticalRateLimit(), middleware.UserCriticalRateLimit("idatariver_pay"), idatariver.Pay)
	legacyUser.POST("/check", idatariver.Check)

	ws := api.Group("/mowan/workspace", middleware.DisableCache(), middleware.UserAuth())
	ws.GET("/bootstrap", workspace.GetBootstrap)
	ws.GET("/prefs", workspace.GetPrefs)
	ws.PUT("/prefs", workspace.PutPrefs)
	ws.GET("/models", workspace.GetModels)
	ws.GET("/routing", workspace.GetRouting)
	ws.PUT("/routing", workspace.PutRouting)
	ws.GET("/works", workspace.GetWorks)
	ws.POST("/works/batch-delete", workspace.BatchDeleteWorks)
	ws.GET("/messages", workspace.GetMessages)
	ws.GET("/messages/unread-count", workspace.GetUnreadMessageCount)
	ws.POST("/messages/:id/read", workspace.MarkMessageRead)
	ws.POST("/messages/read-all", workspace.MarkAllMessagesRead)
	ws.POST("/messages/delete", workspace.DeleteMessages)
	ws.GET("/complaints", workspace.ListComplaints)
	ws.POST("/complaints", middleware.UserCriticalRateLimit("workspace-complaint"), workspace.CreateComplaint)
	ws.GET("/feedbacks", workspace.ListFeedbacks)
	ws.POST("/feedbacks", middleware.UserCriticalRateLimit("workspace-feedback"), workspace.CreateFeedback)
	ws.POST("/uploads/evidence", middleware.UserCriticalRateLimit("workspace-upload"), workspace.UploadEvidence)
	ws.POST("/uploads/catalog-asset", middleware.UserCriticalRateLimit("workspace-upload"), workspace.UploadCatalogAsset)
	ws.GET("/help", workspace.ListHelpArticles)
	ws.GET("/support", workspace.GetSupportConfig)
	controller.RegisterWorkspaceRelayExecutors()
	workspace.RegisterChatAssetRoutes(ws)

	// Read-only workspace media endpoints accept either standard Authorization headers
	// (including PATs with scope checks) or short-lived path-bound HMAC signatures for browser media tags.
	wsMedia := api.Group("/mowan/workspace", middleware.DisableCache(), middleware.WorkspaceMediaAuth())
	wsMedia.GET("/uploads/:id", workspace.ServeUpload)
	wsMedia.GET("/assets/:id/content", workspace.ServeAssetContent)

	// W-53 — Unauthenticated 10-minute single-use mobile QR upload channel (high-entropy token + IP rate limits)
	wsQR := api.Group("/mowan/workspace/qr-upload", middleware.DisableCache(), middleware.CriticalRateLimit())
	wsQR.GET("/:token", workspace.ServeQRUploadPageHandler)
	wsQR.POST("/:token", middleware.UploadRateLimit(), workspace.HandleQRUploadSubmit)

	docproc.RegisterRoutes(api)
	mediaworker.RegisterRoutes(api)
	controller.RegisterWorkspaceIntegrations()
	controller.RegisterWorkspaceAgentKitExecutors()
	agentkit.RegisterRoutes(api)
	controller.RegisterWorkspaceStudiosExecutors()
	studios.RegisterRoutes(api)

	wsAdmin := api.Group("/mowan/admin/workspace", middleware.DisableCache(), middleware.TokenOperationAudit(), middleware.AdminAuth())
	handlePermissionRoute(wsAdmin, http.MethodGet, "/models", authz.WorkspaceAdminRead, workspace.AdminListModels)
	handlePermissionRoute(wsAdmin, http.MethodPost, "/models", authz.WorkspaceAdminWrite, workspace.AdminUpsertModelMeta)
	handlePermissionRoute(wsAdmin, http.MethodPut, "/models/:model_name", authz.WorkspaceAdminWrite, workspace.AdminUpsertModelMeta)
	handlePermissionRoute(wsAdmin, http.MethodDelete, "/models/:id", authz.WorkspaceAdminWrite, workspace.AdminDeleteModelMeta)
	handlePermissionRoute(wsAdmin, http.MethodGet, "/help", authz.WorkspaceAdminRead, workspace.AdminListHelpArticles)
	handlePermissionRoute(wsAdmin, http.MethodPost, "/help", authz.WorkspaceAdminWrite, workspace.AdminCreateHelpArticle)
	handlePermissionRoute(wsAdmin, http.MethodPut, "/help/:id", authz.WorkspaceAdminWrite, workspace.AdminUpdateHelpArticle)
	handlePermissionRoute(wsAdmin, http.MethodDelete, "/help/:id", authz.WorkspaceAdminWrite, workspace.AdminDeleteHelpArticle)
	handlePermissionRoute(wsAdmin, http.MethodGet, "/messages", authz.WorkspaceAdminRead, workspace.AdminListMessages)
	handlePermissionRoute(wsAdmin, http.MethodPost, "/messages", authz.WorkspaceAdminWrite, workspace.AdminCreateMessage)
	handlePermissionRoute(wsAdmin, http.MethodDelete, "/messages/:id", authz.WorkspaceAdminWrite, workspace.AdminDeleteMessage)
	handlePermissionRoute(wsAdmin, http.MethodGet, "/complaints", authz.WorkspaceAdminRead, workspace.AdminListComplaints)
	handlePermissionRoute(wsAdmin, http.MethodPut, "/complaints/:id/reply", authz.WorkspaceAdminWrite, workspace.AdminReplyComplaint)
	handlePermissionRoute(wsAdmin, http.MethodGet, "/feedbacks", authz.WorkspaceAdminRead, workspace.AdminListFeedbacks)
	handlePermissionRoute(wsAdmin, http.MethodPut, "/feedbacks/:id/reply", authz.WorkspaceAdminWrite, workspace.AdminReplyFeedback)
	handlePermissionRoute(wsAdmin, http.MethodGet, "/support", authz.WorkspaceAdminRead, workspace.AdminGetSupportConfig)
	handlePermissionRoute(wsAdmin, http.MethodPut, "/support", authz.WorkspaceAdminWrite, workspace.AdminUpdateSupportConfig)
	handlePermissionRoute(wsAdmin, http.MethodGet, "/relay-defaults", authz.WorkspaceAdminRead, workspace.AdminGetRelayDefaults)
	handlePermissionRoute(wsAdmin, http.MethodPut, "/relay-defaults", authz.WorkspaceAdminWrite, workspace.AdminUpdateRelayDefaults)
	handlePermissionRoute(wsAdmin, http.MethodGet, "/disabled-models", authz.WorkspaceAdminRead, workspace.AdminGetDisabledModels)
	handlePermissionRoute(wsAdmin, http.MethodPut, "/disabled-models", authz.WorkspaceAdminWrite, workspace.AdminUpdateDisabledModels)
	handlePermissionRoute(wsAdmin, http.MethodPost, "/uploads/asset", authz.WorkspaceAdminWrite, workspace.UploadCatalogAsset)
	handlePermissionRoute(wsAdmin, http.MethodGet, "/prompt-experts", authz.WorkspaceAdminRead, studios.AdminListPromptExperts)
	handlePermissionRoute(wsAdmin, http.MethodPost, "/prompt-experts", authz.WorkspaceAdminWrite, studios.AdminCreatePromptExpert)
	handlePermissionRoute(wsAdmin, http.MethodPost, "/prompt-experts/batch", authz.WorkspaceAdminWrite, studios.AdminBatchUpdatePromptExperts)
	handlePermissionRoute(wsAdmin, http.MethodPut, "/prompt-experts/:id", authz.WorkspaceAdminWrite, studios.AdminUpdatePromptExpert)
	handlePermissionRoute(wsAdmin, http.MethodDelete, "/prompt-experts/:id", authz.WorkspaceAdminWrite, studios.AdminDeletePromptExpert)
	handlePermissionRoute(wsAdmin, http.MethodGet, "/voice-clone-fees", authz.WorkspaceAdminRead, studios.AdminGetVoiceCloneFees)
	handlePermissionRoute(wsAdmin, http.MethodPut, "/voice-clone-fees", authz.WorkspaceAdminWrite, studios.AdminUpdateVoiceCloneFees)
}
