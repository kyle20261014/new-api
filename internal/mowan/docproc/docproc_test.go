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

	// 4. Offline master-template PPTX generation returns clear ErrSidecarRequired (never panics!)
	_, err = eng.GenerateDocument(ctx, GenerateDocRequest{
		Format: "pptx",
		Title:  "Master Deck",
		Slides: []PptxSlideSpec{{Title: "Slide 1"}},
	})
	require.Error(t, err)
	assert.ErrorIs(t, err, ErrSidecarRequired)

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
				Capabilities: []string{"pdf_parse", "docx_parse", "pptx_parse", "pptx_generate", "docx_generate"},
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

	// 3. Online PPTX generation succeeds
	pptxDoc, err := eng.GenerateDocument(ctx, GenerateDocRequest{
		Format: "pptx",
		Title:  "Investor Deck",
		Slides: []PptxSlideSpec{{Title: "Intro"}},
	})
	require.NoError(t, err)
	assert.Equal(t, EngineSidecar, pptxDoc.EngineUsed)
	assert.Equal(t, fakePPTX, pptxDoc.Data)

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

	// 3. Cover-only PPTX (nil Slides) AND Slide with nil TableSpec Headers/Rows
	var capturedPPTXs [][]byte
	srvPPTX := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		b, err := io.ReadAll(r.Body)
		require.NoError(t, err)
		capturedPPTXs = append(capturedPPTXs, b)
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write(fakeZip)
	}))
	defer srvPPTX.Close()
	cPPTX := NewSidecarClient(srvPPTX.URL, "", 5*time.Second)

	_, err = cPPTX.GeneratePPTX(ctx, GenerateDocRequest{
		Format: "pptx",
		Title:  "Cover Only Deck",
		Slides: nil,
	})
	require.NoError(t, err)
	_, err = cPPTX.GeneratePPTX(ctx, GenerateDocRequest{
		Format: "pptx",
		Title:  "Sparse Table Deck",
		Slides: []PptxSlideSpec{
			{
				Title: "Sparse Slide",
				Table: &TableSpec{Headers: nil, Rows: nil},
			},
		},
	})
	require.NoError(t, err)
	require.Len(t, capturedPPTXs, 2)

	var coverMap map[string]any
	require.NoError(t, json.Unmarshal(capturedPPTXs[0], &coverMap))
	assert.IsType(t, []any{}, coverMap["slides"], "slides must serialize as [] not null")
	assert.NotContains(t, string(capturedPPTXs[0]), `"slides":null`)
	assert.NotContains(t, string(capturedPPTXs[1]), `"headers":null`)
	assert.NotContains(t, string(capturedPPTXs[1]), `"rows":null`)

	// 4. FastAPI 422 validation array detail parsing (and string detail + fallback)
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
