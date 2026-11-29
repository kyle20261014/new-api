package middleware

func init() {
	// /api/mowan/workspace/docproc (A9 document parsing & generation)
	accessTokenRouteRules["GET /api/mowan/workspace/docproc/health"] = accessTokenScopeRule("profile:read")
	accessTokenRouteRules["POST /api/mowan/workspace/docproc/parse"] = accessTokenScopeRule("profile:write")
	accessTokenRouteRules["POST /api/mowan/workspace/docproc/generate"] = accessTokenScopeRule("profile:write")

	// /api/mowan/workspace/media (A10/A11 18-operation ffmpeg media processing)
	accessTokenRouteRules["GET /api/mowan/workspace/media/operations"] = accessTokenScopeRule("profile:read")
	accessTokenRouteRules["POST /api/mowan/workspace/media/jobs"] = accessTokenScopeRule("profile:write")
	accessTokenRouteRules["GET /api/mowan/workspace/media/jobs"] = accessTokenScopeRule("profile:read")
	accessTokenRouteRules["GET /api/mowan/workspace/media/jobs/:id"] = accessTokenScopeRule("profile:read")
	accessTokenRouteRules["GET /api/mowan/workspace/media/jobs/:id/output"] = accessTokenScopeRule("profile:read")
	accessTokenRouteRules["POST /api/mowan/workspace/media/jobs/:id/cancel"] = accessTokenScopeRule("profile:write")
	accessTokenRouteRules["POST /api/mowan/workspace/media/jobs/:id/save-asset"] = accessTokenScopeRule("profile:write")
	accessTokenRouteRules["DELETE /api/mowan/workspace/media/jobs/:id"] = accessTokenScopeRule("profile:write")
	accessTokenRouteRules["POST /api/mowan/workspace/media/chat-execute"] = accessTokenScopeRule("profile:write")
}
