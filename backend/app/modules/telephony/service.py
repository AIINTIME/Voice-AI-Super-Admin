"""Telephony carrier credentials (Twilio, Vobiz, AVOXI, Telnyx), as the Super Admin manages them.

One row per carrier, seeded by the migration. There are no models, versions or per-tenant allocations here (unlike the LLM/STT/TTS
registries): the tenant app has no per-tenant carrier choice today, every tenant shares whichever carriers are switched on.

Rules this module keeps:
- Nothing is checked with the carrier. Field values are saved exactly as typed. This module makes no network call at all.
- The credentials are encrypted before they are stored (app/core/crypto.py, AES-256-GCM like the LLM/STT/TTS keys, but under its own key, TELEPHONY_ENCRYPTION_KEY,
  keys), decrypted by the tenant app that calls the carrier, and by reveal_credentials for the Edit credentials form (Super Admin only,
  audited on every call, never cached). Never logged and never in a list reply.
- A carrier can be switched on only while every field app/modules/telephony/schemas.py::PROVIDER_FIELD_SPECS marks required is set.
  The first save that makes a carrier ready switches it on by itself.
- Every change writes sa_audit_log in the same transaction as the change.
"""

import json
from datetime import datetime, timezone
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from app.core.audit import diff_fields, write_audit
from app.core.crypto import CryptoError, decrypt_telephony_secret, encrypt_telephony_secret
from app.modules.telephony.models import TelephonyProvider
from app.modules.telephony.schemas import (
    PROVIDER_FIELD_SPECS,
    CredentialsOut,
    CredentialsSet,
    ProviderCreate,
    ProviderOut,
    ProviderUpdate,
    known_fields,
    required_fields,
)


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _commit(db: Session) -> None:
    try:
        db.commit()
    except Exception:
        db.rollback()
        raise


def _fail(code: int, detail: str) -> HTTPException:
    return HTTPException(status_code=code, detail=detail)


def _get_provider(db: Session, provider_id: UUID, lock: bool = False) -> TelephonyProvider:
    if lock:
        db.flush()  # keep changes made earlier in this request: populate_existing below would overwrite them
    provider = db.get(TelephonyProvider, provider_id, with_for_update=lock, populate_existing=lock)
    if provider is None:
        raise _fail(status.HTTP_404_NOT_FOUND, "Provider not found")
    return provider


def _decoded_fields(provider: TelephonyProvider) -> dict[str, str]:
    """The saved field values, decrypted. Empty when nothing is stored. Never exposed by a route - callers of this function
    only ever look at which KEYS are present, for configured_fields/missing_fields."""
    if not provider.encrypted_credentials or not provider.encryption_nonce:
        return {}
    try:
        plaintext = decrypt_telephony_secret(provider.encrypted_credentials, provider.encryption_nonce, aad=str(provider.id))
    except CryptoError:
        return {}
    try:
        data = json.loads(plaintext)
    except ValueError:
        return {}
    return data if isinstance(data, dict) else {}


def is_ready(provider: TelephonyProvider, fields: dict[str, str] | None = None) -> bool:
    """Does the carrier have every field its own required list calls for?"""
    data = fields if fields is not None else _decoded_fields(provider)
    return all(data.get(name) for name in required_fields(provider.provider_key))


def provider_out(db: Session, p: TelephonyProvider) -> ProviderOut:
    data = _decoded_fields(p)
    configured = [name for name in known_fields(p.provider_key) if data.get(name)]
    missing = [name for name in required_fields(p.provider_key) if not data.get(name)]
    return ProviderOut(
        id=p.id, provider_key=p.provider_key, display_name=p.display_name, is_active=p.is_active, sort_order=p.sort_order,
        credential_label=p.credential_label, concurrent_calls=p.concurrent_calls, configured_fields=configured, missing_fields=missing,
        created_at=p.created_at, updated_at=p.updated_at,
    )


def list_providers(db: Session) -> list[ProviderOut]:
    rows = db.scalars(select(TelephonyProvider).order_by(TelephonyProvider.sort_order, TelephonyProvider.display_name)).all()
    return [provider_out(db, p) for p in rows]


def get_provider(db: Session, provider_id: UUID) -> ProviderOut:
    return provider_out(db, _get_provider(db, provider_id))


def create_provider(db: Session, payload: ProviderCreate, actor: str) -> ProviderOut:
    """Add back a carrier row that was deleted. Every supported provider_key is already seeded by the migration, so this is
    reachable only after a delete_provider call."""
    clash = db.scalar(select(TelephonyProvider.id).where(TelephonyProvider.provider_key == payload.provider_key))
    if clash is not None:
        raise _fail(status.HTTP_409_CONFLICT, f"'{payload.provider_key}' already exists")
    provider = TelephonyProvider(provider_key=payload.provider_key, display_name=payload.display_name, sort_order=payload.sort_order)
    db.add(provider)
    db.flush()
    write_audit(db, actor, "telephony_provider_created", entity_type="telephony_provider", entity_id=provider.id, new=provider.display_name)
    _commit(db)
    db.refresh(provider)
    return provider_out(db, provider)


def update_provider(db: Session, provider_id: UUID, payload: ProviderUpdate, actor: str) -> ProviderOut:
    provider = _get_provider(db, provider_id, lock=True)
    changes = payload.model_dump(exclude_unset=True)
    if not changes:
        raise _fail(status.HTTP_400_BAD_REQUEST, "There is nothing to save")
    if changes.get("display_name", "x") is None or changes.get("sort_order", 0) is None:
        raise _fail(status.HTTP_422_UNPROCESSABLE_ENTITY, "display_name and sort_order cannot be empty")
    name = changes.get("display_name")
    if name is not None:
        name = " ".join(name.split())
        changes["display_name"] = name
        clash = db.scalar(
            select(TelephonyProvider.id).where(func.lower(TelephonyProvider.display_name) == name.lower(), TelephonyProvider.id != provider.id)
        )
        if clash is not None:
            db.rollback()
            raise _fail(status.HTTP_409_CONFLICT, f"A provider named {name} already exists")
    before = {field: getattr(provider, field) for field in changes}
    for field, value in changes.items():
        setattr(provider, field, value)
    provider.updated_at = _now()
    write_audit(
        db, actor, "telephony_provider_updated", entity_type="telephony_provider", entity_id=provider.id, new=", ".join(sorted(changes)),
        details={"target": provider.display_name, "changed": diff_fields(before, changes)},
    )
    _commit(db)
    db.refresh(provider)
    return provider_out(db, provider)


def set_provider_status(db: Session, provider_id: UUID, is_active: bool, actor: str) -> ProviderOut:
    """Switch a carrier on or off. On needs every required field set first."""
    provider = _get_provider(db, provider_id, lock=True)
    if is_active and not is_ready(provider):
        missing = ", ".join(required_fields(provider.provider_key))
        raise _fail(status.HTTP_409_CONFLICT, f"Set {missing} first. A carrier can only be switched on once every required field is set")
    if provider.is_active != is_active:
        provider.is_active = is_active
        provider.updated_at = _now()
        write_audit(
            db, actor, "telephony_provider_enabled" if is_active else "telephony_provider_disabled",
            entity_type="telephony_provider", entity_id=provider.id, old="off" if is_active else "on", new="on" if is_active else "off",
        )
        _commit(db)
        db.refresh(provider)
    return provider_out(db, provider)


def set_credentials(db: Session, provider_id: UUID, payload: CredentialsSet, actor: str) -> ProviderOut:
    """Save new field values, merged with whatever is already stored. This is what the Edit credentials form calls."""
    provider = _get_provider(db, provider_id, lock=True)
    known = set(known_fields(provider.provider_key))
    unknown = [name for name in payload.fields if name not in known]
    if unknown:
        raise _fail(status.HTTP_422_UNPROCESSABLE_ENTITY, f"'{provider.provider_key}' does not take: {', '.join(unknown)}")
    if payload.concurrent_calls is not None and payload.concurrent_calls != provider.concurrent_calls:
        # The carrier's total is shared by the tenants (Tenant Telephony). It cannot go below what they already hold.
        given = db.execute(
            text("SELECT COALESCE(SUM(concurrent_calls), 0) FROM sa_tenant_concurrent_calls WHERE telephony_provider_id = :p"), {"p": provider.id}
        ).scalar_one()
        if payload.concurrent_calls < given:
            db.rollback()
            raise _fail(
                status.HTTP_409_CONFLICT,
                f"Tenants already hold {given} of this carrier's concurrent calls. Set at least {given}, or lower their amounts in Tenant Telephony first",
            )
    data = _decoded_fields(provider)
    was_ready = is_ready(provider, data)
    if payload.fields:
        data.update(payload.fields)
        try:
            provider.encrypted_credentials, provider.encryption_nonce = encrypt_telephony_secret(json.dumps(data), aad=str(provider.id))
        except CryptoError:
            raise _fail(status.HTTP_503_SERVICE_UNAVAILABLE, "Telephony credential encryption is not configured on the server (TELEPHONY_ENCRYPTION_KEY)") from None
    if payload.credential_label is not None:
        provider.credential_label = payload.credential_label.strip() or None
    provider.updated_at = _now()
    if payload.fields:
        write_audit(db, actor, "telephony_cred_set", entity_type="telephony_provider", entity_id=provider.id, new=provider.display_name)
    if payload.concurrent_calls is not None and payload.concurrent_calls != provider.concurrent_calls:
        before = {"concurrent_calls": provider.concurrent_calls}
        provider.concurrent_calls = payload.concurrent_calls
        write_audit(
            db, actor, "telephony_provider_updated", entity_type="telephony_provider", entity_id=provider.id, new="concurrent_calls",
            details={"target": provider.display_name, "changed": diff_fields(before, {"concurrent_calls": payload.concurrent_calls})},
        )
    if payload.fields and not was_ready and is_ready(provider, data) and not provider.is_active:
        provider.is_active = True
        write_audit(db, actor, "telephony_provider_enabled", entity_type="telephony_provider", entity_id=provider.id, old="off", new="on")
    _commit(db)
    db.refresh(provider)
    return provider_out(db, provider)


def reveal_credentials(db: Session, provider_id: UUID, actor: str) -> CredentialsOut:
    """The saved field values, decrypted, for the Edit credentials form. Super Admin only, audited on every call, never cached.

    The audit row says who looked at which carrier. It never holds a value. A carrier with nothing saved returns no fields and
    writes no audit row, because nothing was viewed.
    """
    provider = _get_provider(db, provider_id)
    data = _decoded_fields(provider)
    fields = {name: str(data[name]) for name in known_fields(provider.provider_key) if data.get(name)}
    if fields:
        write_audit(
            db, actor, "telephony_cred_viewed", entity_type="telephony_provider", entity_id=provider.id, new=provider.display_name,
            details={"target": provider.display_name, "fields_shown": sorted(fields)},
        )
        _commit(db)
    return CredentialsOut(fields=fields)


def remove_credentials(db: Session, provider_id: UUID, actor: str) -> ProviderOut:
    """Delete every stored field. A carrier cannot be on with no credentials, so it is switched off."""
    provider = _get_provider(db, provider_id, lock=True)
    if provider.encrypted_credentials is None:
        return provider_out(db, provider)
    provider.encrypted_credentials = None
    provider.encryption_nonce = None
    provider.credential_label = None
    provider.updated_at = _now()
    write_audit(db, actor, "telephony_cred_removed", entity_type="telephony_provider", entity_id=provider.id, new=provider.display_name)
    if provider.is_active:
        provider.is_active = False
        write_audit(db, actor, "telephony_provider_disabled", entity_type="telephony_provider", entity_id=provider.id, old="on", new="off")
    _commit(db)
    db.refresh(provider)
    return provider_out(db, provider)


def delete_provider(db: Session, provider_id: UUID, confirm: str, actor: str) -> None:
    """Remove the row entirely. Refused while the carrier is active - switch it off first. `confirm` must be the carrier's name."""
    provider = _get_provider(db, provider_id, lock=True)
    if provider.is_active:
        raise _fail(status.HTTP_409_CONFLICT, "Switch the carrier off before deleting it")
    if confirm.strip().lower() != provider.display_name.strip().lower():
        raise _fail(status.HTTP_400_BAD_REQUEST, "Type the carrier's name to confirm deletion")
    write_audit(db, actor, "telephony_provider_deleted", entity_type="telephony_provider", entity_id=provider.id, old=provider.display_name)
    db.delete(provider)
    _commit(db)
