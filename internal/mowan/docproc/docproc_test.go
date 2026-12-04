package docproc

import (
	"archive/zip"
	"bytes"
	"compress/zlib"
	"context"
	"encoding/base64"
	"encoding/json"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"github.com/xuri/excelize/v2"
)

func makeSimpleTestPDF(t *testing.T, text string, includeImageMarker bool) []byte {
	t.Helper()
	var contentStream bytes.Buffer
	zw := zlib.NewWriter(&contentStream)
	_, err := zw.Write([]byte("BT /F1 12 Tf 50 750 Td (" + text + ") Tj ET"))
	require.NoError(t, err)
	require.NoError(t, zw.Close())

	var pdf bytes.Buffer
	pdf.WriteString("%PDF-1.4\n1 0 obj\n<< /Length ")
	pdf.WriteString("99")
	if includeImageMarker {
		pdf.WriteString(" /Subtype /Image")
	}
	pdf.WriteString(" /Filter /FlateDecode >>\nstream\n")
	pdf.Write(contentStream.Bytes())
	pdf.WriteString("\nendstream\nendobj\n%%EOF\n")
	return pdf.Bytes()
}

func makeMinimalTestPPTX(t *testing.T) []byte {
	t.Helper()
	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)
	slideXML := `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
  <p:cSld><p:spTree>
    <p:sp>
      <p:nvSpPr><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr>
      <p:txBody><a:p><a:r><a:t>Executive Overview</a:t></a:r></a:p></p:txBody>
    </p:sp>
    <p:sp>
      <p:txBody><a:p><a:r><a:t>Revenue grew 28% YoY.</a:t></a:r></a:p></p:txBody>
    </p:sp>
    <p:graphicFrame><a:graphic><a:graphicData><a:tbl>
      <a:tr><a:tc><a:txBody><a:p><a:r><a:t>KPI</a:t></a:r></a:p></a:txBody></a:tc><a:tc><a:txBody><a:p><a:r><a:t>Value</a:t></a:r></a:p></a:txBody></a:tc></a:tr>
      <a:tr><a:tc><a:txBody><a:p><a:r><a:t>ARR</a:t></a:r></a:p></a:txBody></a:tc><a:tc><a:txBody><a:p><a:r><a:t>$12M</a:t></a:r></a:p></a:txBody></a:tc></a:tr>
    </a:tbl></a:graphicData></a:graphic></p:graphicFrame>
  </p:spTree></p:cSld>
</p:sld>`
	w, err := zw.Create("ppt/slides/slide1.xml")
	require.NoError(t, err)
	_, err = io.WriteString(w, slideXML)
	require.NoError(t, err)
	require.NoError(t, zw.Close())
	return buf.Bytes()
}

func TestGoFallbackXLSXRoundTripAndDOCXPPTXMarkdownCSVBasicPDF(t *testing.T) {
	ctx := context.Background()
	eng := NewHybridEngine(nil, nil) // Sidecar intentionally unconfigured (offline fallback mode)

	health := eng.Health(ctx)
	assert.False(t, health.SidecarConfigured)
	assert.False(t, health.SidecarOnline)
	assert.Contains(t, health.ActiveCapabilities, "xlsx_generate")
	assert.Contains(t, health.ActiveCapabilities, "docx_parse")

	// 1. Native excelize/v2 .xlsx generation + streaming read-back
	genXLSX, err := eng.GenerateDocument(ctx, GenerateDocRequest{
		Format: "xlsx",
		Title:  "Q2 Financial Model",
		Sheets: []SpreadsheetSheetSpec{
			{
				Name:    "Revenue",
				Headers: []string{"Region", "Q1", "Q2"},
				Rows: [][]string{
					{"APAC", "120", "145"},
					{"EMEA", "88", "96"},
				},
			},
			{
				Name:    "Summary",
				Headers: []string{"Metric", "Value"},
				Rows:    [][]string{{"Total", "449"}},
			},
		},
	})
	require.NoError(t, err)
	assert.Equal(t, EngineGoFallback, genXLSX.EngineUsed)
	assert.Equal(t, "Q2 Financial Model.xlsx", genXLSX.Filename)
	require.NotEmpty(t, genXLSX.Data)

	// Confirm workbook opens cleanly in excelize
	wb, err := excelize.OpenReader(bytes.NewReader(genXLSX.Data))
	require.NoError(t, err)
	assert.Equal(t, []string{"Revenue", "Summary"}, wb.GetSheetList())
	_ = wb.Close()

	// Decimals below 1 stay numeric, leading-zero codes stay text, and "=" cells become live formulas.
	cellsXLSX, err := eng.GenerateDocument(ctx, GenerateDocRequest{
		Format: "xlsx",
		Title:  "Cell Types",
		Sheets: []SpreadsheetSheetSpec{{
			Name:    "Data",
			Headers: []string{"Code", "Rate", "Q1", "Q2", "Total"},
			Rows:    [][]string{{"007", "0.125", "120", "-3.5", "=SUM(C2:D2)"}},
		}},
	})
	require.NoError(t, err)
	cellsWB, err := excelize.OpenReader(bytes.NewReader(cellsXLSX.Data))
	require.NoError(t, err)
	defer func() { _ = cellsWB.Close() }()
	codeType, err := cellsWB.GetCellType("Data", "A2")
	require.NoError(t, err)
	assert.Equal(t, excelize.CellTypeSharedString, codeType)
	for _, numericCell := range []string{"B2", "C2", "D2"} {
		cellType, err := cellsWB.GetCellType("Data", numericCell)
		require.NoError(t, err)
		assert.Equal(t, excelize.CellTypeUnset, cellType, "%s must be stored as a number", numericCell)
	}
	formula, err := cellsWB.GetCellFormula("Data", "E2")
	require.NoError(t, err)
	assert.Equal(t, "SUM(C2:D2)", formula)

	// Parse back via HybridEngine
	parsedXLSX, err := eng.ParseDocument(ctx, genXLSX.Filename, genXLSX.Data, ParseOptions{})
	require.NoError(t, err)
	assert.Equal(t, "xlsx", parsedXLSX.Format)
	assert.Equal(t, EngineGoFallback, parsedXLSX.EngineUsed)
	assert.Equal(t, 2, parsedXLSX.PageCount)
	require.Len(t, parsedXLSX.Tables, 2)
	assert.Equal(t, []string{"Region", "Q1", "Q2"}, parsedXLSX.Tables[0].Headers)
	assert.Equal(t, []string{"APAC", "120", "145"}, parsedXLSX.Tables[0].Rows[0])
	require.GreaterOrEqual(t, len(parsedXLSX.Outline), 2)
	assert.Equal(t, "Revenue", parsedXLSX.Outline[0].Title)

	// 2. Pure-Go DOCX generation + pure-Go OOXML parsing with heading outline & table
	genDOCX, err := eng.GenerateDocument(ctx, GenerateDocRequest{
		Format:   "docx",
		Title:    "Offline Fallback Spec",
		Subtitle: "Pure Go OOXML",
		Sections: []DocxSectionSpec{
			{
				Heading:    "Architecture Goals",
				Level:      1,
				Paragraphs: []string{"Graceful degradation keeps chat online."},
				Bullets:    []string{"Zero panics", "Readable errors"},
				Table: &TableSpec{
					Headers: []string{"Component", "Mode"},
					Rows:    [][]string{{"Excel", "Native Go"}},
				},
			},
		},
	})
	require.NoError(t, err)
	assert.Equal(t, EngineGoFallback, genDOCX.EngineUsed)
	parsedDOCX, err := eng.ParseDocument(ctx, genDOCX.Filename, genDOCX.Data, ParseOptions{})
	require.NoError(t, err)
	assert.Equal(t, "docx", parsedDOCX.Format)
	assert.Contains(t, parsedDOCX.Text, "Graceful degradation keeps chat online.")
	require.GreaterOrEqual(t, len(parsedDOCX.Outline), 2)
	assert.Equal(t, "Architecture Goals", parsedDOCX.Outline[1].Title)
	require.Len(t, parsedDOCX.Tables, 1)
	assert.Equal(t, []string{"Component", "Mode"}, parsedDOCX.Tables[0].Headers)
	assert.Equal(t, []string{"Excel", "Native Go"}, parsedDOCX.Tables[0].Rows[0])

	// 3. Pure-Go PPTX parsing with title outline and table
	parsedPPTX, err := eng.ParseDocument(ctx, "board.pptx", makeMinimalTestPPTX(t), ParseOptions{})
	require.NoError(t, err)
	assert.Equal(t, "pptx", parsedPPTX.Format)
	require.Len(t, parsedPPTX.Outline, 1)
	assert.Equal(t, "Executive Overview", parsedPPTX.Outline[0].Title)
	require.Len(t, parsedPPTX.Tables, 1)
	assert.Equal(t, []string{"ARR", "$12M"}, parsedPPTX.Tables[0].Rows[0])

	// 4. Multi-page PPTX generation runs directly via PptxGenJS (zero Python sidecar required!)
	pptxDoc, err := eng.GenerateDocument(ctx, GenerateDocRequest{
		Format:      "pptx",
		Filename:    "Demo演示_三页样张",
		Title:       "四川辰海数科调研简报",
		Subtitle:    "三页精简版",
		ThemePreset: "navy_teal",
		FooterText:  "Demo Deck · 3 Pages",
		Slides: []PptxSlideSpec{
			{
				Layout:   "title",
				Kicker:   "PRESENTATION",
				Title:    "四川辰海数科调研简报",
				Subtitle: "区域国资数字基建平台",
				Notes:    "开场介绍。",
			},
			{
				Layout: "cards-grid",
				Title:  "四个数字看基本面",
				Cards: []PptxCardSpec{
					{Badge: "01", Tag: "成立", Title: "2022年成立", Description: "国资全资持股"},
					{Badge: "02", Tag: "1亿", Title: "注册资本1亿元", Description: "九大核心部门"},
					{Badge: "03", Tag: "4亿", Title: "2025营收4亿元", Description: "研发占比4.5%"},
					{Badge: "04", Tag: "唯一", Title: "白酒算力节点", Description: "酒类制造唯一"},
				},
				Notes: "逐一解读四个数字。",
			},
			{
				Layout:   "closing",
				Title:    "谢谢",
				Subtitle: "欢迎继续探讨",
				Notes:    "致谢收尾。",
			},
		},
	})
	require.NoError(t, err)
	assert.Equal(t, EnginePptxGenJS, pptxDoc.EngineUsed)
	assert.Equal(t, "Demo演示_三页样张.pptx", pptxDoc.Filename)
	assert.Equal(t, 3, pptxDoc.SlideCount)
	assert.Greater(t, pptxDoc.SizeBytes, int64(5000))

	// Verify generated PPTX has zero ZIP directory entries and re-parses cleanly to 3 slides
	zr, err := zip.NewReader(bytes.NewReader(pptxDoc.Data), int64(len(pptxDoc.Data)))
	require.NoError(t, err)
	for _, f := range zr.File {
		assert.False(t, strings.HasSuffix(f.Name, "/"), "ZIP should not contain directory entry %s", f.Name)
	}
	reparsedPPTX, err := eng.ParseDocument(ctx, pptxDoc.Filename, pptxDoc.Data, ParseOptions{})
	require.NoError(t, err)
	assert.Equal(t, 3, reparsedPPTX.PageCount)
	assert.Contains(t, reparsedPPTX.Text, "四川辰海数科调研简报")
	assert.Contains(t, reparsedPPTX.Text, "四个数字看基本面")
	assert.Contains(t, reparsedPPTX.Text, "谢谢")

	// 4b. Markdown plain_text fallback automatically produces multi-page PPTX
	mdSlides := ParseMarkdownToSlides("季度复盘", "Q1-Q4", "# 季度复盘\n全面回顾\n---\n## 核心进展\n- 指标增长 42%\n- 延迟降低 31%\n---\n## 谢谢\n欢迎提问")
	require.Len(t, mdSlides, 3)
	assert.Equal(t, "title", mdSlides[0].Layout)
	assert.Equal(t, "closing", mdSlides[2].Layout)

	// 4c. When PptxGenJS runtime is explicitly unavailable, returns ErrPptxRendererUnavailable cleanly
	noPptxEng := NewHybridEngine(nil, nil)
	noPptxEng.PptxGen = &PptxGenJSClient{}
	_, err = noPptxEng.GenerateDocument(ctx, GenerateDocRequest{
		Format: "pptx",
		Title:  "Master Deck",
		Slides: []PptxSlideSpec{{Title: "Slide 1"}},
	})
	require.Error(t, err)
	assert.ErrorIs(t, err, ErrPptxRendererUnavailable)

	// 5. Markdown + CSV + Basic PDF fallback
	parsedMD, err := eng.ParseDocument(ctx, "guide.md", []byte("# Intro\nHello\n## Details\nBody text\n"), ParseOptions{})
	require.NoError(t, err)
	require.Len(t, parsedMD.Outline, 2)
	assert.Equal(t, 1, parsedMD.Outline[0].Level)
	assert.Equal(t, "Intro", parsedMD.Outline[0].Title)
	assert.Equal(t, 2, parsedMD.Outline[1].Level)

	parsedCSV, err := eng.ParseDocument(ctx, "data.csv", []byte("Name,Score\nAlice,98\nBob,92\n"), ParseOptions{})
	require.NoError(t, err)
	require.Len(t, parsedCSV.Tables, 1)
	assert.Equal(t, []string{"Name", "Score"}, parsedCSV.Tables[0].Headers)
	assert.Len(t, parsedCSV.Tables[0].Rows, 2)

	parsedPDF, err := eng.ParseDocument(ctx, "simple.pdf", makeSimpleTestPDF(t, "1. Quarterly Financial Summary", false), ParseOptions{})
	require.NoError(t, err)
	assert.Equal(t, EngineGoFallback, parsedPDF.EngineUsed)
	assert.Contains(t, parsedPDF.Text, "1. Quarterly Financial Summary")
	require.Len(t, parsedPDF.Outline, 1)
}

func TestSidecarOnlinePathOCRHookAndAutomaticFallbackOn5xx(t *testing.T) {
	ctx := context.Background()
	failMode := false
	fakePNG := []byte{0x89, 'P', 'N', 'G', '\r', '\n', 0x1a, '\n', 0x00}
	fakePPTX := makeMinimalTestPPTX(t)

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/health" {
			if failMode {
				w.WriteHeader(http.StatusInternalServerError)
				return
			}
			w.Header().Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode(SidecarHealthPayload{
				Status:       "ok",
				Capabilities: []string{"pdf_parse", "docx_parse", "pptx_parse", "docx_generate"},
				Versions:     map[string]string{"sidecar": "0.1.0"},
			})
			return
		}
		if r.Header.Get("Authorization") != "Bearer test-token" {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		if failMode {
			w.WriteHeader(http.StatusBadGateway)
			_, _ = w.Write([]byte("upstream crashed"))
			return
		}
		switch r.URL.Path {
		case "/v1/parse/document":
			resp := ParsedDocument{
				Filename:  "annual.pdf",
				Format:    "pdf",
				PageCount: 2,
				Text:      "Page 1 text",
				Pages: []ParsedPage{
					{PageNumber: 1, Text: "Page 1 text", CharCount: 9},
					{
						PageNumber:        2,
						Text:              "",
						CharCount:         0,
						ImageCount:        1,
						IsScanned:         true,
						RenderedPNGBase64: base64.StdEncoding.EncodeToString(fakePNG),
					},
				},
				Outline:      []OutlineItem{{Level: 1, Title: "Annual Report", Page: 1, BBox: []float64{10, 20, 200, 40}}},
				Tables:       []TableData{{ID: "tbl_1", PageStart: 1, PageEnd: 2, Headers: []string{"Col"}, Rows: [][]string{{"A"}, {"B"}}, Stitched: true}},
				ScannedPages: []int{2},
				EngineUsed:   EngineSidecar,
			}
			w.Header().Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode(resp)
		case "/v1/generate/pptx":
			w.Header().Set("Content-Type", "application/vnd.openxmlformats-officedocument.presentationml.presentation")
			_, _ = w.Write(fakePPTX)
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer srv.Close()

	client := NewSidecarClient(srv.URL, "test-token", 5*time.Second)
	client.HealthTTL = 5 * time.Millisecond

	ocrCalledPages := []int{}
	eng := NewHybridEngine(client, func(_ context.Context, pageNum int, pngBytes []byte) (string, error) {
		ocrCalledPages = append(ocrCalledPages, pageNum)
		assert.Equal(t, fakePNG, pngBytes)
		return "OCR extracted scanned invoice total $9,800", nil
	})

	// 1. Online health
	h := eng.Health(ctx)
	assert.True(t, h.SidecarConfigured)
	assert.True(t, h.SidecarOnline)
	assert.Contains(t, h.ActiveCapabilities, "pptx_generate")

	// 2. Online PDF parse + OCR callback enrichment on scanned page 2
	parsed, err := eng.ParseDocument(ctx, "annual.pdf", makeSimpleTestPDF(t, "ignored by mock", false), ParseOptions{})
	require.NoError(t, err)
	assert.Equal(t, EngineSidecar, parsed.EngineUsed)
	assert.Equal(t, []int{2}, ocrCalledPages)
	assert.Contains(t, parsed.Pages[1].Text, "OCR extracted scanned invoice total $9,800")
	assert.Contains(t, parsed.Text, "OCR extracted scanned invoice total $9,800")
	assert.True(t, parsed.Tables[0].Stitched)

	// 3. PPTX generation uses local PptxGenJS (never hits Python sidecar!)
	pptxDoc, err := eng.GenerateDocument(ctx, GenerateDocRequest{
		Format: "pptx",
		Title:  "Investor Deck",
		Slides: []PptxSlideSpec{{Layout: "title", Title: "Intro"}, {Layout: "bullets", Title: "Agenda", Bullets: []string{"Growth", "Margins"}}},
	})
	require.NoError(t, err)
	assert.Equal(t, EnginePptxGenJS, pptxDoc.EngineUsed)
	assert.Equal(t, 2, pptxDoc.SlideCount)
	assert.True(t, bytes.HasPrefix(pptxDoc.Data, []byte("PK\x03\x04")))

	// 4. Sidecar suddenly returns 502 -> parse automatically falls back to pure-Go without error!
	failMode = true
	time.Sleep(10 * time.Millisecond)
	fallbackParsed, err := eng.ParseDocument(ctx, "resilient.pdf", makeSimpleTestPDF(t, "Fallback still works!", false), ParseOptions{})
	require.NoError(t, err)
	assert.Equal(t, EngineGoFallback, fallbackParsed.EngineUsed)
	assert.Contains(t, fallbackParsed.Text, "Fallback still works!")
}

func TestDocProcHTTPHandlersAndMagicByteSecurity(t *testing.T) {
	gin.SetMode(gin.TestMode)
	prev := DefaultEngine()
	t.Cleanup(func() { SetDefaultEngine(prev) })

	eng := NewHybridEngine(nil, nil)
	savedCount := 0
	eng.SetSaveAssetFunc(func(_ context.Context, userID int, filename, mimeType string, data []byte) (string, string, error) {
		savedCount++
		assert.Equal(t, 42, userID)
		assert.NotEmpty(t, data)
		return "asset_doc_001", "/api/mowan/workspace/assets/asset_doc_001", nil
	})
	SetDefaultEngine(eng)

	r := gin.New()
	r.Use(func(c *gin.Context) {
		c.Set("id", 42)
		c.Next()
	})
	grp := r.Group("/api/mowan/workspace/docproc")
	grp.GET("/health", HandleHealth)
	grp.POST("/parse", HandleParse)
	grp.POST("/generate", HandleGenerate)

	// 1. Health endpoint
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/mowan/workspace/docproc/health", nil))
	require.Equal(t, http.StatusOK, rec.Code)
	assert.Contains(t, rec.Body.String(), `"sidecar_online":false`)

	// 2. Reject spoofed PDF (HTML script renamed to .pdf)
	upload := func(fname string, content []byte) *httptest.ResponseRecorder {
		var body bytes.Buffer
		w := multipart.NewWriter(&body)
		part, err := w.CreateFormFile("file", fname)
		require.NoError(t, err)
		_, err = part.Write(content)
		require.NoError(t, err)
		require.NoError(t, w.Close())
		req := httptest.NewRequest(http.MethodPost, "/api/mowan/workspace/docproc/parse", &body)
		req.Header.Set("Content-Type", w.FormDataContentType())
		rr := httptest.NewRecorder()
		r.ServeHTTP(rr, req)
		return rr
	}
	assert.Equal(t, http.StatusBadRequest, upload("evil.pdf", []byte("<html><script>alert(1)</script></html>")).Code)
	assert.Equal(t, http.StatusBadRequest, upload("evil.txt", []byte("<svg onload=alert(1)></svg>")).Code)
	assert.Equal(t, http.StatusBadRequest, upload("bad.exe", []byte("MZ\x90\x00")).Code)

	// 3. Valid Markdown parse
	okMD := upload("notes.md", []byte("# Chapter 1\nContent line"))
	require.Equal(t, http.StatusOK, okMD.Code)
	assert.Contains(t, okMD.Body.String(), `"engine_used":"go_fallback"`)
	assert.Contains(t, okMD.Body.String(), `"Chapter 1"`)

	// 4. Generate XLSX with save_to_assets=true + download=1 binary headers check
	genBody, err := common.Marshal(GenerateDocRequest{
		Format:       "xlsx",
		Title:        "Budget Report",
		SaveToAssets: true,
		Sheets:       []SpreadsheetSheetSpec{{Name: "Sheet1", Headers: []string{"Item", "Cost"}, Rows: [][]string{{"GPU", "100"}}}},
	})
	require.NoError(t, err)

	reqJSON := httptest.NewRequest(http.MethodPost, "/api/mowan/workspace/docproc/generate", bytes.NewReader(genBody))
	reqJSON.Header.Set("Content-Type", "application/json")
	recJSON := httptest.NewRecorder()
	r.ServeHTTP(recJSON, reqJSON)
	require.Equal(t, http.StatusOK, recJSON.Code, recJSON.Body.String())
	assert.Contains(t, recJSON.Body.String(), `"saved_asset_id":"asset_doc_001"`)
	assert.Equal(t, 1, savedCount)

	reqDL := httptest.NewRequest(http.MethodPost, "/api/mowan/workspace/docproc/generate?download=1", bytes.NewReader(genBody))
	reqDL.Header.Set("Content-Type", "application/json")
	recDL := httptest.NewRecorder()
	r.ServeHTTP(recDL, reqDL)
	require.Equal(t, http.StatusOK, recDL.Code)
	assert.Equal(t, "nosniff", recDL.Header().Get("X-Content-Type-Options"))
	assert.True(t, strings.Contains(recDL.Header().Get("Content-Disposition"), "attachment"))
	assert.True(t, bytes.HasPrefix(recDL.Body.Bytes(), []byte("PK\x03\x04")))
}

func TestSidecarClientJSONContractNoNullCollectionsAndFastAPI422DetailParsing(t *testing.T) {
	ctx := context.Background()
	capturedBodies := map[string][]byte{}
	fakeZip := []byte("PK\x03\x04dummy")

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, err := io.ReadAll(r.Body)
		require.NoError(t, err)
		capturedBodies[r.URL.Path+"#"+r.Header.Get("X-Case")] = body
		if r.URL.Path == "/v1/generate/fail422" {
			w.WriteHeader(http.StatusUnprocessableEntity)
			_, _ = w.Write([]byte(`{"detail":[{"type":"dict_type","loc":["body","template_context"],"msg":"Input should be a valid dictionary"}]}`))
			return
		}
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write(fakeZip)
	}))
	defer srv.Close()

	client := NewSidecarClient(srv.URL, "", 5*time.Second)

	// 1. Programmatic DOCX with nil TemplateContext and nil TableSpec.Headers / Bullets / Paragraphs
	var capturedProgDOCX []byte
	srvProg := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var err error
		capturedProgDOCX, err = io.ReadAll(r.Body)
		require.NoError(t, err)
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write(fakeZip)
	}))
	defer srvProg.Close()
	cProg := NewSidecarClient(srvProg.URL, "", 5*time.Second)

	_, err := cProg.GenerateDOCX(ctx, GenerateDocRequest{
		Format: "docx",
		Title:  "Programmatic Report",
		Sections: []DocxSectionSpec{
			{
				Heading: "Findings",
				// Level intentionally omitted (0 -> coerced to 1), Bullets/Paragraphs nil
				Table: &TableSpec{Headers: nil, Rows: [][]string{{"A", "B"}}},
			},
		},
		TemplateContext: nil,
	})
	require.NoError(t, err)

	var progMap map[string]any
	require.NoError(t, json.Unmarshal(capturedProgDOCX, &progMap))
	assert.IsType(t, map[string]any{}, progMap["template_context"], "template_context must serialize as {} not null")
	sections, ok := progMap["sections"].([]any)
	require.True(t, ok)
	require.Len(t, sections, 1)
	sec0 := sections[0].(map[string]any)
	assert.Equal(t, float64(1), sec0["level"])
	tbl0 := sec0["table"].(map[string]any)
	// headers is omitted (omitempty on empty) or non-null array — never JSON null!
	if hVal, exists := tbl0["headers"]; exists {
		assert.IsType(t, []any{}, hVal)
	}
	assert.IsType(t, []any{}, tbl0["rows"])
	assert.NotContains(t, string(capturedProgDOCX), `"template_context":null`)
	assert.NotContains(t, string(capturedProgDOCX), `"headers":null`)
	assert.NotContains(t, string(capturedProgDOCX), `"rows":null`)

	// 2. Template DOCX with nil Sections
	var capturedTplDOCX []byte
	srvTpl := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var err error
		capturedTplDOCX, err = io.ReadAll(r.Body)
		require.NoError(t, err)
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write(fakeZip)
	}))
	defer srvTpl.Close()
	cTpl := NewSidecarClient(srvTpl.URL, "", 5*time.Second)

	_, err = cTpl.GenerateDOCX(ctx, GenerateDocRequest{
		Format:          "docx",
		Title:           "Template Contract",
		Sections:        nil,
		TemplateBase64:  base64.StdEncoding.EncodeToString(fakeZip),
		TemplateContext: map[string]any{"client": "Mowan"},
	})
	require.NoError(t, err)
	var tplMap map[string]any
	require.NoError(t, json.Unmarshal(capturedTplDOCX, &tplMap))
	assert.IsType(t, []any{}, tplMap["sections"], "sections must serialize as [] not null")
	assert.NotContains(t, string(capturedTplDOCX), `"sections":null`)

	// 3. FastAPI 422 validation array detail parsing (and string detail + fallback)
	arrayDetail := extractSidecarErrorDetail(
		[]byte(`{"detail":[{"type":"list_type","loc":["body","slides"],"msg":"Input should be a valid list"}]}`),
		http.StatusUnprocessableEntity,
	)
	assert.Contains(t, arrayDetail, "body.slides")
	assert.Contains(t, arrayDetail, "Input should be a valid list")

	strDetail := extractSidecarErrorDetail([]byte(`{"detail":"Invalid template"}`), http.StatusBadRequest)
	assert.Equal(t, "Invalid template", strDetail)

	fallbackDetail := extractSidecarErrorDetail([]byte(`not-json`), http.StatusUnprocessableEntity)
	assert.Equal(t, "HTTP 422", fallbackDetail)

	// Verify 422 error propagation from postJSONForBinary includes parsed validation message
	_, err = client.postJSONForBinary(ctx, "/v1/generate/fail422", map[string]any{"title": "bad"})
	require.Error(t, err)
	assert.Contains(t, err.Error(), "body.template_context: Input should be a valid dictionary")
}

func TestPptxGenJSAllTwelveLayoutsFiveChartsSixThemesAndZeroZipDirEntries(t *testing.T) {
	eng := NewHybridEngine(nil, nil)
	if !eng.PptxGen.Available() {
		t.Skip("PptxGenJS runtime not available")
	}
	ctx := context.Background()

	// Valid 1x1 PNG pixel (real PNG header + IHDR + IDAT + IEND)
	pngB64 := "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="

	allInOneReq := GenerateDocRequest{
		Format:      "pptx",
		Filename:    "AllFeatures_Master_16Pages",
		Title:       "魔丸 AI 网关 PPT 全功能演示",
		Subtitle:    "单文件覆盖 12 版式与 5 类图表",
		Author:      "Mowan QA",
		ThemePreset: "navy_teal",
		FooterText:  "All-Features Showcase · 16 Slides",
		Slides: []PptxSlideSpec{
			{Layout: "title", Kicker: "SHOWCASE", Title: "魔丸全功能演示", Subtitle: "12 种版式 & 5 类图表", Meta: "2026", Notes: "n1"},
			{Layout: "section", Kicker: "01", Title: "卡片与数据", Subtitle: "能力矩阵与 KPI", Notes: "n2"},
			{
				Layout: "cards-grid", Kicker: "GRID", Title: "四宫格能力",
				Cards: []PptxCardSpec{
					{Badge: "01", Tag: "网关", Value: "30+", Title: "多协议接入", Description: "统一适配 OpenAI / Claude / Gemini"},
					{Badge: "02", Tag: "计费", Value: "0误差", Title: "精准结算", Description: "预扣与自动退款闭环"},
					{Badge: "03", Tag: "引擎", Value: "12版式", Title: "PptxGenJS", Description: "原生 OOXML 零告警输出"},
					{Badge: "04", Tag: "记忆", Value: "RRF", Title: "混合召回", Description: "BM25 + 向量混合检索"},
				},
				Notes: "n3",
			},
			{
				Layout: "kpi-metrics", Kicker: "KPI", Title: "季度核心指标",
				Metrics: []PptxCardSpec{
					{Value: "99.96%", Label: "可用率", Delta: "+0.14%", Description: "多通道高可用"},
					{Value: "1.85亿", Label: "日均 Token", Delta: "+62%", Description: "高并发流式转发"},
					{Value: "240ms", Label: "首字延迟", Delta: "-31%", Description: "边缘就近调度"},
				},
				Paragraphs: []string{"Q1 吞吐与延迟双双达成目标。"},
				Notes:      "n4",
			},
			{
				Layout: "two-column", Kicker: "COMPARE", Title: "新旧架构对比",
				Columns: []PptxColumnSpec{
					{Title: "旧方案", Tag: "LEGACY", Items: []string{"单页白板", "依赖 Python 侧车"}},
					{Title: "新方案", Tag: "CURRENT", Highlight: true, Items: []string{"12 语义版式", "Go 直调零侧车"}},
				},
				Notes: "n5",
			},
			{
				Layout: "bullets", Kicker: "PRINCIPLES", Title: "六大设计原则",
				Paragraphs: []string{"把复杂编排收敛为确定性交付。"},
				Bullets:    []string{"精确页数", "版式多样", "真实数据", "原生图表", "权限闭环", "状态透明"},
				Notes:      "n6",
			},
			{
				Layout: "timeline", Kicker: "ROADMAP", Title: "产品演进路线",
				Steps: []PptxStepSpec{
					{Step: "01", Date: "Q1", Title: "统一网关", Description: "协议适配"},
					{Step: "02", Date: "Q2", Title: "智能工作台", Description: "Eino 编排"},
					{Step: "03", Date: "Q3", Title: "文档引擎", Description: "PptxGenJS 落地"},
					{Step: "04", Date: "Q4", Title: "团队协作", Description: "技能与模板市场"},
				},
				Notes: "n7",
			},
			{
				Layout: "table", Kicker: "TABLE", Title: "引擎对比明细",
				Table: &TableSpec{
					Headers: []string{"维度", "PptxGenJS", "Python-PPTX"},
					Rows:    [][]string{{"版式", "12种", "单一"}, {"部署", "0侧车", "需常驻服务"}, {"图表", "原生可编辑", "手写坐标"}},
				},
				Paragraphs: []string{"PptxGenJS 综合表现最优。"},
				Notes:      "n8",
			},
			{
				Layout: "chart", Kicker: "COL", Title: "柱状图测试",
				Chart: &PptxChartSpec{
					ChartType:  "col",
					Title:      "季度调用量",
					Categories: []string{"Q1", "Q2", "Q3", "Q4"},
					Series:     []PptxChartSeriesSpec{{Name: "2025", Values: []float64{42, 58, 74, 96}}, {Name: "2026", Values: []float64{78, 105, 138, 182}}},
					Takeaway:   "同比增长超 80%。",
				},
				Notes: "n9",
			},
			{
				Layout: "chart", Kicker: "BAR", Title: "条形图测试",
				Chart: &PptxChartSpec{
					ChartType:  "bar",
					Title:      "场景分布",
					Categories: []string{"汇报", "路演", "分析"},
					Series:     []PptxChartSeriesSpec{{Name: "频次", Values: []float64{38.5, 29.2, 24.8}}},
					Takeaway:   "汇报与路演占比最高。",
				},
				Notes: "n10",
			},
			{
				Layout: "chart", Kicker: "LINE", Title: "折线图测试",
				Chart: &PptxChartSpec{
					ChartType:  "line",
					Title:      "延迟趋势",
					Categories: []string{"1月", "2月", "3月"},
					Series:     []PptxChartSeriesSpec{{Name: "P95", Values: []float64{340, 285, 238}}},
					Takeaway:   "持续下降 30%。",
				},
				Notes: "n11",
			},
			{
				Layout: "chart", Kicker: "PIE", Title: "饼图测试",
				Chart: &PptxChartSpec{
					ChartType:  "pie",
					Title:      "类型占比",
					Categories: []string{"PPTX", "DOCX", "IMG"},
					Series:     []PptxChartSeriesSpec{{Name: "占比", Values: []float64{50, 30, 20}}},
				},
				Notes: "n12",
			},
			{
				Layout: "chart", Kicker: "DOUGHNUT", Title: "环形图测试",
				Chart: &PptxChartSpec{
					ChartType:  "doughnut",
					Title:      "主题分布",
					Categories: []string{"蓝青", "科技", "极简"},
					Series:     []PptxChartSeriesSpec{{Name: "比例", Values: []float64{45, 35, 20}}},
				},
				Notes: "n13",
			},
			{
				Layout: "image-text", Kicker: "IMAGE", Title: "图文混排测试",
				Paragraphs:   []string{"右侧展示真实 PNG 嵌入效果。"},
				Bullets:      []string{"支持等比缩放", "支持图注说明"},
				ImageBase64:  pngB64,
				ImageCaption: "图 1：测试嵌入图片",
				Notes:        "n14",
			},
			{
				Layout: "quote",
				Quote:  &PptxQuoteSpec{Text: "好的引擎让 AI 一键交付可上台演讲的演示稿。", Author: "魔丸团队", Role: "2026"},
				Notes:  "n15",
			},
			{
				Layout: "closing", Kicker: "DONE", Title: "感谢审阅", Subtitle: "16 页全功能覆盖完成",
				Bullets: []string{"6套主题", "12种版式", "0告警OOXML"},
				Notes:   "n16",
			},
		},
	}

	doc, err := eng.GenerateDocument(ctx, allInOneReq)
	require.NoError(t, err)
	assert.Equal(t, EnginePptxGenJS, doc.EngineUsed)
	assert.Equal(t, "AllFeatures_Master_16Pages.pptx", doc.Filename)
	assert.Equal(t, 16, doc.SlideCount)

	zr, err := zip.NewReader(bytes.NewReader(doc.Data), int64(len(doc.Data)))
	require.NoError(t, err)

	var slideXMLs, noteXMLs, chartXMLs, mediaFiles int
	foundLineChartValidPos := false
	for _, f := range zr.File {
		assert.False(t, strings.HasSuffix(f.Name, "/"), "ZIP must have zero folder entries: %s", f.Name)
		switch {
		case strings.HasPrefix(f.Name, "ppt/slides/slide") && strings.HasSuffix(f.Name, ".xml"):
			slideXMLs++
		case strings.HasPrefix(f.Name, "ppt/notesSlides/notesSlide") && strings.HasSuffix(f.Name, ".xml"):
			noteXMLs++
		case strings.HasPrefix(f.Name, "ppt/charts/chart") && strings.HasSuffix(f.Name, ".xml"):
			chartXMLs++
			rc, rErr := f.Open()
			require.NoError(t, rErr)
			raw, _ := io.ReadAll(rc)
			_ = rc.Close()
			if bytes.Contains(raw, []byte("<c:lineChart>")) {
				assert.NotContains(t, string(raw), `val="outEnd"`, "lineChart must never emit invalid outEnd dLblPos")
				assert.Contains(t, string(raw), `val="t"`)
				foundLineChartValidPos = true
			}
		case strings.HasPrefix(f.Name, "ppt/media/"):
			mediaFiles++
		}
	}
	assert.Equal(t, 16, slideXMLs)
	assert.Equal(t, 16, noteXMLs)
	assert.Equal(t, 5, chartXMLs)
	assert.GreaterOrEqual(t, mediaFiles, 1, "image-text slide must embed real PNG into ppt/media/")
	assert.True(t, foundLineChartValidPos, "must contain OOXML-valid lineChart with dLblPos=t")

	// Re-parse generated PPTX and verify slide count & closing bullets text survived
	parsed, err := eng.ParseDocument(ctx, doc.Filename, doc.Data, ParseOptions{})
	require.NoError(t, err)
	assert.Equal(t, 16, parsed.PageCount)
	assert.Contains(t, parsed.Text, "0告警OOXML")
	assert.Contains(t, parsed.Text, "感谢审阅")

	// Verify all 7 built-in design systems + custom hex override generate cleanly with 0 ZIP dir entries
	for _, preset := range []string{"minimal_light", "consulting_clean", "navy_teal", "dark_tech", "editorial_warm", "pitch_bold", "gov_red"} {
		thDoc, thErr := eng.GenerateDocument(ctx, GenerateDocRequest{
			Format:      "pptx",
			Title:       "Theme " + preset,
			ThemePreset: preset,
			Slides: []PptxSlideSpec{
				{Layout: "title", Title: "Theme " + preset, Subtitle: "<A & B>"},
				{Layout: "section", Kicker: "01 / FROM ACCESS TO GOVERNANCE", Title: "Long Kicker Section"},
				{Layout: "closing", Title: "Done", Subtitle: preset},
			},
		})
		require.NoError(t, thErr, "theme %s must succeed", preset)
		assert.Equal(t, 3, thDoc.SlideCount)
	}

	// Verify tolerant LLM JSON unmarshaling handles numeric cells, integer badges/steps, and string chart numbers
	looseJSON := `{
		"format":"pptx",
		"title":"Loose Payload",
		"slides":[
			{"layout":"cards-grid","title":"Cards","cards":[{"badge":1,"value":99.5,"title":"Stat","description":"ok"}]},
			{"layout":"timeline","title":"Steps","steps":[{"step":1,"date":2026,"title":"Launch","description":"go"}]},
			{"layout":"table","title":"Tbl","table":{"headers":["Scene","Cost"],"rows":[["QA",12.5],["Search",8]]}},
			{"layout":"chart","title":"Ch","chart":{"chart_type":"col","categories":[2025,2026],"series":[{"name":"Fee","values":["12.0","8.4%"]}]}},
			{"layout":"quote","quote":"Simple quote string"}
		]
	}`
	parsedReq, uErr := UnmarshalGenerateDocRequest(looseJSON)
	require.NoError(t, uErr)
	require.Len(t, parsedReq.Slides, 5)
	assert.Equal(t, "1", parsedReq.Slides[0].Cards[0].Badge)
	assert.Equal(t, "99.5", parsedReq.Slides[0].Cards[0].Value)
	assert.Equal(t, "1", parsedReq.Slides[1].Steps[0].Step)
	assert.Equal(t, "12.5", parsedReq.Slides[2].Table.Rows[0][1])
	assert.Equal(t, []float64{12, 8.4}, parsedReq.Slides[3].Chart.Series[0].Values)
	assert.Equal(t, "Simple quote string", parsedReq.Slides[4].Quote.Text)
}

func TestPptxDesignSystemsDistinctSkeletonsNativeThemeNewLayoutsAndHealthCheck(t *testing.T) {
	eng := NewHybridEngine(nil, nil)
	if !eng.PptxGen.Available() {
		t.Skip("PptxGenJS runtime not available")
	}
	ctx := context.Background()

	readZipEntry := func(data []byte, name string) string {
		zr, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
		require.NoError(t, err)
		for _, f := range zr.File {
			if f.Name == name {
				rc, err := f.Open()
				require.NoError(t, err)
				raw, _ := io.ReadAll(rc)
				_ = rc.Close()
				return string(raw)
			}
		}
		return ""
	}

	// 1. Verify all 7 design systems write distinct native ppt/theme/theme1.xml palettes & genuinely different slide skeletons
	expectedThemeNames := map[string]string{
		"minimal_light":    "Swiss Minimal",
		"consulting_clean": "Consulting Clean",
		"navy_teal":        "Executive Sandwich",
		"dark_tech":        "Dark Tech Bento",
		"editorial_warm":   "Editorial Warm",
		"pitch_bold":       "Pitch Bold",
		"gov_red":          "Government Formal",
	}
	slide3ByTheme := map[string]string{}
	slide1ByTheme := map[string]string{}
	for preset, themeName := range expectedThemeNames {
		doc, err := eng.GenerateDocument(ctx, GenerateDocRequest{
			Format:      "pptx",
			Title:       "城市咖啡与端侧智能观察",
			Subtitle:    "多设计体系对比样本",
			ThemePreset: preset,
			Slides: []PptxSlideSpec{
				{Layout: "title", Kicker: "REPORT 2026", Title: "城市咖啡与端侧智能观察", Subtitle: "测试不同视觉骨架", Notes: "封面备注"},
				{Layout: "section", Kicker: "01", Title: "核心观察", Subtitle: "结构性变化", Notes: "章节备注"},
				{
					Layout: "cards-grid",
					Title:  "三个关键观察",
					Cards: []PptxCardSpec{
						{Badge: "01", Tag: "能效", Value: "3.2x", Title: "能效跃升", Description: "单位功耗推理提升"},
						{Badge: "02", Tag: "架构", Value: "NPU", Title: "原语上芯", Description: "端侧硬件加速"},
						{Badge: "03", Tag: "场景", Value: "70%", Title: "消费主场", Description: "端云协同落地"},
					},
					Notes: "卡片备注",
				},
				{Layout: "bullets", Title: "行动建议", Bullets: []string{"坚持差异化设计", "控制每页字数", "补齐演讲备注"}, Notes: "要点备注"},
			},
		})
		require.NoError(t, err, "preset %s failed", preset)
		require.Equal(t, 4, doc.SlideCount)

		themeXML := readZipEntry(doc.Data, "ppt/theme/theme1.xml")
		assert.Contains(t, themeXML, `name="`+themeName+`"`, "preset %s must rewrite ppt/theme/theme1.xml name", preset)
		assert.NotContains(t, themeXML, `<a:clrScheme name="Office">`, "preset %s must replace stock Office theme", preset)

		slide1ByTheme[preset] = readZipEntry(doc.Data, "ppt/slides/slide1.xml")
		slide3ByTheme[preset] = readZipEntry(doc.Data, "ppt/slides/slide3.xml")
	}

	// Swiss Minimal cards-grid must use open borderless grid (zero roundRect card boxes, zero dot-matrix ellipses!)
	assert.NotContains(t, slide3ByTheme["minimal_light"], `prst="roundRect"`, "minimal_light open cards-grid should not draw boxed roundRect cards")
	assert.NotContains(t, slide3ByTheme["minimal_light"], `prst="ellipse"`, "minimal_light should have zero dot-matrix ellipses")
	// Editorial Warm must use serif heading font (SimSun) and centered magazine folio (—  03  —)
	assert.Contains(t, slide3ByTheme["editorial_warm"], `typeface="SimSun"`, "editorial_warm CJK deck must pair SimSun heading font")
	assert.Contains(t, slide3ByTheme["editorial_warm"], `—  03  —`, "editorial_warm must render magazine folio page numbers")
	// Government Formal must use SimHei heading and formal Chinese page count
	assert.Contains(t, slide3ByTheme["gov_red"], `typeface="SimHei"`, "gov_red CJK deck must use SimHei heading font")
	assert.Contains(t, slide3ByTheme["gov_red"], `第 3 页 / 共 4 页`, "gov_red must render formal Chinese page numbering")
	// Dark Tech Bento must render dark canvas 0B1120 with elevated dark tiles 131C31 (never bright white cards)
	assert.Contains(t, slide3ByTheme["dark_tech"], `val="0B1120"`)
	assert.Contains(t, slide3ByTheme["dark_tech"], `val="131C31"`)
	// Cover compositions differ cleanly across systems (e.g. gov_red ceremonial vs consulting_clean band vs pitch_bold split)
	assert.NotEqual(t, slide1ByTheme["minimal_light"], slide1ByTheme["gov_red"])
	assert.NotEqual(t, slide1ByTheme["navy_teal"], slide1ByTheme["editorial_warm"])

	// 2. Verify custom dark background_color on a light preset auto-adapts ink & card surfaces + rewrites theme1.xml
	customDarkDoc, err := eng.GenerateDocument(ctx, GenerateDocRequest{
		Format:          "pptx",
		Title:           "Custom Dark Adaptive Deck",
		ThemePreset:     "minimal_light",
		BackgroundColor: "0A0E14",
		PrimaryColor:    "3D7BFF",
		AccentColor:     "00E5FF",
		FontFace:        "Calibri",
		HeadingFont:     "Georgia",
		Slides: []PptxSlideSpec{
			{Layout: "title", Title: "Edge AI 2026", Subtitle: "Custom Dark Canvas", Notes: "n1"},
			{Layout: "bullets", Title: "Key Drivers", Bullets: []string{"Efficiency", "Unified Memory"}, Notes: "n2"},
		},
	})
	require.NoError(t, err)
	customThemeXML := readZipEntry(customDarkDoc.Data, "ppt/theme/theme1.xml")
	assert.Contains(t, customThemeXML, `<a:dk1><a:srgbClr val="0A0E14"/></a:dk1>`)
	assert.Contains(t, customThemeXML, `<a:accent1><a:srgbClr val="3D7BFF"/></a:accent1>`)
	assert.Contains(t, customThemeXML, `<a:accent2><a:srgbClr val="00E5FF"/></a:accent2>`)
	customSlide2 := readZipEntry(customDarkDoc.Data, "ppt/slides/slide2.xml")
	assert.Contains(t, customSlide2, `val="F8FAFC"`, "custom dark background must auto-switch ink to crisp light color")
	assert.Contains(t, customSlide2, `typeface="Georgia"`, "explicit heading_font must be applied")

	// 3. Verify all new layouts & image variants (cover image, agenda, section image, comparison VS, image-left, half-bleed image-right, full-bleed hero-image, split-bleed)
	pngB64 := "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="
	newLayoutsDoc, err := eng.GenerateDocument(ctx, GenerateDocRequest{
		Format:      "pptx",
		Title:       "多版式与视觉封面全测",
		ThemePreset: "editorial_warm",
		Slides: []PptxSlideSpec{
			{Layout: "title", Variant: "split-image", Kicker: "COVER", Title: "半出血视觉封面", Subtitle: "右侧大图", ImageBase64: pngB64, Notes: "n1"},
			{Layout: "agenda", Title: "目录与汇报脉络", Bullets: []string{"行业背景：端侧拐点", "架构对比：新旧范式", "视觉案例：多图排版", "落地路线：季度节奏"}, Notes: "n2"},
			{Layout: "section", Kicker: "01", Title: "带图章节页", Subtitle: "视觉呼吸感", ImageBase64: pngB64, Notes: "n3"},
			{
				Layout: "comparison",
				Title:  "新旧范式强对比",
				Columns: []PptxColumnSpec{
					{Title: "旧范式", Tag: "BEFORE", Items: []string{"单一模板", "缺视觉层次"}},
					{Title: "新范式", Tag: "AFTER", Highlight: true, Items: []string{"7套设计体系", "原生主题与多变体"}},
				},
				Notes: "n4",
			},
			{Layout: "image-left", Title: "左图右文版式", Bullets: []string{"视觉左置", "阅读流畅"}, ImageBase64: pngB64, ImageCaption: "图1 左侧配图", Notes: "n5"},
			{Layout: "image-right", Variant: "half-bleed", Title: "右侧半出血大图", Paragraphs: []string{"画面直抵画布边缘。"}, ImageBase64: pngB64, ImageCaption: "图2 半出血", Notes: "n6"},
			{Layout: "hero-image", Variant: "full-bleed", Title: "全幅主视觉展示", Subtitle: "底部深色蒙版图注", ImageBase64: pngB64, Notes: "n7"},
			{Layout: "split-bleed", Title: "50/50 对半满幅版式", Bullets: []string{"极简文字半区", "沉浸图片半区"}, ImageBase64: pngB64, Notes: "n8"},
		},
	})
	require.NoError(t, err)
	assert.Equal(t, 8, newLayoutsDoc.SlideCount)
	zr, err := zip.NewReader(bytes.NewReader(newLayoutsDoc.Data), int64(len(newLayoutsDoc.Data)))
	require.NoError(t, err)
	mediaCount := 0
	for _, f := range zr.File {
		if strings.HasPrefix(f.Name, "ppt/media/") {
			mediaCount++
		}
	}
	assert.Equal(t, 6, mediaCount, "all 6 image-bearing slides (cover, section, image-left, image-right, hero-image, split-bleed) must embed images")
	assert.Contains(t, readZipEntry(newLayoutsDoc.Data, "ppt/slides/slide4.xml"), ">VS<", "comparison layout must render centered VS badge")

	// 4. Verify camelCase & nested `theme` JSON alias unmarshaling
	nestedJSON := `{
		"format": "pptx",
		"title": "Nested Theme Test",
		"theme": {
			"designSystem": "editorial_warm",
			"primaryColor": "2F5D50",
			"accentColor": "C86D3B",
			"backgroundColor": "FAF6F0",
			"fontFace": "宋体",
			"headingFont": "SimSun",
			"footerText": "街头咖啡观察"
		},
		"slides": [
			{"layout": "image-left", "title": "玉林手冲", "imageAssetId": "ast_cafe_01", "imageCaption": "街巷视角"}
		]
	}`
	nestedReq, err := UnmarshalGenerateDocRequest(nestedJSON)
	require.NoError(t, err)
	assert.Equal(t, "editorial_warm", nestedReq.ThemePreset)
	assert.Equal(t, "2F5D50", nestedReq.PrimaryColor)
	assert.Equal(t, "C86D3B", nestedReq.AccentColor)
	assert.Equal(t, "宋体", nestedReq.FontFace)
	assert.Equal(t, "SimSun", nestedReq.HeadingFont)
	assert.Equal(t, "街头咖啡观察", nestedReq.FooterText)
	require.Len(t, nestedReq.Slides, 1)
	assert.Equal(t, "ast_cafe_01", nestedReq.Slides[0].ImageAssetID)
	assert.Equal(t, "街巷视角", nestedReq.Slides[0].ImageCaption)

	// 5. Verify zero-cost static health checker (clean deck vs defective deck)
	cleanHealth := EvaluatePptxHealth(GenerateDocRequest{
		Format:      "pptx",
		Title:       "健康检查通过样张",
		ThemePreset: "consulting_clean",
		Slides: []PptxSlideSpec{
			{Layout: "title", Title: "健康检查通过样张", Notes: "开场"},
			{Layout: "cards-grid", Title: "核心亮点", Cards: []PptxCardSpec{{Title: "亮点一", Description: "简洁有力"}}, Notes: "展开"},
			{Layout: "closing", Title: "谢谢", Notes: "结尾"},
		},
	})
	assert.Equal(t, "ok", cleanHealth.Status)
	assert.Equal(t, 0, cleanHealth.IssueCount)

	badHealth := EvaluatePptxHealth(GenerateDocRequest{
		Format:          "pptx",
		Title:           "问题检查样张",
		ThemePreset:     "minimal_light",
		BackgroundColor: "FFFFFF",
		PrimaryColor:    "F3F4F6", // low contrast against white
		Slides: []PptxSlideSpec{
			{Layout: "title", Title: "问题检查样张"},
			{Layout: "comparison", Title: "", Columns: []PptxColumnSpec{{Title: "A", Items: []string{"1"}}, {Title: "B", Items: []string{"2"}}}},
			{Layout: "bullets", Title: "含占位符", Bullets: []string{"此处填写具体内容", "正常条目"}},
			{Layout: "bullets", Title: "空内容页"},
			{Layout: "bullets", Title: "重复版式且超量", Bullets: []string{"1", "2", "3", "4", "5", "6", "7", "8"}},
		},
	})
	assert.Equal(t, "needs_review", badHealth.Status)
	codes := map[string]bool{}
	for _, it := range badHealth.Issues {
		codes[it.Code] = true
	}
	assert.True(t, codes["low_contrast"], "must flag low custom color contrast")
	assert.True(t, codes["missing_title"], "must flag missing title on slide 2")
	assert.True(t, codes["placeholder_text"], "must flag placeholder token")
	assert.True(t, codes["empty_slide"], "must flag empty content slide")
	assert.True(t, codes["monotonous_layout"], "must flag 3 consecutive bullets slides")
	assert.True(t, codes["text_overflow_risk"], "must flag >7 bullets density risk")
	assert.True(t, codes["missing_notes"], "must flag majority missing speaker notes")
}
