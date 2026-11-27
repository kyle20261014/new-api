from __future__ import annotations

import base64
import io

from docx import Document as DocxDocument
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches as DocxInches
from docx.shared import Pt as DocxPt
from docx.shared import RGBColor as DocxRGBColor
from docxtpl import DocxTemplate
from jinja2.sandbox import SandboxedEnvironment

from .models import DocxGenerateRequest

MAX_TEMPLATE_BYTES = 20 * 1024 * 1024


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
