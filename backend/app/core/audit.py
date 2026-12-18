"""One place that writes sa_audit_log. It queues the row on the caller's session and does not commit.

Rows hold who, what, which record, short before/after labels, and (new) the full before and after as JSON in `details`, plus where the
request came from. Never put a secret in them. `details` is cleaned here as a second guard: a key that looks like a secret is replaced,
and long values are cut. The call sites still decide what goes in, and only put in fields that are safe.

The rows are queued on the session and added just before the commit (see _queue_before_commit). The insert then happens as the LAST step
of the transaction, so the chain lock in the database is held for a moment only, after every other lock of the transaction is taken.
That keeps two Super Admin saves from waiting on each other in a circle (a deadlock). A rollback drops the queued rows, as before.
"""

import json
import logging
import os
import time
import uuid
from datetime import date, datetime
from decimal import Decimal
from uuid import UUID

from sqlalchemy import event
from sqlalchemy.orm import Session

from app.core import audit_context
from app.modules.tenants.models import AuditLog

logger = logging.getLogger(__name__)

PENDING_KEY = "sa_audit_pending"
APP_VERSION = os.getenv("APP_VERSION", "1.0.0")[:32]

# A key with one of these in its name never reaches the log, whatever the value.
_BLOCKED_PARTS = ("password", "passwd", "secret", "api_key", "apikey", "authorization", "credential", "private_key", "encrypted", "nonce", "bearer")
_BLOCKED_EXACT = ("token", "key", "hash")
MAX_TEXT = 300
MAX_ITEMS = 50
MAX_DEPTH = 5
MAX_DETAILS_BYTES = 8000

_TENANT = ("password_generated", "password_regenerated", "status_changed", "password_emailed", "password_email_failed", "data_retention_changed")


def category_for(action: str) -> str:
    """The group an action belongs to. The same rules, in the same order, as sa_audit_category() in the database (a test keeps them equal)."""
    if action in _TENANT:
        return "tenant"
    if action in ("page_enabled", "page_disabled", "access_level_changed") or action.endswith("_access_denied"):
        return "access"
    if action.endswith("_palloc_limit") or action.endswith("_palloc_unit") or action.endswith("_balance_updated"):
        return "tokens"
    if "_palloc_" in action or "_alloc_" in action:
        return "allocation"
    if "_key_" in action or "_cred_" in action or "_credit_" in action:
        return "key"
    if "_model_" in action:
        return "model"
    if "_provider_" in action or "_version_" in action:
        return "provider"
    if action in ("change_refused", "audit_exported"):
        return "audit"
    return "other"


def _blocked(key: str) -> bool:
    name = key.lower()
    return name in _BLOCKED_EXACT or name.endswith("_token") or any(part in name for part in _BLOCKED_PARTS)


def _clean(value, depth: int):
    if value is None or isinstance(value, (bool, int, float)):
        return value
    if isinstance(value, str):
        return value if len(value) <= MAX_TEXT else value[:MAX_TEXT] + "..."
    if isinstance(value, (Decimal, UUID)):
        return str(value)
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    if depth >= MAX_DEPTH:
        return "..."
    if isinstance(value, dict):
        return {str(k): ("[removed]" if _blocked(str(k)) else _clean(v, depth + 1)) for k, v in list(value.items())[:MAX_ITEMS]}
    if isinstance(value, (list, tuple)):
        return [_clean(v, depth + 1) for v in list(value)[:MAX_ITEMS]]
    if isinstance(value, (set, frozenset)):
        return sorted(_clean(v, depth + 1) for v in value)[:MAX_ITEMS]
    return str(value)[:MAX_TEXT]


def clean_details(details: dict | None) -> dict | None:
    """The details as JSON-safe data with no secret-looking key, cut to a sane size. None stays None."""
    if not details:
        return None
    cleaned = _clean(details, 0)
    if len(json.dumps(cleaned)) > MAX_DETAILS_BYTES:
        return {"truncated": True, "keys": sorted(cleaned)[:MAX_ITEMS]}
    return cleaned


def diff_fields(before: dict, after: dict) -> dict:
    """The fields whose value differs, as {"field": {"old": ..., "new": ...}}. Pass only fields that are safe to log."""
    return {name: {"old": before.get(name), "new": value} for name, value in after.items() if before.get(name) != value}


def write_audit(
    db: Session,
    actor: str,
    action: str,
    *,
    tenant_id: UUID | str | None = None,
    entity_type: str | None = None,
    entity_id: UUID | str | None = None,
    old: str | None = None,
    new: str | None = None,
    details: dict | None = None,
    outcome: str = "success",
    reason: str | None = None,
    snapshot: dict | None = None,
    category: str | None = None,
) -> None:
    """Queue one audit row on the session. It is added just before the commit and dropped on a rollback.

    old and new are short labels (cut at 64 characters). details holds the full before and after for the record as JSON.
    The request context (request id, IP, browser) is read from the current request.
    """
    ctx = audit_context.current()
    row = {
        "id": str(uuid.uuid4()),
        "actor_email": actor,
        "action": action,
        "category": category or category_for(action),
        "outcome": outcome,
        "reason": reason[:200] if reason else None,
        "tenant_id": str(tenant_id) if tenant_id else None,
        "entity_type": entity_type,
        "entity_id": str(entity_id) if entity_id else None,
        "old_value": old[:64] if old else None,
        "new_value": new[:64] if new else None,
        "details": clean_details(details),
        "snapshot": snapshot,
        "created_at": int(time.time()),  # the database trigger replaces it with its own clock
        "actor_id": ctx.actor_id,
        "actor_role": ctx.actor_role,
        "actor_type": "user",
        "source_ip": ctx.source_ip,
        "user_agent": ctx.user_agent,
        "request_id": ctx.request_id,
        "app_version": APP_VERSION,
    }
    if not db.in_transaction():
        # A rollback with no transaction begun fires no event, so the queued row would survive it. Begin one (it connects only when used).
        db.begin()
    db.info.setdefault(PENDING_KEY, []).append(row)


@event.listens_for(Session, "before_commit")
def _queue_before_commit(session: Session) -> None:
    for row in session.info.pop(PENDING_KEY, None) or ():
        session.add(AuditLog(**row))


@event.listens_for(Session, "after_soft_rollback")
def _drop_after_rollback(session: Session, previous_transaction) -> None:
    session.info.pop(PENDING_KEY, None)
