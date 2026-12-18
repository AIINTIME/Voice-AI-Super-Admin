"""Reading the audit log: a filtered, paged list, an export, and the check of the chain. Nothing here writes except the export's own row."""

import csv
import io
import json
import re
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import String, cast, column, func, or_, select, table, text
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Session

from app.core.audit import write_audit
from app.modules.audit.registry import build_summary
from app.modules.audit.schemas import AuditPage, AuditRowOut, AuditVerifyOut
from app.modules.tenants.models import AuditLog

DEFAULT_LIMIT = 50
MAX_LIMIT = 200
MAX_EXPORT = 10000

_TENANTS = table("tenants", column("id", PG_UUID(as_uuid=True)), column("name", String))


@dataclass
class Filters:
    tenant_id: str | None = None
    category: str | None = None
    action: str | None = None
    actor: str | None = None
    outcome: str | None = None
    entity_type: str | None = None
    entity_id: str | None = None
    request_id: str | None = None
    date_from: str | None = None
    date_to: str | None = None
    q: str | None = None
    # Parsed once.
    _from: datetime | None = field(default=None, repr=False)
    _to: datetime | None = field(default=None, repr=False)

    def used(self) -> dict:
        """The filters that were set, for the export's own audit row."""
        names = ("tenant_id", "category", "action", "actor", "outcome", "entity_type", "entity_id", "request_id", "date_from", "date_to", "q")
        return {n: getattr(self, n) for n in names if getattr(self, n)}


def _bad(message: str) -> HTTPException:
    return HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=message)


def _parse_moment(value: str, name: str, end: bool) -> datetime:
    """An ISO date or date and time, read as UTC. A date alone as an end means the whole day, so it becomes the start of the next day."""
    try:
        moment = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        raise _bad(f"{name} must be an ISO date or date and time") from None
    if moment.tzinfo is None:
        moment = moment.replace(tzinfo=timezone.utc)
    if end and len(value) <= 10:
        moment += timedelta(days=1)
    return moment


def _like(value: str) -> str:
    return "%" + value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"


def _check(f: Filters) -> None:
    for name in ("tenant_id", "request_id"):
        value = getattr(f, name)
        if value:
            try:
                UUID(value)
            except ValueError:
                raise _bad(f"{name} is not a valid id") from None
    if f.date_from:
        f._from = _parse_moment(f.date_from, "date_from", end=False)
    if f.date_to:
        f._to = _parse_moment(f.date_to, "date_to", end=True)


def _apply(query, f: Filters):
    _check(f)
    if f.tenant_id:
        query = query.where(AuditLog.tenant_id == str(UUID(f.tenant_id)))
    if f.category:
        query = query.where(AuditLog.category == f.category)
    if f.action:
        query = query.where(AuditLog.action == f.action)
    if f.actor:
        query = query.where(AuditLog.actor_email.ilike(_like(f.actor), escape="\\"))
    if f.outcome:
        query = query.where(AuditLog.outcome == f.outcome)
    if f.entity_type:
        query = query.where(AuditLog.entity_type == f.entity_type)
    if f.entity_id:
        query = query.where(AuditLog.entity_id == f.entity_id)
    if f.request_id:
        query = query.where(AuditLog.request_id == UUID(f.request_id))
    if f._from:
        query = query.where(AuditLog.occurred_at >= f._from)
    if f._to:
        query = query.where(AuditLog.occurred_at < f._to)
    if f.q:
        pattern = _like(f.q.strip())
        by_tenant = select(cast(_TENANTS.c.id, String)).where(_TENANTS.c.name.ilike(pattern, escape="\\"))
        query = query.where(
            or_(
                AuditLog.actor_email.ilike(pattern, escape="\\"),
                AuditLog.action.ilike(pattern, escape="\\"),
                AuditLog.reason.ilike(pattern, escape="\\"),
                AuditLog.old_value.ilike(pattern, escape="\\"),
                AuditLog.new_value.ilike(pattern, escape="\\"),
                AuditLog.entity_id.ilike(pattern, escape="\\"),
                cast(AuditLog.details, String).ilike(pattern, escape="\\"),
                AuditLog.tenant_id.in_(by_tenant),
            )
        )
    return query


def _tenant_names(db: Session, rows: list[AuditLog]) -> dict[str, str]:
    ids = []
    for row in rows:
        if row.tenant_id:
            try:
                ids.append(str(UUID(row.tenant_id)))
            except ValueError:
                continue
    if not ids:
        return {}
    found = db.execute(text("SELECT id::text, name FROM tenants WHERE id = ANY(CAST(:ids AS uuid[]))"), {"ids": sorted(set(ids))}).all()
    return {str(i): n for i, n in found}


_ENTITY_SQL = {
    "provider": "SELECT p.id::text, p.display_name FROM sa_{k}_providers p WHERE p.id = ANY(CAST(:ids AS uuid[]))",
    "model": (
        "SELECT m.id::text, p.display_name || ' / ' || m.display_name FROM sa_{k}_models m "
        "JOIN sa_{k}_providers p ON p.id = m.provider_id WHERE m.id = ANY(CAST(:ids AS uuid[]))"
    ),
    "allocation": (
        "SELECT a.id::text, p.display_name || ' / ' || m.display_name FROM sa_tenant_{k}_allocations a "
        "JOIN sa_{k}_models m ON m.id = a.model_id JOIN sa_{k}_providers p ON p.id = m.provider_id WHERE a.id = ANY(CAST(:ids AS uuid[]))"
    ),
    "provider_allocation": (
        "SELECT a.id::text, p.display_name FROM sa_tenant_{k}_provider_allocations a "
        "JOIN sa_{k}_providers p ON p.id = a.provider_id WHERE a.id = ANY(CAST(:ids AS uuid[]))"
    ),
}
_ENTITY_TYPE = re.compile(r"^(llm|stt|tts)_(provider|model|allocation|provider_allocation)$")


def _targets(db: Session, rows: list[AuditLog]) -> dict[tuple[str, str], str]:
    """The names of the providers, models and allocations the rows are about, as they are now. A record that was deleted has no name here:
    its row keeps a copy in `details.target`. The table names come from the pattern above, never from the request."""
    wanted: dict[tuple[str, str], set[str]] = {}
    for row in rows:
        match = _ENTITY_TYPE.match(row.entity_type or "")
        if match and row.entity_id:
            try:
                wanted.setdefault(match.groups(), set()).add(str(UUID(row.entity_id)))
            except ValueError:
                continue
    found: dict[tuple[str, str], str] = {}
    for (kind, what), ids in wanted.items():
        for entity_id, name in db.execute(text(_ENTITY_SQL[what].replace("{k}", kind)), {"ids": sorted(ids)}).all():
            found[(f"{kind}_{what}", str(entity_id))] = name
    return found


def _out(row: AuditLog, names: dict[str, str], targets: dict[tuple[str, str], str]) -> AuditRowOut:
    tenant_name = names.get(row.tenant_id) if row.tenant_id else None
    target = (row.details or {}).get("target") or targets.get((row.entity_type or "", row.entity_id or ""))
    data = {
        "id": row.id,
        "seq": row.seq,
        "occurred_at": row.occurred_at,
        "actor_email": row.actor_email,
        "actor_id": row.actor_id,
        "actor_role": row.actor_role,
        "actor_type": row.actor_type,
        "action": row.action,
        "category": row.category,
        "outcome": row.outcome,
        "reason": row.reason,
        "tenant_id": row.tenant_id,
        "tenant_name": tenant_name,
        "entity_type": row.entity_type,
        "entity_id": row.entity_id,
        "old_value": row.old_value,
        "new_value": row.new_value,
        "details": row.details,
        "source_ip": str(row.source_ip) if row.source_ip else None,
        "user_agent": row.user_agent,
        "request_id": str(row.request_id) if row.request_id else None,
        "is_legacy": row.is_legacy,
        "row_hash": row.row_hash,
    }
    return AuditRowOut(**data, summary=build_summary(data, tenant_name, target))


def list_page(db: Session, f: Filters, limit: int, before_seq: int | None) -> AuditPage:
    limit = max(1, min(limit, MAX_LIMIT))
    query = _apply(select(AuditLog), f)
    if before_seq is not None:
        query = query.where(AuditLog.seq < before_seq)
    rows = list(db.scalars(query.order_by(AuditLog.seq.desc()).limit(limit + 1)))
    has_more = len(rows) > limit
    rows = rows[:limit]
    names, targets = _tenant_names(db, rows), _targets(db, rows)
    items = [_out(r, names, targets) for r in rows]
    # The count is taken once, with the first page; the screen keeps it while it reads older pages.
    total = db.scalar(select(func.count()).select_from(_apply(select(AuditLog.seq), f).subquery())) if before_seq is None else None
    return AuditPage(items=items, has_more=has_more, next_before_seq=items[-1].seq if has_more and items else None, total=total)


def head(db: Session) -> tuple[int | None, str | None]:
    row = db.execute(text("SELECT seq, row_hash FROM sa_audit_log ORDER BY seq DESC LIMIT 1")).first()
    return (row[0], row[1]) if row else (None, None)


def verify(db: Session, from_seq: int, to_seq: int | None) -> AuditVerifyOut:
    row = db.execute(text("SELECT ok, checked, head_seq, head_hash, first_bad_seq, reason FROM sa_audit_verify(:a, :b)"), {"a": from_seq, "b": to_seq}).mappings().one()
    return AuditVerifyOut(**row, verified_at=datetime.now(timezone.utc))


# ------------------------------------------------------------------------------------------------ export
_CSV_COLUMNS = (
    "seq", "occurred_at", "actor_email", "actor_role", "action", "category", "outcome", "tenant_id", "tenant_name", "entity_type",
    "entity_id", "old_value", "new_value", "reason", "source_ip", "request_id", "summary", "details", "row_hash",
)


def _cell(value) -> str:
    """One CSV cell. A cell that starts with =, +, - or @ would be read as a formula by a spreadsheet, so it gets a quote in front."""
    if value is None:
        return ""
    if isinstance(value, datetime):
        return value.astimezone(timezone.utc).isoformat()
    if isinstance(value, (dict, list)):
        value = json.dumps(value, separators=(",", ":"), sort_keys=True)
    text_value = str(value)
    return "'" + text_value if text_value[:1] in ("=", "+", "-", "@", "\t", "\r") else text_value


def export(db: Session, f: Filters, fmt: str, limit: int, actor: str) -> tuple[bytes, str, str, dict]:
    """The rows as CSV or JSON, oldest first. Writes one audit row for the export itself. Returns body, media type, file name, headers."""
    if fmt not in ("csv", "json"):
        raise _bad("format must be csv or json")
    limit = max(1, min(limit, MAX_EXPORT))
    rows = list(db.scalars(_apply(select(AuditLog), f).order_by(AuditLog.seq.desc()).limit(limit)))
    rows.reverse()
    names, targets = _tenant_names(db, rows), _targets(db, rows)
    out = [_out(r, names, targets) for r in rows]
    head_seq, head_hash = head(db)
    now = datetime.now(timezone.utc)
    stamp = now.strftime("%Y%m%d-%H%M%S")

    if fmt == "json":
        body = json.dumps(
            {"exported_at": now.isoformat(), "count": len(out), "head_seq": head_seq, "head_hash": head_hash, "rows": [r.model_dump(mode="json") for r in out]},
            indent=2,
        ).encode("utf-8")
        media = "application/json"
    else:
        buffer = io.StringIO()
        writer = csv.writer(buffer)
        writer.writerow(_CSV_COLUMNS)
        for r in out:
            data = r.model_dump()
            writer.writerow([_cell(data.get(c)) for c in _CSV_COLUMNS])
        body = buffer.getvalue().encode("utf-8-sig")
        media = "text/csv; charset=utf-8"

    write_audit(db, actor, "audit_exported", details={"format": fmt, "count": len(out), "filters": f.used(), "head_seq": head_seq})
    db.commit()
    headers = {
        "Content-Disposition": f'attachment; filename="audit-log-{stamp}.{fmt}"',
        "X-Audit-Head-Seq": str(head_seq or ""),
        "X-Audit-Head-Hash": head_hash or "",
        "X-Audit-Row-Count": str(len(out)),
        "Cache-Control": "no-store",
    }
    return body, media, f"audit-log-{stamp}.{fmt}", headers
