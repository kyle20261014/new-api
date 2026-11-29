package docproc

import (
	"archive/zip"
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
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
	slideDividerRegexp = regexp.MustCompile(`(?m)^\s*---+\s*$`)
	bulletPrefixRegexp = regexp.MustCompile(`^\s*(?:[-*•·]|\d+[.)、])\s+`)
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

	cleaned, err := stripZipDirEntries(raw)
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

// stripZipDirEntries removes redundant trailing-slash directory entries from a
// PptxGenJS ZIP archive so cloud co-editing (Office Online / WPS / Google Slides)
// and strict OOXML validators pass with zero warnings.
func stripZipDirEntries(data []byte) ([]byte, error) {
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
		hdr := f.FileHeader
		hdr.Method = zip.Deflate
		w, err := zw.CreateHeader(&hdr)
		if err != nil {
			_ = zw.Close()
			return nil, err
		}
		rc, err := f.Open()
		if err != nil {
			_ = zw.Close()
			return nil, err
		}
		_, copyErr := io.Copy(w, rc)
		_ = rc.Close()
		if copyErr != nil {
			_ = zw.Close()
			return nil, copyErr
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
	if strings.TrimSpace(out.ThemePreset) == "" {
		out.ThemePreset = "navy_teal"
	}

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

// DocumentFormatManual returns the progressive-disclosure authoring specification
// for generate_document Step 1 (mirroring Xuelang AI's format guide retrieval).
func DocumentFormatManual(format string) string {
	switch strings.ToLower(strings.TrimSpace(format)) {
	case "pptx":
		return strings.Join([]string{
			"# PPTX 演示稿生成规范手册（PptxGenJS 16:9 多版式引擎）",
			"",
			"## 1. 核心原则（必须严格遵守）",
			"- **精确页数**：用户要求 N 页，slides 数组长度必须严格等于 N（第 1 页用 layout=\"title\" 作为封面，最后一页可用 layout=\"closing\" 作为尾页；引擎不会擅自多插封面页）。",
			"- **禁止占位符**：严禁出现「此处填写…」「Lorem ipsum」「XXX」等空洞占位符；如主题宽泛，结合当前对话上下文或编写具体真实的行业/业务样张数据。",
			"- **一页一核心观点 + 版式多样化**：相邻两页避免重复同一版式，优先使用 cards-grid / kpi-metrics / two-column / timeline / table / chart 等可视化版式，避免全篇纯文字要点墙。",
			"- **演讲者备注**：每一页均填写简明 notes（写进 PPT 备注栏，放映不可见，用于提示演讲者口播重点）。",
			"- **字数克制**：标题 <= 18 字；卡片正文 <= 35 字；单页要点 <= 6 条，每条 <= 32 字，确保视觉留白。",
			"",
			"## 2. 可选主题皮肤 (theme_preset)",
			"- navy_teal（默认商务蓝青，浅灰底 #F7F9FB + 深蓝主色 #1E3A5F + 青绿点缀 #12B0A0）",
			"- dark_tech（深色科技风，深空蓝底 + 亮天蓝/靛蓝）",
			"- minimal_light（极简白，纯白留白 + 深炭黑/钴蓝）",
			"- editorial_warm（暖棕社论风，米白底 + 深棕/琥珀）",
			"- pitch_bold（路演强对比风，深靛蓝 + 活力橙）",
			"- gov_red（政务汇报风，白底 + 正红/沉稳金）",
			"也可通过 primary_color / accent_color / background_color（6位十六进制，如 \"1E3A5F\"）微调配色。",
			"",
			"## 3. 支持的 12 种语义版式 (slides[].layout)",
			"1. title（封面页）：kicker, title, subtitle, meta",
			"2. section（章节过渡页，深色高对比）：kicker（如 \"01\"）, title, subtitle",
			"3. cards-grid（智能对称卡片网格，2卡=1x2 / 3卡=1x3 / 4卡=2x2 / 6卡=2x3）：",
			"   title, subtitle, cards: [{ badge:\"01\", tag:\"标签\", value:\"可选大数字\", title:\"卡标题\", description:\"一句话解读\", accent:\"accent\"|\"primary\" }]",
			"4. kpi-metrics（核心数字看板，2~4 个大数字指标 + 底部总结条）：",
			"   title, metrics: [{ value:\"4.0亿\", label:\"2025营收\", tag:\"同比+38%\", description:\"解读\" }], paragraphs:[\"底部洞察总结\"]",
			"5. two-column（双栏/三栏对比）：",
			"   title, columns: [{ title:\"优势\", tag:\"STRENGTHS\", items:[\"...\"], highlight:false }, { title:\"机会\", tag:\"OPPORTUNITIES\", items:[\"...\"], highlight:true }]",
			"6. bullets（结构化编号要点页）：title, paragraphs（可选顶部引导摘要）, bullets（3~6条精炼要点）",
			"7. timeline（横向时间线/流程，3~5步）：",
			"   title, steps: [{ step:\"01\", date:\"2026 Q1\", title:\"阶段标题\", description:\"关键交付\" }]",
			"8. table（商业数据表格）：",
			"   title, table: { headers:[\"列1\",\"列2\"], rows:[[\"值1\",\"值2\"]] }, paragraphs:[\"可选表格结论\"]",
			"9. chart（PowerPoint 原生可编辑图表 + 右侧核心洞察）：",
			"   title, chart: { chart_type:\"col\"|\"bar\"|\"line\"|\"pie\"|\"doughnut\", title:\"图表标题\", categories:[\"Q1\",\"Q2\"], series:[{ name:\"营收\", values:[120,180] }], takeaway:\"核心洞察\" }, bullets:[\"补充要点\"]",
			"10. image-text（左文右图）：title, bullets/paragraphs, image_asset_id（用户上传图片或 generate_image 返回的 asset_id，如 ast_xxx）, image_caption",
			"11. quote（金句/核心结论页）：quote: { text:\"核心观点\", author:\"署名\", role:\"职务/出处\" }",
			"12. closing（致谢/下一步尾页，深色高对比白字）：title（如\"谢谢\"）, subtitle（收尾与下一步行动建议）",
			"",
			"## 4. 调用示例（3页 Demo PPT）",
			"{",
			"  \"format\": \"pptx\",",
			"  \"filename\": \"Demo演示_三页样张\",",
			"  \"title\": \"项目调研简报\",",
			"  \"subtitle\": \"三页精简版\",",
			"  \"theme_preset\": \"navy_teal\",",
			"  \"footer_text\": \"Demo Deck · 3 Pages\",",
			"  \"slides\": [",
			"    {",
			"      \"layout\": \"title\",",
			"      \"kicker\": \"PRESENTATION\",",
			"      \"title\": \"项目调研简报\",",
			"      \"subtitle\": \"核心定位 · 关键数据 · 下一步建议\",",
			"      \"notes\": \"开场 30 秒交代背景与本次汇报目标。\"",
			"    },",
			"    {",
			"      \"layout\": \"cards-grid\",",
			"      \"kicker\": \"KEY FACTS\",",
			"      \"title\": \"四个关键数字看基本面\",",
			"      \"cards\": [",
			"        {\"badge\": \"01\", \"tag\": \"成立\", \"title\": \"2022年成立\", \"description\": \"区域国资全资持股，定位城市数字基建平台\"},",
			"        {\"badge\": \"02\", \"tag\": \"体量\", \"title\": \"注册资本1亿元\", \"description\": \"组织架构完备，下设研发与交付核心部门\"},",
			"        {\"badge\": \"03\", \"tag\": \"营收\", \"title\": \"年营收约4亿元\", \"description\": \"研发投入占比4.5%，政务与产业双轮驱动\"},",
			"        {\"badge\": \"04\", \"tag\": \"壁垒\", \"title\": \"行业算力节点\", \"description\": \"联合龙头企业落地特色行业算力底座\"}",
			"      ],",
			"      \"notes\": \"逐一拆解四个指标，重点提醒数据口径来源。\"",
			"    },",
			"    {",
			"      \"layout\": \"closing\",",
			"      \"title\": \"谢谢\",",
			"      \"subtitle\": \"三页样张到此结束｜如需扩展完整版或更换风格可继续补充数据\",",
			"      \"notes\": \"收尾并提出下一步可补充的方向。\"",
			"    }",
			"  ]",
			"}",
			"",
			"生成完毕后，在正文回复中给出文件下载说明、每页版式与内容总览表，以及 2~3 条可继续调整的方向建议。",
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
			"- 数值列尽量填纯数字字符串（如 \"120.5\"）以便 Excel 自动识别为数值单元格；多维度数据可拆分为多个工作表。",
		}, "\n")

	default:
		cleanFmt := strings.ToLower(strings.TrimSpace(format))
		if cleanFmt == "" {
			cleanFmt = "txt"
		}
		return fmt.Sprintf("# 文档生成规范手册（%s）\n- 必填：format=%q, title, plain_text（完整结构化正文内容），可选 filename。", cleanFmt, cleanFmt)
	}
}

// UnmarshalGenerateDocRequest parses LLM-emitted JSON arguments for generate_document
// tolerantly: coerces numeric/boolean scalars into strings for text fields (e.g. table.rows,
// badge, step, categories) and parses numeric strings (e.g. "38.5" or "38.5%") into float64
// for chart series values so large multi-slide payloads do not fail strict type checks.
func UnmarshalGenerateDocRequest(argsJSON string) (GenerateDocRequest, error) {
	var req GenerateDocRequest
	if err := common.UnmarshalJsonStr(argsJSON, &req); err == nil {
		return req, nil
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
	for _, k := range []string{"action", "format", "filename", "title", "subtitle", "author", "footer_text", "theme_preset", "style_preset", "primary_color", "accent_color", "background_color", "plain_text"} {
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
			for _, k := range []string{"layout", "kicker", "title", "subtitle", "meta", "notes", "image_asset_id", "image_base64", "image_caption"} {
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
