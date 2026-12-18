from datetime import datetime

from pydantic import BaseModel


class AuditRowOut(BaseModel):
    id: str
    seq: int
    occurred_at: datetime
    actor_email: str
    actor_id: str | None = None
    actor_role: str | None = None
    actor_type: str
    action: str
    category: str | None = None
    outcome: str
    reason: str | None = None
    tenant_id: str | None = None
    tenant_name: str | None = None
    entity_type: str | None = None
    entity_id: str | None = None
    old_value: str | None = None
    new_value: str | None = None
    details: dict | None = None
    source_ip: str | None = None
    user_agent: str | None = None
    request_id: str | None = None
    is_legacy: bool = False
    row_hash: str | None = None
    summary: str


class AuditPage(BaseModel):
    items: list[AuditRowOut]
    has_more: bool
    # Pass this as before_seq to get the next (older) page. None when there is no more.
    next_before_seq: int | None = None
    # How many rows match the filters in all, so the screen can show the real number of pages. Set on the first page (no before_seq) only.
    total: int | None = None


class AuditVerifyOut(BaseModel):
    ok: bool
    checked: int
    head_seq: int | None = None
    head_hash: str | None = None
    first_bad_seq: int | None = None
    reason: str | None = None
    verified_at: datetime
