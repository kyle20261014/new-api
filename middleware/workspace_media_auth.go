package middleware

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
)

const (
	workspaceMediaUIDParam     = "wsuid"
	workspaceMediaExpParam     = "wsexp"
	workspaceMediaSigParam     = "wssig"
	workspaceMediaDefaultTTL   = 6 * time.Hour
	workspaceMediaSignDomain   = "mowan-workspace-media-v1:"
	workspaceAssetsURLPrefix   = "/api/mowan/workspace/assets/"
	workspaceAssetsURLSuffix   = "/content"
	workspaceUploadsURLPrefix  = "/api/mowan/workspace/uploads/"
	workspaceMediaJobURLPrefix = "/api/mowan/workspace/media/jobs/"
	workspaceMediaJobURLSuffix = "/output"
	workspaceVoiceSamplePrefix = "/api/mowan/workspace/studios/voices/sample/"
)

func workspaceMediaSigningKey() []byte {
	secret := strings.TrimSpace(common.SessionSecret)
	if secret == "" {
		secret = strings.TrimSpace(common.CryptoSecret)
	}
	if secret == "" {
		secret = "mowan-workspace-media-dev-secret"
	}
	return []byte(workspaceMediaSignDomain + secret)
}

func isSignableWorkspaceMediaPath(cleanPath string) bool {
	if strings.HasPrefix(cleanPath, workspaceAssetsURLPrefix) && strings.HasSuffix(cleanPath, workspaceAssetsURLSuffix) {
		return true
	}
	if strings.HasPrefix(cleanPath, workspaceUploadsURLPrefix) {
		rest := strings.TrimPrefix(cleanPath, workspaceUploadsURLPrefix)
		return rest != "" && !strings.Contains(rest, "/")
	}
	if strings.HasPrefix(cleanPath, workspaceMediaJobURLPrefix) && strings.HasSuffix(cleanPath, workspaceMediaJobURLSuffix) {
		return true
	}
	if strings.HasPrefix(cleanPath, workspaceVoiceSamplePrefix) {
		rest := strings.TrimPrefix(cleanPath, workspaceVoiceSamplePrefix)
		return rest != "" && !strings.Contains(rest, "/")
	}
	return false
}

func computeWorkspaceMediaSignature(cleanPath string, userID int, exp int64) string {
	mac := hmac.New(sha256.New, workspaceMediaSigningKey())
	_, _ = fmt.Fprintf(mac, "GET|%s|%d|%d", cleanPath, userID, exp)
	return hex.EncodeToString(mac.Sum(nil))
}

// SignWorkspaceMediaURL attaches a short-lived, path-bound HMAC signature to workspace
// read-only media URLs so browser <img>/<video>/<audio>/CSS/<a> requests authenticate
// cleanly without widening dashboard cookies or exposing bearer/access tokens in URLs.
func SignWorkspaceMediaURL(rawURL string, userID int) string {
	trimmed := strings.TrimSpace(rawURL)
	if trimmed == "" || userID <= 0 {
		return rawURL
	}
	parsed, err := url.Parse(trimmed)
	if err != nil || parsed.Scheme != "" || parsed.Host != "" {
		return rawURL
	}
	if !isSignableWorkspaceMediaPath(parsed.Path) {
		return rawURL
	}
	exp := time.Now().Add(workspaceMediaDefaultTTL).Unix()
	sig := computeWorkspaceMediaSignature(parsed.Path, userID, exp)
	q := parsed.Query()
	q.Set(workspaceMediaUIDParam, strconv.Itoa(userID))
	q.Set(workspaceMediaExpParam, strconv.FormatInt(exp, 10))
	q.Set(workspaceMediaSigParam, sig)
	parsed.RawQuery = q.Encode()
	return parsed.String()
}

// SignWorkspaceCustomBgURL signs either a bare workspace upload path or CSS `url("...")`
// wrapper while leaving gradients, data URIs, and static public paths untouched.
func SignWorkspaceCustomBgURL(raw string, userID int) string {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" || userID <= 0 {
		return raw
	}
	if strings.HasPrefix(trimmed, workspaceUploadsURLPrefix) {
		return SignWorkspaceMediaURL(trimmed, userID)
	}
	lower := strings.ToLower(trimmed)
	if strings.HasPrefix(lower, `url("`+workspaceUploadsURLPrefix) && strings.HasSuffix(trimmed, `")`) {
		inner := strings.TrimSuffix(strings.TrimPrefix(trimmed[4:], `"`), `")`)
		signed := SignWorkspaceMediaURL(inner, userID)
		return fmt.Sprintf(`url("%s")`, signed)
	}
	return raw
}

// WorkspaceMediaAuth guards read-only workspace media GET/HEAD endpoints.
// Whenever an Authorization header is present (including dashboard JWTs or PATs), it
// delegates strictly to standard UserAuth() so PAT scope enforcement stays intact.
// Otherwise, it validates the short-lived path-bound HMAC query signature for browser media tags.
func WorkspaceMediaAuth() gin.HandlerFunc {
	return func(c *gin.Context) {
		if strings.TrimSpace(c.GetHeader("Authorization")) != "" {
			authHelper(c, common.RoleCommonUser)
			return
		}
		if c.Request != nil && (c.Request.Method == http.MethodGet || c.Request.Method == http.MethodHead) {
			cleanPath := c.Request.URL.Path
			uidStr := strings.TrimSpace(c.Query(workspaceMediaUIDParam))
			expStr := strings.TrimSpace(c.Query(workspaceMediaExpParam))
			sig := strings.TrimSpace(c.Query(workspaceMediaSigParam))
			if isSignableWorkspaceMediaPath(cleanPath) && uidStr != "" && expStr != "" && sig != "" {
				uid, uidErr := strconv.Atoi(uidStr)
				exp, expErr := strconv.ParseInt(expStr, 10, 64)
				if uidErr == nil && expErr == nil && uid > 0 && exp > time.Now().Unix() {
					expected := computeWorkspaceMediaSignature(cleanPath, uid, exp)
					if hmac.Equal([]byte(strings.ToLower(sig)), []byte(expected)) {
						if user, err := model.GetUserCache(uid); err == nil && user != nil &&
							user.Status == common.UserStatusEnabled && validUserInfo(user.Username, user.Role) {
							c.Set("id", user.Id)
							c.Set("role", user.Role)
							c.Set("username", user.Username)
							c.Set("group", user.Group)
							c.Header("Referrer-Policy", "no-referrer")
							c.Next()
							return
						}
					}
				}
			}
		}
		authHelper(c, common.RoleCommonUser)
	}
}
