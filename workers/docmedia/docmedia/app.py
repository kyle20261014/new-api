from __future__ import annotations

import hmac
import os
import re
from urllib.parse import quote

import docx as python_docx
import fitz
import pdfplumber
import pptx as python_pptx
from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, Response, UploadFile

from . import __version__
from .generators import generate_docx_bytes, generate_pptx_bytes
from .models import DocxGenerateRequest, HealthResponse, ParsedDocument, PptxGenerateRequest
from .parsers import parse_document_bytes

DEFAULT_MAX_UPLOAD_BYTES = 100 * 1024 * 1024  # 100 MiB

CAPABILITIES = [
    "pdf_parse",
    "docx_parse",
    "pptx_parse",
    "pptx_generate",
    "docx_generate",
]


def _max_upload_bytes() -> int:
    raw = os.getenv("DOCMEDIA_MAX_UPLOAD_BYTES", "").strip()
    if raw.isdigit():
        val = int(raw)
        if val > 0:
            return min(val, 256 * 1024 * 1024)
    return DEFAULT_MAX_UPLOAD_BYTES


def _verify_auth(authorization: str | None = Header(default=None)) -> None:
    expected = os.getenv("DOCMEDIA_SIDECAR_TOKEN", "").strip()
    if not expected:
        return
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Missing bearer token")
    provided = authorization[len("Bearer ") :].strip()
    if not hmac.compare_digest(provided, expected):
        raise HTTPException(status_code=401, detail="Invalid bearer token")


def _safe_filename(title: str, ext: str) -> str:
    cleaned = re.sub(r'[\\/:*?"<>|\r\n]+', "_", title).strip(" ._")
    if not cleaned:
        cleaned = "document"
    cleaned = cleaned[:80]
    return f"{cleaned}{ext}"


def _content_disposition(filename: str) -> str:
    ascii_fallback = re.sub(r"[^A-Za-z0-9._-]+", "_", filename) or "document"
    encoded = quote(filename, safe="")
    return f'attachment; filename="{ascii_fallback}"; filename*=UTF-8\'\'{encoded}'


def create_app() -> FastAPI:
    app = FastAPI(
        title="Mowan DocMedia Sidecar",
        version=__version__,
        docs_url=None,
        redoc_url=None,
    )

    @app.get("/health", response_model=HealthResponse)
    async def health() -> HealthResponse:
        return HealthResponse(
            status="ok",
            capabilities=list(CAPABILITIES),
            versions={
                "sidecar": __version__,
                "pymupdf": getattr(fitz, "__doc__", "").split()[1]
                if getattr(fitz, "__doc__", "") and len(getattr(fitz, "__doc__", "").split()) > 1
                else getattr(fitz, "VersionBind", "unknown"),
                "pdfplumber": getattr(pdfplumber, "__version__", "unknown"),
                "python-pptx": getattr(python_pptx, "__version__", "unknown"),
                "python-docx": getattr(python_docx, "__version__", "unknown"),
            },
        )

    @app.post("/v1/parse/document", response_model=ParsedDocument, dependencies=[Depends(_verify_auth)])
    async def parse_document(
        file: UploadFile = File(...),
        render_scanned: bool = Form(default=False),
        max_pages: int = Form(default=500),
    ) -> ParsedDocument:
        limit = _max_upload_bytes()
        chunks: list[bytes] = []
        total = 0
        while True:
            chunk = await file.read(1024 * 1024)
            if not chunk:
                break
            total += len(chunk)
            if total > limit:
                raise HTTPException(
                    status_code=413,
                    detail=f"File exceeds maximum size limit ({limit} bytes)",
                )
            chunks.append(chunk)
        data = b"".join(chunks)
        if not data:
            raise HTTPException(status_code=400, detail="Uploaded file is empty")
        filename = file.filename or "upload.bin"
        try:
            return parse_document_bytes(
                filename,
                data,
                render_scanned=render_scanned,
                max_pages=max_pages,
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        except Exception as exc:  # pragma: no cover - defensive boundary
            raise HTTPException(status_code=422, detail=f"Failed to parse document: {exc}") from exc

    @app.post("/v1/generate/pptx", dependencies=[Depends(_verify_auth)])
    async def generate_pptx(req: PptxGenerateRequest) -> Response:
        try:
            payload = generate_pptx_bytes(req)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        except Exception as exc:  # pragma: no cover
            raise HTTPException(status_code=500, detail=f"Failed to generate PPTX: {exc}") from exc

        fname = _safe_filename(req.title, ".pptx")
        return Response(
            content=payload,
            media_type="application/vnd.openxmlformats-officedocument.presentationml.presentation",
            headers={
                "Content-Disposition": _content_disposition(fname),
                "X-Content-Type-Options": "nosniff",
            },
        )

    @app.post("/v1/generate/docx", dependencies=[Depends(_verify_auth)])
    async def generate_docx(req: DocxGenerateRequest) -> Response:
        try:
            payload = generate_docx_bytes(req)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        except Exception as exc:  # pragma: no cover
            raise HTTPException(status_code=500, detail=f"Failed to generate DOCX: {exc}") from exc

        fname = _safe_filename(req.title, ".docx")
        return Response(
            content=payload,
            media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            headers={
                "Content-Disposition": _content_disposition(fname),
                "X-Content-Type-Options": "nosniff",
            },
        )

    return app


app = create_app()
