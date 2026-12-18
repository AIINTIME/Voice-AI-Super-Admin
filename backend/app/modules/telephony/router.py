from uuid import UUID

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import require_super_admin
from app.modules.telephony import service
from app.modules.telephony.schemas import CredentialsOut, CredentialsSet, ProviderCreate, ProviderOut, ProviderUpdate, StatusRequest

# Every route here is Super Admin only. Only GET /providers/{id}/credentials returns credential values (audited, no-store). None returns a
# ciphertext or a nonce. None calls a carrier.
router = APIRouter()


def _no_store(response: Response) -> None:
    response.headers["Cache-Control"] = "no-store"
    response.headers["Pragma"] = "no-cache"


@router.get("/providers", response_model=list[ProviderOut])
def list_providers(_: str = Depends(require_super_admin), db: Session = Depends(get_db)) -> list[ProviderOut]:
    return service.list_providers(db)


@router.post("/providers", response_model=ProviderOut)
def create_provider(
    payload: ProviderCreate, actor: str = Depends(require_super_admin), db: Session = Depends(get_db)
) -> ProviderOut:
    """Add back a carrier that was deleted. Every supported carrier is already seeded, so this is rarely needed."""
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
    """Switch a carrier on or off."""
    return service.set_provider_status(db, provider_id, payload.is_active, actor)


@router.delete("/providers/{provider_id}", status_code=204)
def delete_provider(
    provider_id: UUID,
    confirm: str = Query(default="", max_length=100),
    actor: str = Depends(require_super_admin),
    db: Session = Depends(get_db),
) -> Response:
    """Refused (409) while the carrier is active. `confirm` must be the carrier's display name."""
    service.delete_provider(db, provider_id, confirm, actor)
    return Response(status_code=204)


# --------------------------------------------------------------------- credentials
@router.get("/providers/{provider_id}/credentials", response_model=CredentialsOut)
def reveal_credentials(
    provider_id: UUID, response: Response, actor: str = Depends(require_super_admin), db: Session = Depends(get_db)
) -> CredentialsOut:
    """The saved field values, decrypted, for the Edit credentials form. The one route that returns credential values: Super Admin only,
    audited on every call (telephony_cred_viewed, no values in the row), and never cached."""
    _no_store(response)
    return service.reveal_credentials(db, provider_id, actor)


@router.put("/providers/{provider_id}/credentials", response_model=ProviderOut)
def set_credentials(
    provider_id: UUID,
    payload: CredentialsSet,
    response: Response,
    actor: str = Depends(require_super_admin),
    db: Session = Depends(get_db),
) -> ProviderOut:
    """Save field values. Write only: they are stored encrypted, exactly as typed, and the reply never contains them."""
    _no_store(response)
    return service.set_credentials(db, provider_id, payload, actor)


@router.delete("/providers/{provider_id}/credentials", response_model=ProviderOut)
def remove_credentials(provider_id: UUID, actor: str = Depends(require_super_admin), db: Session = Depends(get_db)) -> ProviderOut:
    return service.remove_credentials(db, provider_id, actor)
