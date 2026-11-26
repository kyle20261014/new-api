package docproc

import (
	"context"
	"errors"
	"fmt"

	"github.com/QuantumNous/new-api/common"
)

func msgf(format string, args ...any) *common.Message {
	return common.NewMessage(fmt.Sprintf(format, args...))
}

const (
	// MaxDocumentUploadBytes matches spec A5/A9 document upper bound (100 MiB).
	MaxDocumentUploadBytes = 100 * 1024 * 1024

	EngineSidecar    = "sidecar"
	EngineGoFallback = "go_fallback"
)

// ErrSidecarRequired is returned when an operation (such as commercial master
// PPTX generation or Jinja2 docxtpl template filling) requires the Python
// DocMedia Sidecar while it is offline or unconfigured.
var ErrSidecarRequired = errors.New("python docmedia sidecar is offline or unconfigured")

type OutlineItem struct {
	Level int       `json:"level"`
	Title string    `json:"title"`
	Page  int       `json:"page"`
	BBox  []float64 `json:"bbox,omitempty"`
}

type TextBlock struct {
	Text      string    `json:"text"`
	BBox      []float64 `json:"bbox,omitempty"`
	FontSize  *float64  `json:"font_size,omitempty"`
	IsHeading bool      `json:"is_heading"`
}

type TableData struct {
	ID        string     `json:"id"`
	PageStart int        `json:"page_start"`
	PageEnd   int        `json:"page_end"`
	Headers   []string   `json:"headers"`
	Rows      [][]string `json:"rows"`
	BBox      []float64  `json:"bbox,omitempty"`
	Stitched  bool       `json:"stitched"`
}

type ParsedPage struct {
	PageNumber        int         `json:"page_number"`
	Text              string      `json:"text"`
	Blocks            []TextBlock `json:"blocks"`
	CharCount         int         `json:"char_count"`
	ImageCount        int         `json:"image_count"`
	IsScanned         bool        `json:"is_scanned"`
	RenderedPNGBase64 string      `json:"rendered_png_base64,omitempty"`
}

type ParsedDocument struct {
	Filename     string         `json:"filename"`
	Format       string         `json:"format"`
	PageCount    int            `json:"page_count"`
	Text         string         `json:"text"`
	Pages        []ParsedPage   `json:"pages"`
	Outline      []OutlineItem  `json:"outline"`
	Tables       []TableData    `json:"tables"`
	ScannedPages []int          `json:"scanned_pages"`
	EngineUsed   string         `json:"engine_used"`
	Metadata     map[string]any `json:"metadata,omitempty"`
}

type ParseOptions struct {
	RenderScanned bool
	MaxPages      int
}

type TableSpec struct {
	Headers []string   `json:"headers,omitempty"`
	Rows    [][]string `json:"rows,omitempty"`
}

type PptxSlideSpec struct {
	Title        string     `json:"title"`
	Subtitle     string     `json:"subtitle,omitempty"`
	Bullets      []string   `json:"bullets,omitempty"`
	Paragraphs   []string   `json:"paragraphs,omitempty"`
	Table        *TableSpec `json:"table,omitempty"`
	Notes        string     `json:"notes,omitempty"`
	Layout       string     `json:"layout,omitempty"`
	ImageBase64  string     `json:"image_base64,omitempty"`
	ImageCaption string     `json:"image_caption,omitempty"`
}

type DocxSectionSpec struct {
	Heading    string     `json:"heading,omitempty"`
	Level      int        `json:"level,omitempty"`
	Paragraphs []string   `json:"paragraphs,omitempty"`
	Bullets    []string   `json:"bullets,omitempty"`
	Table      *TableSpec `json:"table,omitempty"`
}

type SpreadsheetSheetSpec struct {
	Name    string     `json:"name"`
	Headers []string   `json:"headers"`
	Rows    [][]string `json:"rows"`
}

type GenerateDocRequest struct {
	Format          string                 `json:"format"` // xlsx | docx | pptx | txt | md
	Title           string                 `json:"title"`
	Subtitle        string                 `json:"subtitle,omitempty"`
	Author          string                 `json:"author,omitempty"`
	ThemePreset     string                 `json:"theme_preset,omitempty"`
	StylePreset     string                 `json:"style_preset,omitempty"`
	PrimaryColor    string                 `json:"primary_color,omitempty"`
	AccentColor     string                 `json:"accent_color,omitempty"`
	BackgroundColor string                 `json:"background_color,omitempty"`
	TemplateBase64  string                 `json:"template_base64,omitempty"`
	TemplateContext map[string]any         `json:"template_context,omitempty"`
	Sections        []DocxSectionSpec      `json:"sections,omitempty"`
	Slides          []PptxSlideSpec        `json:"slides,omitempty"`
	Sheets          []SpreadsheetSheetSpec `json:"sheets,omitempty"`
	PlainText       string                 `json:"plain_text,omitempty"`
	SaveToAssets    bool                   `json:"save_to_assets,omitempty"`
}

type GeneratedDocument struct {
	Filename      string `json:"filename"`
	Format        string `json:"format"`
	MimeType      string `json:"mime_type"`
	SizeBytes     int64  `json:"size_bytes"`
	Data          []byte `json:"-"`
	EngineUsed    string `json:"engine_used"`
	SavedAssetID  string `json:"saved_asset_id,omitempty"`
	SavedAssetURL string `json:"saved_asset_url,omitempty"`
}

type EngineHealth struct {
	SidecarConfigured    bool              `json:"sidecar_configured"`
	SidecarOnline        bool              `json:"sidecar_online"`
	SidecarVersions      map[string]string `json:"sidecar_versions,omitempty"`
	ActiveCapabilities   []string          `json:"active_capabilities"`
	FallbackCapabilities []string          `json:"fallback_capabilities"`
}

// OCRFunc allows the gateway's Vision/OCR model channel (wired in Wave 3 or runtime)
// to extract text from scanned PDF pages rendered as PNG bytes.
type OCRFunc func(ctx context.Context, pageNum int, pngBytes []byte) (string, error)

type docprocUserIDContextKey struct{}

// WithUserID attaches the authenticated workspace user ID to ctx so OCR callbacks
// wired to the gateway vision relay can resolve the caller's authorized group and billing.
func WithUserID(ctx context.Context, userID int) context.Context {
	if ctx == nil {
		ctx = context.Background()
	}
	if userID <= 0 {
		return ctx
	}
	return context.WithValue(ctx, docprocUserIDContextKey{}, userID)
}

// UserIDFromContext returns the authenticated workspace user ID attached via WithUserID, or 0.
func UserIDFromContext(ctx context.Context) int {
	if ctx == nil {
		return 0
	}
	if v, ok := ctx.Value(docprocUserIDContextKey{}).(int); ok && v > 0 {
		return v
	}
	return 0
}

// SaveAssetFunc allows Wave 2 asset storage (`mowan_workspace_assets`) to persist
// generated documents directly into the user's private asset library.
type SaveAssetFunc func(ctx context.Context, userID int, filename, mimeType string, data []byte) (assetID string, assetURL string, err error)

// DocMediaEngine is the unified document parsing and generation contract
// powering v1 LLM Workspace and future v2 Agents (baogaoyandu, ppt, gongwens2).
type DocMediaEngine interface {
	Health(ctx context.Context) EngineHealth
	ParseDocument(ctx context.Context, filename string, data []byte, opts ParseOptions) (*ParsedDocument, error)
	GenerateDocument(ctx context.Context, req GenerateDocRequest) (*GeneratedDocument, error)
}
