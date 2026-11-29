package workspace

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"errors"
	"fmt"
	"html"
	"io"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

const (
	QRSessionStatusPending    = "pending"
	QRSessionStatusProcessing = "processing"
	QRSessionStatusUploaded   = "uploaded"
	QRSessionStatusExpired    = "expired"

	QRUploadSessionTTL      = 10 * time.Minute
	DefaultQRUploadMaxCount = 10
	HardQRUploadMaxCount    = 20
	qrUploadCleanupHorizon  = 24 * time.Hour
)

var (
	AllowedQRUploadKinds = []string{"image", "video", "audio", "document"}

	ErrQRSessionNotFound  = errors.New("qr upload session not found")
	ErrQRSessionForbidden = errors.New("qr upload session forbidden")
	ErrQRSessionExpired   = errors.New("qr upload session expired")
	ErrQRSessionUsed      = errors.New("qr upload session already used")
)

type CreateQRSessionRequest struct {
	AcceptKinds []string `json:"accept_kinds"`
	MaxCount    int      `json:"max_count"`
}

type QRSessionCreateResponse struct {
	Token       string   `json:"token"`
	Status      string   `json:"status"`
	ExpiresAt   int64    `json:"expires_at"`
	TTLSeconds  int64    `json:"ttl_seconds"`
	UploadURL   string   `json:"upload_url"`
	UploadPath  string   `json:"upload_path"`
	AcceptKinds []string `json:"accept_kinds"`
	MaxCount    int      `json:"max_count"`
}

type QRSessionPollResponse struct {
	Token       string     `json:"token"`
	Status      string     `json:"status"` // pending | uploaded | expired
	ExpiresAt   int64      `json:"expires_at"`
	AcceptKinds []string   `json:"accept_kinds"`
	MaxCount    int        `json:"max_count"`
	Assets      []AssetDTO `json:"assets"`
}

func isValidQRUploadToken(token string) bool {
	if len(token) < 32 || len(token) > 96 {
		return false
	}
	for _, r := range token {
		if (r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') || r == '-' || r == '_' {
			continue
		}
		return false
	}
	return true
}

func generateQRUploadToken() (string, error) {
	var raw [32]byte
	if _, err := rand.Read(raw[:]); err != nil {
		return "", err
	}
	return base64.RawURLEncoding.EncodeToString(raw[:]), nil
}

func normalizeQRUploadKinds(raw []string) []string {
	if len(raw) == 0 {
		return append([]string(nil), AllowedQRUploadKinds...)
	}
	out := make([]string, 0, len(raw))
	seen := make(map[string]struct{}, len(raw))
	for _, k := range raw {
		normalized := strings.ToLower(strings.TrimSpace(k))
		if !slices.Contains(AllowedQRUploadKinds, normalized) {
			continue
		}
		if _, dup := seen[normalized]; dup {
			continue
		}
		seen[normalized] = struct{}{}
		out = append(out, normalized)
	}
	if len(out) == 0 {
		return append([]string(nil), AllowedQRUploadKinds...)
	}
	return out
}

func sanitizeRequestHost(raw string) string {
	host := strings.TrimSpace(raw)
	if idx := strings.Index(host, ","); idx >= 0 {
		host = strings.TrimSpace(host[:idx])
	}
	if host == "" || strings.ContainsAny(host, " \t\r\n/@\\") {
		return ""
	}
	return host
}

func buildQRUploadPublicURL(c *gin.Context, uploadPath string) string {
	if c == nil || c.Request == nil {
		return uploadPath
	}
	host := sanitizeRequestHost(c.GetHeader("X-Forwarded-Host"))
	if host == "" {
		host = sanitizeRequestHost(c.Request.Host)
	}
	if host == "" {
		return uploadPath
	}
	proto := strings.ToLower(strings.TrimSpace(c.GetHeader("X-Forwarded-Proto")))
	if idx := strings.Index(proto, ","); idx >= 0 {
		proto = strings.TrimSpace(proto[:idx])
	}
	if proto != "http" && proto != "https" {
		if c.Request.TLS != nil {
			proto = "https"
		} else {
			proto = "http"
		}
	}
	return proto + "://" + host + uploadPath
}

// PurgeExpiredQRUploadSessions removes old expired QR sessions beyond the retention window.
func PurgeExpiredQRUploadSessions(ctx context.Context, db *gorm.DB, now time.Time) (int64, error) {
	if db == nil {
		return 0, errors.New("workspace database unavailable")
	}
	if now.IsZero() {
		now = time.Now()
	}
	cutoff := now.Add(-qrUploadCleanupHorizon).Unix()
	res := db.WithContext(ctx).
		Where("expires_at < ?", cutoff).
		Delete(&WorkspaceQRUploadSession{})
	return res.RowsAffected, res.Error
}

// CreateQRUploadSession mints a 256-bit single-use 10-minute QR upload session (W-53).
func CreateQRUploadSession(ctx context.Context, db *gorm.DB, userID int, req CreateQRSessionRequest, now time.Time) (*WorkspaceQRUploadSession, error) {
	if db == nil {
		return nil, errors.New("workspace database unavailable")
	}
	if userID <= 0 {
		return nil, common.NewMessage("Unauthorized")
	}
	if now.IsZero() {
		now = time.Now()
	}

	// Best-effort cleanup of stale expired sessions.
	_, _ = PurgeExpiredQRUploadSessions(ctx, db, now)

	token, err := generateQRUploadToken()
	if err != nil {
		return nil, fmt.Errorf("generate qr upload token: %w", err)
	}
	acceptKinds := normalizeQRUploadKinds(req.AcceptKinds)
	maxCount := req.MaxCount
	if maxCount <= 0 {
		maxCount = DefaultQRUploadMaxCount
	}
	if maxCount > HardQRUploadMaxCount {
		maxCount = HardQRUploadMaxCount
	}
	nowSec := now.Unix()
	session := &WorkspaceQRUploadSession{
		Token:            token,
		UserID:           userID,
		Status:           QRSessionStatusPending,
		AcceptKinds:      JSONStringSlice(acceptKinds),
		MaxCount:         maxCount,
		UploadedAssetIDs: JSONStringSlice{},
		ExpiresAt:        now.Add(QRUploadSessionTTL).Unix(),
		CreatedAt:        nowSec,
		UpdatedAt:        nowSec,
	}
	if err := db.WithContext(ctx).Create(session).Error; err != nil {
		return nil, err
	}
	return session, nil
}

// PollQRUploadSession returns the current status and any uploaded assets for the session owner.
func PollQRUploadSession(ctx context.Context, db *gorm.DB, userID int, token string, now time.Time) (*QRSessionPollResponse, error) {
	if db == nil {
		return nil, errors.New("workspace database unavailable")
	}
	token = strings.TrimSpace(token)
	if !isValidQRUploadToken(token) {
		return nil, ErrQRSessionNotFound
	}
	if now.IsZero() {
		now = time.Now()
	}

	var session WorkspaceQRUploadSession
	if err := db.WithContext(ctx).First(&session, "token = ?", token).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, ErrQRSessionNotFound
		}
		return nil, err
	}
	if session.UserID != userID {
		return nil, ErrQRSessionForbidden
	}

	status := session.Status
	nowSec := now.Unix()
	if (status == QRSessionStatusPending || status == QRSessionStatusProcessing) && nowSec >= session.ExpiresAt {
		status = QRSessionStatusExpired
		_ = db.WithContext(ctx).Model(&WorkspaceQRUploadSession{}).
			Where("token = ? AND status IN ?", token, []string{QRSessionStatusPending, QRSessionStatusProcessing}).
			Updates(map[string]any{"status": QRSessionStatusExpired, "updated_at": nowSec}).Error
	} else if status == QRSessionStatusProcessing {
		status = QRSessionStatusPending
	}

	assets := make([]AssetDTO, 0)
	if status == QRSessionStatusUploaded && len(session.UploadedAssetIDs) > 0 {
		var rows []WorkspaceAsset
		if err := db.WithContext(ctx).
			Where("user_id = ? AND id IN ?", userID, []string(session.UploadedAssetIDs)).
			Find(&rows).Error; err == nil {
			byID := make(map[string]WorkspaceAsset, len(rows))
			for _, r := range rows {
				byID[r.ID] = r
			}
			for _, id := range session.UploadedAssetIDs {
				if row, ok := byID[id]; ok {
					assets = append(assets, toAssetDTO(row))
				}
			}
		}
	}

	return &QRSessionPollResponse{
		Token:       session.Token,
		Status:      status,
		ExpiresAt:   session.ExpiresAt,
		AcceptKinds: normalizeQRUploadKinds([]string(session.AcceptKinds)),
		MaxCount:    session.MaxCount,
		Assets:      assets,
	}, nil
}

type qrUploadFilePayload struct {
	Filename    string
	ContentType string
	Data        []byte
}

// CompleteQRUploadSession atomically claims a pending QR session, validates and persists all files
// into the owning user's private asset library, and transitions the session to uploaded (single-use).
func CompleteQRUploadSession(ctx context.Context, db *gorm.DB, store BlobStore, token string, files []qrUploadFilePayload, now time.Time) ([]WorkspaceAsset, error) {
	if db == nil {
		return nil, errors.New("workspace database unavailable")
	}
	if store == nil {
		store = DefaultBlobStore()
	}
	token = strings.TrimSpace(token)
	if !isValidQRUploadToken(token) {
		return nil, ErrQRSessionNotFound
	}
	if now.IsZero() {
		now = time.Now()
	}
	nowSec := now.Unix()

	// Atomic conditional claim prevents concurrent replay across single or multiple instances.
	claimRes := db.WithContext(ctx).Model(&WorkspaceQRUploadSession{}).
		Where("token = ? AND status = ? AND expires_at > ?", token, QRSessionStatusPending, nowSec).
		Updates(map[string]any{
			"status":     QRSessionStatusProcessing,
			"updated_at": nowSec,
		})
	if claimRes.Error != nil {
		return nil, claimRes.Error
	}
	if claimRes.RowsAffected == 0 {
		var existing WorkspaceQRUploadSession
		if err := db.WithContext(ctx).First(&existing, "token = ?", token).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return nil, ErrQRSessionNotFound
			}
			return nil, err
		}
		if existing.Status == QRSessionStatusUploaded || existing.Status == QRSessionStatusProcessing {
			return nil, ErrQRSessionUsed
		}
		if existing.Status == QRSessionStatusExpired || nowSec >= existing.ExpiresAt {
			_ = db.WithContext(ctx).Model(&WorkspaceQRUploadSession{}).
				Where("token = ? AND status = ?", token, QRSessionStatusPending).
				Updates(map[string]any{"status": QRSessionStatusExpired, "updated_at": nowSec}).Error
			return nil, ErrQRSessionExpired
		}
		return nil, ErrQRSessionUsed
	}

	var session WorkspaceQRUploadSession
	if err := db.WithContext(ctx).First(&session, "token = ?", token).Error; err != nil {
		return nil, err
	}

	revertClaim := func() {
		revertStatus := QRSessionStatusPending
		if time.Now().Unix() >= session.ExpiresAt {
			revertStatus = QRSessionStatusExpired
		}
		_ = db.WithContext(context.Background()).Model(&WorkspaceQRUploadSession{}).
			Where("token = ? AND status = ?", token, QRSessionStatusProcessing).
			Updates(map[string]any{"status": revertStatus, "updated_at": time.Now().Unix()}).Error
	}

	if len(files) == 0 {
		revertClaim()
		return nil, common.NewMessage("Please select at least one file to upload")
	}
	maxCount := session.MaxCount
	if maxCount <= 0 {
		maxCount = DefaultQRUploadMaxCount
	}
	if len(files) > maxCount {
		revertClaim()
		return nil, common.NewMessage(fmt.Sprintf("At most %d files can be uploaded in this session", maxCount))
	}

	acceptKinds := normalizeQRUploadKinds([]string(session.AcceptKinds))
	savedAssets := make([]WorkspaceAsset, 0, len(files))
	savedIDs := make([]string, 0, len(files))

	rollbackSaved := func() {
		for _, a := range savedAssets {
			if a.StorageKey != "" {
				_ = store.Delete(context.Background(), a.StorageKey)
			}
		}
		if len(savedIDs) > 0 {
			_ = db.WithContext(context.Background()).
				Where("user_id = ? AND id IN ?", session.UserID, savedIDs).
				Delete(&WorkspaceAsset{}).Error
		}
	}

	for _, f := range files {
		record, saveErr := SaveAssetRecord(ctx, db, store, SaveAssetInput{
			UserID:              session.UserID,
			Filename:            f.Filename,
			DeclaredContentType: f.ContentType,
			Data:                f.Data,
			Meta: map[string]any{
				"source": "qr_mobile_upload",
			},
		})
		if saveErr != nil {
			rollbackSaved()
			revertClaim()
			return nil, saveErr
		}
		if !slices.Contains(acceptKinds, record.Kind) {
			if record.StorageKey != "" {
				_ = store.Delete(context.Background(), record.StorageKey)
			}
			_ = db.WithContext(context.Background()).Delete(record).Error
			rollbackSaved()
			revertClaim()
			return nil, common.NewMessage(fmt.Sprintf("File type %q is not allowed for this QR upload session", record.Kind))
		}
		savedAssets = append(savedAssets, *record)
		savedIDs = append(savedIDs, record.ID)
	}

	idsVal, err := JSONStringSlice(savedIDs).Value()
	if err != nil {
		rollbackSaved()
		revertClaim()
		return nil, err
	}
	finishSec := time.Now().Unix()
	if err := db.WithContext(ctx).Model(&WorkspaceQRUploadSession{}).
		Where("token = ? AND status = ?", token, QRSessionStatusProcessing).
		Updates(map[string]any{
			"status":                  QRSessionStatusUploaded,
			"uploaded_asset_ids_json": idsVal,
			"uploaded_at":             finishSec,
			"updated_at":              finishSec,
		}).Error; err != nil {
		rollbackSaved()
		revertClaim()
		return nil, err
	}
	return savedAssets, nil
}

// ============================================================================
// HTTP Handlers (W-53)
// ============================================================================

func CreateQRUploadSessionHandler(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	var req CreateQRSessionRequest
	if c.Request.Body != nil && c.Request.ContentLength != 0 {
		if err := common.DecodeJson(c.Request.Body, &req); err != nil && !errors.Is(err, io.EOF) {
			writeWorkspaceBadRequest(c, common.NewMessage("Invalid QR upload session payload"))
			return
		}
	}
	session, err := CreateQRUploadSession(c.Request.Context(), model.DB, userID, req, time.Now())
	if err != nil {
		writeWorkspaceBadRequest(c, err)
		return
	}
	uploadPath := "/api/mowan/workspace/qr-upload/" + session.Token
	common.ApiSuccess(c, QRSessionCreateResponse{
		Token:       session.Token,
		Status:      session.Status,
		ExpiresAt:   session.ExpiresAt,
		TTLSeconds:  int64(QRUploadSessionTTL / time.Second),
		UploadURL:   buildQRUploadPublicURL(c, uploadPath),
		UploadPath:  uploadPath,
		AcceptKinds: normalizeQRUploadKinds([]string(session.AcceptKinds)),
		MaxCount:    session.MaxCount,
	})
}

func GetQRUploadSessionHandler(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	res, err := PollQRUploadSession(c.Request.Context(), model.DB, userID, c.Param("token"), time.Now())
	if err != nil {
		switch {
		case errors.Is(err, ErrQRSessionNotFound):
			common.ApiErrorStatus(c, http.StatusNotFound, common.NewMessage("QR upload session not found"))
		case errors.Is(err, ErrQRSessionForbidden):
			common.ApiErrorStatus(c, http.StatusForbidden, common.NewMessage("Forbidden"))
		default:
			common.ApiErrorStatus(c, http.StatusInternalServerError, common.NewMessage("Failed to load QR upload session"))
		}
		return
	}
	common.ApiSuccess(c, res)
}

func buildHTMLAcceptAttr(kinds []string) string {
	parts := make([]string, 0, len(kinds))
	for _, k := range kinds {
		switch k {
		case "image":
			parts = append(parts, "image/*")
		case "video":
			parts = append(parts, "video/*")
		case "audio":
			parts = append(parts, "audio/*")
		case "document":
			parts = append(parts, ".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.md,.csv,.json,.xml,.yaml,.yml,.zip")
		}
	}
	return strings.Join(parts, ",")
}

func setQRHTMLSecurityHeaders(c *gin.Context) {
	c.Header("Content-Type", "text/html; charset=utf-8")
	c.Header("X-Content-Type-Options", "nosniff")
	c.Header("X-Frame-Options", "DENY")
	c.Header("Referrer-Policy", "no-referrer")
	c.Header("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; img-src blob: data:")
}

func ServeQRUploadPageHandler(c *gin.Context) {
	setQRHTMLSecurityHeaders(c)
	token := strings.TrimSpace(c.Param("token"))
	if !isValidQRUploadToken(token) {
		c.String(http.StatusNotFound, renderQRUploadStatusHTML("无效的上传链接", "该二维码链接无效，请在电脑端重新生成。", "error"))
		return
	}
	var session WorkspaceQRUploadSession
	if err := model.DB.WithContext(c.Request.Context()).First(&session, "token = ?", token).Error; err != nil {
		c.String(http.StatusNotFound, renderQRUploadStatusHTML("无效的上传链接", "未找到对应的扫码上传会话，请在电脑端重新生成二维码。", "error"))
		return
	}
	nowSec := time.Now().Unix()
	if session.Status == QRSessionStatusUploaded {
		c.String(http.StatusOK, renderQRUploadStatusHTML("上传已完成", "文件已同步至电脑端资产库，可安全关闭此页面。", "done"))
		return
	}
	if session.Status == QRSessionStatusExpired || nowSec >= session.ExpiresAt {
		_ = model.DB.WithContext(c.Request.Context()).Model(&WorkspaceQRUploadSession{}).
			Where("token = ? AND status = ?", token, QRSessionStatusPending).
			Updates(map[string]any{"status": QRSessionStatusExpired, "updated_at": nowSec}).Error
		c.String(http.StatusGone, renderQRUploadStatusHTML("上传链接已过期", "10 分钟一次性上传通道已失效，请在电脑端刷新二维码重试。", "expired"))
		return
	}

	kinds := normalizeQRUploadKinds([]string(session.AcceptKinds))
	acceptAttr := buildHTMLAcceptAttr(kinds)
	kindLabels := make([]string, 0, len(kinds))
	for _, k := range kinds {
		switch k {
		case "image":
			kindLabels = append(kindLabels, "图片 (≤20MB)")
		case "audio":
			kindLabels = append(kindLabels, "音频 (≤50MB)")
		case "document":
			kindLabels = append(kindLabels, "文档 (≤100MB)")
		case "video":
			kindLabels = append(kindLabels, "视频 (≤300MB)")
		}
	}
	multipleAttr := ""
	if session.MaxCount > 1 {
		multipleAttr = "multiple"
	}
	c.String(http.StatusOK, renderQRUploadInteractiveHTML(token, acceptAttr, multipleAttr, strings.Join(kindLabels, " · "), session.MaxCount, session.ExpiresAt))
}

func HandleQRUploadSubmit(c *gin.Context) {
	token := strings.TrimSpace(c.Param("token"))
	if !isValidQRUploadToken(token) {
		common.ApiErrorStatus(c, http.StatusNotFound, common.NewMessage("QR upload session not found"))
		return
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, MaxAssetVideoBytes+2*1024*1024)
	if err := c.Request.ParseMultipartForm(32 << 20); err != nil {
		var maxBytesErr *http.MaxBytesError
		if errors.As(err, &maxBytesErr) || strings.Contains(strings.ToLower(err.Error()), "too large") {
			common.ApiErrorStatus(c, http.StatusRequestEntityTooLarge, common.NewMessage("Uploaded payload exceeds 300 MB maximum limit"))
			return
		}
		writeWorkspaceBadRequest(c, common.NewMessage("Invalid multipart file upload"))
		return
	}
	form := c.Request.MultipartForm
	var payloads []qrUploadFilePayload
	if form != nil {
		headers := append(form.File["files"], form.File["file"]...)
		for _, fh := range headers {
			if fh.Size > MaxAssetVideoBytes {
				common.ApiErrorStatus(c, http.StatusRequestEntityTooLarge, common.NewMessage("Uploaded file exceeds 300 MB maximum limit"))
				return
			}
			f, err := fh.Open()
			if err != nil {
				writeWorkspaceBadRequest(c, common.NewMessage("Failed to read uploaded file"))
				return
			}
			data, readErr := io.ReadAll(io.LimitReader(f, MaxAssetVideoBytes+1))
			_ = f.Close()
			if readErr != nil || int64(len(data)) > MaxAssetVideoBytes {
				common.ApiErrorStatus(c, http.StatusRequestEntityTooLarge, common.NewMessage("Uploaded file exceeds 300 MB maximum limit"))
				return
			}
			payloads = append(payloads, qrUploadFilePayload{
				Filename:    fh.Filename,
				ContentType: fh.Header.Get("Content-Type"),
				Data:        data,
			})
		}
	}

	saved, err := CompleteQRUploadSession(c.Request.Context(), model.DB, DefaultBlobStore(), token, payloads, time.Now())
	if err != nil {
		switch {
		case errors.Is(err, ErrQRSessionNotFound):
			common.ApiErrorStatus(c, http.StatusNotFound, common.NewMessage("QR upload session not found"))
		case errors.Is(err, ErrQRSessionExpired):
			common.ApiErrorStatus(c, http.StatusGone, common.NewMessage("QR upload link has expired"))
		case errors.Is(err, ErrQRSessionUsed):
			common.ApiErrorStatus(c, http.StatusConflict, common.NewMessage("This QR upload link has already been used"))
		default:
			writeWorkspaceBadRequest(c, err)
		}
		return
	}

	// Return minimal non-sensitive receipt to the unauthenticated mobile device;
	// desktop receives full signed AssetDTOs through the authenticated polling endpoint.
	items := make([]gin.H, 0, len(saved))
	for _, a := range saved {
		items = append(items, gin.H{
			"id":         a.ID,
			"name":       a.Name,
			"kind":       a.Kind,
			"mime_type":  a.MimeType,
			"size_bytes": a.SizeBytes,
		})
	}
	common.ApiSuccess(c, gin.H{
		"status": QRSessionStatusUploaded,
		"count":  len(items),
		"assets": items,
	})
}

func renderQRUploadStatusHTML(title, message, variant string) string {
	badge := "⏳"
	accent := "#f59e0b"
	switch variant {
	case "done":
		badge = "✅"
		accent = "#10b981"
	case "error":
		badge = "⚠️"
		accent = "#ef4444"
	}
	return fmt.Sprintf(`<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,viewport-fit=cover" />
<title>%s</title>
<style>
:root{color-scheme:light dark;--bg:#f8fafc;--card:#ffffff;--text:#0f172a;--muted:#64748b;--border:#e2e8f0;--accent:%s}
@media(prefers-color-scheme:dark){:root{--bg:#0b1015;--card:#131a22;--text:#f1f5f9;--muted:#94a3b8;--border:#243040}}
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:20px;background:var(--bg);color:var(--text);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif}
.card{width:100%%;max-width:420px;background:var(--card);border:1px solid var(--border);border-radius:16px;padding:28px 22px;text-align:center;box-shadow:0 12px 32px rgba(0,0,0,.08)}
.icon{font-size:40px;margin-bottom:12px}h1{font-size:19px;margin:0 0 8px}p{font-size:14px;line-height:1.6;color:var(--muted);margin:0}
.bar{height:4px;width:48px;border-radius:99px;background:var(--accent);margin:18px auto 0}
</style>
</head>
<body>
<div class="card"><div class="icon">%s</div><h1>%s</h1><p>%s</p><div class="bar"></div></div>
</body>
</html>`, html.EscapeString(title), accent, badge, html.EscapeString(title), html.EscapeString(message))
}

func renderQRUploadInteractiveHTML(token, acceptAttr, multipleAttr, kindDesc string, maxCount int, expiresAt int64) string {
	return fmt.Sprintf(`<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,viewport-fit=cover" />
<title>手机扫码上传 · 魔丸工作台</title>
<style>
:root{color-scheme:light dark;--bg:#f8fafc;--card:#ffffff;--text:#0f172a;--muted:#64748b;--border:#e2e8f0;--accent:#2563eb;--accent-bg:rgba(37,99,235,.08);--ok:#10b981;--err:#ef4444}
@media(prefers-color-scheme:dark){:root{--bg:#0b1015;--card:#131a22;--text:#f1f5f9;--muted:#94a3b8;--border:#243040;--accent:#3b82f6;--accent-bg:rgba(59,130,246,.14)}}
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:18px;background:var(--bg);color:var(--text);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif}
.card{width:100%%;max-width:440px;background:var(--card);border:1px solid var(--border);border-radius:18px;padding:22px;box-shadow:0 12px 32px rgba(0,0,0,.08)}
h1{font-size:19px;margin:0 0 6px}
.sub{font-size:13px;color:var(--muted);line-height:1.5;margin:0 0 14px}
.timer{display:inline-flex;align-items:center;gap:6px;font-size:12px;padding:4px 10px;border-radius:99px;background:var(--accent-bg);color:var(--accent);margin-bottom:16px}
.drop{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;padding:28px 16px;border:1.5px dashed var(--border);border-radius:14px;cursor:pointer;text-align:center;background:transparent;transition:border-color .15s}
.drop:active{border-color:var(--accent)}
.drop strong{font-size:15px}.drop span{font-size:12px;color:var(--muted)}
input[type=file]{display:none}
.list{margin:14px 0 0;padding:0;list-style:none;display:flex;flex-direction:column;gap:6px;max-height:160px;overflow:auto}
.list li{font-size:12px;padding:8px 10px;border-radius:8px;border:1px solid var(--border);display:flex;justify-content:space-between;gap:8px}
.btn{width:100%%;margin-top:16px;padding:12px 16px;border:0;border-radius:12px;background:var(--accent);color:#fff;font-size:15px;font-weight:600;cursor:pointer}
.btn:disabled{opacity:.5;cursor:not-allowed}
.prog{margin-top:12px;height:6px;border-radius:99px;background:var(--border);overflow:hidden;display:none}
.prog-fill{height:100%%;width:0;background:var(--accent);transition:width .15s}
.msg{margin-top:12px;font-size:13px;line-height:1.5;display:none}
.msg.err{color:var(--err);display:block}.msg.ok{color:var(--ok);display:block}
</style>
</head>
<body>
<div class="card">
  <h1>手机扫码上传</h1>
  <p class="sub">支持：%s（单次最多 %d 个文件，一次性通道自动同步至电脑端）</p>
  <div class="timer" id="timer">有效期倒计时计算中...</div>
  <label class="drop" id="drop" for="fileInput">
    <strong>点击选择手机文件 / 拍照上传</strong>
    <span>上传完成后本链接立即失效，保障隐私安全</span>
  </label>
  <input id="fileInput" type="file" accept="%s" %s />
  <ul class="list" id="fileList"></ul>
  <div class="prog" id="prog"><div class="prog-fill" id="progFill"></div></div>
  <button class="btn" id="uploadBtn" type="button" disabled>开始上传</button>
  <div class="msg" id="msg"></div>
</div>
<script>
(function(){
  var token = %q;
  var maxCount = %d;
  var expiresAt = %d * 1000;
  var input = document.getElementById('fileInput');
  var list = document.getElementById('fileList');
  var btn = document.getElementById('uploadBtn');
  var prog = document.getElementById('prog');
  var progFill = document.getElementById('progFill');
  var msg = document.getElementById('msg');
  var timerEl = document.getElementById('timer');
  var selected = [];
  var finished = false;

  function setMsg(text, cls){ msg.textContent = text; msg.className = 'msg ' + cls; }
  function fmtSize(n){ return n >= 1048576 ? (n/1048576).toFixed(1)+' MB' : Math.max(1, Math.round(n/1024))+' KB'; }
  function tick(){
    if(finished) return;
    var left = Math.max(0, Math.floor((expiresAt - Date.now())/1000));
    if(left <= 0){
      timerEl.textContent = '链接已过期，请在电脑端刷新二维码';
      btn.disabled = true; input.disabled = true;
      return;
    }
    var m = String(Math.floor(left/60)).padStart(2,'0');
    var s = String(left%%60).padStart(2,'0');
    timerEl.textContent = '剩余有效时间 ' + m + ':' + s;
    setTimeout(tick, 1000);
  }
  tick();

  input.addEventListener('change', function(){
    if(finished) return;
    selected = Array.prototype.slice.call(input.files || []);
    list.innerHTML = '';
    msg.className = 'msg';
    if(selected.length > maxCount){
      setMsg('最多只能选择 ' + maxCount + ' 个文件', 'err');
      selected = [];
      btn.disabled = true;
      return;
    }
    selected.forEach(function(f){
      var li = document.createElement('li');
      var nameSpan = document.createElement('span');
      nameSpan.textContent = f.name;
      var sizeSpan = document.createElement('span');
      sizeSpan.textContent = fmtSize(f.size);
      li.appendChild(nameSpan); li.appendChild(sizeSpan);
      list.appendChild(li);
    });
    btn.disabled = selected.length === 0 || Date.now() >= expiresAt;
  });

  btn.addEventListener('click', function(){
    if(finished || selected.length === 0) return;
    var fd = new FormData();
    selected.forEach(function(f){ fd.append('files', f); });
    btn.disabled = true;
    input.disabled = true;
    prog.style.display = 'block';
    progFill.style.width = '5%%';
    setMsg('正在上传...', 'ok');

    var xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/mowan/workspace/qr-upload/' + encodeURIComponent(token));
    xhr.upload.onprogress = function(e){
      if(e.lengthComputable && e.total > 0){
        progFill.style.width = Math.min(98, Math.round(e.loaded * 100 / e.total)) + '%%';
      }
    };
    xhr.onload = function(){
      var parsed = null;
      try { parsed = JSON.parse(xhr.responseText || '{}'); } catch(e){}
      if(xhr.status >= 200 && xhr.status < 300 && parsed && parsed.success){
        finished = true;
        progFill.style.width = '100%%';
        timerEl.textContent = '已完成上传';
        setMsg('上传成功！电脑端已自动接收，可关闭此页面。', 'ok');
      } else {
        btn.disabled = false;
        input.disabled = false;
        prog.style.display = 'none';
        setMsg((parsed && parsed.message) || ('上传失败 (HTTP ' + xhr.status + ')'), 'err');
      }
    };
    xhr.onerror = function(){
      btn.disabled = false;
      input.disabled = false;
      prog.style.display = 'none';
      setMsg('网络异常，请检查连接后重试', 'err');
    };
    xhr.send(fd);
  });
})();
</script>
</body>
</html>`, html.EscapeString(kindDesc), maxCount, html.EscapeString(acceptAttr), multipleAttr, token, maxCount, expiresAt)
}
