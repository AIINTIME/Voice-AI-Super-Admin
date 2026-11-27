"""The one access rule (spec tests 1 to 8, 17, 18), checked against the real database view and function."""

from datetime import datetime, timedelta, timezone

from sqlalchemy import text

from tests.conftest import usable

NOW = datetime.now(timezone.utc)


def ready(w, code="gpt-test"):
    """Everything on and allocated to tenant A."""
    w.activate_provider()
    model = w.make_model(code)
    assert w.allocate(w.tenant_a, model).status_code == 201
    return model


def test_1_active_provider_model_allocation_is_usable(world):
    model = ready(world)
    assert usable(world, world.tenant_a, model)


def test_2_disabled_provider_blocks_model(world):
    model = ready(world)
    world.client.patch(f"/api/llm/providers/{world.provider}/status", json={"is_active": False})
    assert not usable(world, world.tenant_a, model)


def test_3_disabled_model_blocks(world):
    model = ready(world)
    world.client.patch(f"/api/llm/models/{model}/status", json={"is_active": False})
    assert not usable(world, world.tenant_a, model)


def test_4_deprecated_model_blocks(world):
    model = ready(world)
    world.client.patch(f"/api/llm/models/{model}/deprecate", json={"is_deprecated": True})
    assert not usable(world, world.tenant_a, model)


def test_5_no_allocation_blocks(world):
    world.activate_provider()
    model = world.make_model()
    assert not usable(world, world.tenant_a, model)


def test_6_disabled_allocation_blocks(world):
    model = ready(world)
    allocation = world.client.get(f"/api/tenants/{world.tenant_a}/llm-allocations").json()[0]["id"]
    world.client.patch(f"/api/llm-allocations/{allocation}/status", json={"is_enabled": False})
    assert not usable(world, world.tenant_a, model)


def test_7_expired_and_future_allocations_block(world):
    world.activate_provider()
    expired = world.make_model("expired")
    future = world.make_model("future")
    inside = world.make_model("inside")
    day = timedelta(days=1)
    assert world.allocate(world.tenant_a, expired, period_start=(NOW - 3 * day).isoformat(), period_end=(NOW - day).isoformat()).status_code == 201
    assert world.allocate(world.tenant_a, future, period_start=(NOW + day).isoformat(), period_end=(NOW + 3 * day).isoformat()).status_code == 201
    assert world.allocate(world.tenant_a, inside, period_start=(NOW - day).isoformat(), period_end=(NOW + day).isoformat()).status_code == 201
    assert not usable(world, world.tenant_a, expired)
    assert not usable(world, world.tenant_a, future)
    assert usable(world, world.tenant_a, inside)


def test_8_missing_provider_key_blocks(world):
    model = ready(world)
    assert world.client.delete(f"/api/llm/providers/{world.provider}/credential").status_code == 200
    assert not usable(world, world.tenant_a, model)


def test_17_disabling_a_provider_does_not_touch_its_models(world):
    model = ready(world)
    before = world.client.get(f"/api/llm/models/{model}").json()
    world.client.patch(f"/api/llm/providers/{world.provider}/status", json={"is_active": False})
    after = world.client.get(f"/api/llm/models/{model}").json()
    assert after["is_active"] is True and after["is_deprecated"] is False
    assert after["updated_at"] == before["updated_at"]  # the model row was not written
    assert after["is_globally_available"] is False  # but it is unavailable, through the parent


def test_18_reenabling_the_provider_restores_availability(world):
    model = ready(world)
    world.client.patch(f"/api/llm/providers/{world.provider}/status", json={"is_active": False})
    assert not usable(world, world.tenant_a, model)
    world.client.patch(f"/api/llm/providers/{world.provider}/status", json={"is_active": True})
    assert usable(world, world.tenant_a, model)


def test_a_model_that_was_off_stays_off_after_provider_cycle(world):
    model = ready(world)
    world.client.patch(f"/api/llm/models/{model}/status", json={"is_active": False})
    world.client.patch(f"/api/llm/providers/{world.provider}/status", json={"is_active": False})
    world.client.patch(f"/api/llm/providers/{world.provider}/status", json={"is_active": True})
    assert not usable(world, world.tenant_a, model)


def test_credit_status_does_not_affect_access_in_this_phase(world):
    model = ready(world)
    r = world.client.patch(f"/api/llm/providers/{world.provider}", json={"credit_available_status": "exhausted"})
    assert r.status_code == 200 and r.json()["credit_available_status"] == "exhausted"
    assert r.json()["credit_status_checked_at"] is not None
    assert usable(world, world.tenant_a, model)


def test_function_and_view_agree(world):
    model = ready(world)
    with world.engine.connect() as c:
        in_view = c.execute(text("SELECT count(*) FROM sa_llm_tenant_available_models WHERE tenant_id=:t AND model_id=:m"), {"t": world.tenant_a, "m": model}).scalar()
    assert in_view == 1 and usable(world, world.tenant_a, model)


def test_view_never_exposes_key_columns(engine):
    with engine.connect() as c:
        columns = {r[0] for r in c.execute(text("SELECT column_name FROM information_schema.columns WHERE table_name='sa_llm_tenant_available_models'"))}
    assert not {"encrypted_api_key", "encryption_nonce", "credential_name"} & columns
