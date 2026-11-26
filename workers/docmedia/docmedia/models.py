from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field, field_validator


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

    @field_validator("headers", mode="before")
    @classmethod
    def _coerce_headers(cls, v: Any) -> Any:
        if v is None:
            return []
        if isinstance(v, list):
            return ["" if c is None else str(c) for c in v]
        return v

    @field_validator("rows", mode="before")
    @classmethod
    def _coerce_rows(cls, v: Any) -> Any:
        if v is None:
            return []
        if isinstance(v, list):
            normalized: list[list[str]] = []
            for row in v:
                if row is None:
                    normalized.append([])
                elif isinstance(row, list):
                    normalized.append(["" if c is None else str(c) for c in row])
                else:
                    normalized.append([str(row)])
            return normalized
        return v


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

    @field_validator("bullets", "paragraphs", mode="before")
    @classmethod
    def _coerce_slide_lists(cls, v: Any) -> Any:
        return [] if v is None else v

    @field_validator("layout", mode="before")
    @classmethod
    def _coerce_layout(cls, v: Any) -> Any:
        if v is None or (isinstance(v, str) and not v.strip()):
            return "content"
        return v


class PptxGenerateRequest(BaseModel):
    title: str = Field(min_length=1, max_length=255)
    subtitle: str = Field(default="", max_length=500)
    theme_preset: Literal["corporate", "dark_tech", "editorial", "minimal"] = "corporate"
    primary_color: str | None = None
    accent_color: str | None = None
    background_color: str | None = None
    template_base64: str | None = None
    slides: list[PptxSlideSpec] = Field(default_factory=list, max_length=120)

    @field_validator("slides", mode="before")
    @classmethod
    def _coerce_slides(cls, v: Any) -> Any:
        return [] if v is None else v

    @field_validator("theme_preset", mode="before")
    @classmethod
    def _coerce_theme_preset(cls, v: Any) -> Any:
        if v is None or (isinstance(v, str) and not v.strip()):
            return "corporate"
        return v


class DocxSectionSpec(BaseModel):
    heading: str = ""
    level: int = Field(default=1, ge=1, le=4)
    paragraphs: list[str] = Field(default_factory=list)
    bullets: list[str] = Field(default_factory=list)
    table: TableSpec | None = None

    @field_validator("paragraphs", "bullets", mode="before")
    @classmethod
    def _coerce_section_lists(cls, v: Any) -> Any:
        return [] if v is None else v

    @field_validator("level", mode="before")
    @classmethod
    def _coerce_level(cls, v: Any) -> Any:
        if v is None:
            return 1
        return v


class DocxGenerateRequest(BaseModel):
    title: str = Field(min_length=1, max_length=255)
    subtitle: str = Field(default="", max_length=500)
    author: str = Field(default="", max_length=128)
    style_preset: Literal["standard", "official", "business"] = "standard"
    sections: list[DocxSectionSpec] = Field(default_factory=list, max_length=200)
    template_base64: str | None = None
    template_context: dict[str, Any] = Field(default_factory=dict)

    @field_validator("sections", mode="before")
    @classmethod
    def _coerce_sections(cls, v: Any) -> Any:
        return [] if v is None else v

    @field_validator("template_context", mode="before")
    @classmethod
    def _coerce_template_context(cls, v: Any) -> Any:
        return {} if v is None else v

    @field_validator("style_preset", mode="before")
    @classmethod
    def _coerce_style_preset(cls, v: Any) -> Any:
        if v is None or (isinstance(v, str) and not v.strip()):
            return "standard"
        return v


class HealthResponse(BaseModel):
    status: str = "ok"
    capabilities: list[str]
    versions: dict[str, str]
