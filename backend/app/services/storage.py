"""
Supabase Storage helpers for the Post-Hiring module.

Handles file upload validation (size, type), upload to the
`post_hiring_docs` bucket, signed-URL generation, and deletion.
"""

from __future__ import annotations

import mimetypes
from uuid import uuid4

from fastapi import HTTPException, UploadFile, status

from ..core.supabase_client import get_supabase_admin

# ── Constants ──────────────────────────────────────────────────────

BUCKET_NAME = "post_hiring_docs"
MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024  # 5 MB
ALLOWED_CONTENT_TYPES = {
    "application/pdf",
    "image/png",
    "image/jpeg",
}
ALLOWED_EXTENSIONS = {".pdf", ".png", ".jpg", ".jpeg"}
SIGNED_URL_EXPIRY_SECONDS = 3600  # 1 hour


# ── Validation ─────────────────────────────────────────────────────

def _validate_file(file: UploadFile) -> None:
    """Raise 400 if the file fails size or type checks."""
    # Extension check
    filename = file.filename or ""
    ext = ""
    if "." in filename:
        ext = "." + filename.rsplit(".", 1)[-1].lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                f"File type '{ext}' is not allowed. "
                f"Accepted: {', '.join(sorted(ALLOWED_EXTENSIONS))}."
            ),
        )

    # Content-type check
    content_type = file.content_type or mimetypes.guess_type(filename)[0] or ""
    if content_type not in ALLOWED_CONTENT_TYPES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                f"Content type '{content_type}' is not allowed. "
                f"Accepted: {', '.join(sorted(ALLOWED_CONTENT_TYPES))}."
            ),
        )


async def _validate_file_size(contents: bytes) -> None:
    """Raise 400 if file contents exceed the limit."""
    if len(contents) > MAX_FILE_SIZE_BYTES:
        max_mb = MAX_FILE_SIZE_BYTES / (1024 * 1024)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"File exceeds the maximum allowed size of {max_mb:.0f} MB.",
        )


# ── Upload ─────────────────────────────────────────────────────────

async def upload_document(
    file: UploadFile,
    folder: str = "general",
) -> str:
    """Upload a file to Supabase Storage and return its storage path.

    Parameters
    ----------
    file : UploadFile
        The file received from the client.
    folder : str
        Sub-folder inside the bucket (e.g. ``"offers"`` or ``"documents"``).

    Returns
    -------
    str
        The storage path (``folder/uuid.ext``) — *not* a signed URL.
    """
    _validate_file(file)
    contents = await file.read()
    await _validate_file_size(contents)

    ext = ""
    if file.filename and "." in file.filename:
        ext = "." + file.filename.rsplit(".", 1)[-1].lower()

    unique_name = f"{uuid4().hex}{ext}"
    storage_path = f"{folder}/{unique_name}"

    supabase = get_supabase_admin()
    supabase.storage.from_(BUCKET_NAME).upload(
        path=storage_path,
        file=contents,
        file_options={
            "content-type": file.content_type or "application/octet-stream",
        },
    )

    return storage_path


async def upload_bytes(
    data: bytes,
    filename: str,
    folder: str = "offers",
    content_type: str = "application/pdf",
    bucket: str = BUCKET_NAME,
) -> str:
    """Upload raw bytes (e.g. a generated PDF) and return the storage path."""
    unique_name = f"{uuid4().hex}_{filename}"
    storage_path = f"{folder}/{unique_name}"

    supabase = get_supabase_admin()
    supabase.storage.from_(bucket).upload(
        path=storage_path,
        file=data,
        file_options={"content-type": content_type},
    )

    return storage_path


# ── Signed URL ─────────────────────────────────────────────────────

def get_signed_url(storage_path: str, expiry: int = SIGNED_URL_EXPIRY_SECONDS, bucket: str = BUCKET_NAME) -> str:
    """Generate a short-lived signed URL for a stored file."""
    supabase = get_supabase_admin()
    result = supabase.storage.from_(bucket).create_signed_url(
        path=storage_path,
        expires_in=expiry,
    )
    return result.get("signedURL") or result.get("signedUrl") or ""


# ── Delete ─────────────────────────────────────────────────────────

def delete_document(storage_path: str) -> None:
    """Remove a file from the storage bucket."""
    supabase = get_supabase_admin()
    supabase.storage.from_(BUCKET_NAME).remove([storage_path])
