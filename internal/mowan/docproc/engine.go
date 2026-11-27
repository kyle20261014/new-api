package docproc

import (
	"context"
	"encoding/base64"
	"fmt"
	"path/filepath"
	"strings"
	"sync"

	"github.com/QuantumNous/new-api/common"
)

// HybridEngine routes document parsing and office generation across:
// - PptxGenJS (Node/Bun) for multi-layout 16:9 .pptx presentations
// - Pluggable Python DocMedia Sidecar for advanced PDF/DOCX/PPTX parsing & DOCX templates
// - Built-in pure-Go fallback engine (excelize/v2, OOXML parsing, basic DOCX, CSV/MD/TXT)
type HybridEngine struct {
	Sidecar  *SidecarClient
	PptxGen  *PptxGenJSClient
	Fallback *GoFallbackEngine

	mu        sync.RWMutex
	ocrFunc   OCRFunc
	saveAsset SaveAssetFunc
}

func NewHybridEngine(sidecar *SidecarClient, ocr OCRFunc) *HybridEngine {
	return &HybridEngine{
		Sidecar:  sidecar,
		PptxGen:  NewPptxGenJSClientFromEnv(),
		Fallback: NewGoFallbackEngine(),
		ocrFunc:  ocr,
	}
}

func (e *HybridEngine) SetOCRFunc(fn OCRFunc) {
	e.mu.Lock()
	e.ocrFunc = fn
	e.mu.Unlock()
}

func (e *HybridEngine) GetOCRFunc() OCRFunc {
	e.mu.RLock()
	fn := e.ocrFunc
	e.mu.RUnlock()
	return fn
}

func (e *HybridEngine) SetSaveAssetFunc(fn SaveAssetFunc) {
	e.mu.Lock()
	e.saveAsset = fn
	e.mu.Unlock()
}

func (e *HybridEngine) GetSaveAssetFunc() SaveAssetFunc {
	e.mu.RLock()
	fn := e.saveAsset
	e.mu.RUnlock()
	return fn
}

func (e *HybridEngine) Health(ctx context.Context) EngineHealth {
	fallbackCaps := FallbackCapabilities()
	baseCaps := append([]string(nil), fallbackCaps...)
	versions := map[string]string{}
	if e.PptxGen != nil && e.PptxGen.Available() {
		baseCaps = append(baseCaps, "pptx_generate")
		versions["pptxgenjs"] = e.PptxGen.RuntimeName()
	}
	if e.Sidecar == nil || !e.Sidecar.Configured() {
		return EngineHealth{
			SidecarConfigured:    false,
			SidecarOnline:        false,
			SidecarVersions:      versions,
			ActiveCapabilities:   baseCaps,
			FallbackCapabilities: fallbackCaps,
		}
	}
	online, sidecarCaps, sidecarVersions := e.Sidecar.CheckHealth(ctx, false)
	if !online {
		return EngineHealth{
			SidecarConfigured:    true,
			SidecarOnline:        false,
			SidecarVersions:      versions,
			ActiveCapabilities:   baseCaps,
			FallbackCapabilities: fallbackCaps,
		}
	}
	for k, v := range sidecarVersions {
		versions[k] = v
	}
	merged := make([]string, 0, len(sidecarCaps)+len(baseCaps))
	seen := map[string]struct{}{}
	for _, capName := range append(sidecarCaps, baseCaps...) {
		if _, exists := seen[capName]; !exists {
			seen[capName] = struct{}{}
			merged = append(merged, capName)
		}
	}
	return EngineHealth{
		SidecarConfigured:    true,
		SidecarOnline:        true,
		SidecarVersions:      versions,
		ActiveCapabilities:   merged,
		FallbackCapabilities: fallbackCaps,
	}
}

func (e *HybridEngine) ParseDocument(ctx context.Context, filename string, data []byte, opts ParseOptions) (*ParsedDocument, error) {
	if len(data) == 0 {
		return nil, common.NewMessage("Document content cannot be empty")
	}
	if len(data) > MaxDocumentUploadBytes {
		return nil, common.NewMessage("Document size cannot exceed 100 MB")
	}
	ext := strings.ToLower(filepath.Ext(filename))

	// Native Go excelize/v2 handles .xlsx directly with streaming performance.
	// Plain text / Markdown / CSV are also handled natively in Go without network hop.
	useSidecarFirst := ext == ".pdf" || ext == ".docx" || ext == ".pptx"

	// Request rendered PNGs for scanned PDF pages whenever an OCR callback is wired.
	ocrFn := e.GetOCRFunc()
	effectiveOpts := opts
	if ext == ".pdf" && ocrFn != nil {
		effectiveOpts.RenderScanned = true
	}

	var (
		parsed *ParsedDocument
		err    error
	)
	if useSidecarFirst && e.Sidecar != nil && e.Sidecar.Configured() {
		online, _, _ := e.Sidecar.CheckHealth(ctx, false)
		if online {
			parsed, err = e.Sidecar.ParseDocument(ctx, filename, data, effectiveOpts)
			if err != nil && !isSidecarUnavailable(err) {
				return nil, err
			}
			if err != nil && isSidecarUnavailable(err) {
				parsed = nil
			}
		}
	}

	if parsed == nil {
		parsed, err = e.Fallback.ParseDocument(ctx, filename, data, effectiveOpts)
		if err != nil {
			return nil, err
		}
	}

	if ocrFn != nil && len(parsed.ScannedPages) > 0 {
		e.enrichScannedPagesWithOCR(ctx, parsed, ocrFn)
	}
	return parsed, nil
}

func (e *HybridEngine) enrichScannedPagesWithOCR(ctx context.Context, doc *ParsedDocument, ocrFn OCRFunc) {
	if doc == nil || ocrFn == nil {
		return
	}
	var enrichedPages []int
	for i := range doc.Pages {
		pg := &doc.Pages[i]
		if !pg.IsScanned || strings.TrimSpace(pg.RenderedPNGBase64) == "" {
			continue
		}
		pngBytes, err := base64.StdEncoding.DecodeString(pg.RenderedPNGBase64)
		if err != nil || len(pngBytes) == 0 {
			continue
		}
		ocrText, err := ocrFn(ctx, pg.PageNumber, pngBytes)
		if err != nil {
			continue
		}
		trimmed := strings.TrimSpace(ocrText)
		if trimmed == "" {
			continue
		}
		if pg.Text == "" {
			pg.Text = trimmed
		} else {
			pg.Text = pg.Text + "\n" + trimmed
		}
		pg.CharCount = nonSpaceRuneCount(pg.Text)
		pg.Blocks = append(pg.Blocks, TextBlock{Text: trimmed, IsHeading: false})
		enrichedPages = append(enrichedPages, pg.PageNumber)
	}
	if len(enrichedPages) > 0 {
		parts := make([]string, 0, len(doc.Pages))
		for _, p := range doc.Pages {
			parts = append(parts, fmt.Sprintf("--- Page %d ---\n%s", p.PageNumber, p.Text))
		}
		doc.Text = strings.Join(parts, "\n\n")
		if doc.Metadata == nil {
			doc.Metadata = map[string]any{}
		}
		doc.Metadata["ocr_enriched_pages"] = enrichedPages
	}
}

func (e *HybridEngine) GenerateDocument(ctx context.Context, req GenerateDocRequest) (*GeneratedDocument, error) {
	format := strings.ToLower(strings.TrimSpace(req.Format))
	if format == "" {
		return nil, common.NewMessage("Document output format is required")
	}
	if strings.TrimSpace(req.Title) == "" {
		if strings.TrimSpace(req.Filename) != "" {
			req.Title = strings.TrimSpace(req.Filename)
		} else {
			req.Title = "Untitled Document"
		}
	}
	fileStem := strings.TrimSpace(req.Filename)
	if fileStem == "" {
		fileStem = req.Title
	}
	fileStem = strings.TrimSuffix(fileStem, "."+format)

	// PPTX runs directly on the PptxGenJS multi-layout engine (no Python sidecar).
	if format == "pptx" {
		if e.PptxGen == nil || !e.PptxGen.Available() {
			return nil, fmt.Errorf("%w: ensure bun or node is available and workers/pptxgen dependencies are installed", ErrPptxRendererUnavailable)
		}
		raw, slideCount, err := e.PptxGen.GeneratePPTX(ctx, req)
		if err != nil {
			return nil, err
		}
		return &GeneratedDocument{
			Filename:   SafeFilename(fileStem, ".pptx"),
			Format:     "pptx",
			MimeType:   "application/vnd.openxmlformats-officedocument.presentationml.presentation",
			SizeBytes:  int64(len(raw)),
			SlideCount: slideCount,
			Data:       raw,
			EngineUsed: EnginePptxGenJS,
		}, nil
	}

	// Excel & plain text/markdown always run natively in Go.
	if format == "xlsx" || format == "txt" || format == "md" {
		doc, err := e.Fallback.GenerateDocument(ctx, req)
		if err != nil {
			return nil, err
		}
		if strings.TrimSpace(req.Filename) != "" {
			doc.Filename = SafeFilename(fileStem, "."+format)
		}
		return doc, nil
	}

	// DOCX prefers the Python Sidecar when configured & healthy (needed for docxtpl templates).
	if format == "docx" && e.Sidecar != nil && e.Sidecar.Configured() {
		online, _, _ := e.Sidecar.CheckHealth(ctx, false)
		if online {
			raw, err := e.Sidecar.GenerateDOCX(ctx, req)
			if err == nil {
				return &GeneratedDocument{
					Filename:   SafeFilename(fileStem, ".docx"),
					Format:     "docx",
					MimeType:   "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
					SizeBytes:  int64(len(raw)),
					Data:       raw,
					EngineUsed: EngineSidecar,
				}, nil
			}
			if !isSidecarUnavailable(err) {
				return nil, err
			}
		}
	}

	// Graceful fallback (succeeds for basic DOCX; returns ErrSidecarRequired for docxtpl templates)
	doc, err := e.Fallback.GenerateDocument(ctx, req)
	if err != nil {
		return nil, err
	}
	if strings.TrimSpace(req.Filename) != "" {
		doc.Filename = SafeFilename(fileStem, "."+format)
	}
	return doc, nil
}

var (
	defaultEngineMu sync.RWMutex
	defaultEngine   *HybridEngine
)

// DefaultEngine returns the shared singleton HybridEngine initialized from environment variables.
func DefaultEngine() *HybridEngine {
	defaultEngineMu.RLock()
	eng := defaultEngine
	defaultEngineMu.RUnlock()
	if eng != nil {
		return eng
	}
	defaultEngineMu.Lock()
	defer defaultEngineMu.Unlock()
	if defaultEngine == nil {
		defaultEngine = NewHybridEngine(NewSidecarClientFromEnv(), nil)
	}
	return defaultEngine
}

// SetDefaultEngine allows tests or startup wiring to override the default DocMediaEngine.
func SetDefaultEngine(eng *HybridEngine) {
	defaultEngineMu.Lock()
	defaultEngine = eng
	defaultEngineMu.Unlock()
}

// SetOCRFunc wires the gateway Vision/OCR model callback for scanned PDF pages.
func SetOCRFunc(fn OCRFunc) {
	DefaultEngine().SetOCRFunc(fn)
}

// SetSaveAssetFunc wires Wave 2 asset library persistence for generated documents.
func SetSaveAssetFunc(fn SaveAssetFunc) {
	DefaultEngine().SetSaveAssetFunc(fn)
}
