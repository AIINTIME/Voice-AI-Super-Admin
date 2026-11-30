"""The provider step for LLMs: a tenant is given a PROVIDER first, and only then its models. The token limit is one total per tenant and provider.

Rules: a model can be switched on only while its provider is on for the tenant (and on in Settings). A provider switched off in Settings is
switched off for every tenant; switching it on again gives it to nobody. The database refuses a model allocation without its provider row.
"""

import uuid

import pytest
from alembic.migration import MigrationContext
from alembic.operations import Operations
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from tests.conftest import MIGRATIONS, load_migration, usable

NOT_GIVEN = "not enabled for this tenant"


def put(w, tenant, providers=None, enabled=None):
    body = {}
    if providers is not None:
        body["providers"] = {str(k): v for k, v in providers.items()}
    if enabled is not None:
        body["enabled"] = {str(k): v for k, v in enabled.items()}
    return w.client.put(f"/api/tenants/{tenant}/llm-models", json=body)


def limits(w, tenant):
    r = w.client.get(f"/api/tenants/{tenant}/llm-limits")
    assert r.status_code == 200, r.text
    return r.json()


def put_limits(w, tenant, wanted):
    return w.client.put(f"/api/tenants/{tenant}/llm-limits", json={"limits": {str(k): v for k, v in wanted.items()}})


def audit(w, action):
    with w.engine.connect() as c:
        return [tuple(r) for r in c.execute(text("SELECT tenant_id, old_value, new_value FROM sa_audit_log WHERE action = :a ORDER BY created_at"), {"a": action})]


def prov_row(w, tenant, provider=None):
    with w.engine.connect() as c:
        return c.execute(
            text("SELECT is_enabled, token_limit FROM sa_tenant_llm_provider_allocations WHERE tenant_id = :t AND provider_id = :p"),
            {"t": tenant, "p": provider or w.provider},
        ).first()


@pytest.fixture(autouse=True)
def provider_on(world):
    world.activate_provider()


def models_listing(w, tenant):
    r = w.client.get(f"/api/tenants/{tenant}/llm-models")
    assert r.status_code == 200, r.text
    return r.json()


# ---------------------------------------------------------------- the toggle
def test_a_provider_is_given_to_a_tenant_and_shown_as_enabled(world):
    world.make_model("a")
    assert [p["enabled"] for p in models_listing(world, world.tenant_a)["providers"]] == [False]
    r = put(world, world.tenant_a, providers={world.provider: True})
    assert r.status_code == 200, r.text
    body = r.json()
    assert [(p["provider_code"], p["enabled"], p["provider_is_active"], p["token_limit"]) for p in body["providers"]] == [("openai", True, True, 0)]
    assert audit(world, "llm_palloc_enabled") == [(str(world.tenant_a), "off", "openai")]
    assert models_listing(world, world.tenant_b)["providers"][0]["enabled"] is False  # another tenant is untouched


def test_the_same_provider_save_again_changes_nothing_and_writes_nothing(world):
    world.make_model("a")
    put(world, world.tenant_a, providers={world.provider: True})
    first = prov_row(world, world.tenant_a)
    assert put(world, world.tenant_a, providers={world.provider: True}).status_code == 200
    assert prov_row(world, world.tenant_a) == first and len(audit(world, "llm_palloc_enabled")) == 1
    assert put(world, world.tenant_a, providers={world.provider: False}).status_code == 200
    assert put(world, world.tenant_a, providers={world.provider: False}).status_code == 200
    assert len(audit(world, "llm_palloc_disabled")) == 1


def test_a_provider_that_is_off_in_settings_cannot_be_given_but_can_always_be_taken_back(world):
    world.make_model("a")
    world.client.patch(f"/api/llm/providers/{world.provider}/status", json={"is_active": False})
    r = put(world, world.tenant_a, providers={world.provider: True})
    assert r.status_code == 409 and "Settings" in r.json()["detail"]
    assert prov_row(world, world.tenant_a) is None
    world.activate_provider()
    assert put(world, world.tenant_a, providers={world.provider: True}).status_code == 200
    world.client.patch(f"/api/llm/providers/{world.provider}/status", json={"is_active": False})
    assert put(world, world.tenant_a, providers={world.provider: False}).status_code == 200  # off is always allowed


def test_an_unknown_provider_or_an_empty_save_is_refused(world):
    assert put(world, world.tenant_a, providers={uuid.uuid4(): True}).status_code == 422
    assert world.client.put(f"/api/tenants/{world.tenant_a}/llm-models", json={}).status_code == 422
    assert world.client.put(f"/api/tenants/{world.tenant_a}/llm-models", json={"providers": {}, "enabled": {}}).status_code == 422


# ------------------------------------------------- models need the provider first
def test_a_model_cannot_be_switched_on_before_its_provider_is_given_and_nothing_is_saved(world):
    a = world.make_model("a")
    r = put(world, world.tenant_a, enabled={a: True})
    assert r.status_code == 409 and NOT_GIVEN in r.json()["detail"]
    with world.engine.connect() as c:
        assert c.execute(text("SELECT count(*) FROM sa_tenant_llm_allocations")).scalar() == 0
    assert prov_row(world, world.tenant_a) is None


def test_a_provider_and_its_models_can_be_given_in_one_save(world):
    a, b = world.make_model("a"), world.make_model("b")
    r = put(world, world.tenant_a, providers={world.provider: True}, enabled={a: True, b: True})
    assert r.status_code == 200, r.text
    assert {m["model_id"] for m in r.json()["models"] if m["enabled"]} == {a, b}
    assert usable(world, world.tenant_a, a) and usable(world, world.tenant_a, b)


def test_a_provider_switched_off_and_a_model_switched_on_in_the_same_save_is_refused_whole(world):
    a = world.make_model("a")
    put(world, world.tenant_a, providers={world.provider: True})
    r = put(world, world.tenant_a, providers={world.provider: False}, enabled={a: True})
    assert r.status_code == 409
    assert prov_row(world, world.tenant_a)[0] is True  # the provider switch was undone with the rest
    assert len(audit(world, "llm_palloc_disabled")) == 0


def test_the_provider_off_for_a_tenant_keeps_its_models_but_they_stop_working_until_it_is_back(world):
    a = world.make_model("a")
    put(world, world.tenant_a, providers={world.provider: True}, enabled={a: True})
    assert usable(world, world.tenant_a, a)
    put(world, world.tenant_a, providers={world.provider: False})
    assert not usable(world, world.tenant_a, a)
    listed = {m["model_id"]: m for m in models_listing(world, world.tenant_a)["models"]}
    assert listed[a]["enabled"] is True and listed[a]["is_usable"] is False  # kept, not usable
    # A model of a provider that is off for the tenant cannot be switched on again, but can be switched off.
    assert put(world, world.tenant_a, enabled={a: False}).status_code == 200
    assert put(world, world.tenant_a, enabled={a: True}).status_code == 409
    put(world, world.tenant_a, providers={world.provider: True}, enabled={a: True})
    assert usable(world, world.tenant_a, a)


def test_the_allocation_routes_need_the_provider_too(world):
    a = world.make_model("a")
    assert world.allocate(world.tenant_a, a, give=False).status_code == 409  # no provider row at all
    world.give_provider(world.tenant_a, a, on=False)
    assert world.allocate(world.tenant_a, a, give=False).status_code == 409  # a provider row, but switched off
    r = world.allocate(world.tenant_a, a, give=False, is_enabled=False)  # a switched-off model row may exist: the provider row does
    assert r.status_code == 201
    allocation = r.json()["id"]
    assert world.client.patch(f"/api/llm-allocations/{allocation}/status", json={"is_enabled": True}).status_code == 409
    world.give_provider(world.tenant_a, a, on=True)
    assert world.client.patch(f"/api/llm-allocations/{allocation}/status", json={"is_enabled": True}).status_code == 200


# ----------------------------------------------------- cascade from Settings
def _two_tenants_with_models(w):
    a = w.make_model("a")
    for t in (w.tenant_a, w.tenant_b):
        put(w, t, providers={w.provider: True}, enabled={a: True})
    put_limits(w, w.tenant_a, {w.provider: 500})
    return a


def test_switching_a_provider_off_in_settings_switches_it_off_for_every_tenant_and_keeps_their_rows(world):
    a = _two_tenants_with_models(world)
    r = world.client.patch(f"/api/llm/providers/{world.provider}/status", json={"is_active": False})
    assert r.status_code == 200
    for t in (world.tenant_a, world.tenant_b):
        assert prov_row(world, t)[0] is False
        assert not usable(world, t, a)
    assert prov_row(world, world.tenant_a)[1] == 500  # the limit is kept
    assert sorted(x[0] for x in audit(world, "llm_palloc_disabled")) == sorted([str(world.tenant_a), str(world.tenant_b)])
    with world.engine.connect() as c:
        assert c.execute(text("SELECT count(*) FROM sa_tenant_llm_allocations WHERE is_enabled")).scalar() == 2  # model rows untouched


def test_switching_it_back_on_in_settings_gives_it_to_nobody(world):
    a = _two_tenants_with_models(world)
    world.client.patch(f"/api/llm/providers/{world.provider}/status", json={"is_active": False})
    world.client.patch(f"/api/llm/providers/{world.provider}/status", json={"is_active": True})
    assert all(prov_row(world, t)[0] is False for t in (world.tenant_a, world.tenant_b))
    assert not usable(world, world.tenant_a, a)
    assert put(world, world.tenant_a, providers={world.provider: True}).status_code == 200  # the Super Admin gives it back, one tenant
    assert usable(world, world.tenant_a, a) and not usable(world, world.tenant_b, a)


def test_a_tenant_that_already_had_it_off_writes_no_audit_row_when_settings_switches_the_provider_off(world):
    _two_tenants_with_models(world)
    put(world, world.tenant_b, providers={world.provider: False})
    before = len(audit(world, "llm_palloc_disabled"))
    world.client.patch(f"/api/llm/providers/{world.provider}/status", json={"is_active": False})
    assert len(audit(world, "llm_palloc_disabled")) == before + 1  # only tenant A


def test_removing_the_key_switches_the_provider_off_for_every_tenant(world):
    a = _two_tenants_with_models(world)
    assert world.client.delete(f"/api/llm/providers/{world.provider}/credential").status_code == 200
    assert all(prov_row(world, t)[0] is False for t in (world.tenant_a, world.tenant_b))
    assert not usable(world, world.tenant_a, a)


def test_switching_a_provider_that_was_already_off_writes_nothing(world):
    world.client.patch(f"/api/llm/providers/{world.provider}/status", json={"is_active": False})
    before = len(audit(world, "llm_palloc_disabled"))
    world.client.patch(f"/api/llm/providers/{world.provider}/status", json={"is_active": False})
    assert len(audit(world, "llm_palloc_disabled")) == before


# ---------------------------------------------------------------- the limits
def test_the_limits_list_shows_only_providers_given_to_the_tenant_with_their_models(world):
    a = world.make_model("a")
    other = world.client.post("/api/llm/providers", json={"provider_code": "acme", "display_name": "Acme"}).json()["id"]
    world.activate_provider(provider_id=other)
    world.make_model("b", provider_id=other)
    assert limits(world, world.tenant_a)["providers"] == []
    put(world, world.tenant_a, providers={world.provider: True}, enabled={a: True})
    body = limits(world, world.tenant_a)
    assert [(p["provider_code"], p["token_limit"], [m["display_name"] for m in p["models"]]) for p in body["providers"]] == [("openai", 0, ["a"])]
    assert body["tenant_status"] in ("active", "onboarding")


def test_a_provider_given_with_no_model_yet_is_listed_for_a_limit(world):
    world.make_model("a")
    put(world, world.tenant_a, providers={world.provider: True})
    assert [p["models"] for p in limits(world, world.tenant_a)["providers"]] == [[]]


def test_a_limit_is_saved_once_for_the_whole_provider_read_back_and_audited(world):
    a, b = world.make_model("a"), world.make_model("b")
    put(world, world.tenant_a, providers={world.provider: True}, enabled={a: True, b: True})
    r = put_limits(world, world.tenant_a, {world.provider: 1_000_000})
    assert r.status_code == 200, r.text
    assert r.json()["providers"][0]["token_limit"] == 1_000_000
    assert prov_row(world, world.tenant_a)[1] == 1_000_000
    with world.engine.connect() as c:  # the per-model numbers are not used and not written
        assert c.execute(text("SELECT count(*) FROM sa_tenant_llm_allocations WHERE token_limit <> 0")).scalar() == 0
    assert audit(world, "llm_palloc_limit") == [(str(world.tenant_a), "0", "1000000")]
    assert limits(world, world.tenant_b)["providers"] == []  # another tenant is untouched


def test_the_same_number_again_writes_no_audit_row_and_a_change_writes_one(world):
    world.make_model("a")
    put(world, world.tenant_a, providers={world.provider: True})
    put_limits(world, world.tenant_a, {world.provider: 10})
    put_limits(world, world.tenant_a, {world.provider: 10})
    assert len(audit(world, "llm_palloc_limit")) == 1
    put_limits(world, world.tenant_a, {world.provider: 20})
    assert audit(world, "llm_palloc_limit")[-1] == (str(world.tenant_a), "10", "20")
    assert put_limits(world, world.tenant_a, {world.provider: 0}).status_code == 200  # zero is allowed


def test_a_limit_for_a_provider_the_tenant_does_not_have_is_refused_and_nothing_else_is_saved(world):
    a = world.make_model("a")
    other = world.client.post("/api/llm/providers", json={"provider_code": "acme", "display_name": "Acme"}).json()["id"]
    put(world, world.tenant_a, providers={world.provider: True}, enabled={a: True})
    r = put_limits(world, world.tenant_a, {world.provider: 77, other: 5})
    assert r.status_code == 409 and NOT_GIVEN in r.json()["detail"]
    assert prov_row(world, world.tenant_a)[1] == 0 and audit(world, "llm_palloc_limit") == []
    put(world, world.tenant_a, providers={world.provider: False})
    assert put_limits(world, world.tenant_a, {world.provider: 5}).status_code == 409  # switched off for the tenant


@pytest.mark.parametrize("bad", [-1, 9_000_000_000_000_000_001, "abc", 1.5, None])
def test_a_bad_limit_is_refused(world, bad):
    world.make_model("a")
    put(world, world.tenant_a, providers={world.provider: True})
    assert put_limits(world, world.tenant_a, {world.provider: bad}).status_code == 422
    assert prov_row(world, world.tenant_a)[1] == 0


def test_limit_bodies_and_ids_are_checked(world):
    assert world.client.put(f"/api/tenants/{world.tenant_a}/llm-limits", json={"limits": {}}).status_code == 422
    assert world.client.put(f"/api/tenants/{world.tenant_a}/llm-limits", json={"limits": {str(world.provider): 1}, "extra": 1}).status_code == 422
    assert put_limits(world, world.tenant_a, {uuid.uuid4(): 1}).status_code == 422
    assert world.client.get(f"/api/tenants/{uuid.uuid4()}/llm-limits").status_code == 404
    assert put_limits(world, uuid.uuid4(), {world.provider: 1}).status_code == 404


def test_a_suspended_tenant_cannot_be_changed(world):
    a = world.make_model("a")
    put(world, world.tenant_a, providers={world.provider: True}, enabled={a: True})
    with world.engine.begin() as c:
        c.execute(text("UPDATE tenants SET status = 'suspended' WHERE id = :t"), {"t": world.tenant_a})
    assert put_limits(world, world.tenant_a, {world.provider: 5}).status_code == 409
    assert put(world, world.tenant_a, providers={world.provider: False}).status_code == 409
    assert prov_row(world, world.tenant_a) == (True, 0)


def test_the_new_routes_refuse_a_request_with_no_token(anonymous_client):
    # This module's autouse fixture uses the signed-in `world`; here the real sign-in check must run, so drop the override it set.
    from app.core.deps import require_super_admin
    from app.main import app

    app.dependency_overrides.pop(require_super_admin, None)
    t = uuid.uuid4()
    assert anonymous_client.get(f"/api/tenants/{t}/llm-limits").status_code == 401
    assert anonymous_client.put(f"/api/tenants/{t}/llm-limits", json={"limits": {str(t): 1}}).status_code == 401
    assert anonymous_client.put(f"/api/tenants/{t}/llm-models", json={"providers": {str(t): True}}).status_code == 401


# ------------------------------------------------------ the database itself
def _insert_model_row(c, tenant, model, provider):
    c.execute(
        text("INSERT INTO sa_tenant_llm_allocations (tenant_id, model_id, provider_id, token_limit) VALUES (:t, :m, :p, 0)"),
        {"t": tenant, "m": model, "p": provider},
    )


def test_the_database_refuses_a_model_row_with_no_provider_row(world):
    a = world.make_model("a")
    with pytest.raises(IntegrityError):
        with world.engine.begin() as c:
            _insert_model_row(c, world.tenant_a, a, world.provider)


def test_the_database_refuses_a_provider_id_that_is_not_the_models_provider(world):
    a = world.make_model("a")
    other = world.client.post("/api/llm/providers", json={"provider_code": "acme", "display_name": "Acme"}).json()["id"]
    world.give_provider(world.tenant_a, provider_id=other)
    with pytest.raises(IntegrityError):
        with world.engine.begin() as c:
            _insert_model_row(c, world.tenant_a, a, other)  # the tenant has Acme, but model a belongs to OpenAI


def test_the_database_refuses_to_delete_a_provider_row_while_models_of_it_are_given(world):
    a = world.make_model("a")
    put(world, world.tenant_a, providers={world.provider: True}, enabled={a: True})
    with pytest.raises(IntegrityError):
        with world.engine.begin() as c:
            c.execute(text("DELETE FROM sa_tenant_llm_provider_allocations WHERE tenant_id = :t"), {"t": world.tenant_a})


def test_a_switched_off_provider_row_still_allows_its_model_rows(world):
    a = world.make_model("a")
    world.give_provider(world.tenant_a, a, on=False)
    with world.engine.begin() as c:
        _insert_model_row(c, world.tenant_a, a, world.provider)  # the row exists: the foreign key is satisfied
    assert not usable(world, world.tenant_a, a)  # but the access rule needs the provider switched on


def test_a_provider_row_is_unique_per_tenant_and_the_limit_cannot_be_negative(world):
    world.give_provider(world.tenant_a, provider_id=world.provider)
    with pytest.raises(IntegrityError):
        with world.engine.begin() as c:
            c.execute(text("INSERT INTO sa_tenant_llm_provider_allocations (tenant_id, provider_id) VALUES (:t, :p)"), {"t": world.tenant_a, "p": world.provider})
    with pytest.raises(IntegrityError):
        with world.engine.begin() as c:
            c.execute(text("UPDATE sa_tenant_llm_provider_allocations SET token_limit = -1"))


def test_the_table_starts_with_sa_(world):
    with world.engine.connect() as c:
        names = [r[0] for r in c.execute(text("SELECT table_name FROM information_schema.tables WHERE table_name LIKE '%llm_provider_allocations'"))]
    assert names == ["sa_tenant_llm_provider_allocations"]


# --------------------------------------------------------- delete a provider
def test_deleting_a_provider_removes_its_tenant_rows_and_the_impact_counts_a_tenant_with_no_model(world):
    a = world.make_model("a")
    put(world, world.tenant_a, providers={world.provider: True}, enabled={a: True})
    put(world, world.tenant_b, providers={world.provider: True})  # given the provider, no model yet
    impact = world.client.get(f"/api/llm/providers/{world.provider}/delete-impact").json()
    assert sorted(t["name"] for t in impact["tenants"]) == ["A", "B"]
    r = world.client.delete(f"/api/llm/providers/{world.provider}", params={"confirm": "OpenAI"})
    assert r.status_code == 200 and r.json()["tenants_affected"] == 2
    with world.engine.connect() as c:
        assert c.execute(text("SELECT count(*) FROM sa_tenant_llm_provider_allocations")).scalar() == 0
        assert c.execute(text("SELECT count(*) FROM sa_tenant_llm_allocations")).scalar() == 0


# ------------------------------------------------------------------ migration
def _run(engine, path, direction):
    with engine.begin() as connection, Operations.context(MigrationContext.configure(connection)):
        getattr(load_migration(path), direction)()


def test_the_migration_gives_existing_allocations_their_provider_rows_and_the_downgrade_removes_them(make_database):
    names = [p.name for p in MIGRATIONS]
    this = MIGRATIONS[names.index("n6e0f8b2d397_sa_tenant_llm_provider_allocations.py")]
    engine = make_database("palloc", migrated=False)
    for path in MIGRATIONS[: names.index(this.name)]:
        _run(engine, path, "upgrade")
    with engine.begin() as c:
        tenant_a = c.execute(text("INSERT INTO tenants (name) VALUES ('A') RETURNING id")).scalar()
        tenant_b = c.execute(text("INSERT INTO tenants (name) VALUES ('B') RETURNING id")).scalar()
        openai = c.execute(text("SELECT id FROM sa_llm_providers WHERE provider_code = 'openai'")).scalar()
        groq = c.execute(text("SELECT id FROM sa_llm_providers WHERE provider_code = 'groq'")).scalar()
        ids = {}
        for provider, code in ((openai, "o1"), (openai, "o2"), (groq, "g1")):
            ids[code] = c.execute(
                text("INSERT INTO sa_llm_models (provider_id, model_code, display_name, api_base_url) VALUES (:p, :c, :c, 'https://api.example.com/v1') RETURNING id"),
                {"p": provider, "c": code},
            ).scalar()
        rows = [(tenant_a, "o1", 100, True), (tenant_a, "o2", 300, False), (tenant_a, "g1", 50, False), (tenant_b, "o1", 0, True)]
        for tenant, code, limit, on in rows:
            c.execute(
                text("INSERT INTO sa_tenant_llm_allocations (tenant_id, model_id, token_limit, is_enabled) VALUES (:t, :m, :l, :e)"),
                {"t": tenant, "m": ids[code], "l": limit, "e": on},
            )
    _run(engine, this, "upgrade")
    with engine.connect() as c:
        got = {(r[0], r[1]): (r[2], r[3]) for r in c.execute(text("SELECT tenant_id, provider_id, is_enabled, token_limit FROM sa_tenant_llm_provider_allocations"))}
        # One row per tenant and provider. Enabled when any of its models was enabled. The limit is the largest number it had.
        assert got == {
            (tenant_a, openai): (True, 300),
            (tenant_a, groq): (False, 50),
            (tenant_b, openai): (True, 0),
        }
        assert c.execute(text("SELECT count(*) FROM sa_tenant_llm_allocations WHERE provider_id IS NULL")).scalar() == 0
        assert c.execute(text("SELECT count(*) FROM sa_tenant_llm_allocations")).scalar() == 4  # nothing lost
    _run(engine, this, "downgrade")
    with engine.connect() as c:
        assert c.execute(text("SELECT count(*) FROM sa_tenant_llm_allocations")).scalar() == 4
        assert c.execute(text("SELECT count(*) FROM information_schema.columns WHERE table_name = 'sa_tenant_llm_allocations' AND column_name = 'provider_id'")).scalar() == 0
        assert c.execute(text("SELECT count(*) FROM information_schema.tables WHERE table_name = 'sa_tenant_llm_provider_allocations'")).scalar() == 0
    _run(engine, this, "upgrade")  # and up again
    with engine.connect() as c:
        assert c.execute(text("SELECT count(*) FROM sa_tenant_llm_provider_allocations")).scalar() == 3
