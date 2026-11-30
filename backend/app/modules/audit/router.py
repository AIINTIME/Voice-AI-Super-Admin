from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import require_super_admin
from app.modules.audit import registry, service
from app.modules.audit.schemas import AuditPage, AuditVerifyOut

router = APIRouter()


def _filters(
    tenant_id: str | None = Query(default=None, max_length=36),
    category: str | None = Query(default=None, max_length=24),
    action: str | None = Query(default=None, max_length=32),
    actor: str | None = Query(default=None, max_length=320),
    outcome: str | None = Query(default=None, max_length=10),
    entity_type: str | None = Query(default=None, max_length=32),
    entity_id: str | None = Query(default=None, max_length=36),
    request_id: str | None = Query(default=None, max_length=36),
    date_from: str | None = Query(default=None, max_length=40),
    date_to: str | None = Query(default=None, max_length=40),
    q: str | None = Query(default=None, max_length=100),
) -> service.Filters:
    return service.Filters(
        tenant_id=tenant_id, category=category, action=action, actor=actor, outcome=outcome, entity_type=entity_type,
        entity_id=entity_id, request_id=request_id, date_from=date_from, date_to=date_to, q=q,
    )


@router.get("/meta")
def meta(_: str = Depends(require_super_admin)) -> dict:
    """The categories, outcomes and actions (with their plain labels) for the screen's filters."""
    return registry.meta()


@router.get("", response_model=AuditPage)
def list_logs(
    filters: service.Filters = Depends(_filters),
    limit: int = Query(default=service.DEFAULT_LIMIT, ge=1, le=service.MAX_LIMIT),
    before_seq: int | None = Query(default=None, ge=1),
    _: str = Depends(require_super_admin),
    db: Session = Depends(get_db),
) -> AuditPage:
    """The audit log, newest first. Pass the last page's next_before_seq as before_seq to read the next, older page."""
    return service.list_page(db, filters, limit, before_seq)


@router.get("/export")
def export_logs(
    filters: service.Filters = Depends(_filters),
    format: str = Query(default="csv", max_length=4),
    limit: int = Query(default=5000, ge=1, le=service.MAX_EXPORT),
    actor: str = Depends(require_super_admin),
    db: Session = Depends(get_db),
) -> Response:
    """The filtered log as a CSV or JSON file, oldest first, with the head of the chain in the headers. The export is itself logged."""
    body, media, _name, headers = service.export(db, filters, format, limit, actor)
    return Response(content=body, media_type=media, headers=headers)


@router.get("/verify", response_model=AuditVerifyOut)
def verify_chain(
    from_seq: int = Query(default=1, ge=1),
    to_seq: int | None = Query(default=None, ge=1),
    _: str = Depends(require_super_admin),
    db: Session = Depends(get_db),
) -> AuditVerifyOut:
    """Walk the chain of fingerprints and say whether every row is as it was written. If not, the first bad row is named."""
    return service.verify(db, from_seq, to_seq)
