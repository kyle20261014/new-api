package docproc

import (
	"archive/zip"
	"bytes"
	"compress/zlib"
	"context"
	"encoding/csv"
	"encoding/hex"
	"encoding/xml"
	"errors"
	"fmt"
	"io"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/QuantumNous/new-api/common"
	"github.com/xuri/excelize/v2"
)

const (
	maxZipDecompressedBytes = 32 * 1024 * 1024 // 32 MiB zip-bomb guard
	maxZipEntries           = 2000
	maxXlsxRowsPerSheet     = 50000
	maxXlsxCols             = 200
)

var (
	mdHeadingPattern   = regexp.MustCompile(`^(#{1,6})\s+(.+?)\s*#*$`)
	numHeadingPattern  = regexp.MustCompile(`^(第[一二三四五六七八九十百千万0-9]+[章节条款部分]|[0-9]+(?:\.[0-9]+){0,3}[\s、.]+)\s*(.+)$`)
	slidePathNumRegexp = regexp.MustCompile(`slide(\d+)\.xml$`)
	pdfStreamRegexp    = regexp.MustCompile(`(?s)stream\r?\n(.*?)\r?\n?endstream`)
	pdfTextObjRegexp   = regexp.MustCompile(`(?s)BT\b(.*?)\bET`)
)

// GoFallbackEngine provides native Go parsing and generation:
// - Streaming .xlsx read/write via github.com/xuri/excelize/v2
// - Pure-Go OOXML .docx / .pptx text, table, and heading outline extraction
// - Pure-Go minimal valid .docx and .txt/.md generation
// - Plain text / Markdown / CSV parsing with outline extraction
// - Basic pure-Go PDF text/stream extraction fallback when Sidecar is offline
type GoFallbackEngine struct{}

func NewGoFallbackEngine() *GoFallbackEngine {
	return &GoFallbackEngine{}
}

func FallbackCapabilities() []string {
	return []string{
		"xlsx_parse",
		"xlsx_generate",
		"docx_parse",
		"docx_generate_basic",
		"pptx_parse",
		"pdf_parse_basic",
		"csv_parse",
		"text_parse",
		"text_generate",
	}
}

func (g *GoFallbackEngine) ParseDocument(_ context.Context, filename string, data []byte, _ ParseOptions) (*ParsedDocument, error) {
	ext := strings.ToLower(filepath.Ext(filename))
	switch ext {
	case ".xlsx":
		return g.parseXLSX(filename, data)
	case ".docx":
		return g.parseDOCX(filename, data)
	case ".pptx":
		return g.parsePPTX(filename, data)
	case ".csv":
		return g.parseCSV(filename, data)
	case ".md", ".markdown":
		return g.parsePlainText(filename, data, "md")
	case ".txt":
		return g.parsePlainText(filename, data, "txt")
	case ".pdf":
		return g.parseBasicPDF(filename, data)
	default:
		return nil, msgf("Unsupported document format: %s", ext)
	}
}

func (g *GoFallbackEngine) GenerateDocument(_ context.Context, req GenerateDocRequest) (*GeneratedDocument, error) {
	format := strings.ToLower(strings.TrimSpace(req.Format))
	switch format {
	case "xlsx":
		data, err := g.generateXLSX(req)
		if err != nil {
			return nil, err
		}
		return &GeneratedDocument{
			Filename:   SafeFilename(req.Title, ".xlsx"),
			Format:     "xlsx",
			MimeType:   "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
			SizeBytes:  int64(len(data)),
			Data:       data,
			EngineUsed: EngineGoFallback,
		}, nil
	case "docx":
		if strings.TrimSpace(req.TemplateBase64) != "" {
			return nil, fmt.Errorf("%w: %s", ErrSidecarRequired, "DOCX template rendering requires the Python DocMedia Sidecar")
		}
		data, err := g.generateBasicDOCX(req)
		if err != nil {
			return nil, err
		}
		return &GeneratedDocument{
			Filename:   SafeFilename(req.Title, ".docx"),
			Format:     "docx",
			MimeType:   "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
			SizeBytes:  int64(len(data)),
			Data:       data,
			EngineUsed: EngineGoFallback,
		}, nil
	case "pptx":
		return nil, fmt.Errorf("%w: PPTX presentation generation uses the PptxGenJS worker (bun/node)", ErrPptxRendererUnavailable)
	case "txt", "md":
		data := g.generatePlainText(req, format)
		mime := "text/plain; charset=utf-8"
		ext := ".txt"
		if format == "md" {
			mime = "text/markdown; charset=utf-8"
			ext = ".md"
		}
		return &GeneratedDocument{
			Filename:   SafeFilename(req.Title, ext),
			Format:     format,
			MimeType:   mime,
			SizeBytes:  int64(len(data)),
			Data:       data,
			EngineUsed: EngineGoFallback,
		}, nil
	default:
		return nil, msgf("Unsupported document output format: %s", format)
	}
}

// ---------------------------------------------------------------------------
// Excel (.xlsx) via github.com/xuri/excelize/v2
// ---------------------------------------------------------------------------

func (g *GoFallbackEngine) parseXLSX(filename string, data []byte) (*ParsedDocument, error) {
	f, err := excelize.OpenReader(bytes.NewReader(data))
	if err != nil {
		return nil, msgf("Failed to open Excel workbook: %s", err.Error())
	}
	defer func() { _ = f.Close() }()

	sheets := f.GetSheetList()
	pages := make([]ParsedPage, 0, len(sheets))
	outline := make([]OutlineItem, 0, len(sheets)*2)
	tables := make([]TableData, 0, len(sheets))
	var fullParts []string

	for idx, sheetName := range sheets {
		pageNum := idx + 1
		outline = append(outline, OutlineItem{
			Level: 1,
			Title: sheetName,
			Page:  pageNum,
		})

		rowsIter, err := f.Rows(sheetName)
		if err != nil {
			continue
		}
		var rawRows [][]string
		maxCols := 0
		rowCount := 0
		for rowsIter.Next() {
			rowCount++
			if rowCount > maxXlsxRowsPerSheet {
				break
			}
			cols, colErr := rowsIter.Columns()
			if colErr != nil {
				break
			}
			if len(cols) > maxXlsxCols {
				cols = cols[:maxXlsxCols]
			}
			cleaned := make([]string, len(cols))
			hasVal := false
			for i, c := range cols {
				v := strings.TrimSpace(c)
				cleaned[i] = v
				if v != "" {
					hasVal = true
				}
			}
			if !hasVal {
				continue
			}
			if len(cleaned) > maxCols {
				maxCols = len(cleaned)
			}
			rawRows = append(rawRows, cleaned)
		}
		_ = rowsIter.Close()

		var lines []string
		lines = append(lines, fmt.Sprintf("[Sheet: %s]", sheetName))
		blocks := []TextBlock{{Text: sheetName, IsHeading: true}}

		if len(rawRows) > 0 && maxCols > 0 {
			normRows := make([][]string, len(rawRows))
			for i, r := range rawRows {
				norm := make([]string, maxCols)
				copy(norm, r)
				normRows[i] = norm
				lines = append(lines, strings.Join(norm, "\t"))
			}
			headers := normRows[0]
			body := normRows[1:]
			tables = append(tables, TableData{
				ID:        fmt.Sprintf("tbl_%d", len(tables)+1),
				PageStart: pageNum,
				PageEnd:   pageNum,
				Headers:   headers,
				Rows:      body,
				Stitched:  false,
			})
			nonEmptyHeaders := make([]string, 0, len(headers))
			for _, h := range headers {
				if h != "" {
					nonEmptyHeaders = append(nonEmptyHeaders, h)
				}
			}
			if len(nonEmptyHeaders) > 0 {
				summary := strings.Join(nonEmptyHeaders, " | ")
				if utf8.RuneCountInString(summary) > 120 {
					summary = string([]rune(summary)[:120])
				}
				outline = append(outline, OutlineItem{
					Level: 2,
					Title: summary,
					Page:  pageNum,
				})
			}
			blocks = append(blocks, TextBlock{Text: strings.Join(lines[1:], "\n"), IsHeading: false})
		}

		sheetText := strings.Join(lines, "\n")
		fullParts = append(fullParts, sheetText)
		pages = append(pages, ParsedPage{
			PageNumber: pageNum,
			Text:       sheetText,
			Blocks:     blocks,
			CharCount:  nonSpaceRuneCount(sheetText),
			ImageCount: 0,
			IsScanned:  false,
		})
	}

	return &ParsedDocument{
		Filename:     filename,
		Format:       "xlsx",
		PageCount:    len(pages),
		Text:         strings.Join(fullParts, "\n\n"),
		Pages:        pages,
		Outline:      outline,
		Tables:       tables,
		ScannedPages: []int{},
		EngineUsed:   EngineGoFallback,
		Metadata: map[string]any{
			"sheet_count": len(sheets),
			"sheets":      sheets,
		},
	}, nil
}

func (g *GoFallbackEngine) generateXLSX(req GenerateDocRequest) ([]byte, error) {
	sheets := req.Sheets
	if len(sheets) == 0 {
		// Derive sheets from sections tables or plain text so generic specs work cleanly
		for i, sec := range req.Sections {
			if sec.Table != nil && (len(sec.Table.Headers) > 0 || len(sec.Table.Rows) > 0) {
				name := strings.TrimSpace(sec.Heading)
				if name == "" {
					name = fmt.Sprintf("Sheet%d", i+1)
				}
				sheets = append(sheets, SpreadsheetSheetSpec{
					Name:    name,
					Headers: sec.Table.Headers,
					Rows:    sec.Table.Rows,
				})
			}
		}
		if len(sheets) == 0 {
			rows := [][]string{}
			if strings.TrimSpace(req.PlainText) != "" {
				for _, line := range strings.Split(req.PlainText, "\n") {
					if trimmed := strings.TrimSpace(line); trimmed != "" {
						rows = append(rows, []string{trimmed})
					}
				}
			}
			for _, sec := range req.Sections {
				if sec.Heading != "" {
					rows = append(rows, []string{sec.Heading})
				}
				for _, p := range sec.Paragraphs {
					rows = append(rows, []string{p})
				}
			}
			sheets = append(sheets, SpreadsheetSheetSpec{
				Name:    "Sheet1",
				Headers: []string{defaultStr(req.Title, "Content")},
				Rows:    rows,
			})
		}
	}

	f := excelize.NewFile()
	defer func() { _ = f.Close() }()

	headerStyle, err := f.NewStyle(&excelize.Style{
		Font: &excelize.Font{
			Bold:  true,
			Color: "#FFFFFF",
			Size:  11,
		},
		Fill: excelize.Fill{
			Type:    "pattern",
			Color:   []string{"#1E3A5F"},
			Pattern: 1,
		},
		Alignment: &excelize.Alignment{
			Horizontal: "left",
			Vertical:   "center",
		},
	})
	if err != nil {
		return nil, fmt.Errorf("create xlsx header style: %w", err)
	}

	usedNames := map[string]int{}
	defaultSheet := f.GetSheetName(0)
	reusedDefault := false

	for idx, spec := range sheets {
		sheetName := sanitizeExcelSheetName(spec.Name, idx+1, usedNames)
		if !reusedDefault && idx == 0 {
			if sheetName != defaultSheet {
				_ = f.SetSheetName(defaultSheet, sheetName)
			}
			reusedDefault = true
		} else {
			if _, err := f.NewSheet(sheetName); err != nil {
				return nil, fmt.Errorf("create sheet %s: %w", sheetName, err)
			}
		}

		colWidths := map[int]int{}
		rowIdx := 1

		if len(spec.Headers) > 0 {
			for cIdx, hdr := range spec.Headers {
				cell, _ := excelize.CoordinatesToCellName(cIdx+1, rowIdx)
				_ = f.SetCellValue(sheetName, cell, hdr)
				_ = f.SetCellStyle(sheetName, cell, cell, headerStyle)
				if w := displayWidth(hdr); w > colWidths[cIdx+1] {
					colWidths[cIdx+1] = w
				}
			}
			_ = f.SetRowHeight(sheetName, rowIdx, 22)
			rowIdx++
		}

		for _, rowVals := range spec.Rows {
			for cIdx, val := range rowVals {
				cell, _ := excelize.CoordinatesToCellName(cIdx+1, rowIdx)
				setXLSXCell(f, sheetName, cell, val)
				if w := displayWidth(val); w > colWidths[cIdx+1] {
					colWidths[cIdx+1] = w
				}
			}
			rowIdx++
		}

		for colNum, width := range colWidths {
			colName, err := excelize.ColumnNumberToName(colNum)
			if err != nil {
				continue
			}
			clamped := float64(min(max(width+4, 12), 48))
			_ = f.SetColWidth(sheetName, colName, colName, clamped)
		}
	}

	buf, err := f.WriteToBuffer()
	if err != nil {
		return nil, fmt.Errorf("serialize xlsx workbook: %w", err)
	}
	return buf.Bytes(), nil
}

// setXLSXCell writes a spreadsheet cell: "=..." becomes a live formula, plain numbers become
// numeric cells, and identifier-like values (leading zeros such as "007", or more than 15
// significant digits that Excel cannot hold exactly) stay as text.
func setXLSXCell(f *excelize.File, sheet, cell, raw string) {
	val := strings.TrimSpace(raw)
	if len(val) > 1 && val[0] == '=' {
		if err := f.SetCellFormula(sheet, cell, val[1:]); err == nil {
			return
		}
	}
	if isXLSXNumericLiteral(val) {
		if num, err := strconv.ParseFloat(val, 64); err == nil {
			_ = f.SetCellValue(sheet, cell, num)
			return
		}
	}
	_ = f.SetCellValue(sheet, cell, raw)
}

func isXLSXNumericLiteral(val string) bool {
	digits := strings.TrimPrefix(val, "-")
	if len(digits) > 1 && digits[0] == '0' && digits[1] != '.' {
		return false
	}
	significant, dots := 0, 0
	for _, r := range digits {
		switch {
		case r >= '0' && r <= '9':
			significant++
		case r == '.':
			dots++
		default:
			return false
		}
	}
	return significant > 0 && significant <= 15 && dots <= 1
}

func sanitizeExcelSheetName(raw string, index int, used map[string]int) string {
	cleaned := strings.NewReplacer(":", "_", "\\", "_", "/", "_", "?", "_", "*", "_", "[", "_", "]", "_").Replace(strings.TrimSpace(raw))
	if cleaned == "" {
		cleaned = fmt.Sprintf("Sheet%d", index)
	}
	runes := []rune(cleaned)
	if len(runes) > 31 {
		cleaned = string(runes[:31])
	}
	base := cleaned
	if count, exists := used[strings.ToLower(cleaned)]; exists {
		count++
		used[strings.ToLower(base)] = count
		suffix := fmt.Sprintf("_%d", count)
		r := []rune(base)
		if len(r)+len(suffix) > 31 {
			r = r[:31-len(suffix)]
		}
		cleaned = string(r) + suffix
	} else {
		used[strings.ToLower(base)] = 1
	}
	return cleaned
}

func displayWidth(s string) int {
	w := 0
	for _, r := range s {
		if r > 0x7F {
			w += 2
		} else {
			w++
		}
	}
	return w
}

// ---------------------------------------------------------------------------
// Pure-Go OOXML (.docx & .pptx) Parser + Basic .docx Generator
// ---------------------------------------------------------------------------

func readZipFileLimited(zf *zip.File, budget *int64) ([]byte, error) {
	rc, err := zf.Open()
	if err != nil {
		return nil, err
	}
	defer rc.Close()

	if *budget <= 0 {
		return nil, common.NewMessage("Archive exceeds safe decompression limit")
	}
	data, err := io.ReadAll(io.LimitReader(rc, *budget+1))
	if err != nil {
		return nil, err
	}
	if int64(len(data)) > *budget {
		return nil, common.NewMessage("Archive exceeds safe decompression limit")
	}
	*budget -= int64(len(data))
	return data, nil
}

func (g *GoFallbackEngine) parseDOCX(filename string, data []byte) (*ParsedDocument, error) {
	zr, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		return nil, common.NewMessage("Invalid DOCX archive")
	}
	if len(zr.File) > maxZipEntries {
		return nil, common.NewMessage("DOCX archive contains too many entries")
	}

	budget := int64(maxZipDecompressedBytes)
	var docXML []byte
	for _, f := range zr.File {
		if f.Name == "word/document.xml" {
			docXML, err = readZipFileLimited(f, &budget)
			if err != nil {
				return nil, err
			}
			break
		}
	}
	if len(docXML) == 0 {
		return nil, common.NewMessage("DOCX missing word/document.xml")
	}

	dec := xml.NewDecoder(bytes.NewReader(docXML))
	var (
		lines      []string
		blocks     []TextBlock
		outline    []OutlineItem
		tables     []TableData
		inTable    bool
		inRow      bool
		inCell     bool
		inPara     bool
		paraStyle  string
		paraBuf    strings.Builder
		cellBuf    strings.Builder
		currRow    []string
		currTbl    [][]string
		inTextNode bool
	)

	for {
		tok, err := dec.Token()
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			return nil, common.NewMessage("Malformed DOCX XML content")
		}
		switch el := tok.(type) {
		case xml.StartElement:
			switch el.Name.Local {
			case "tbl":
				inTable = true
				currTbl = nil
			case "tr":
				if inTable {
					inRow = true
					currRow = nil
				}
			case "tc":
				if inRow {
					inCell = true
					cellBuf.Reset()
				}
			case "p":
				inPara = true
				paraStyle = ""
				paraBuf.Reset()
			case "pStyle":
				if inPara {
					for _, a := range el.Attr {
						if a.Name.Local == "val" {
							paraStyle = a.Value
						}
					}
				}
			case "t":
				inTextNode = true
			case "tab":
				if inCell {
					cellBuf.WriteString(" ")
				} else if inPara {
					paraBuf.WriteString("\t")
				}
			case "br":
				if inCell {
					cellBuf.WriteString(" ")
				} else if inPara {
					paraBuf.WriteString("\n")
				}
			}
		case xml.CharData:
			if inTextNode {
				if inCell {
					cellBuf.Write(el)
				} else if inPara {
					paraBuf.Write(el)
				}
			}
		case xml.EndElement:
			switch el.Name.Local {
			case "t":
				inTextNode = false
			case "p":
				if inCell && cellBuf.Len() > 0 {
					cellBuf.WriteString(" ")
				} else if !inTable {
					text := strings.TrimSpace(paraBuf.String())
					if text != "" {
						lvl := parseDocxHeadingLevel(paraStyle)
						isHeading := lvl > 0
						if isHeading {
							outline = append(outline, OutlineItem{Level: lvl, Title: text, Page: 1})
						}
						blocks = append(blocks, TextBlock{Text: text, IsHeading: isHeading})
						lines = append(lines, text)
					}
				}
				inPara = false
			case "tc":
				if inRow {
					currRow = append(currRow, collapseSpaces(cellBuf.String()))
					inCell = false
				}
			case "tr":
				if inTable {
					if rowHasContent(currRow) {
						currTbl = append(currTbl, currRow)
					}
					inRow = false
				}
			case "tbl":
				if inTable && len(currTbl) > 0 {
					norm := normalizeTableMatrix(currTbl)
					tables = append(tables, TableData{
						ID:        fmt.Sprintf("tbl_%d", len(tables)+1),
						PageStart: 1,
						PageEnd:   1,
						Headers:   norm[0],
						Rows:      norm[1:],
						Stitched:  false,
					})
					for _, r := range norm {
						lines = append(lines, strings.Join(r, "\t"))
					}
				}
				inTable = false
			}
		}
	}

	fullText := strings.Join(lines, "\n")
	page := ParsedPage{
		PageNumber: 1,
		Text:       fullText,
		Blocks:     blocks,
		CharCount:  nonSpaceRuneCount(fullText),
		ImageCount: 0,
		IsScanned:  false,
	}
	return &ParsedDocument{
		Filename:     filename,
		Format:       "docx",
		PageCount:    1,
		Text:         fullText,
		Pages:        []ParsedPage{page},
		Outline:      outline,
		Tables:       tables,
		ScannedPages: []int{},
		EngineUsed:   EngineGoFallback,
		Metadata:     map[string]any{},
	}, nil
}

func parseDocxHeadingLevel(style string) int {
	lower := strings.ToLower(strings.TrimSpace(style))
	if lower == "title" {
		return 1
	}
	if strings.HasPrefix(lower, "heading") || strings.HasPrefix(lower, "标题") {
		digits := strings.TrimFunc(lower, func(r rune) bool { return !unicode.IsDigit(r) })
		if n, err := strconv.Atoi(digits); err == nil && n >= 1 {
			return min(n, 6)
		}
		return 1
	}
	return 0
}

func (g *GoFallbackEngine) generateBasicDOCX(req GenerateDocRequest) ([]byte, error) {
	var bodyXML strings.Builder
	writePara := func(text string, style string, bold bool) {
		bodyXML.WriteString("<w:p>")
		if style != "" {
			bodyXML.WriteString(`<w:pPr><w:pStyle w:val="`)
			bodyXML.WriteString(xmlEscape(style))
			bodyXML.WriteString(`"/></w:pPr>`)
		}
		bodyXML.WriteString("<w:r>")
		if bold {
			bodyXML.WriteString("<w:rPr><w:b/></w:rPr>")
		}
		bodyXML.WriteString(`<w:t xml:space="preserve">`)
		bodyXML.WriteString(xmlEscape(text))
		bodyXML.WriteString("</w:t></w:r></w:p>")
	}

	if title := strings.TrimSpace(req.Title); title != "" {
		writePara(title, "Title", true)
	}
	if sub := strings.TrimSpace(req.Subtitle); sub != "" {
		writePara(sub, "", false)
	}
	if plain := strings.TrimSpace(req.PlainText); plain != "" {
		for _, line := range strings.Split(plain, "\n") {
			if trimmed := strings.TrimSpace(line); trimmed != "" {
				writePara(trimmed, "", false)
			}
		}
	}
	for _, sec := range req.Sections {
		if h := strings.TrimSpace(sec.Heading); h != "" {
			lvl := max(1, min(sec.Level, 4))
			writePara(h, fmt.Sprintf("Heading%d", lvl), true)
		}
		for _, p := range sec.Paragraphs {
			writePara(p, "", false)
		}
		for _, b := range sec.Bullets {
			writePara("• "+b, "", false)
		}
		if sec.Table != nil && (len(sec.Table.Headers) > 0 || len(sec.Table.Rows) > 0) {
			bodyXML.WriteString("<w:tbl>")
			if len(sec.Table.Headers) > 0 {
				bodyXML.WriteString("<w:tr>")
				for _, h := range sec.Table.Headers {
					bodyXML.WriteString("<w:tc>")
					writePara(h, "", true)
					bodyXML.WriteString("</w:tc>")
				}
				bodyXML.WriteString("</w:tr>")
			}
			for _, r := range sec.Table.Rows {
				bodyXML.WriteString("<w:tr>")
				for _, c := range r {
					bodyXML.WriteString("<w:tc>")
					writePara(c, "", false)
					bodyXML.WriteString("</w:tc>")
				}
				bodyXML.WriteString("</w:tr>")
			}
			bodyXML.WriteString("</w:tbl>")
		}
	}

	docXML := `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
		`<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>` +
		bodyXML.String() +
		`<w:sectPr/></w:body></w:document>`

	contentTypesXML := `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
		`<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
		`<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
		`<Default Extension="xml" ContentType="application/xml"/>` +
		`<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>` +
		`<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>` +
		`</Types>`

	relsXML := `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
		`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
		`<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>` +
		`</Relationships>`

	docRelsXML := `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
		`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
		`<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
		`</Relationships>`

	stylesXML := `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
		`<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">` +
		`<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:rPr><w:b/><w:sz w:val="40"/></w:rPr></w:style>` +
		`<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:rPr><w:b/><w:sz w:val="32"/></w:rPr></w:style>` +
		`<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:rPr><w:b/><w:sz w:val="28"/></w:rPr></w:style>` +
		`<w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/><w:rPr><w:b/><w:sz w:val="24"/></w:rPr></w:style>` +
		`<w:style w:type="paragraph" w:styleId="Heading4"><w:name w:val="heading 4"/><w:rPr><w:b/><w:sz w:val="22"/></w:rPr></w:style>` +
		`</w:styles>`

	var out bytes.Buffer
	zw := zip.NewWriter(&out)
	files := []struct {
		name string
		body string
	}{
		{"[Content_Types].xml", contentTypesXML},
		{"_rels/.rels", relsXML},
		{"word/document.xml", docXML},
		{"word/_rels/document.xml.rels", docRelsXML},
		{"word/styles.xml", stylesXML},
	}
	for _, f := range files {
		w, err := zw.Create(f.name)
		if err != nil {
			return nil, err
		}
		if _, err := io.WriteString(w, f.body); err != nil {
			return nil, err
		}
	}
	if err := zw.Close(); err != nil {
		return nil, err
	}
	return out.Bytes(), nil
}

func (g *GoFallbackEngine) parsePPTX(filename string, data []byte) (*ParsedDocument, error) {
	zr, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		return nil, common.NewMessage("Invalid PPTX archive")
	}
	if len(zr.File) > maxZipEntries {
		return nil, common.NewMessage("PPTX archive contains too many entries")
	}

	type slideEntry struct {
		num  int
		file *zip.File
	}
	var slides []slideEntry
	for _, f := range zr.File {
		if strings.HasPrefix(f.Name, "ppt/slides/slide") && strings.HasSuffix(f.Name, ".xml") {
			m := slidePathNumRegexp.FindStringSubmatch(f.Name)
			if len(m) == 2 {
				n, _ := strconv.Atoi(m[1])
				slides = append(slides, slideEntry{num: n, file: f})
			}
		}
	}
	sort.Slice(slides, func(i, j int) bool { return slides[i].num < slides[j].num })

	budget := int64(maxZipDecompressedBytes)
	pages := make([]ParsedPage, 0, len(slides))
	outline := make([]OutlineItem, 0, len(slides))
	var tables []TableData
	var allParts []string

	for idx, entry := range slides {
		slideNum := idx + 1
		raw, err := readZipFileLimited(entry.file, &budget)
		if err != nil {
			return nil, err
		}
		slideTitle, blocks, slideTables, slideLines := parsePPTXSlideXML(raw, slideNum, len(tables))
		if slideTitle != "" {
			outline = append(outline, OutlineItem{Level: 1, Title: slideTitle, Page: slideNum})
		}
		tables = append(tables, slideTables...)
		slideText := strings.Join(slideLines, "\n")
		allParts = append(allParts, fmt.Sprintf("--- Slide %d ---\n%s", slideNum, slideText))
		pages = append(pages, ParsedPage{
			PageNumber: slideNum,
			Text:       slideText,
			Blocks:     blocks,
			CharCount:  nonSpaceRuneCount(slideText),
			ImageCount: 0,
			IsScanned:  false,
		})
	}

	return &ParsedDocument{
		Filename:     filename,
		Format:       "pptx",
		PageCount:    len(pages),
		Text:         strings.Join(allParts, "\n\n"),
		Pages:        pages,
		Outline:      outline,
		Tables:       tables,
		ScannedPages: []int{},
		EngineUsed:   EngineGoFallback,
		Metadata: map[string]any{
			"slide_count": len(pages),
		},
	}, nil
}

func parsePPTXSlideXML(raw []byte, slideNum int, tableOffset int) (string, []TextBlock, []TableData, []string) {
	dec := xml.NewDecoder(bytes.NewReader(raw))
	var (
		title      string
		blocks     []TextBlock
		tables     []TableData
		lines      []string
		inSp       bool
		isTitleSp  bool
		inTbl      bool
		inRow      bool
		inCell     bool
		inText     bool
		spBuf      strings.Builder
		cellBuf    strings.Builder
		currRow    []string
		currMatrix [][]string
	)
	for {
		tok, err := dec.Token()
		if err != nil {
			break
		}
		switch el := tok.(type) {
		case xml.StartElement:
			switch el.Name.Local {
			case "sp":
				inSp = true
				isTitleSp = false
				spBuf.Reset()
			case "ph":
				if inSp {
					for _, a := range el.Attr {
						if a.Name.Local == "type" && (a.Value == "title" || a.Value == "ctrTitle") {
							isTitleSp = true
						}
					}
				}
			case "tbl":
				inTbl = true
				currMatrix = nil
			case "tr":
				if inTbl {
					inRow = true
					currRow = nil
				}
			case "tc":
				if inRow {
					inCell = true
					cellBuf.Reset()
				}
			case "t":
				inText = true
			case "p":
				if inSp && spBuf.Len() > 0 {
					spBuf.WriteString("\n")
				}
			}
		case xml.CharData:
			if inText {
				if inCell {
					cellBuf.Write(el)
				} else if inSp {
					spBuf.Write(el)
				}
			}
		case xml.EndElement:
			switch el.Name.Local {
			case "t":
				inText = false
			case "sp":
				txt := strings.TrimSpace(spBuf.String())
				if txt != "" {
					if isTitleSp && title == "" {
						title = strings.Split(txt, "\n")[0]
					}
					blocks = append(blocks, TextBlock{Text: txt, IsHeading: isTitleSp})
					lines = append(lines, txt)
				}
				inSp = false
			case "tc":
				if inRow {
					currRow = append(currRow, collapseSpaces(cellBuf.String()))
					inCell = false
				}
			case "tr":
				if inTbl {
					if rowHasContent(currRow) {
						currMatrix = append(currMatrix, currRow)
					}
					inRow = false
				}
			case "tbl":
				if inTbl && len(currMatrix) > 0 {
					norm := normalizeTableMatrix(currMatrix)
					tables = append(tables, TableData{
						ID:        fmt.Sprintf("tbl_%d", tableOffset+len(tables)+1),
						PageStart: slideNum,
						PageEnd:   slideNum,
						Headers:   norm[0],
						Rows:      norm[1:],
						Stitched:  false,
					})
					for _, r := range norm {
						lines = append(lines, strings.Join(r, "\t"))
					}
				}
				inTbl = false
			}
		}
	}
	if title == "" && len(lines) > 0 {
		first := strings.TrimSpace(strings.Split(lines[0], "\n")[0])
		if utf8.RuneCountInString(first) <= 100 {
			title = first
		}
	}
	return title, blocks, tables, lines
}

// ---------------------------------------------------------------------------
// CSV, Plain Text, Markdown, and Basic Pure-Go PDF Fallback
// ---------------------------------------------------------------------------

func (g *GoFallbackEngine) parseCSV(filename string, data []byte) (*ParsedDocument, error) {
	cleaned := bytes.TrimPrefix(data, []byte{0xEF, 0xBB, 0xBF})
	reader := csv.NewReader(bytes.NewReader(cleaned))
	reader.FieldsPerRecord = -1
	rows, err := reader.ReadAll()
	if err != nil {
		return nil, msgf("Failed to parse CSV document: %s", err.Error())
	}

	var nonEmpty [][]string
	for _, r := range rows {
		if rowHasContent(r) {
			nonEmpty = append(nonEmpty, r)
		}
	}
	var tables []TableData
	var outline []OutlineItem
	if len(nonEmpty) > 0 {
		norm := normalizeTableMatrix(nonEmpty)
		tables = append(tables, TableData{
			ID:        "tbl_1",
			PageStart: 1,
			PageEnd:   1,
			Headers:   norm[0],
			Rows:      norm[1:],
			Stitched:  false,
		})
		outline = append(outline, OutlineItem{
			Level: 1,
			Title: strings.Join(norm[0], " | "),
			Page:  1,
		})
	}
	text := strings.TrimSpace(string(cleaned))
	page := ParsedPage{
		PageNumber: 1,
		Text:       text,
		Blocks:     []TextBlock{{Text: text}},
		CharCount:  nonSpaceRuneCount(text),
	}
	return &ParsedDocument{
		Filename:     filename,
		Format:       "csv",
		PageCount:    1,
		Text:         text,
		Pages:        []ParsedPage{page},
		Outline:      outline,
		Tables:       tables,
		ScannedPages: []int{},
		EngineUsed:   EngineGoFallback,
		Metadata:     map[string]any{"row_count": max(0, len(nonEmpty)-1)},
	}, nil
}

func (g *GoFallbackEngine) parsePlainText(filename string, data []byte, fmtName string) (*ParsedDocument, error) {
	cleaned := bytes.TrimPrefix(data, []byte{0xEF, 0xBB, 0xBF})
	text := strings.TrimSpace(string(cleaned))
	var outline []OutlineItem
	var blocks []TextBlock

	for _, rawLine := range strings.Split(text, "\n") {
		line := strings.TrimSpace(rawLine)
		if line == "" {
			continue
		}
		if m := mdHeadingPattern.FindStringSubmatch(line); len(m) == 3 {
			lvl := len(m[1])
			title := strings.TrimSpace(m[2])
			outline = append(outline, OutlineItem{Level: lvl, Title: title, Page: 1})
			blocks = append(blocks, TextBlock{Text: title, IsHeading: true})
			continue
		}
		if utf8.RuneCountInString(line) <= 80 && numHeadingPattern.MatchString(line) {
			outline = append(outline, OutlineItem{Level: 1, Title: line, Page: 1})
			blocks = append(blocks, TextBlock{Text: line, IsHeading: true})
			continue
		}
		blocks = append(blocks, TextBlock{Text: line, IsHeading: false})
	}

	page := ParsedPage{
		PageNumber: 1,
		Text:       text,
		Blocks:     blocks,
		CharCount:  nonSpaceRuneCount(text),
	}
	return &ParsedDocument{
		Filename:     filename,
		Format:       fmtName,
		PageCount:    1,
		Text:         text,
		Pages:        []ParsedPage{page},
		Outline:      outline,
		Tables:       []TableData{},
		ScannedPages: []int{},
		EngineUsed:   EngineGoFallback,
		Metadata:     map[string]any{},
	}, nil
}

// parseBasicPDF provides a safe pure-Go text extraction fallback for simple/unencrypted PDFs
// when the Python DocMedia Sidecar is offline.
func (g *GoFallbackEngine) parseBasicPDF(filename string, data []byte) (*ParsedDocument, error) {
	if !bytes.HasPrefix(data, []byte("%PDF-")) {
		return nil, common.NewMessage("Invalid PDF file signature")
	}

	matches := pdfStreamRegexp.FindAllSubmatch(data, -1)
	var extractedLines []string
	var budget int64 = maxZipDecompressedBytes

	for _, m := range matches {
		if len(m) < 2 {
			continue
		}
		rawStream := m[1]
		content := rawStream
		if zr, err := zlib.NewReader(bytes.NewReader(rawStream)); err == nil {
			inflated, readErr := io.ReadAll(io.LimitReader(zr, min(budget, 4*1024*1024)))
			_ = zr.Close()
			if readErr == nil && len(inflated) > 0 {
				content = inflated
				budget -= int64(len(inflated))
			}
		}
		for _, line := range extractPDFTextOperators(content) {
			trimmed := strings.TrimSpace(line)
			if trimmed != "" {
				extractedLines = append(extractedLines, trimmed)
			}
		}
	}

	// Also check uncompressed top-level BT..ET blocks if any
	if len(extractedLines) == 0 {
		for _, line := range extractPDFTextOperators(data) {
			if trimmed := strings.TrimSpace(line); trimmed != "" {
				extractedLines = append(extractedLines, trimmed)
			}
		}
	}

	text := strings.Join(extractedLines, "\n")
	charCount := nonSpaceRuneCount(text)
	hasImages := bytes.Contains(data, []byte("/Subtype /Image")) || bytes.Contains(data, []byte("/Subtype/Image"))
	isScanned := hasImages && charCount < 30
	scannedPages := []int{}
	if isScanned {
		scannedPages = append(scannedPages, 1)
	}

	var outline []OutlineItem
	var blocks []TextBlock
	for _, line := range extractedLines {
		isHeading := utf8.RuneCountInString(line) <= 80 && numHeadingPattern.MatchString(line)
		if isHeading {
			outline = append(outline, OutlineItem{Level: 1, Title: line, Page: 1})
		}
		blocks = append(blocks, TextBlock{Text: line, IsHeading: isHeading})
	}

	page := ParsedPage{
		PageNumber: 1,
		Text:       text,
		Blocks:     blocks,
		CharCount:  charCount,
		ImageCount: boolToInt(hasImages),
		IsScanned:  isScanned,
	}
	return &ParsedDocument{
		Filename:     filename,
		Format:       "pdf",
		PageCount:    1,
		Text:         text,
		Pages:        []ParsedPage{page},
		Outline:      outline,
		Tables:       []TableData{},
		ScannedPages: scannedPages,
		EngineUsed:   EngineGoFallback,
		Metadata: map[string]any{
			"fallback_notice": "Parsed with pure-Go basic PDF fallback (Python Sidecar offline)",
		},
	}, nil
}

func extractPDFTextOperators(content []byte) []string {
	objs := pdfTextObjRegexp.FindAllSubmatch(content, -1)
	var lines []string
	for _, obj := range objs {
		if len(obj) < 2 {
			continue
		}
		block := obj[1]
		var sb strings.Builder
		i := 0
		for i < len(block) {
			switch block[i] {
			case '(':
				str, next := parsePDFLiteralString(block, i)
				sb.WriteString(str)
				i = next
			case '<':
				if i+1 < len(block) && block[i+1] != '<' {
					str, next := parsePDFHexString(block, i)
					sb.WriteString(str)
					i = next
				} else {
					i++
				}
			default:
				i++
			}
		}
		if s := collapseSpaces(sb.String()); s != "" {
			lines = append(lines, s)
		}
	}
	return lines
}

func parsePDFLiteralString(buf []byte, start int) (string, int) {
	var out bytes.Buffer
	depth := 0
	i := start
	for i < len(buf) {
		ch := buf[i]
		if ch == '\\' && i+1 < len(buf) {
			i++
			switch buf[i] {
			case 'n':
				out.WriteByte('\n')
			case 'r':
				out.WriteByte('\r')
			case 't':
				out.WriteByte('\t')
			case '(', ')', '\\':
				out.WriteByte(buf[i])
			default:
				out.WriteByte(buf[i])
			}
			i++
			continue
		}
		if ch == '(' {
			if depth > 0 {
				out.WriteByte(ch)
			}
			depth++
			i++
			continue
		}
		if ch == ')' {
			depth--
			i++
			if depth <= 0 {
				break
			}
			out.WriteByte(ch)
			continue
		}
		if depth > 0 {
			out.WriteByte(ch)
		}
		i++
	}
	return sanitizePrintableUTF8(out.String()), i
}

func parsePDFHexString(buf []byte, start int) (string, int) {
	end := bytes.IndexByte(buf[start+1:], '>')
	if end < 0 {
		return "", len(buf)
	}
	hexBytes := bytes.Map(func(r rune) rune {
		if unicode.IsSpace(r) {
			return -1
		}
		return r
	}, buf[start+1:start+1+end])
	if len(hexBytes)%2 == 1 {
		hexBytes = append(hexBytes, '0')
	}
	decoded, err := hex.DecodeString(string(hexBytes))
	if err != nil {
		return "", start + end + 2
	}
	return sanitizePrintableUTF8(string(decoded)), start + end + 2
}

func sanitizePrintableUTF8(s string) string {
	var b strings.Builder
	for _, r := range s {
		if r == '\n' || r == '\t' || unicode.IsPrint(r) {
			b.WriteRune(r)
		}
	}
	return b.String()
}

func (g *GoFallbackEngine) generatePlainText(req GenerateDocRequest, format string) []byte {
	var sb strings.Builder
	isMD := format == "md"
	if title := strings.TrimSpace(req.Title); title != "" {
		if isMD {
			sb.WriteString("# ")
		}
		sb.WriteString(title)
		sb.WriteString("\n\n")
	}
	if sub := strings.TrimSpace(req.Subtitle); sub != "" {
		sb.WriteString(sub)
		sb.WriteString("\n\n")
	}
	if plain := strings.TrimSpace(req.PlainText); plain != "" {
		sb.WriteString(plain)
		sb.WriteString("\n\n")
	}
	for _, sec := range req.Sections {
		if h := strings.TrimSpace(sec.Heading); h != "" {
			if isMD {
				sb.WriteString(strings.Repeat("#", max(1, min(sec.Level+1, 6))) + " ")
			}
			sb.WriteString(h)
			sb.WriteString("\n\n")
		}
		for _, p := range sec.Paragraphs {
			sb.WriteString(p)
			sb.WriteString("\n\n")
		}
		for _, b := range sec.Bullets {
			sb.WriteString("- " + b + "\n")
		}
		if len(sec.Bullets) > 0 {
			sb.WriteString("\n")
		}
		if sec.Table != nil && len(sec.Table.Headers) > 0 {
			if isMD {
				sb.WriteString("| " + strings.Join(sec.Table.Headers, " | ") + " |\n")
				seps := make([]string, len(sec.Table.Headers))
				for i := range seps {
					seps[i] = "---"
				}
				sb.WriteString("| " + strings.Join(seps, " | ") + " |\n")
				for _, r := range sec.Table.Rows {
					sb.WriteString("| " + strings.Join(r, " | ") + " |\n")
				}
			} else {
				sb.WriteString(strings.Join(sec.Table.Headers, "\t") + "\n")
				for _, r := range sec.Table.Rows {
					sb.WriteString(strings.Join(r, "\t") + "\n")
				}
			}
			sb.WriteString("\n")
		}
	}
	return []byte(strings.TrimSpace(sb.String()) + "\n")
}

// ---------------------------------------------------------------------------
// Shared Pure-Go Helpers
// ---------------------------------------------------------------------------

func collapseSpaces(s string) string {
	return strings.Join(strings.Fields(s), " ")
}

func rowHasContent(row []string) bool {
	for _, c := range row {
		if strings.TrimSpace(c) != "" {
			return true
		}
	}
	return false
}

func normalizeTableMatrix(rows [][]string) [][]string {
	width := 0
	for _, r := range rows {
		if len(r) > width {
			width = len(r)
		}
	}
	out := make([][]string, len(rows))
	for i, r := range rows {
		norm := make([]string, width)
		for j := 0; j < width && j < len(r); j++ {
			norm[j] = collapseSpaces(r[j])
		}
		out[i] = norm
	}
	return out
}

func nonSpaceRuneCount(s string) int {
	n := 0
	for _, r := range s {
		if !unicode.IsSpace(r) {
			n++
		}
	}
	return n
}

func xmlEscape(s string) string {
	var b bytes.Buffer
	_ = xml.EscapeText(&b, []byte(s))
	return b.String()
}

func boolToInt(v bool) int {
	if v {
		return 1
	}
	return 0
}

var unsafeFilenameChars = regexp.MustCompile(`[\\/:*?"<>|\r\n\x00]+`)

func SafeFilename(title, ext string) string {
	cleaned := unsafeFilenameChars.ReplaceAllString(strings.TrimSpace(title), "_")
	cleaned = strings.Trim(cleaned, " ._")
	if cleaned == "" {
		cleaned = "document"
	}
	runes := []rune(cleaned)
	if len(runes) > 80 {
		cleaned = string(runes[:80])
	}
	if ext != "" && !strings.HasSuffix(strings.ToLower(cleaned), strings.ToLower(ext)) {
		cleaned += ext
	}
	return cleaned
}
