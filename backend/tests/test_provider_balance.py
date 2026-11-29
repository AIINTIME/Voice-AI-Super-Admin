"""The balance of a provider: credits or minutes, how many, what was paid and in which currency. Typed by hand, for STT and for TTS alike.

It is needed for a new provider and for a provider that has none yet; once a provider has one it may be left out of a save. A refused save
changes nothing. The same numbers saved again change nothing and write nothing.
"""

import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

BAL = {"unit": "minutes", "value": "5000", "amount_paid": "50", "currency": "USD"}


@pytest.fixture(params=["stt", "tts"])
def kit(request):
    """The STT fixture, then the TTS one: the same builders, the same routes with another name."""
    k = request.getfixturevalue(request.param)
    k.kind = request.param
    return k


def _row(k, code="deepgram"):
    return k.provider_state(code)


def _clear_balance(k, code="deepgram"):
    with k.engine.begin() as c:
        c.execute(
            text(
                f"UPDATE sa_{k.kind}_providers SET balance_unit = NULL, balance_value = NULL, amount_paid = NULL, amount_currency = NULL, "
                "balance_updated_at = NULL WHERE lower(display_name) = lower(:n)"
            ),
            {"n": {"deepgram": "Deepgram"}.get(code, code)},
        )


def _audit(k, action=None):
    with k.engine.connect() as c:
        rows = c.execute(text("SELECT action, old_value, new_value FROM sa_audit_log WHERE action LIKE :a ORDER BY created_at"), {"a": action or f"{k.kind}\\_balance\\_updated"}).all()
    return [tuple(r) for r in rows]


# ------------------------------------------------------------------ required
def test_a_new_provider_cannot_be_saved_without_a_balance_and_nothing_is_saved(kit):
    before = len(kit.client.get(f"/api/{kit.kind}/providers").json())
    r = kit.new_provider("No Balance Co", balance=None)
    assert r.status_code == 422 and "account balance" in r.json()["detail"]
    assert len(kit.client.get(f"/api/{kit.kind}/providers").json()) == before


@pytest.mark.parametrize("missing", ["unit", "value", "amount_paid", "currency"])
def test_every_field_of_the_balance_is_needed(kit, missing):
    body = {k: v for k, v in BAL.items() if k != missing}
    assert kit.new_provider("Partial Co", balance=body).status_code == 422
    assert kit.new_provider("Partial Co", balance={**BAL, missing: None}).status_code == 422


@pytest.mark.parametrize(
    "bad",
    [
        {"unit": "tokens"}, {"unit": ""}, {"unit": "Credits"},
        {"currency": "EUR"}, {"currency": "usd"}, {"currency": ""},
        {"value": "-1"}, {"amount_paid": "-0.01"},
        {"value": "1.234"}, {"amount_paid": "10.999"},
        {"value": "1000000000001"}, {"amount_paid": "1e13"},
        {"value": "NaN"}, {"amount_paid": "Infinity"}, {"value": "abc"}, {"amount_paid": ""},
        {"extra": 1},
    ],
)
def test_a_bad_balance_is_refused_and_nothing_is_saved(kit, bad):
    before = len(kit.client.get(f"/api/{kit.kind}/providers").json())
    assert kit.new_provider("Bad Balance Co", balance={**BAL, **bad}).status_code == 422
    assert len(kit.client.get(f"/api/{kit.kind}/providers").json()) == before
    assert _audit(kit) == []


# --------------------------------------------------------------------- saved
def test_a_new_provider_is_saved_with_its_balance_and_the_reply_carries_it(kit):
    r = kit.new_provider("Balanced Co", balance={"unit": "credits", "value": "1234567.5", "amount_paid": "99", "currency": "INR"})
    assert r.status_code == 200, r.text
    out = r.json()
    p = out["provider"]
    assert (p["balance_unit"], p["balance_value"], p["amount_paid"], p["amount_currency"]) == ("credits", "1234567.50", "99.00", "INR")
    assert p["balance_updated_at"] is not None and "Balance saved." in out["detail"]
    listed = next(x for x in kit.client.get(f"/api/{kit.kind}/providers").json() if x["display_name"] == "Balanced Co")
    assert listed["balance_unit"] == "credits" and listed["amount_currency"] == "INR"
    assert _audit(kit) == [(f"{kit.kind}_balance_updated", None, "1234567.50 credits, 99.00 INR")]


def test_zero_is_a_valid_value_and_a_valid_amount(kit):
    r = kit.new_provider("Zero Co", balance={"unit": "minutes", "value": "0", "amount_paid": "0", "currency": "AED"})
    assert r.status_code == 200 and r.json()["provider"]["balance_value"] == "0.00"


def test_an_existing_provider_with_a_balance_may_leave_it_out_and_keeps_it(kit):
    kit.set_key("deepgram")
    kit.save("deepgram", ["m1"], balance=BAL)
    before = _row(kit)
    r = kit.save("deepgram", ["m2"])  # no balance in this save
    assert r.status_code == 200
    after = _row(kit)
    assert (after["balance_unit"], after["balance_value"], after["balance_updated_at"]) == (before["balance_unit"], before["balance_value"], before["balance_updated_at"])


# ----------------------------------------------- a provider that has none yet
def test_a_provider_with_no_balance_yet_needs_one_on_its_next_save_and_nothing_else_is_saved_without_it(kit):
    kit.set_key("deepgram")
    _clear_balance(kit)
    r = kit.save("deepgram", ["would-be-model"], balance=None)
    assert r.status_code == 422 and "account balance" in r.json()["detail"]
    assert kit.client.get(f"/api/{kit.kind}/models").json() == []  # the model was not saved either
    ok = kit.save("deepgram", ["real-model"], balance=BAL)
    assert ok.status_code == 200 and ok.json()["provider"]["balance_unit"] == "minutes"


def test_switching_a_provider_on_or_off_needs_no_balance(kit):
    _clear_balance(kit)
    kit.set_key("deepgram")
    r = kit.client.patch(f"/api/{kit.kind}/providers/{kit.pid('deepgram')}/status", json={"is_active": False})
    assert r.status_code == 200 and r.json()["balance_unit"] is None


# ------------------------------------------------------ change and no change
def test_the_same_numbers_again_change_nothing_and_write_nothing(kit):
    kit.set_key("deepgram")
    kit.save("deepgram", [], balance=BAL)
    first = _row(kit)
    audit = _audit(kit)
    r = kit.save("deepgram", [], balance={"unit": "minutes", "value": "5000.00", "amount_paid": "50.0", "currency": "USD"})
    assert r.status_code == 200 and r.json()["saved"] is False and r.json()["detail"] == "Nothing changed."
    assert _row(kit)["balance_updated_at"] == first["balance_updated_at"] and _audit(kit) == audit


def test_changed_numbers_are_saved_dated_and_audited_with_the_old_and_the_new_text(kit):
    kit.set_key("deepgram")
    kit.save("deepgram", [], balance=BAL)
    first = _row(kit)["balance_updated_at"]
    r = kit.save("deepgram", [], balance={"unit": "credits", "value": "20", "amount_paid": "75.5", "currency": "AED"})
    out = r.json()
    assert r.status_code == 200 and out["saved"] is True and "Balance saved." in out["detail"]
    row = _row(kit)
    assert (row["balance_unit"], str(row["balance_value"]), str(row["amount_paid"]), row["amount_currency"]) == ("credits", "20.00", "75.50", "AED")
    assert row["balance_updated_at"] > first
    assert _audit(kit)[-1] == (f"{kit.kind}_balance_updated", "5000.00 minutes, 50.00 USD", "20.00 credits, 75.50 AED")


def test_each_single_field_can_change_on_its_own(kit):
    kit.set_key("deepgram")
    kit.save("deepgram", [], balance=BAL)
    for change in ({"unit": "credits"}, {"value": "1"}, {"amount_paid": "2"}, {"currency": "BDT"}):
        before = len(_audit(kit))
        r = kit.save("deepgram", [], balance={**BAL, **change})
        assert r.status_code == 200 and r.json()["saved"] is True, change
        assert len(_audit(kit)) == before + 1, change
        kit.save("deepgram", [], balance=BAL)  # back, so the next change is a change again


# ------------------------------------------------------------- all or nothing
def test_a_refused_save_does_not_change_the_balance(kit):
    kit.set_key("deepgram")
    kit.save("deepgram", [], balance=BAL)
    model = kit.make_model("deepgram", "held")
    assert kit.grant(kit.tenant_a, model).status_code == 201
    before = _row(kit)
    r = kit.save("deepgram", ["extra"], balance={**BAL, "value": "1"}, model_changes=[{"model_id": model, "delete": True}])  # a model with a tenant cannot go
    assert r.status_code == 409
    after = _row(kit)
    assert (after["balance_value"], after["balance_updated_at"]) == (before["balance_value"], before["balance_updated_at"])
    assert len(_audit(kit)) == 1  # only the first, accepted change was audited


# ------------------------------------------------------------ the database too
@pytest.mark.parametrize(
    "sets",
    [
        "balance_unit = 'credits'",  # one of five alone
        "balance_unit = 'tokens', balance_value = 1, amount_paid = 1, amount_currency = 'USD', balance_updated_at = now()",
        "balance_unit = 'credits', balance_value = -1, amount_paid = 1, amount_currency = 'USD', balance_updated_at = now()",
        "balance_unit = 'credits', balance_value = 1, amount_paid = -1, amount_currency = 'USD', balance_updated_at = now()",
        "balance_unit = 'credits', balance_value = 1, amount_paid = 1, amount_currency = 'EUR', balance_updated_at = now()",
        "balance_unit = 'credits', balance_value = 1, amount_paid = 1, amount_currency = 'USD', balance_updated_at = NULL",
    ],
)
def test_the_database_refuses_a_half_or_a_wrong_balance(kit, sets):
    _clear_balance(kit)
    with pytest.raises(IntegrityError):
        with kit.engine.begin() as c:
            c.execute(text(f"UPDATE sa_{kit.kind}_providers SET {sets} WHERE lower(display_name) = 'deepgram'"))


# ------------------------------------------------------- STT and TTS stay apart
def test_stt_and_tts_keep_their_own_balances(stt, tts):
    stt.set_key("deepgram")
    tts.set_key("deepgram")
    stt.save("deepgram", [], balance={"unit": "minutes", "value": "1", "amount_paid": "1", "currency": "USD"})
    tts.save("deepgram", [], balance={"unit": "credits", "value": "2", "amount_paid": "2", "currency": "INR"})
    assert stt.provider_state("deepgram")["balance_unit"] == "minutes" and tts.provider_state("deepgram")["balance_unit"] == "credits"
    assert tts.provider_state("deepgram")["amount_currency"] == "INR" and stt.provider_state("deepgram")["amount_currency"] == "USD"
    with stt.engine.connect() as c:
        actions = sorted(r[0] for r in c.execute(text("SELECT action FROM sa_audit_log WHERE action LIKE '%\\_balance\\_updated'")))
    assert actions == ["stt_balance_updated", "tts_balance_updated"]


def test_no_secret_reaches_the_balance_audit_row(kit):
    kit.new_provider("Secret Co", key="sk-balance-SECRET-987654", balance=BAL)
    assert all("SECRET" not in " ".join(str(x) for x in row) for row in _audit(kit))
