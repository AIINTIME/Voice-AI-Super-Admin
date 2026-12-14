"""A password reset by the Super Admin must reach Firebase when the tenant admin is linked to it.

The Voice AI product links an account to Firebase in `auth_identities` (provider 'firebase', provider_subject = Firebase uid). The
reset itself only changes users.password_hash. After it is committed, the app sets the same password on the Firebase account.

Rules under test: the reset is saved whatever Firebase does; the password is never logged or audited; the outcome is in the audit
details (firebase_sync). Firebase is replaced by a fake: no network is used.
"""

import dataclasses
import logging

import pytest
from sqlalchemy import text

from app.core import firebase_sync
from app.modules.tenants import service
from app.modules.tenants.passwords import verify_password

UID = "firebase-uid-123"
EMAIL = "admin@fb.test"


@pytest.fixture(autouse=True)
def saas_tables(engine):
    """Small stand-ins for the SaaS tables the reset reads and writes (same shape the SaaS migrations leave)."""
    with engine.begin() as c:
        c.execute(text("ALTER TABLE users ADD COLUMN IF NOT EXISTS tenant_id uuid, ADD COLUMN IF NOT EXISTS role text, ADD COLUMN IF NOT EXISTS email text, ADD COLUMN IF NOT EXISTS name text, ADD COLUMN IF NOT EXISTS password_hash text, ADD COLUMN IF NOT EXISTS created_at timestamptz DEFAULT now(), ADD COLUMN IF NOT EXISTS updated_at timestamptz DEFAULT now()"))
        c.execute(text("ALTER TABLE tenants ADD COLUMN IF NOT EXISTS gstin text, ADD COLUMN IF NOT EXISTS created_at timestamptz DEFAULT now(), ADD COLUMN IF NOT EXISTS updated_at timestamptz DEFAULT now()"))
        c.execute(text("CREATE TABLE IF NOT EXISTS auth_identities (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE, provider varchar NOT NULL, provider_subject varchar NOT NULL, email varchar, CONSTRAINT uq_ai_user_provider UNIQUE (user_id, provider))"))
        c.execute(text("TRUNCATE auth_identities"))
        c.execute(text("DELETE FROM users WHERE tenant_id IS NOT NULL"))


@pytest.fixture()
def fake_firebase(monkeypatch):
    """Firebase is configured and records every password it is given. `.fail` makes it refuse."""

    class Fake:
        calls: list[tuple[str, str]] = []
        fail: Exception | None = None

    Fake.calls = []
    monkeypatch.setattr(firebase_sync, "is_configured", lambda: True)

    def set_password(uid, password):
        if Fake.fail:
            raise Fake.fail
        Fake.calls.append((uid, password))

    monkeypatch.setattr(firebase_sync, "set_password", set_password)
    return Fake


def _tenant(engine, *, linked: bool, password_hash: str | None = "old-hash") -> str:
    with engine.begin() as c:
        tenant = str(c.execute(text("INSERT INTO tenants (name, status) VALUES ('FB', 'active') RETURNING id")).scalar())
        user = c.execute(
            text("INSERT INTO users (tenant_id, role, email, name, password_hash) VALUES (:t, 'admin', :e, 'Admin', :h) RETURNING id"),
            {"t": tenant, "e": EMAIL, "h": password_hash},
        ).scalar()
        if linked:
            c.execute(text("INSERT INTO auth_identities (user_id, provider, provider_subject, email) VALUES (:u, 'firebase', :s, :e)"), {"u": user, "s": UID, "e": EMAIL})
    return tenant


def _reset(app_client, tenant):
    response = app_client.patch(f"/api/tenants/{tenant}", json={"issue_password": True})
    assert response.status_code == 200, response.text
    return response.json()["password"]


def _stored_hash(engine, tenant) -> str:
    with engine.connect() as c:
        return c.execute(text("SELECT password_hash FROM users WHERE tenant_id = :t"), {"t": tenant}).scalar()


def _audit(engine, tenant) -> list[dict]:
    with engine.connect() as c:
        rows = c.execute(text("SELECT action, details FROM sa_audit_log WHERE tenant_id = :t ORDER BY seq"), {"t": tenant}).all()
    return [{"action": r[0], "details": r[1] or {}} for r in rows]


def _sync_outcome(engine, tenant) -> str | None:
    return next(r["details"].get("firebase_sync") for r in _audit(engine, tenant) if r["action"].startswith("password_email"))


def test_linked_admin_gets_the_new_password_in_firebase(app_client, engine, fake_firebase):
    tenant = _tenant(engine, linked=True)
    issued = _reset(app_client, tenant)

    assert fake_firebase.calls == [(UID, issued["password"])]
    assert verify_password(issued["password"], _stored_hash(engine, tenant))
    assert _sync_outcome(engine, tenant) == "synced"


def test_admin_not_linked_to_firebase_is_left_alone(app_client, engine, fake_firebase):
    tenant = _tenant(engine, linked=False)
    issued = _reset(app_client, tenant)

    assert fake_firebase.calls == []
    assert verify_password(issued["password"], _stored_hash(engine, tenant))
    assert _sync_outcome(engine, tenant) == "not_linked"


def test_first_password_of_an_unlinked_admin_does_not_call_firebase(app_client, engine, fake_firebase):
    tenant = _tenant(engine, linked=False, password_hash=None)
    with engine.begin() as c:
        c.execute(text("UPDATE tenants SET status = 'onboarding' WHERE id = :t"), {"t": tenant})
    issued = _reset(app_client, tenant)

    assert issued["action"] == "password_generated"
    assert fake_firebase.calls == []


def test_firebase_failure_does_not_undo_the_reset(app_client, engine, fake_firebase, caplog):
    tenant = _tenant(engine, linked=True)
    fake_firebase.fail = firebase_sync.FirebaseSyncError("UserNotFoundError: no user")
    with caplog.at_level(logging.DEBUG):
        issued = _reset(app_client, tenant)

    assert verify_password(issued["password"], _stored_hash(engine, tenant))
    actions = [r["action"] for r in _audit(engine, tenant)]
    assert actions[0] == "password_regenerated"
    assert _sync_outcome(engine, tenant) == "failed"
    assert any("Firebase password sync" in r.getMessage() for r in caplog.records)


def test_no_credential_skips_the_sync_and_the_reset_still_works(app_client, engine, monkeypatch, caplog):
    monkeypatch.setattr(firebase_sync, "settings", dataclasses.replace(firebase_sync.settings, firebase_credentials_json="", firebase_credentials_file=""))
    called = []
    monkeypatch.setattr(firebase_sync, "set_password", lambda *a: called.append(a))
    tenant = _tenant(engine, linked=True)
    with caplog.at_level(logging.WARNING):
        issued = _reset(app_client, tenant)

    assert called == []
    assert verify_password(issued["password"], _stored_hash(engine, tenant))
    assert _sync_outcome(engine, tenant) == "skipped"
    assert any("not mirrored to Firebase" in r.getMessage() for r in caplog.records)


def test_link_lookup_failure_does_not_undo_the_reset(app_client, engine, fake_firebase):
    """The usual cause in a real server: sa_app has no SELECT on auth_identities. Here the table is simply missing for a moment."""
    tenant = _tenant(engine, linked=True)
    with engine.begin() as c:
        c.execute(text("ALTER TABLE auth_identities RENAME TO auth_identities_away"))
    try:
        issued = _reset(app_client, tenant)
    finally:
        with engine.begin() as c:
            c.execute(text("ALTER TABLE auth_identities_away RENAME TO auth_identities"))

    assert fake_firebase.calls == []
    assert verify_password(issued["password"], _stored_hash(engine, tenant))
    assert _sync_outcome(engine, tenant) == "failed"


def test_the_password_is_never_logged_or_audited(app_client, engine, fake_firebase, caplog):
    tenant = _tenant(engine, linked=True)
    fake_firebase.fail = firebase_sync.FirebaseSyncError("Boom")
    with caplog.at_level(logging.DEBUG):
        issued = _reset(app_client, tenant)

    secret = issued["password"]
    assert all(secret not in r.getMessage() for r in caplog.records)
    assert all(secret not in str(r) for r in _audit(engine, tenant))


# ---- the module that talks to the Firebase Admin SDK ------------------------------------------------------------------------------


def _settings(monkeypatch, **values):
    base = dataclasses.replace(firebase_sync.settings, firebase_credentials_json="", firebase_credentials_file="", firebase_project_id="")
    monkeypatch.setattr(firebase_sync, "settings", dataclasses.replace(base, **values))


def test_is_configured_needs_a_credential(monkeypatch):
    _settings(monkeypatch)
    assert firebase_sync.is_configured() is False
    _settings(monkeypatch, firebase_credentials_json='{"a": 1}')
    assert firebase_sync.is_configured() is True
    _settings(monkeypatch, firebase_credentials_file="C:/secrets/sa.json")
    assert firebase_sync.is_configured() is True


def test_set_password_without_a_credential_is_refused(monkeypatch):
    _settings(monkeypatch)
    with pytest.raises(firebase_sync.FirebaseSyncError):
        firebase_sync.set_password(UID, "Some-pass-1")


def test_bad_json_is_reported_without_echoing_it(monkeypatch):
    pytest.importorskip("firebase_admin")
    _settings(monkeypatch, firebase_credentials_json="{not json private_key=SECRETVALUE")
    with pytest.raises(firebase_sync.FirebaseSyncError) as caught:
        firebase_sync.set_password(UID, "Some-pass-1")
    assert "SECRETVALUE" not in str(caught.value)
    assert caught.value.__cause__ is None


def test_set_password_calls_the_admin_sdk_and_wraps_its_errors(monkeypatch):
    pytest.importorskip("firebase_admin")
    from firebase_admin import auth

    _settings(monkeypatch, firebase_credentials_json='{"type": "service_account"}')
    app = object()
    monkeypatch.setattr(firebase_sync, "_get_app", lambda: app)
    seen = {}

    def update_user(uid, **kwargs):
        seen.update(uid=uid, **kwargs)

    monkeypatch.setattr(auth, "update_user", update_user)
    firebase_sync.set_password(UID, "Some-pass-1")
    assert seen == {"uid": UID, "password": "Some-pass-1", "app": app}

    def refuse(uid, **kwargs):
        raise auth.UserNotFoundError("No user record found")

    monkeypatch.setattr(auth, "update_user", refuse)
    with pytest.raises(firebase_sync.FirebaseSyncError) as caught:
        firebase_sync.set_password(UID, "Some-pass-1")
    assert "UserNotFoundError" in str(caught.value)
    assert "Some-pass-1" not in str(caught.value)
