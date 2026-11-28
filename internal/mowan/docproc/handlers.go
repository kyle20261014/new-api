package docproc

import (
	"bytes"
	"encoding/base64"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"path/filepath"
	"regexp"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/middleware"
	"github.com/gabriel-vasile/mimetype"
	"github.com/gin-gonic/gin"
)

var allowedDocumentExtensions = map[string]bool{
	".pdf":      true,
	".docx":     true,
	".pptx":     true,
	".xlsx":     true,
	".txt":      true,
	".md":       true,
	".markdown": true,
	".csv":      true,
}

var asciiSafeNameRegexp = regexp.MustCompile(`[^A-Za-z0-9._-]+`)

// RegisterRoutes mounts the user-authenticated document processing API under
// /api/mowan/workspace/docproc/*.
func RegisterRoutes(api *gin.RouterGroup) {
	grp := api.Group("/mowan/workspace/docproc", middleware.DisableCache(), middleware.UserAuth())
	grp.GET("/health", HandleHealth)
	grp.POST("/parse", middleware.UserCriticalRateLimit("workspace-docproc-parse"), HandleParse)
	grp.POST("/generate", middleware.UserCriticalRateLimit("workspace-docproc-generate"), HandleGenerate)
}

func writeDocProcError(c *gin.Context, err error) {
	if errors.Is(err, ErrSidecarRequired) || errors.Is(err, ErrPptxRendererUnavailable) {
		common.ApiErrorStatus(c, http.StatusServiceUnavailable, common.NewMessage(err.Error()))
		return
	}
	var msg *common.Message
	if errors.As(err, &msg) {
		common.ApiErrorStatus(c, http.StatusBadRequest, msg)
		return
	}
	common.ApiErrorStatus(c, http.StatusInternalServerError, common.NewMessage("Document processing failed"))
}

// ValidateDocumentUpload verifies file size <= 100MB, extension whitelist, and
// magic-byte consistency via mimetype so disguised HTML/SVG/executables are rejected.
func ValidateDocumentUpload(filename string, data []byte) error {
	if len(data) == 0 {
		return common.NewMessage("Uploaded document cannot be empty")
	}
	if len(data) > MaxDocumentUploadBytes {
		return common.NewMessage("Document size cannot exceed 100 MB")
	}
	ext := strings.ToLower(filepath.Ext(strings.TrimSpace(filename)))
	if !allowedDocumentExtensions[ext] {
		return msgf("Unsupported document extension: %s", ext)
	}

	detected := mimetype.Detect(data)
	detectedMime := ""
	if detected != nil {
		detectedMime = strings.ToLower(strings.TrimSpace(detected.String()))
		if base, _, ok := strings.Cut(detectedMime, ";"); ok {
			detectedMime = strings.TrimSpace(base)
		}
	}

	switch ext {
	case ".pdf":
		if !bytes.HasPrefix(data, []byte("%PDF-")) && detectedMime != "application/pdf" {
			return common.NewMessage("File signature does not match PDF format")
		}
	case ".docx", ".pptx", ".xlsx":
		// OOXML documents are ZIP containers (PK\x03\x04)
		if !bytes.HasPrefix(data, []byte("PK\x03\x04")) && !bytes.HasPrefix(data, []byte("PK\x05\x06")) {
			return common.NewMessage("File signature does not match Office Open XML format")
		}
	case ".txt", ".md", ".markdown", ".csv":
		if strings.HasPrefix(detectedMime, "application/x-executable") ||
			strings.HasPrefix(detectedMime, "application/x-dosexec") ||
			strings.HasPrefix(detectedMime, "application/x-mach-binary") ||
			strings.HasPrefix(detectedMime, "application/x-elf") ||
			strings.Contains(detectedMime, "svg") ||
			detectedMime == "text/html" {
			return common.NewMessage("Active scripts, HTML, SVG, and binary executables are not allowed")
		}
		head := bytes.ToLower(bytes.TrimSpace(data[:min(len(data), 512)]))
		if bytes.Contains(head, []byte("<script")) || bytes.Contains(head, []byte("<svg")) || bytes.Contains(head, []byte("<!doctype html")) {
			return common.NewMessage("Active scripts, HTML, and SVG payloads are not allowed")
		}
	}
	return nil
}

func HandleHealth(c *gin.Context) {
	if c.GetInt("id") <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	health := DefaultEngine().Health(c.Request.Context())
	common.ApiSuccess(c, health)
}

func HandleParse(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, MaxDocumentUploadBytes+256*1024)
	fileHeader, err := c.FormFile("file")
	if err != nil {
		writeDocProcError(c, common.NewMessage("Document file is required and cannot exceed 100 MB"))
		return
	}
	if fileHeader.Size > MaxDocumentUploadBytes {
		writeDocProcError(c, common.NewMessage("Document size cannot exceed 100 MB"))
		return
	}
	fh, err := fileHeader.Open()
	if err != nil {
		writeDocProcError(c, common.NewMessage("Failed to read uploaded document"))
		return
	}
	defer fh.Close()

	data, err := io.ReadAll(io.LimitReader(fh, MaxDocumentUploadBytes+1))
	if err != nil {
		writeDocProcError(c, common.NewMessage("Failed to read uploaded document"))
		return
	}
	if err := ValidateDocumentUpload(fileHeader.Filename, data); err != nil {
		writeDocProcError(c, err)
		return
	}

	opts := ParseOptions{
		RenderScanned: strings.EqualFold(strings.TrimSpace(c.PostForm("render_scanned")), "true"),
	}
	docCtx := WithUserID(c.Request.Context(), userID)
	parsed, err := DefaultEngine().ParseDocument(docCtx, fileHeader.Filename, data, opts)
	if err != nil {
		writeDocProcError(c, err)
		return
	}
	common.ApiSuccess(c, parsed)
}

func HandleGenerate(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 32*1024*1024)
	var req GenerateDocRequest
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		writeDocProcError(c, common.NewMessage("Invalid document generation payload"))
		return
	}
	eng := DefaultEngine()
	generated, err := eng.GenerateDocument(c.Request.Context(), req)
	if err != nil {
		writeDocProcError(c, err)
		return
	}

	if req.SaveToAssets {
		if saveFn := eng.GetSaveAssetFunc(); saveFn != nil {
			assetID, assetURL, saveErr := saveFn(c.Request.Context(), userID, generated.Filename, generated.MimeType, generated.Data)
			if saveErr == nil {
				generated.SavedAssetID = assetID
				generated.SavedAssetURL = assetURL
			}
		}
	}

	if c.Query("download") == "1" || strings.EqualFold(c.Query("download"), "true") {
		c.Header("Content-Disposition", buildContentDisposition(generated.Filename))
		c.Header("X-Content-Type-Options", "nosniff")
		c.Header("X-DocProc-Engine", generated.EngineUsed)
		c.Data(http.StatusOK, generated.MimeType, generated.Data)
		return
	}

	common.ApiSuccess(c, gin.H{
		"filename":        generated.Filename,
		"format":          generated.Format,
		"mime_type":       generated.MimeType,
		"size_bytes":      generated.SizeBytes,
		"engine_used":     generated.EngineUsed,
		"saved_asset_id":  generated.SavedAssetID,
		"saved_asset_url": generated.SavedAssetURL,
		"data_base64":     base64.StdEncoding.EncodeToString(generated.Data),
	})
}

func buildContentDisposition(filename string) string {
	ascii := asciiSafeNameRegexp.ReplaceAllString(filename, "_")
	if strings.Trim(ascii, "_") == "" {
		ascii = "document"
	}
	return fmt.Sprintf(`attachment; filename="%s"; filename*=UTF-8''%s`, ascii, url.PathEscape(filename))
}
