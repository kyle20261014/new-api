package middleware

func init() {
	studioRules := map[string]accessTokenRouteRule{
		// A12 — User-Mode Unified Async Task Center
		"GET /api/mowan/workspace/studios/tasks":                 accessTokenScopeRule("profile:read"),
		"GET /api/mowan/workspace/studios/tasks/:id":             accessTokenScopeRule("profile:read"),
		"POST /api/mowan/workspace/studios/tasks/:id/cancel":     accessTokenSessionRule,
		"POST /api/mowan/workspace/studios/tasks/:id/save-asset": accessTokenScopeRule("profile:write"),
		"POST /api/mowan/workspace/studios/tasks/batch-delete":   accessTokenScopeRule("profile:write"),
		"POST /api/mowan/workspace/studios/tasks/clear":          accessTokenScopeRule("profile:write"),

		// A13 & A14 — Image & Video Generation (session-funded gateway execution)
		"POST /api/mowan/workspace/studios/image/generate": accessTokenSessionRule,
		"POST /api/mowan/workspace/studios/video/generate": accessTokenSessionRule,
		"POST /api/mowan/workspace/studios/video/remix":    accessTokenSessionRule,

		// A13 & A14 — 3-Column AI Prompt Expert Studio
		"GET /api/mowan/workspace/studios/prompt-experts":           accessTokenScopeRule("profile:read"),
		"POST /api/mowan/workspace/studios/prompt-experts":          accessTokenScopeRule("profile:write"),
		"PUT /api/mowan/workspace/studios/prompt-experts/:id":       accessTokenScopeRule("profile:write"),
		"DELETE /api/mowan/workspace/studios/prompt-experts/:id":    accessTokenScopeRule("profile:write"),
		"GET /api/mowan/workspace/studios/prompt-experts/history":   accessTokenScopeRule("profile:read"),
		"POST /api/mowan/workspace/studios/prompt-experts/generate": accessTokenSessionRule,
		"POST /api/mowan/workspace/studios/prompt-experts/optimize": accessTokenSessionRule,

		// A15 — Audio Studio, Structured AI Lyrics, Voice Catalog & Dual-Slot Voice Clone
		"POST /api/mowan/workspace/studios/audio/generate-lyrics":  accessTokenSessionRule,
		"POST /api/mowan/workspace/studios/audio/music":            accessTokenSessionRule,
		"POST /api/mowan/workspace/studios/audio/tts":              accessTokenSessionRule,
		"GET /api/mowan/workspace/studios/voices":                  accessTokenScopeRule("profile:read"),
		"POST /api/mowan/workspace/studios/voices/clone":           accessTokenSessionRule,
		"DELETE /api/mowan/workspace/studios/voices/:id":           accessTokenScopeRule("profile:write"),
		"GET /api/mowan/workspace/studios/voices/sample/:voice_id": accessTokenScopeRule("profile:read"),
	}
	for k, v := range studioRules {
		accessTokenRouteRules[k] = v
	}
}
