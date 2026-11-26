from __future__ import annotations

import base64
import csv
import io
import os
import re
import statistics
import tempfile
from pathlib import Path
from typing import Any

import fitz  # PyMuPDF
import pdfplumber
from docx import Document as DocxDocument
from pptx import Presentation

from .models import OutlineItem, ParsedDocument, ParsedPage, TableData, TextBlock

MAX_SCANNED_RENDER_PAGES = 20
SCANNED_CHAR_THRESHOLD = 30

_MD_HEADING_RE = re.compile(r"^(#{1,6})\s+(.+?)\s*#*$")
_NUM_HEADING_RE = re.compile(
    r"^(第[一二三四五六七八九十百千万0-9]+[章节条款部分]|[0-9]+(?:\.[0-9]+){0,3}[\s、.]+)\s*(.+)$"
)


def _clean_cell(val: Any) -> str:
    if val is None:
        return ""
    return re.sub(r"\s+", " ", str(val)).strip()


def _normalize_row(row: list[Any], width: int) -> list[str]:
    cleaned = [_clean_cell(c) for c in row]
    if len(cleaned) < width:
        cleaned.extend([""] * (width - len(cleaned)))
    return cleaned[:width]


def _round_bbox(bbox: tuple[float, float, float, float] | list[float] | None) -> list[float] | None:
    if not bbox or len(bbox) != 4:
        return None
    return [round(float(v), 2) for v in bbox]


def parse_document_bytes(
    filename: str,
    data: bytes,
    *,
    render_scanned: bool = False,
    max_pages: int = 500,
) -> ParsedDocument:
    ext = Path(filename).suffix.lower()
    if ext == ".pdf":
        return parse_pdf(filename, data, render_scanned=render_scanned, max_pages=max_pages)
    if ext == ".docx":
        return parse_docx(filename, data)
    if ext == ".pptx":
        return parse_pptx(filename, data)
    if ext == ".csv":
        return parse_csv(filename, data)
    if ext in (".md", ".markdown", ".txt"):
        return parse_plain_or_markdown(filename, data, fmt="md" if ext != ".txt" else "txt")
    raise ValueError(f"Unsupported document extension: {ext or '(none)'}")


def parse_pdf(
    filename: str,
    data: bytes,
    *,
    render_scanned: bool = False,
    max_pages: int = 500,
) -> ParsedDocument:
    max_pages = max(1, min(max_pages, 2000))
    pages: list[ParsedPage] = []
    scanned_pages: list[int] = []
    outline: list[OutlineItem] = []
    all_font_sizes: list[float] = []
    candidate_headings: list[tuple[int, float, bool, str, list[float] | None]] = []
    metadata: dict[str, Any] = {}

    with tempfile.TemporaryDirectory(prefix="docmedia_pdf_") as tmpdir:
        pdf_path = os.path.join(tmpdir, "input.pdf")
        with open(pdf_path, "wb") as f:
            f.write(data)

        doc = fitz.open(pdf_path)
        try:
            total_pages = min(len(doc), max_pages)
            raw_meta = doc.metadata or {}
            for k in ("title", "author", "subject", "creator", "producer"):
                if raw_meta.get(k):
                    metadata[k] = str(raw_meta[k])
            metadata["total_pages"] = len(doc)

            # 1) Embedded PDF TOC
            toc = doc.get_toc(simple=True) or []
            for entry in toc:
                if len(entry) >= 3:
                    lvl = max(1, min(int(entry[0]), 6))
                    title = str(entry[1]).strip()
                    page_num = max(1, int(entry[2]))
                    if title and page_num <= total_pages:
                        outline.append(OutlineItem(level=lvl, title=title, page=page_num))

            rendered_count = 0
            for idx in range(total_pages):
                page = doc[idx]
                page_num = idx + 1
                page_dict = page.get_text("dict")
                blocks_out: list[TextBlock] = []
                page_text_lines: list[str] = []

                for blk in page_dict.get("blocks", []):
                    if blk.get("type") != 0:
                        continue
                    bbox = _round_bbox(blk.get("bbox"))
                    blk_lines: list[str] = []
                    blk_sizes: list[float] = []
                    blk_bold = False
                    for line in blk.get("lines", []):
                        spans_text: list[str] = []
                        for span in line.get("spans", []):
                            txt = span.get("text", "")
                            if txt.strip():
                                spans_text.append(txt)
                                sz = float(span.get("size", 0.0) or 0.0)
                                if sz > 0:
                                    blk_sizes.append(sz)
                                    all_font_sizes.append(sz)
                                flags = int(span.get("flags", 0) or 0)
                                if flags & 16:  # bold bit in MuPDF
                                    blk_bold = True
                        joined_line = "".join(spans_text).strip()
                        if joined_line:
                            blk_lines.append(joined_line)
                    block_text = "\n".join(blk_lines).strip()
                    if not block_text:
                        continue
                    avg_size = round(statistics.mean(blk_sizes), 2) if blk_sizes else None
                    page_text_lines.append(block_text)
                    blocks_out.append(
                        TextBlock(text=block_text, bbox=bbox, font_size=avg_size, is_heading=False)
                    )
                    first_line = blk_lines[0] if blk_lines else ""
                    if avg_size and 1 <= len(first_line) <= 120 and len(blk_lines) <= 2:
                        candidate_headings.append((page_num, avg_size, blk_bold, first_line, bbox))

                page_text = "\n".join(page_text_lines).strip()
                image_count = len(page.get_images(full=False))
                char_count = len(re.sub(r"\s+", "", page_text))
                is_scanned = image_count > 0 and char_count < SCANNED_CHAR_THRESHOLD
                rendered_b64: str | None = None
                if is_scanned:
                    scanned_pages.append(page_num)
                    if render_scanned and rendered_count < MAX_SCANNED_RENDER_PAGES:
                        pix = page.get_pixmap(dpi=150)
                        rendered_b64 = base64.b64encode(pix.tobytes("png")).decode("ascii")
                        rendered_count += 1

                pages.append(
                    ParsedPage(
                        page_number=page_num,
                        text=page_text,
                        blocks=blocks_out,
                        char_count=char_count,
                        image_count=image_count,
                        is_scanned=is_scanned,
                        rendered_png_base64=rendered_b64,
                    )
                )
        finally:
            doc.close()

        # 2) Infer outline from font size statistics when PDF has no embedded TOC
        if not outline and all_font_sizes:
            body_size = statistics.median(all_font_sizes)
            heading_threshold = body_size * 1.18
            distinct_sizes = sorted(
                {round(sz, 1) for _, sz, bold, _, _ in candidate_headings if sz >= heading_threshold or (bold and sz >= body_size * 1.05)},
                reverse=True,
            )
            size_to_level = {sz: min(i + 1, 4) for i, sz in enumerate(distinct_sizes[:4])}
            heading_texts: set[tuple[int, str]] = set()
            for page_num, sz, bold, text, bbox in candidate_headings:
                if sz >= heading_threshold or (bold and sz >= body_size * 1.05 and _NUM_HEADING_RE.match(text)):
                    rounded = round(sz, 1)
                    lvl = size_to_level.get(rounded, 3)
                    outline.append(OutlineItem(level=lvl, title=text, page=page_num, bbox=bbox))
                    heading_texts.add((page_num, text))
            for pg in pages:
                for blk in pg.blocks:
                    first = blk.text.splitlines()[0].strip() if blk.text else ""
                    if (pg.page_number, first) in heading_texts:
                        blk.is_heading = True

        # 3) High-precision table extraction + cross-page table stitching via pdfplumber
        tables = _extract_and_stitch_pdf_tables(pdf_path, max_pages=max_pages)

    full_text = "\n\n".join(
        f"--- Page {p.page_number} ---\n{p.text}" if p.text else f"--- Page {p.page_number} ---"
        for p in pages
    ).strip()

    return ParsedDocument(
        filename=filename,
        format="pdf",
        page_count=len(pages),
        text=full_text,
        pages=pages,
        outline=outline,
        tables=tables,
        scanned_pages=scanned_pages,
        engine_used="sidecar",
        metadata=metadata,
    )


def _extract_and_stitch_pdf_tables(pdf_path: str, *, max_pages: int) -> list[TableData]:
    raw_tables: list[dict[str, Any]] = []
    with pdfplumber.open(pdf_path) as pdf:
        for idx, page in enumerate(pdf.pages[:max_pages]):
            page_num = idx + 1
            page_height = float(page.height or 1.0)
            found = page.find_tables()
            for tbl_idx, tbl in enumerate(found):
                extracted = tbl.extract() or []
                non_empty = [r for r in extracted if any(_clean_cell(c) for c in r)]
                if not non_empty:
                    continue
                col_count = max(len(r) for r in non_empty)
                if col_count == 0:
                    continue
                normalized = [_normalize_row(r, col_count) for r in non_empty]
                bbox = _round_bbox(tbl.bbox)
                raw_tables.append(
                    {
                        "page": page_num,
                        "page_height": page_height,
                        "index_on_page": tbl_idx,
                        "total_on_page": len(found),
                        "col_count": col_count,
                        "rows": normalized,
                        "bbox": bbox,
                    }
                )

    stitched_out: list[TableData] = []
    prev_raw: dict[str, Any] | None = None

    for item in raw_tables:
        can_stitch = False
        if prev_raw is not None and stitched_out:
            prev_table = stitched_out[-1]
            consecutive = item["page"] == prev_table.page_end + 1
            same_cols = item["col_count"] == len(prev_table.headers)
            prev_near_bottom = (
                prev_raw["index_on_page"] == prev_raw["total_on_page"] - 1
                and prev_raw["bbox"] is not None
                and prev_raw["bbox"][3] >= prev_raw["page_height"] * 0.45
            )
            curr_near_top = (
                item["index_on_page"] == 0
                and item["bbox"] is not None
                and item["bbox"][1] <= item["page_height"] * 0.40
            )
            if consecutive and same_cols and prev_near_bottom and curr_near_top:
                can_stitch = True

        if can_stitch:
            prev_table = stitched_out[-1]
            rows_to_add = item["rows"]
            # Drop repeated header row if continuation page repeats table header
            if rows_to_add and rows_to_add[0] == prev_table.headers:
                rows_to_add = rows_to_add[1:]
            prev_table.rows.extend(rows_to_add)
            prev_table.page_end = item["page"]
            prev_table.stitched = True
            prev_raw = item
        else:
            headers = item["rows"][0]
            body = item["rows"][1:] if len(item["rows"]) > 1 else []
            stitched_out.append(
                TableData(
                    id=f"tbl_{len(stitched_out) + 1}",
                    page_start=item["page"],
                    page_end=item["page"],
                    headers=headers,
                    rows=body,
                    bbox=item["bbox"],
                    stitched=False,
                )
            )
            prev_raw = item

    return stitched_out


def parse_docx(filename: str, data: bytes) -> ParsedDocument:
    doc = DocxDocument(io.BytesIO(data))
    outline: list[OutlineItem] = []
    blocks: list[TextBlock] = []
    lines: list[str] = []

    for para in doc.paragraphs:
        text = para.text.strip()
        if not text:
            continue
        style_name = (para.style.name if para.style else "") or ""
        lower_style = style_name.lower()
        heading_level = 0
        if lower_style == "title":
            heading_level = 1
        elif lower_style.startswith("heading"):
            m = re.search(r"(\d+)", lower_style)
            heading_level = max(1, min(int(m.group(1)), 6)) if m else 1
        elif lower_style.startswith("标题"):
            m = re.search(r"(\d+)", lower_style)
            heading_level = max(1, min(int(m.group(1)), 6)) if m else 1

        is_heading = heading_level > 0
        if is_heading:
            outline.append(OutlineItem(level=heading_level, title=text, page=1))
        blocks.append(TextBlock(text=text, is_heading=is_heading))
        lines.append(text)

    tables: list[TableData] = []
    for idx, tbl in enumerate(doc.tables):
        raw_rows = [[_clean_cell(c.text) for c in row.cells] for row in tbl.rows]
        non_empty = [r for r in raw_rows if any(r)]
        if not non_empty:
            continue
        width = max(len(r) for r in non_empty)
        norm = [_normalize_row(r, width) for r in non_empty]
        tables.append(
            TableData(
                id=f"tbl_{idx + 1}",
                page_start=1,
                page_end=1,
                headers=norm[0],
                rows=norm[1:],
                stitched=False,
            )
        )

    full_text = "\n".join(lines)
    page = ParsedPage(
        page_number=1,
        text=full_text,
        blocks=blocks,
        char_count=len(re.sub(r"\s+", "", full_text)),
        image_count=len(doc.inline_shapes),
        is_scanned=False,
    )
    meta: dict[str, Any] = {}
    if doc.core_properties.title:
        meta["title"] = doc.core_properties.title
    if doc.core_properties.author:
        meta["author"] = doc.core_properties.author

    return ParsedDocument(
        filename=filename,
        format="docx",
        page_count=1,
        text=full_text,
        pages=[page],
        outline=outline,
        tables=tables,
        scanned_pages=[],
        engine_used="sidecar",
        metadata=meta,
    )


def parse_pptx(filename: str, data: bytes) -> ParsedDocument:
    prs = Presentation(io.BytesIO(data))
    pages: list[ParsedPage] = []
    outline: list[OutlineItem] = []
    tables: list[TableData] = []
    all_slide_texts: list[str] = []

    for idx, slide in enumerate(prs.slides):
        slide_num = idx + 1
        blocks: list[TextBlock] = []
        slide_lines: list[str] = []
        image_count = 0

        title_shape = slide.shapes.title
        title_text = title_shape.text.strip() if title_shape and title_shape.has_text_frame else ""
        if title_text:
            outline.append(OutlineItem(level=1, title=title_text, page=slide_num))

        for shape in slide.shapes:
            if shape.shape_type == 13:  # PICTURE
                image_count += 1
            if shape.has_text_frame:
                txt = "\n".join(p.text.strip() for p in shape.text_frame.paragraphs if p.text.strip())
                if txt:
                    is_heading = shape == title_shape
                    blocks.append(TextBlock(text=txt, is_heading=is_heading))
                    slide_lines.append(txt)
            if shape.has_table:
                tbl = shape.table
                raw_rows = [[_clean_cell(c.text) for c in row.cells] for row in tbl.rows]
                non_empty = [r for r in raw_rows if any(r)]
                if non_empty:
                    width = max(len(r) for r in non_empty)
                    norm = [_normalize_row(r, width) for r in non_empty]
                    tables.append(
                        TableData(
                            id=f"tbl_{len(tables) + 1}",
                            page_start=slide_num,
                            page_end=slide_num,
                            headers=norm[0],
                            rows=norm[1:],
                            stitched=False,
                        )
                    )

        if slide.has_notes_slide and slide.notes_slide.notes_text_frame:
            notes = slide.notes_slide.notes_text_frame.text.strip()
            if notes:
                blocks.append(TextBlock(text=f"[Notes] {notes}", is_heading=False))
                slide_lines.append(f"[Notes] {notes}")

        slide_text = "\n".join(slide_lines).strip()
        all_slide_texts.append(f"--- Slide {slide_num} ---\n{slide_text}" if slide_text else f"--- Slide {slide_num} ---")
        pages.append(
            ParsedPage(
                page_number=slide_num,
                text=slide_text,
                blocks=blocks,
                char_count=len(re.sub(r"\s+", "", slide_text)),
                image_count=image_count,
                is_scanned=False,
            )
        )

    return ParsedDocument(
        filename=filename,
        format="pptx",
        page_count=len(pages),
        text="\n\n".join(all_slide_texts).strip(),
        pages=pages,
        outline=outline,
        tables=tables,
        scanned_pages=[],
        engine_used="sidecar",
        metadata={"slide_count": len(pages)},
    )


def parse_csv(filename: str, data: bytes) -> ParsedDocument:
    text = data.decode("utf-8-sig", errors="replace")
    reader = csv.reader(io.StringIO(text))
    rows = [[_clean_cell(c) for c in r] for r in reader if any(_clean_cell(c) for c in r)]
    tables: list[TableData] = []
    outline: list[OutlineItem] = []
    if rows:
        width = max(len(r) for r in rows)
        norm = [_normalize_row(r, width) for r in rows]
        headers = norm[0]
        body = norm[1:]
        tables.append(
            TableData(
                id="tbl_1",
                page_start=1,
                page_end=1,
                headers=headers,
                rows=body,
                stitched=False,
            )
        )
        outline.append(OutlineItem(level=1, title=", ".join(h for h in headers if h)[:120] or filename, page=1))

    page = ParsedPage(
        page_number=1,
        text=text.strip(),
        blocks=[TextBlock(text=text.strip())] if text.strip() else [],
        char_count=len(re.sub(r"\s+", "", text)),
        image_count=0,
        is_scanned=False,
    )
    return ParsedDocument(
        filename=filename,
        format="csv",
        page_count=1,
        text=text.strip(),
        pages=[page],
        outline=outline,
        tables=tables,
        scanned_pages=[],
        engine_used="sidecar",
        metadata={"row_count": max(0, len(rows) - 1)},
    )


def parse_plain_or_markdown(filename: str, data: bytes, *, fmt: str) -> ParsedDocument:
    text = data.decode("utf-8-sig", errors="replace").strip()
    outline: list[OutlineItem] = []
    blocks: list[TextBlock] = []

    for raw_line in text.splitlines():
        line = raw_line.strip()
        if not line:
            continue
        md_match = _MD_HEADING_RE.match(line)
        if md_match:
            lvl = len(md_match.group(1))
            title = md_match.group(2).strip()
            outline.append(OutlineItem(level=lvl, title=title, page=1))
            blocks.append(TextBlock(text=title, is_heading=True))
            continue
        if len(line) <= 80 and _NUM_HEADING_RE.match(line):
            outline.append(OutlineItem(level=1, title=line, page=1))
            blocks.append(TextBlock(text=line, is_heading=True))
            continue
        blocks.append(TextBlock(text=line, is_heading=False))

    page = ParsedPage(
        page_number=1,
        text=text,
        blocks=blocks,
        char_count=len(re.sub(r"\s+", "", text)),
        image_count=0,
        is_scanned=False,
    )
    return ParsedDocument(
        filename=filename,
        format=fmt,
        page_count=1,
        text=text,
        pages=[page],
        outline=outline,
        tables=[],
        scanned_pages=[],
        engine_used="sidecar",
        metadata={},
    )
