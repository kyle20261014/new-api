package workspace

import (
	"bytes"
	"context"
	"encoding/xml"
	"errors"
	"fmt"
	"html"
	"io"
	"net/http"
	"net/url"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/middleware"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/service/authz"
	"github.com/gabriel-vasile/mimetype"
	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

const (
	MaxAssetImageBytes    int64 = 20 * 1024 * 1024  // 20 MB
	MaxAssetAudioBytes    int64 = 50 * 1024 * 1024  // 50 MB
	MaxAssetDocumentBytes int64 = 100 * 1024 * 1024 // 100 MB
	MaxAssetVideoBytes    int64 = 300 * 1024 * 1024 // 300 MB

	MaxAssetNameRunes        = 50
	MaxAssetDescriptionRunes = 200
	MaxTextAssetRunes        = 5000

	AssetRetentionDays            = 30
	SystemTaskTypeAssetCleanup    = "mowan_workspace_asset_cleanup"
	assetCleanupDefaultBatchSize  = 100
	assetCleanupDefaultIntervalHr = 6
)

var (
	AllowedAssetKinds        = []string{"image", "audio", "video", "document", "text"}
	AllowedAssetSemanticTags = []string{"", "character", "scene", "prop"}

	// Allowed verified MIME types mapped to (kind, canonical extension).
	verifiedAssetMimeMap = map[string]struct {
		kind string
		ext  string
	}{
		// Images
		"image/png":     {kind: "image", ext: ".png"},
		"image/jpeg":    {kind: "image", ext: ".jpg"},
		"image/webp":    {kind: "image", ext: ".webp"},
		"image/gif":     {kind: "image", ext: ".gif"},
		"image/bmp":     {kind: "image", ext: ".bmp"},
		"image/avif":    {kind: "image", ext: ".avif"},
		"image/svg+xml": {kind: "image", ext: ".svg"},

		// Audio
		"audio/mpeg":      {kind: "audio", ext: ".mp3"},
		"audio/wav":       {kind: "audio", ext: ".wav"},
		"audio/x-wav":     {kind: "audio", ext: ".wav"},
		"audio/ogg":       {kind: "audio", ext: ".ogg"},
		"audio/flac":      {kind: "audio", ext: ".flac"},
		"audio/x-flac":    {kind: "audio", ext: ".flac"},
		"audio/mp4":       {kind: "audio", ext: ".m4a"},
		"audio/x-m4a":     {kind: "audio", ext: ".m4a"},
		"audio/aac":       {kind: "audio", ext: ".aac"},
		"audio/webm":      {kind: "audio", ext: ".webm"},
		"audio/aiff":      {kind: "audio", ext: ".aiff"},
		"audio/x-aiff":    {kind: "audio", ext: ".aiff"},
		"application/ogg": {kind: "audio", ext: ".ogg"},

		// Video
		"video/mp4":        {kind: "video", ext: ".mp4"},
		"video/webm":       {kind: "video", ext: ".webm"},
		"video/quicktime":  {kind: "video", ext: ".mov"},
		"video/x-msvideo":  {kind: "video", ext: ".avi"},
		"video/x-matroska": {kind: "video", ext: ".mkv"},
		"video/mpeg":       {kind: "video", ext: ".mpeg"},

		// Documents
		"application/pdf": {kind: "document", ext: ".pdf"},
		"application/vnd.openxmlformats-officedocument.wordprocessingml.document":   {kind: "document", ext: ".docx"},
		"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet":         {kind: "document", ext: ".xlsx"},
		"application/vnd.openxmlformats-officedocument.presentationml.presentation": {kind: "document", ext: ".pptx"},
		"application/msword":            {kind: "document", ext: ".doc"},
		"application/vnd.ms-excel":      {kind: "document", ext: ".xls"},
		"application/vnd.ms-powerpoint": {kind: "document", ext: ".ppt"},
		"application/rtf":               {kind: "document", ext: ".rtf"},
		"text/plain":                    {kind: "document", ext: ".txt"},
		"text/csv":                      {kind: "document", ext: ".csv"},
		"text/tab-separated-values":     {kind: "document", ext: ".tsv"},
		"text/markdown":                 {kind: "document", ext: ".md"},
		"application/json":              {kind: "document", ext: ".json"},
		"application/x-ndjson":          {kind: "document", ext: ".jsonl"},
		"application/xml":               {kind: "document", ext: ".xml"},
		"text/xml":                      {kind: "document", ext: ".xml"},
		"application/zip":               {kind: "document", ext: ".zip"},
		"application/x-yaml":            {kind: "document", ext: ".yaml"},
		"text/yaml":                     {kind: "document", ext: ".yaml"},
	}

	allowedTextDocExts = map[string]string{
		".txt":  "text/plain",
		".md":   "text/markdown",
		".csv":  "text/csv",
		".tsv":  "text/tab-separated-values",
		".json": "application/json",
		".yaml": "text/yaml",
		".yml":  "text/yaml",
		".log":  "text/plain",
		".sql":  "text/plain",
		".py":   "text/plain",
		".go":   "text/plain",
		".ts":   "text/plain",
		".tsx":  "text/plain",
		".js":   "text/plain",
		".jsx":  "text/plain",
		".css":  "text/plain",
		".xml":  "application/xml",
	}

	xmlCommentRe        = regexp.MustCompile(`(?s)<!--.*?-->`)
	svgOpenTagRe        = regexp.MustCompile(`(?i)<\s*(?:[a-z0-9_-]+:)?svg(?:[\s/>]|$)`)
	svgPostEventAttrRe  = regexp.MustCompile(`(?i)[\s/<]on[a-z0-9_-]+\s*=`)
	activeHTMLTagRe     = regexp.MustCompile(`(?i)(?:<!doctype\s+html\b|<\s*(?:html|script|iframe|object|embed|foreignobject|applet)\b|<\s*meta\b[^>]*http-equiv\b)`)
	svgStyleExternalURL = regexp.MustCompile(`(?i)url\(\s*['"]?\s*([^)'"]+)`)

	forbiddenSVGElements = map[string]struct{}{
		"script":           {},
		"foreignobject":    {},
		"iframe":           {},
		"object":           {},
		"embed":            {},
		"applet":           {},
		"meta":             {},
		"link":             {},
		"base":             {},
		"animate":          {},
		"animatemotion":    {},
		"animatetransform": {},
		"set":              {},
		"handler":          {},
		"listener":         {},
	}

	svgURIAttributes = map[string]struct{}{
		"href":       {},
		"src":        {},
		"action":     {},
		"formaction": {},
		"data":       {},
		"poster":     {},
		"background": {},
	}
)

// AssetLimitForKind returns the hard upload byte limit for an asset kind.
func AssetLimitForKind(kind string) int64 {
	switch kind {
	case "image":
		return MaxAssetImageBytes
	case "audio":
		return MaxAssetAudioBytes
	case "document":
		return MaxAssetDocumentBytes
	case "video":
		return MaxAssetVideoBytes
	default:
		return MaxAssetDocumentBytes
	}
}

func stripXMLComments(data []byte) []byte {
	stripped := xmlCommentRe.ReplaceAll(data, nil)
	// Strip any unclosed trailing XML comment so attackers cannot hide tags after it.
	if idx := bytes.Index(stripped, []byte("<!--")); idx >= 0 {
		stripped = stripped[:idx]
	}
	return stripped
}

func normalizeSVGAttrValue(val string) string {
	decoded := val
	for range 3 {
		next := html.UnescapeString(decoded)
		if next == decoded {
			break
		}
		decoded = next
	}
	var b strings.Builder
	b.Grow(len(decoded))
	for _, r := range decoded {
		if r <= 0x20 || unicode.IsSpace(r) || unicode.IsControl(r) {
			continue
		}
		b.WriteRune(unicode.ToLower(r))
	}
	return b.String()
}

func hasDangerousSVGScheme(normalized string) bool {
	return strings.Contains(normalized, "javascript:") ||
		strings.Contains(normalized, "vbscript:") ||
		strings.Contains(normalized, "data:text/html") ||
		strings.Contains(normalized, "data:image/svg+xml") ||
		strings.Contains(normalized, "data:application/")
}

func isUnsafeSVGStyle(val string) bool {
	norm := normalizeSVGAttrValue(val)
	if hasDangerousSVGScheme(norm) ||
		strings.Contains(norm, "expression(") ||
		strings.Contains(norm, "@import") ||
		strings.Contains(norm, "-moz-binding") ||
		strings.Contains(norm, "behavior:") {
		return true
	}
	// Allow only internal fragment references url(#id) in style; block external or data URLs.
	for _, m := range svgStyleExternalURL.FindAllStringSubmatch(val, -1) {
		if len(m) < 2 {
			continue
		}
		target := normalizeSVGAttrValue(m[1])
		if target != "" && !strings.HasPrefix(target, "#") {
			return true
		}
	}
	return false
}

// SanitizeSVG parses SVG payloads with strict XML token decoding and re-encodes only safe
// elements and attributes, stripping/rejecting active elements, all on* handlers, dangerous URIs,
// style expressions/external URLs, and XML directives (DOCTYPE/ENTITY).
func SanitizeSVG(raw []byte) ([]byte, error) {
	if len(raw) == 0 || !utf8.Valid(raw) || bytes.IndexByte(raw, 0) >= 0 {
		return nil, common.NewMessage("Invalid SVG payload")
	}
	// Strip UTF-8 BOM if present.
	raw = bytes.TrimPrefix(raw, []byte{0xEF, 0xBB, 0xBF})

	dec := xml.NewDecoder(bytes.NewReader(raw))
	dec.Strict = true
	dec.Entity = xml.HTMLEntity

	var out bytes.Buffer
	enc := xml.NewEncoder(&out)

	skipDepth := 0
	rootChecked := false
	sawSVGRoot := false

	for {
		tok, err := dec.Token()
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			return nil, common.NewMessage("Unsafe or malformed SVG payload rejected")
		}

		switch t := tok.(type) {
		case xml.Directive:
			// Reject <!DOCTYPE ...> / <!ENTITY ...> to eliminate XXE and entity expansion vectors.
			return nil, common.NewMessage("Unsafe SVG directive rejected")
		case xml.Comment, xml.ProcInst:
			// Drop comments and processing instructions (e.g., <?xml-stylesheet?>).
			continue
		case xml.StartElement:
			local := strings.ToLower(strings.TrimSpace(t.Name.Local))
			if local == "" {
				return nil, common.NewMessage("Invalid SVG element")
			}
			if !rootChecked {
				rootChecked = true
				if local != "svg" {
					return nil, common.NewMessage("Invalid SVG root element")
				}
				sawSVGRoot = true
			}
			if skipDepth > 0 {
				skipDepth++
				continue
			}
			if _, forbidden := forbiddenSVGElements[local]; forbidden {
				skipDepth++
				continue
			}

			cleanAttrs := make([]xml.Attr, 0, len(t.Attr)+1)
			if local == "svg" {
				cleanAttrs = append(cleanAttrs, xml.Attr{
					Name:  xml.Name{Local: "xmlns"},
					Value: "http://www.w3.org/2000/svg",
				})
			}

			for _, attr := range t.Attr {
				attrLocal := strings.ToLower(strings.TrimSpace(attr.Name.Local))
				attrSpace := strings.ToLower(strings.TrimSpace(attr.Name.Space))
				if attrLocal == "" {
					continue
				}
				// Drop xmlns / namespace re-declarations to avoid duplicate xmlns or injected namespaces.
				if attrLocal == "xmlns" || attrSpace == "xmlns" {
					continue
				}
				// Strip ALL event handlers regardless of prefix/casing (onload, onclick, onerror, etc.).
				if strings.HasPrefix(attrLocal, "on") {
					continue
				}

				normVal := normalizeSVGAttrValue(attr.Value)
				if hasDangerousSVGScheme(normVal) {
					continue
				}
				if attrLocal == "style" && isUnsafeSVGStyle(attr.Value) {
					continue
				}

				isURIAttr := attrSpace == "http://www.w3.org/1999/xlink" || attrSpace == "xlink"
				if !isURIAttr {
					_, isURIAttr = svgURIAttributes[attrLocal]
				}
				if isURIAttr {
					// Block external references on <use> and any unsafe scheme on URI attrs.
					if local == "use" && normVal != "" && !strings.HasPrefix(normVal, "#") {
						continue
					}
					if strings.HasPrefix(normVal, "data:") {
						continue
					}
					// Normalize xlink:href to clean SVG2 href.
					cleanAttrs = append(cleanAttrs, xml.Attr{
						Name:  xml.Name{Local: attr.Name.Local},
						Value: attr.Value,
					})
					continue
				}

				cleanAttrs = append(cleanAttrs, xml.Attr{
					Name:  xml.Name{Local: attr.Name.Local},
					Value: attr.Value,
				})
			}

			cleanStart := xml.StartElement{
				Name: xml.Name{Local: t.Name.Local},
				Attr: cleanAttrs,
			}
			if err := enc.EncodeToken(cleanStart); err != nil {
				return nil, common.NewMessage("Failed to encode sanitized SVG")
			}

		case xml.EndElement:
			if skipDepth > 0 {
				skipDepth--
				continue
			}
			if err := enc.EncodeToken(xml.EndElement{Name: xml.Name{Local: t.Name.Local}}); err != nil {
				return nil, common.NewMessage("Failed to encode sanitized SVG")
			}

		case xml.CharData:
			if skipDepth > 0 {
				continue
			}
			if err := enc.EncodeToken(t.Copy()); err != nil {
				return nil, common.NewMessage("Failed to encode sanitized SVG")
			}
		}
	}

	if !sawSVGRoot {
		return nil, common.NewMessage("Invalid SVG payload")
	}
	if err := enc.Flush(); err != nil {
		return nil, common.NewMessage("Failed to flush sanitized SVG")
	}

	cleaned := out.Bytes()
	// Final defense-in-depth post-check on serialized output.
	checkStr := html.UnescapeString(string(cleaned))
	checkLower := strings.ToLower(checkStr)
	if activeHTMLTagRe.MatchString(checkLower) ||
		svgPostEventAttrRe.MatchString(checkLower) ||
		hasDangerousSVGScheme(normalizeSVGAttrValue(checkStr)) {
		return nil, common.NewMessage("Unsafe SVG payload rejected")
	}
	return cleaned, nil
}

// ValidatedAssetPayload contains magic-byte verified payload metadata.
type ValidatedAssetPayload struct {
	Kind     string
	MimeType string
	FileExt  string
	Data     []byte
}

func looksLikeSVG(data []byte, extLower string, declaredBase string) bool {
	if len(data) == 0 || !utf8.Valid(data) || bytes.IndexByte(data, 0) >= 0 {
		return false
	}
	if extLower == ".svg" || declaredBase == "image/svg+xml" {
		return true
	}
	stripped := bytes.TrimSpace(stripXMLComments(bytes.TrimPrefix(data, []byte{0xEF, 0xBB, 0xBF})))
	if !bytes.HasPrefix(stripped, []byte("<")) {
		return false
	}
	return svgOpenTagRe.Match(stripped)
}

func looksLikeActiveHTML(data []byte) bool {
	if len(data) == 0 || !utf8.Valid(data) || bytes.IndexByte(data, 0) >= 0 {
		return false
	}
	stripped := stripXMLComments(bytes.TrimPrefix(data, []byte{0xEF, 0xBB, 0xBF}))
	return activeHTMLTagRe.Match(stripped)
}

// ValidateAssetUpload inspects actual magic bytes via mimetype (never trusting client Content-Type
// or filename extension alone), sanitizes SVG payloads, rejects spoofed/executable/HTML files,
// and enforces hard per-type size limits (20/50/100/300 MB).
func ValidateAssetUpload(filename string, declaredContentType string, data []byte) (*ValidatedAssetPayload, error) {
	if len(data) == 0 {
		return nil, common.NewMessage("Uploaded file cannot be empty")
	}
	extLower := strings.ToLower(filepath.Ext(strings.TrimSpace(filename)))
	declaredBase := strings.ToLower(strings.TrimSpace(declaredContentType))
	if base, _, ok := strings.Cut(declaredBase, ";"); ok {
		declaredBase = strings.TrimSpace(base)
	}

	// Explicit SVG handling before generic MIME detection so comment-prefixed or embedded script SVGs
	// are always parsed with strict XML token sanitization (never stored raw as application/xml).
	if looksLikeSVG(data, extLower, declaredBase) {
		if int64(len(data)) > MaxAssetImageBytes {
			return nil, common.NewMessage("Image file exceeds 20 MB limit")
		}
		sanitized, err := SanitizeSVG(data)
		if err != nil {
			return nil, err
		}
		return &ValidatedAssetPayload{
			Kind:     "image",
			MimeType: "image/svg+xml",
			FileExt:  ".svg",
			Data:     sanitized,
		}, nil
	}

	detected := mimetype.Detect(data)
	if detected == nil {
		return nil, common.NewMessage("Unable to determine file format")
	}
	detectedMime := strings.ToLower(strings.TrimSpace(detected.String()))
	if base, _, ok := strings.Cut(detectedMime, ";"); ok {
		detectedMime = strings.TrimSpace(base)
	}

	// Reject HTML/JS/executable disguised uploads unconditionally.
	if detectedMime == "text/html" ||
		detectedMime == "application/javascript" ||
		detectedMime == "text/javascript" ||
		detectedMime == "application/x-executable" ||
		detectedMime == "application/x-mach-binary" ||
		detectedMime == "application/x-elf" ||
		detectedMime == "application/vnd.microsoft.portable-executable" ||
		detectedMime == "application/x-msdownload" {
		return nil, common.NewMessage("Unsupported or unsafe file format")
	}
	if looksLikeActiveHTML(data) {
		return nil, common.NewMessage("HTML and active script files are not allowed")
	}

	// Handle Office OOXML containers which mimetype may detect as application/zip when minimal.
	if detectedMime == "application/zip" {
		switch extLower {
		case ".docx":
			detectedMime = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
		case ".xlsx":
			detectedMime = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
		case ".pptx":
			detectedMime = "application/vnd.openxmlformats-officedocument.presentationml.presentation"
		}
	}
	// Refine plain text subtypes when filename extension is a safe text/code document extension.
	if detectedMime == "text/plain" {
		if mappedMime, ok := allowedTextDocExts[extLower]; ok {
			detectedMime = mappedMime
		}
	}

	spec, ok := verifiedAssetMimeMap[detectedMime]
	if !ok {
		return nil, common.NewMessage("Unsupported file format: {{mime}}", map[string]any{"mime": detectedMime})
	}

	// Detect blatant MIME spoofing: e.g. client claims image/png or .png but magic bytes are text/plain or pdf!
	if declaredBase != "" && declaredBase != "application/octet-stream" {
		if strings.HasPrefix(declaredBase, "image/") && spec.kind != "image" {
			return nil, common.NewMessage("File content does not match declared image type")
		}
		if strings.HasPrefix(declaredBase, "audio/") && spec.kind != "audio" && spec.kind != "video" {
			return nil, common.NewMessage("File content does not match declared audio type")
		}
		if strings.HasPrefix(declaredBase, "video/") && spec.kind != "video" && spec.kind != "audio" {
			return nil, common.NewMessage("File content does not match declared video type")
		}
	}
	if extLower != "" {
		switch extLower {
		case ".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp", ".avif", ".svg":
			if spec.kind != "image" {
				return nil, common.NewMessage("File content does not match image extension")
			}
		case ".mp3", ".wav", ".ogg", ".flac", ".m4a", ".aac", ".aiff":
			if spec.kind != "audio" && spec.kind != "video" {
				return nil, common.NewMessage("File content does not match audio extension")
			}
		case ".mp4", ".mov", ".avi", ".mkv", ".mpeg":
			if spec.kind != "video" && spec.kind != "audio" {
				return nil, common.NewMessage("File content does not match video extension")
			}
		case ".pdf", ".docx", ".xlsx", ".pptx", ".doc", ".xls", ".ppt":
			if spec.kind != "document" {
				return nil, common.NewMessage("File content does not match document extension")
			}
		}
	}

	// Enforce per-type hard byte limit.
	limit := AssetLimitForKind(spec.kind)
	if int64(len(data)) > limit {
		return nil, common.NewMessage("File size exceeds limit for {{kind}} ({{limit}} MB)", map[string]any{
			"kind":  spec.kind,
			"limit": limit / (1024 * 1024),
		})
	}

	finalExt := spec.ext
	if spec.kind == "document" && extLower != "" {
		if _, ok := allowedTextDocExts[extLower]; ok {
			finalExt = extLower
		}
	}
	return &ValidatedAssetPayload{
		Kind:     spec.kind,
		MimeType: detectedMime,
		FileExt:  finalExt,
		Data:     data,
	}, nil
}

func AssetContentURL(assetID string) string {
	return "/api/mowan/workspace/assets/" + assetID + "/content"
}

// SignedAssetContentURL builds a short-lived HMAC-signed workspace asset content URL
// suitable for browser <img>/<video>/<audio>/<a> tags without cookies or bearer tokens.
func SignedAssetContentURL(assetID string, userID int) string {
	return middleware.SignWorkspaceMediaURL(AssetContentURL(assetID), userID)
}

func truncateRunes(s string, maxRunes int) string {
	runes := []rune(s)
	if len(runes) <= maxRunes {
		return s
	}
	return string(runes[:maxRunes])
}

// SaveAssetInput is the exported seam input for Wave 2 sibling docmedia-sidecar-and-processing
// and Wave 3 multimodal studios to persist assets into the unified library.
type SaveAssetInput struct {
	UserID              int
	Filename            string
	DeclaredContentType string
	Name                string
	Description         string
	SemanticTag         string
	Meta                map[string]any
	Locked              bool
	Data                []byte
}

// SaveAssetRecord validates, writes to BlobStore, and persists a WorkspaceAsset record (30-day expiration).
// Exported seam for Wave 2/3 packages.
func SaveAssetRecord(ctx context.Context, db *gorm.DB, store BlobStore, input SaveAssetInput) (*WorkspaceAsset, error) {
	if db == nil {
		return nil, errors.New("workspace database unavailable")
	}
	if input.UserID <= 0 {
		return nil, common.NewMessage("Unauthorized")
	}
	if store == nil {
		store = DefaultBlobStore()
	}

	validated, err := ValidateAssetUpload(input.Filename, input.DeclaredContentType, input.Data)
	if err != nil {
		return nil, err
	}

	name := strings.TrimSpace(input.Name)
	if name == "" {
		base := strings.TrimSpace(filepath.Base(input.Filename))
		if base == "" || base == "." || base == "/" {
			name = "asset" + validated.FileExt
		} else {
			name = base
		}
	}
	name = truncateRunes(name, MaxAssetNameRunes)
	if name == "" {
		return nil, common.NewMessage("Asset name is required")
	}
	desc := strings.TrimSpace(input.Description)
	if utf8.RuneCountInString(desc) > MaxAssetDescriptionRunes {
		return nil, common.NewMessage("Asset description cannot exceed 200 characters")
	}

	semanticTag := strings.TrimSpace(input.SemanticTag)
	if validated.Kind != "image" {
		semanticTag = ""
	} else if !slices.Contains(AllowedAssetSemanticTags, semanticTag) {
		return nil, common.NewMessage("Invalid image semantic tag")
	}

	assetID := "ast_" + strings.ReplaceAll(common.GetUUID(), "-", "")
	storageKey := fmt.Sprintf("u%d/%s/%s%s", input.UserID, validated.Kind, assetID, validated.FileExt)

	blobMeta, err := store.Put(ctx, storageKey, bytes.NewReader(validated.Data), validated.MimeType)
	if err != nil {
		return nil, fmt.Errorf("store workspace asset blob: %w", err)
	}

	now := time.Now()
	expiresAt := now.Add(AssetRetentionDays * 24 * time.Hour)
	metaMap := JSONAnyMap{}
	for k, v := range input.Meta {
		metaMap[k] = v
	}

	record := &WorkspaceAsset{
		ID:            assetID,
		UserID:        input.UserID,
		Kind:          validated.Kind,
		SemanticTag:   semanticTag,
		Name:          name,
		Description:   desc,
		MimeType:      validated.MimeType,
		FileExt:       validated.FileExt,
		SizeBytes:     int64(len(validated.Data)),
		StorageDriver: store.Driver(),
		StorageKey:    storageKey,
		SHA256:        blobMeta.SHA256,
		Meta:          metaMap,
		Locked:        input.Locked,
		ExpiresAt:     &expiresAt,
	}
	if err := db.WithContext(ctx).Create(record).Error; err != nil {
		_ = store.Delete(ctx, storageKey)
		return nil, err
	}
	return record, nil
}

// CreateTextAsset creates a permanent text snippet asset (<= 5,000 runes, ExpiresAt == nil).
func CreateTextAsset(ctx context.Context, db *gorm.DB, userID int, name, description, content string) (*WorkspaceAsset, error) {
	if db == nil {
		return nil, errors.New("workspace database unavailable")
	}
	if userID <= 0 {
		return nil, common.NewMessage("Unauthorized")
	}
	name = strings.TrimSpace(name)
	description = strings.TrimSpace(description)
	content = strings.TrimSpace(content)
	if name == "" || utf8.RuneCountInString(name) > MaxAssetNameRunes {
		return nil, common.NewMessage("Asset name is required and must be within 50 characters")
	}
	if utf8.RuneCountInString(description) > MaxAssetDescriptionRunes {
		return nil, common.NewMessage("Asset description cannot exceed 200 characters")
	}
	if content == "" || utf8.RuneCountInString(content) > MaxTextAssetRunes {
		return nil, common.NewMessage("Text asset content is required and must be within 5000 characters")
	}

	record := &WorkspaceAsset{
		ID:            "ast_" + strings.ReplaceAll(common.GetUUID(), "-", ""),
		UserID:        userID,
		Kind:          "text",
		SemanticTag:   "",
		Name:          name,
		Description:   description,
		TextContent:   content,
		MimeType:      "text/plain",
		FileExt:       ".txt",
		SizeBytes:     int64(len(content)),
		StorageDriver: "db",
		StorageKey:    "",
		Meta:          JSONAnyMap{},
		ExpiresAt:     nil, // Permanent retention for text assets!
	}
	if err := db.WithContext(ctx).Create(record).Error; err != nil {
		return nil, err
	}
	return record, nil
}

// ReadAssetBytes loads an owner-verified asset's raw bytes from DB (text) or BlobStore (files).
// Exported seam for Wave 2 sibling docmedia-sidecar-and-processing and Wave 3 studios.
func ReadAssetBytes(ctx context.Context, db *gorm.DB, store BlobStore, userID int, assetID string, maxBytes int64) (*WorkspaceAsset, []byte, error) {
	if db == nil {
		return nil, nil, errors.New("workspace database unavailable")
	}
	assetID = strings.TrimSpace(assetID)
	if assetID == "" || strings.ContainsAny(assetID, "/\\.") {
		return nil, nil, common.NewMessage("Invalid asset ID")
	}
	var asset WorkspaceAsset
	if err := db.WithContext(ctx).First(&asset, "id = ? AND user_id = ?", assetID, userID).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, nil, common.NewMessage("Asset not found")
		}
		return nil, nil, err
	}
	if asset.Kind == "text" {
		data := []byte(asset.TextContent)
		if maxBytes > 0 && int64(len(data)) > maxBytes {
			return &asset, nil, common.NewMessage("Asset exceeds maximum readable size")
		}
		return &asset, data, nil
	}
	if store == nil {
		store = DefaultBlobStore()
	}
	rc, _, err := store.Open(ctx, asset.StorageKey)
	if err != nil {
		return &asset, nil, err
	}
	defer rc.Close()

	var reader io.Reader = rc
	if maxBytes > 0 {
		reader = io.LimitReader(rc, maxBytes+1)
	}
	data, err := io.ReadAll(reader)
	if err != nil {
		return &asset, nil, err
	}
	if maxBytes > 0 && int64(len(data)) > maxBytes {
		return &asset, nil, common.NewMessage("Asset exceeds maximum readable size")
	}
	return &asset, data, nil
}

// CleanupExpiredAssets removes expired, unlocked, non-text assets from both BlobStore and DB.
func CleanupExpiredAssets(ctx context.Context, db *gorm.DB, store BlobStore, now time.Time, batchSize int) (int64, error) {
	if db == nil {
		return 0, errors.New("workspace database unavailable")
	}
	if store == nil {
		store = DefaultBlobStore()
	}
	if batchSize <= 0 {
		batchSize = assetCleanupDefaultBatchSize
	}
	var totalDeleted int64
	for {
		if err := ctx.Err(); err != nil {
			return totalDeleted, err
		}
		var expired []WorkspaceAsset
		if err := db.WithContext(ctx).
			Where("kind <> ? AND locked = ? AND expires_at IS NOT NULL AND expires_at < ?", "text", false, now).
			Order("expires_at asc").
			Limit(batchSize).
			Find(&expired).Error; err != nil {
			return totalDeleted, err
		}
		if len(expired) == 0 {
			break
		}
		idsToDelete := make([]string, 0, len(expired))
		for _, item := range expired {
			if item.Kind == "text" || item.Locked || item.ExpiresAt == nil || !item.ExpiresAt.Before(now) {
				continue
			}
			if item.StorageKey != "" {
				if err := store.Delete(ctx, item.StorageKey); err != nil {
					common.SysError(common.LogText("workspace asset cleanup blob delete failed id=%s key=%s err=%v", item.ID, item.StorageKey, err))
					continue
				}
			}
			idsToDelete = append(idsToDelete, item.ID)
		}
		if len(idsToDelete) == 0 {
			break
		}
		res := db.WithContext(ctx).Where("id IN ? AND kind <> ? AND locked = ?", idsToDelete, "text", false).Delete(&WorkspaceAsset{})
		if res.Error != nil {
			return totalDeleted, res.Error
		}
		totalDeleted += res.RowsAffected
		if len(expired) < batchSize {
			break
		}
	}
	return totalDeleted, nil
}

type assetCleanupSystemTaskHandler struct{}

func (assetCleanupSystemTaskHandler) Type() string { return SystemTaskTypeAssetCleanup }

func (assetCleanupSystemTaskHandler) Enabled() bool {
	return common.GetEnvOrDefaultBool("WORKSPACE_ASSET_CLEANUP_ENABLED", true)
}

func (assetCleanupSystemTaskHandler) Interval() time.Duration {
	hours := common.GetEnvOrDefault("WORKSPACE_ASSET_CLEANUP_INTERVAL_HOURS", assetCleanupDefaultIntervalHr)
	if hours < 1 {
		hours = assetCleanupDefaultIntervalHr
	}
	return time.Duration(hours) * time.Hour
}

func (assetCleanupSystemTaskHandler) NewPayload() any { return nil }

func (assetCleanupSystemTaskHandler) Run(ctx context.Context, task *model.SystemTask, runnerID string) {
	deleted, err := CleanupExpiredAssets(ctx, model.DB, DefaultBlobStore(), time.Now(), assetCleanupDefaultBatchSize)
	if err != nil {
		_ = model.FinishSystemTask(task.TaskID, runnerID, model.SystemTaskStatusFailed, nil, err.Error())
		return
	}
	_ = model.FinishSystemTask(task.TaskID, runnerID, model.SystemTaskStatusSucceeded, map[string]any{
		"deleted_count": deleted,
	}, "")
}

// RegisterAssetCleanupTask registers the distributed 30-day workspace asset cleanup system task.
func RegisterAssetCleanupTask() {
	service.RegisterSystemTaskHandler(assetCleanupSystemTaskHandler{})
}

type AssetDTO struct {
	ID          string     `json:"id"`
	UserID      int        `json:"user_id"`
	Kind        string     `json:"kind"`
	SemanticTag string     `json:"semantic_tag"`
	Name        string     `json:"name"`
	Description string     `json:"description"`
	TextContent string     `json:"text_content,omitempty"`
	MimeType    string     `json:"mime_type"`
	FileExt     string     `json:"file_ext"`
	SizeBytes   int64      `json:"size_bytes"`
	URL         string     `json:"url"`
	Meta        JSONAnyMap `json:"meta"`
	Pinned      bool       `json:"pinned"`
	Locked      bool       `json:"locked"`
	Permanent   bool       `json:"permanent"`
	ExpiresAt   *time.Time `json:"expires_at"`
	CreatedAt   int64      `json:"created_at"`
	UpdatedAt   int64      `json:"updated_at"`
}

func toAssetDTO(a WorkspaceAsset) AssetDTO {
	urlStr := ""
	if a.Kind != "text" {
		urlStr = middleware.SignWorkspaceMediaURL(AssetContentURL(a.ID), a.UserID)
	}
	meta := a.Meta
	if meta == nil {
		meta = JSONAnyMap{}
	}
	return AssetDTO{
		ID:          a.ID,
		UserID:      a.UserID,
		Kind:        a.Kind,
		SemanticTag: a.SemanticTag,
		Name:        a.Name,
		Description: a.Description,
		TextContent: a.TextContent,
		MimeType:    a.MimeType,
		FileExt:     a.FileExt,
		SizeBytes:   a.SizeBytes,
		URL:         urlStr,
		Meta:        meta,
		Pinned:      a.Pinned,
		Locked:      a.Locked,
		Permanent:   a.Kind == "text" || a.ExpiresAt == nil,
		ExpiresAt:   a.ExpiresAt,
		CreatedAt:   a.CreatedAt,
		UpdatedAt:   a.UpdatedAt,
	}
}

func ListAssets(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	kind := strings.TrimSpace(c.DefaultQuery("kind", "all"))
	if kind != "all" && !slices.Contains(AllowedAssetKinds, kind) {
		writeWorkspaceBadRequest(c, common.NewMessage("Invalid asset kind"))
		return
	}
	semanticTag := strings.TrimSpace(c.DefaultQuery("semantic_tag", "all"))
	if semanticTag != "all" && !slices.Contains(AllowedAssetSemanticTags, semanticTag) {
		writeWorkspaceBadRequest(c, common.NewMessage("Invalid image semantic tag"))
		return
	}
	queryText := strings.TrimSpace(c.Query("q"))
	limit, _ := strconv.Atoi(c.DefaultQuery("limit", "100"))
	if limit <= 0 || limit > 200 {
		limit = 100
	}
	offset, _ := strconv.Atoi(c.DefaultQuery("offset", "0"))
	if offset < 0 {
		offset = 0
	}

	db := model.DB.WithContext(c.Request.Context())
	q := db.Model(&WorkspaceAsset{}).Where("user_id = ?", userID)
	if kind != "all" {
		q = q.Where("kind = ?", kind)
	}
	if semanticTag != "all" && semanticTag != "" {
		q = q.Where("kind = ? AND semantic_tag = ?", "image", semanticTag)
	}
	if queryText != "" {
		like := "%" + queryText + "%"
		q = q.Where("name LIKE ? OR description LIKE ? OR text_content LIKE ?", like, like, like)
	}

	var total int64
	if err := q.Count(&total).Error; err != nil {
		common.ApiErrorStatus(c, http.StatusInternalServerError, common.NewMessage("Failed to count workspace assets"))
		return
	}
	var rows []WorkspaceAsset
	if err := q.Order("pinned desc, created_at desc").Offset(offset).Limit(limit).Find(&rows).Error; err != nil {
		common.ApiErrorStatus(c, http.StatusInternalServerError, common.NewMessage("Failed to load workspace assets"))
		return
	}
	items := make([]AssetDTO, 0, len(rows))
	for _, r := range rows {
		items = append(items, toAssetDTO(r))
	}
	common.ApiSuccess(c, gin.H{
		"items": items,
		"total": total,
	})
}

func UploadAsset(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	// Hard ceiling at MaxAssetVideoBytes (300MB) + small multipart header allowance.
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, MaxAssetVideoBytes+256*1024)
	fileHeader, err := c.FormFile("file")
	if err != nil {
		var maxBytesErr *http.MaxBytesError
		if errors.As(err, &maxBytesErr) || strings.Contains(strings.ToLower(err.Error()), "too large") {
			common.ApiErrorStatus(c, http.StatusRequestEntityTooLarge, common.NewMessage("Uploaded file exceeds 300 MB maximum limit"))
			return
		}
		writeWorkspaceBadRequest(c, common.NewMessage("Asset file is required"))
		return
	}
	if fileHeader.Size > MaxAssetVideoBytes {
		common.ApiErrorStatus(c, http.StatusRequestEntityTooLarge, common.NewMessage("Uploaded file exceeds 300 MB maximum limit"))
		return
	}
	file, err := fileHeader.Open()
	if err != nil {
		writeWorkspaceBadRequest(c, common.NewMessage("Failed to read uploaded asset"))
		return
	}
	defer file.Close()

	data, err := io.ReadAll(io.LimitReader(file, MaxAssetVideoBytes+1))
	if err != nil {
		writeWorkspaceBadRequest(c, common.NewMessage("Failed to read uploaded asset"))
		return
	}
	if int64(len(data)) > MaxAssetVideoBytes {
		common.ApiErrorStatus(c, http.StatusRequestEntityTooLarge, common.NewMessage("Uploaded file exceeds 300 MB maximum limit"))
		return
	}

	record, err := SaveAssetRecord(c.Request.Context(), model.DB, DefaultBlobStore(), SaveAssetInput{
		UserID:              userID,
		Filename:            fileHeader.Filename,
		DeclaredContentType: fileHeader.Header.Get("Content-Type"),
		Name:                c.PostForm("name"),
		Description:         c.PostForm("description"),
		SemanticTag:         c.PostForm("semantic_tag"),
		Data:                data,
	})
	if err != nil {
		writeWorkspaceBadRequest(c, err)
		return
	}
	common.ApiSuccess(c, toAssetDTO(*record))
}

func CreateTextAssetHandler(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	var req struct {
		Name        string `json:"name"`
		Description string `json:"description"`
		TextContent string `json:"text_content"`
	}
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		writeWorkspaceBadRequest(c, common.NewMessage("Invalid text asset payload"))
		return
	}
	record, err := CreateTextAsset(c.Request.Context(), model.DB, userID, req.Name, req.Description, req.TextContent)
	if err != nil {
		writeWorkspaceBadRequest(c, err)
		return
	}
	common.ApiSuccess(c, toAssetDTO(*record))
}

func GetAsset(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	assetID := strings.TrimSpace(c.Param("id"))
	var asset WorkspaceAsset
	if err := model.DB.WithContext(c.Request.Context()).First(&asset, "id = ?", assetID).Error; err != nil {
		common.ApiErrorStatus(c, http.StatusNotFound, common.NewMessage("Asset not found"))
		return
	}
	if asset.UserID != userID {
		common.ApiErrorStatus(c, http.StatusForbidden, common.NewMessage("Forbidden"))
		return
	}
	common.ApiSuccess(c, toAssetDTO(asset))
}

func UpdateAsset(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	assetID := strings.TrimSpace(c.Param("id"))
	db := model.DB.WithContext(c.Request.Context())
	var asset WorkspaceAsset
	if err := db.First(&asset, "id = ?", assetID).Error; err != nil {
		common.ApiErrorStatus(c, http.StatusNotFound, common.NewMessage("Asset not found"))
		return
	}
	if asset.UserID != userID {
		common.ApiErrorStatus(c, http.StatusForbidden, common.NewMessage("Forbidden"))
		return
	}
	var req struct {
		Name        *string `json:"name"`
		Description *string `json:"description"`
		SemanticTag *string `json:"semantic_tag"`
		TextContent *string `json:"text_content"`
		Pinned      *bool   `json:"pinned"`
		Locked      *bool   `json:"locked"`
	}
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		writeWorkspaceBadRequest(c, common.NewMessage("Invalid asset update payload"))
		return
	}
	if req.Name != nil {
		name := strings.TrimSpace(*req.Name)
		if name == "" || utf8.RuneCountInString(name) > MaxAssetNameRunes {
			writeWorkspaceBadRequest(c, common.NewMessage("Asset name is required and must be within 50 characters"))
			return
		}
		asset.Name = name
	}
	if req.Description != nil {
		desc := strings.TrimSpace(*req.Description)
		if utf8.RuneCountInString(desc) > MaxAssetDescriptionRunes {
			writeWorkspaceBadRequest(c, common.NewMessage("Asset description cannot exceed 200 characters"))
			return
		}
		asset.Description = desc
	}
	if req.SemanticTag != nil {
		tag := strings.TrimSpace(*req.SemanticTag)
		if asset.Kind != "image" && tag != "" {
			writeWorkspaceBadRequest(c, common.NewMessage("Semantic tag is only supported for image assets"))
			return
		}
		if !slices.Contains(AllowedAssetSemanticTags, tag) {
			writeWorkspaceBadRequest(c, common.NewMessage("Invalid image semantic tag"))
			return
		}
		asset.SemanticTag = tag
	}
	if req.TextContent != nil {
		if asset.Kind != "text" {
			writeWorkspaceBadRequest(c, common.NewMessage("Only text assets support editing text content"))
			return
		}
		content := strings.TrimSpace(*req.TextContent)
		if content == "" || utf8.RuneCountInString(content) > MaxTextAssetRunes {
			writeWorkspaceBadRequest(c, common.NewMessage("Text asset content is required and must be within 5000 characters"))
			return
		}
		asset.TextContent = content
		asset.SizeBytes = int64(len(content))
		asset.ExpiresAt = nil
	}
	if req.Pinned != nil {
		asset.Pinned = *req.Pinned
	}
	if req.Locked != nil {
		asset.Locked = *req.Locked
	}
	asset.UpdatedAt = time.Now().Unix()
	if err := db.Save(&asset).Error; err != nil {
		common.ApiErrorStatus(c, http.StatusInternalServerError, common.NewMessage("Failed to update asset"))
		return
	}
	common.ApiSuccess(c, toAssetDTO(asset))
}

func DeleteAsset(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	assetID := strings.TrimSpace(c.Param("id"))
	db := model.DB.WithContext(c.Request.Context())
	var asset WorkspaceAsset
	if err := db.First(&asset, "id = ?", assetID).Error; err != nil {
		common.ApiErrorStatus(c, http.StatusNotFound, common.NewMessage("Asset not found"))
		return
	}
	if asset.UserID != userID {
		common.ApiErrorStatus(c, http.StatusForbidden, common.NewMessage("Forbidden"))
		return
	}
	if asset.StorageKey != "" {
		_ = DefaultBlobStore().Delete(c.Request.Context(), asset.StorageKey)
	}
	if err := db.Delete(&asset).Error; err != nil {
		common.ApiErrorStatus(c, http.StatusInternalServerError, common.NewMessage("Failed to delete asset"))
		return
	}
	common.ApiSuccess(c, gin.H{"deleted": true, "id": asset.ID})
}

const MaxBatchAssetOpCount = 100

// AssetReferenceSummary captures how many workspace records currently reference an asset (W-35).
type AssetReferenceSummary struct {
	AssetID         string `json:"asset_id"`
	TotalReferences int64  `json:"total_references"`
	Conversations   int64  `json:"conversations"`
	Messages        int64  `json:"messages"`
	StudioTasks     int64  `json:"studio_tasks"`
	MediaJobs       int64  `json:"media_jobs"`
	Memories        int64  `json:"memories"`
	ClonedVoices    int64  `json:"cloned_voices"`
}

// AssetReferenceCounterFunc allows child packages (agentkit, studios, mediaworker) to report
// references to user assets without introducing Go import cycles.
type AssetReferenceCounterFunc func(ctx context.Context, db *gorm.DB, userID int, assetIDs []string, out map[string]*AssetReferenceSummary) error

type namedAssetRefCounter struct {
	name string
	fn   AssetReferenceCounterFunc
}

var (
	assetRefCountersMu sync.RWMutex
	assetRefCounters   []namedAssetRefCounter
)

// RegisterAssetReferenceCounter registers a named reference counter consulted before asset deletion.
func RegisterAssetReferenceCounter(name string, fn AssetReferenceCounterFunc) {
	if fn == nil {
		return
	}
	assetRefCountersMu.Lock()
	defer assetRefCountersMu.Unlock()
	for i := range assetRefCounters {
		if name != "" && assetRefCounters[i].name == name {
			assetRefCounters[i].fn = fn
			return
		}
	}
	assetRefCounters = append(assetRefCounters, namedAssetRefCounter{name: name, fn: fn})
}

func normalizeAssetIDList(raw []string) []string {
	out := make([]string, 0, len(raw))
	seen := make(map[string]struct{}, len(raw))
	for _, id := range raw {
		trimmed := strings.TrimSpace(id)
		if trimmed == "" || len(trimmed) > 64 {
			continue
		}
		if _, dup := seen[trimmed]; dup {
			continue
		}
		seen[trimmed] = struct{}{}
		out = append(out, trimmed)
	}
	return out
}

// ComputeAssetReferences counts references to each owned asset ID across conversations/messages
// and all registered child-package counters (memories, studio tasks, cloned voices, media jobs).
func ComputeAssetReferences(ctx context.Context, db *gorm.DB, userID int, assetIDs []string) (map[string]AssetReferenceSummary, int64, error) {
	if db == nil {
		return nil, 0, errors.New("workspace database unavailable")
	}
	cleanIDs := normalizeAssetIDList(assetIDs)
	resMap := make(map[string]*AssetReferenceSummary, len(cleanIDs))
	if len(cleanIDs) == 0 {
		return map[string]AssetReferenceSummary{}, 0, nil
	}
	idSet := make(map[string]struct{}, len(cleanIDs))
	for _, id := range cleanIDs {
		idSet[id] = struct{}{}
		resMap[id] = &AssetReferenceSummary{AssetID: id}
	}

	// 1. Count references in workspace chat messages & distinct conversations.
	var msgs []struct {
		ConversationID string
		Attachments    JSONAssetRefSlice `gorm:"column:attachments_json"`
	}
	likeQuery := db.WithContext(ctx).Model(&WorkspaceMessage{}).
		Select("conversation_id, attachments_json").
		Where("user_id = ? AND attachments_json <> '' AND attachments_json <> '[]'", userID)
	orConds := make([]string, 0, len(cleanIDs))
	orArgs := make([]any, 0, len(cleanIDs))
	for _, id := range cleanIDs {
		orConds = append(orConds, "attachments_json LIKE ?")
		orArgs = append(orArgs, "%"+id+"%")
	}
	if len(orConds) > 0 {
		likeQuery = likeQuery.Where("("+strings.Join(orConds, " OR ")+")", orArgs...)
	}
	if err := likeQuery.Find(&msgs).Error; err == nil {
		convSeenByAsset := make(map[string]map[string]struct{}, len(cleanIDs))
		for _, m := range msgs {
			matchedInMsg := map[string]struct{}{}
			for _, att := range m.Attachments {
				if _, ok := idSet[att.AssetID]; ok {
					matchedInMsg[att.AssetID] = struct{}{}
				}
			}
			for aid := range matchedInMsg {
				resMap[aid].Messages++
				if m.ConversationID != "" {
					if convSeenByAsset[aid] == nil {
						convSeenByAsset[aid] = map[string]struct{}{}
					}
					convSeenByAsset[aid][m.ConversationID] = struct{}{}
				}
			}
		}
		for aid, convs := range convSeenByAsset {
			resMap[aid].Conversations = int64(len(convs))
		}
	}

	// 2. Run all registered child-package counters (memories, studio tasks, cloned voices, media jobs).
	assetRefCountersMu.RLock()
	counters := append([]namedAssetRefCounter(nil), assetRefCounters...)
	assetRefCountersMu.RUnlock()
	for _, counter := range counters {
		if counter.fn != nil {
			_ = counter.fn(ctx, db, userID, cleanIDs, resMap)
		}
	}

	out := make(map[string]AssetReferenceSummary, len(resMap))
	var grandTotal int64
	for id, s := range resMap {
		s.TotalReferences = s.Messages + s.StudioTasks + s.MediaJobs + s.Memories + s.ClonedVoices
		if s.Messages == 0 && s.Conversations > 0 {
			s.TotalReferences += s.Conversations
		}
		grandTotal += s.TotalReferences
		out[id] = *s
	}
	return out, grandTotal, nil
}

func GetAssetReferences(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	assetID := strings.TrimSpace(c.Param("id"))
	db := model.DB.WithContext(c.Request.Context())
	var asset WorkspaceAsset
	if err := db.First(&asset, "id = ?", assetID).Error; err != nil {
		common.ApiErrorStatus(c, http.StatusNotFound, common.NewMessage("Asset not found"))
		return
	}
	if asset.UserID != userID {
		common.ApiErrorStatus(c, http.StatusForbidden, common.NewMessage("Forbidden"))
		return
	}
	refs, _, err := ComputeAssetReferences(c.Request.Context(), model.DB, userID, []string{asset.ID})
	if err != nil {
		common.ApiErrorStatus(c, http.StatusInternalServerError, common.NewMessage("Failed to check asset references"))
		return
	}
	common.ApiSuccess(c, refs[asset.ID])
}

func BatchCheckAssetReferences(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	var req struct {
		IDs []string `json:"ids"`
	}
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		writeWorkspaceBadRequest(c, common.NewMessage("Invalid asset reference check payload"))
		return
	}
	cleanIDs := normalizeAssetIDList(req.IDs)
	if len(cleanIDs) == 0 {
		common.ApiSuccess(c, gin.H{"items": map[string]AssetReferenceSummary{}, "total_references": 0})
		return
	}
	if len(cleanIDs) > MaxBatchAssetOpCount {
		writeWorkspaceBadRequest(c, common.NewMessage("At most 100 assets can be checked at once"))
		return
	}
	var owned []WorkspaceAsset
	if err := model.DB.WithContext(c.Request.Context()).
		Select("id").
		Where("user_id = ? AND id IN ?", userID, cleanIDs).
		Find(&owned).Error; err != nil {
		common.ApiErrorStatus(c, http.StatusInternalServerError, common.NewMessage("Failed to check asset references"))
		return
	}
	ownedIDs := make([]string, 0, len(owned))
	for _, a := range owned {
		ownedIDs = append(ownedIDs, a.ID)
	}
	refs, totalRefs, err := ComputeAssetReferences(c.Request.Context(), model.DB, userID, ownedIDs)
	if err != nil {
		common.ApiErrorStatus(c, http.StatusInternalServerError, common.NewMessage("Failed to check asset references"))
		return
	}
	common.ApiSuccess(c, gin.H{
		"items":            refs,
		"total_references": totalRefs,
	})
}

func BatchDeleteAssets(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		common.ApiErrorStatus(c, http.StatusUnauthorized, common.NewMessage("Unauthorized"))
		return
	}
	var req struct {
		IDs []string `json:"ids"`
	}
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		writeWorkspaceBadRequest(c, common.NewMessage("Invalid batch delete payload"))
		return
	}
	cleanIDs := normalizeAssetIDList(req.IDs)
	if len(cleanIDs) == 0 {
		writeWorkspaceBadRequest(c, common.NewMessage("Select at least one asset to delete"))
		return
	}
	if len(cleanIDs) > MaxBatchAssetOpCount {
		writeWorkspaceBadRequest(c, common.NewMessage("At most 100 assets can be deleted at once"))
		return
	}

	db := model.DB.WithContext(c.Request.Context())
	var owned []WorkspaceAsset
	if err := db.Where("user_id = ? AND id IN ?", userID, cleanIDs).Find(&owned).Error; err != nil {
		common.ApiErrorStatus(c, http.StatusInternalServerError, common.NewMessage("Failed to load assets for deletion"))
		return
	}
	if len(owned) == 0 {
		common.ApiSuccess(c, gin.H{"deleted_ids": []string{}, "deleted_count": 0})
		return
	}
	store := DefaultBlobStore()
	deletedIDs := make([]string, 0, len(owned))
	for _, a := range owned {
		if a.StorageKey != "" {
			_ = store.Delete(c.Request.Context(), a.StorageKey)
		}
		deletedIDs = append(deletedIDs, a.ID)
	}
	if err := db.Where("user_id = ? AND id IN ?", userID, deletedIDs).Delete(&WorkspaceAsset{}).Error; err != nil {
		common.ApiErrorStatus(c, http.StatusInternalServerError, common.NewMessage("Failed to delete assets"))
		return
	}
	common.ApiSuccess(c, gin.H{
		"deleted_ids":   deletedIDs,
		"deleted_count": len(deletedIDs),
	})
}

func parseSingleByteRange(header string, size int64) (start, end int64, hasRange bool, err error) {
	header = strings.TrimSpace(header)
	if header == "" {
		return 0, size - 1, false, nil
	}
	if !strings.HasPrefix(header, "bytes=") {
		return 0, 0, true, ErrInvalidRangeReq
	}
	spec := strings.TrimPrefix(header, "bytes=")
	if strings.Contains(spec, ",") {
		// Serve first range when multiple ranges are requested.
		spec, _, _ = strings.Cut(spec, ",")
	}
	startStr, endStr, ok := strings.Cut(strings.TrimSpace(spec), "-")
	if !ok {
		return 0, 0, true, ErrInvalidRangeReq
	}
	if startStr == "" {
		suffix, parseErr := strconv.ParseInt(endStr, 10, 64)
		if parseErr != nil || suffix <= 0 {
			return 0, 0, true, ErrInvalidRangeReq
		}
		if suffix >= size {
			return 0, size - 1, true, nil
		}
		return size - suffix, size - 1, true, nil
	}
	s, parseErr := strconv.ParseInt(startStr, 10, 64)
	if parseErr != nil || s < 0 || s >= size {
		return 0, 0, true, ErrInvalidRangeReq
	}
	if endStr == "" {
		return s, size - 1, true, nil
	}
	e, parseErr := strconv.ParseInt(endStr, 10, 64)
	if parseErr != nil || e < s {
		return 0, 0, true, ErrInvalidRangeReq
	}
	if e >= size {
		e = size - 1
	}
	return s, e, true, nil
}

func ServeAssetContent(c *gin.Context) {
	userID := c.GetInt("id")
	if userID <= 0 {
		c.AbortWithStatus(http.StatusUnauthorized)
		return
	}
	assetID := strings.TrimSpace(c.Param("id"))
	if assetID == "" || strings.ContainsAny(assetID, "/\\.") {
		c.AbortWithStatus(http.StatusNotFound)
		return
	}
	var asset WorkspaceAsset
	if err := model.DB.WithContext(c.Request.Context()).First(&asset, "id = ?", assetID).Error; err != nil {
		c.AbortWithStatus(http.StatusNotFound)
		return
	}
	if asset.UserID != userID {
		allowed := false
		if c.GetInt("role") >= common.RoleAdminUser {
			allowed = authz.Can(userID, c.GetInt("role"), authz.WorkspaceAdminRead)
		}
		if !allowed {
			c.AbortWithStatus(http.StatusForbidden)
			return
		}
	}

	safeName := strings.ReplaceAll(strings.ReplaceAll(asset.Name, "\r", ""), "\n", "")
	if safeName == "" {
		safeName = asset.ID + asset.FileExt
	}
	disposition := "inline"
	if c.Query("download") == "1" || asset.Kind == "document" {
		disposition = "attachment"
	}
	c.Header("X-Content-Type-Options", "nosniff")
	c.Header("Cache-Control", "private, max-age=300")
	c.Header("Content-Disposition", fmt.Sprintf(`%s; filename*=UTF-8''%s`, disposition, url.PathEscape(safeName)))
	if asset.MimeType == "image/svg+xml" {
		c.Header("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; sandbox")
	}

	if asset.Kind == "text" {
		c.Header("Content-Type", "text/plain; charset=utf-8")
		http.ServeContent(c.Writer, c.Request, safeName, time.Unix(asset.UpdatedAt, 0), strings.NewReader(asset.TextContent))
		return
	}

	store := DefaultBlobStore()
	if asset.MimeType != "" {
		c.Header("Content-Type", asset.MimeType)
	}

	// For S3/remote stores with Range headers, serve the exact range without buffering the entire video in RAM.
	if store.Driver() == "s3" {
		meta, err := store.Stat(c.Request.Context(), asset.StorageKey)
		if err != nil {
			c.AbortWithStatus(http.StatusNotFound)
			return
		}
		start, end, hasRange, rangeErr := parseSingleByteRange(c.GetHeader("Range"), meta.Size)
		if rangeErr != nil {
			c.Header("Content-Range", fmt.Sprintf("bytes */%d", meta.Size))
			c.AbortWithStatus(http.StatusRequestedRangeNotSatisfiable)
			return
		}
		rc, _, err := store.GetRange(c.Request.Context(), asset.StorageKey, start, end)
		if err != nil {
			c.AbortWithStatus(http.StatusNotFound)
			return
		}
		defer rc.Close()
		c.Header("Accept-Ranges", "bytes")
		c.Header("Content-Length", strconv.FormatInt(end-start+1, 10))
		if hasRange {
			c.Header("Content-Range", fmt.Sprintf("bytes %d-%d/%d", start, end, meta.Size))
			c.Status(http.StatusPartialContent)
		} else {
			c.Status(http.StatusOK)
		}
		_, _ = io.Copy(c.Writer, rc)
		return
	}

	rs, meta, err := store.Open(c.Request.Context(), asset.StorageKey)
	if err != nil {
		c.AbortWithStatus(http.StatusNotFound)
		return
	}
	defer rs.Close()
	modTime := meta.ModTime
	if modTime.IsZero() {
		modTime = time.Unix(asset.UpdatedAt, 0)
	}
	http.ServeContent(c.Writer, c.Request, safeName, modTime, rs)
}

func init() {
	// Surface generated media assets into Wave-1 Profile Center "My Works" feed cleanly.
	RegisterWorksProvider(func(ctx context.Context, db *gorm.DB, userID int) ([]WorkItem, error) {
		var rows []WorkspaceAsset
		if err := db.WithContext(ctx).
			Where("user_id = ? AND kind IN ?", userID, []string{"image", "video", "audio"}).
			Order("created_at desc").
			Limit(200).
			Find(&rows).Error; err != nil {
			return nil, err
		}
		out := make([]WorkItem, 0)
		for _, r := range rows {
			if r.Meta == nil {
				continue
			}
			origin, _ := r.Meta["origin"].(string)
			if origin != "generated" {
				continue
			}
			modelName, _ := r.Meta["model_name"].(string)
			out = append(out, WorkItem{
				Key:       "asset:" + r.ID,
				Kind:      r.Kind,
				Title:     r.Name,
				ModelName: modelName,
				URL:       SignedAssetContentURL(r.ID, userID),
				CreatedAt: r.CreatedAt,
				Source:    "asset",
			})
		}
		return out, nil
	})
	RegisterWorksDeleter(func(ctx context.Context, db *gorm.DB, userID int, keys []string) error {
		assetIDs := make([]string, 0)
		for _, k := range keys {
			if id, ok := strings.CutPrefix(k, "asset:"); ok && id != "" {
				assetIDs = append(assetIDs, id)
			}
		}
		if len(assetIDs) == 0 {
			return nil
		}
		var rows []WorkspaceAsset
		if err := db.WithContext(ctx).Where("user_id = ? AND id IN ?", userID, assetIDs).Find(&rows).Error; err != nil {
			return err
		}
		store := DefaultBlobStore()
		for _, r := range rows {
			if r.StorageKey != "" {
				_ = store.Delete(ctx, r.StorageKey)
			}
		}
		return db.WithContext(ctx).Where("user_id = ? AND id IN ?", userID, assetIDs).Delete(&WorkspaceAsset{}).Error
	})
}
