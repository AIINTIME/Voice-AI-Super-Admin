"""The audit log API: list, filters, paging, readable sentences, export, verify, and who may call it."""

import csv
import io
import json
import uuid
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import text

from app.core.deps import require_super_admin
from app.modules.audit import registry
from app.modules.tenants.models import ALL_ACTIONS


@pytest.fixture()
def busy(world):
    """Some real history: a provider and a model, both tenants given the provider, a token total for A, B switched off, A's total changed."""
    w = world
    w.activate_provider()
    w.model = w.make_model()
    w.give_provider(w.tenant_a, provider_id=w.provider)
    w.give_provider(w.tenant_b, provider_id=w.provider)
    assert w.client.put(f"/api/tenants/{w.tenant_a}/llm-limits", json={"limits": {str(w.provider): 5000}}).status_code == 200
    assert w.client.put(f"/api/tenants/{w.tenant_a}/llm-limits", json={"limits": {str(w.provider): 7500}}).status_code == 200
    assert w.client.put(f"/api/tenants/{w.tenant_b}/llm-limits", json={"limits": {str(w.provider): 100}}).status_code == 200
    return w


def rows(client, **params):
    response = client.get("/api/audit-logs", params={"limit": 200, **params})
    assert response.status_code == 200, response.text
    return response.json()["items"]


# ------------------------------------------------------------------ the list
def test_the_list_is_newest_first_with_a_sentence_per_row(busy):
    items = rows(busy.client)
    assert [i["seq"] for i in items] == sorted((i["seq"] for i in items), reverse=True)
    assert len({i["id"] for i in items}) == len(items) and len(items) >= 5
    limits = [i for i in items if i["action"] == "llm_palloc_limit"]
    assert len(limits) == 3
    newest_for_a = next(i for i in limits if i["tenant_id"] == str(busy.tenant_a))
    assert newest_for_a["summary"] == "super@example.com set the token total of the LLM provider for A (OpenAI), from 5000 to 7500"
    assert newest_for_a["tenant_name"] == "A" and newest_for_a["category"] == "tokens" and newest_for_a["outcome"] == "success"
    assert newest_for_a["details"]["token_limit"] == {"old": 5000, "new": 7500}
    assert newest_for_a["actor_email"] == "super@example.com" and newest_for_a["is_legacy"] is False
    assert len(newest_for_a["row_hash"]) == 64


def test_the_first_page_carries_the_total_and_an_older_page_does_not(busy):
    first = busy.client.get("/api/audit-logs", params={"limit": 2}).json()
    assert first["total"] == len(rows(busy.client)) and first["has_more"] is True
    older = busy.client.get("/api/audit-logs", params={"limit": 2, "before_seq": first["next_before_seq"]}).json()
    assert older["total"] is None
    assert busy.client.get("/api/audit-logs", params={"outcome": "refused"}).json()["total"] == 0


def test_every_row_has_a_readable_sentence_with_no_placeholder_left(busy):
    for item in rows(busy.client):
        assert item["summary"].startswith("super@example.com ") and "{" not in item["summary"] and "}" not in item["summary"], item["summary"]


def test_a_provider_row_names_the_provider_and_a_deleted_one_keeps_its_name(busy):
    created = next(i for i in rows(busy.client) if i["action"] == "llm_key_set")
    assert created["summary"].endswith("(OpenAI)") and created["entity_type"] == "llm_provider"
    assert busy.client.delete(f"/api/llm/providers/{busy.provider}", params={"confirm": "OpenAI"}).status_code == 200
    deleted = next(i for i in rows(busy.client) if i["action"] == "llm_provider_deleted")
    assert "(OpenAI)" in deleted["summary"]
    assert deleted["details"]["removed"]["provider_code"] == "openai" and deleted["details"]["removed"]["models"] == ["gpt-test"]
    removed_tenants = {r["tenant_id"]: r["token_limit"] for r in deleted["details"]["removed"]["tenant_token_limits"]}
    assert removed_tenants == {str(busy.tenant_a): 7500, str(busy.tenant_b): 100}  # what the delete took away is in the log
    # The rows of the deleted records are still there and still read well.
    assert next(i for i in rows(busy.client) if i["action"] == "llm_model_deleted")["summary"].endswith("(OpenAI / gpt-test)")


def test_an_update_row_has_the_field_by_field_before_and_after(busy):
    response = busy.client.patch(f"/api/llm/providers/{busy.provider}", json={"display_name": "Open AI Inc", "sort_order": 7})
    assert response.status_code == 200
    item = next(i for i in rows(busy.client) if i["action"] == "llm_provider_updated")
    assert item["details"]["changed"]["display_name"] == {"old": "OpenAI", "new": "Open AI Inc"}
    assert item["details"]["changed"]["sort_order"]["new"] == 7
    assert item["summary"].endswith("(Open AI Inc) (changed: display_name, sort_order)")


def test_the_key_is_in_no_field_of_any_row(busy):
    busy.client.put(f"/api/llm/providers/{busy.provider}/credential", json={"api_key": "sk-NEW-SECRETVALUE-999"})
    dump = json.dumps(rows(busy.client))
    assert "SECRETVALUE" not in dump and "sk-NEW" not in dump


# ------------------------------------------------------------------ filters
def test_filter_by_tenant(busy):
    only_a = rows(busy.client, tenant_id=str(busy.tenant_a))
    assert only_a and all(i["tenant_id"] == str(busy.tenant_a) for i in only_a)
    assert len(only_a) == 2 and {i["action"] for i in only_a} == {"llm_palloc_limit"}


def test_filter_by_category_action_and_outcome(busy):
    assert {i["category"] for i in rows(busy.client, category="tokens")} == {"tokens"}
    assert {i["action"] for i in rows(busy.client, action="llm_key_set")} == {"llm_key_set"}
    assert rows(busy.client, outcome="refused") == []
    assert len(rows(busy.client, outcome="success")) == len(rows(busy.client))
    assert rows(busy.client, category="tokens", action="llm_key_set") == []  # both must hold


def test_filter_by_actor_and_text(busy):
    assert rows(busy.client, actor="SUPER@")  # a part of the email, any case
    assert rows(busy.client, actor="nobody@") == []
    assert {i["action"] for i in rows(busy.client, q="palloc_limit")} == {"llm_palloc_limit"}
    assert rows(busy.client, q="a") and rows(busy.client, q="zzz-no-such-thing") == []
    # A tenant's name finds the rows about the tenant.
    assert {i["tenant_id"] for i in rows(busy.client, q="B") if i["tenant_id"]} >= {str(busy.tenant_b)}


def test_text_search_treats_percent_and_underscore_as_plain_characters(busy):
    assert rows(busy.client, q="%") == []
    assert rows(busy.client, q="llm_key_se_") == []  # an underscore is not "any one character"
    assert rows(busy.client, q="llm_key_set")


def test_filter_by_date_in_utc(busy):
    today = datetime.now(timezone.utc).date()
    assert len(rows(busy.client, date_from=today.isoformat(), date_to=today.isoformat())) == len(rows(busy.client))  # a day alone is the whole day
    tomorrow = today + timedelta(days=1)
    assert rows(busy.client, date_from=tomorrow.isoformat()) == []
    yesterday = today - timedelta(days=1)
    assert rows(busy.client, date_to=yesterday.isoformat()) == []
    now = datetime.now(timezone.utc)
    assert rows(busy.client, date_from=(now - timedelta(minutes=5)).isoformat().replace("+00:00", "Z"))
    assert rows(busy.client, date_from=(now + timedelta(minutes=5)).isoformat().replace("+00:00", "Z")) == []


def test_filter_by_request_id_and_record(busy):
    any_row = rows(busy.client)[0]
    same_request = rows(busy.client, request_id=any_row["request_id"]) if any_row["request_id"] else []
    assert all(i["request_id"] == any_row["request_id"] for i in same_request)
    entity = next(i for i in rows(busy.client) if i["entity_id"])
    found = rows(busy.client, entity_type=entity["entity_type"], entity_id=entity["entity_id"])
    assert found and all(i["entity_id"] == entity["entity_id"] for i in found)


@pytest.mark.parametrize(
    "params",
    [{"tenant_id": "nope"}, {"request_id": "nope"}, {"date_from": "yesterday"}, {"date_to": "2026-13-45"}, {"limit": 0}, {"limit": 201}, {"before_seq": 0}],
)
def test_a_bad_filter_is_refused_with_422(busy, params):
    assert busy.client.get("/api/audit-logs", params=params).status_code == 422


# ------------------------------------------------------------------ paging
def test_paging_walks_every_row_once_newest_to_oldest(busy):
    everything = rows(busy.client)
    seen, before = [], None
    for _ in range(100):
        params = {"limit": 2, **({"before_seq": before} if before else {})}
        page = busy.client.get("/api/audit-logs", params=params).json()
        seen += page["items"]
        assert len(page["items"]) <= 2
        if not page["has_more"]:
            assert page["next_before_seq"] is None
            break
        before = page["next_before_seq"]
        assert before == page["items"][-1]["seq"]
    assert [i["id"] for i in seen] == [i["id"] for i in everything]


def test_an_empty_log_is_an_empty_page(world):
    page = world.client.get("/api/audit-logs").json()
    assert page == {"items": [], "has_more": False, "next_before_seq": None}


# ------------------------------------------------------------------ meta
def test_meta_lists_every_action_with_a_label_and_an_area(world):
    meta = world.client.get("/api/audit-logs/meta").json()
    assert [a["action"] for a in meta["actions"]] == list(ALL_ACTIONS)
    assert all(a["label"] and "{" not in a["label"] and a["category"] != "other" for a in meta["actions"])
    assert {c["key"] for c in meta["categories"]} >= {a["category"] for a in meta["actions"]}
    assert [o["key"] for o in meta["outcomes"]] == ["success", "refused", "failure"]


def test_every_action_has_a_label():
    assert registry.missing_labels() == []


# ------------------------------------------------------------------ verify
def test_verify_passes_on_an_untouched_log_and_names_a_changed_row(busy):
    ok = busy.client.get("/api/audit-logs/verify").json()
    assert ok["ok"] is True and ok["checked"] == len(rows(busy.client)) and ok["head_seq"] == ok["checked"] and len(ok["head_hash"]) == 64
    victim = rows(busy.client)[2]
    with busy.engine.begin() as c:
        c.execute(text("ALTER TABLE sa_audit_log DISABLE TRIGGER USER"))
        c.execute(text("UPDATE sa_audit_log SET new_value = 'edited' WHERE id = :i"), {"i": victim["id"]})
        c.execute(text("ALTER TABLE sa_audit_log ENABLE TRIGGER USER"))
    bad = busy.client.get("/api/audit-logs/verify").json()
    assert bad["ok"] is False and bad["first_bad_seq"] == victim["seq"] and "changed" in bad["reason"]
    assert busy.client.get("/api/audit-logs/verify", params={"from_seq": victim["seq"] + 1}).json()["ok"] is True


# ------------------------------------------------------------------ export
def test_csv_export_has_the_rows_in_time_order_and_is_logged(busy):
    before = rows(busy.client)
    response = busy.client.get("/api/audit-logs/export", params={"format": "csv"})
    assert response.status_code == 200 and response.headers["content-type"].startswith("text/csv")
    assert response.headers["content-disposition"].startswith('attachment; filename="audit-log-') and response.headers["content-disposition"].endswith('.csv"')
    assert response.headers["x-audit-row-count"] == str(len(before)) and response.headers["x-audit-head-seq"] == str(before[0]["seq"])
    assert len(response.headers["x-audit-head-hash"]) == 64 and response.headers["cache-control"] == "no-store"
    assert response.content.startswith(b"\xef\xbb\xbf")  # a byte order mark, so a spreadsheet reads the text as UTF-8
    table = list(csv.DictReader(io.StringIO(response.content.decode("utf-8-sig"))))
    assert [int(r["seq"]) for r in table] == sorted(i["seq"] for i in before)  # oldest first
    assert table[0]["occurred_at"].endswith("+00:00") and set(table[0]) >= {"summary", "details", "row_hash", "tenant_name", "request_id"}
    exported = next(i for i in rows(busy.client) if i["action"] == "audit_exported")
    assert exported["details"]["format"] == "csv" and exported["details"]["count"] == len(before) and exported["category"] == "audit"
    assert exported["summary"] == "super@example.com exported the audit log"


def test_json_export_carries_the_head_of_the_chain(busy):
    body = busy.client.get("/api/audit-logs/export", params={"format": "json"}).json()
    verify = busy.client.get("/api/audit-logs/verify").json()
    assert body["count"] == len(body["rows"]) and body["head_hash"] and body["head_seq"] <= verify["head_seq"]
    assert body["rows"][0]["seq"] < body["rows"][-1]["seq"]


def test_an_export_follows_the_filters_and_records_them(busy):
    body = busy.client.get("/api/audit-logs/export", params={"format": "json", "tenant_id": str(busy.tenant_a)}).json()
    assert body["count"] == 2 and {r["tenant_id"] for r in body["rows"]} == {str(busy.tenant_a)}
    exported = next(i for i in rows(busy.client) if i["action"] == "audit_exported")
    assert exported["details"]["filters"] == {"tenant_id": str(busy.tenant_a)}


def test_an_export_limit_keeps_the_newest_rows(busy):
    total = len(rows(busy.client))
    body = busy.client.get("/api/audit-logs/export", params={"format": "json", "limit": 3}).json()
    assert body["count"] == 3 and total > 3 and body["rows"][-1]["seq"] == total


def test_a_cell_that_would_run_as_a_formula_is_quoted_in_csv(busy):
    with busy.engine.begin() as c:
        c.execute(text("INSERT INTO sa_audit_log (id, actor_email, action, reason, created_at) VALUES (:i, '=cmd|calc', 'llm_key_set', '@SUM(1)', 1)"), {"i": str(uuid.uuid4())})
    table = list(csv.DictReader(io.StringIO(busy.client.get("/api/audit-logs/export").content.decode("utf-8-sig"))))
    row = next(r for r in table if r["actor_email"].endswith("cmd|calc"))
    assert row["actor_email"] == "'=cmd|calc" and row["reason"] == "'@SUM(1)"


def test_a_bad_export_format_is_refused(busy):
    assert busy.client.get("/api/audit-logs/export", params={"format": "xml"}).status_code == 422


# ------------------------------------------------------------------ who may call it
@pytest.mark.parametrize("url", ["/api/audit-logs", "/api/audit-logs/meta", "/api/audit-logs/export", "/api/audit-logs/verify"])
def test_every_route_needs_the_super_admin(app_client, url):
    from app.main import app

    app.dependency_overrides.pop(require_super_admin, None)
    assert app_client.get(url).status_code == 401
    assert app_client.get(url, headers={"Authorization": "Bearer not-a-token"}).status_code == 401


def test_there_is_no_route_that_changes_the_log():
    from app.main import app

    methods = {m for route in app.routes if getattr(route, "path", "").startswith("/api/audit-logs") for m in getattr(route, "methods", ())}
    assert methods <= {"GET", "HEAD"}


# ------------------------------------------------------------------ legacy rows and old writers
def test_a_row_written_the_old_way_is_listed_with_a_sentence(world):
    with world.engine.begin() as c:
        c.execute(text("INSERT INTO sa_audit_log (id, actor_email, action, tenant_id, old_value, new_value, created_at) VALUES (:i, 'old@x.y', 'status_changed', :t, 'active', 'suspended', 1)"), {"i": str(uuid.uuid4()), "t": str(world.tenant_a)})
    item = rows(world.client)[0]
    assert item["summary"] == "old@x.y changed the status of A, from active to suspended"
    assert item["category"] == "tenant" and item["outcome"] == "success" and item["details"] is None and item["source_ip"] is None


def test_the_summary_of_a_refused_request():
    row = {"actor_email": "a@b.c", "action": "change_refused", "outcome": "refused", "reason": "No room left", "details": {"method": "PUT", "route": "/api/tenants/{tenant_id}/stt-limits"}}
    assert registry.build_summary(row, None) == "a@b.c tried PUT /api/tenants/{tenant_id}/stt-limits, and it was refused: No room left"
    assert registry.build_summary({**row, "outcome": "failure", "reason": "Server error"}, None).endswith("and it failed: Server error")
