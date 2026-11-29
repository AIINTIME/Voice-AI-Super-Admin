from uuid import UUID

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import require_super_admin
from app.modules.stt import service, setup
from app.modules.stt.schemas import (
    DeleteImpact,
    DeleteResult,
    DeprecateRequest,
    KeySet,
    ModelOut,
    ModelUpdate,
    ProviderOut,
    ProviderUpdate,
    SetupRequest,
    SetupResult,
    StatusRequest,
    VersionOut,
)

# Every route here is Super Admin only. None returns an API key, a ciphertext or a nonce. None calls a provider.
router = APIRouter()


def _no_store(response: Response) -> None:
    response.headers["Cache-Control"] = "no-store"
    response.headers["Pragma"] = "no-cache"


# ---------------------------------------- save a provider, its key and its models
@router.post("/providers/setup", response_model=SetupResult)
def setup_stt(
    payload: SetupRequest, response: Response, actor: str = Depends(require_super_admin), db: Session = Depends(get_db)
) -> SetupResult:
    """Save a provider (new, or one that exists), its API key, its versions and their model names, exactly as typed. Nothing is checked with the provider.
    The reply never contains the key."""
    _no_store(response)
    return setup.setup_stt(db, payload, actor)


# ---------------------------------------------------------------- providers
@router.get("/providers", response_model=list[ProviderOut])
def list_providers(_: str = Depends(require_super_admin), db: Session = Depends(get_db)) -> list[ProviderOut]:
    return service.list_providers(db)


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
    """Switch a provider on or off. Its models and tenant allocations are not changed."""
    return service.set_provider_status(db, provider_id, payload.is_active, actor)


@router.get("/providers/{provider_id}/models", response_model=list[ModelOut])
def list_provider_models(provider_id: UUID, _: str = Depends(require_super_admin), db: Session = Depends(get_db)) -> list[ModelOut]:
    service.get_provider(db, provider_id)
    return service.list_models(db, provider_id)


@router.get("/providers/{provider_id}/delete-impact", response_model=DeleteImpact)
def provider_delete_impact(provider_id: UUID, _: str = Depends(require_super_admin), db: Session = Depends(get_db)) -> DeleteImpact:
    """What deleting this provider would remove, and whether it is allowed. Changes nothing."""
    return service.delete_provider_impact(db, provider_id)


@router.delete("/providers/{provider_id}", response_model=DeleteResult)
def delete_provider(
    provider_id: UUID,
    confirm: str = Query(default="", max_length=100),
    actor: str = Depends(require_super_admin),
    db: Session = Depends(get_db),
) -> DeleteResult:
    """Delete the provider, its key and its models. Refused (409) while any tenant still has one of its models.
    `confirm` must be the provider's name."""
    return service.delete_provider(db, provider_id, confirm, actor)


# --------------------------------------------------------------------- key
@router.put("/providers/{provider_id}/credentials", response_model=ProviderOut)
def set_credentials(
    provider_id: UUID,
    payload: KeySet,
    response: Response,
    actor: str = Depends(require_super_admin),
    db: Session = Depends(get_db),
) -> ProviderOut:
    """Update key. Write only: the key is stored encrypted, exactly as typed, and the reply never contains it."""
    _no_store(response)
    return service.set_credentials(db, provider_id, payload, actor)


@router.delete("/providers/{provider_id}/credentials", response_model=ProviderOut)
def remove_credentials(provider_id: UUID, actor: str = Depends(require_super_admin), db: Session = Depends(get_db)) -> ProviderOut:
    return service.remove_credentials(db, provider_id, actor)


# ----------------------------------------------------------------- versions
@router.get("/versions", response_model=list[VersionOut])
def list_versions(provider_id: UUID | None = None, _: str = Depends(require_super_admin), db: Session = Depends(get_db)) -> list[VersionOut]:
    """The provider versions, with how many models each has. Every change to a version is saved through the one save call."""
    return service.list_versions(db, provider_id)


# ------------------------------------------------------------------- models
@router.get("/models", response_model=list[ModelOut])
def list_models(
    provider_id: UUID | None = None,
    deprecated: bool | None = None,
    active: bool | None = None,
    _: str = Depends(require_super_admin),
    db: Session = Depends(get_db),
) -> list[ModelOut]:
    return service.list_models(db, provider_id, deprecated, active)


@router.get("/models/{model_id}", response_model=ModelOut)
def get_model(model_id: UUID, _: str = Depends(require_super_admin), db: Session = Depends(get_db)) -> ModelOut:
    return service.get_model(db, model_id)


@router.patch("/models/{model_id}", response_model=ModelOut)
def update_model(
    model_id: UUID, payload: ModelUpdate, actor: str = Depends(require_super_admin), db: Session = Depends(get_db)
) -> ModelOut:
    return service.update_model(db, model_id, payload, actor)


@router.delete("/models/{model_id}", status_code=204)
def delete_model(model_id: UUID, actor: str = Depends(require_super_admin), db: Session = Depends(get_db)) -> Response:
    """Refused (409) while any tenant still has the model."""
    service.delete_model(db, model_id, actor)
    return Response(status_code=204)


@router.patch("/models/{model_id}/status", response_model=ModelOut)
def set_model_status(
    model_id: UUID, payload: StatusRequest, actor: str = Depends(require_super_admin), db: Session = Depends(get_db)
) -> ModelOut:
    """Switch a model on or off. A deprecated model cannot be switched on."""
    return service.set_model_status(db, model_id, payload.is_active, actor)


@router.patch("/models/{model_id}/deprecate", response_model=ModelOut)
def set_model_deprecated(
    model_id: UUID, payload: DeprecateRequest, actor: str = Depends(require_super_admin), db: Session = Depends(get_db)
) -> ModelOut:
    return service.set_model_deprecated(db, model_id, payload.is_deprecated, actor)
