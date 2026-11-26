from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field


class OutlineItem(BaseModel):
    level: int = Field(ge=1, le=6)
    title: str
    page: int = Field(default=1, ge=1)
    bbox: list[float] | None = None


class TextBlock(BaseModel):
    text: str
    bbox: list[float] | None = None
    font_size: float | None = None
    is_heading: bool = False


class TableData(BaseModel):
    id: str
    page_start: int = Field(default=1, ge=1)
    page_end: int = Field(default=1, ge=1)
    headers: list[str] = Field(default_factory=list)
    rows: list[list[str]] = Field(default_factory=list)
    bbox: list[float] | None = None
    stitched: bool = False


class ParsedPage(BaseModel):
    page_number: int = Field(ge=1)
    text: str = ""
    blocks: list[TextBlock] = Field(default_factory=list)
    char_count: int = 0
    image_count: int = 0
    is_scanned: bool = False
    rendered_png_base64: str | None = None


class ParsedDocument(BaseModel):
    filename: str
    format: str
    page_count: int = 0
    text: str = ""
    pages: list[ParsedPage] = Field(default_factory=list)
    outline: list[OutlineItem] = Field(default_factory=list)
    tables: list[TableData] = Field(default_factory=list)
    scanned_pages: list[int] = Field(default_factory=list)
    engine_used: str = "sidecar"
    metadata: dict[str, Any] = Field(default_factory=dict)


class TableSpec(BaseModel):
    headers: list[str] = Field(default_factory=list)
    rows: list[list[str]] = Field(default_factory=list)


class PptxSlideSpec(BaseModel):
    title: str = ""
    subtitle: str = ""
    bullets: list[str] = Field(default_factory=list)
    paragraphs: list[str] = Field(default_factory=list)
    table: TableSpec | None = None
    notes: str = ""
    layout: Literal["title", "content", "table", "image", "blank"] = "content"
    image_base64: str | None = None
    image_caption: str = ""


class PptxGenerateRequest(BaseModel):
    title: str = Field(min_length=1, max_length=255)
    subtitle: str = Field(default="", max_length=500)
    theme_preset: Literal["corporate", "dark_tech", "editorial", "minimal"] = "corporate"
    primary_color: str | None = None
    accent_color: str | None = None
    background_color: str | None = None
    template_base64: str | None = None
    slides: list[PptxSlideSpec] = Field(default_factory=list, max_length=120)


class DocxSectionSpec(BaseModel):
    heading: str = ""
    level: int = Field(default=1, ge=1, le=4)
    paragraphs: list[str] = Field(default_factory=list)
    bullets: list[str] = Field(default_factory=list)
    table: TableSpec | None = None


class DocxGenerateRequest(BaseModel):
    title: str = Field(min_length=1, max_length=255)
    subtitle: str = Field(default="", max_length=500)
    author: str = Field(default="", max_length=128)
    style_preset: Literal["standard", "official", "business"] = "standard"
    sections: list[DocxSectionSpec] = Field(default_factory=list, max_length=200)
    template_base64: str | None = None
    template_context: dict[str, Any] = Field(default_factory=dict)


class HealthResponse(BaseModel):
    status: str = "ok"
    capabilities: list[str]
    versions: dict[str, str]
