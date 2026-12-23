"""Phone numbers across every tenant, as the Super Admin sees them - read only (app/modules/phone_numbers/)."""

import uuid

from sqlalchemy import text


def _insert(engine, tenant_id, number, **extra):
    cols = ["tenant_id", "number"] + list(extra)
    placeholders = ", ".join(f":{c}" for c in cols)
    with engine.begin() as connection:
        connection.execute(
            text(f"INSERT INTO phone_numbers ({', '.join(cols)}) VALUES ({placeholders})"),
            {"tenant_id": tenant_id, "number": number, **extra},
        )


def test_lists_numbers_across_tenants_with_the_tenant_name(world):
    _insert(world.engine, world.tenant_a, "+14155550100", label="Sales line")
    _insert(world.engine, world.tenant_b, "+14155550101")
    rows = world.client.get("/api/phone-numbers").json()
    assert {(r["number"], r["label"]) for r in rows} == {("+14155550100", "Sales line"), ("+14155550101", None)}
    tenant_names = {r["tenant_id"]: r["tenant_name"] for r in rows}
    assert tenant_names[str(world.tenant_a)] == "A" and tenant_names[str(world.tenant_b)] == "B"


def test_a_bought_number_shows_its_carrier_ref_price_and_timestamp(world):
    _insert(
        world.engine, world.tenant_a, "+14155550102",
        provider="twilio", provider_ref="PNxyz", purchased_at="2026-01-02 03:04:05+00",
        purchase_monthly_fee="1.50", purchase_currency="USD",
    )
    row = next(r for r in world.client.get("/api/phone-numbers").json() if r["number"] == "+14155550102")
    assert row["provider"] == "twilio" and row["provider_ref"] == "PNxyz"
    assert row["purchase_monthly_fee"] == 1.5 and row["purchase_currency"] == "USD"
    assert row["purchased_at"] is not None


def test_the_carrier_label_comes_from_the_telephony_registry(world):
    _insert(world.engine, world.tenant_a, "+14155550103", provider="avoxi")
    row = next(r for r in world.client.get("/api/phone-numbers").json() if r["number"] == "+14155550103")
    assert row["provider_label"] == "AVOXI"


def test_a_number_added_by_hand_has_no_carrier_fields(world):
    _insert(world.engine, world.tenant_a, "+14155550104")
    row = next(r for r in world.client.get("/api/phone-numbers").json() if r["number"] == "+14155550104")
    assert row["provider"] is None and row["provider_label"] is None and row["provider_ref"] is None
    assert row["purchased_at"] is None and row["purchase_monthly_fee"] is None and row["purchase_currency"] is None


def test_a_deleted_number_is_hidden_unless_asked_for(world):
    _insert(world.engine, world.tenant_a, "+14155550105", deleted_at="2026-01-01 00:00:00+00")
    numbers = {r["number"] for r in world.client.get("/api/phone-numbers").json()}
    assert "+14155550105" not in numbers
    numbers = {r["number"] for r in world.client.get("/api/phone-numbers", params={"include_deleted": True}).json()}
    assert "+14155550105" in numbers


def test_filters_by_tenant(world):
    _insert(world.engine, world.tenant_a, "+14155550106")
    _insert(world.engine, world.tenant_b, "+14155550107")
    rows = world.client.get("/api/phone-numbers", params={"tenant_id": str(world.tenant_a)}).json()
    assert {r["number"] for r in rows} == {"+14155550106"}


def test_an_empty_platform_is_an_empty_list(world):
    assert world.client.get("/api/phone-numbers").json() == []


def test_requires_the_super_admin(anonymous_client):
    assert anonymous_client.get("/api/phone-numbers").status_code in (401, 403)
