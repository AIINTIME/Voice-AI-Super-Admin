from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

from app.modules.support.store import MAX_CHAT_CHARS, MAX_REMARK_CHARS
from app.modules.tenants.schemas import TenantStatus

TicketStatus = Literal["open", "in-progress", "resolved"]
TicketPriority = Literal["high", "medium", "low"]


class TicketRow(BaseModel):
    """One line of the list. No chat text and no links: those are in the detail."""

    ticket_id: str
    tenant_id: str
    tenant_name: str
    tenant_status: TenantStatus
    title: str
    status: TicketStatus
    priority: TicketPriority
    date_created: datetime
    attachment_count: int
    message_count: int


class TicketFile(BaseModel):
    kind: Literal["image", "file"] | None
    file_name: str | None
    content_type: str | None
    size: int | None
    # A link that works for 15 minutes. None when the file's key cannot be read or the storage is not set up.
    url: str | None


class ChatMessageOut(BaseModel):
    seq: int | None
    sender: Literal["tenant", "support"] | None
    at: str | None
    text: str
    unreadable: bool


class RemarkOut(BaseModel):
    at: str
    author: str
    text: str


class TicketDetail(TicketRow):
    description: str
    files: list[TicketFile]
    chat: list[ChatMessageOut]
    remarks: list[RemarkOut]


class TicketChange(BaseModel):
    """What the Super Admin changes. At least one field. Nothing else can be changed from here."""

    model_config = ConfigDict(extra="forbid")

    status: TicketStatus | None = None
    priority: TicketPriority | None = None

    @model_validator(mode="after")
    def _something(self):
        if self.status is None and self.priority is None:
            raise ValueError("Send a status, a priority, or both")
        return self


class ChatIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=MAX_CHAT_CHARS)]


class RemarkIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=MAX_REMARK_CHARS)]
