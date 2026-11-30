"""The Agent Config page's endpoints: the registry's models with a tenant's on/off, saved in one go."""

import pytest
from sqlalchemy import text

from tests.conftest import usable


def provider_status(w, on, provider=None):
    r = w.client.patch(f"/api/llm/providers/{provider or w.provider}/status", json={"is_active": on})
    assert r.status_code == 200, r.text


@pytest.fixture(autouse=True)
def provider_is_on(world):
    """A model can be given only while its provider is on in Settings > LLMs, and a provider is on only with a key.
    So these tests start with a key added (which switches it on). The tests of the rule itself switch it off again."""
    world.activate_provider()


def listing(w, tenant):
    r = w.client.get(f"/api/tenants/{tenant}/llm-models")
    assert r.status_code == 200, r.text
    return r.json()


def by_id(body):
    return {m["model_id"]: m for m in body["models"]}


def save(w, tenant, wanted, give=True):
    """Save models. The tenant is given the providers of the models that are switched on first (straight in the database), like the
    Agent Config toggle does, so these tests are about the models. The provider step has its own tests."""
    if give:
        for model_id, on in wanted.items():
            if on:
                try:
                    w.give_provider(tenant, model_id)
                except Exception:
                    pass  # an unknown tenant or model: the save itself must answer (404 or 422)
    return w.client.put(f"/api/tenants/{tenant}/llm-models", json={"enabled": wanted})


def test_lists_registry_models_all_off_for_a_new_tenant(world):
    a, b = world.make_model("a"), world.make_model("b")
    body = listing(world, world.tenant_a)
    assert body["tenant_status"] == "active"
    assert set(by_id(body)) == {a, b}
    assert not any(m["enabled"] for m in body["models"])


def test_provider_state_is_reported_but_never_a_key(world):
    world.client.delete(f"/api/llm/providers/{world.provider}/credential")  # no key, so the provider is off
    a = world.make_model("a")
    m = by_id(listing(world, world.tenant_a))[a]
    assert m["provider_is_active"] is False and m["provider_has_key"] is False and m["is_usable"] is False
    world.activate_provider()
    m = by_id(listing(world, world.tenant_a))[a]
    assert m["provider_is_active"] is True and m["provider_has_key"] is True
    assert "sk-test" not in str(listing(world, world.tenant_a))
    assert not {"encrypted_api_key", "encryption_nonce", "api_key"} & set(m)


def test_save_turns_models_on_and_is_usable_only_with_provider_and_key(world):
    a = world.make_model("a")
    assert save(world, world.tenant_a, {a: True}).status_code == 200
    assert by_id(listing(world, world.tenant_a))[a]["enabled"] is True
    assert usable(world, world.tenant_a, a)  # key added, provider on, model given
    world.client.delete(f"/api/llm/providers/{world.provider}/credential")  # removing the key switches the provider off
    assert not usable(world, world.tenant_a, a)
    assert by_id(listing(world, world.tenant_a))[a]["enabled"] is True  # the tenant's choice is kept


def test_each_tenant_has_its_own_selection(world):
    a, b = world.make_model("a"), world.make_model("b")
    save(world, world.tenant_a, {a: True})
    save(world, world.tenant_b, {b: True})
    ta, tb = by_id(listing(world, world.tenant_a)), by_id(listing(world, world.tenant_b))
    assert (ta[a]["enabled"], ta[b]["enabled"]) == (True, False)
    assert (tb[a]["enabled"], tb[b]["enabled"]) == (False, True)


def test_turning_off_keeps_the_row_and_turning_on_again_reuses_it(world):
    a = world.make_model("a")
    save(world, world.tenant_a, {a: True})
    world.client.patch(f"/api/llm-allocations/{world.client.get(f'/api/tenants/{world.tenant_a}/llm-allocations').json()[0]['id']}", json={"token_limit": 5000})
    save(world, world.tenant_a, {a: False})
    assert by_id(listing(world, world.tenant_a))[a]["enabled"] is False
    save(world, world.tenant_a, {a: True})
    rows = world.client.get(f"/api/tenants/{world.tenant_a}/llm-allocations").json()
    assert len(rows) == 1 and rows[0]["token_limit"] == 5000 and rows[0]["is_enabled"] is True


def test_new_allocation_gets_placeholder_limit_zero(world):
    a = world.make_model("a")
    save(world, world.tenant_a, {a: True})
    assert world.client.get(f"/api/tenants/{world.tenant_a}/llm-allocations").json()[0]["token_limit"] == 0


def test_audit_rows_only_for_real_changes(world):
    a, b = world.make_model("a"), world.make_model("b")
    save(world, world.tenant_a, {a: True, b: False})  # b was never on: nothing to record
    save(world, world.tenant_a, {a: True})  # no change
    save(world, world.tenant_a, {a: False})
    save(world, world.tenant_a, {a: True})
    with world.engine.connect() as c:
        actions = [r[0] for r in c.execute(text("SELECT action FROM sa_audit_log WHERE action LIKE 'llm\_alloc%' ORDER BY created_at, action"))]
    assert sorted(actions) == ["llm_alloc_created", "llm_alloc_disabled", "llm_alloc_enabled"]


def test_save_is_all_or_nothing(world):
    a = world.make_model("a")
    ghost = "00000000-0000-0000-0000-000000000001"
    assert save(world, world.tenant_a, {a: True, ghost: True}).status_code == 422
    assert by_id(listing(world, world.tenant_a))[a]["enabled"] is False


def test_deprecated_or_inactive_model_cannot_be_given_and_is_hidden(world):
    a, b = world.make_model("a"), world.make_model("b")
    world.client.patch(f"/api/llm/models/{a}/deprecate", json={"is_deprecated": True})
    world.client.patch(f"/api/llm/models/{b}/status", json={"is_active": False})
    assert set(by_id(listing(world, world.tenant_a))) == set()
    assert save(world, world.tenant_a, {a: True}).status_code == 409
    assert save(world, world.tenant_a, {b: True}).status_code == 409


def test_a_model_deprecated_after_being_given_stays_listed_so_it_can_be_turned_off(world):
    a = world.make_model("a")
    save(world, world.tenant_a, {a: True})
    world.client.patch(f"/api/llm/models/{a}/deprecate", json={"is_deprecated": True})
    assert by_id(listing(world, world.tenant_a))[a]["enabled"] is True
    assert save(world, world.tenant_a, {a: False}).status_code == 200
    assert a not in by_id(listing(world, world.tenant_a))


def test_suspended_tenant_cannot_be_changed_but_can_be_read(world):
    a = world.make_model("a")
    with world.engine.begin() as c:
        c.execute(text("UPDATE tenants SET status='suspended' WHERE id=:i"), {"i": world.tenant_a})
    assert listing(world, world.tenant_a)["tenant_status"] == "suspended"
    assert save(world, world.tenant_a, {a: True}).status_code == 409


def test_unknown_tenant_is_404_and_bad_bodies_are_422(world):
    ghost = "00000000-0000-0000-0000-000000000001"
    a = world.make_model("a")
    assert world.client.get(f"/api/tenants/{ghost}/llm-models").status_code == 404
    assert save(world, ghost, {a: True}).status_code == 404
    assert world.client.put(f"/api/tenants/{world.tenant_a}/llm-models", json={"enabled": {}}).status_code == 422
    assert world.client.put(f"/api/tenants/{world.tenant_a}/llm-models", json={"enabled": {a: True}, "tenant_id": "x"}).status_code == 422
    assert world.client.put(f"/api/tenants/{world.tenant_a}/llm-models", json={"enabled": {"not-a-uuid": True}}).status_code == 422


# ----------------------------------------- only providers switched on in Settings
def test_a_model_of_a_provider_that_is_off_cannot_be_given(world):
    a = world.make_model("a")
    provider_status(world, False)
    r = save(world, world.tenant_a, {a: True})
    assert r.status_code == 409 and "Settings > LLMs" in r.json()["detail"]
    assert by_id(listing(world, world.tenant_a))[a]["enabled"] is False
    with world.engine.connect() as c:
        assert c.execute(text("SELECT count(*) FROM sa_tenant_llm_allocations")).scalar() == 0


def test_one_model_of_an_off_provider_blocks_the_whole_save(world):
    other = world.client.post("/api/llm/providers", json={"provider_code": "acme", "display_name": "Acme", "is_active": False}).json()["id"]
    on_model = world.make_model("on")
    off_model = world.make_model("off", provider_id=other)
    assert save(world, world.tenant_a, {on_model: True, off_model: True}).status_code == 409
    assert by_id(listing(world, world.tenant_a))[on_model]["enabled"] is False


def test_giving_works_again_once_the_provider_is_switched_on(world):
    a = world.make_model("a")
    provider_status(world, False)
    assert save(world, world.tenant_a, {a: True}).status_code == 409
    provider_status(world, True)
    assert save(world, world.tenant_a, {a: True}).status_code == 200


def test_a_model_already_given_can_be_switched_off_after_its_provider_goes_off(world):
    a = world.make_model("a")
    save(world, world.tenant_a, {a: True})
    provider_status(world, False)
    m = by_id(listing(world, world.tenant_a))[a]
    assert m["enabled"] is True and m["is_usable"] is False  # kept, but unusable while the provider is off
    assert save(world, world.tenant_a, {a: True}).status_code == 200  # unchanged: not a new "on"
    assert save(world, world.tenant_a, {a: False}).status_code == 200
    assert save(world, world.tenant_a, {a: True}).status_code == 409  # but it cannot be switched back on


def test_the_single_allocation_routes_follow_the_same_rule(world):
    a = world.make_model("a")
    provider_status(world, False)
    assert world.allocate(world.tenant_a, a).status_code == 409
    provider_status(world, True)
    allocation = world.allocate(world.tenant_a, a).json()["id"]
    assert world.client.patch(f"/api/llm-allocations/{allocation}/status", json={"is_enabled": False}).status_code == 200
    provider_status(world, False)
    assert world.client.patch(f"/api/llm-allocations/{allocation}/status", json={"is_enabled": True}).status_code == 409
    assert world.client.patch(f"/api/llm-allocations/{allocation}", json={"token_limit": 7}).status_code == 200  # edits are fine
