"""Add or edit an LLM: the provider, its API key and its models, in one request and one transaction.

The URL belongs to the model. A provider has one key; its models can be at several URLs (DeepSeek: https://api.deepseek.com and
https://api.deepseek.com/anthropic). So before anything is written, every URL that has a new or changed model is asked, with the
key, for its real model list (catalog.py), and each model must be in the list of ITS OWN URL.

- Valid models are saved. Models their URL does not list are skipped and reported.
- Any error saves nothing: a rejected key, a URL that does not answer, no credit (429), a provider that is down. Not the models and
  not a typed key. Nothing unverified gets in. A 429 or a rejection on a STORED key still records credit or key status.
- A model whose code and URL are unchanged is not checked again, so older rows keep working until someone edits them.
- The key is encrypted before it is stored, decrypted only in memory, and never returned or logged.
"""

from datetime import datetime, timezone
from urllib.parse import urlparse
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.audit import diff_fields, write_audit
from app.core.crypto import CryptoError, decrypt_secret, encrypt_secret
from app.modules.llm_allocations import providers as provider_alloc
from app.modules.llm_registry import catalog
from app.modules.llm_registry.models import LlmModel, LlmProvider
from app.modules.llm_registry.schemas import RejectedModel, SetupModel, SetupRequest, SetupResult
from app.modules.llm_registry.service import _get_provider, _provider_out, apply_token_limit, list_models


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _unprocessable(detail: str) -> HTTPException:
    return HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=detail)


def _set_credit(db: Session, provider: LlmProvider, value: str, actor: str) -> None:
    if provider.credit_available_status != value:
        write_audit(db, actor, "llm_credit_status", entity_type="llm_provider", entity_id=provider.id, old=provider.credit_available_status, new=value)
    provider.credit_available_status = value
    provider.credit_status_checked_at = _now()


def _result(db: Session, provider: LlmProvider | None, saved: bool, detail: str, saved_codes: list[str], rejected: list[RejectedModel]) -> SetupResult:
    persisted = provider is not None and provider.id is not None and db.get(LlmProvider, provider.id) is not None
    if persisted:
        db.refresh(provider)
        models = list_models(db, provider.id)
    else:
        models = []
    return SetupResult(
        saved=saved,
        detail=detail,
        provider=_provider_out(db, provider) if persisted else None,
        models=models,
        saved_model_codes=saved_codes,
        rejected=rejected,
    )


def _host(url: str) -> str:
    parsed = urlparse(url)
    return parsed.netloc + parsed.path.rstrip("/")


def setup_llm(db: Session, payload: SetupRequest, actor: str) -> SetupResult:
    creating = payload.provider is not None
    rejected: list[RejectedModel] = []

    # ---- 1. Resolve the provider. Nothing is changed on it yet.
    if creating:
        spec = payload.provider
        assert spec is not None
        if db.scalar(select(LlmProvider.id).where(LlmProvider.provider_code == spec.provider_code)) is not None:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="A provider with this code already exists. To add models to it, use Edit on its row")
        provider = LlmProvider(
            provider_code=spec.provider_code,
            display_name=spec.display_name,
            description=spec.description,
            is_active=False,
        )
        existing: dict[UUID, LlmModel] = {}
        edit_fields: dict = {}
        new_limit = spec.token_limit
    else:
        assert payload.provider_id is not None
        provider = _get_provider(db, payload.provider_id, lock=True)
        existing = {m.id: m for m in db.scalars(select(LlmModel).where(LlmModel.provider_id == provider.id))}
        edit_fields = payload.provider_edit.model_dump(exclude_unset=True) if payload.provider_edit else {}
        if "display_name" in edit_fields and edit_fields["display_name"] is None:
            raise _unprocessable("display_name cannot be empty")
        if "token_limit" in edit_fields and edit_fields["token_limit"] is None:
            raise _unprocessable("token_limit cannot be empty")
        new_limit = edit_fields.pop("token_limit", None)  # the limit has its own rule (the pool) and its own audit row
        if new_limit is not None and new_limit != provider.token_limit:
            # Early, before any call to the provider: a limit below what tenants hold is refused without checking keys or models.
            provider_alloc.check_pool(db, provider, new_limit)

    typed_key = payload.api_key
    has_stored_key = (not creating) and provider.encrypted_api_key is not None
    if typed_key is None and not has_stored_key:
        raise _unprocessable("Add an API key. A provider needs one so its models can be checked")

    # ---- 2. Sort the models: which need checking, which are refused at once. A model is its code AT its URL.
    in_use = {(m.model_code, m.api_base_url) for m in existing.values()}
    plan: list[tuple[str, LlmModel | None, SetupModel]] = []
    to_check: list[SetupModel] = []
    for sm in payload.models:
        if sm.model_id is not None:
            row = existing.get(sm.model_id)
            if row is None:
                raise _unprocessable("A model in the list does not belong to this provider")
            if (sm.model_code, sm.api_base_url) != (row.model_code, row.api_base_url):
                if (sm.model_code, sm.api_base_url) in in_use:
                    rejected.append(RejectedModel(model_code=sm.model_code, reason="This provider already has this model at this URL"))
                    continue
                to_check.append(sm)
            plan.append(("update", row, sm))
        else:
            if (sm.model_code, sm.api_base_url) in in_use:
                rejected.append(RejectedModel(model_code=sm.model_code, reason="This provider already has this model at this URL"))
                continue
            to_check.append(sm)
            plan.append(("create", None, sm))

    # ---- 3. Ask each URL that needs it, once, with the provider's key.
    urls = list(dict.fromkeys(sm.api_base_url for sm in to_check))
    if not urls and typed_key is not None:
        # A new key and no new model: check it at a model it will serve. A provider with no model has no URL to ask.
        first = next(iter(sorted(existing.values(), key=lambda m: (m.sort_order, m.model_code))), None)
        if first is None:
            raise _unprocessable("Add a model first. The key is checked at a model's API URL")
        urls = [first.api_base_url]

    listings: dict[str, catalog.ModelListing] = {}
    if urls:
        key = typed_key
        if key is None:
            try:
                key = decrypt_secret(provider.encrypted_api_key, provider.encryption_nonce, aad=str(provider.id))  # type: ignore[arg-type]
            except CryptoError as exc:
                raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from None
        for url in urls:
            listings[url] = catalog.list_provider_models(provider.provider_code, url, key)
        del key

        failed = [(u, listing) for u, listing in listings.items() if listing.outcome != "valid"]
        if failed:
            # Nothing new is saved. Rejected beats the rest, so the message names the real cause.
            failed.sort(key=lambda item: 0 if item[1].outcome == "rejected" else 1)
            bad_url, bad = failed[0]
            detail = f"{bad.detail} ({_host(bad_url)})"
            rejected += [RejectedModel(model_code=sm.model_code, reason=f"Not checked: {detail}") for _, _, sm in plan]
            if not creating and typed_key is None:
                # The stored key was used, so what came back is a fact about it. Keep that, and only that.
                changed = False
                if any(listing.outcome == "rejected" for _, listing in failed):
                    provider.key_status = "rejected"
                    provider.last_validated_at = _now()
                    write_audit(db, actor, "llm_key_rejected", entity_type="llm_provider", entity_id=provider.id, new=provider.provider_code)
                    changed = True
                credits = [listing.credit for _, listing in failed if listing.credit is not None]
                if credits:
                    _set_credit(db, provider, "exhausted" if "exhausted" in credits else credits[0], actor)
                    changed = True
                if changed:
                    try:
                        db.commit()
                    except Exception:
                        db.rollback()
                        raise
                else:
                    db.rollback()
            else:
                db.rollback()
            return _result(db, None if creating else provider, False, detail, [], rejected)

        # Every URL answered. A code its own URL does not list is not a model there.
        keep: list[tuple[str, LlmModel | None, SetupModel]] = []
        for item in plan:
            sm = item[2]
            if sm in to_check and not catalog.is_listed(provider.provider_code, sm.model_code, listings[sm.api_base_url].codes):
                rejected.append(RejectedModel(model_code=sm.model_code, reason=f"{_host(sm.api_base_url)} does not list a model with this code"))
            else:
                keep.append(item)
        plan = keep

    # ---- 4. Write everything, or nothing.
    saved_codes: list[str] = []
    try:
        if creating:
            db.add(provider)
            db.flush()
            write_audit(db, actor, "llm_provider_created", entity_type="llm_provider", entity_id=provider.id, new=provider.provider_code)
            if new_limit is not None:
                apply_token_limit(db, provider, new_limit, actor, creating=True)
        else:
            if new_limit is not None:
                apply_token_limit(db, provider, new_limit, actor)
            changed_fields = {k: v for k, v in edit_fields.items() if getattr(provider, k) != v}
            before = {k: getattr(provider, k) for k in changed_fields}
            for k, v in changed_fields.items():
                setattr(provider, k, v)
            if changed_fields:
                provider.updated_at = _now()
                write_audit(
                    db, actor, "llm_provider_updated", entity_type="llm_provider", entity_id=provider.id, new=", ".join(sorted(changed_fields)),
                    details={"target": provider.display_name, "changed": diff_fields(before, changed_fields)},
                )

        if typed_key is not None:
            try:
                encrypted = encrypt_secret(typed_key, aad=str(provider.id))
            except CryptoError:
                raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Key encryption is not configured on the server") from None
            replaced = provider.encrypted_api_key is not None
            provider.encrypted_api_key, provider.encryption_nonce = encrypted
            if payload.credential_name is not None:
                provider.credential_name = payload.credential_name.strip() or None
            write_audit(db, actor, "llm_key_replaced" if replaced else "llm_key_set", entity_type="llm_provider", entity_id=provider.id, new=provider.provider_code)
            # The first key switches the provider on. Replacing a key leaves on/off as the Super Admin set it.
            if not replaced and not provider.is_active:
                provider.is_active = True
                write_audit(db, actor, "llm_provider_enabled", entity_type="llm_provider", entity_id=provider.id, old="off", new="on")
            provider.updated_at = _now()

        if listings:
            # Every URL just accepted this key, so its status is valid and its credit is available.
            provider.key_status = "valid"
            provider.last_validated_at = _now()
            _set_credit(db, provider, "available", actor)

        for kind, row, sm in plan:
            if kind == "create":
                model = LlmModel(
                    provider_id=provider.id,
                    model_code=sm.model_code,
                    display_name=sm.display_name,
                    description=sm.description,
                    api_base_url=sm.api_base_url,
                    is_active=True if sm.is_active is None else sm.is_active,
                )
                db.add(model)
                db.flush()
                write_audit(db, actor, "llm_model_created", entity_type="llm_model", entity_id=model.id, new=f"{provider.provider_code}/{model.model_code}")
                saved_codes.append(sm.model_code)
                continue

            assert row is not None
            old_code = row.model_code
            changed_names = []
            if sm.model_code != row.model_code:
                row.model_code = sm.model_code
                changed_names.append("model_code")
            if sm.api_base_url != row.api_base_url:
                row.api_base_url = sm.api_base_url
                changed_names.append("api_base_url")
            if sm.display_name != row.display_name:
                row.display_name = sm.display_name
                changed_names.append("display_name")
            if sm.description != row.description:
                row.description = sm.description
                changed_names.append("description")
            flipped = sm.is_active is not None and sm.is_active != row.is_active
            if flipped:
                row.is_active = bool(sm.is_active)
            if changed_names:
                row.updated_at = _now()
                code_changed = "model_code" in changed_names
                write_audit(
                    db, actor, "llm_model_updated", entity_type="llm_model", entity_id=row.id,
                    old=old_code if code_changed else None, new=sm.model_code if code_changed else ", ".join(changed_names),
                )
            if flipped:
                row.updated_at = _now()
                write_audit(
                    db, actor, "llm_model_enabled" if row.is_active else "llm_model_disabled", entity_type="llm_model", entity_id=row.id,
                    old="off" if row.is_active else "on", new="on" if row.is_active else "off",
                )
            if changed_names or flipped:
                saved_codes.append(sm.model_code)
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="The provider or one of its models already exists") from None
    except Exception:
        db.rollback()
        raise

    if saved_codes or rejected:
        detail = f"{len(saved_codes)} saved" + (f", {len(rejected)} not saved" if rejected else "")
    else:
        detail = "Saved"
    return _result(db, provider, True, detail, saved_codes, rejected)
