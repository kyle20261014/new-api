from __future__ import annotations

import base64
import io
import re

from docx import Document as DocxDocument
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches as DocxInches
from docx.shared import Pt as DocxPt
from docx.shared import RGBColor as DocxRGBColor
from docxtpl import DocxTemplate
from jinja2.sandbox import SandboxedEnvironment
from pptx import Presentation
from pptx.dml.color import RGBColor as PptxRGBColor
from pptx.util import Inches as PptxInches
from pptx.util import Pt as PptxPt

from .models import DocxGenerateRequest, PptxGenerateRequest

MAX_TEMPLATE_BYTES = 20 * 1024 * 1024
MAX_EMBEDDED_IMAGE_BYTES = 10 * 1024 * 1024

_HEX_RE = re.compile(r"^#?([0-9a-fA-F]{6})$")

_PPTX_THEMES = {
    "corporate": ("1E3A5F", "2563EB", "FFFFFF", "1E293B"),
    "dark_tech": ("38BDF8", "818CF8", "0F172A", "F8FAFC"),
    "editorial": ("7C2D12", "D97706", "FFFBEB", "1C1917"),
    "minimal": ("111827", "4B5563", "FFFFFF", "111827"),
}


def _parse_hex(hex_str: str | None, fallback: str) -> tuple[int, int, int]:
    raw = (hex_str or "").strip()
    m = _HEX_RE.match(raw)
    code = m.group(1) if m else fallback
    return int(code[0:2], 16), int(code[2:4], 16), int(code[4:6], 16)


def _decode_b64_limited(b64_text: str, max_bytes: int, label: str) -> bytes:
    cleaned = b64_text.strip()
    if "," in cleaned and cleaned.lower().startswith("data:"):
        cleaned = cleaned.split(",", 1)[1]
    if len(cleaned) > (max_bytes * 4) // 3 + 64:
        raise ValueError(f"{label} exceeds size limit")
    raw = base64.b64decode(cleaned, validate=True)
    if len(raw) > max_bytes:
        raise ValueError(f"{label} exceeds size limit")
    return raw


def generate_pptx_bytes(req: PptxGenerateRequest) -> bytes:
    primary_hex, accent_hex, bg_hex, fg_hex = _PPTX_THEMES.get(
        req.theme_preset, _PPTX_THEMES["corporate"]
    )
    primary_rgb = PptxRGBColor(*_parse_hex(req.primary_color, primary_hex))
    accent_rgb = PptxRGBColor(*_parse_hex(req.accent_color, accent_hex))
    bg_rgb = PptxRGBColor(*_parse_hex(req.background_color, bg_hex))
    fg_rgb = PptxRGBColor(*_parse_hex(None, fg_hex))

    if req.template_base64:
        tpl_bytes = _decode_b64_limited(req.template_base64, MAX_TEMPLATE_BYTES, "PPTX template")
        prs = Presentation(io.BytesIO(tpl_bytes))
    else:
        prs = Presentation()
        prs.slide_width = PptxInches(13.333)
        prs.slide_height = PptxInches(7.5)

    def _apply_bg(slide) -> None:
        if req.template_base64:
            return
        fill = slide.background.fill
        fill.solid()
        fill.fore_color.rgb = bg_rgb

    blank_layout = prs.slide_layouts[6] if len(prs.slide_layouts) > 6 else prs.slide_layouts[-1]

    # Cover slide
    cover = prs.slides.add_slide(blank_layout)
    _apply_bg(cover)
    title_box = cover.shapes.add_textbox(PptxInches(0.9), PptxInches(2.2), PptxInches(11.5), PptxInches(1.6))
    tf = title_box.text_frame
    tf.word_wrap = True
    p = tf.paragraphs[0]
    p.text = req.title
    p.font.size = PptxPt(40)
    p.font.bold = True
    p.font.color.rgb = primary_rgb

    if req.subtitle:
        sub_box = cover.shapes.add_textbox(PptxInches(0.9), PptxInches(3.9), PptxInches(11.5), PptxInches(1.0))
        stf = sub_box.text_frame
        stf.word_wrap = True
        sp = stf.paragraphs[0]
        sp.text = req.subtitle
        sp.font.size = PptxPt(20)
        sp.font.color.rgb = accent_rgb

    # Content slides
    for slide_spec in req.slides:
        slide = prs.slides.add_slide(blank_layout)
        _apply_bg(slide)

        if slide_spec.title:
            hdr = slide.shapes.add_textbox(PptxInches(0.75), PptxInches(0.45), PptxInches(11.8), PptxInches(0.8))
            htf = hdr.text_frame
            htf.word_wrap = True
            hp = htf.paragraphs[0]
            hp.text = slide_spec.title
            hp.font.size = PptxPt(28)
            hp.font.bold = True
            hp.font.color.rgb = primary_rgb

        top_cursor = 1.45
        has_image = bool(slide_spec.image_base64)
        body_width = 6.2 if has_image else 11.8

        if slide_spec.bullets or slide_spec.paragraphs:
            body_box = slide.shapes.add_textbox(
                PptxInches(0.75),
                PptxInches(top_cursor),
                PptxInches(body_width),
                PptxInches(2.8 if slide_spec.table else 5.2),
            )
            btf = body_box.text_frame
            btf.word_wrap = True
            first_para = True
            for para_text in slide_spec.paragraphs:
                bp = btf.paragraphs[0] if first_para else btf.add_paragraph()
                first_para = False
                bp.text = para_text
                bp.font.size = PptxPt(16)
                bp.font.color.rgb = fg_rgb
                bp.space_after = PptxPt(8)
            for bullet in slide_spec.bullets:
                bp = btf.paragraphs[0] if first_para else btf.add_paragraph()
                first_para = False
                bp.text = f"• {bullet}"
                bp.font.size = PptxPt(16)
                bp.font.color.rgb = fg_rgb
                bp.space_after = PptxPt(6)
            top_cursor += 2.9 if slide_spec.table else 5.3

        if slide_spec.table and (slide_spec.table.headers or slide_spec.table.rows):
            headers = slide_spec.table.headers
            rows_data = slide_spec.table.rows
            col_count = max(
                len(headers),
                max((len(r) for r in rows_data), default=0),
            )
            if col_count > 0:
                total_rows = (1 if headers else 0) + len(rows_data)
                tbl_height = min(3.4, max(1.2, total_rows * 0.48))
                table_shape = slide.shapes.add_table(
                    total_rows,
                    col_count,
                    PptxInches(0.75),
                    PptxInches(min(top_cursor, 3.8)),
                    PptxInches(body_width),
                    PptxInches(tbl_height),
                )
                tbl = table_shape.table
                row_offset = 0
                if headers:
                    for c_idx in range(col_count):
                        cell = tbl.cell(0, c_idx)
                        cell.text = headers[c_idx] if c_idx < len(headers) else ""
                        cell.fill.solid()
                        cell.fill.fore_color.rgb = primary_rgb
                        for para in cell.text_frame.paragraphs:
                            para.font.bold = True
                            para.font.size = PptxPt(13)
                            para.font.color.rgb = PptxRGBColor(255, 255, 255)
                    row_offset = 1
                for r_idx, row_vals in enumerate(rows_data):
                    for c_idx in range(col_count):
                        cell = tbl.cell(r_idx + row_offset, c_idx)
                        cell.text = row_vals[c_idx] if c_idx < len(row_vals) else ""
                        for para in cell.text_frame.paragraphs:
                            para.font.size = PptxPt(12)
                            para.font.color.rgb = PptxRGBColor(30, 41, 59)

        if has_image and slide_spec.image_base64:
            img_bytes = _decode_b64_limited(
                slide_spec.image_base64, MAX_EMBEDDED_IMAGE_BYTES, "Slide image"
            )
            slide.shapes.add_picture(
                io.BytesIO(img_bytes),
                PptxInches(7.3),
                PptxInches(1.5),
                width=PptxInches(5.2),
            )
            if slide_spec.image_caption:
                cap = slide.shapes.add_textbox(
                    PptxInches(7.3), PptxInches(5.9), PptxInches(5.2), PptxInches(0.5)
                )
                cp = cap.text_frame.paragraphs[0]
                cp.text = slide_spec.image_caption
                cp.font.size = PptxPt(11)
                cp.font.color.rgb = accent_rgb

        if slide_spec.notes:
            notes_slide = slide.notes_slide
            notes_slide.notes_text_frame.text = slide_spec.notes

    out = io.BytesIO()
    prs.save(out)
    return out.getvalue()


def _shade_docx_cell(cell, fill_hex: str) -> None:
    tc_pr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"), fill_hex)
    tc_pr.append(shd)


def generate_docx_bytes(req: DocxGenerateRequest) -> bytes:
    if req.template_base64:
        tpl_bytes = _decode_b64_limited(req.template_base64, MAX_TEMPLATE_BYTES, "DOCX template")
        tpl = DocxTemplate(io.BytesIO(tpl_bytes))
        ctx = dict(req.template_context or {})
        ctx.setdefault("title", req.title)
        ctx.setdefault("subtitle", req.subtitle)
        ctx.setdefault("author", req.author)
        jinja_env = SandboxedEnvironment(autoescape=False)
        tpl.render(ctx, jinja_env=jinja_env)
        out = io.BytesIO()
        tpl.save(out)
        return out.getvalue()

    doc = DocxDocument()
    doc.core_properties.title = req.title
    if req.author:
        doc.core_properties.author = req.author

    # Style preset configuration
    if req.style_preset == "official":
        accent = DocxRGBColor(185, 28, 28)  # Official red header
        table_hdr_hex = "991B1B"
        title_align = WD_ALIGN_PARAGRAPH.CENTER
        body_font = "FangSong"
    elif req.style_preset == "business":
        accent = DocxRGBColor(30, 58, 138)  # Navy blue
        table_hdr_hex = "1E3A8A"
        title_align = WD_ALIGN_PARAGRAPH.LEFT
        body_font = "Calibri"
    else:
        accent = DocxRGBColor(15, 23, 42)
        table_hdr_hex = "334155"
        title_align = WD_ALIGN_PARAGRAPH.LEFT
        body_font = "Calibri"

    normal_style = doc.styles["Normal"]
    normal_style.font.name = body_font
    normal_style.font.size = DocxPt(11 if req.style_preset != "official" else 14)

    for sec in doc.sections:
        sec.top_margin = DocxInches(1.0)
        sec.bottom_margin = DocxInches(1.0)
        sec.left_margin = DocxInches(1.0)
        sec.right_margin = DocxInches(1.0)

    # Document title
    title_p = doc.add_paragraph()
    title_p.alignment = title_align
    title_run = title_p.add_run(req.title)
    title_run.bold = True
    title_run.font.size = DocxPt(22 if req.style_preset == "official" else 20)
    title_run.font.color.rgb = accent

    if req.subtitle:
        sub_p = doc.add_paragraph()
        sub_p.alignment = title_align
        sub_run = sub_p.add_run(req.subtitle)
        sub_run.font.size = DocxPt(12)
        sub_run.font.color.rgb = DocxRGBColor(100, 116, 139)

    for section in req.sections:
        if section.heading:
            h = doc.add_heading(section.heading, level=max(1, min(section.level, 4)))
            for r in h.runs:
                r.font.color.rgb = accent
        for para_text in section.paragraphs:
            p = doc.add_paragraph(para_text)
            if req.style_preset == "official":
                p.paragraph_format.first_line_indent = DocxInches(0.35)
        for bullet in section.bullets:
            doc.add_paragraph(bullet, style="List Bullet")
        if section.table and (section.table.headers or section.table.rows):
            headers = section.table.headers
            rows_data = section.table.rows
            col_count = max(
                len(headers),
                max((len(r) for r in rows_data), default=0),
            )
            if col_count > 0:
                total_rows = (1 if headers else 0) + len(rows_data)
                tbl = doc.add_table(rows=total_rows, cols=col_count)
                tbl.style = "Table Grid"
                offset = 0
                if headers:
                    for c_idx in range(col_count):
                        cell = tbl.cell(0, c_idx)
                        cell.text = headers[c_idx] if c_idx < len(headers) else ""
                        _shade_docx_cell(cell, table_hdr_hex)
                        for p in cell.paragraphs:
                            for r in p.runs:
                                r.bold = True
                                r.font.color.rgb = DocxRGBColor(255, 255, 255)
                    offset = 1
                for r_idx, row_vals in enumerate(rows_data):
                    for c_idx in range(col_count):
                        cell = tbl.cell(r_idx + offset, c_idx)
                        cell.text = row_vals[c_idx] if c_idx < len(row_vals) else ""

    out = io.BytesIO()
    doc.save(out)
    return out.getvalue()
