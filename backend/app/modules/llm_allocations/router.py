from uuid import UUID

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import require_super_admin
from app.modules.llm_allocations import service
from app.modules.llm_allocations.schemas import (
    AllocationCreate,
    AllocationOut,
    AllocationStatus,
    AllocationUpdate,
    TenantModelsOut,
    TenantModelsSave,
)
from app.modules.llm_registry import access
from app.modules.llm_registry.schemas import AvailableModelOut

# Super Admin only. The tenant comes from the URL the Super Admin chose, never from a request body.
router = APIRouter()


@router.get("/tenants/{tenant_id}/llm-allocations", response_model=list[AllocationOut])
def list_allocations(tenant_id: UUID, _: str = Depends(require_super_admin), db: Session = Depends(get_db)) -> list[AllocationOut]:
    return service.list_allocations(db, tenant_id)


@router.post("/tenants/{tenant_id}/llm-allocations", response_model=AllocationOut, status_code=201)
def create_allocation(
    tenant_id: UUID, payload: AllocationCreate, actor: str = Depends(require_super_admin), db: Session = Depends(get_db)
) -> AllocationOut:
    return service.create_allocation(db, tenant_id, payload, actor)


@router.get("/tenants/{tenant_id}/llm-models", response_model=TenantModelsOut)
def get_tenant_models(tenant_id: UUID, _: str = Depends(require_super_admin), db: Session = Depends(get_db)) -> TenantModelsOut:
    """Every model from the registry with this tenant's on/off for each. Feeds the Agent Config page."""
    return service.list_tenant_models(db, tenant_id)


@router.put("/tenants/{tenant_id}/llm-models", response_model=TenantModelsOut)
def save_tenant_models(
    tenant_id: UUID, payload: TenantModelsSave, actor: str = Depends(require_super_admin), db: Session = Depends(get_db)
) -> TenantModelsOut:
    """Save the models staged on the Agent Config page, in one transaction."""
    return service.save_tenant_models(db, tenant_id, payload.enabled, actor)


@router.get("/tenants/{tenant_id}/llm-available-models", response_model=list[AvailableModelOut])
def preview_available_models(
    tenant_id: UUID, _: str = Depends(require_super_admin), db: Session = Depends(get_db)
) -> list[AvailableModelOut]:
    """What this tenant can use right now, by the one access rule in the database. A preview for the Super Admin."""
    return access.list_available_models(db, tenant_id)


@router.patch("/llm-allocations/{allocation_id}", response_model=AllocationOut)
def update_allocation(
    allocation_id: UUID, payload: AllocationUpdate, actor: str = Depends(require_super_admin), db: Session = Depends(get_db)
) -> AllocationOut:
    return service.update_allocation(db, allocation_id, payload, actor)


@router.patch("/llm-allocations/{allocation_id}/status", response_model=AllocationOut)
def set_allocation_status(
    allocation_id: UUID, payload: AllocationStatus, actor: str = Depends(require_super_admin), db: Session = Depends(get_db)
) -> AllocationOut:
    return service.set_allocation_status(db, allocation_id, payload.is_enabled, actor)
