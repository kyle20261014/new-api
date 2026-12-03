package workspace

import (
	"bytes"
	"encoding/base64"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/gabriel-vasile/mimetype"
	"gorm.io/gorm"
)

const MaxEvidenceUploadBytes = 10 * 1024 * 1024 // 10 MiB

var allowedImageMimes = map[string]string{
	"image/png":  ".png",
	"image/jpeg": ".jpg",
	"image/webp": ".webp",
	"image/gif":  ".gif",
}

func storageRootDir() string {
	if env := strings.TrimSpace(os.Getenv("MOWAN_WORKSPACE_STORAGE_DIR")); env != "" {
		return env
	}
	return filepath.Join("data", "mowan-workspace", "uploads")
}

// ValidateImagePayload checks size <= 10MB, verifies magic bytes via mimetype,
// and explicitly rejects SVG/HTML/script payloads even if disguised.
func ValidateImagePayload(data []byte) (mimeStr string, ext string, err error) {
	if len(data) == 0 {
		return "", "", common.NewMessage("Uploaded image cannot be empty")
	}
	if len(data) > MaxEvidenceUploadBytes {
		return "", "", common.NewMessage("Image size cannot exceed 10 MB")
	}
	head := bytes.ToLower(bytes.TrimSpace(data[:min(len(data), 512)]))
	if bytes.Contains(head, []byte("<svg")) ||
		bytes.Contains(head, []byte("<script")) ||
		bytes.Contains(head, []byte("<!doctype html")) ||
		bytes.Contains(head, []byte("<html")) {
		return "", "", common.NewMessage("SVG and active script payloads are not allowed")
	}
	detected := mimetype.Detect(data)
	if detected == nil {
		return "", "", common.NewMessage("Unsupported image format")
	}
	mimeName := strings.ToLower(strings.TrimSpace(detected.String()))
	// Strip parameters if any (e.g. text/xml; charset=utf-8).
	if base, _, ok := strings.Cut(mimeName, ";"); ok {
		mimeName = strings.TrimSpace(base)
	}
	if strings.Contains(mimeName, "svg") || strings.Contains(mimeName, "xml") || strings.Contains(mimeName, "html") {
		return "", "", common.NewMessage("SVG and active script payloads are not allowed")
	}
	ext, ok := allowedImageMimes[mimeName]
	if !ok {
		return "", "", common.NewMessage("Only PNG, JPG, WebP, and GIF images are supported")
	}
	return mimeName, ext, nil
}

func StoreValidatedUpload(db *gorm.DB, userID int, purpose string, data []byte) (*WorkspaceUpload, string, error) {
	if db == nil {
		return nil, "", errors.New("workspace database unavailable")
	}
	if userID <= 0 {
		return nil, "", common.NewMessage("Unauthorized")
	}
	if !slices.Contains([]string{"evidence", "background", "catalog_asset"}, purpose) {
		purpose = "evidence"
	}
	mimeStr, ext, err := ValidateImagePayload(data)
	if err != nil {
		return nil, "", err
	}
	randomID, randErr := common.GenerateRandomCharsKey(24)
	if randErr != nil || randomID == "" {
		randomID = strings.ReplaceAll(common.GetUUID(), "-", "")
	}
	uploadID := "wsu_" + randomID
	relDir := strconv.Itoa(userID)
	relPath := filepath.Join(relDir, uploadID+ext)
	fullDir := filepath.Join(storageRootDir(), relDir)
	if err := os.MkdirAll(fullDir, 0o700); err != nil {
		return nil, "", fmt.Errorf("create workspace upload directory: %w", err)
	}
	fullPath := filepath.Join(storageRootDir(), relPath)
	if err := os.WriteFile(fullPath, data, 0o600); err != nil {
		return nil, "", fmt.Errorf("write workspace upload file: %w", err)
	}
	record := &WorkspaceUpload{
		ID:        uploadID,
		UserID:    userID,
		Purpose:   purpose,
		MimeType:  mimeStr,
		SizeBytes: int64(len(data)),
		RelPath:   filepath.ToSlash(relPath),
	}
	if err := db.Create(record).Error; err != nil {
		_ = os.Remove(fullPath)
		return nil, "", err
	}
	return record, "/api/mowan/workspace/uploads/" + uploadID, nil
}

// NormalizeCatalogAssetURL sanitizes a catalog/expert/skill image URL for persistence.
// It rejects active schemes (javascript:, vbscript:, data:) and strips short-lived HMAC
// query strings from internal `/api/mowan/workspace/uploads/<id>` paths so DB rows stay canonical.
func NormalizeCatalogAssetURL(raw string, maxRunes int) string {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return ""
	}
	lower := strings.ToLower(trimmed)
	if strings.HasPrefix(lower, "javascript:") || strings.HasPrefix(lower, "vbscript:") || strings.HasPrefix(lower, "data:") {
		return ""
	}
	if strings.HasPrefix(trimmed, "/api/mowan/workspace/uploads/") {
		cleanPath, _, _ := strings.Cut(trimmed, "?")
		id := strings.TrimPrefix(cleanPath, "/api/mowan/workspace/uploads/")
		if id == "" || strings.ContainsAny(id, "/\\?#.") {
			return ""
		}
		trimmed = "/api/mowan/workspace/uploads/" + id
	}
	if maxRunes <= 0 {
		maxRunes = 512
	}
	runes := []rune(trimmed)
	if len(runes) > maxRunes {
		return string(runes[:maxRunes])
	}
	return trimmed
}

func ResolveUploadFilePath(record *WorkspaceUpload) (string, error) {
	if record == nil || strings.TrimSpace(record.RelPath) == "" {
		return "", errors.New("upload path is empty")
	}
	root, err := filepath.Abs(storageRootDir())
	if err != nil {
		return "", err
	}
	cleanRel := filepath.Clean(filepath.FromSlash(record.RelPath))
	if strings.HasPrefix(cleanRel, "..") || filepath.IsAbs(cleanRel) {
		return "", errors.New("invalid upload relative path")
	}
	target := filepath.Join(root, cleanRel)
	relCheck, err := filepath.Rel(root, target)
	if err != nil || strings.HasPrefix(relCheck, "..") {
		return "", errors.New("upload path escapes root")
	}
	return target, nil
}

// ValidateEvidenceURLs validates up to 6 evidence URLs: either workspace upload URLs
// owned by the user or magic-byte validated data:image/* URLs <= 10MB (rejecting SVG/scripts).
func ValidateEvidenceURLs(db *gorm.DB, userID int, urls []string) ([]string, error) {
	if len(urls) == 0 {
		return []string{}, nil
	}
	if len(urls) > 6 {
		return nil, common.NewMessage("At most 6 evidence images are allowed")
	}
	cleaned := make([]string, 0, len(urls))
	for _, raw := range urls {
		item := strings.TrimSpace(raw)
		if item == "" {
			continue
		}
		if strings.HasPrefix(item, "/api/mowan/workspace/uploads/") {
			cleanItem, _, _ := strings.Cut(item, "?")
			id := strings.TrimPrefix(cleanItem, "/api/mowan/workspace/uploads/")
			if id == "" || strings.ContainsAny(id, "/\\?#") {
				return nil, common.NewMessage("Invalid evidence upload URL")
			}
			var up WorkspaceUpload
			if err := db.First(&up, "id = ? AND user_id = ?", id, userID).Error; err != nil {
				return nil, common.NewMessage("Evidence upload does not exist or belongs to another user")
			}
			cleaned = append(cleaned, "/api/mowan/workspace/uploads/"+up.ID)
			continue
		}
		if strings.HasPrefix(strings.ToLower(item), "data:") {
			decoded, err := decodeDataImageURL(item)
			if err != nil {
				return nil, err
			}
			if _, _, err := ValidateImagePayload(decoded); err != nil {
				return nil, err
			}
			cleaned = append(cleaned, item)
			continue
		}
		return nil, common.NewMessage("Unsupported evidence URL format")
	}
	return cleaned, nil
}

// ValidateCustomBgURL validates empty string, safe built-in CSS gradients / workspace static paths,
// owned upload URLs, or magic-byte validated data URLs <= 10MB (rejecting SVG/javascript:).
func ValidateCustomBgURL(db *gorm.DB, userID int, raw string) (string, error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return "", nil
	}
	if len(trimmed) > MaxEvidenceUploadBytes*2 {
		return "", common.NewMessage("Custom background exceeds maximum size")
	}
	lower := strings.ToLower(trimmed)
	if strings.Contains(lower, "javascript:") || strings.Contains(lower, "<script") || strings.Contains(lower, "<svg") || strings.Contains(lower, "image/svg") {
		return "", common.NewMessage("Unsafe custom background value")
	}
	if strings.HasPrefix(trimmed, "/api/mowan/workspace/uploads/") {
		cleanPath, _, _ := strings.Cut(trimmed, "?")
		id := strings.TrimPrefix(cleanPath, "/api/mowan/workspace/uploads/")
		var up WorkspaceUpload
		if err := db.First(&up, "id = ? AND user_id = ?", id, userID).Error; err != nil {
			return "", common.NewMessage("Background upload does not exist or belongs to another user")
		}
		return "/api/mowan/workspace/uploads/" + up.ID, nil
	}
	if strings.HasPrefix(lower, "url(\"/api/mowan/workspace/uploads/") && strings.HasSuffix(trimmed, "\")") {
		inner := strings.TrimSuffix(strings.TrimPrefix(trimmed[4:], "\""), "\")")
		cleanInner, _, _ := strings.Cut(inner, "?")
		id := strings.TrimPrefix(cleanInner, "/api/mowan/workspace/uploads/")
		var up WorkspaceUpload
		if err := db.First(&up, "id = ? AND user_id = ?", id, userID).Error; err != nil {
			return "", common.NewMessage("Background upload does not exist or belongs to another user")
		}
		return fmt.Sprintf(`url("/api/mowan/workspace/uploads/%s")`, up.ID), nil
	}
	if strings.HasPrefix(lower, "data:") {
		decoded, err := decodeDataImageURL(trimmed)
		if err != nil {
			return "", err
		}
		if _, _, err := ValidateImagePayload(decoded); err != nil {
			return "", err
		}
		return trimmed, nil
	}
	if strings.HasPrefix(lower, "radial-gradient(") ||
		strings.HasPrefix(lower, "linear-gradient(") ||
		strings.HasPrefix(trimmed, "/images/mowan/") ||
		(strings.HasPrefix(lower, `url("/images/mowan/`) && strings.HasSuffix(trimmed, `")`)) {
		if strings.ContainsAny(trimmed, ";{}<>\\") {
			return "", common.NewMessage("Unsafe custom background value")
		}
		return trimmed, nil
	}
	return "", common.NewMessage("Unsupported custom background format")
}

func decodeDataImageURL(raw string) ([]byte, error) {
	header, payload, ok := strings.Cut(raw, ",")
	if !ok {
		return nil, common.NewMessage("Invalid data URL")
	}
	lowerHeader := strings.ToLower(strings.TrimSpace(header))
	if strings.Contains(lowerHeader, "svg") || !strings.HasPrefix(lowerHeader, "data:image/") || !strings.HasSuffix(lowerHeader, ";base64") {
		return nil, common.NewMessage("Only base64 raster image data URLs are allowed")
	}
	if len(payload) > (MaxEvidenceUploadBytes*4)/3+16 {
		return nil, common.NewMessage("Image size cannot exceed 10 MB")
	}
	decoded, err := base64.StdEncoding.DecodeString(strings.TrimSpace(payload))
	if err != nil {
		return nil, common.NewMessage("Invalid base64 image data")
	}
	return decoded, nil
}
