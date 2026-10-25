"""Extract raw text from uploaded resumes (PDF, DOCX, TXT and images).

PDFs are read with PyMuPDF and fall back to pdfplumber; pages with almost no
text layer (scans) and image files are sent through easyocr when installed.
"""

import logging
import os

logger = logging.getLogger(__name__)

IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp", ".bmp", ".tiff"}
MIN_CHARS_PER_PAGE = 40

_ocr_reader = None


def _get_ocr_reader():
    """Lazily create the easyocr reader (it loads a large model)."""
    global _ocr_reader
    if _ocr_reader is None:
        try:
            import easyocr
        except ImportError:
            logger.warning("easyocr is not installed; OCR is unavailable.")
            return None
        _ocr_reader = easyocr.Reader(["en"], gpu=False, verbose=False)
    return _ocr_reader


def _ocr_image_bytes(data: bytes) -> str:
    reader = _get_ocr_reader()
    if reader is None:
        return ""
    lines = reader.readtext(data, detail=0, paragraph=True)
    return "\n".join(lines)


def _read_pdf(path: str) -> str:
    try:
        import fitz  # PyMuPDF
    except ImportError:
        fitz = None

    if fitz is not None:
        pages = []
        with fitz.open(path) as doc:
            for page in doc:
                text = page.get_text("text") or ""
                if len(text.strip()) < MIN_CHARS_PER_PAGE:
                    pixmap = page.get_pixmap(dpi=200)
                    ocr_text = _ocr_image_bytes(pixmap.tobytes("png"))
                    text = ocr_text or text
                pages.append(text)
        joined = "\n".join(pages).strip()
        if joined:
            return joined

    try:
        import pdfplumber
    except ImportError:
        return ""
    with pdfplumber.open(path) as pdf:
        return "\n".join((page.extract_text() or "") for page in pdf.pages).strip()


def _read_docx(path: str) -> str:
    import docx

    document = docx.Document(path)
    parts = [p.text for p in document.paragraphs]
    for table in document.tables:
        for row in table.rows:
            parts.append(" | ".join(cell.text for cell in row.cells))
    return "\n".join(parts).strip()


def extract_text(path: str) -> str:
    """Return the text content of the file at ``path`` ('' if nothing found)."""
    ext = os.path.splitext(path)[1].lower()
    try:
        if ext == ".pdf":
            return _read_pdf(path)
        if ext == ".docx":
            return _read_docx(path)
        if ext == ".txt":
            with open(path, encoding="utf-8", errors="ignore") as f:
                return f.read().strip()
        if ext in IMAGE_EXTENSIONS:
            with open(path, "rb") as f:
                return _ocr_image_bytes(f.read()).strip()
    except Exception as exc:  # noqa: BLE001 — surface as empty text to the caller
        logger.error("Failed to extract text from %s: %s", path, exc)
        return ""
    logger.warning("Unsupported file type: %s", ext)
    return ""
