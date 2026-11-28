package controller

import (
	"context"
	"encoding/base64"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/netip"
	"net/url"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/internal/mowan/docproc"
	"github.com/QuantumNous/new-api/internal/mowan/mediaworker"
	"github.com/QuantumNous/new-api/internal/mowan/studios"
	"github.com/QuantumNous/new-api/internal/mowan/workspace"
	"github.com/QuantumNous/new-api/model"
	"gorm.io/gorm"
)

var (
	registerWorkspaceIntegrationsOnce sync.Once

	workspaceIntegrationHooksMu  sync.RWMutex
	studioMediaHTTPClientFactory = newSSRFSafeStudioHTTPClient
	workspaceOCRChatRelayFn      = executeWorkspaceChatRelay
)

var forbiddenSSRFPrefixes = []netip.Prefix{
	netip.MustParsePrefix("0.0.0.0/8"),
	netip.MustParsePrefix("100.64.0.0/10"),
	netip.MustParsePrefix("192.0.0.0/24"),
	netip.MustParsePrefix("192.0.2.0/24"),
	netip.MustParsePrefix("198.18.0.0/15"),
	netip.MustParsePrefix("198.51.100.0/24"),
	netip.MustParsePrefix("203.0.113.0/24"),
	netip.MustParsePrefix("240.0.0.0/4"),
	netip.MustParsePrefix("255.255.255.255/32"),
	netip.MustParsePrefix("100::/64"),
	netip.MustParsePrefix("2001:db8::/32"),
}

// RegisterWorkspaceIntegrations wires the cross-child integration seams between
// Wave-2 `cloud-chat-and-assets` (`mowan_workspace_assets` / `BlobStore`),
// Wave-2 `docmedia-sidecar-and-processing` (`mediaworker`, `docproc`),
// Wave-3 `multimodal-studios` (`mowan_studio_tasks`), and the gateway vision relay.
// Called once from router/mowan-router.go before route snapshots.
func RegisterWorkspaceIntegrations() {
	registerWorkspaceIntegrationsOnce.Do(func() {
		WireWorkspaceIntegrations(
			func() *gorm.DB { return model.DB },
			workspace.DefaultBlobStore,
			mediaworker.DefaultWorker(),
			docproc.DefaultEngine(),
		)
	})
}

// WireWorkspaceIntegrations binds explicit cross-child callbacks onto the supplied
// mediaworker.Worker and docproc.HybridEngine instances. Exposed for deterministic
// parent-integration tests without mutating global singletons.
func WireWorkspaceIntegrations(
	dbProvider func() *gorm.DB,
	storeProvider func() workspace.BlobStore,
	worker *mediaworker.Worker,
	engine *docproc.HybridEngine,
) {
	resolveStore := func() workspace.BlobStore {
		if storeProvider != nil {
			if st := storeProvider(); st != nil {
				return st
			}
		}
		return workspace.DefaultBlobStore()
	}

	if worker != nil {
		worker.SetSaveToAssetLibraryFunc(func(ctx context.Context, db *gorm.DB, userID int, job *mediaworker.MediaJob, localFilePath string) (string, string, error) {
			if db == nil && dbProvider != nil {
				db = dbProvider()
			}
			if db == nil {
				return "", "", errors.New("workspace database unavailable")
			}
			if userID <= 0 || job == nil {
				return "", "", common.NewMessage("Unauthorized")
			}

			f, err := os.Open(localFilePath)
			if err != nil {
				return "", "", common.NewMessage("Processed media file is unavailable")
			}
			data, readErr := io.ReadAll(io.LimitReader(f, mediaworker.MaxVideoInputBytes+1))
			_ = f.Close()
			if readErr != nil {
				return "", "", common.NewMessage("Failed to read processed media output")
			}
			if len(data) == 0 {
				return "", "", common.NewMessage("Processed media output is empty")
			}
			if int64(len(data)) > mediaworker.MaxVideoInputBytes {
				return "", "", common.NewMessage("Processed media output exceeds 300 MB limit")
			}

			filename := strings.TrimSpace(job.OutputFilename)
			if filename == "" {
				filename = filepath.Base(localFilePath)
			}
			name := filename
			if name == "" || name == "." || name == "/" {
				name = fmt.Sprintf("media-%s-%s", job.Operation, job.ID)
			}

			saved, err := workspace.SaveAssetRecord(ctx, db, resolveStore(), workspace.SaveAssetInput{
				UserID:              userID,
				Filename:            filename,
				DeclaredContentType: job.OutputMime,
				Name:                name,
				Description:         fmt.Sprintf("Processed media (%s)", job.Operation),
				Meta: map[string]any{
					"source":          "mediaworker",
					"media_job_id":    job.ID,
					"operation":       job.Operation,
					"source_origin":   job.SourceOrigin,
					"conversation_id": job.ConversationID,
				},
				Data: data,
			})
			if err != nil {
				return "", "", err
			}
			return saved.ID, workspace.AssetContentURL(saved.ID), nil
		})

		worker.SetResolveAssetPathFunc(func(ctx context.Context, db *gorm.DB, userID int, ref mediaworker.InputRef) (string, string, string, error) {
			if db == nil && dbProvider != nil {
				db = dbProvider()
			}
			if db == nil {
				return "", "", "", errors.New("workspace database unavailable")
			}
			if userID <= 0 {
				return "", "", "", common.NewMessage("Unauthorized")
			}

			// 0. Owner-verified studio_task:<studioTaskId>:<outputIndex> resolution (A11 <-> A12/A16).
			if isStudioTaskMediaRef(ref) {
				return resolveStudioTaskMediaRef(ctx, db, resolveStore(), worker, userID, ref)
			}

			cleanID := normalizeMediaAssetRefID(ref.ID)
			if cleanID == "" || strings.ContainsAny(cleanID, `/\.`) {
				return "", "", "", common.NewMessage("Invalid referenced asset identifier")
			}

			// 1. Primary path: resolve owner-verified record from mowan_workspace_assets + BlobStore.
			asset, data, err := workspace.ReadAssetBytes(ctx, db, resolveStore(), userID, cleanID, mediaworker.MaxVideoInputBytes)
			if err == nil && asset != nil {
				if asset.Kind == "text" {
					return "", "", "", common.NewMessage("Text assets cannot be processed as audio, video, or image media")
				}
				stagedPath, stageErr := writeManagedResolvedMediaTemp(worker.StorageRoot, userID, asset, data)
				if stageErr != nil {
					return "", "", "", stageErr
				}
				fileName := strings.TrimSpace(asset.Name)
				if fileName == "" {
					fileName = asset.ID + asset.FileExt
				} else if filepath.Ext(fileName) == "" && asset.FileExt != "" {
					fileName += asset.FileExt
				}
				return stagedPath, fileName, asset.MimeType, nil
			}

			// Explicitly block cross-user access when the asset ID exists under another account.
			var foreignCount int64
			if cErr := db.WithContext(ctx).Model(&workspace.WorkspaceAsset{}).Where("id = ?", cleanID).Count(&foreignCount).Error; cErr == nil && foreignCount > 0 {
				return "", "", "", common.NewMessage("Referenced asset belongs to another user")
			}

			// 2. Fallback: allow resolving owner-verified workspace uploads or completed media jobs
			// passed through chat_attachment / chat_generated references.
			var up workspace.WorkspaceUpload
			if uErr := db.WithContext(ctx).First(&up, "id = ? AND user_id = ?", cleanID, userID).Error; uErr == nil {
				if resolved, rErr := workspace.ResolveUploadFilePath(&up); rErr == nil {
					return resolved, up.ID + filepath.Ext(up.RelPath), up.MimeType, nil
				}
			}

			var prev mediaworker.MediaJob
			if jErr := db.WithContext(ctx).First(&prev, "id = ? AND user_id = ? AND status = ?", cleanID, userID, mediaworker.JobStatusSucceeded).Error; jErr == nil {
				if resolved, rErr := worker.ResolveJobOutputPath(&prev); rErr == nil {
					return resolved, prev.OutputFilename, prev.OutputMime, nil
				}
			}

			return "", "", "", common.NewMessage("Referenced asset not found or access denied")
		})
	}

	if engine != nil {
		engine.SetSaveAssetFunc(func(ctx context.Context, userID int, filename, mimeType string, data []byte) (string, string, error) {
			var db *gorm.DB
			if dbProvider != nil {
				db = dbProvider()
			}
			if db == nil {
				return "", "", errors.New("workspace database unavailable")
			}
			if userID <= 0 {
				return "", "", common.NewMessage("Unauthorized")
			}
			saved, err := workspace.SaveAssetRecord(ctx, db, resolveStore(), workspace.SaveAssetInput{
				UserID:              userID,
				Filename:            filename,
				DeclaredContentType: mimeType,
				Name:                filename,
				Description:         "Generated workspace document",
				Meta: map[string]any{
					"source": "docproc",
				},
				Data: data,
			})
			if err != nil {
				return "", "", err
			}
			return saved.ID, workspace.AssetContentURL(saved.ID), nil
		})

		engine.SetOCRFunc(buildGatewayVisionOCRFunc(dbProvider))
	}
}

func isStudioTaskMediaRef(ref mediaworker.InputRef) bool {
	if strings.EqualFold(strings.TrimSpace(ref.Kind), "studio_task") {
		return true
	}
	return strings.HasPrefix(strings.ToLower(strings.TrimSpace(ref.ID)), "studio_task:")
}

func parseStudioTaskMediaRefID(raw string) (taskID string, outputIdx int, err error) {
	trimmed := strings.TrimSpace(raw)
	if strings.HasPrefix(strings.ToLower(trimmed), "studio_task:") {
		trimmed = strings.TrimSpace(trimmed[len("studio_task:"):])
	}
	if trimmed == "" || strings.Contains(trimmed, "..") || strings.ContainsAny(trimmed, `/\ `) {
		return "", 0, common.NewMessage("Invalid referenced studio task identifier")
	}
	parts := strings.Split(trimmed, ":")
	if len(parts) > 2 {
		return "", 0, common.NewMessage("Invalid referenced studio task identifier")
	}
	taskID = strings.TrimSpace(parts[0])
	if taskID == "" {
		return "", 0, common.NewMessage("Invalid referenced studio task identifier")
	}
	if len(parts) == 2 && strings.TrimSpace(parts[1]) != "" {
		idx, convErr := strconv.Atoi(strings.TrimSpace(parts[1]))
		if convErr != nil || idx < 0 {
			return "", 0, common.NewMessage("Invalid referenced studio task output index")
		}
		outputIdx = idx
	}
	return taskID, outputIdx, nil
}

func resolveStudioTaskMediaRef(
	ctx context.Context,
	db *gorm.DB,
	store workspace.BlobStore,
	worker *mediaworker.Worker,
	userID int,
	ref mediaworker.InputRef,
) (string, string, string, error) {
	taskID, outputIdx, err := parseStudioTaskMediaRefID(ref.ID)
	if err != nil {
		return "", "", "", err
	}

	var st studios.StudioTask
	if err := db.WithContext(ctx).First(&st, "id = ?", taskID).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return "", "", "", common.NewMessage("Referenced studio task not found")
		}
		return "", "", "", err
	}
	if st.UserID != userID {
		return "", "", "", common.NewMessage("Referenced studio task belongs to another user")
	}

	var outputs []studios.StudioTaskOutput
	if strings.TrimSpace(st.OutputsJSON) != "" {
		_ = common.UnmarshalJsonStr(st.OutputsJSON, &outputs)
	}
	if outputIdx < 0 || outputIdx >= len(outputs) {
		return "", "", "", common.NewMessage("Referenced studio task output is unavailable")
	}
	out := outputs[outputIdx]

	// 1. Prefer owner-verified workspace asset storage whenever AssetID is present.
	if aid := strings.TrimSpace(out.AssetID); aid != "" {
		asset, data, rErr := workspace.ReadAssetBytes(ctx, db, store, userID, aid, mediaworker.MaxVideoInputBytes)
		if rErr != nil {
			return "", "", "", common.NewMessage("Referenced studio output asset is unavailable")
		}
		if asset.Kind == "text" {
			return "", "", "", common.NewMessage("Text assets cannot be processed as audio, video, or image media")
		}
		stagedPath, stageErr := writeManagedResolvedMediaTemp(worker.StorageRoot, userID, asset, data)
		if stageErr != nil {
			return "", "", "", stageErr
		}
		fileName := strings.TrimSpace(out.Filename)
		if fileName == "" {
			fileName = strings.TrimSpace(asset.Name)
		}
		if fileName == "" {
			fileName = asset.ID + asset.FileExt
		} else if filepath.Ext(fileName) == "" && asset.FileExt != "" {
			fileName += asset.FileExt
		}
		return stagedPath, fileName, asset.MimeType, nil
	}

	rawURL := strings.TrimSpace(out.URL)
	if rawURL == "" {
		return "", "", "", common.NewMessage("Referenced studio task output has no media content")
	}

	// 2. Handle inline data URIs stored on the owned studio output.
	if strings.HasPrefix(strings.ToLower(rawURL), "data:") {
		mimeType, data, dErr := decodeBoundedDataURI(rawURL, mediaworker.MaxVideoInputBytes)
		if dErr != nil {
			return "", "", "", dErr
		}
		ext := guessMediaFileExt(out.Filename, mimeType, out.Kind)
		stagedPath, stageErr := writeManagedResolvedMediaTempBytes(worker.StorageRoot, userID, ext, data)
		if stageErr != nil {
			return "", "", "", stageErr
		}
		fileName := defaultStudioOutputFilename(out, st.ID, outputIdx, ext)
		return stagedPath, fileName, mimeType, nil
	}

	// 3. Handle internal workspace asset / upload / media job paths with strict owner verification.
	if localPath, fileName, mimeType, matched, iErr := resolveInternalWorkspaceMediaURL(ctx, db, store, worker, userID, rawURL, out); matched {
		return localPath, fileName, mimeType, iErr
	}

	// 4. Download external HTTP(S) URL strictly from this server-persisted owned StudioTask
	// using an SSRF-hardened client that blocks loopback, link-local, RFC1918/ULA, and private IPs.
	data, respContentType, dlErr := downloadOwnedStudioMediaURL(ctx, rawURL, mediaworker.MaxVideoInputBytes)
	if dlErr != nil {
		return "", "", "", dlErr
	}
	mimeType := strings.TrimSpace(out.MimeType)
	if mimeType == "" {
		mimeType = respContentType
	}
	ext := guessMediaFileExt(out.Filename, mimeType, out.Kind)
	if ext == ".bin" {
		if u, uErr := url.Parse(rawURL); uErr == nil {
			if urlExt := strings.ToLower(filepath.Ext(u.Path)); len(urlExt) >= 2 && len(urlExt) <= 8 && !strings.ContainsAny(urlExt, `/\ `) {
				ext = urlExt
			}
		}
	}
	stagedPath, stageErr := writeManagedResolvedMediaTempBytes(worker.StorageRoot, userID, ext, data)
	if stageErr != nil {
		return "", "", "", stageErr
	}
	fileName := defaultStudioOutputFilename(out, st.ID, outputIdx, ext)
	return stagedPath, fileName, mimeType, nil
}

func resolveInternalWorkspaceMediaURL(
	ctx context.Context,
	db *gorm.DB,
	store workspace.BlobStore,
	worker *mediaworker.Worker,
	userID int,
	rawURL string,
	out studios.StudioTaskOutput,
) (localPath string, fileName string, mimeType string, matched bool, err error) {
	pathOnly := rawURL
	if strings.HasPrefix(pathOnly, "/") {
		if qIdx := strings.IndexByte(pathOnly, '?'); qIdx >= 0 {
			pathOnly = pathOnly[:qIdx]
		}
	} else {
		return "", "", "", false, nil
	}

	// /api/mowan/workspace/assets/:id/content
	if rest, ok := strings.CutPrefix(pathOnly, "/api/mowan/workspace/assets/"); ok {
		if aid, ok2 := strings.CutSuffix(rest, "/content"); ok2 {
			aid = strings.TrimSpace(aid)
			if aid == "" || strings.ContainsAny(aid, `/\.`) {
				return "", "", "", true, common.NewMessage("Invalid referenced asset identifier")
			}
			asset, data, rErr := workspace.ReadAssetBytes(ctx, db, store, userID, aid, mediaworker.MaxVideoInputBytes)
			if rErr != nil {
				return "", "", "", true, common.NewMessage("Referenced asset not found or access denied")
			}
			stagedPath, stageErr := writeManagedResolvedMediaTemp(worker.StorageRoot, userID, asset, data)
			if stageErr != nil {
				return "", "", "", true, stageErr
			}
			fn := strings.TrimSpace(out.Filename)
			if fn == "" {
				fn = strings.TrimSpace(asset.Name)
			}
			if fn == "" {
				fn = asset.ID + asset.FileExt
			}
			return stagedPath, fn, asset.MimeType, true, nil
		}
	}

	// /api/mowan/workspace/uploads/:id
	if rest, ok := strings.CutPrefix(pathOnly, "/api/mowan/workspace/uploads/"); ok {
		upID := strings.Trim(strings.TrimSpace(rest), "/")
		if upID == "" || strings.ContainsAny(upID, `/\.`) {
			return "", "", "", true, common.NewMessage("Invalid referenced upload identifier")
		}
		var up workspace.WorkspaceUpload
		if uErr := db.WithContext(ctx).First(&up, "id = ? AND user_id = ?", upID, userID).Error; uErr != nil {
			return "", "", "", true, common.NewMessage("Referenced upload not found or access denied")
		}
		resolved, rErr := workspace.ResolveUploadFilePath(&up)
		if rErr != nil {
			return "", "", "", true, common.NewMessage("Referenced upload file is unavailable")
		}
		return resolved, up.ID + filepath.Ext(up.RelPath), up.MimeType, true, nil
	}

	// /api/mowan/workspace/media/jobs/:id/output
	if rest, ok := strings.CutPrefix(pathOnly, "/api/mowan/workspace/media/jobs/"); ok {
		if jobID, ok2 := strings.CutSuffix(rest, "/output"); ok2 {
			jobID = strings.TrimSpace(jobID)
			if jobID == "" || strings.ContainsAny(jobID, `/\.`) {
				return "", "", "", true, common.NewMessage("Invalid referenced media job identifier")
			}
			var prev mediaworker.MediaJob
			if jErr := db.WithContext(ctx).First(&prev, "id = ? AND user_id = ? AND status = ?", jobID, userID, mediaworker.JobStatusSucceeded).Error; jErr != nil {
				return "", "", "", true, common.NewMessage("Referenced media job not found or access denied")
			}
			resolved, rErr := worker.ResolveJobOutputPath(&prev)
			if rErr != nil {
				return "", "", "", true, common.NewMessage("Referenced media job output is unavailable")
			}
			return resolved, prev.OutputFilename, prev.OutputMime, true, nil
		}
	}

	return "", "", "", true, common.NewMessage("Unsupported internal media path")
}

func decodeBoundedDataURI(raw string, maxBytes int64) (string, []byte, error) {
	rest := raw[len("data:"):]
	meta, b64Data, ok := strings.Cut(rest, ",")
	if !ok || !strings.Contains(strings.ToLower(meta), ";base64") {
		return "", nil, common.NewMessage("Unsupported data URI media format")
	}
	mimeType := strings.TrimSpace(strings.Split(meta, ";")[0])
	if int64(base64.StdEncoding.DecodedLen(len(b64Data))) > maxBytes+16 {
		return "", nil, common.NewMessage("Referenced media exceeds 300 MB limit")
	}
	decoded, err := base64.StdEncoding.DecodeString(b64Data)
	if err != nil || len(decoded) == 0 {
		return "", nil, common.NewMessage("Invalid base64 media payload")
	}
	if int64(len(decoded)) > maxBytes {
		return "", nil, common.NewMessage("Referenced media exceeds 300 MB limit")
	}
	return mimeType, decoded, nil
}

func isSafePublicIP(ip net.IP) bool {
	if ip == nil {
		return false
	}
	addr, ok := netip.AddrFromSlice(ip)
	if !ok {
		return false
	}
	addr = addr.Unmap()
	if !addr.IsValid() ||
		addr.IsLoopback() ||
		addr.IsPrivate() ||
		addr.IsLinkLocalUnicast() ||
		addr.IsLinkLocalMulticast() ||
		addr.IsMulticast() ||
		addr.IsInterfaceLocalMulticast() ||
		addr.IsUnspecified() {
		return false
	}
	for _, prefix := range forbiddenSSRFPrefixes {
		if prefix.Contains(addr) {
			return false
		}
	}
	return true
}

func validateSSRFSafeHost(host string) error {
	h := strings.TrimSpace(strings.ToLower(strings.Trim(host, "[]")))
	if h == "" {
		return common.NewMessage("Media source host is required")
	}
	if h == "localhost" || strings.HasSuffix(h, ".localhost") || strings.HasSuffix(h, ".local") || strings.HasSuffix(h, ".internal") {
		return common.NewMessage("Media source address is blocked by security policy")
	}
	if ip := net.ParseIP(h); ip != nil && !isSafePublicIP(ip) {
		return common.NewMessage("Media source address is blocked by security policy")
	}
	return nil
}

func ssrfSafeDialContext(ctx context.Context, network, address string) (net.Conn, error) {
	host, port, err := net.SplitHostPort(address)
	if err != nil {
		return nil, common.NewMessage("Invalid media source address")
	}
	if err := validateSSRFSafeHost(host); err != nil {
		return nil, err
	}
	var dialIP net.IP
	if ip := net.ParseIP(strings.Trim(host, "[]")); ip != nil {
		if !isSafePublicIP(ip) {
			return nil, common.NewMessage("Media source address is blocked by security policy")
		}
		dialIP = ip
	} else {
		ips, lErr := net.DefaultResolver.LookupIPAddr(ctx, host)
		if lErr != nil || len(ips) == 0 {
			return nil, common.NewMessage("Failed to resolve media source host")
		}
		for _, candidate := range ips {
			if !isSafePublicIP(candidate.IP) {
				return nil, common.NewMessage("Media source address is blocked by security policy")
			}
		}
		dialIP = ips[0].IP
	}
	dialer := &net.Dialer{
		Timeout:   10 * time.Second,
		KeepAlive: 15 * time.Second,
	}
	return dialer.DialContext(ctx, network, net.JoinHostPort(dialIP.String(), port))
}

func newSSRFSafeStudioHTTPClient() *http.Client {
	return &http.Client{
		Timeout: 30 * time.Second,
		Transport: &http.Transport{
			Proxy:                 nil,
			DialContext:           ssrfSafeDialContext,
			ForceAttemptHTTP2:     true,
			MaxIdleConns:          10,
			IdleConnTimeout:       30 * time.Second,
			TLSHandshakeTimeout:   10 * time.Second,
			ExpectContinueTimeout: 1 * time.Second,
		},
		CheckRedirect: func(req *http.Request, via []*http.Request) error {
			if len(via) >= 5 {
				return common.NewMessage("Too many redirects while fetching media output")
			}
			scheme := strings.ToLower(strings.TrimSpace(req.URL.Scheme))
			if scheme != "http" && scheme != "https" {
				return common.NewMessage("Unsupported media redirect scheme")
			}
			return validateSSRFSafeHost(req.URL.Hostname())
		},
	}
}

func downloadOwnedStudioMediaURL(ctx context.Context, rawURL string, maxBytes int64) ([]byte, string, error) {
	parsed, err := url.Parse(strings.TrimSpace(rawURL))
	if err != nil {
		return nil, "", common.NewMessage("Invalid referenced media URL")
	}
	scheme := strings.ToLower(strings.TrimSpace(parsed.Scheme))
	if scheme != "http" && scheme != "https" {
		return nil, "", common.NewMessage("Unsupported referenced media URL scheme")
	}
	if strings.TrimSpace(parsed.Hostname()) == "" {
		return nil, "", common.NewMessage("Invalid referenced media URL host")
	}

	reqCtx, cancel := context.WithTimeout(ctx, 30*time.Second)
	defer cancel()

	req, err := http.NewRequestWithContext(reqCtx, http.MethodGet, parsed.String(), nil)
	if err != nil {
		return nil, "", common.NewMessage("Failed to create media fetch request")
	}

	workspaceIntegrationHooksMu.RLock()
	clientFactory := studioMediaHTTPClientFactory
	workspaceIntegrationHooksMu.RUnlock()
	if clientFactory == nil {
		clientFactory = newSSRFSafeStudioHTTPClient
	}
	client := clientFactory()

	resp, err := client.Do(req)
	if err != nil {
		var msg *common.Message
		if errors.As(err, &msg) {
			return nil, "", msg
		}
		return nil, "", common.NewMessage("Failed to download referenced studio media output")
	}
	defer resp.Body.Close()

	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, "", common.NewMessage("Referenced studio media output could not be retrieved")
	}
	data, readErr := io.ReadAll(io.LimitReader(resp.Body, maxBytes+1))
	if readErr != nil {
		return nil, "", common.NewMessage("Failed to read referenced studio media output")
	}
	if len(data) == 0 {
		return nil, "", common.NewMessage("Referenced studio media output is empty")
	}
	if int64(len(data)) > maxBytes {
		return nil, "", common.NewMessage("Referenced media exceeds 300 MB limit")
	}
	ct := strings.ToLower(strings.TrimSpace(resp.Header.Get("Content-Type")))
	if base, _, ok := strings.Cut(ct, ";"); ok {
		ct = strings.TrimSpace(base)
	}
	return data, ct, nil
}

func guessMediaFileExt(filename, mimeType, kind string) string {
	if ext := strings.ToLower(filepath.Ext(strings.TrimSpace(filename))); len(ext) >= 2 && len(ext) <= 8 && !strings.ContainsAny(ext, `/\ `) {
		return ext
	}
	switch strings.ToLower(strings.TrimSpace(mimeType)) {
	case "image/png":
		return ".png"
	case "image/jpeg", "image/jpg":
		return ".jpg"
	case "image/webp":
		return ".webp"
	case "image/gif":
		return ".gif"
	case "video/mp4", "application/mp4":
		return ".mp4"
	case "video/webm":
		return ".webm"
	case "video/quicktime":
		return ".mov"
	case "audio/mpeg", "audio/mp3":
		return ".mp3"
	case "audio/wav", "audio/x-wav":
		return ".wav"
	case "audio/ogg", "application/ogg":
		return ".ogg"
	case "audio/mp4", "audio/m4a":
		return ".m4a"
	case "audio/flac":
		return ".flac"
	}
	switch strings.ToLower(strings.TrimSpace(kind)) {
	case "image":
		return ".png"
	case "video":
		return ".mp4"
	case "audio":
		return ".mp3"
	default:
		return ".bin"
	}
}

func defaultStudioOutputFilename(out studios.StudioTaskOutput, taskID string, outputIdx int, ext string) string {
	fn := strings.TrimSpace(out.Filename)
	if fn == "" {
		fn = fmt.Sprintf("%s_%d%s", taskID, outputIdx+1, ext)
	} else if filepath.Ext(fn) == "" && ext != "" {
		fn += ext
	}
	return fn
}

func buildVisionOCRAbilityQuery(ctx context.Context, db *gorm.DB, userGroup string) *gorm.DB {
	q := db.WithContext(ctx).Model(&model.Ability{}).Select("model").Where("enabled = ?", true)
	trimmedGroup := strings.TrimSpace(userGroup)
	if trimmedGroup != "" {
		groups := []string{trimmedGroup}
		if trimmedGroup != "default" {
			groups = append(groups, "default")
		}
		groupCol := db.Statement.Quote("group")
		q = q.Where(groupCol+" IN ?", groups)
	}
	return q.Limit(200)
}

func isLikelyVisionOCRModel(modelName string) bool {
	lower := strings.ToLower(strings.TrimSpace(modelName))
	if lower == "" {
		return false
	}
	for _, token := range []string{
		"ocr", "-vl", "_vl", "vision",
		"gpt-4o", "gpt-4.1", "gpt-5",
		"gemini",
		"claude-3", "claude-4", "claude-sonnet", "claude-opus",
		"glm-4v", "glm-4.5v", "glm-4.6v",
		"internvl", "minicpm-v", "pixtral", "llava",
	} {
		if strings.Contains(lower, token) {
			return true
		}
	}
	return false
}

func findAvailableVisionOCRModel(ctx context.Context, db *gorm.DB, userGroup string) string {
	if db == nil {
		return ""
	}
	var abilities []model.Ability
	if err := buildVisionOCRAbilityQuery(ctx, db, userGroup).Find(&abilities).Error; err != nil || len(abilities) == 0 {
		return ""
	}
	avail := make(map[string]bool, len(abilities))
	availLower := make(map[string]string, len(abilities))
	models := make([]string, 0, len(abilities))
	for _, a := range abilities {
		m := strings.TrimSpace(a.Model)
		if m == "" || avail[m] {
			continue
		}
		avail[m] = true
		availLower[strings.ToLower(m)] = m
		models = append(models, m)
	}
	sort.Strings(models)

	if override := strings.TrimSpace(os.Getenv("WORKSPACE_OCR_MODEL")); override != "" {
		if avail[override] {
			return override
		}
		if matched, ok := availLower[strings.ToLower(override)]; ok {
			return matched
		}
	}

	preferred := []string{
		"gpt-4o-mini",
		"gpt-4o",
		"gpt-4.1-mini",
		"gpt-4.1",
		"gemini-2.5-flash",
		"gemini-2.0-flash",
		"gemini-1.5-flash",
		"qwen-vl-ocr",
		"qwen2.5-vl-72b-instruct",
		"qwen-vl-plus",
		"qwen-vl-max",
		"glm-4v-flash",
		"glm-4v-plus",
		"claude-3-5-sonnet-20241022",
		"claude-3-7-sonnet-20250219",
		"claude-sonnet-4-20250514",
	}
	for _, p := range preferred {
		if avail[p] {
			return p
		}
	}

	if db.WithContext(ctx).Migrator().HasTable(&workspace.ModelWorkspaceMeta{}) {
		var metas []workspace.ModelWorkspaceMeta
		if err := db.WithContext(ctx).
			Where("category = ? AND enabled = ?", "chat", true).
			Order("sort_order asc, id asc").
			Limit(100).
			Find(&metas).Error; err == nil {
			for _, meta := range metas {
				if avail[meta.ModelName] && isLikelyVisionOCRModel(meta.ModelName) {
					return meta.ModelName
				}
			}
		}
	}

	for _, m := range models {
		if isLikelyVisionOCRModel(m) {
			return m
		}
	}
	return ""
}

func buildGatewayVisionOCRFunc(dbProvider func() *gorm.DB) docproc.OCRFunc {
	return func(ctx context.Context, pageNum int, pngBytes []byte) (string, error) {
		if len(pngBytes) == 0 {
			return "", errors.New("empty scanned page image")
		}
		if int64(len(pngBytes)) > mediaworker.MaxImageInputBytes {
			return "", errors.New("scanned page image exceeds size limit")
		}
		var db *gorm.DB
		if dbProvider != nil {
			db = dbProvider()
		}
		if db == nil {
			return "", errors.New("workspace database unavailable")
		}
		userID := docproc.UserIDFromContext(ctx)
		if userID <= 0 {
			return "", errors.New("OCR requires authenticated workspace user context")
		}

		var userRow model.User
		groupCol := db.Statement.Quote("group")
		if err := db.WithContext(ctx).
			Select("id", "status", groupCol).
			First(&userRow, "id = ?", userID).Error; err != nil {
			return "", fmt.Errorf("load OCR user: %w", err)
		}
		if userRow.Status != common.UserStatusEnabled {
			return "", errors.New("user account is disabled")
		}

		ocrModel := findAvailableVisionOCRModel(ctx, db, userRow.Group)
		if ocrModel == "" {
			return "", errors.New("no vision OCR model configured for user group")
		}

		dataURI := "data:image/png;base64," + base64.StdEncoding.EncodeToString(pngBytes)
		payload, err := common.Marshal(map[string]any{
			"model":       ocrModel,
			"stream":      false,
			"temperature": 0,
			"messages": []map[string]any{
				{
					"role":    "system",
					"content": "You are an accurate OCR engine. Extract all legible text, headings, and tables from the scanned document page image. Preserve reading order and Markdown table structure when present. Output ONLY the extracted text with no commentary.",
				},
				{
					"role": "user",
					"content": []map[string]any{
						{
							"type": "text",
							"text": fmt.Sprintf("Extract all text from scanned page %d.", pageNum),
						},
						{
							"type": "image_url",
							"image_url": map[string]any{
								"url": dataURI,
							},
						},
					},
				},
			},
		})
		if err != nil {
			return "", err
		}

		workspaceIntegrationHooksMu.RLock()
		relayFn := workspaceOCRChatRelayFn
		workspaceIntegrationHooksMu.RUnlock()
		if relayFn == nil {
			return "", errors.New("gateway vision chat relay is unavailable")
		}

		var buf strings.Builder
		res, err := relayFn(ctx, workspace.InternalChatRelayRequest{
			UserID:      userID,
			ModelName:   ocrModel,
			PayloadJSON: payload,
			OnRawSSELine: func(rawLine []byte) error {
				trimmed := strings.TrimSpace(string(rawLine))
				if trimmed == "" || trimmed == "[DONE]" {
					return nil
				}
				var parsed struct {
					Choices []struct {
						Message struct {
							Content string `json:"content"`
						} `json:"message"`
						Delta struct {
							Content string `json:"content"`
						} `json:"delta"`
					} `json:"choices"`
				}
				if common.Unmarshal(rawLine, &parsed) == nil {
					for _, ch := range parsed.Choices {
						if ch.Message.Content != "" {
							buf.WriteString(ch.Message.Content)
						} else if ch.Delta.Content != "" {
							buf.WriteString(ch.Delta.Content)
						}
					}
				}
				return nil
			},
		})
		if err != nil {
			return "", err
		}
		if res != nil && strings.TrimSpace(res.ErrorMessage) != "" {
			return "", errors.New(strings.TrimSpace(res.ErrorMessage))
		}
		return strings.TrimSpace(buf.String()), nil
	}
}

func normalizeMediaAssetRefID(raw string) string {
	id := strings.TrimSpace(raw)
	for _, prefix := range []string{"asset:", "chat_attachment:", "chat_generated:"} {
		if strings.HasPrefix(strings.ToLower(id), prefix) {
			id = strings.TrimSpace(id[len(prefix):])
			break
		}
	}
	return id
}

func writeManagedResolvedMediaTemp(storageRoot string, userID int, asset *workspace.WorkspaceAsset, data []byte) (string, error) {
	ext := strings.ToLower(strings.TrimSpace(asset.FileExt))
	if ext == "" || strings.ContainsAny(ext, `/\ `) || !strings.HasPrefix(ext, ".") {
		ext = ".bin"
	}
	return writeManagedResolvedMediaTempBytes(storageRoot, userID, ext, data)
}

func writeManagedResolvedMediaTempBytes(storageRoot string, userID int, ext string, data []byte) (string, error) {
	resolvedDir := filepath.Join(storageRoot, mediaworker.ManagedResolvedSubdir)
	if err := os.MkdirAll(resolvedDir, 0o700); err != nil {
		return "", fmt.Errorf("create resolved media staging dir: %w", err)
	}
	sweepStaleResolvedMediaTemps(resolvedDir, 15*time.Minute)

	cleanExt := strings.ToLower(strings.TrimSpace(ext))
	if cleanExt == "" || strings.ContainsAny(cleanExt, `/\ `) || !strings.HasPrefix(cleanExt, ".") {
		cleanExt = ".bin"
	}
	randPart := strings.ReplaceAll(common.GetUUID(), "-", "")
	target := filepath.Join(resolvedDir, fmt.Sprintf("u%d_%s%s", userID, randPart, cleanExt))
	safePath, err := mediaworker.ValidateManagedPath(storageRoot, target)
	if err != nil {
		return "", err
	}
	if err := os.WriteFile(safePath, data, 0o600); err != nil {
		return "", fmt.Errorf("stage resolved workspace asset: %w", err)
	}
	return safePath, nil
}

func sweepStaleResolvedMediaTemps(dir string, maxAge time.Duration) {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return
	}
	cutoff := time.Now().Add(-maxAge)
	for _, entry := range entries {
		if entry.IsDir() {
			continue
		}
		if info, iErr := entry.Info(); iErr == nil && info.ModTime().Before(cutoff) {
			_ = os.Remove(filepath.Join(dir, entry.Name()))
		}
	}
}
