from uuid import UUID

from fastapi import APIRouter, Depends, Response
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import require_super_admin
from app.modules.stt_allocations import service
from app.modules.stt_allocations.schemas import (
    AllocationCreate,
    AllocationOut,
    AllocationStatus,
    BulkResult,
    BulkSave,
    LimitsSave,
    ModelTenantOut,
    ModelTenantsBulk,
    ModelTenantsResult,
    TenantProviderOut,
)

# Super Admin only. The tenant comes from the URL the Super Admin chose, never from a request body.
router = APIRouter()


@router.get("/tenants/{tenant_id}/stt-allocations", response_model=list[AllocationOut])
def list_allocations(tenant_id: UUID, _: str = Depends(require_super_admin), db: Session = Depends(get_db)) -> list[AllocationOut]:
    return service.list_allocations(db, tenant_id)


@router.post("/tenants/{tenant_id}/stt-allocations", response_model=AllocationOut, status_code=201)
def create_allocation(
    tenant_id: UUID,
    payload: AllocationCreate,
    response: Response,
    actor: str = Depends(require_super_admin),
    db: Session = Depends(get_db),
) -> AllocationOut:
    """Give a model to a tenant. Asking again is safe: it returns the existing allocation (200) and changes nothing."""
    out, created = service.create_allocation(db, tenant_id, payload.model_id, payload.is_enabled, actor)
    if not created:
        response.status_code = 200
    return out


# Declared before the {allocation_id} routes so "bulk" is never read as an id.
@router.put("/tenants/{tenant_id}/stt-allocations/bulk", response_model=BulkResult)
def save_tenant_allocations(
    tenant_id: UUID, payload: BulkSave, actor: str = Depends(require_super_admin), db: Session = Depends(get_db)
) -> BulkResult:
    """Give providers to one tenant and switch several models on or off. All or nothing. Providers first. Only what was sent is touched."""
    return service.save_tenant_allocations(db, tenant_id, payload.enabled, actor, payload.providers)


@router.get("/tenants/{tenant_id}/stt-providers", response_model=list[TenantProviderOut])
def list_tenant_providers(tenant_id: UUID, _: str = Depends(require_super_admin), db: Session = Depends(get_db)) -> list[TenantProviderOut]:
    """Every provider with whether it is given to this tenant, its amount in the provider's unit, and what is left of the account."""
    return service.list_tenant_providers(db, tenant_id)


@router.put("/tenants/{tenant_id}/stt-limits", response_model=list[TenantProviderOut])
def save_tenant_limits(
    tenant_id: UUID, payload: LimitsSave, actor: str = Depends(require_super_admin), db: Session = Depends(get_db)
) -> list[TenantProviderOut]:
    """Save the amounts staged on the Tokens page, in one transaction. The tenants together stay inside the provider's balance."""
    return service.save_tenant_limits(db, tenant_id, payload.limits, actor)


@router.patch("/tenants/{tenant_id}/stt-allocations/{allocation_id}", response_model=AllocationOut)
def set_allocation_status(
    tenant_id: UUID,
    allocation_id: UUID,
    payload: AllocationStatus,
    actor: str = Depends(require_super_admin),
    db: Session = Depends(get_db),
) -> AllocationOut:
    return service.set_allocation_status(db, tenant_id, allocation_id, payload.is_enabled, actor)


@router.delete("/tenants/{tenant_id}/stt-allocations/{allocation_id}", status_code=204)
def delete_allocation(
    tenant_id: UUID, allocation_id: UUID, actor: str = Depends(require_super_admin), db: Session = Depends(get_db)
) -> Response:
    service.delete_allocation(db, tenant_id, allocation_id, actor)
    return Response(status_code=204)


@router.get("/stt/models/{model_id}/tenants", response_model=list[ModelTenantOut])
def list_model_tenants(model_id: UUID, _: str = Depends(require_super_admin), db: Session = Depends(get_db)) -> list[ModelTenantOut]:
    """Every tenant, with whether this model is given to it."""
    return service.list_model_tenants(db, model_id)


@router.post("/stt/models/{model_id}/tenants/bulk", response_model=ModelTenantsResult)
def save_model_tenants(
    model_id: UUID, payload: ModelTenantsBulk, actor: str = Depends(require_super_admin), db: Session = Depends(get_db)
) -> ModelTenantsResult:
    """Give one model to several tenants, or take it away. All or nothing."""
    return service.save_model_tenants(db, model_id, payload.enabled, actor)
