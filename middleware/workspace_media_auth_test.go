package middleware

import (
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestSignWorkspaceMediaURLAndRejectsNonMediaPaths(t *testing.T) {
	prevSecret := common.SessionSecret
	common.SessionSecret = "unit-test-workspace-media-secret"
	t.Cleanup(func() { common.SessionSecret = prevSecret })

	signed := SignWorkspaceMediaURL("/api/mowan/workspace/assets/ast_abc/content", 42)
	parsed, err := url.Parse(signed)
	require.NoError(t, err)
	assert.Equal(t, "/api/mowan/workspace/assets/ast_abc/content", parsed.Path)
	assert.Equal(t, "42", parsed.Query().Get(workspaceMediaUIDParam))
	assert.NotEmpty(t, parsed.Query().Get(workspaceMediaExpParam))
	assert.NotEmpty(t, parsed.Query().Get(workspaceMediaSigParam))

	// Preserves existing query params such as ?download=1.
	signedDownload := SignWorkspaceMediaURL("/api/mowan/workspace/media/jobs/mj_1/output?download=1", 7)
	parsedDl, err := url.Parse(signedDownload)
	require.NoError(t, err)
	assert.Equal(t, "1", parsedDl.Query().Get("download"))
	assert.Equal(t, "7", parsedDl.Query().Get(workspaceMediaUIDParam))
	assert.NotEmpty(t, parsedDl.Query().Get(workspaceMediaSigParam))

	// Leaves external URLs and non-media routes untouched.
	assert.Equal(t, "https://example.com/a.png", SignWorkspaceMediaURL("https://example.com/a.png", 42))
	assert.Equal(t, "/api/mowan/workspace/prefs", SignWorkspaceMediaURL("/api/mowan/workspace/prefs", 42))

	// Wraps CSS url("...") backgrounds cleanly.
	signedBg := SignWorkspaceCustomBgURL(`url("/api/mowan/workspace/uploads/wsu_99")`, 5)
	assert.True(t, strings.HasPrefix(signedBg, `url("/api/mowan/workspace/uploads/wsu_99?`))
	assert.True(t, strings.HasSuffix(signedBg, `")`))
}

func TestWorkspaceMediaAuthRejectsTamperedOrMissingSignature(t *testing.T) {
	prevSecret := common.SessionSecret
	common.SessionSecret = "unit-test-workspace-media-secret"
	t.Cleanup(func() { common.SessionSecret = prevSecret })

	gin.SetMode(gin.TestMode)
	r := gin.New()
	r.GET("/api/mowan/workspace/assets/:id/content", WorkspaceMediaAuth(), func(c *gin.Context) {
		c.JSON(http.StatusOK, gin.H{"uid": c.GetInt("id")})
	})

	// Missing auth & missing signature -> 401.
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/mowan/workspace/assets/ast_1/content", nil))
	assert.Equal(t, http.StatusUnauthorized, rec.Code)

	// Valid signature for ast_1 replayed against ast_2 -> 401 (strict path binding).
	signed1 := SignWorkspaceMediaURL("/api/mowan/workspace/assets/ast_1/content", 1)
	tampered := strings.Replace(signed1, "ast_1", "ast_2", 1)
	rec2 := httptest.NewRecorder()
	r.ServeHTTP(rec2, httptest.NewRequest(http.MethodGet, tampered, nil))
	assert.Equal(t, http.StatusUnauthorized, rec2.Code)
}
