"""Save a provider, its API key, its versions with their model names, and changes to its versions and models, in one request, exactly as typed.

Nothing is checked with the provider: no key check, no model check, no address check. The save is one transaction, so it is all
saved or nothing is.

- A new provider (provider_name) needs an API key. An existing one (provider_id) keeps its key unless a new key is sent or remove_key
  is true. A provider name is unique (case ignored).
- `versions` add new provider versions (version_name, optional version_code) or add model names to a version that exists (version_id).
  The version code is the id used when a model is called, unique across all providers; it is made from the provider name and the version
  name when none is typed. `models` are model names with no version typed: they go under the provider's "no version provided" version.
- version_changes rename, recode or delete versions the provider already has. Deleting a version deletes its models.
- model_changes switch, deprecate or delete models the provider already has, together with everything else: if any part is refused
  (a model with tenants cannot be deleted, a deprecated model cannot be switched on, a code is taken), nothing is saved.
- Each model name is saved switched off. A name the provider already has, under any version, is reported, not saved twice.
- If the provider ends with no model at all, one "no model provided" row is made, so a tenant can still be given that provider (tenants
  are given models, never a provider alone).
"""

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.audit import write_audit
from app.modules.tts import service
from app.modules.tts.models import TtsModel, TtsProvider, TtsProviderVersion
from app.modules.tts.schemas import NO_MODEL, ModelChange, RejectedModel, SetupModel, SetupRequest, SetupResult, VersionChange


def _new_model(db: Session, provider: TtsProvider, version: TtsProviderVersion, code: str, actor: str) -> TtsModel:
    model = TtsModel(provider_id=provider.id, version_id=version.id, model_code=code, display_name=code, is_active=False)
    db.add(model)
    db.flush()
    write_audit(db, actor, "tts_model_created", entity_type="tts_model", entity_id=model.id, new=service._label(provider, model))
    return model


def _apply_changes(db: Session, provider: TtsProvider, changes: list[ModelChange], actor: str) -> int:
    """Apply the changes to models the provider already has. Returns how many changed something. The caller commits."""
    applied = 0
    for change in changes:
        model = service._get_model(db, change.model_id, lock=True)
        if model.provider_id != provider.id:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="A model in the changes does not belong to this provider")
        if change.delete:
            service.remove_model(db, provider, model, actor)
            applied += 1
            continue
        # The end state decides: deprecate or undo first, then switch, so a model that ends up deprecated cannot be switched on.
        if change.is_deprecated is not None and service.mark_deprecated(db, provider, model, change.is_deprecated, actor):
            applied += 1
        if change.is_active is not None and service.switch_model(db, model, change.is_active, actor):
            applied += 1
    return applied


def _own_version(db: Session, provider: TtsProvider, version_id, lock: bool = True) -> TtsProviderVersion:
    version = service._get_version(db, version_id, lock=lock)
    if version.provider_id != provider.id:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="A version in the request does not belong to this provider")
    return version


def _apply_version_changes(db: Session, provider: TtsProvider, changes: list[VersionChange], actor: str) -> int:
    """Rename, recode or delete versions the provider already has. Returns how many changed something. The caller commits."""
    applied = 0
    for change in changes:
        version = _own_version(db, provider, change.version_id)
        if change.delete:
            service.remove_version(db, provider, version, actor)
            applied += 1
        elif service.change_version(db, provider, version, change.display_name, change.version_code, actor):
            applied += 1
    return applied


def setup_tts(db: Session, payload: SetupRequest, actor: str) -> SetupResult:
    created = key_saved = key_removed = placeholder_created = default_version_created = balance_changed = False
    changes_applied = version_changes_applied = versions_created = 0
    saved_codes: list[str] = []
    rejected: list[RejectedModel] = []
    try:
        if payload.provider_id is not None:
            provider = service._get_provider(db, payload.provider_id, lock=True)
        else:
            assert payload.provider_name is not None
            if db.scalar(select(TtsProvider.id).where(func.lower(TtsProvider.display_name) == payload.provider_name.lower())) is not None:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=f"A provider named {payload.provider_name} already exists. Pick it from the list to add a key or versions",
                )
            provider = TtsProvider(display_name=payload.provider_name, is_active=False)
            db.add(provider)
            db.flush()
            write_audit(db, actor, "tts_provider_created", entity_type="tts_provider", entity_id=provider.id, new=provider.display_name)
            created = True

        # The balance is needed once: for a new provider, and for one saved before balances existed. After that it may be left out.
        if payload.balance is None and not service.has_balance(provider):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Enter the account balance: credits or minutes, the value, the amount paid and its currency.",
            )
        if payload.balance is not None:
            balance_changed = service.apply_balance(db, provider, payload.balance, actor)

        if payload.remove_key:
            key_removed = service.drop_key(db, provider, actor)
        elif payload.api_key is None and not service.credential_ready(provider):
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Enter the API key.")
        if payload.api_key is not None:
            service.store_key(db, provider, payload.api_key, payload.credential_name, actor)
            key_saved = True

        # Models first, then versions, so a version that is deleted takes only the models that are left.
        changes_applied = _apply_changes(db, provider, payload.model_changes, actor)
        version_changes_applied = _apply_version_changes(db, provider, payload.version_changes, actor)

        have = set(db.scalars(select(TtsModel.model_code).where(TtsModel.provider_id == provider.id)))
        first_version: TtsProviderVersion | None = None

        def add_models(version: TtsProviderVersion, models: list[SetupModel]) -> None:
            for sm in models:
                if sm.model_code in have:
                    rejected.append(RejectedModel(model_code=sm.model_code, reason="This provider already has this model"))
                    continue
                _new_model(db, provider, version, sm.model_code, actor)
                have.add(sm.model_code)
                saved_codes.append(sm.model_code)

        for sv in payload.versions:
            if sv.version_id is not None:
                version = _own_version(db, provider, sv.version_id)
            else:
                assert sv.version_name is not None
                version = service.new_version(db, provider, sv.version_name, sv.version_code, actor)
                versions_created += 1
            first_version = first_version or version
            add_models(version, sv.models)

        if payload.models:
            version, made = service.default_version(db, provider, actor)
            default_version_created = default_version_created or made
            first_version = first_version or version
            add_models(version, payload.models)

        if not have:
            # No model at all: keep the provider assignable with one placeholder, under the first version of this save, or a version
            # it already has, or the "no version provided" one.
            version = first_version or db.scalar(
                select(TtsProviderVersion)
                .where(TtsProviderVersion.provider_id == provider.id)
                .order_by(TtsProviderVersion.sort_order, TtsProviderVersion.created_at)
                .limit(1)
            )
            if version is None:
                version, made = service.default_version(db, provider, actor)
                default_version_created = default_version_created or made
            _new_model(db, provider, version, NO_MODEL, actor)
            placeholder_created = True
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="That provider, version or model already exists. Nothing was saved") from None
    except Exception:
        db.rollback()
        raise

    db.refresh(provider)
    parts = []
    if created:
        parts.append("Provider added.")
    if key_saved:
        parts.append("Key saved.")
    if key_removed:
        parts.append("Key removed, so the provider is switched off.")
    if balance_changed:
        parts.append("Balance saved.")
    if versions_created:
        parts.append(f"{versions_created} version(s) added.")
    if version_changes_applied:
        parts.append(f"{version_changes_applied} change(s) to existing versions saved.")
    if changes_applied:
        parts.append(f"{changes_applied} change(s) to existing models saved.")
    if saved_codes:
        parts.append(f"{len(saved_codes)} model(s) added.")
    if default_version_created:
        parts.append('No version name was given, so "no version provided" was made for this provider.')
    if placeholder_created:
        parts.append(f'No model name was given, so "{NO_MODEL}" was saved for this provider.')
    if rejected:
        parts.append(f"{len(rejected)} model(s) were not added.")
    return SetupResult(
        saved=created
        or key_saved
        or key_removed
        or balance_changed
        or versions_created > 0
        or version_changes_applied > 0
        or changes_applied > 0
        or bool(saved_codes)
        or default_version_created
        or placeholder_created,
        detail=" ".join(parts) or "Nothing changed.",
        provider=service.provider_out(db, provider),
        models=service.list_models(db, provider.id),
        versions=service.list_versions(db, provider.id),
        saved_model_codes=saved_codes,
        rejected=rejected,
        placeholder_created=placeholder_created,
        default_version_created=default_version_created,
        version_changes_applied=version_changes_applied,
        changes_applied=changes_applied,
        key_removed=key_removed,
    )
