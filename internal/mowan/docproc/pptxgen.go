package docproc

import (
	"archive/zip"
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"math"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
)

const (
	defaultPptxGenTimeout = 45 * time.Second
	maxPptxOutputBytes    = 64 * 1024 * 1024 // 64 MiB safety cap
)

var (
	slideDividerRegexp    = regexp.MustCompile(`(?m)^\s*---+\s*$`)
	bulletPrefixRegexp    = regexp.MustCompile(`^\s*(?:[-*•·]|\d+[.)、])\s+`)
	pptxClrSchemeRegexp   = regexp.MustCompile(`(?s)<a:clrScheme\b[^>]*>.*?</a:clrScheme>`)
	pptxThemeNameRegexp   = regexp.MustCompile(`(<a:(?:theme|fontScheme)\b[^>]*?\bname=")[^"]*"`)
	pptxPlaceholderRegexp = regexp.MustCompile(`(?i)(?:lorem\s+ipsum|\b(?:tbd|todo|xxx{1,})\b|\[insert\b|此处填写|待补充|占位符|示例占位)`)
	pptxSixHexRegexp      = regexp.MustCompile(`^[0-9a-fA-F]{6}$`)
)

// PptxGenJSClient invokes the local Node/Bun PptxGenJS multi-layout worker
// (`workers/pptxgen/render.mjs`) over stdin/stdout without requiring Python.
type PptxGenJSClient struct {
	RuntimePath string
	ScriptPath  string
	Timeout     time.Duration
}

// NewPptxGenJSClientFromEnv discovers bun/node and `workers/pptxgen/render.mjs`.
func NewPptxGenJSClientFromEnv() *PptxGenJSClient {
	runtimePath := resolveJSRuntimePath()
	scriptPath := resolvePptxGenScriptPath()
	return &PptxGenJSClient{
		RuntimePath: runtimePath,
		ScriptPath:  scriptPath,
		Timeout:     defaultPptxGenTimeout,
	}
}

func resolveJSRuntimePath() string {
	if custom := strings.TrimSpace(os.Getenv("MOWAN_PPTX_RUNTIME")); custom != "" {
		if p, err := exec.LookPath(custom); err == nil {
			return p
		}
		if _, err := os.Stat(custom); err == nil {
			return custom
		}
	}
	for _, candidate := range []string{"bun", "node"} {
		if p, err := exec.LookPath(candidate); err == nil {
			return p
		}
	}
	return ""
}

func resolvePptxGenScriptPath() string {
	if custom := strings.TrimSpace(os.Getenv("MOWAN_PPTX_RENDERER_SCRIPT")); custom != "" {
		if _, err := os.Stat(custom); err == nil {
			return custom
		}
	}
	searchRoots := make([]string, 0, 4)
	if cwd, err := os.Getwd(); err == nil && cwd != "" {
		searchRoots = append(searchRoots, cwd)
	}
	if exe, err := os.Executable(); err == nil && exe != "" {
		searchRoots = append(searchRoots, filepath.Dir(exe))
	}
	for _, root := range searchRoots {
		cur := root
		for depth := 0; depth < 7; depth++ {
			candidate := filepath.Join(cur, "workers", "pptxgen", "render.mjs")
			if st, err := os.Stat(candidate); err == nil && !st.IsDir() {
				return candidate
			}
			parent := filepath.Dir(cur)
			if parent == cur {
				break
			}
			cur = parent
		}
	}
	return ""
}

func (c *PptxGenJSClient) Available() bool {
	if c == nil || strings.TrimSpace(c.RuntimePath) == "" || strings.TrimSpace(c.ScriptPath) == "" {
		return false
	}
	if _, err := os.Stat(c.ScriptPath); err != nil {
		return false
	}
	pkgDir := filepath.Dir(c.ScriptPath)
	if _, err := os.Stat(filepath.Join(pkgDir, "node_modules", "pptxgenjs")); err != nil {
		return false
	}
	return true
}

func (c *PptxGenJSClient) RuntimeName() string {
	if c == nil || c.RuntimePath == "" {
		return ""
	}
	return filepath.Base(c.RuntimePath)
}

// GeneratePPTX renders a multi-layout 16:9 PPTX via PptxGenJS.
func (c *PptxGenJSClient) GeneratePPTX(ctx context.Context, req GenerateDocRequest) ([]byte, int, error) {
	if !c.Available() {
		return nil, 0, fmt.Errorf("%w: ensure bun/node is installed and `bun install` was run inside workers/pptxgen", ErrPptxRendererUnavailable)
	}

	normalized := NormalizePptxRequest(req)
	payload, err := common.Marshal(normalized)
	if err != nil {
		return nil, 0, fmt.Errorf("encode pptxgen payload: %w", err)
	}

	timeout := c.Timeout
	if timeout <= 0 {
		timeout = defaultPptxGenTimeout
	}
	runCtx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()

	cmd := exec.CommandContext(runCtx, c.RuntimePath, c.ScriptPath)
	cmd.Dir = filepath.Dir(c.ScriptPath)
	cmd.Stdin = bytes.NewReader(payload)

	var stdoutBuf bytes.Buffer
	var stderrBuf bytes.Buffer
	cmd.Stdout = &limitedBuffer{buf: &stdoutBuf, max: maxPptxOutputBytes}
	cmd.Stderr = &limitedBuffer{buf: &stderrBuf, max: 64 * 1024}

	if err := cmd.Run(); err != nil {
		errMsg := strings.TrimSpace(stderrBuf.String())
		if errors.Is(runCtx.Err(), context.DeadlineExceeded) {
			return nil, 0, fmt.Errorf("pptxgenjs rendering timed out after %s", timeout)
		}
		if errMsg != "" {
			return nil, 0, fmt.Errorf("pptxgenjs render failed: %s", errMsg)
		}
		return nil, 0, fmt.Errorf("pptxgenjs render failed: %w", err)
	}

	raw := stdoutBuf.Bytes()
	if len(raw) < 4 || !bytes.HasPrefix(raw, []byte("PK\x03\x04")) {
		return nil, 0, fmt.Errorf("pptxgenjs returned invalid PPTX binary (%d bytes)", len(raw))
	}

	cleaned, err := cleanAndApplyPptxTheme(raw, normalized)
	if err != nil {
		// Fall back to raw valid PPTX if repack unexpectedly fails
		cleaned = raw
	}
	return cleaned, len(normalized.Slides), nil
}

type limitedBuffer struct {
	buf *bytes.Buffer
	max int
}

func (l *limitedBuffer) Write(p []byte) (int, error) {
	remaining := l.max - l.buf.Len()
	if remaining <= 0 {
		return len(p), nil
	}
	if len(p) > remaining {
		_, _ = l.buf.Write(p[:remaining])
		return len(p), nil
	}
	return l.buf.Write(p)
}

type pptxThemePalette struct {
	Name   string
	Dark   bool
	Dk1    string
	Lt1    string
	Dk2    string
	Lt2    string
	Accent [6]string
	Hlink  string
	Fol    string
}

var canonicalPptxThemes = map[string]pptxThemePalette{
	"minimal_light": {
		Name:   "Swiss Minimal",
		Dark:   false,
		Dk1:    "111827",
		Lt1:    "FFFFFF",
		Dk2:    "374151",
		Lt2:    "F3F4F6",
		Accent: [6]string{"111827", "2563EB", "0EA5E9", "10B981", "F59E0B", "6366F1"},
		Hlink:  "2563EB",
		Fol:    "6366F1",
	},
	"consulting_clean": {
		Name:   "Consulting Clean",
		Dark:   false,
		Dk1:    "0F172A",
		Lt1:    "FFFFFF",
		Dk2:    "1E3A5F",
		Lt2:    "F1F5F9",
		Accent: [6]string{"1E3A5F", "0284C7", "0F766E", "D97706", "475569", "6366F1"},
		Hlink:  "0284C7",
		Fol:    "475569",
	},
	"navy_teal": {
		Name:   "Executive Sandwich",
		Dark:   false,
		Dk1:    "0F172A",
		Lt1:    "F7F9FB",
		Dk2:    "1E3A5F",
		Lt2:    "E8EEF4",
		Accent: [6]string{"1E3A5F", "0D9488", "0EA5E9", "F59E0B", "6366F1", "EC4899"},
		Hlink:  "0D9488",
		Fol:    "1E3A5F",
	},
	"dark_tech": {
		Name:   "Dark Tech Bento",
		Dark:   true,
		Dk1:    "0B1120",
		Lt1:    "F8FAFC",
		Dk2:    "131C31",
		Lt2:    "1E293B",
		Accent: [6]string{"38BDF8", "818CF8", "2DD4BF", "FBBF24", "F472B6", "34D399"},
		Hlink:  "38BDF8",
		Fol:    "818CF8",
	},
	"editorial_warm": {
		Name:   "Editorial Warm",
		Dark:   false,
		Dk1:    "1C1917",
		Lt1:    "FAF6F0",
		Dk2:    "7C2D12",
		Lt2:    "F2EAE0",
		Accent: [6]string{"7C2D12", "B45309", "2F5D50", "9A3412", "57534E", "D97706"},
		Hlink:  "9A3412",
		Fol:    "57534E",
	},
	"pitch_bold": {
		Name:   "Pitch Bold",
		Dark:   false,
		Dk1:    "0F172A",
		Lt1:    "F8FAFC",
		Dk2:    "1E1B4B",
		Lt2:    "EEF2FF",
		Accent: [6]string{"1E1B4B", "F97316", "4F46E5", "0EA5E9", "10B981", "EC4899"},
		Hlink:  "F97316",
		Fol:    "4F46E5",
	},
	"gov_red": {
		Name:   "Government Formal",
		Dark:   false,
		Dk1:    "111827",
		Lt1:    "FCFCFD",
		Dk2:    "991B1B",
		Lt2:    "FEF2F2",
		Accent: [6]string{"991B1B", "B45309", "1E3A5F", "0F766E", "4B5563", "DC2626"},
		Hlink:  "991B1B",
		Fol:    "7F1D1D",
	},
}

var pptxThemePresetAliases = map[string]string{
	"swiss_minimal":      "minimal_light",
	"swiss":              "minimal_light",
	"minimal":            "minimal_light",
	"light":              "minimal_light",
	"consulting":         "consulting_clean",
	"mckinsey":           "consulting_clean",
	"analyst":            "consulting_clean",
	"corporate":          "navy_teal",
	"business":           "navy_teal",
	"executive":          "navy_teal",
	"executive_sandwich": "navy_teal",
	"tech":               "dark_tech",
	"dark":               "dark_tech",
	"tech_bento":         "dark_tech",
	"bento":              "dark_tech",
	"editorial":          "editorial_warm",
	"magazine":           "editorial_warm",
	"magazine_editorial": "editorial_warm",
	"warm":               "editorial_warm",
	"pitch":              "pitch_bold",
	"bold_pitch":         "pitch_bold",
	"startup":            "pitch_bold",
	"official":           "gov_red",
	"gov":                "gov_red",
	"gov_formal":         "gov_red",
}

func normalizeHex6(raw string) string {
	s := strings.TrimPrefix(strings.TrimSpace(raw), "#")
	if pptxSixHexRegexp.MatchString(s) {
		return strings.ToUpper(s)
	}
	return ""
}

func hexRGB(hex6 string) (float64, float64, float64, bool) {
	h := normalizeHex6(hex6)
	if h == "" {
		return 0, 0, 0, false
	}
	r, err1 := strconv.ParseUint(h[0:2], 16, 8)
	g, err2 := strconv.ParseUint(h[2:4], 16, 8)
	b, err3 := strconv.ParseUint(h[4:6], 16, 8)
	if err1 != nil || err2 != nil || err3 != nil {
		return 0, 0, 0, false
	}
	return float64(r), float64(g), float64(b), true
}

func relativeLuminance(hex6 string) (float64, bool) {
	r, g, b, ok := hexRGB(hex6)
	if !ok {
		return 0, false
	}
	lin := func(c float64) float64 {
		v := c / 255.0
		if v <= 0.03928 {
			return v / 12.92
		}
		return math.Pow((v+0.055)/1.055, 2.4)
	}
	return 0.2126*lin(r) + 0.7152*lin(g) + 0.0722*lin(b), true
}

func isHexDark(hex6 string) bool {
	r, g, b, ok := hexRGB(hex6)
	if !ok {
		return false
	}
	return (0.299*r + 0.587*g + 0.114*b) < 128
}

func wcagContrastRatio(hexA, hexB string) (float64, bool) {
	l1, ok1 := relativeLuminance(hexA)
	l2, ok2 := relativeLuminance(hexB)
	if !ok1 || !ok2 {
		return 0, false
	}
	if l1 < l2 {
		l1, l2 = l2, l1
	}
	return (l1 + 0.05) / (l2 + 0.05), true
}

func resolveCanonicalPptxThemeKey(req GenerateDocRequest) string {
	raw := strings.ReplaceAll(strings.ToLower(strings.TrimSpace(req.ThemePreset)), "-", "_")
	if mapped, ok := pptxThemePresetAliases[raw]; ok {
		raw = mapped
	}
	if _, ok := canonicalPptxThemes[raw]; ok {
		return raw
	}
	if bg := normalizeHex6(req.BackgroundColor); bg != "" {
		if isHexDark(bg) {
			return "dark_tech"
		}
		return "minimal_light"
	}
	if normalizeHex6(req.PrimaryColor) != "" || normalizeHex6(req.AccentColor) != "" {
		return "minimal_light"
	}
	return "consulting_clean"
}

func resolvePptxThemePalette(req GenerateDocRequest) pptxThemePalette {
	key := resolveCanonicalPptxThemeKey(req)
	p := canonicalPptxThemes[key]
	if primary := normalizeHex6(req.PrimaryColor); primary != "" {
		p.Accent[0] = primary
		if !p.Dark {
			p.Dk2 = primary
		}
	}
	if accent := normalizeHex6(req.AccentColor); accent != "" {
		p.Accent[1] = accent
		p.Hlink = accent
	}
	if bg := normalizeHex6(req.BackgroundColor); bg != "" {
		if isHexDark(bg) {
			p.Dark = true
			p.Dk1 = bg
			p.Lt1 = "F8FAFC"
		} else {
			p.Dark = false
			p.Lt1 = bg
			p.Dk1 = "0F172A"
		}
	}
	return p
}

func escapeXMLAttr(s string) string {
	r := strings.NewReplacer(
		"&", "&amp;",
		"<", "&lt;",
		">", "&gt;",
		"\"", "&quot;",
	)
	return r.Replace(strings.TrimSpace(s))
}

func rewritePptxThemeXML(xmlStr string, p pptxThemePalette) string {
	safeName := escapeXMLAttr(p.Name)
	if safeName == "" {
		safeName = "Mowan Theme"
	}
	scheme := fmt.Sprintf(
		`<a:clrScheme name="%s">`+
			`<a:dk1><a:srgbClr val="%s"/></a:dk1>`+
			`<a:lt1><a:srgbClr val="%s"/></a:lt1>`+
			`<a:dk2><a:srgbClr val="%s"/></a:dk2>`+
			`<a:lt2><a:srgbClr val="%s"/></a:lt2>`+
			`<a:accent1><a:srgbClr val="%s"/></a:accent1>`+
			`<a:accent2><a:srgbClr val="%s"/></a:accent2>`+
			`<a:accent3><a:srgbClr val="%s"/></a:accent3>`+
			`<a:accent4><a:srgbClr val="%s"/></a:accent4>`+
			`<a:accent5><a:srgbClr val="%s"/></a:accent5>`+
			`<a:accent6><a:srgbClr val="%s"/></a:accent6>`+
			`<a:hlink><a:srgbClr val="%s"/></a:hlink>`+
			`<a:folHlink><a:srgbClr val="%s"/></a:folHlink>`+
			`</a:clrScheme>`,
		safeName,
		p.Dk1, p.Lt1, p.Dk2, p.Lt2,
		p.Accent[0], p.Accent[1], p.Accent[2], p.Accent[3], p.Accent[4], p.Accent[5],
		p.Hlink, p.Fol,
	)
	if !pptxClrSchemeRegexp.MatchString(xmlStr) {
		return xmlStr
	}
	out := pptxClrSchemeRegexp.ReplaceAllStringFunc(xmlStr, func(string) string { return scheme })
	out = pptxThemeNameRegexp.ReplaceAllString(out, "${1}"+safeName+`"`)
	return out
}

// cleanAndApplyPptxTheme strips redundant ZIP directory entries, writes the deck's
// resolved color palette into ppt/theme/theme1.xml so native PowerPoint/WPS theme
// switching reflects the chosen Design System, and repairs PptxGenJS's autoZero chart fault.
func cleanAndApplyPptxTheme(data []byte, req GenerateDocRequest) ([]byte, error) {
	palette := resolvePptxThemePalette(req)
	zr, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		return nil, err
	}
	var out bytes.Buffer
	zw := zip.NewWriter(&out)
	for _, f := range zr.File {
		if strings.HasSuffix(f.Name, "/") {
			continue
		}
		rc, err := f.Open()
		if err != nil {
			_ = zw.Close()
			return nil, err
		}
		content, readErr := io.ReadAll(rc)
		_ = rc.Close()
		if readErr != nil {
			_ = zw.Close()
			return nil, readErr
		}

		if f.Name == "ppt/theme/theme1.xml" {
			content = []byte(rewritePptxThemeXML(string(content), palette))
		} else if strings.HasSuffix(f.Name, ".xml") && bytes.Contains(content, []byte(`<c:crossesAt val="autoZero"/>`)) {
			content = bytes.ReplaceAll(content, []byte(`<c:crossesAt val="autoZero"/>`), []byte(`<c:crosses val="autoZero"/>`))
		}

		hdr := f.FileHeader
		hdr.Method = zip.Deflate
		hdr.UncompressedSize64 = uint64(len(content))
		hdr.UncompressedSize = uint32(len(content))
		hdr.CompressedSize64 = 0
		hdr.CompressedSize = 0
		hdr.CRC32 = 0
		w, err := zw.CreateHeader(&hdr)
		if err != nil {
			_ = zw.Close()
			return nil, err
		}
		if _, err := w.Write(content); err != nil {
			_ = zw.Close()
			return nil, err
		}
	}
	if err := zw.Close(); err != nil {
		return nil, err
	}
	return out.Bytes(), nil
}

// NormalizePptxRequest ensures a PPTX request always carries valid structured
// slides — automatically parsing Markdown/plain_text into multi-page slides if
// a caller omitted `slides` — while preserving exact caller-provided slide counts.
func NormalizePptxRequest(req GenerateDocRequest) GenerateDocRequest {
	out := req
	out.Format = "pptx"
	if strings.TrimSpace(out.Title) == "" {
		if len(out.Slides) > 0 && strings.TrimSpace(out.Slides[0].Title) != "" {
			out.Title = strings.TrimSpace(out.Slides[0].Title)
		} else {
			out.Title = "Presentation"
		}
	}
	out.ThemePreset = resolveCanonicalPptxThemeKey(out)

	if len(out.Slides) == 0 && strings.TrimSpace(out.PlainText) != "" {
		out.Slides = ParseMarkdownToSlides(out.Title, out.Subtitle, out.PlainText)
	}
	if len(out.Slides) == 0 {
		out.Slides = []PptxSlideSpec{
			{
				Layout:   "title",
				Title:    out.Title,
				Subtitle: out.Subtitle,
			},
		}
	}
	if len(out.Slides) > 120 {
		out.Slides = out.Slides[:120]
	}
	return out
}

// ParseMarkdownToSlides converts slide-delimited or heading-delimited Markdown
// text into structured multi-page PptxSlideSpec entries as a resilient fallback
// when an LLM writes slide content into `plain_text` instead of `slides`.
func ParseMarkdownToSlides(deckTitle, deckSubtitle, raw string) []PptxSlideSpec {
	text := strings.TrimSpace(strings.ReplaceAll(raw, "\r\n", "\n"))
	if text == "" {
		return nil
	}

	var blocks []string
	if slideDividerRegexp.MatchString(text) {
		for _, part := range slideDividerRegexp.Split(text, -1) {
			if trimmed := strings.TrimSpace(part); trimmed != "" {
				blocks = append(blocks, trimmed)
			}
		}
	} else {
		var cur []string
		for _, line := range strings.Split(text, "\n") {
			trimmed := strings.TrimSpace(line)
			if strings.HasPrefix(trimmed, "# ") || strings.HasPrefix(trimmed, "## ") {
				if len(cur) > 0 {
					blocks = append(blocks, strings.Join(cur, "\n"))
					cur = nil
				}
			}
			if trimmed != "" || len(cur) > 0 {
				cur = append(cur, line)
			}
		}
		if len(cur) > 0 {
			blocks = append(blocks, strings.Join(cur, "\n"))
		}
	}

	slides := make([]PptxSlideSpec, 0, len(blocks))
	for idx, block := range blocks {
		spec := parseSingleMarkdownSlide(block)
		if spec.Title == "" && len(spec.Bullets) == 0 && len(spec.Paragraphs) == 0 {
			continue
		}
		if idx == 0 && len(spec.Bullets) == 0 && len(spec.Paragraphs) <= 1 {
			spec.Layout = "title"
			if spec.Subtitle == "" && len(spec.Paragraphs) == 1 {
				spec.Subtitle = spec.Paragraphs[0]
				spec.Paragraphs = nil
			}
		} else if idx == len(blocks)-1 && isClosingHeading(spec.Title) {
			spec.Layout = "closing"
			if spec.Subtitle == "" && len(spec.Paragraphs) > 0 {
				spec.Subtitle = strings.Join(spec.Paragraphs, " · ")
				spec.Paragraphs = nil
			}
		}
		slides = append(slides, spec)
	}

	if len(slides) == 0 {
		slides = append(slides, PptxSlideSpec{
			Layout:   "title",
			Title:    deckTitle,
			Subtitle: deckSubtitle,
		})
	} else if slides[0].Layout != "title" && strings.TrimSpace(deckTitle) != "" && slides[0].Title != deckTitle {
		cover := PptxSlideSpec{
			Layout:   "title",
			Title:    deckTitle,
			Subtitle: deckSubtitle,
		}
		slides = append([]PptxSlideSpec{cover}, slides...)
	}
	return slides
}

func parseSingleMarkdownSlide(block string) PptxSlideSpec {
	var spec PptxSlideSpec
	for _, rawLine := range strings.Split(block, "\n") {
		line := strings.TrimSpace(rawLine)
		if line == "" {
			continue
		}
		if m := mdHeadingPattern.FindStringSubmatch(line); len(m) == 3 {
			heading := strings.TrimSpace(m[2])
			if spec.Title == "" {
				spec.Title = heading
			} else if spec.Subtitle == "" {
				spec.Subtitle = heading
			} else {
				spec.Bullets = append(spec.Bullets, heading)
			}
			continue
		}
		if bulletPrefixRegexp.MatchString(line) {
			item := strings.TrimSpace(bulletPrefixRegexp.ReplaceAllString(line, ""))
			if item != "" {
				spec.Bullets = append(spec.Bullets, item)
			}
			continue
		}
		if strings.HasPrefix(strings.ToLower(line), "notes:") || strings.HasPrefix(line, "备注：") || strings.HasPrefix(line, "备注:") {
			note := strings.TrimSpace(strings.TrimPrefix(strings.TrimPrefix(strings.TrimPrefix(line, "备注："), "备注:"), "Notes:"))
			if note != "" {
				spec.Notes = note
			}
			continue
		}
		if spec.Title == "" {
			spec.Title = line
		} else {
			spec.Paragraphs = append(spec.Paragraphs, line)
		}
	}
	return spec
}

func isClosingHeading(title string) bool {
	lower := strings.ToLower(strings.TrimSpace(title))
	for _, kw := range []string{"谢谢", "感谢", "致谢", "thank", "q&a", "尾页", "总结与展望"} {
		if strings.Contains(lower, kw) {
			return true
		}
	}
	return false
}

func visualTextUnits(s string) float64 {
	var units float64
	for _, r := range strings.TrimSpace(s) {
		if r > 0x2e80 {
			units += 1.85
		} else {
			units += 1.0
		}
	}
	return units
}

func canonicalPptxSlideLayout(slide PptxSlideSpec, idx, total int) string {
	raw := strings.ReplaceAll(strings.ToLower(strings.TrimSpace(slide.Layout)), "_", "-")
	switch raw {
	case "title", "cover":
		return "title"
	case "agenda", "toc", "contents":
		return "agenda"
	case "section":
		return "section"
	case "cards-grid", "cards":
		return "cards-grid"
	case "kpi-metrics", "kpi", "metrics":
		return "kpi-metrics"
	case "two-column":
		return "two-column"
	case "comparison", "compare", "vs":
		return "comparison"
	case "timeline", "steps", "process":
		return "timeline"
	case "table":
		return "table"
	case "chart":
		return "chart"
	case "image-text", "image-right", "image":
		return "image-right"
	case "image-left":
		return "image-left"
	case "hero-image", "full-image":
		return "hero-image"
	case "split-bleed":
		return "split-bleed"
	case "quote", "quote-data":
		return "quote"
	case "closing", "ending", "thank-you":
		return "closing"
	case "bullets":
		return "bullets"
	}
	if slide.Chart != nil && len(slide.Chart.Series) > 0 {
		return "chart"
	}
	if slide.Table != nil && (len(slide.Table.Headers) > 0 || len(slide.Table.Rows) > 0) {
		return "table"
	}
	if strings.TrimSpace(slide.ImageBase64) != "" || strings.TrimSpace(slide.ImageAssetID) != "" {
		if idx == 0 {
			return "title"
		}
		return "image-right"
	}
	if len(slide.Cards) > 0 {
		return "cards-grid"
	}
	if len(slide.Metrics) > 0 {
		return "kpi-metrics"
	}
	if len(slide.Columns) > 0 {
		return "two-column"
	}
	if len(slide.Steps) > 0 {
		return "timeline"
	}
	if slide.Quote != nil && strings.TrimSpace(slide.Quote.Text) != "" {
		return "quote"
	}
	if idx == 0 {
		return "title"
	}
	if idx == total-1 && isClosingHeading(slide.Title) {
		return "closing"
	}
	return "bullets"
}

func slideHasSubstantiveContent(s PptxSlideSpec) bool {
	if len(s.Bullets) > 0 || len(s.Paragraphs) > 0 || len(s.Cards) > 0 || len(s.Metrics) > 0 ||
		len(s.Columns) > 0 || len(s.Steps) > 0 ||
		strings.TrimSpace(s.ImageBase64) != "" || strings.TrimSpace(s.ImageAssetID) != "" {
		return true
	}
	if s.Table != nil && (len(s.Table.Headers) > 0 || len(s.Table.Rows) > 0) {
		return true
	}
	if s.Chart != nil && len(s.Chart.Series) > 0 {
		return true
	}
	if s.Quote != nil && strings.TrimSpace(s.Quote.Text) != "" {
		return true
	}
	return false
}

// EvaluatePptxHealth performs zero-cost static layout, density, contrast, and
// placeholder checks on a normalized PPTX request so the agent can self-correct
// substantive defects in a single follow-up call without requiring LibreOffice.
func EvaluatePptxHealth(req GenerateDocRequest) PptxHealthReport {
	norm := NormalizePptxRequest(req)
	issues := make([]PptxHealthIssue, 0)

	// 1. Custom palette WCAG contrast check against canvas surface
	palette := resolvePptxThemePalette(norm)
	surfaceHex := palette.Lt1
	if palette.Dark {
		surfaceHex = palette.Dk1
	}
	if customPrimary := normalizeHex6(norm.PrimaryColor); customPrimary != "" {
		if ratio, ok := wcagContrastRatio(customPrimary, surfaceHex); ok && ratio < 3.0 {
			issues = append(issues, PptxHealthIssue{
				Slide:    0,
				Severity: "warning",
				Code:     "low_contrast",
				Message:  fmt.Sprintf("primary_color #%s has low contrast (%.2f:1) against slide surface #%s; choose a higher-contrast color (>= 3.0:1)", customPrimary, ratio, surfaceHex),
			})
		}
	}

	total := len(norm.Slides)
	emptyNotesCount := 0
	var lastContentLayout string
	consecutiveCount := 0
	reportedStreakLayout := false

	for i, s := range norm.Slides {
		slideNum := i + 1
		layout := canonicalPptxSlideLayout(s, i, total)

		if strings.TrimSpace(s.Notes) == "" {
			emptyNotesCount++
		}

		// 2. Missing title check (skip quote and pure hero-image slides)
		titleText := strings.TrimSpace(s.Title)
		if layout == "title" && titleText == "" {
			titleText = strings.TrimSpace(norm.Title)
		}
		if titleText == "" && layout != "quote" && layout != "hero-image" {
			issues = append(issues, PptxHealthIssue{
				Slide:    slideNum,
				Severity: "warning",
				Code:     "missing_title",
				Message:  fmt.Sprintf("slide %d (%s) has no title; add a concise headline", slideNum, layout),
			})
		} else if titleText != "" && visualTextUnits(titleText) > 48 {
			issues = append(issues, PptxHealthIssue{
				Slide:    slideNum,
				Severity: "warning",
				Code:     "text_overflow_risk",
				Message:  fmt.Sprintf("slide %d title is too long (%.0f visual units); tighten to <= 22 Chinese chars / 44 Latin chars", slideNum, visualTextUnits(titleText)),
			})
		}

		// 3. Placeholder text leak check
		checkStrings := []string{s.Title, s.Subtitle, s.Kicker, s.ImageCaption}
		checkStrings = append(checkStrings, s.Bullets...)
		checkStrings = append(checkStrings, s.Paragraphs...)
		for _, c := range s.Cards {
			checkStrings = append(checkStrings, c.Title, c.Description, c.Value, c.Label)
		}
		for _, m := range s.Metrics {
			checkStrings = append(checkStrings, m.Title, m.Description, m.Value, m.Label)
		}
		for _, col := range s.Columns {
			checkStrings = append(checkStrings, col.Title)
			checkStrings = append(checkStrings, col.Items...)
		}
		for _, st := range s.Steps {
			checkStrings = append(checkStrings, st.Title, st.Description)
		}
		if s.Quote != nil {
			checkStrings = append(checkStrings, s.Quote.Text, s.Quote.Author)
		}
		for _, text := range checkStrings {
			if matched := pptxPlaceholderRegexp.FindString(text); matched != "" {
				issues = append(issues, PptxHealthIssue{
					Slide:    slideNum,
					Severity: "error",
					Code:     "placeholder_text",
					Message:  fmt.Sprintf("slide %d contains placeholder token %q; replace with concrete content", slideNum, matched),
				})
				break
			}
		}

		// 4. Empty content slide check
		isStructural := layout == "title" || layout == "section" || layout == "closing"
		if !isStructural && !slideHasSubstantiveContent(s) {
			issues = append(issues, PptxHealthIssue{
				Slide:    slideNum,
				Severity: "warning",
				Code:     "empty_slide",
				Message:  fmt.Sprintf("slide %d (%s) has no body content (bullets/cards/metrics/table/chart/image)", slideNum, layout),
			})
		}

		// 5. Density / overflow risk checks
		if len(s.Bullets) > 7 {
			issues = append(issues, PptxHealthIssue{
				Slide:    slideNum,
				Severity: "warning",
				Code:     "text_overflow_risk",
				Message:  fmt.Sprintf("slide %d has %d bullets (recommended <= 6); split across slides or condense", slideNum, len(s.Bullets)),
			})
		} else {
			for _, b := range s.Bullets {
				if visualTextUnits(b) > 100 {
					issues = append(issues, PptxHealthIssue{
						Slide:    slideNum,
						Severity: "warning",
						Code:     "text_overflow_risk",
						Message:  fmt.Sprintf("slide %d has an overly long bullet; condense each bullet to <= 35 Chinese chars", slideNum),
					})
					break
				}
			}
		}
		if len(s.Cards) > 6 {
			issues = append(issues, PptxHealthIssue{
				Slide:    slideNum,
				Severity: "warning",
				Code:     "text_overflow_risk",
				Message:  fmt.Sprintf("slide %d has %d cards (recommended <= 6 for readable cards-grid)", slideNum, len(s.Cards)),
			})
		} else {
			for _, c := range s.Cards {
				if visualTextUnits(c.Description) > 125 {
					issues = append(issues, PptxHealthIssue{
						Slide:    slideNum,
						Severity: "warning",
						Code:     "text_overflow_risk",
						Message:  fmt.Sprintf("slide %d card %q description is too dense; keep under ~45 Chinese chars", slideNum, strings.TrimSpace(c.Title)),
					})
					break
				}
			}
		}
		if len(s.Steps) > 5 {
			issues = append(issues, PptxHealthIssue{
				Slide:    slideNum,
				Severity: "warning",
				Code:     "text_overflow_risk",
				Message:  fmt.Sprintf("slide %d timeline has %d steps (max 5 visible); trim or split into two slides", slideNum, len(s.Steps)),
			})
		}
		if s.Table != nil && (len(s.Table.Rows) > 10 || len(s.Table.Headers) > 7) {
			issues = append(issues, PptxHealthIssue{
				Slide:    slideNum,
				Severity: "warning",
				Code:     "text_overflow_risk",
				Message:  fmt.Sprintf("slide %d table (%dx%d) is dense; keep <= 7 columns and <= 10 rows", slideNum, len(s.Table.Rows), len(s.Table.Headers)),
			})
		}

		// 6. Consecutive layout monotony check (3+ identical content layouts in a row)
		if isStructural {
			lastContentLayout = ""
			consecutiveCount = 0
			reportedStreakLayout = false
		} else {
			if layout == lastContentLayout {
				consecutiveCount++
				if consecutiveCount >= 3 && !reportedStreakLayout {
					issues = append(issues, PptxHealthIssue{
						Slide:    slideNum,
						Severity: "warning",
						Code:     "monotonous_layout",
						Message:  fmt.Sprintf("slides %d-%d repeat layout %q %d times in a row; vary layouts for visual rhythm", slideNum-2, slideNum, layout, consecutiveCount),
					})
					reportedStreakLayout = true
				}
			} else {
				lastContentLayout = layout
				consecutiveCount = 1
				reportedStreakLayout = false
			}
		}
	}

	if total >= 4 && float64(emptyNotesCount)/float64(total) > 0.6 {
		issues = append(issues, PptxHealthIssue{
			Slide:    0,
			Severity: "info",
			Code:     "missing_notes",
			Message:  fmt.Sprintf("%d/%d slides omit presenter notes; adding concise notes improves live delivery", emptyNotesCount, total),
		})
	}

	status := "ok"
	for _, it := range issues {
		if it.Severity == "error" || it.Severity == "warning" {
			status = "needs_review"
			break
		}
	}
	return PptxHealthReport{
		Status:     status,
		IssueCount: len(issues),
		Issues:     issues,
	}
}

// DocumentFormatManual returns the progressive-disclosure authoring specification
// for generate_document Step 1.
func DocumentFormatManual(format string) string {
	switch strings.ToLower(strings.TrimSpace(format)) {
	case "pptx":
		return strings.Join([]string{
			"# PPTX 演示稿生成规范手册（PptxGenJS 16:9 多设计体系引擎）",
			"",
			"## 0. 开工前必做：设计决策（打破千篇一律的关键）",
			"在写 slides 前，必须先根据**行业属性、品牌色、受众与阅读场景**确定本份 PPT 的专属视觉体系，**严禁每份演示稿机械复用同一套蓝青模板**：",
			"1. **先选设计体系 (`theme_preset`)**：以下 7 套体系拥有完全不同的页面骨架、页眉结构、卡片形态与封面构图（不是简单换色）。",
			"2. **再定制主题色 (`primary_color` / `accent_color` / `background_color`)**：优先提取品牌色或行业色（6位十六进制无 `#`），遵循 60% 主底色 / 30% 结构色 / 10% 点缀色；引擎会自动将色系写入原生 `ppt/theme/theme1.xml` 并自适应深浅对比度。",
			"3. **按风格配字体 (`heading_font` / `font_face`)**：例如杂志/人文风用 `SimSun`（宋体）配 `Microsoft YaHei`，科技/现代风用无衬线，英文报告用 `Cambria`+`Calibri` 或 `Arial`。",
			"4. **节奏控制**：相邻内容页不重复同一版式；重要配图页交替使用 `image-right` / `image-left` / `hero-image` / `split-bleed`，也可在封面/章节页传入 `image_asset_id` 打造半出血或全屏视觉封面。",
			"",
			"## 1. 核心原则（必须严格遵守）",
			"- **精确页数**：用户要求 N 页，`slides` 数组长度必须严格等于 N（第 1 页 `layout=\"title\"`，尾页可用 `layout=\"closing\"`）。",
			"- **禁止占位符**：严禁出现「此处填写…」「待补充」「Lorem ipsum」「TBD」「XXX」等占位符。",
			"- **字数克制**：标题 <= 18 字；卡片描述 <= 40 字；单页要点 <= 6 条、每条 <= 35 字；表格 <= 6 列 × 8 行。",
			"- **演讲者备注**：每页填写简明 `notes`（写入 PPT 备注栏）。",
			"- **自检修复**：调用 `generate_document` 后查看返回的 `health_check` 与 `warnings`；若存在严重问题（如缺标题、占位符泄露、配图嵌入失败、低对比度），修正后重新生成一次。",
			"",
			"## 2. 七套独立设计体系 (theme_preset — 不同骨架与视觉语言)",
			"- `minimal_light`（极简瑞士网格风）：纯白大留白 + 无框线开放网格 + 细线分隔 + 非对称大图排布；适合产品发布、设计/品牌故事、现代极简汇报。",
			"- `consulting_clean`（现代咨询数据风）：纯白底 + 顶部 Action Title 结论句 + 清晰数据图表/表格主视觉 + 极简无装饰；适合麦肯锡式商业分析、投研、战略复盘。",
			"- `navy_teal`（高管深浅三明治风）：深海蓝封面/章节/尾页 + 柔和浅灰内容页 + 无重影浅底区块；适合企业介绍、B2B 解决方案、年度经营汇报。",
			"- `dark_tech`（深色科技 Bento 格风）：深空暗底 + 柔和微亮 Bento 模块卡片 + 霓虹高亮数据；适合 AI、芯片、架构、技术分享与硬科技发布。",
			"- `editorial_warm`（暖色杂志编辑风）：暖米纸感底色 + 衬线大标题/无衬线正文 + 无框编辑排布与杂志眉脚；适合文旅、消费、生活方式、咖啡/餐饮与人文主题。",
			"- `pitch_bold`（强对比路演冲击风）：深靛蓝封面 + 活力强对比色块 + 超大号数字与反色强调卡；适合融资路演、新品推介、增长复盘。",
			"- `gov_red`（政务/国企正式汇报风）：庄重双细线眉栏 + 居中仪式感封面 + 规整方正层级；适合政务、国资、党建与正式评审汇报。",
			"",
			"可选顶层定制字段：`primary_color`, `accent_color`, `background_color`（6位Hex）, `font_face`, `heading_font`, `cover_variant`（`asymmetric` | `centered` | `split-image` | `full-bleed`）, `footer_text`。",
			"每页可选字段：`variant`（版式细化变体，如封面 `split-image`/`full-bleed`/`centered`/`asymmetric`，图文页 `half-bleed`/`framed`/`clean`），`surface`（`light` | `dark` 单页明暗切换）。",
			"",
			"## 3. 支持的 16 种语义版式 (slides[].layout)",
			"1. `title`（封面页）：kicker, title, subtitle, meta，可选 variant 与 image_asset_id（传图自动切半出血或全屏蒙版视觉封面）",
			"2. `agenda`（目录/议程页，3~6 项编号议程）：title, bullets 或 steps",
			"3. `section`（章节过渡页）：kicker（如 \"01\"）, title, subtitle，可选 image_asset_id 与 surface",
			"4. `cards-grid`（对称卡片/开放网格，2卡=1x2 / 3卡=1x3 / 4卡=2x2 / 6卡=2x3）：",
			"   title, subtitle, cards: [{ badge:\"01\", tag:\"标签\", value:\"可选大数字\", title:\"卡标题\", description:\"精炼解读\", accent:\"accent\"|\"primary\" }]",
			"5. `kpi-metrics`（大数字指标看板，2~4 个核心指标 + 底部总结）：",
			"   title, metrics: [{ value:\"4.0亿\", label:\"2025营收\", tag:\"同比+38%\", description:\"解读\" }], paragraphs:[\"底部洞察\"]",
			"6. `two-column`（双栏/三栏结构化对比）：",
			"   title, columns: [{ title:\"栏标题\", tag:\"TAG\", items:[\"...\"], highlight:false }]",
			"7. `comparison`（强对比 VS 双栏页，突出新旧/优劣/竞品对照）：",
			"   title, columns: [{ title:\"旧范式\", tag:\"BEFORE\", items:[\"...\"] }, { title:\"新范式\", tag:\"AFTER\", items:[\"...\"], highlight:true }]",
			"8. `bullets`（结构化要点页）：title, paragraphs（可选引导结论）, bullets（3~6条精炼要点）",
			"9. `timeline`（横向时间线/演进流程，3~5 步）：",
			"   title, steps: [{ step:\"01\", date:\"2026 Q1\", title:\"阶段标题\", description:\"关键交付\" }]",
			"10. `table`（商业数据表格）：",
			"    title, table: { headers:[\"列1\",\"列2\"], rows:[[\"值1\",\"值2\"]] }, paragraphs:[\"表格结论\"]",
			"11. `chart`（PowerPoint 原生可编辑图表 + 右侧洞察）：",
			"    title, chart: { chart_type:\"col\"|\"bar\"|\"line\"|\"pie\"|\"doughnut\", title:\"图表标题\", categories:[\"Q1\",\"Q2\"], series:[{ name:\"营收\", values:[120,180] }], takeaway:\"核心洞察\" }, bullets:[\"补充要点\"]",
			"12. `image-right` / `image-text`（左文右图，可选 variant:\"half-bleed\" 做右侧满幅半出血大图）：title, bullets/paragraphs, image_asset_id, image_caption",
			"13. `image-left`（左图右文，与 image-right 交替营造视觉节奏）：title, bullets/paragraphs, image_asset_id, image_caption",
			"14. `hero-image`（全幅主视觉大图 + 底部/侧栏精致图注与结论，适合展示高质感配图）：title, subtitle/paragraphs, image_asset_id, image_caption",
			"15. `quote`（金句/核心主张页）：quote: { text:\"核心观点\", author:\"署名\", role:\"职务/出处\" }",
			"16. `closing`（致谢/行动号召尾页）：title, subtitle, bullets（可选 2~4 条下一步行动标签）",
			"",
			"## 4. 调用示例（请按实际主题另选设计体系与配色，勿照搬示例主题）",
			"{",
			"  \"format\": \"pptx\",",
			"  \"filename\": \"产品趋势观察_三页样张\",",
			"  \"title\": \"2026 端侧智能观察\",",
			"  \"subtitle\": \"从峰值算力走向系统能效\",",
			"  \"theme_preset\": \"editorial_warm\",",
			"  \"primary_color\": \"2F5D50\",",
			"  \"accent_color\": \"C86D3B\",",
			"  \"heading_font\": \"SimSun\",",
			"  \"font_face\": \"Microsoft YaHei\",",
			"  \"footer_text\": \"行业观察 · 2026\",",
			"  \"slides\": [",
			"    {",
			"      \"layout\": \"title\",",
			"      \"kicker\": \"FIELD REPORT 2026\",",
			"      \"title\": \"2026 端侧智能观察\",",
			"      \"subtitle\": \"能效比、异构架构与场景落地\",",
			"      \"notes\": \"开场点明行业主线与核心结论。\"",
			"    },",
			"    {",
			"      \"layout\": \"cards-grid\",",
			"      \"kicker\": \"KEY SHIFTS\",",
			"      \"title\": \"三个正在发生的结构拐点\",",
			"      \"cards\": [",
			"        {\"badge\": \"01\", \"tag\": \"能效\", \"value\": \"3.2x\", \"title\": \"单位功耗推理跃升\", \"description\": \"采购标准从峰值 TOPS 转向每瓦真实吞吐\"},",
			"        {\"badge\": \"02\", \"tag\": \"架构\", \"value\": \"NPU\", \"title\": \"Transformer 原语硬件化\", \"description\": \"注意力与低比特量化成为端侧标配\"},",
			"        {\"badge\": \"03\", \"tag\": \"生态\", \"value\": \"70%+\", \"title\": \"消费与工业双引擎\", \"description\": \"手机 PC 领跑，机器人与车载加速放量\"}",
			"      ],",
			"      \"notes\": \"围绕能效、架构与生态三条主线展开数据佐证。\"",
			"    },",
			"    {",
			"      \"layout\": \"closing\",",
			"      \"title\": \"谢谢审阅\",",
			"      \"subtitle\": \"如需扩充竞品数据表或生成定制配图，可随时补充\",",
			"      \"notes\": \"总结核心结论并确认下一步深化方向。\"",
			"    }",
			"  ]",
			"}",
			"",
			"生成完毕后，在正文回复中给出文件下载说明、所选设计体系与配色逻辑、每页版式与内容总览表，以及 2~3 条可继续调整的方向建议。",
		}, "\n")

	case "docx":
		return strings.Join([]string{
			"# DOCX 文档生成规范手册",
			"- 必填：format=\"docx\", title, sections（数组，每项含 heading, level 1~4, paragraphs, bullets, 可选 table: { headers, rows }）。",
			"- 风格预设 style_preset: \"standard\" | \"business\" | \"official\"（红头公文风，仿宋+首行缩进）。",
			"- 可选：filename, subtitle, author。不要把全部内容堆进 plain_text，务必拆分清晰的章节 sections。",
		}, "\n")

	case "xlsx":
		return strings.Join([]string{
			"# XLSX 表格生成规范手册",
			"- 必填：format=\"xlsx\", title, sheets（数组，每项含 name, headers: string[], rows: string[][]）。",
			"- 数值列尽量填纯数字字符串（如 \"120.5\"、\"0.125\"）以便 Excel 自动识别为数值单元格；不要带千分位逗号或单位。以 0 开头的编号（如 \"007\"）和超过 15 位的长数字按文本保留。",
			"- 以 \"=\" 开头的单元格写入为可计算的 Excel 公式（如 \"=SUM(B2:B10)\"、\"=B2/C2\"），使用英文函数名与 A1 引用，表头占第 1 行、数据从第 2 行开始；打开文件后由 Excel 计算结果。优先使用经典函数（SUM、SUMIFS、IF、INDEX、MATCH、VLOOKUP 等）；XLOOKUP、FILTER、UNIQUE 等较新函数写入文件可能显示 #NAME?。只想展示公式文本时去掉开头的 \"=\"。",
			"- 多维度数据可拆分为多个工作表。",
		}, "\n")

	default:
		cleanFmt := strings.ToLower(strings.TrimSpace(format))
		if cleanFmt == "" {
			cleanFmt = "txt"
		}
		return fmt.Sprintf("# 文档生成规范手册（%s）\n- 必填：format=%q, title, plain_text（完整结构化正文内容），可选 filename。", cleanFmt, cleanFmt)
	}
}

func hasLooseGenerateDocAliases(argsJSON string) bool {
	for _, needle := range []string{
		`"theme"`,
		`"themePreset"`,
		`"design_system"`,
		`"designSystem"`,
		`"primaryColor"`,
		`"accentColor"`,
		`"backgroundColor"`,
		`"fontFace"`,
		`"headingFont"`,
		`"footerText"`,
		`"coverVariant"`,
		`"imageAssetId"`,
		`"imageCaption"`,
		`"imageBase64"`,
	} {
		if strings.Contains(argsJSON, needle) {
			return true
		}
	}
	return false
}

// UnmarshalGenerateDocRequest parses LLM-emitted JSON arguments for generate_document
// tolerantly: coerces numeric/boolean scalars into strings for text fields (e.g. table.rows,
// badge, step, categories), normalizes camelCase or nested theme aliases, and parses numeric
// strings (e.g. "38.5" or "38.5%") into float64 for chart series values so large multi-slide
// payloads do not fail strict type checks.
func UnmarshalGenerateDocRequest(argsJSON string) (GenerateDocRequest, error) {
	var req GenerateDocRequest
	if !hasLooseGenerateDocAliases(argsJSON) {
		if err := common.UnmarshalJsonStr(argsJSON, &req); err == nil {
			return req, nil
		}
	}
	var raw map[string]any
	if err := common.UnmarshalJsonStr(argsJSON, &raw); err != nil {
		return GenerateDocRequest{}, fmt.Errorf("malformed JSON: %w", err)
	}
	normalizeGenerateDocMap(raw)
	cleaned, err := common.Marshal(raw)
	if err != nil {
		return GenerateDocRequest{}, err
	}
	if err := common.Unmarshal(cleaned, &req); err != nil {
		return GenerateDocRequest{}, err
	}
	return req, nil
}

func coerceAnyString(v any) string {
	switch x := v.(type) {
	case nil:
		return ""
	case string:
		return x
	case float64:
		return strconv.FormatFloat(x, 'f', -1, 64)
	case bool:
		if x {
			return "true"
		}
		return "false"
	default:
		return fmt.Sprint(x)
	}
}

func coerceStringSlice(v any) []string {
	switch x := v.(type) {
	case []any:
		out := make([]string, 0, len(x))
		for _, item := range x {
			if s := coerceAnyString(item); s != "" {
				out = append(out, s)
			}
		}
		return out
	case string:
		if strings.TrimSpace(x) != "" {
			return []string{strings.TrimSpace(x)}
		}
	}
	return nil
}

func coerceFloat64(v any) float64 {
	switch x := v.(type) {
	case float64:
		return x
	case string:
		cleaned := strings.TrimSpace(strings.TrimSuffix(strings.ReplaceAll(x, ",", ""), "%"))
		if f, err := strconv.ParseFloat(cleaned, 64); err == nil {
			return f
		}
	}
	return 0
}

func coerceTableMap(m map[string]any) {
	if h, ok := m["headers"]; ok {
		m["headers"] = coerceStringSlice(h)
	}
	if rows, ok := m["rows"].([]any); ok {
		normRows := make([][]string, 0, len(rows))
		for _, r := range rows {
			if rowArr, ok := r.([]any); ok {
				rowStrs := make([]string, 0, len(rowArr))
				for _, cell := range rowArr {
					rowStrs = append(rowStrs, coerceAnyString(cell))
				}
				normRows = append(normRows, rowStrs)
			} else if s := coerceAnyString(r); s != "" {
				normRows = append(normRows, []string{s})
			}
		}
		m["rows"] = normRows
	}
}

func normalizeGenerateDocMap(raw map[string]any) {
	// Accept nested `theme` object (e.g. from models accustomed to theme:{primaryColor,...})
	if tm, ok := raw["theme"].(map[string]any); ok {
		aliasMap := map[string][]string{
			"theme_preset":     {"theme_preset", "themePreset", "preset", "design_system", "designSystem"},
			"primary_color":    {"primary_color", "primaryColor"},
			"accent_color":     {"accent_color", "accentColor"},
			"background_color": {"background_color", "backgroundColor"},
			"font_face":        {"font_face", "fontFace"},
			"heading_font":     {"heading_font", "headingFont"},
			"footer_text":      {"footer_text", "footerText"},
			"cover_variant":    {"cover_variant", "coverVariant"},
		}
		for dst, srcs := range aliasMap {
			if existing, has := raw[dst]; !has || strings.TrimSpace(coerceAnyString(existing)) == "" {
				for _, src := range srcs {
					if v, ok := tm[src]; ok && v != nil && strings.TrimSpace(coerceAnyString(v)) != "" {
						raw[dst] = coerceAnyString(v)
						break
					}
				}
			}
		}
	}
	topCamelAliases := map[string]string{
		"themePreset":     "theme_preset",
		"design_system":   "theme_preset",
		"designSystem":    "theme_preset",
		"primaryColor":    "primary_color",
		"accentColor":     "accent_color",
		"backgroundColor": "background_color",
		"fontFace":        "font_face",
		"headingFont":     "heading_font",
		"footerText":      "footer_text",
		"coverVariant":    "cover_variant",
	}
	for src, dst := range topCamelAliases {
		if existing, has := raw[dst]; !has || strings.TrimSpace(coerceAnyString(existing)) == "" {
			if v, ok := raw[src]; ok && v != nil && strings.TrimSpace(coerceAnyString(v)) != "" {
				raw[dst] = coerceAnyString(v)
			}
		}
	}
	for _, k := range []string{"action", "format", "filename", "title", "subtitle", "author", "footer_text", "theme_preset", "style_preset", "primary_color", "accent_color", "background_color", "font_face", "heading_font", "cover_variant", "plain_text"} {
		if v, ok := raw[k]; ok && v != nil {
			raw[k] = coerceAnyString(v)
		}
	}
	if slides, ok := raw["slides"].([]any); ok {
		for _, sAny := range slides {
			sm, ok := sAny.(map[string]any)
			if !ok {
				continue
			}
			for _, pair := range [][2]string{{"imageAssetId", "image_asset_id"}, {"imageCaption", "image_caption"}, {"imageBase64", "image_base64"}} {
				if existing, has := sm[pair[1]]; !has || strings.TrimSpace(coerceAnyString(existing)) == "" {
					if v, ok := sm[pair[0]]; ok && v != nil && strings.TrimSpace(coerceAnyString(v)) != "" {
						sm[pair[1]] = coerceAnyString(v)
					}
				}
			}
			for _, k := range []string{"layout", "variant", "surface", "kicker", "title", "subtitle", "meta", "notes", "image_asset_id", "image_base64", "image_caption"} {
				if v, exists := sm[k]; exists && v != nil {
					sm[k] = coerceAnyString(v)
				}
			}
			for _, k := range []string{"bullets", "paragraphs"} {
				if v, exists := sm[k]; exists {
					sm[k] = coerceStringSlice(v)
				}
			}
			for _, arrKey := range []string{"cards", "metrics"} {
				if list, ok := sm[arrKey].([]any); ok {
					for _, item := range list {
						if cm, ok := item.(map[string]any); ok {
							for _, ck := range []string{"badge", "tag", "title", "value", "label", "delta", "description", "accent"} {
								if v, exists := cm[ck]; exists && v != nil {
									cm[ck] = coerceAnyString(v)
								}
							}
						}
					}
				}
			}
			if cols, ok := sm["columns"].([]any); ok {
				for _, item := range cols {
					if cm, ok := item.(map[string]any); ok {
						for _, ck := range []string{"title", "tag"} {
							if v, exists := cm[ck]; exists && v != nil {
								cm[ck] = coerceAnyString(v)
							}
						}
						if v, exists := cm["items"]; exists {
							cm["items"] = coerceStringSlice(v)
						}
					}
				}
			}
			if steps, ok := sm["steps"].([]any); ok {
				for _, item := range steps {
					if stm, ok := item.(map[string]any); ok {
						for _, sk := range []string{"step", "date", "stage", "title", "description"} {
							if v, exists := stm[sk]; exists && v != nil {
								stm[sk] = coerceAnyString(v)
							}
						}
					}
				}
			}
			if tbl, ok := sm["table"].(map[string]any); ok {
				coerceTableMap(tbl)
			}
			if ch, ok := sm["chart"].(map[string]any); ok {
				for _, ck := range []string{"chart_type", "title", "takeaway"} {
					if v, exists := ch[ck]; exists && v != nil {
						ch[ck] = coerceAnyString(v)
					}
				}
				if v, exists := ch["categories"]; exists {
					ch["categories"] = coerceStringSlice(v)
				}
				if ser, ok := ch["series"].([]any); ok {
					for _, item := range ser {
						if sr, ok := item.(map[string]any); ok {
							if v, exists := sr["name"]; exists && v != nil {
								sr["name"] = coerceAnyString(v)
							}
							if vals, ok := sr["values"].([]any); ok {
								nums := make([]float64, 0, len(vals))
								for _, nv := range vals {
									nums = append(nums, coerceFloat64(nv))
								}
								sr["values"] = nums
							}
						}
					}
				}
			}
			if qStr, ok := sm["quote"].(string); ok {
				sm["quote"] = map[string]any{"text": qStr}
			} else if qm, ok := sm["quote"].(map[string]any); ok {
				for _, qk := range []string{"text", "author", "role"} {
					if v, exists := qm[qk]; exists && v != nil {
						qm[qk] = coerceAnyString(v)
					}
				}
			}
		}
	}
	if sections, ok := raw["sections"].([]any); ok {
		for _, item := range sections {
			if sec, ok := item.(map[string]any); ok {
				if v, exists := sec["heading"]; exists && v != nil {
					sec["heading"] = coerceAnyString(v)
				}
				for _, k := range []string{"paragraphs", "bullets"} {
					if v, exists := sec[k]; exists {
						sec[k] = coerceStringSlice(v)
					}
				}
				if tbl, ok := sec["table"].(map[string]any); ok {
					coerceTableMap(tbl)
				}
			}
		}
	}
	if sheets, ok := raw["sheets"].([]any); ok {
		for _, item := range sheets {
			if sh, ok := item.(map[string]any); ok {
				if v, exists := sh["name"]; exists && v != nil {
					sh["name"] = coerceAnyString(v)
				}
				coerceTableMap(sh)
			}
		}
	}
}
