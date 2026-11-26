from uuid import UUID

from fastapi import APIRouter, Depends, Response
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import require_super_admin
from app.modules.llm_registry import service
from app.modules.llm_registry.schemas import (
    CredentialSet,
    DeprecateRequest,
    ModelCreate,
    ModelOut,
    ModelUpdate,
    ProviderCreate,
    ProviderOut,
    ProviderUpdate,
    StatusRequest,
    ValidateResult,
)

# Every route here is Super Admin only. None returns a key, a ciphertext or a nonce.
router = APIRouter()


def _no_store(response: Response) -> None:
    response.headers["Cache-Control"] = "no-store"
    response.headers["Pragma"] = "no-cache"


# ---------------------------------------------------------------- providers
@router.get("/providers", response_model=list[ProviderOut])
def list_providers(_: str = Depends(require_super_admin), db: Session = Depends(get_db)) -> list[ProviderOut]:
    return service.list_providers(db)


@router.post("/providers", response_model=ProviderOut, status_code=201)
def create_provider(payload: ProviderCreate, actor: str = Depends(require_super_admin), db: Session = Depends(get_db)) -> ProviderOut:
    return service.create_provider(db, payload, actor)


@router.get("/providers/{provider_id}", response_model=ProviderOut)
def get_provider(provider_id: UUID, _: str = Depends(require_super_admin), db: Session = Depends(get_db)) -> ProviderOut:
    return service.get_provider(db, provider_id)


@router.patch("/providers/{provider_id}", response_model=ProviderOut)
def update_provider(
    provider_id: UUID, payload: ProviderUpdate, actor: str = Depends(require_super_admin), db: Session = Depends(get_db)
) -> ProviderOut:
    return service.update_provider(db, provider_id, payload, actor)


@router.patch("/providers/{provider_id}/status", response_model=ProviderOut)
def set_provider_status(
    provider_id: UUID, payload: StatusRequest, actor: str = Depends(require_super_admin), db: Session = Depends(get_db)
) -> ProviderOut:
    """Switch a provider on or off. Its models keep their own status."""
    return service.set_provider_status(db, provider_id, payload.is_active, actor)


# --------------------------------------------------------------- credential
@router.put("/providers/{provider_id}/credential", response_model=ProviderOut)
def set_credential(
    provider_id: UUID,
    payload: CredentialSet,
    response: Response,
    actor: str = Depends(require_super_admin),
    db: Session = Depends(get_db),
) -> ProviderOut:
    """Write only. Stores the key encrypted. The reply never contains it."""
    _no_store(response)
    return service.set_credential(db, provider_id, payload, actor)


@router.delete("/providers/{provider_id}/credential", response_model=ProviderOut)
def remove_credential(provider_id: UUID, actor: str = Depends(require_super_admin), db: Session = Depends(get_db)) -> ProviderOut:
    return service.remove_credential(db, provider_id, actor)


@router.post("/providers/{provider_id}/credential/validate", response_model=ValidateResult)
def validate_credential(
    provider_id: UUID, response: Response, actor: str = Depends(require_super_admin), db: Session = Depends(get_db)
) -> ValidateResult:
    """Makes one read-only call to the provider with the stored key."""
    _no_store(response)
    return service.validate_credential(db, provider_id, actor)


# ------------------------------------------------------------------- models
@router.get("/models", response_model=list[ModelOut])
def list_models(provider_id: UUID | None = None, _: str = Depends(require_super_admin), db: Session = Depends(get_db)) -> list[ModelOut]:
    return service.list_models(db, provider_id)


@router.post("/models", response_model=ModelOut, status_code=201)
def create_model(payload: ModelCreate, actor: str = Depends(require_super_admin), db: Session = Depends(get_db)) -> ModelOut:
    return service.create_model(db, payload, actor)


@router.get("/models/{model_id}", response_model=ModelOut)
def get_model(model_id: UUID, _: str = Depends(require_super_admin), db: Session = Depends(get_db)) -> ModelOut:
    return service.get_model(db, model_id)


@router.patch("/models/{model_id}", response_model=ModelOut)
def update_model(
    model_id: UUID, payload: ModelUpdate, actor: str = Depends(require_super_admin), db: Session = Depends(get_db)
) -> ModelOut:
    return service.update_model(db, model_id, payload, actor)


@router.patch("/models/{model_id}/status", response_model=ModelOut)
def set_model_status(
    model_id: UUID, payload: StatusRequest, actor: str = Depends(require_super_admin), db: Session = Depends(get_db)
) -> ModelOut:
    return service.set_model_status(db, model_id, payload.is_active, actor)


@router.patch("/models/{model_id}/deprecate", response_model=ModelOut)
def set_model_deprecated(
    model_id: UUID, payload: DeprecateRequest, actor: str = Depends(require_super_admin), db: Session = Depends(get_db)
) -> ModelOut:
    return service.set_model_deprecated(db, model_id, payload.is_deprecated, actor)
