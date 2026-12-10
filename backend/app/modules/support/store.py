"""Rules and small helpers for the Super Admin side of support tickets.

The ticket is raised and kept by the tenant admin app in four tables: support_tickets, support_ticket_comments, support_ticket_attachments
and support_ticket_events. The Super Admin reads and answers those rows. What only the Super Admin keeps (remarks, its assignee, first
response time) is in sa_support_tickets, one row per ticket. See docs/support-tickets-contract.md.

Ticket id on screen: "HH-" plus support_tickets.number with at least four digits (number 1005 is HH-1005). The number is made by the
database. The API takes and returns this text, so the screens never see a uuid.

Files: the admin app stores each file in S3 and keeps its key in support_ticket_attachments.storage_key. The Super Admin only reads. A key is
used for a link only when it sits in the attachment's own tenant folder: "voiceai-ticket-attachments/<tenant_id>/images/" or ".../files/"
(or, until the backfill ends, the old "<tenant_id>_attachments/"). The name shown and downloaded is the filename column, never the key.
Comment text and file keys are plain text in the database today (as the admin app writes them). [TO CONFIRM] whether they get encrypted.
"""

import logging
import re
from datetime import datetime, timezone
from uuid import UUID

from app.core import s3

logger = logging.getLogger(__name__)

TICKET_ID_RE = re.compile(r"^HH-([0-9]{4,})$")
# The values the Super Admin may set. The admin app uses the same words.
STATUSES = ("open", "in-progress", "waiting-on-client", "resolved", "closed")
PRIORITIES = ("low", "medium", "high", "urgent")
# These two statuses end the ticket: resolved_at is set while the ticket is in one of them.
FINISHED = ("resolved", "closed")

MAX_CHAT_CHARS = 4000
MAX_REMARK_CHARS = 2000


# ------------------------------------------------------------------ ticket id
def display_id(number: int) -> str:
    return f"HH-{number:04d}"


def parse_ticket_id(ticket_id: str) -> int | None:
    """HH-1005 gives 1005. None when the text is not a ticket id."""
    m = TICKET_ID_RE.match(ticket_id or "")
    return int(m.group(1)) if m else None


# ------------------------------------------------------------------ files
ATTACHMENT_ROOT = "voiceai-ticket-attachments"
# Images go under images/, other files under files/.
ATTACHMENT_KINDS = ("images", "files")


def folder_name(tenant_id: UUID | str) -> str:
    """The old folder. Kept until the backfill is done and the 7-day hold has ended, then removed with legacy_folder_name."""
    return f"{tenant_id}_attachments"


def key_belongs_to(tenant_id: UUID | str, storage_key: str) -> bool:
    """True when the key sits in the tenant's own folder. Two shapes are accepted while the layout moves:
    new    voiceai-ticket-attachments/<tenant_id>/images/... or .../files/...
    legacy <tenant_id>_attachments/...   [TO REMOVE] after the backfill and the 7-day hold.
    The tenant id must be exactly the one given, so the caller must pass the attachment row's own tenant_id."""
    if not storage_key or not tenant_id or ".." in storage_key or "\\" in storage_key:
        return False
    if storage_key.startswith(folder_name(tenant_id) + "/"):
        return True
    return any(storage_key.startswith(f"{ATTACHMENT_ROOT}/{tenant_id}/{kind}/") for kind in ATTACHMENT_KINDS)


def file_kind(content_type: str | None) -> str:
    return "image" if (content_type or "").lower().startswith("image/") else "file"


def read_files(ticket_id: str, tenant_id: UUID | str, rows: list[dict]) -> list[dict]:
    """The files of a ticket as the screen needs them: name, kind, size and a link that works for 15 minutes.
    A file whose key is not under the tenant's folder, or that the storage cannot link, is listed without a link."""
    out = []
    for row in rows:
        item = {"kind": file_kind(row["content_type"]), "file_name": row["filename"], "content_type": row["content_type"], "size": row["size_bytes"], "url": None}
        # The key must match the attachment's own tenant_id column and the ticket's tenant. The key alone is never trusted.
        if str(row["tenant_id"]) == str(tenant_id) and key_belongs_to(row["tenant_id"], row["storage_key"]):
            try:
                item["url"] = s3.presigned_get_url(row["storage_key"], filename=row["filename"])
            except s3.StorageError:
                logger.warning("support ticket %s: an attachment link could not be made", ticket_id)
        else:
            logger.warning("support ticket %s: an attachment key is outside the tenant folder and was not linked", ticket_id)
        out.append(item)
    return out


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
