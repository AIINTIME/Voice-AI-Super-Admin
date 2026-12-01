"""TTS providers, their API keys, and the model list, as the Super Admin manages them.

A provider has versions (for example OpenAI > GPT-4o Transcribe), and a version has models. The provider has the one API key. A version has a
name and a code, the code being the id used when a model is called (unique across all providers). A version has no on/off switch: each
model keeps its own.

Rules this module keeps:
- Nothing is checked with the provider. A key, a model name or an address is saved as typed. This module makes no network call at all.
- Switching a provider or a model off never touches tenant allocations. The one rule in access.py works out availability.
- The API key is encrypted before it is stored (app/core/crypto.py, the same AES-256-GCM and master key as the LLM keys), decrypted
  only by the platform that calls the provider, and never returned or logged.
- A provider can be switched on only while it has a key. The first key switches it on by itself.
- Every change writes sa_audit_log in the same transaction as the change. No secret goes into it.
"""

import json
import re
from datetime import datetime, timezone
from decimal import Decimal
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import delete, func, select, text
from sqlalchemy.orm import Session

from app.core.audit import diff_fields, write_audit
from app.core.crypto import CryptoError, encrypt_secret
from app.modules.tts import access
from app.modules.tts.schemas import BalanceInput
from app.modules.tts.models import TtsModel, TtsProvider, TtsProviderVersion
from app.modules.tts.schemas import (
    NO_VERSION,
    DeleteImpact,
    DeleteImpactTenant,
    DeleteResult,
    KeySet,
    ModelOut,
    ModelUpdate,
    ProviderOut,
    ProviderUpdate,
    VersionOut,
)
from app.modules.tts_allocations import providers as provider_alloc
from app.modules.tts_allocations.models import TenantTtsAllocation, TenantTtsProviderAllocation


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


# ------------------------------------------------------------------ helpers
def _get_provider(db: Session, provider_id: UUID, lock: bool = False) -> TtsProvider:
    # A locked read must see what is in the database NOW, not a copy loaded earlier in this request (populate_existing).
    if lock:
        db.flush()  # keep changes made earlier in this request: populate_existing below would overwrite them
    provider = db.get(TtsProvider, provider_id, with_for_update=lock, populate_existing=lock)
    if provider is None:
        raise _fail(status.HTTP_404_NOT_FOUND, "Provider not found")
    return provider


def _get_model(db: Session, model_id: UUID, lock: bool = False) -> TtsModel:
    if lock:
        db.flush()  # keep changes made earlier in this request: populate_existing below would overwrite them
    model = db.get(TtsModel, model_id, with_for_update=lock, populate_existing=lock)
    if model is None:
        raise _fail(status.HTTP_404_NOT_FOUND, "Model not found")
    return model


def _get_version(db: Session, version_id: UUID, lock: bool = False) -> TtsProviderVersion:
    if lock:
        db.flush()  # keep changes made earlier in this request: populate_existing below would overwrite them
    version = db.get(TtsProviderVersion, version_id, with_for_update=lock, populate_existing=lock)
    if version is None:
        raise _fail(status.HTTP_404_NOT_FOUND, "Version not found")
    return version


def credential_ready(provider: TtsProvider) -> bool:
    """Does the provider have an API key?"""
    return provider.encrypted_credentials is not None


def slugify(text_: str) -> str:
    """Lowercase letters and numbers, every other run of characters becomes one "-": "GPT-4o Transcribe" becomes "gpt-4o-transcribe"."""
    return re.sub(r"[^a-z0-9]+", "-", text_.lower()).strip("-")


def free_version_code(db: Session, base: str, exclude: UUID | None = None) -> str:
    """The first version code, starting from `base`, that no other version has. A number is added when it is taken."""
    base = base[:50].strip("-")
    if len(base) < 2:
        base = "version"
    code, n = base, 1
    while True:
        query = select(TtsProviderVersion.id).where(TtsProviderVersion.version_code == code)
        if exclude is not None:
            query = query.where(TtsProviderVersion.id != exclude)
        if db.scalar(query) is None:
            return code
        n += 1
        suffix = f"-{n}"
        code = base[: 50 - len(suffix)].strip("-") + suffix


def _model_count(db: Session, provider_ids: list[UUID]) -> dict[UUID, int]:
    rows = db.execute(
        select(TtsModel.provider_id, func.count(TtsModel.id)).where(TtsModel.provider_id.in_(provider_ids)).group_by(TtsModel.provider_id)
    ).all()
    return {pid: n for pid, n in rows}


def _version_count(db: Session, provider_ids: list[UUID]) -> dict[UUID, int]:
    rows = db.execute(
        select(TtsProviderVersion.provider_id, func.count(TtsProviderVersion.id))
        .where(TtsProviderVersion.provider_id.in_(provider_ids))
        .group_by(TtsProviderVersion.provider_id)
    ).all()
    return {pid: n for pid, n in rows}


def provider_out(db: Session, p: TtsProvider, counts: dict[UUID, int] | None = None, version_counts: dict[UUID, int] | None = None) -> ProviderOut:
    n = (counts if counts is not None else _model_count(db, [p.id])).get(p.id, 0)
    nv = (version_counts if version_counts is not None else _version_count(db, [p.id])).get(p.id, 0)
    return ProviderOut(
        id=p.id,
        display_name=p.display_name,
        description=p.description,
        is_active=p.is_active,
        sort_order=p.sort_order,
        has_credential=credential_ready(p),
        credential_name=p.credential_name,
        model_count=n,
        version_count=nv,
        balance_unit=p.balance_unit,
        balance_value=p.balance_value,
        amount_paid=p.amount_paid,
        amount_currency=p.amount_currency,
        balance_updated_at=p.balance_updated_at,
        created_at=p.created_at,
        updated_at=p.updated_at,
    )


def balance_text(p: TtsProvider) -> str | None:
    """The balance as one short line for the audit log, for example "5000.00 minutes, 50.00 USD". None when the provider has none."""
    if p.balance_unit is None:
        return None
    return f"{p.balance_value:f} {p.balance_unit}, {p.amount_paid:f} {p.amount_currency}"


def has_balance(p: TtsProvider) -> bool:
    return p.balance_unit is not None


def apply_balance(db: Session, provider: TtsProvider, balance: BalanceInput, actor: str) -> bool:
    """Set the typed balance of a locked provider row. The caller commits. Returns True when something changed: the same numbers again
    change nothing, move no date and write no audit row.

    The balance value is a fixed pool that tenants share: it cannot be set below what tenants already hold (409). When the unit changes, the unit
    on every tenant row follows (numbers unchanged)."""
    cent = Decimal("0.01")
    value, paid = balance.value.quantize(cent), balance.amount_paid.quantize(cent)
    if (provider.balance_unit, provider.balance_value, provider.amount_paid, provider.amount_currency) == (balance.unit, value, paid, balance.currency):
        return False
    provider_alloc.check_pool(db, provider, value)  # strict: the tenants' amounts must still fit in the new balance
    old = balance_text(provider)
    old_unit = provider.balance_unit
    before = {"unit": provider.balance_unit, "value": provider.balance_value, "amount_paid": provider.amount_paid, "currency": provider.amount_currency}
    provider.balance_unit, provider.balance_value, provider.amount_paid, provider.amount_currency = balance.unit, value, paid, balance.currency
    provider.balance_updated_at = provider.updated_at = _now()
    write_audit(
        db, actor, "tts_balance_updated", entity_type="tts_provider", entity_id=provider.id, old=old, new=balance_text(provider),
        details={"target": provider.display_name, "balance": diff_fields(before, {"unit": balance.unit, "value": value, "amount_paid": paid, "currency": balance.currency})},
    )
    if old_unit != balance.unit:
        provider_alloc.rename_unit(db, provider, actor)
    return True


def version_out(v: TtsProviderVersion, p: TtsProvider, model_count: int) -> VersionOut:
    return VersionOut(
        id=v.id,
        provider_id=v.provider_id,
        provider_name=p.display_name,
        version_code=v.version_code,
        display_name=v.display_name,
        description=v.description,
        sort_order=v.sort_order,
        model_count=model_count,
        created_at=v.created_at,
        updated_at=v.updated_at,
    )


def model_out(m: TtsModel, p: TtsProvider, v: TtsProviderVersion) -> ModelOut:
    return ModelOut(
        id=m.id,
        provider_id=m.provider_id,
        provider_name=p.display_name,
        provider_is_active=p.is_active,
        version_id=m.version_id,
        version_code=v.version_code,
        version_name=v.display_name,
        model_code=m.model_code,
        display_name=m.display_name,
        description=m.description,
        is_active=m.is_active,
        is_deprecated=m.is_deprecated,
        is_globally_available=access.globally_available(m, p),
        sort_order=m.sort_order,
        created_at=m.created_at,
        updated_at=m.updated_at,
    )


def _label(provider: TtsProvider, model: TtsModel) -> str:
    return f"{provider.display_name}/{model.model_code}"


# ---------------------------------------------------------------- providers
def list_providers(db: Session) -> list[ProviderOut]:
    rows = db.scalars(select(TtsProvider).order_by(TtsProvider.sort_order, TtsProvider.display_name)).all()
    ids = [p.id for p in rows]
    counts, version_counts = _model_count(db, ids), _version_count(db, ids)
    return [provider_out(db, p, counts, version_counts) for p in rows]


def get_provider(db: Session, provider_id: UUID) -> ProviderOut:
    return provider_out(db, _get_provider(db, provider_id))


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
        clash = db.scalar(select(TtsProvider.id).where(func.lower(TtsProvider.display_name) == name.lower(), TtsProvider.id != provider.id))
        if clash is not None:
            db.rollback()
            raise _fail(status.HTTP_409_CONFLICT, f"A provider named {name} already exists")
    before = {field: getattr(provider, field) for field in changes}
    for field, value in changes.items():
        setattr(provider, field, value)
    provider.updated_at = _now()
    write_audit(
        db, actor, "tts_provider_updated", entity_type="tts_provider", entity_id=provider.id, new=", ".join(sorted(changes)),
        details={"target": provider.display_name, "changed": diff_fields(before, changes)},
    )
    _commit(db)
    db.refresh(provider)
    return provider_out(db, provider)


def set_provider_status(db: Session, provider_id: UUID, is_active: bool, actor: str) -> ProviderOut:
    """Switch a provider on or off. Its models are not touched. Off is always allowed. On needs an API key. Switching it OFF also switches it off for
    every tenant (their model rows and amounts are kept); switching it on again gives it back to no tenant."""
    provider = _get_provider(db, provider_id, lock=True)
    if is_active and not credential_ready(provider):
        raise _fail(status.HTTP_409_CONFLICT, "Add the provider's API key first. A provider can only be switched on while it has one")
    if provider.is_active != is_active:
        provider.is_active = is_active
        provider.updated_at = _now()
        write_audit(
            db, actor, "tts_provider_enabled" if is_active else "tts_provider_disabled",
            entity_type="tts_provider", entity_id=provider.id, old="off" if is_active else "on", new="on" if is_active else "off",
        )
        if not is_active:
            provider_alloc.disable_for_all_tenants(db, provider, actor)
        _commit(db)
        db.refresh(provider)
    return provider_out(db, provider)


# ------------------------------------------------------------------ the key
def store_key(db: Session, provider: TtsProvider, api_key: str, credential_name: str | None, actor: str) -> None:
    """Encrypt the key and put it on a locked provider row. The caller commits, so it can be part of a bigger transaction.

    The FIRST key of a provider also switches it on. Replacing a key leaves the on/off state as it was. Nothing is checked with the provider.
    """
    first_key = not credential_ready(provider)  # read before the new key goes on
    try:
        provider.encrypted_credentials, provider.encryption_nonce = encrypt_secret(json.dumps({"api_key": api_key}), aad=str(provider.id))
    except CryptoError:
        # The reason (key missing, wrong size) goes to the operator through the logs of the failing call, not to the client.
        raise _fail(status.HTTP_503_SERVICE_UNAVAILABLE, "Key encryption is not configured on the server") from None
    if credential_name is not None:
        provider.credential_name = credential_name.strip() or None
    provider.updated_at = _now()
    write_audit(db, actor, "tts_cred_set" if first_key else "tts_cred_replaced", entity_type="tts_provider", entity_id=provider.id, new=provider.display_name)
    if first_key and not provider.is_active:
        provider.is_active = True
        write_audit(db, actor, "tts_provider_enabled", entity_type="tts_provider", entity_id=provider.id, old="off", new="on")


def set_credentials(db: Session, provider_id: UUID, payload: KeySet, actor: str) -> ProviderOut:
    """Save a new API key, as typed. This is what the Update key button calls."""
    provider = _get_provider(db, provider_id, lock=True)
    store_key(db, provider, payload.api_key, payload.credential_name, actor)
    _commit(db)
    db.refresh(provider)
    return provider_out(db, provider)


def drop_key(db: Session, provider: TtsProvider, actor: str) -> bool:
    """Delete the stored key of a locked provider row. A provider cannot be on without a key, so it is switched off. The caller commits.
    Returns True when there was a key to delete."""
    if not credential_ready(provider):
        return False
    provider.encrypted_credentials = None
    provider.encryption_nonce = None
    provider.credential_name = None
    provider.updated_at = _now()
    write_audit(db, actor, "tts_cred_removed", entity_type="tts_provider", entity_id=provider.id, new=provider.display_name)
    if provider.is_active:
        provider.is_active = False
        write_audit(db, actor, "tts_provider_disabled", entity_type="tts_provider", entity_id=provider.id, old="on", new="off")
        provider_alloc.disable_for_all_tenants(db, provider, actor)
    return True


def remove_credentials(db: Session, provider_id: UUID, actor: str) -> ProviderOut:
    """Delete the stored key. A provider cannot be on without a key, so it is switched off."""
    provider = _get_provider(db, provider_id, lock=True)
    if drop_key(db, provider, actor):
        _commit(db)
        db.refresh(provider)
    return provider_out(db, provider)


# ----------------------------------------------------------------- versions
def list_versions(db: Session, provider_id: UUID | None = None) -> list[VersionOut]:
    query = select(TtsProviderVersion, TtsProvider).join(TtsProvider, TtsProvider.id == TtsProviderVersion.provider_id)
    if provider_id is not None:
        query = query.where(TtsProviderVersion.provider_id == provider_id)
    rows = db.execute(query.order_by(TtsProvider.sort_order, TtsProviderVersion.sort_order, TtsProviderVersion.display_name)).all()
    counts = dict(db.execute(select(TtsModel.version_id, func.count(TtsModel.id)).group_by(TtsModel.version_id)).all())
    return [version_out(v, p, counts.get(v.id, 0)) for v, p in rows]


def _name_taken(db: Session, provider_id: UUID, name: str, exclude: UUID | None = None) -> bool:
    query = select(TtsProviderVersion.id).where(TtsProviderVersion.provider_id == provider_id, func.lower(TtsProviderVersion.display_name) == name.lower())
    if exclude is not None:
        query = query.where(TtsProviderVersion.id != exclude)
    return db.scalar(query) is not None


def new_version(db: Session, provider: TtsProvider, name: str, code: str | None, actor: str, default: bool = False) -> TtsProviderVersion:
    """Add a version to a locked provider row. The code is made from the provider name and the version name when none is given, and
    a typed code that another version has is refused (409). The caller commits."""
    if _name_taken(db, provider.id, name):
        raise _fail(status.HTTP_409_CONFLICT, f"{provider.display_name} already has a version named {name}")
    if code is None:
        # "<provider>-default" keeps its ending even for a long name; a named version is cut to 50 characters by free_version_code.
        base = slugify(provider.display_name)[:41].strip("-") + "-default" if default else slugify(provider.display_name) + "-" + (slugify(name) or "version")
        code = free_version_code(db, base)
    elif db.scalar(select(TtsProviderVersion.id).where(TtsProviderVersion.version_code == code)) is not None:
        raise _fail(status.HTTP_409_CONFLICT, f"The version code {code} is already used by another version")
    version = TtsProviderVersion(provider_id=provider.id, version_code=code, display_name=name)
    db.add(version)
    db.flush()
    write_audit(db, actor, "tts_version_created", entity_type="tts_version", entity_id=version.id, new=f"{provider.display_name}/{version.version_code}")
    return version


def default_version(db: Session, provider: TtsProvider, actor: str) -> tuple[TtsProviderVersion, bool]:
    """The provider's "no version provided" version, made when it is not there yet. Returns (version, was_created)."""
    existing = db.scalar(
        select(TtsProviderVersion)
        .where(TtsProviderVersion.provider_id == provider.id, func.lower(TtsProviderVersion.display_name) == NO_VERSION)
        .with_for_update()
    )
    if existing is not None:
        return existing, False
    return new_version(db, provider, NO_VERSION, None, actor, default=True), True


def change_version(db: Session, provider: TtsProvider, version: TtsProviderVersion, display_name: str | None, version_code: str | None, actor: str) -> bool:
    """Rename a locked version row, or change its code. The caller commits. Returns True when something changed.
    The code is the id used when a model is called, so whatever calls by the old code must be told."""
    old = f"{version.display_name} [{version.version_code}]"
    changed = False
    if display_name is not None and display_name != version.display_name:
        if _name_taken(db, provider.id, display_name, exclude=version.id):
            raise _fail(status.HTTP_409_CONFLICT, f"{provider.display_name} already has a version named {display_name}")
        version.display_name = display_name
        changed = True
    if version_code is not None and version_code != version.version_code:
        if db.scalar(select(TtsProviderVersion.id).where(TtsProviderVersion.version_code == version_code, TtsProviderVersion.id != version.id)) is not None:
            raise _fail(status.HTTP_409_CONFLICT, f"The version code {version_code} is already used by another version")
        version.version_code = version_code
        changed = True
    if changed:
        version.updated_at = _now()
        write_audit(
            db, actor, "tts_version_updated", entity_type="tts_version", entity_id=version.id,
            old=old, new=f"{version.display_name} [{version.version_code}]",
        )
    return changed


def remove_version(db: Session, provider: TtsProvider, version: TtsProviderVersion, actor: str) -> int:
    """Delete a locked version row and all its models. Refused (409) while any tenant has one of the models. The caller commits, and rolls
    back on the refusal. Returns how many models were deleted."""
    models = list(db.scalars(select(TtsModel).where(TtsModel.version_id == version.id).with_for_update()))
    ids = [m.id for m in models]
    count = (db.scalar(select(func.count(TenantTtsAllocation.id)).where(TenantTtsAllocation.model_id.in_(ids))) if ids else 0) or 0
    if count:
        raise _fail(status.HTTP_409_CONFLICT, f"{count} tenant allocation(s) still use models of the version {version.display_name}. Remove them first, or switch the models off instead")
    for m in models:
        write_audit(
            db, actor, "tts_model_deleted", entity_type="tts_model", entity_id=m.id, old=_label(provider, m),
            details={"target": _label(provider, m), "removed": {"model_code": m.model_code, "was_active": m.is_active}},
        )
    write_audit(db, actor, "tts_version_deleted", entity_type="tts_version", entity_id=version.id, old=f"{provider.display_name}/{version.version_code}", new=f"{len(models)} models")
    if ids:
        db.execute(delete(TtsModel).where(TtsModel.version_id == version.id))
    db.execute(delete(TtsProviderVersion).where(TtsProviderVersion.id == version.id))
    return len(models)


# ------------------------------------------------------------------- models
def list_models(db: Session, provider_id: UUID | None = None, deprecated: bool | None = None, active: bool | None = None) -> list[ModelOut]:
    query = (
        select(TtsModel, TtsProvider, TtsProviderVersion)
        .join(TtsProvider, TtsProvider.id == TtsModel.provider_id)
        .join(TtsProviderVersion, TtsProviderVersion.id == TtsModel.version_id)
    )
    if provider_id is not None:
        query = query.where(TtsModel.provider_id == provider_id)
    if deprecated is not None:
        query = query.where(TtsModel.is_deprecated == deprecated)
    if active is not None:
        query = query.where(TtsModel.is_active == active)
    rows = db.execute(query.order_by(TtsProvider.sort_order, TtsProviderVersion.sort_order, TtsProviderVersion.display_name, TtsModel.sort_order, TtsModel.model_code)).all()
    return [model_out(m, p, v) for m, p, v in rows]


def get_model(db: Session, model_id: UUID) -> ModelOut:
    model = _get_model(db, model_id)
    return model_out(model, _get_provider(db, model.provider_id), _get_version(db, model.version_id))


def update_model(db: Session, model_id: UUID, payload: ModelUpdate, actor: str) -> ModelOut:
    model = _get_model(db, model_id, lock=True)
    provider = _get_provider(db, model.provider_id)
    changes = payload.model_dump(exclude_unset=True)
    if not changes:
        raise _fail(status.HTTP_400_BAD_REQUEST, "There is nothing to save")
    for field in ("display_name", "sort_order"):
        if field in changes and changes[field] is None:
            raise _fail(status.HTTP_422_UNPROCESSABLE_ENTITY, f"{field} cannot be empty")
    before = {field: getattr(model, field) for field in changes}
    for field, value in changes.items():
        setattr(model, field, value)
    model.updated_at = _now()
    write_audit(
        db, actor, "tts_model_updated", entity_type="tts_model", entity_id=model.id, new=", ".join(sorted(changes)),
        details={"target": _label(provider, model), "changed": diff_fields(before, changes)},
    )
    _commit(db)
    db.refresh(model)
    return model_out(model, provider, _get_version(db, model.version_id))


def switch_model(db: Session, model: TtsModel, is_active: bool, actor: str) -> bool:
    """Switch a locked model row on or off. Off is always allowed. A deprecated model cannot be switched on. The caller commits.
    Returns True when the state changed."""
    if is_active and not model.is_active and model.is_deprecated:
        raise _fail(status.HTTP_409_CONFLICT, "A deprecated model cannot be switched on")
    if model.is_active == is_active:
        return False
    model.is_active = is_active
    model.updated_at = _now()
    write_audit(
        db, actor, "tts_model_enabled" if is_active else "tts_model_disabled",
        entity_type="tts_model", entity_id=model.id, old="off" if is_active else "on", new="on" if is_active else "off",
    )
    return True


def mark_deprecated(db: Session, provider: TtsProvider, model: TtsModel, is_deprecated: bool, actor: str) -> bool:
    """Deprecate or undo it on a locked model row. The caller commits. Returns True when the state changed."""
    if model.is_deprecated == is_deprecated:
        return False
    model.is_deprecated = is_deprecated
    model.updated_at = _now()
    write_audit(
        db, actor, "tts_model_deprecated" if is_deprecated else "tts_model_undeprecated",
        entity_type="tts_model", entity_id=model.id, new=_label(provider, model),
    )
    return True


def remove_model(db: Session, provider: TtsProvider, model: TtsModel, actor: str) -> None:
    """Delete a locked model row. Refused (409) while any tenant has it. The caller commits, and rolls back on the refusal."""
    count = db.scalar(select(func.count(TenantTtsAllocation.id)).where(TenantTtsAllocation.model_id == model.id)) or 0
    if count:
        raise _fail(status.HTTP_409_CONFLICT, f"{count} tenant(s) still have this model. Remove it from them, or switch the model off instead")
    write_audit(
        db, actor, "tts_model_deleted", entity_type="tts_model", entity_id=model.id, old=_label(provider, model),
        details={"target": _label(provider, model), "removed": {"model_code": model.model_code, "was_active": model.is_active}},
    )
    db.execute(delete(TtsModel).where(TtsModel.id == model.id))


def set_model_status(db: Session, model_id: UUID, is_active: bool, actor: str) -> ModelOut:
    """Switch a model on or off. Off is always allowed. A deprecated model cannot be switched on."""
    model = _get_model(db, model_id, lock=True)
    provider = _get_provider(db, model.provider_id)
    switch_model(db, model, is_active, actor)
    _commit(db)
    db.refresh(model)
    return model_out(model, provider, _get_version(db, model.version_id))


def set_model_deprecated(db: Session, model_id: UUID, is_deprecated: bool, actor: str) -> ModelOut:
    model = _get_model(db, model_id, lock=True)
    provider = _get_provider(db, model.provider_id)
    if mark_deprecated(db, provider, model, is_deprecated, actor):
        _commit(db)
        db.refresh(model)
    return model_out(model, provider, _get_version(db, model.version_id))


def delete_model(db: Session, model_id: UUID, actor: str) -> None:
    """Refused while any tenant has the model. Switch it off instead."""
    model = _get_model(db, model_id, lock=True)
    provider = _get_provider(db, model.provider_id)
    try:
        remove_model(db, provider, model, actor)
    except HTTPException:
        db.rollback()
        raise
    _commit(db)


# ------------------------------------------------------------- hard delete
def delete_provider_impact(db: Session, provider_id: UUID) -> DeleteImpact:
    """What deleting this provider would remove, and whether it is allowed. Changes nothing."""
    provider = _get_provider(db, provider_id)
    codes = list(db.scalars(select(TtsModel.model_code).where(TtsModel.provider_id == provider.id).order_by(TtsModel.model_code)))
    allocations = db.scalar(
        select(func.count(TenantTtsAllocation.id)).join(TtsModel, TtsModel.id == TenantTtsAllocation.model_id).where(TtsModel.provider_id == provider.id)
    )
    tenants = db.execute(
        text(
            "SELECT t.id::text AS id, t.name FROM tenants t WHERE t.id IN ("
            "SELECT a.tenant_id FROM sa_tenant_tts_allocations a JOIN sa_tts_models m ON m.id = a.model_id WHERE m.provider_id = :p"
            ") ORDER BY t.name"
        ),
        {"p": provider.id},
    ).mappings().all()
    return DeleteImpact(
        provider_id=provider.id,
        display_name=provider.display_name,
        has_credential=credential_ready(provider),
        version_count=_version_count(db, [provider.id]).get(provider.id, 0),
        model_count=len(codes),
        model_codes=codes,
        allocation_count=int(allocations or 0),
        tenants=[DeleteImpactTenant(**row) for row in tenants],
        can_delete=not allocations,
    )


def delete_provider(db: Session, provider_id: UUID, confirm: str, actor: str) -> DeleteResult:
    """Delete a provider, its key and its models. Refused while any tenant still has one of its models.

    The caller must send the provider's name as `confirm`. All of it is deleted or none of it.
    """
    provider = _get_provider(db, provider_id, lock=True)
    if confirm.strip() != provider.display_name:
        db.rollback()
        raise _fail(status.HTTP_422_UNPROCESSABLE_ENTITY, "Type the provider's name exactly to confirm the delete")
    try:
        models = list(db.scalars(select(TtsModel).where(TtsModel.provider_id == provider.id).with_for_update()))
        model_ids = [m.id for m in models]
        count = (
            db.scalar(select(func.count(TenantTtsAllocation.id)).where(TenantTtsAllocation.model_id.in_(model_ids))) if model_ids else 0
        ) or 0
        if count:
            raise _fail(
                status.HTTP_409_CONFLICT,
                f"{count} tenant allocation(s) still use this provider's models. Remove them first, or switch the provider off instead",
            )
        for m in models:
            write_audit(
            db, actor, "tts_model_deleted", entity_type="tts_model", entity_id=m.id, old=_label(provider, m),
            details={"target": _label(provider, m), "removed": {"model_code": m.model_code, "was_active": m.is_active}},
        )
        versions = _version_count(db, [provider.id]).get(provider.id, 0)
        tenant_rows = list(db.scalars(select(TenantTtsProviderAllocation).where(TenantTtsProviderAllocation.provider_id == provider.id)))
        write_audit(
            db, actor, "tts_provider_deleted", entity_type="tts_provider", entity_id=provider.id, old=provider.display_name, new=f"{versions} versions, {len(models)} models",
            details={
                "target": provider.display_name,
                "removed": {
                    "versions": versions,
                    "models": [m.model_code for m in models],
                    "tenants": [{"tenant_id": r.tenant_id, "amount": r.balance_value, "unit": r.balance_unit, "was_enabled": r.is_enabled} for r in tenant_rows],
                },
            },
        )
        result = DeleteResult(provider_name=provider.display_name, versions_deleted=versions, models_deleted=len(models))
        if model_ids:
            db.execute(delete(TtsModel).where(TtsModel.provider_id == provider.id))
        db.execute(delete(TtsProviderVersion).where(TtsProviderVersion.provider_id == provider.id))
        # Tenants that were given the provider but none of its models: their provider rows go with it.
        db.execute(delete(TenantTtsProviderAllocation).where(TenantTtsProviderAllocation.provider_id == provider.id))
        db.execute(delete(TtsProvider).where(TtsProvider.id == provider.id))
        db.commit()
    except Exception:
        db.rollback()
        raise
    return result
