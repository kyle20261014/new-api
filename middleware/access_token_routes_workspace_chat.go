package middleware

func init() {
	chatAssetRules := map[string]accessTokenRouteRule{
		// A5 — Unified User Asset Library
		"GET /api/mowan/workspace/assets":                    accessTokenScopeRule("profile:read"),
		"POST /api/mowan/workspace/assets/upload":            accessTokenScopeRule("profile:write"),
		"POST /api/mowan/workspace/assets/text":              accessTokenScopeRule("profile:write"),
		"POST /api/mowan/workspace/assets/batch-delete":      accessTokenScopeRule("profile:write"),
		"POST /api/mowan/workspace/assets/references":        accessTokenScopeRule("profile:read"),
		"POST /api/mowan/workspace/assets/qr-sessions":       accessTokenScopeRule("profile:write"),
		"GET /api/mowan/workspace/assets/qr-sessions/:token": accessTokenScopeRule("profile:read"),
		"GET /api/mowan/workspace/assets/:id/references":     accessTokenScopeRule("profile:read"),
		"GET /api/mowan/workspace/assets/:id":                accessTokenScopeRule("profile:read"),
		"PUT /api/mowan/workspace/assets/:id":                accessTokenScopeRule("profile:write"),
		"DELETE /api/mowan/workspace/assets/:id":             accessTokenScopeRule("profile:write"),
		"GET /api/mowan/workspace/assets/:id/content":        accessTokenScopeRule("profile:read"),

		// A6 / A7 / A8 — Cloud Multi-Conversation Streaming, History, Turns & Export
		"GET /api/mowan/workspace/conversations":                           accessTokenScopeRule("profile:read"),
		"POST /api/mowan/workspace/conversations":                          accessTokenScopeRule("profile:write"),
		"POST /api/mowan/workspace/conversations/stream":                   accessTokenSessionRule,
		"POST /api/mowan/workspace/conversations/batch-delete":             accessTokenScopeRule("profile:write"),
		"POST /api/mowan/workspace/conversations/merge":                    accessTokenScopeRule("profile:write"),
		"GET /api/mowan/workspace/conversations/:id":                       accessTokenScopeRule("profile:read"),
		"PUT /api/mowan/workspace/conversations/:id":                       accessTokenScopeRule("profile:write"),
		"DELETE /api/mowan/workspace/conversations/:id":                    accessTokenScopeRule("profile:write"),
		"POST /api/mowan/workspace/conversations/:id/transfer":             accessTokenScopeRule("profile:write"),
		"POST /api/mowan/workspace/conversations/:id/turns/batch-delete":   accessTokenScopeRule("profile:write"),
		"GET /api/mowan/workspace/conversations/:id/export":                accessTokenScopeRule("profile:read"),
		"POST /api/mowan/workspace/conversations/:id/messages/stream":      accessTokenSessionRule,
		"POST /api/mowan/workspace/conversations/:id/messages/:msgId/stop": accessTokenSessionRule,
		"DELETE /api/mowan/workspace/conversations/:id/messages/:msgId":    accessTokenScopeRule("profile:write"),

		// A7 — Voice STT & A8 — Multi-Model Compare (billable session-funded relays)
		"POST /api/mowan/workspace/audio/transcriptions":     accessTokenSessionRule,
		"POST /api/mowan/workspace/compare/stream":           accessTokenSessionRule,
		"POST /api/mowan/workspace/compare/column/stream":    accessTokenSessionRule,
		"POST /api/mowan/workspace/compare/runs/:runId/stop": accessTokenSessionRule,
	}
	for k, v := range chatAssetRules {
		accessTokenRouteRules[k] = v
	}
}
