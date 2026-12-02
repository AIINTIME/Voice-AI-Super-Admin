"""The shared rules for a support ticket: file checks, where files go in S3, and how chat and file keys are encrypted.

The tenant app (Hi and Hello) raises tickets and the Super Admin reads them. Both write the same table, so both must follow these rules.
create_ticket() below is the reference for the tenant side. docs/support-tickets-contract.md describes the same rules in words.

S3 layout, in the bucket named by AWS_S3_BUCKET:

    <tenant_id>_attachments/images/HH-0023_image_1.png
    <tenant_id>_attachments/files/HH-0023_file_1.pdf

The number counts the files of that kind on the ticket, so two images do not overwrite each other. The original extension is kept.

attachment_details (JSONB):

    {"folder_name": "<tenant_id>_attachments",
     "files": [{"kind": "image", "file_name": "error.png", "content_type": "image/png", "size": 20480,
                "key_enc": "<base64 ciphertext>", "nonce": "<base64>"}]}

key_enc is the S3 object key, encrypted with app.core.crypto.encrypt_for_tenant (AES-256-GCM). The key is derived for the tenant from
PII_ENCRYPTION_MASTER_KEY (HKDF-SHA256, info "hi-hello:pii:<tenant_id>"). The associated data is "<ticket_id>:file:<kind>:<n>".

live_chat (JSONB), one element per message, in order:

    {"seq": 1, "sender": "tenant" | "support", "at": "<ISO time, UTC>", "text_enc": "<base64>", "nonce": "<base64>"}

Only the text is encrypted. The associated data is "<ticket_id>:chat:<seq>", so a message moved to another ticket or position cannot be read.
Whoever appends a message locks the ticket row first (SELECT ... FOR UPDATE), so two writers never take the same seq.
"""

import base64
import json
import logging
import re
from dataclasses import dataclass
from datetime import datetime, timezone
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core import crypto, s3

logger = logging.getLogger(__name__)

TICKET_ID_RE = re.compile(r"^HH-[0-9]{4,}$")
STATUSES = ("open", "in-progress", "resolved")
PRIORITIES = ("high", "medium", "low")
SENDERS = ("tenant", "support")

MAX_FILE_BYTES = 10 * 1024 * 1024
MAX_FILES = 5
MAX_CHAT_CHARS = 4000
MAX_REMARK_CHARS = 2000

# extension -> (kind, content type, what the first bytes must look like)
_IMAGE = {"png": "image/png", "jpg": "image/jpeg", "jpeg": "image/jpeg", "gif": "image/gif", "webp": "image/webp"}
_FILE = {
    "pdf": "application/pdf",
    "txt": "text/plain",
    "csv": "text/csv",
    "log": "text/plain",
    "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "zip": "application/zip",
}
_TEXT_EXT = ("txt", "csv", "log")
_ZIP_EXT = ("docx", "xlsx", "zip")


class AttachmentError(ValueError):
    """The file is not accepted. The message is safe to show to the person who raised the ticket."""


@dataclass(frozen=True)
class CheckedFile:
    file_name: str
    kind: str  # "image" or "file"
    ext: str
    content_type: str
    data: bytes


def _magic_ok(ext: str, data: bytes) -> bool:
    if ext == "png":
        return data.startswith(b"\x89PNG\r\n\x1a\n")
    if ext in ("jpg", "jpeg"):
        return data.startswith(b"\xff\xd8\xff")
    if ext == "gif":
        return data.startswith((b"GIF87a", b"GIF89a"))
    if ext == "webp":
        return data[:4] == b"RIFF" and data[8:12] == b"WEBP"
    if ext == "pdf":
        return data.startswith(b"%PDF-")
    if ext in _ZIP_EXT:
        return data.startswith(b"PK\x03\x04")
    if ext in _TEXT_EXT:
        if b"\x00" in data:
            return False
        try:
            data.decode("utf-8")
        except UnicodeDecodeError:
            return False
        return True
    return False


def clean_name(name: str) -> str:
    """The name shown to people: no folders, no control characters, at most 120 characters."""
    base = re.split(r"[\\/]", name or "")[-1]
    base = re.sub(r"[\x00-\x1f\x7f]", "", base).strip()
    return base[:120]


def check_file(file_name: str, data: bytes) -> CheckedFile:
    """Accept a file only when the extension is allowed, the size is within the limit and the first bytes match that type.
    The type is decided from the bytes, never from what the browser said."""
    name = clean_name(file_name)
    ext = name.rsplit(".", 1)[-1].lower() if "." in name else ""
    if not name or ext not in {**_IMAGE, **_FILE}:
        raise AttachmentError("This file type is not allowed")
    if not data:
        raise AttachmentError("The file is empty")
    if len(data) > MAX_FILE_BYTES:
        raise AttachmentError(f"A file can be at most {MAX_FILE_BYTES // (1024 * 1024)} MB")
    if not _magic_ok(ext, data):
        raise AttachmentError("The file does not match its type")
    if ext in _IMAGE:
        return CheckedFile(name, "image", ext, _IMAGE[ext], data)
    return CheckedFile(name, "file", ext, _FILE[ext], data)


def folder_name(tenant_id: UUID | str) -> str:
    return f"{tenant_id}_attachments"


def object_key(tenant_id: UUID | str, ticket_id: str, kind: str, n: int, ext: str) -> str:
    sub = "images" if kind == "image" else "files"
    return f"{folder_name(tenant_id)}/{sub}/{ticket_id}_{kind}_{n}.{ext}"


def _b64(raw: bytes) -> str:
    return base64.b64encode(raw).decode("ascii")


def _unb64(value: str) -> bytes:
    return base64.b64decode(value.encode("ascii"), validate=True)


def _file_aad(ticket_id: str, kind: str, n: int) -> str:
    return f"{ticket_id}:file:{kind}:{n}"


def _chat_aad(ticket_id: str, seq: int) -> str:
    return f"{ticket_id}:chat:{seq}"


def store_files(tenant_id: UUID | str, ticket_id: str, files: list[CheckedFile]) -> tuple[dict | None, list[str]]:
    """Upload the files. Returns (the attachment_details to save, the S3 keys stored) so the caller can remove them if a later step fails.
    If one upload fails here, the ones already stored are removed before the error is raised."""
    if not files:
        return None, []
    entries, stored, counts = [], [], {"image": 0, "file": 0}
    try:
        for f in files:
            counts[f.kind] += 1
            n = counts[f.kind]
            key = object_key(tenant_id, ticket_id, f.kind, n, f.ext)
            s3.put_object(key, f.data, f.content_type)
            stored.append(key)
            enc, nonce = crypto.encrypt_for_tenant(key, str(tenant_id), _file_aad(ticket_id, f.kind, n))
            entries.append(
                {"kind": f.kind, "file_name": f.file_name, "content_type": f.content_type, "size": len(f.data), "key_enc": _b64(enc), "nonce": _b64(nonce)}
            )
    except Exception:
        s3.delete_objects(stored)
        raise
    return {"folder_name": folder_name(tenant_id), "files": entries}, stored


def file_number(details: dict, entry: dict) -> int:
    """The 1-based position of a file among the files of its kind."""
    same = [e for e in details.get("files", []) if e.get("kind") == entry.get("kind")]
    return same.index(entry) + 1


def read_files(ticket_id: str, tenant_id: UUID | str, details: dict | None) -> list[dict]:
    """The files of a ticket as the screen needs them: name, kind, size and a link that works for 15 minutes.
    A file whose key cannot be decrypted is listed without a link (and the problem is logged without any secret)."""
    out = []
    for entry in (details or {}).get("files", []):
        item = {"kind": entry.get("kind"), "file_name": entry.get("file_name"), "content_type": entry.get("content_type"), "size": entry.get("size"), "url": None}
        try:
            key = crypto.decrypt_for_tenant(_unb64(entry["key_enc"]), _unb64(entry["nonce"]), str(tenant_id), _file_aad(ticket_id, entry["kind"], file_number(details, entry)))
            item["url"] = s3.presigned_get_url(key, filename=entry.get("file_name"))
        except (crypto.CryptoError, s3.StorageError, KeyError, ValueError):
            logger.warning("support ticket %s: an attachment link could not be made", ticket_id)
        out.append(item)
    return out


# ------------------------------------------------------------------ chat
def encrypt_message(ticket_id: str, tenant_id: UUID | str, seq: int, sender: str, message: str, at: datetime | None = None) -> dict:
    if sender not in SENDERS:
        raise ValueError("sender must be 'tenant' or 'support'")
    message = (message or "").strip()
    if not message:
        raise ValueError("The message is empty")
    if len(message) > MAX_CHAT_CHARS:
        raise ValueError(f"A message can be at most {MAX_CHAT_CHARS} characters")
    enc, nonce = crypto.encrypt_for_tenant(message, str(tenant_id), _chat_aad(ticket_id, seq))
    when = (at or datetime.now(timezone.utc)).astimezone(timezone.utc).isoformat(timespec="seconds")
    return {"seq": seq, "sender": sender, "at": when, "text_enc": _b64(enc), "nonce": _b64(nonce)}


def read_chat(ticket_id: str, tenant_id: UUID | str, live_chat: list | None) -> list[dict]:
    """The chat as plain messages. A message that cannot be decrypted is shown as an error line, not as a 500."""
    out = []
    for m in live_chat or []:
        base = {"seq": m.get("seq"), "sender": m.get("sender"), "at": m.get("at")}
        try:
            out.append({**base, "text": crypto.decrypt_for_tenant(_unb64(m["text_enc"]), _unb64(m["nonce"]), str(tenant_id), _chat_aad(ticket_id, int(m["seq"]))), "unreadable": False})
        except (crypto.CryptoError, KeyError, ValueError, TypeError):
            logger.warning("support ticket %s: chat message %s could not be decrypted", ticket_id, m.get("seq"))
            out.append({**base, "text": "This message could not be read.", "unreadable": True})
    return out


def append_message(db: Session, ticket_id: str, sender: str, message: str) -> dict | None:
    """Add one message to the end of a ticket's chat. Locks the ticket row so two writers never take the same seq.
    Returns the stored message (still encrypted), or None when the ticket does not exist. The caller commits."""
    row = db.execute(text("SELECT tenant_id, live_chat FROM sa_support_tickets WHERE ticket_id = :t FOR UPDATE"), {"t": ticket_id}).first()
    if row is None:
        return None
    existing = row[1] or []
    entry = encrypt_message(ticket_id, row[0], len(existing) + 1, sender, message)
    db.execute(
        text("UPDATE sa_support_tickets SET live_chat = CAST(:chat AS jsonb) WHERE ticket_id = :t"),
        {"chat": json.dumps(existing + [entry], separators=(",", ":")), "t": ticket_id},
    )
    return entry


# ------------------------------------------------------------------ remarks
REMARK_SEPARATOR = "\n---\n"


def add_remark_text(existing: str | None, actor: str, message: str, at: datetime | None = None) -> str:
    """Append one remark. A remark is a header line "[YYYY-MM-DD HH:MM UTC] who" and its text. Remarks are split by a line with three dashes."""
    message = (message or "").strip()
    if not message:
        raise ValueError("The remark is empty")
    if len(message) > MAX_REMARK_CHARS:
        raise ValueError(f"A remark can be at most {MAX_REMARK_CHARS} characters")
    message = "\n".join("- - -" if line.strip() == "---" else line for line in message.splitlines())
    when = (at or datetime.now(timezone.utc)).astimezone(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    who = re.sub(r"[\r\n\[\]]", "", actor)[:320]
    block = f"[{when}] {who}\n{message}"
    return f"{existing}{REMARK_SEPARATOR}{block}" if existing else block


def read_remarks(remarks: str | None) -> list[dict]:
    out = []
    for block in (remarks or "").split(REMARK_SEPARATOR):
        header, _, body = block.partition("\n")
        m = re.match(r"^\[([^\]]+)\] (.*)$", header)
        if not block.strip():
            continue
        out.append({"at": m.group(1) if m else "", "author": m.group(2) if m else "", "text": body if m else block})
    return out


# ------------------------------------------------------------------ the reference for the tenant app
def create_ticket(
    db: Session, tenant_id: UUID | str, title: str, description: str, priority: str = "medium",
    files: list[tuple[str, bytes]] | None = None,
) -> str:
    """Raise a ticket the way the tenant app must: insert the row (the database makes ticket_id), store the files in S3 under that id,
    then save the encrypted file keys. One transaction. If anything fails, the row is rolled back and the stored files are removed.
    Returns the ticket_id."""
    if priority not in PRIORITIES:
        raise ValueError("priority must be high, medium or low")
    if len(files or []) > MAX_FILES:
        raise AttachmentError(f"A ticket can have at most {MAX_FILES} files")
    checked = [check_file(name, data) for name, data in files or []]
    stored: list[str] = []
    try:
        ticket_id = db.execute(
            text("INSERT INTO sa_support_tickets (tenant_id, title, description, priority) VALUES (:t, :ti, :d, :p) RETURNING ticket_id"),
            {"t": str(tenant_id), "ti": title.strip(), "d": description.strip(), "p": priority},
        ).scalar_one()
        details, stored = store_files(tenant_id, ticket_id, checked)
        if details:
            db.execute(
                text("UPDATE sa_support_tickets SET attachment_details = CAST(:d AS jsonb) WHERE ticket_id = :t"),
                {"d": json.dumps(details, separators=(",", ":")), "t": ticket_id},
            )
        db.commit()
    except Exception:
        db.rollback()
        s3.delete_objects(stored)
        raise
    return ticket_id
