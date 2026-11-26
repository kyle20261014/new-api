package router

import (
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/internal/mowan/workspace"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/pkg/jsplugin"
	"github.com/QuantumNous/new-api/service/authz"
	"github.com/gin-gonic/gin"
	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func TestIdataRiverCheckRoutesKeepAuthWithoutCriticalLimit(t *testing.T) {
	previous := common.CriticalRateLimitEnable
	common.CriticalRateLimitEnable = true
	t.Cleanup(func() { common.CriticalRateLimitEnable = previous })
	gin.SetMode(gin.TestMode)
	engine := gin.New()
	var handlers []string
	engine.Use(func(c *gin.Context) {
		handlers = c.HandlerNames()
		c.Next()
	})
	registerMowanRoutes(engine.Group("/api"))
	for _, tc := range []struct {
		path    string
		limited bool
	}{
		{"/api/mowan/idatariver/check", false},
		{"/api/user/idatariver/check", false},
		{"/api/mowan/idatariver/order", true},
		{"/api/mowan/idatariver/pay", true},
		{"/api/user/idatariver/pay", true},
	} {
		t.Run(tc.path, func(t *testing.T) {
			response := httptest.NewRecorder()
			engine.ServeHTTP(response, httptest.NewRequest(http.MethodPost, tc.path, nil))
			assert.Equal(t, http.StatusUnauthorized, response.Code)
			limited := false
			for _, name := range handlers {
				limited = limited || strings.Contains(name, "RateLimit")
			}
			assert.Equal(t, tc.limited, limited, "registered handlers: %v", handlers)
		})
	}
}

func TestWorkspaceSPARoutesProtectedFromPluginsAndFallThroughToIndex(t *testing.T) {
	outer := newOuterPluginTestEngine()
	registry := jsplugin.NewRegistry()

	_, wsErr := jsplugin.CompilePlugin(routerPluginSource("workspace", "1.0.0", `[{method: "GET", path: "/hijack", type: "dynamic"}]`), jsplugin.Options{Key: "workspace", Version: "1.0.0"})
	require.Error(t, wsErr)
	assert.Contains(t, wsErr.Error(), `plugin meta key "workspace" is a reserved path segment`)

	_, consoleErr := jsplugin.CompilePlugin(routerPluginSource("console", "1.0.0", `[{method: "GET", path: "/own", type: "dynamic"}]`), jsplugin.Options{Key: "console", Version: "1.0.0"})
	require.Error(t, consoleErr)
	assert.Contains(t, consoleErr.Error(), `plugin meta key "console" is a reserved path segment`)

	_, sneakyWsErr := jsplugin.CompilePlugin(routerPluginSource("sneaky-third", "1.0.0", `[{method: "GET", path: "/workspace", type: "dynamic"}]`), jsplugin.Options{Key: "sneaky-third", Version: "1.0.0"})
	require.Error(t, sneakyWsErr)
	assert.Contains(t, sneakyWsErr.Error(), `plugin route path "/workspace" intersects reserved namespace /workspace`)

	_, sneakyConsoleErr := jsplugin.CompilePlugin(routerPluginSource("sneaky-third", "1.0.0", `[{method: "GET", path: "/console/mowan/workspace/admin", type: "dynamic"}]`), jsplugin.Options{Key: "sneaky-third", Version: "1.0.0"})
	require.Error(t, sneakyConsoleErr)
	assert.Contains(t, sneakyConsoleErr.Error(), `plugin route path "/console/mowan/workspace/admin" intersects reserved namespace /console`)

	validPlugin := compileRouterPlugin(t, "vendor-demo", "1.0.0", `[{method: "GET", path: "/vendor-demo/status", type: "dynamic"}]`)
	require.NoError(t, registry.ReplaceOverrides([]*jsplugin.LoadedPlugin{validPlugin}))

	builder := newPluginGenerationBuilder(outer.Routes(), nil, testPluginRouteHandlers(func(c *gin.Context, _ *jsplugin.RoutingGeneration, binding jsplugin.RouteBinding) {
		c.String(http.StatusOK, "hijacked:"+binding.Plugin.Meta.Key)
	}))
	require.NoError(t, registry.SetGenerationPreparer(builder.prepare))
	outer.NoRoute(
		(&pluginRouteDispatcher{registry: registry}).dispatch,
		func(c *gin.Context) { c.String(http.StatusOK, "spa-index") },
	)

	for _, spaPath := range []string{"/workspace", "/console/mowan/workspace", "/console/mowan/workspace/admin"} {
		rec := performPluginRequest(outer, http.MethodGet, spaPath)
		assert.Equal(t, http.StatusOK, rec.Code, spaPath)
		assert.Equal(t, "spa-index", rec.Body.String(), spaPath)
	}
}

func TestWorkspaceAdminRoutesEnforceAuthAndCasbinPermissions(t *testing.T) {
	gin.SetMode(gin.TestMode)
	dbPath := filepath.Join(t.TempDir(), "router_ws_authz.db")
	db, err := gorm.Open(sqlite.Open(dbPath), &gorm.Config{})
	require.NoError(t, err)
	sqlDB, err := db.DB()
	require.NoError(t, err)
	sqlDB.SetMaxOpenConns(1)

	prevDB := model.DB
	prevMaster := common.IsMasterNode
	model.DB = db
	common.IsMasterNode = true
	t.Cleanup(func() {
		model.DB = prevDB
		common.IsMasterNode = prevMaster
		_ = sqlDB.Close()
	})

	require.NoError(t, db.AutoMigrate(&model.User{}, &model.CasbinRule{}, &model.AuthzRole{}))
	require.NoError(t, authz.Init(db))
	require.NoError(t, workspace.Migrate(db))

	// Unauthenticated request to /api/mowan/admin/workspace/support returns 401 via real registerMowanRoutes.
	realEngine := gin.New()
	registerMowanRoutes(realEngine.Group("/api"))
	unauthRec := httptest.NewRecorder()
	realEngine.ServeHTTP(unauthRec, httptest.NewRequest(http.MethodGet, "/api/mowan/admin/workspace/support", nil))
	assert.Equal(t, http.StatusUnauthorized, unauthRec.Code)

	// Restricted admin (workspace:read=true, workspace:write=false): GET allowed, PUT denied (403)!
	restrictedAdminID := 77
	require.NoError(t, authz.SetUserPermissions(restrictedAdminID, authz.PermissionsMap{
		authz.ResourceWorkspace: {
			"read":  true,
			"write": false,
		},
	}))

	casbinEngine := gin.New()
	casbinEngine.Use(func(c *gin.Context) {
		c.Set("id", restrictedAdminID)
		c.Set("role", common.RoleAdminUser)
		c.Next()
	})
	wsAdmin := casbinEngine.Group("/api/mowan/admin/workspace")
	handlePermissionRoute(wsAdmin, http.MethodGet, "/support", authz.WorkspaceAdminRead, workspace.AdminGetSupportConfig)
	handlePermissionRoute(wsAdmin, http.MethodPut, "/support", authz.WorkspaceAdminWrite, workspace.AdminUpdateSupportConfig)

	getRec := httptest.NewRecorder()
	casbinEngine.ServeHTTP(getRec, httptest.NewRequest(http.MethodGet, "/api/mowan/admin/workspace/support", nil))
	assert.Equal(t, http.StatusOK, getRec.Code)

	putReq := httptest.NewRequest(http.MethodPut, "/api/mowan/admin/workspace/support", strings.NewReader(`{"online_enabled":true,"hours":"9-18"}`))
	putReq.Header.Set("Content-Type", "application/json")
	putRec := httptest.NewRecorder()
	casbinEngine.ServeHTTP(putRec, putReq)
	assert.Equal(t, http.StatusForbidden, putRec.Code)
}
