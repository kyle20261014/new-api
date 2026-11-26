from __future__ import annotations

import base64
import io
import struct
import zlib

import fitz
import pytest
from docx import Document as DocxDocument
from fastapi.testclient import TestClient
from pptx import Presentation

from docmedia.app import create_app


def _make_minimal_png(width: int = 8, height: int = 8) -> bytes:
    """Create a tiny valid RGB PNG image in memory without extra dependencies."""
    raw_scanlines = b"".join(b"\x00" + b"\x20\x80\xe0" * width for _ in range(height))

    def _chunk(tag: bytes, data: bytes) -> bytes:
        crc = zlib.crc32(tag + data) & 0xFFFFFFFF
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", crc)

    ihdr = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    return (
        b"\x89PNG\r\n\x1a\n"
        + _chunk(b"IHDR", ihdr)
        + _chunk(b"IDAT", zlib.compress(raw_scanlines))
        + _chunk(b"IEND", b"")
    )


def _draw_grid_table(
    page: fitz.Page,
    x0: float,
    y0: float,
    col_widths: list[float],
    row_height: float,
    rows: list[list[str]],
) -> None:
    shape = page.new_shape()
    total_w = sum(col_widths)
    total_h = row_height * len(rows)
    # Draw outer & inner grid lines so pdfplumber detects table cells accurately
    for r in range(len(rows) + 1):
        y = y0 + r * row_height
        shape.draw_line(fitz.Point(x0, y), fitz.Point(x0 + total_w, y))
    cx = x0
    for w in col_widths:
        shape.draw_line(fitz.Point(cx, y0), fitz.Point(cx, y0 + total_h))
        cx += w
    shape.draw_line(fitz.Point(x0 + total_w, y0), fitz.Point(x0 + total_w, y0 + total_h))
    shape.finish(color=(0, 0, 0), width=0.8)
    shape.commit()

    for r_idx, row in enumerate(rows):
        cx = x0
        for c_idx, cell_text in enumerate(row):
            page.insert_text(
                fitz.Point(cx + 6, y0 + r_idx * row_height + row_height * 0.68),
                cell_text,
                fontsize=10,
            )
            cx += col_widths[c_idx]


def _make_multipage_fixture_pdf() -> bytes:
    """
    Creates a 3-page PDF:
    - Page 1: Large heading + body text + table reaching lower half of page
    - Page 2: Continuation table starting near top with matching columns + repeated header
    - Page 3: Pure scanned image page (image with zero extractable text)
    """
    doc = fitz.open()
    try:
        # Page 1
        p1 = doc.new_page(width=595, height=842)
        p1.insert_text(fitz.Point(50, 70), "Annual Financial Report 2026", fontsize=22)
        p1.insert_text(fitz.Point(50, 105), "1. Revenue Breakdown", fontsize=16)
        p1.insert_text(
            fitz.Point(50, 135),
            "This section summarizes quarterly revenue across major operating regions.",
            fontsize=11,
        )
        _draw_grid_table(
            p1,
            x0=50,
            y0=420,
            col_widths=[160, 160, 160],
            row_height=34,
            rows=[
                ["Region", "Q1 Revenue", "Q2 Revenue"],
                ["North America", "120M", "135M"],
                ["Europe", "88M", "94M"],
                ["Asia Pacific", "150M", "172M"],
                ["Latin America", "42M", "48M"],
                ["Middle East", "29M", "33M"],
            ],
        )

        # Page 2: Continuation table near top of page (repeating header)
        p2 = doc.new_page(width=595, height=842)
        _draw_grid_table(
            p2,
            x0=50,
            y0=60,
            col_widths=[160, 160, 160],
            row_height=34,
            rows=[
                ["Region", "Q1 Revenue", "Q2 Revenue"],
                ["Africa", "19M", "23M"],
                ["Total", "448M", "505M"],
            ],
        )
        p2.insert_text(fitz.Point(50, 260), "2. Outlook Summary", fontsize=16)
        p2.insert_text(
            fitz.Point(50, 290),
            "Growth remains strong across AI cloud infrastructure.",
            fontsize=11,
        )

        # Page 3: Scanned image-only page
        p3 = doc.new_page(width=595, height=842)
        p3.insert_image(fitz.Rect(60, 60, 500, 400), stream=_make_minimal_png(24, 24))

        return doc.tobytes()
    finally:
        doc.close()


def _make_fixture_docx() -> bytes:
    doc = DocxDocument()
    doc.add_heading("Project Architecture", level=1)
    doc.add_paragraph("Overview paragraph for testing python-docx parser.")
    doc.add_heading("Core Services", level=2)
    tbl = doc.add_table(rows=2, cols=2)
    tbl.cell(0, 0).text = "Service"
    tbl.cell(0, 1).text = "Language"
    tbl.cell(1, 0).text = "DocMedia Sidecar"
    tbl.cell(1, 1).text = "Python"
    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()


def _make_fixture_pptx() -> bytes:
    prs = Presentation()
    slide = prs.slides.add_slide(prs.slide_layouts[1])
    slide.shapes.title.text = "Q4 Strategy Deck"
    slide.placeholders[1].text = "Key milestone bullet"
    slide.notes_slide.notes_text_frame.text = "Speaker talking points"
    buf = io.BytesIO()
    prs.save(buf)
    return buf.getvalue()


def test_health_endpoint():
    client = TestClient(create_app())
    resp = client.get("/health")
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "ok"
    for cap in ("pdf_parse", "docx_parse", "pptx_parse", "pptx_generate", "docx_generate"):
        assert cap in body["capabilities"]
    assert "pymupdf" in body["versions"]


def test_bearer_token_enforcement(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("DOCMEDIA_SIDECAR_TOKEN", "secret-sidecar-token")
    client = TestClient(create_app())

    # Health stays reachable
    assert client.get("/health").status_code == 200

    # Parse rejected without token or with wrong token
    pdf_bytes = _make_multipage_fixture_pdf()
    r_missing = client.post(
        "/v1/parse/document",
        files={"file": ("report.pdf", pdf_bytes, "application/pdf")},
    )
    assert r_missing.status_code == 401

    r_wrong = client.post(
        "/v1/parse/document",
        headers={"Authorization": "Bearer wrong-token"},
        files={"file": ("report.pdf", pdf_bytes, "application/pdf")},
    )
    assert r_wrong.status_code == 401

    r_ok = client.post(
        "/v1/parse/document",
        headers={"Authorization": "Bearer secret-sidecar-token"},
        files={"file": ("report.pdf", pdf_bytes, "application/pdf")},
    )
    assert r_ok.status_code == 200


def test_parse_pdf_outline_bbox_cross_page_table_and_scanned_pages():
    client = TestClient(create_app())
    pdf_bytes = _make_multipage_fixture_pdf()

    resp = client.post(
        "/v1/parse/document",
        files={"file": ("financial_report.pdf", pdf_bytes, "application/pdf")},
        data={"render_scanned": "true"},
    )
    assert resp.status_code == 200, resp.text
    parsed = resp.json()

    assert parsed["format"] == "pdf"
    assert parsed["engine_used"] == "sidecar"
    assert parsed["page_count"] == 3

    # Outline inferred from heading font sizes
    outline_titles = [item["title"] for item in parsed["outline"]]
    assert any("Annual Financial Report 2026" in t for t in outline_titles)
    assert any("1. Revenue Breakdown" in t for t in outline_titles)
    assert any("2. Outlook Summary" in t for t in outline_titles)

    # Bounding boxes present on text blocks
    page1_blocks = parsed["pages"][0]["blocks"]
    assert len(page1_blocks) >= 2
    assert page1_blocks[0]["bbox"] is not None and len(page1_blocks[0]["bbox"]) == 4

    # Cross-page stitched table combining page 1 and page 2 without duplicating repeated header
    assert len(parsed["tables"]) == 1
    stitched = parsed["tables"][0]
    assert stitched["stitched"] is True
    assert stitched["page_start"] == 1
    assert stitched["page_end"] == 2
    assert stitched["headers"] == ["Region", "Q1 Revenue", "Q2 Revenue"]
    regions = [row[0] for row in stitched["rows"]]
    assert "North America" in regions
    assert "Africa" in regions
    assert "Total" in regions
    assert "Region" not in regions  # repeated continuation header deduplicated

    # Scanned image-only page 3 detected and rendered to PNG base64 for Go Vision/OCR callback
    assert parsed["scanned_pages"] == [3]
    assert parsed["pages"][2]["is_scanned"] is True
    assert parsed["pages"][2]["rendered_png_base64"]
    png_raw = base64.b64decode(parsed["pages"][2]["rendered_png_base64"])
    assert png_raw.startswith(b"\x89PNG\r\n\x1a\n")


def test_parse_docx_and_pptx():
    client = TestClient(create_app())

    docx_resp = client.post(
        "/v1/parse/document",
        files={
            "file": (
                "arch.docx",
                _make_fixture_docx(),
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            )
        },
    )
    assert docx_resp.status_code == 200
    docx_data = docx_resp.json()
    assert docx_data["format"] == "docx"
    assert [o["title"] for o in docx_data["outline"]] == ["Project Architecture", "Core Services"]
    assert len(docx_data["tables"]) == 1
    assert docx_data["tables"][0]["headers"] == ["Service", "Language"]
    assert docx_data["tables"][0]["rows"] == [["DocMedia Sidecar", "Python"]]

    pptx_resp = client.post(
        "/v1/parse/document",
        files={
            "file": (
                "deck.pptx",
                _make_fixture_pptx(),
                "application/vnd.openxmlformats-officedocument.presentationml.presentation",
            )
        },
    )
    assert pptx_resp.status_code == 200
    pptx_data = pptx_resp.json()
    assert pptx_data["format"] == "pptx"
    assert pptx_data["page_count"] == 1
    assert pptx_data["outline"][0]["title"] == "Q4 Strategy Deck"
    assert "Speaker talking points" in pptx_data["text"]


def test_generate_pptx_editable_deck_and_image_embed():
    client = TestClient(create_app())
    png_b64 = base64.b64encode(_make_minimal_png(16, 16)).decode("ascii")

    resp = client.post(
        "/v1/generate/pptx",
        json={
            "title": "Mowan AI Quarterly Review",
            "subtitle": "Commercial Deck Prototype",
            "theme_preset": "dark_tech",
            "slides": [
                {
                    "title": "Key Metrics",
                    "bullets": ["99.9% availability", "18 ffmpeg media operations"],
                    "table": {
                        "headers": ["Quarter", "Throughput"],
                        "rows": [["Q1", "10M"], ["Q2", "18M"]],
                    },
                    "notes": "Highlight latency improvements.",
                },
                {
                    "title": "Visual Architecture",
                    "paragraphs": ["Unified Go + Python Sidecar pipeline."],
                    "image_base64": png_b64,
                    "image_caption": "System Diagram",
                },
            ],
        },
    )
    assert resp.status_code == 200, resp.text
    assert resp.headers["x-content-type-options"] == "nosniff"
    assert ".pptx" in resp.headers["content-disposition"]

    prs = Presentation(io.BytesIO(resp.content))
    # 1 cover slide + 2 content slides
    assert len(prs.slides) == 3
    slide1_text = "\n".join(s.text for s in prs.slides[1].shapes if s.has_text_frame)
    assert "Key Metrics" in slide1_text
    assert "18 ffmpeg media operations" in slide1_text
    assert any(s.has_table for s in prs.slides[1].shapes)
    assert "Highlight latency improvements." in prs.slides[1].notes_slide.notes_text_frame.text


def test_generate_docx_programmatic_and_docxtpl_template():
    client = TestClient(create_app())

    # 1) Programmatic official preset
    resp = client.post(
        "/v1/generate/docx",
        json={
            "title": "关于推进大模型工作台建设的通知",
            "subtitle": "魔丸人工智能研究院",
            "style_preset": "official",
            "sections": [
                {
                    "heading": "一、总体要求",
                    "level": 1,
                    "paragraphs": ["全面落地多模态与文档处理底座。"],
                    "bullets": ["支持跨页复杂表格提取", "支持双引擎平滑降级"],
                    "table": {
                        "headers": ["模块", "状态"],
                        "rows": [["Sidecar", "就绪"]],
                    },
                }
            ],
        },
    )
    assert resp.status_code == 200, resp.text
    assert resp.headers["x-content-type-options"] == "nosniff"
    doc = DocxDocument(io.BytesIO(resp.content))
    full_text = "\n".join(p.text for p in doc.paragraphs)
    assert "关于推进大模型工作台建设的通知" in full_text
    assert "一、总体要求" in full_text
    assert len(doc.tables) == 1
    assert doc.tables[0].cell(1, 0).text == "Sidecar"

    # 2) docxtpl Jinja2 template rendering
    tpl_doc = DocxDocument()
    tpl_doc.add_paragraph("Contract for {{ client_name }} — Amount: {{ amount }}")
    tpl_buf = io.BytesIO()
    tpl_doc.save(tpl_buf)
    tpl_b64 = base64.b64encode(tpl_buf.getvalue()).decode("ascii")

    tpl_resp = client.post(
        "/v1/generate/docx",
        json={
            "title": "Rendered Contract",
            "template_base64": tpl_b64,
            "template_context": {"client_name": "Mowan Corp", "amount": "USD 50,000"},
        },
    )
    assert tpl_resp.status_code == 200, tpl_resp.text
    rendered = DocxDocument(io.BytesIO(tpl_resp.content))
    rendered_text = "\n".join(p.text for p in rendered.paragraphs)
    assert "Contract for Mowan Corp — Amount: USD 50,000" in rendered_text


def test_go_sidecar_interop_normalized_and_explicit_null_payloads():
    """
    Regression test for A9-DEFECT-1:
    Verifies FastAPI/Pydantic v2 accepts BOTH Go-normalized empty collections
    AND explicit JSON null edge payloads without HTTP 422.
    """
    client = TestClient(create_app())

    # 1. Programmatic DOCX with explicit null template_context, null bullets/paragraphs, null table headers
    r_prog = client.post(
        "/v1/generate/docx",
        json={
            "title": "Programmatic Null Tolerant Doc",
            "subtitle": "",
            "author": "",
            "style_preset": "standard",
            "sections": [
                {
                    "heading": "Summary",
                    "level": None,
                    "paragraphs": None,
                    "bullets": None,
                    "table": {"headers": None, "rows": [["Metric", "100"]]},
                }
            ],
            "template_base64": None,
            "template_context": None,
        },
    )
    assert r_prog.status_code == 200, r_prog.text
    prog_doc = DocxDocument(io.BytesIO(r_prog.content))
    assert any("Summary" in p.text for p in prog_doc.paragraphs)
    assert len(prog_doc.tables) == 1
    assert prog_doc.tables[0].cell(0, 0).text == "Metric"

    # 2. docxtpl DOCX with explicit null sections
    tpl_doc = DocxDocument()
    tpl_doc.add_paragraph("Hello {{ user }}")
    tpl_buf = io.BytesIO()
    tpl_doc.save(tpl_buf)
    tpl_b64 = base64.b64encode(tpl_buf.getvalue()).decode("ascii")

    r_tpl = client.post(
        "/v1/generate/docx",
        json={
            "title": "Template Null Sections",
            "subtitle": "",
            "author": "",
            "style_preset": "standard",
            "sections": None,
            "template_base64": tpl_b64,
            "template_context": {"user": "GoClient"},
        },
    )
    assert r_tpl.status_code == 200, r_tpl.text
    rendered_doc = DocxDocument(io.BytesIO(r_tpl.content))
    assert "Hello GoClient" in "\n".join(p.text for p in rendered_doc.paragraphs)

    # 3. Cover-only PPTX with explicit null slides AND normalized empty slides
    for slides_val in (None, []):
        r_cover = client.post(
            "/v1/generate/pptx",
            json={
                "title": "Cover Only Presentation",
                "subtitle": "Executive Title",
                "theme_preset": "corporate",
                "primary_color": None,
                "accent_color": None,
                "background_color": None,
                "template_base64": None,
                "slides": slides_val,
            },
        )
        assert r_cover.status_code == 200, r_cover.text
        prs = Presentation(io.BytesIO(r_cover.content))
        assert len(prs.slides) == 1

    # 4. PPTX slide with explicit null bullets/paragraphs/layout and null TableSpec headers/rows
    r_sparse = client.post(
        "/v1/generate/pptx",
        json={
            "title": "Sparse Slide Deck",
            "slides": [
                {
                    "title": "Data Slide",
                    "bullets": None,
                    "paragraphs": None,
                    "layout": None,
                    "table": {"headers": None, "rows": [["Row1", "Val1"]]},
                }
            ],
        },
    )
    assert r_sparse.status_code == 200, r_sparse.text
    prs_sparse = Presentation(io.BytesIO(r_sparse.content))
    assert len(prs_sparse.slides) == 2
    assert any(s.has_table for s in prs_sparse.slides[1].shapes)
