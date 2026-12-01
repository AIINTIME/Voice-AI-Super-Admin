"""LLM providers, their API keys, and the model catalogue, as the Super Admin manages them.

Rules this module keeps:
- Nothing is hard-deleted. Off is is_active = false, old is is_deprecated = true.
- Switching a provider off never writes to its models. Availability is worked out from both, by the one rule in access.py.
- The API key is encrypted before it is stored, decrypted only in memory to validate it, and never returned or logged.
- Every change writes sa_audit_log in the same transaction as the change.
"""

from datetime import datetime, timezone
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import delete, func, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.audit import diff_fields, write_audit
from app.core.crypto import CryptoError, decrypt_secret, encrypt_secret
from app.modules.llm_allocations import providers as provider_alloc
from app.modules.llm_allocations.models import TenantLlmAllocation, TenantLlmProviderAllocation
from app.modules.llm_registry import catalog, validators
from app.modules.llm_registry.models import LlmModel, LlmProvider
from app.modules.llm_registry.schemas import (
    DeleteImpact,
    DeleteImpactTenant,
    DeleteResult,
    CredentialSet,
    ModelCreate,
    ModelOut,
    ModelUpdate,
    ProviderCreate,
    ProviderOut,
    ProviderUpdate,
    ValidateResult,
    _check_reasoning,
)


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _commit(db: Session) -> None:
    try:
        db.commit()
    except Exception:
        db.rollback()
        raise


def _model_urls(db: Session, provider_ids: list[UUID]) -> dict[UUID, list[str]]:
    """The distinct API URLs of each provider's models, in the order of the models. The URL belongs to the model."""
    rows = db.execute(
        select(LlmModel.provider_id, LlmModel.api_base_url)
        .where(LlmModel.provider_id.in_(provider_ids))
        .order_by(LlmModel.sort_order, LlmModel.model_code)
    ).all()
    urls: dict[UUID, list[str]] = {pid: [] for pid in provider_ids}
    for provider_id, url in rows:
        if url not in urls[provider_id]:
            urls[provider_id].append(url)
    return urls


def _provider_out(db: Session, p: LlmProvider, urls: dict[UUID, list[str]] | None = None) -> ProviderOut:
    model_urls = (urls or _model_urls(db, [p.id])).get(p.id, [])
    return ProviderOut(
        id=p.id,
        provider_code=p.provider_code,
        display_name=p.display_name,
        description=p.description,
        is_active=p.is_active,
        sort_order=p.sort_order,
        model_urls=model_urls,
        has_credential=p.encrypted_api_key is not None,
        credential_name=p.credential_name,
        key_status=p.key_status,  # type: ignore[arg-type]
        last_validated_at=p.last_validated_at,
        credit_available_status=p.credit_available_status,  # type: ignore[arg-type]
        credit_status_checked_at=p.credit_status_checked_at,
        token_limit=p.token_limit,
        created_at=p.created_at,
        updated_at=p.updated_at,
    )


def apply_token_limit(db: Session, provider: LlmProvider, value: int, actor: str, creating: bool = False) -> bool:
    """Set the token limit of a locked provider row (Settings). The caller commits. Returns True when it changed: the same number again changes
    nothing and writes no audit row.

    The limit is a fixed pool that tenants share: it cannot be set below what tenants already hold (409)."""
    if provider.token_limit == value:
        return False
    if not creating:
        provider_alloc.check_pool(db, provider, value)  # strict: the tenants' amounts must still fit
    old = provider.token_limit
    provider.token_limit = value
    provider.updated_at = _now()
    write_audit(
        db, actor, "llm_balance_updated", entity_type="llm_provider", entity_id=provider.id,
        old=str(old) if old is not None else "none", new=str(value),
        details={"target": provider.display_name, "token_limit": {"old": old, "new": value}},
    )
    return True


def _model_out(m: LlmModel, p: LlmProvider) -> ModelOut:
    return ModelOut(
        id=m.id,
        provider_id=m.provider_id,
        provider_code=p.provider_code,
        provider_is_active=p.is_active,
        model_code=m.model_code,
        display_name=m.display_name,
        description=m.description,
        api_base_url=m.api_base_url,
        supports_reasoning=m.supports_reasoning,
        supported_reasoning_efforts=m.supported_reasoning_efforts,
        default_reasoning_effort=m.default_reasoning_effort,
        supports_vision=m.supports_vision,
        supports_tools=m.supports_tools,
        supports_streaming=m.supports_streaming,
        context_window=m.context_window,
        max_output_tokens=m.max_output_tokens,
        is_active=m.is_active,
        is_deprecated=m.is_deprecated,
        is_globally_available=p.is_active and m.is_active and not m.is_deprecated,
        sort_order=m.sort_order,
        created_at=m.created_at,
        updated_at=m.updated_at,
    )


def _get_provider(db: Session, provider_id: UUID, lock: bool = False) -> LlmProvider:
    provider = db.get(LlmProvider, provider_id, with_for_update=lock)
    if provider is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Provider not found")
    return provider


def _get_model(db: Session, model_id: UUID, lock: bool = False) -> LlmModel:
    model = db.get(LlmModel, model_id, with_for_update=lock)
    if model is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Model not found")
    return model


# ---------------------------------------------------------------- providers
def list_providers(db: Session) -> list[ProviderOut]:
    rows = db.scalars(select(LlmProvider).order_by(LlmProvider.sort_order, LlmProvider.provider_code)).all()
    urls = _model_urls(db, [p.id for p in rows])
    return [_provider_out(db, p, urls) for p in rows]


def get_provider(db: Session, provider_id: UUID) -> ProviderOut:
    return _provider_out(db, _get_provider(db, provider_id))


def create_provider(db: Session, payload: ProviderCreate, actor: str) -> ProviderOut:
    if payload.is_active:
        # A new provider has no key yet, and a provider can only be on while it has one.
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Add an API key first. A provider switches on when its first key is added")
    if db.scalar(select(LlmProvider.id).where(LlmProvider.provider_code == payload.provider_code)) is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="A provider with this code already exists")
    provider = LlmProvider(
        provider_code=payload.provider_code,
        display_name=payload.display_name,
        description=payload.description,
        sort_order=payload.sort_order,
        is_active=payload.is_active,
    )
    try:
        db.add(provider)
        db.flush()
        write_audit(db, actor, "llm_provider_created", entity_type="llm_provider", entity_id=provider.id, new=provider.provider_code)
        if payload.token_limit is not None:
            apply_token_limit(db, provider, payload.token_limit, actor, creating=True)
        _commit(db)
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="A provider with this code already exists") from None
    db.refresh(provider)
    return _provider_out(db, provider)


def update_provider(db: Session, provider_id: UUID, payload: ProviderUpdate, actor: str) -> ProviderOut:
    provider = _get_provider(db, provider_id, lock=True)
    changes = payload.model_dump(exclude_unset=True)
    if not changes:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="There is nothing to save")
    for field in ("display_name", "sort_order", "token_limit"):
        if field in changes and changes[field] is None:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=f"{field} cannot be empty")
    if "credit_available_status" in changes:
        if changes["credit_available_status"] is None:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="credit_available_status cannot be empty")
    new_limit = changes.pop("token_limit", None)  # the limit has its own rule (the pool) and its own audit row
    if new_limit is not None:
        apply_token_limit(db, provider, new_limit, actor)
    if changes:
        if "credit_available_status" in changes:
            provider.credit_status_checked_at = _now()
        before = {field: getattr(provider, field) for field in changes}
        for field, value in changes.items():
            setattr(provider, field, value)
        provider.updated_at = _now()
        write_audit(
            db, actor, "llm_provider_updated", entity_type="llm_provider", entity_id=provider.id, new=", ".join(sorted(changes)),
            details={"target": provider.display_name, "changed": diff_fields(before, changes)},
        )
    _commit(db)
    db.refresh(provider)
    return _provider_out(db, provider)


def set_provider_status(db: Session, provider_id: UUID, is_active: bool, actor: str) -> ProviderOut:
    """Switch a provider on or off. Its models are not touched: the rule in access.py works out availability.

    Off is always allowed, even while a key is stored. On needs a stored key. Switching it OFF also switches it off for every tenant (their
    model rows and limits are kept); switching it on again gives it back to no tenant.
    """
    provider = _get_provider(db, provider_id, lock=True)
    if is_active and provider.encrypted_api_key is None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Add an API key first. A provider can only be switched on while it has a key")
    if provider.is_active != is_active:
        provider.is_active = is_active
        provider.updated_at = _now()
        write_audit(
            db, actor, "llm_provider_enabled" if is_active else "llm_provider_disabled",
            entity_type="llm_provider", entity_id=provider.id, old="off" if is_active else "on", new="on" if is_active else "off",
        )
        if not is_active:
            provider_alloc.disable_for_all_tenants(db, provider, actor)
        _commit(db)
        db.refresh(provider)
    return _provider_out(db, provider)


# --------------------------------------------------------------- credential
def _crypto_unavailable() -> HTTPException:
    # The reason (key missing, wrong size) goes to the operator through the logs of the failing call, not to the client.
    return HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Key encryption is not configured on the server")


def set_credential(db: Session, provider_id: UUID, payload: CredentialSet, actor: str) -> ProviderOut:
    """Store a new key (encrypted), replacing any old one. last_validated_at is cleared: the new key is unchecked.

    The FIRST key of a provider also switches the provider on. Replacing a key leaves the on/off state as the Super Admin set it,
    so a provider switched off by hand stays off.
    """
    provider = _get_provider(db, provider_id, lock=True)
    try:
        ciphertext, nonce = encrypt_secret(payload.api_key, aad=str(provider.id))
    except CryptoError:
        raise _crypto_unavailable() from None
    replaced = provider.encrypted_api_key is not None
    provider.encrypted_api_key = ciphertext
    provider.encryption_nonce = nonce
    provider.last_validated_at = None
    provider.key_status = "unchecked"  # a new key has not been checked
    if payload.credential_name is not None:
        provider.credential_name = payload.credential_name.strip() or None
    provider.updated_at = _now()
    write_audit(db, actor, "llm_key_replaced" if replaced else "llm_key_set", entity_type="llm_provider", entity_id=provider.id, new=provider.provider_code)
    if not replaced and not provider.is_active:
        provider.is_active = True
        write_audit(db, actor, "llm_provider_enabled", entity_type="llm_provider", entity_id=provider.id, old="off", new="on")
    _commit(db)
    db.refresh(provider)
    return _provider_out(db, provider)


def remove_credential(db: Session, provider_id: UUID, actor: str) -> ProviderOut:
    provider = _get_provider(db, provider_id, lock=True)
    if provider.encrypted_api_key is not None:
        provider.encrypted_api_key = None
        provider.encryption_nonce = None
        provider.credential_name = None
        provider.last_validated_at = None
        provider.key_status = "unchecked"
        provider.updated_at = _now()
        write_audit(db, actor, "llm_key_removed", entity_type="llm_provider", entity_id=provider.id, new=provider.provider_code)
        if provider.is_active:
            # A provider cannot be on without a key.
            provider.is_active = False
            write_audit(db, actor, "llm_provider_disabled", entity_type="llm_provider", entity_id=provider.id, old="on", new="off")
            provider_alloc.disable_for_all_tenants(db, provider, actor)
        _commit(db)
        db.refresh(provider)
    return _provider_out(db, provider)


def validate_credential(db: Session, provider_id: UUID, actor: str) -> ValidateResult:
    """Decrypt the stored key in memory and make one read-only call to the provider, and save what it said about the key.

    valid: key_status is valid. rejected (401 or 403): key_status is rejected, so a revoked key shows as such. Both set
    last_validated_at. Anything else (rate limit, outage) says nothing about the key, so nothing is saved.
    """
    provider = _get_provider(db, provider_id)
    if provider.encrypted_api_key is None or provider.encryption_nonce is None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This provider has no API key")
    # The URL belongs to the model, so the key is checked at the URL of the provider's first model.
    url = db.scalar(select(LlmModel.api_base_url).where(LlmModel.provider_id == provider.id).order_by(LlmModel.sort_order, LlmModel.model_code).limit(1))
    if url is None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Add a model first. The key is checked at a model's API URL")
    try:
        api_key = decrypt_secret(provider.encrypted_api_key, provider.encryption_nonce, aad=str(provider.id))
    except CryptoError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from None

    listing = catalog.list_provider_models(provider.provider_code, url, api_key)
    del api_key
    result = validators.ValidationResult(
        listing.outcome == "valid",
        "The provider accepted the key" if listing.outcome == "valid" else listing.detail,
        listing.outcome,
        listing.credit,
    )

    if result.outcome in ("valid", "rejected") or result.credit is not None:
        provider = _get_provider(db, provider_id, lock=True)
        # The key may have been replaced while the call was out. Then this answer is about the old key: drop it.
        if provider.encrypted_api_key is not None:
            if result.outcome in ("valid", "rejected"):
                provider.key_status = result.outcome
                provider.last_validated_at = _now()
                write_audit(
                    db, actor, "llm_key_validated" if result.outcome == "valid" else "llm_key_rejected",
                    entity_type="llm_provider", entity_id=provider.id, new=provider.provider_code,
                )
            if result.credit is not None:
                # Credit follows the provider's answer: it answered the call, so credit is available; it said 429, so it is not.
                if provider.credit_available_status != result.credit:
                    write_audit(
                        db, actor, "llm_credit_status", entity_type="llm_provider", entity_id=provider.id,
                        old=provider.credit_available_status, new=result.credit,
                    )
                provider.credit_available_status = result.credit
                provider.credit_status_checked_at = _now()
            _commit(db)
            db.refresh(provider)
    return ValidateResult(
        valid=result.valid,
        detail=result.detail,
        key_status=provider.key_status,
        last_validated_at=provider.last_validated_at,
        credit_available_status=provider.credit_available_status,
        credit_status_checked_at=provider.credit_status_checked_at,
    )


# ------------------------------------------------------------------- models
def list_models(db: Session, provider_id: UUID | None = None) -> list[ModelOut]:
    query = select(LlmModel, LlmProvider).join(LlmProvider, LlmProvider.id == LlmModel.provider_id)
    if provider_id is not None:
        query = query.where(LlmModel.provider_id == provider_id)
    rows = db.execute(query.order_by(LlmProvider.sort_order, LlmModel.sort_order, LlmModel.model_code)).all()
    return [_model_out(m, p) for m, p in rows]


def get_model(db: Session, model_id: UUID) -> ModelOut:
    model = _get_model(db, model_id)
    return _model_out(model, _get_provider(db, model.provider_id))


def create_model(db: Session, payload: ModelCreate, actor: str) -> ModelOut:
    provider = _get_provider(db, payload.provider_id)
    exists = db.scalar(
        select(LlmModel.id).where(
            LlmModel.provider_id == payload.provider_id, LlmModel.model_code == payload.model_code, LlmModel.api_base_url == payload.api_base_url
        )
    )
    if exists is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This provider already has this model at this URL")
    model = LlmModel(**payload.model_dump())
    try:
        db.add(model)
        db.flush()
        write_audit(db, actor, "llm_model_created", entity_type="llm_model", entity_id=model.id, new=f"{provider.provider_code}/{model.model_code}")
        _commit(db)
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This provider already has this model at this URL") from None
    db.refresh(model)
    return _model_out(model, provider)


def update_model(db: Session, model_id: UUID, payload: ModelUpdate, actor: str) -> ModelOut:
    model = _get_model(db, model_id, lock=True)
    provider = _get_provider(db, model.provider_id)
    changes = payload.model_dump(exclude_unset=True)
    if not changes:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="There is nothing to save")
    for field in ("display_name", "supports_reasoning", "supports_vision", "supports_tools", "supports_streaming", "sort_order"):
        if field in changes and changes[field] is None:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=f"{field} cannot be empty")

    supports = changes.get("supports_reasoning", model.supports_reasoning)
    if not supports:
        # Switching reasoning off clears its settings, so no half-configured model is left behind.
        changes["supported_reasoning_efforts"] = None
        changes["default_reasoning_effort"] = None
    efforts = changes.get("supported_reasoning_efforts", model.supported_reasoning_efforts)
    default = changes.get("default_reasoning_effort", model.default_reasoning_effort)
    try:
        _check_reasoning(supports, efforts, default)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)) from None

    before = {field: getattr(model, field) for field in changes}
    for field, value in changes.items():
        setattr(model, field, value)
    model.updated_at = _now()
    write_audit(
        db, actor, "llm_model_updated", entity_type="llm_model", entity_id=model.id, new=", ".join(sorted(changes)),
        details={"target": f"{provider.display_name} / {model.display_name}", "changed": diff_fields(before, changes)},
    )
    _commit(db)
    db.refresh(model)
    return _model_out(model, provider)


def set_model_status(db: Session, model_id: UUID, is_active: bool, actor: str) -> ModelOut:
    model = _get_model(db, model_id, lock=True)
    provider = _get_provider(db, model.provider_id)
    if model.is_active != is_active:
        model.is_active = is_active
        model.updated_at = _now()
        write_audit(
            db, actor, "llm_model_enabled" if is_active else "llm_model_disabled",
            entity_type="llm_model", entity_id=model.id, old="off" if is_active else "on", new="on" if is_active else "off",
        )
        _commit(db)
        db.refresh(model)
    return _model_out(model, provider)


def set_model_deprecated(db: Session, model_id: UUID, is_deprecated: bool, actor: str) -> ModelOut:
    model = _get_model(db, model_id, lock=True)
    provider = _get_provider(db, model.provider_id)
    if model.is_deprecated != is_deprecated:
        model.is_deprecated = is_deprecated
        model.updated_at = _now()
        write_audit(
            db, actor, "llm_model_deprecated" if is_deprecated else "llm_model_undeprecated",
            entity_type="llm_model", entity_id=model.id, new=f"{provider.provider_code}/{model.model_code}",
        )
        _commit(db)
        db.refresh(model)
    return _model_out(model, provider)


# ------------------------------------------------------------- hard delete
def delete_provider_impact(db: Session, provider_id: UUID) -> DeleteImpact:
    """What deleting this provider would remove. Changes nothing."""
    provider = _get_provider(db, provider_id)
    codes = list(db.scalars(select(LlmModel.model_code).where(LlmModel.provider_id == provider.id).order_by(LlmModel.model_code)))
    allocations = db.scalar(
        select(func.count(TenantLlmAllocation.id)).join(LlmModel, LlmModel.id == TenantLlmAllocation.model_id).where(LlmModel.provider_id == provider.id)
    )
    tenants = db.execute(
        text(
            "SELECT t.id::text AS id, t.name FROM tenants t WHERE t.id IN ("
            "SELECT pa.tenant_id FROM sa_tenant_llm_provider_allocations pa WHERE pa.provider_id = :p"
            ") ORDER BY t.name"
        ),
        {"p": provider.id},
    ).mappings().all()
    return DeleteImpact(
        provider_id=provider.id,
        provider_code=provider.provider_code,
        display_name=provider.display_name,
        has_credential=provider.encrypted_api_key is not None,
        model_count=len(codes),
        model_codes=codes,
        allocation_count=int(allocations or 0),
        tenants=[DeleteImpactTenant(**row) for row in tenants],
    )


def delete_provider(db: Session, provider_id: UUID, confirm: str, actor: str) -> DeleteResult:
    """Hard delete a provider and everything under it. It cannot be undone.

    Removes, in one transaction and in this order: every tenant allocation of the provider's models, the models, then the
    provider row, which holds the encrypted key, so the key goes with it. All of it is deleted or none of it. The foreign keys stay
    RESTRICT as a safety net: a step that was missed would fail loudly instead of leaving orphans.

    The caller must send the provider's name as `confirm`. The screen asks for it too, but a wrong call must not delete anything.
    Audit rows are written for the provider, each model and each tenant that lost an allocation. They name no key.
    """
    provider = _get_provider(db, provider_id, lock=True)
    if confirm.strip() != provider.display_name:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Type the provider's name exactly to confirm the delete")
    try:
        models = list(db.scalars(select(LlmModel).where(LlmModel.provider_id == provider.id).with_for_update()))
        model_ids = [m.id for m in models]
        code_by_id = {m.id: m.model_code for m in models}
        allocations = (
            list(db.scalars(select(TenantLlmAllocation).where(TenantLlmAllocation.model_id.in_(model_ids)).with_for_update())) if model_ids else []
        )
        provider_rows = list(
            db.scalars(select(TenantLlmProviderAllocation).where(TenantLlmProviderAllocation.provider_id == provider.id).with_for_update())
        )
        tenants = {a.tenant_id for a in allocations} | {r.tenant_id for r in provider_rows}

        # The rows are about to be deleted, so each audit row keeps a copy of what was removed (never the key).
        for a in allocations:
            write_audit(
                db, actor, "llm_alloc_deleted", tenant_id=a.tenant_id, entity_type="llm_allocation", entity_id=a.id,
                old=f"{provider.provider_code}/{code_by_id[a.model_id]}",
                details={"target": f"{provider.display_name} / {code_by_id[a.model_id]}", "removed": {"was_enabled": a.is_enabled, "token_limit": a.token_limit}},
            )
        for m in models:
            write_audit(
                db, actor, "llm_model_deleted", entity_type="llm_model", entity_id=m.id, old=f"{provider.provider_code}/{m.model_code}",
                details={"target": f"{provider.display_name} / {m.display_name}", "removed": {"model_code": m.model_code, "was_active": m.is_active}},
            )
        write_audit(
            db, actor, "llm_provider_deleted", entity_type="llm_provider", entity_id=provider.id,
            old=provider.provider_code, new=f"{len(models)} models, {len(tenants)} tenants",
            details={
                "target": provider.display_name,
                "removed": {
                    "provider_code": provider.provider_code,
                    "token_limit": provider.token_limit,
                    "models": [m.model_code for m in models],
                    "tenants_affected": len(tenants),
                    "tenant_token_limits": [{"tenant_id": r.tenant_id, "token_limit": r.token_limit, "was_enabled": r.is_enabled} for r in provider_rows],
                },
            },
        )
        result = DeleteResult(
            provider_code=provider.provider_code, models_deleted=len(models), allocations_deleted=len(allocations), tenants_affected=len(tenants)
        )

        if model_ids:
            db.execute(delete(TenantLlmAllocation).where(TenantLlmAllocation.model_id.in_(model_ids)))
            db.execute(delete(LlmModel).where(LlmModel.provider_id == provider.id))
        # The tenants' provider rows go after their model rows (a foreign key keeps the order honest), then the provider itself.
        db.execute(delete(TenantLlmProviderAllocation).where(TenantLlmProviderAllocation.provider_id == provider.id))
        db.execute(delete(LlmProvider).where(LlmProvider.id == provider.id))
        db.commit()
    except Exception:
        db.rollback()
        raise
    return result
