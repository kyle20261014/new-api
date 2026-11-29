package middleware

func init() {
	agentKitRules := map[string]accessTokenRouteRule{
		// A16 — 29 Advanced Settings
		"GET /api/mowan/workspace/agent/settings":        accessTokenScopeRule("profile:read"),
		"PUT /api/mowan/workspace/agent/settings":        accessTokenScopeRule("profile:write"),
		"POST /api/mowan/workspace/agent/settings/reset": accessTokenScopeRule("profile:write"),

		// A17 — Hybrid Semantic Retrieval
		"POST /api/mowan/workspace/agent/retrieval/search": accessTokenScopeRule("profile:read"),

		// A18 — Long-Term Memory, Guided Interview, Tidy & Incremental Rollback
		"GET /api/mowan/workspace/agent/memories":                       accessTokenScopeRule("profile:read"),
		"POST /api/mowan/workspace/agent/memories":                      accessTokenScopeRule("profile:write"),
		"PUT /api/mowan/workspace/agent/memories/:id":                   accessTokenScopeRule("profile:write"),
		"DELETE /api/mowan/workspace/agent/memories/:id":                accessTokenScopeRule("profile:write"),
		"POST /api/mowan/workspace/agent/memories/interview/start":      accessTokenScopeRule("profile:write"),
		"POST /api/mowan/workspace/agent/memories/tidy":                 accessTokenScopeRule("profile:write"),
		"GET /api/mowan/workspace/agent/memories/tidy/logs":             accessTokenScopeRule("profile:read"),
		"POST /api/mowan/workspace/agent/memories/tidy/:logId/rollback": accessTokenScopeRule("profile:write"),

		// A19 — Skills Plaza
		"GET /api/mowan/workspace/agent/skills":                  accessTokenScopeRule("profile:read"),
		"GET /api/mowan/workspace/agent/skills/active":           accessTokenScopeRule("profile:read"),
		"POST /api/mowan/workspace/agent/skills":                 accessTokenScopeRule("profile:write"),
		"PUT /api/mowan/workspace/agent/skills/:id":              accessTokenScopeRule("profile:write"),
		"DELETE /api/mowan/workspace/agent/skills/:id":           accessTokenScopeRule("profile:write"),
		"POST /api/mowan/workspace/agent/skills/:id/activate":    accessTokenScopeRule("profile:write"),
		"DELETE /api/mowan/workspace/agent/skills/:id/activate":  accessTokenScopeRule("profile:write"),
		"POST /api/mowan/workspace/agent/skills/:id/install":     accessTokenScopeRule("profile:write"),
		"POST /api/mowan/workspace/agent/skills/polish":          accessTokenSessionRule,
		"POST /api/mowan/workspace/agent/skills/import/validate": accessTokenScopeRule("profile:write"),
		"POST /api/mowan/workspace/agent/skills/:id/report":      accessTokenScopeRule("profile:write"),
	}
	for k, v := range agentKitRules {
		accessTokenRouteRules[k] = v
	}
}
