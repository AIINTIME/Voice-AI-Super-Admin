"""Hard delete of a provider: its key, its models and every tenant allocation of them go together, or nothing goes."""

import json

import pytest
from sqlalchemy import text

SECRET = "sk-test-SECRETVALUE123"


def delete(w, pid, confirm):
    return w.client.delete(f"/api/llm/providers/{pid}", params={"confirm": confirm} if confirm is not None else {})


def name_of(w, pid):
    return w.client.get(f"/api/llm/providers/{pid}").json()["display_name"]


def counts(w):
    with w.engine.connect() as c:
        return {
            t: c.execute(text(f"SELECT count(*) FROM {t}")).scalar()
            for t in ("sa_llm_providers", "sa_llm_models", "sa_tenant_llm_allocations", "tenants")
        }


@pytest.fixture()
def stocked(world):
    """OpenAI (key, two models) given to tenants A and B; a second provider with one model given to tenant A."""
    world.activate_provider()
    world.m1, world.m2 = world.make_model("m1"), world.make_model("m2")
    other = world.client.post("/api/llm/providers", json={"provider_code": "acme", "display_name": "Acme"}).json()["id"]
    world.activate_provider(provider_id=other)
    world.other, world.other_model = other, world.make_model("keep", provider_id=other)
    for tenant, model in ((world.tenant_a, world.m1), (world.tenant_a, world.m2), (world.tenant_b, world.m1), (world.tenant_a, world.other_model)):
        assert world.allocate(tenant, model).status_code == 201
    return world


def test_delete_removes_the_provider_its_models_and_every_allocation(stocked):
    w = stocked
    before = counts(w)
    r = delete(w, w.provider, "OpenAI")
    assert r.status_code == 200, r.text
    assert r.json() == {"provider_code": "openai", "models_deleted": 2, "allocations_deleted": 3, "tenants_affected": 2}
    after = counts(w)
    assert after["sa_llm_providers"] == before["sa_llm_providers"] - 1
    assert after["sa_llm_models"] == before["sa_llm_models"] - 2
    assert after["sa_tenant_llm_allocations"] == before["sa_tenant_llm_allocations"] - 3
    assert after["tenants"] == before["tenants"]  # the SaaS tenants are never touched
    assert w.client.get(f"/api/llm/providers/{w.provider}").status_code == 404


def test_the_key_is_gone_with_the_row(stocked):
    w = stocked
    delete(w, w.provider, "OpenAI")
    with w.engine.connect() as c:
        assert c.execute(text("SELECT count(*) FROM sa_llm_providers WHERE provider_code='openai'")).scalar() == 0
        # no column of any sa_ table still holds the key
        tables = [r[0] for r in c.execute(text("SELECT table_name FROM information_schema.tables WHERE table_name LIKE 'sa\\_%' AND table_type='BASE TABLE'"))]
        for table in tables:
            dump = json.dumps([list(map(str, row)) for row in c.execute(text(f'SELECT * FROM "{table}"')).all()])
            assert SECRET not in dump, table


def test_other_providers_and_their_allocations_are_untouched(stocked):
    w = stocked
    delete(w, w.provider, "OpenAI")
    assert w.client.get(f"/api/llm/providers/{w.other}").status_code == 200
    assert w.client.get(f"/api/llm/models/{w.other_model}").status_code == 200
    rows = w.client.get(f"/api/tenants/{w.tenant_a}/llm-allocations").json()
    assert [r["model_code"] for r in rows] == ["keep"]
    assert w.client.get(f"/api/tenants/{w.tenant_b}/llm-allocations").json() == []


def test_agent_config_no_longer_lists_the_deleted_models(stocked):
    w = stocked
    delete(w, w.provider, "OpenAI")
    listed = {m["model_code"] for m in w.client.get(f"/api/tenants/{w.tenant_a}/llm-models").json()["models"]}
    assert listed == {"keep"}
    usable = [m["model_code"] for m in w.client.get(f"/api/tenants/{w.tenant_a}/llm-models").json()["models"] if m["is_usable"]]
    assert usable == ["keep"]


def test_the_same_code_can_be_added_again_afterwards(stocked):
    w = stocked
    delete(w, w.provider, "OpenAI")
    r = w.client.post("/api/llm/providers", json={"provider_code": "openai", "display_name": "OpenAI"})
    assert r.status_code == 201 and r.json()["has_credential"] is False and r.json()["is_active"] is False


@pytest.mark.parametrize("typed", [None, "", "openai", "Open AI", "OpenAI "[:-1] + "x", "Acme"])
def test_a_wrong_or_missing_name_deletes_nothing(stocked, typed):
    w = stocked
    before = counts(w)
    assert delete(w, w.provider, typed).status_code == 422
    assert counts(w) == before


def test_surrounding_spaces_in_the_typed_name_are_ignored(stocked):
    assert delete(stocked, stocked.provider, "  OpenAI  ").status_code == 200


def test_an_unknown_provider_is_404(world):
    assert delete(world, "00000000-0000-0000-0000-000000000001", "x").status_code == 404
    assert world.client.get("/api/llm/providers/00000000-0000-0000-0000-000000000001/delete-impact").status_code == 404


def test_a_provider_with_no_models_is_deleted_cleanly(world):
    r = delete(world, world.provider, "OpenAI")
    assert r.json() == {"provider_code": "openai", "models_deleted": 0, "allocations_deleted": 0, "tenants_affected": 0}


def test_a_failure_midway_leaves_everything_in_place(stocked, monkeypatch):
    """The deletes run, then the commit fails. All of it must roll back."""
    from sqlalchemy.orm import Session

    w = stocked
    before = counts(w)
    monkeypatch.setattr(Session, "commit", lambda self: (_ for _ in ()).throw(RuntimeError("disk full")))
    with pytest.raises(RuntimeError):
        delete(w, w.provider, "OpenAI")
    monkeypatch.undo()
    assert counts(w) == before
    assert w.client.get(f"/api/llm/providers/{w.provider}").json()["has_credential"] is True


# ----------------------------------------------------------------- impact
def test_impact_lists_models_and_the_tenants_that_lose_access(stocked):
    w = stocked
    r = w.client.get(f"/api/llm/providers/{w.provider}/delete-impact").json()
    assert (r["provider_code"], r["display_name"], r["has_credential"]) == ("openai", "OpenAI", True)
    assert (r["model_count"], r["model_codes"], r["allocation_count"]) == (2, ["m1", "m2"], 3)
    assert sorted(t["name"] for t in r["tenants"]) == ["A", "B"]


def test_impact_changes_nothing(stocked):
    w = stocked
    before = counts(w)
    with w.engine.connect() as c:
        audit_before = c.execute(text("SELECT count(*) FROM sa_audit_log")).scalar()
    w.client.get(f"/api/llm/providers/{w.provider}/delete-impact")
    assert counts(w) == before
    with w.engine.connect() as c:
        assert c.execute(text("SELECT count(*) FROM sa_audit_log")).scalar() == audit_before


def test_impact_of_a_provider_nobody_uses(world):
    r = world.client.get(f"/api/llm/providers/{world.provider}/delete-impact").json()
    assert (r["model_count"], r["allocation_count"], r["tenants"]) == (0, 0, [])


def test_impact_never_returns_a_key(stocked):
    text_ = stocked.client.get(f"/api/llm/providers/{stocked.provider}/delete-impact").text
    assert SECRET not in text_ and "encrypted" not in text_ and "nonce" not in text_


# ------------------------------------------------------------------ audit
def test_the_delete_is_audited_per_provider_model_and_tenant(stocked):
    w = stocked
    delete(w, w.provider, "OpenAI")
    with w.engine.connect() as c:
        rows = c.execute(text("SELECT actor_email, action, tenant_id, entity_type, old_value, new_value FROM sa_audit_log WHERE action LIKE '%deleted'")).all()
    by_action = {}
    for r in rows:
        by_action.setdefault(r.action, []).append(r)
    assert len(by_action["llm_provider_deleted"]) == 1
    provider_row = by_action["llm_provider_deleted"][0]
    assert (provider_row.old_value, provider_row.new_value, provider_row.tenant_id) == ("openai", "2 models, 2 tenants", None)
    assert sorted(r.old_value for r in by_action["llm_model_deleted"]) == ["openai/m1", "openai/m2"]
    allocs = by_action["llm_alloc_deleted"]
    assert len(allocs) == 3 and all(r.tenant_id for r in allocs)  # each tenant's history shows the loss
    assert {r.tenant_id for r in allocs} == {str(w.tenant_a), str(w.tenant_b)}
    assert all(r.actor_email == "super@example.com" for r in rows)


def test_no_audit_row_for_a_refused_delete(stocked):
    w = stocked
    delete(w, w.provider, "wrong")
    with w.engine.connect() as c:
        assert c.execute(text("SELECT count(*) FROM sa_audit_log WHERE action LIKE '%deleted'")).scalar() == 0


def test_the_audit_log_has_no_key(stocked):
    w = stocked
    delete(w, w.provider, "OpenAI")
    with w.engine.connect() as c:
        dump = json.dumps([list(map(str, r)) for r in c.execute(text("SELECT * FROM sa_audit_log")).all()])
    assert SECRET not in dump


# ------------------------------------------------- browser access, database
def test_the_browser_may_send_delete(world):
    r = world.client.options(
        f"/api/llm/providers/{world.provider}",
        headers={"Origin": "http://localhost:3001", "Access-Control-Request-Method": "DELETE", "Access-Control-Request-Headers": "authorization"},
    )
    assert r.status_code == 200 and "DELETE" in r.headers["access-control-allow-methods"]


def test_the_foreign_keys_still_refuse_an_orphan(stocked):
    """The safety net: deleting a model that has an allocation, outside the service, is refused by the database."""
    w = stocked
    with w.engine.begin() as c, pytest.raises(Exception):
        c.execute(text("DELETE FROM sa_llm_models WHERE id = :m"), {"m": w.m1})
    with w.engine.begin() as c, pytest.raises(Exception):
        c.execute(text("DELETE FROM sa_llm_providers WHERE id = :p"), {"p": w.provider})


def test_only_the_super_admin_can_ask_or_delete(anonymous_client):
    ghost = "00000000-0000-0000-0000-000000000001"
    assert anonymous_client.get(f"/api/llm/providers/{ghost}/delete-impact").status_code == 401
    assert anonymous_client.delete(f"/api/llm/providers/{ghost}", params={"confirm": "x"}).status_code == 401
