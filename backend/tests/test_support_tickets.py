"""Support tickets: the Super Admin works on the admin app's ticket tables (support_tickets, support_ticket_comments,
support_ticket_attachments, support_ticket_events). sa_support_tickets holds only what the tenant must not see.

The admin tables are made by the test setup (conftest PRE_STATE), the way the SaaS migrations leave them. S3 is replaced by a fake, so no
test touches the real bucket.
"""

import json
from datetime import datetime, timezone

import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from app.core import crypto, s3
from app.modules.support import store
from tests.conftest import ACTOR, VERSIONS, load_migration

TENANT = "5b27a0e0-f2bb-4843-b2a1-a66364e9f153"


# ------------------------------------------------------------------ helpers
@pytest.fixture()
def links(monkeypatch):
    """A fake link maker. `asked` holds the keys a link was made for."""

    class Links:
        asked: list[str] = []

    out = Links()
    out.asked = []

    def presigned_get_url(key, filename=None, expires=900):
        out.asked.append(key)
        return f"https://signed.example/{key}?expires={expires}"

    monkeypatch.setattr(s3, "presigned_get_url", presigned_get_url)
    return out


def _tenant(engine, name="Acme") -> str:
    with engine.begin() as c:
        return str(c.execute(text("INSERT INTO tenants (name) VALUES (:n) RETURNING id"), {"n": name}).scalar())


def _ticket(engine, tenant, subject="Call not connecting", description="It rings and stops.", **extra) -> str:
    """Raise a ticket the way the admin app does: a row in support_tickets. Returns the id as the API shows it (HH-1001)."""
    cols = {"subject": subject, "description": description, **extra}
    names = ", ".join(cols)
    marks = ", ".join(f":{k}" for k in cols)
    with engine.begin() as c:
        number = c.execute(text(f"INSERT INTO support_tickets (tenant_id, {names}) VALUES (:tenant, {marks}) RETURNING number"), {"tenant": tenant, **cols}).scalar()
    return store.display_id(number)


def _uuid(engine, ticket_id) -> str:
    with engine.connect() as c:
        return str(c.execute(text("SELECT id FROM support_tickets WHERE number = :n"), {"n": store.parse_ticket_id(ticket_id)}).scalar_one())


def _ticket_row(engine, ticket_id) -> dict:
    with engine.connect() as c:
        return dict(c.execute(text("SELECT * FROM support_tickets WHERE number = :n"), {"n": store.parse_ticket_id(ticket_id)}).mappings().one())


def _comment(engine, ticket_id, body, sender="tenant", internal=False, author="Tenant Admin", at=None) -> None:
    with engine.begin() as c:
        c.execute(
            text(
                "INSERT INTO support_ticket_comments (ticket_id, tenant_id, author, body, is_internal_note, sender_type, created_at) "
                "SELECT id, tenant_id, :a, :b, :i, :s, COALESCE(CAST(:at AS timestamptz), now()) FROM support_tickets WHERE number = :n"
            ),
            {"a": author, "b": body, "i": internal, "s": sender, "at": at, "n": store.parse_ticket_id(ticket_id)},
        )


def _attachment(engine, ticket_id, key, filename="a.png", content_type="image/png", size=100) -> None:
    with engine.begin() as c:
        c.execute(
            text(
                "INSERT INTO support_ticket_attachments (ticket_id, tenant_id, filename, content_type, size_bytes, storage_key) "
                "SELECT id, tenant_id, :f, :c, :s, :k FROM support_tickets WHERE number = :n"
            ),
            {"f": filename, "c": content_type, "s": size, "k": key, "n": store.parse_ticket_id(ticket_id)},
        )


def _events(engine, ticket_id) -> list:
    with engine.connect() as c:
        return c.execute(
            text(
                "SELECT e.actor, e.actor_type, e.kind, e.from_value, e.to_value FROM support_ticket_events e "
                "JOIN support_tickets t ON t.id = e.ticket_id WHERE t.number = :n ORDER BY e.created_at, e.id"
            ),
            {"n": store.parse_ticket_id(ticket_id)},
        ).all()


def _overlay(engine, ticket_id) -> dict | None:
    with engine.connect() as c:
        row = c.execute(text("SELECT * FROM sa_support_tickets WHERE support_ticket_id = :i"), {"i": _uuid(engine, ticket_id)}).mappings().first()
        return dict(row) if row else None


def _audit(engine, ticket_id) -> list:
    with engine.connect() as c:
        return c.execute(text("SELECT action, old_value, new_value, details FROM sa_audit_log WHERE entity_id = :t ORDER BY seq"), {"t": ticket_id}).all()


# ------------------------------------------------------------------ the admin tables
def test_the_admin_app_still_works_unchanged(engine):
    """The new columns have defaults, so an insert written for the old shape keeps working."""
    tenant = _tenant(engine)
    ticket = _ticket(engine, tenant)
    _comment(engine, ticket, "hello")
    with engine.begin() as c:
        c.execute(
            text("INSERT INTO support_ticket_events (ticket_id, tenant_id, actor, kind) SELECT id, tenant_id, 'Admin', 'created' FROM support_tickets WHERE number = :n"),
            {"n": store.parse_ticket_id(ticket)},
        )
        sender = c.execute(text("SELECT sender_type FROM support_ticket_comments")).scalar()
    assert sender == "tenant" and _events(engine, ticket)[0][1] == "tenant"
    row = _ticket_row(engine, ticket)
    assert row["deleted_at"] is None and row["status"] == "open" and row["number"] >= 1001


def test_a_child_row_must_carry_the_tickets_own_tenant(engine):
    one, two = _tenant(engine, "One"), _tenant(engine, "Two")
    ticket = _ticket(engine, one)
    tid = _uuid(engine, ticket)
    for table, cols, vals in (
        ("support_ticket_comments", "author, body", "'a', 'b'"),
        ("support_ticket_attachments", "filename, size_bytes, storage_key", "'f', 1, 'k'"),
        ("support_ticket_events", "actor, kind", "'a', 'created'"),
    ):
        with pytest.raises(IntegrityError), engine.begin() as c:
            c.execute(text(f"INSERT INTO {table} (ticket_id, tenant_id, {cols}) VALUES (:i, :t, {vals})"), {"i": tid, "t": two})


@pytest.mark.parametrize("table,cols,vals,column", [
    ("support_ticket_comments", "author, body", "'a', 'b'", "sender_type"),
    ("support_ticket_events", "actor, kind", "'a', 'created'", "actor_type"),
])
def test_sender_and_actor_type_accept_tenant_and_support_only(engine, table, cols, vals, column):
    ticket = _ticket(engine, _tenant(engine))
    with engine.begin() as c:
        c.execute(text(f"INSERT INTO {table} (ticket_id, tenant_id, {cols}, {column}) SELECT id, tenant_id, {vals}, 'support' FROM support_tickets WHERE number = :n"), {"n": store.parse_ticket_id(ticket)})
    with pytest.raises(IntegrityError), engine.begin() as c:
        c.execute(text(f"INSERT INTO {table} (ticket_id, tenant_id, {cols}, {column}) SELECT id, tenant_id, {vals}, 'bot' FROM support_tickets WHERE number = :n"), {"n": store.parse_ticket_id(ticket)})


def test_updated_at_is_set_by_the_database_on_every_update(engine):
    ticket = _ticket(engine, _tenant(engine))
    with engine.begin() as c:
        c.execute(text("UPDATE support_tickets SET updated_at = '2020-01-01' WHERE number = :n"), {"n": store.parse_ticket_id(ticket)})
    assert _ticket_row(engine, ticket)["updated_at"].year == 2020  # a value the app sets itself is kept
    with engine.begin() as c:
        c.execute(text("UPDATE support_tickets SET subject = 'changed' WHERE number = :n"), {"n": store.parse_ticket_id(ticket)})
    assert _ticket_row(engine, ticket)["updated_at"].year >= 2026


def test_a_message_sets_last_message_at_but_an_internal_note_does_not(engine):
    ticket = _ticket(engine, _tenant(engine))
    assert _ticket_row(engine, ticket)["last_message_at"] is None
    _comment(engine, ticket, "private note", internal=True)
    assert _ticket_row(engine, ticket)["last_message_at"] is None
    _comment(engine, ticket, "real message")
    row = _ticket_row(engine, ticket)
    assert row["last_message_at"] is not None


def test_the_overlay_has_one_row_per_ticket_and_must_match_the_tickets_tenant(engine):
    one, two = _tenant(engine, "One"), _tenant(engine, "Two")
    ticket = _ticket(engine, one)
    tid = _uuid(engine, ticket)
    with engine.begin() as c:
        c.execute(text("INSERT INTO sa_support_tickets (support_ticket_id, tenant_id) VALUES (:i, :t)"), {"i": tid, "t": one})
    with pytest.raises(IntegrityError), engine.begin() as c:  # one row per ticket
        c.execute(text("INSERT INTO sa_support_tickets (support_ticket_id, tenant_id) VALUES (:i, :t)"), {"i": tid, "t": one})
    other = _ticket(engine, one)
    with pytest.raises(IntegrityError), engine.begin() as c:  # another tenant's id
        c.execute(text("INSERT INTO sa_support_tickets (support_ticket_id, tenant_id) VALUES (:i, :t)"), {"i": _uuid(engine, other), "t": two})
    with pytest.raises(IntegrityError), engine.begin() as c:  # the ticket cannot be removed while the Super Admin keeps a row for it
        c.execute(text("DELETE FROM support_tickets WHERE id = :i"), {"i": tid})


# ------------------------------------------------------------------ helpers of the module
def test_the_ticket_id_is_the_number_with_at_least_four_digits():
    assert store.display_id(1005) == "HH-1005" and store.display_id(7) == "HH-0007" and store.display_id(10000) == "HH-10000"
    assert store.parse_ticket_id("HH-1005") == 1005 and store.parse_ticket_id("HH-0007") == 7
    for bad in ("", "1005", "HH-12", "hh-1005", "HH-1005x", None):
        assert store.parse_ticket_id(bad) is None


def test_the_old_key_shape_is_not_accepted():
    for old in ("T1_attachments/images/a.png", "T1_attachments/files/a.pdf", "T1_attachments/a.png"):
        assert not store.key_belongs_to("T1", old)


def test_a_new_layout_key_must_sit_in_the_tenants_images_or_files_folder():
    root = "voiceai-ticket-attachments"
    assert store.key_belongs_to("T1", f"{root}/T1/images/HH-0004_image1.jpeg")
    assert store.key_belongs_to("T1", f"{root}/T1/files/HH-0004_file1.xlsx")
    for bad in (
        f"{root}/T2/images/HH-0004_image1.jpeg",  # another tenant
        f"{root}/T1/other/a.png",  # not images/ or files/
        f"{root}/T1/images",  # no trailing slash, no file
        f"{root}/T1/images/../../T2/images/a.png",  # traversal
        f"{root}X/T1/images/a.png",  # look-alike root
        f"{root}/T1X/images/a.png",  # look-alike tenant
        f"{root}/T1\\images/a.png",
        f"/{root}/T1/images/a.png",
    ):
        assert not store.key_belongs_to("T1", bad)
    assert not store.key_belongs_to("", f"{root}//images/a.png")


def test_the_key_tenant_must_equal_the_attachment_rows_own_tenant(links):
    key = "voiceai-ticket-attachments/T1/images/HH-0004_image1.jpeg"
    ok = {"tenant_id": "T1", "filename": "photo.jpeg", "content_type": "image/jpeg", "size_bytes": 1, "storage_key": key}
    # the row says T2 but the key says T1: no link, even though the ticket belongs to T1
    wrong_row = {**ok, "tenant_id": "T2"}
    files = store.read_files("HH-0004", "T1", [ok, wrong_row])
    assert files[0]["url"] is not None and files[1]["url"] is None
    assert links.asked == [key]


def test_the_name_shown_comes_from_the_filename_column_not_the_key(links):
    key = "voiceai-ticket-attachments/T1/images/HH-0004_image1.jpeg"
    row = {"tenant_id": "T1", "filename": "Screenshot of error.jpeg", "content_type": "image/jpeg", "size_bytes": 1, "storage_key": key}
    assert store.read_files("HH-0004", "T1", [row])[0]["file_name"] == "Screenshot of error.jpeg"


def test_files_are_listed_with_links_only_for_keys_in_the_tenants_folder(links):
    rows = [
        {"tenant_id": "T1", "filename": "a.png", "content_type": "image/png", "size_bytes": 10, "storage_key": "voiceai-ticket-attachments/T1/images/HH-1001_image1.png"},
        {"tenant_id": "T1", "filename": "b.pdf", "content_type": "application/pdf", "size_bytes": 20, "storage_key": "voiceai-ticket-attachments/T2/files/HH-1001_file1.pdf"},
    ]
    files = store.read_files("HH-1001", "T1", rows)
    assert [(f["kind"], f["file_name"], f["size"]) for f in files] == [("image", "a.png", 10), ("file", "b.pdf", 20)]
    assert files[0]["url"] == "https://signed.example/voiceai-ticket-attachments/T1/images/HH-1001_image1.png?expires=900" and files[1]["url"] is None
    assert links.asked == ["voiceai-ticket-attachments/T1/images/HH-1001_image1.png"]


def test_a_storage_error_leaves_the_file_listed_without_a_link(monkeypatch):
    monkeypatch.setattr(s3, "presigned_get_url", lambda *a, **k: (_ for _ in ()).throw(s3.StorageError("x")))
    files = store.read_files("HH-1001", "T1", [{"tenant_id": "T1", "filename": "a.png", "content_type": "image/png", "size_bytes": 1, "storage_key": "voiceai-ticket-attachments/T1/images/HH-1001_image1.png"}])
    assert files[0]["url"] is None and files[0]["file_name"] == "a.png"


def test_remarks_are_added_and_read_back_with_author_and_time():
    first = store.add_remark_text(None, "a@b.c", "First")
    both = store.add_remark_text(first, "d@e.f", "Second\n---\nline")
    parsed = store.read_remarks(both)
    assert [(r["author"], r["text"].split("\n")[0]) for r in parsed] == [("a@b.c", "First"), ("d@e.f", "Second")] and len(parsed) == 2
    assert store.read_remarks(None) == []
    with pytest.raises(ValueError):
        store.add_remark_text(None, "a", "  ")
    with pytest.raises(ValueError):
        store.add_remark_text(None, "a", "x" * (store.MAX_REMARK_CHARS + 1))


# ------------------------------------------------------------------ the list and the detail
def test_list_returns_every_tenants_tickets_and_filters_by_tenant(engine, app_client):
    a, b = _tenant(engine, "Alpha"), _tenant(engine, "Beta")
    t1, t2, t3 = _ticket(engine, a, "One"), _ticket(engine, b, "Two", category="billing", client="Zed Ltd", reported_by="z@zed.in"), _ticket(engine, a, "Three")
    everything = app_client.get("/api/support/tickets").json()
    assert {r["ticket_id"] for r in everything} == {t1, t2, t3}
    mine = app_client.get(f"/api/support/tickets?tenant_id={a}").json()
    assert {r["ticket_id"] for r in mine} == {t1, t3} and {r["tenant_name"] for r in mine} == {"Alpha"}
    row = next(r for r in everything if r["ticket_id"] == t2)
    assert (row["title"], row["tenant_status"], row["status"], row["priority"], row["attachment_count"], row["message_count"]) == ("Two", "active", "open", "medium", 0, 0)
    assert (row["category"], row["client"], row["reported_by"], row["resolved_at"]) == ("billing", "Zed Ltd", "z@zed.in", None)


def test_list_is_empty_with_no_tickets(app_client):
    assert app_client.get("/api/support/tickets").json() == []


def test_a_deleted_ticket_is_not_listed_or_opened_or_changed(engine, app_client):
    ticket = _ticket(engine, _tenant(engine))
    with engine.begin() as c:
        c.execute(text("UPDATE support_tickets SET deleted_at = now() WHERE number = :n"), {"n": store.parse_ticket_id(ticket)})
    assert app_client.get("/api/support/tickets").json() == []
    assert app_client.get(f"/api/support/tickets/{ticket}").status_code == 404
    assert app_client.patch(f"/api/support/tickets/{ticket}", json={"status": "resolved"}).status_code == 404
    assert app_client.post(f"/api/support/tickets/{ticket}/chat", json={"text": "hi"}).status_code == 404


def test_detail_has_the_chat_the_links_and_the_remarks_and_hides_the_tenants_internal_notes(engine, app_client, links):
    tenant = _tenant(engine)
    ticket = _ticket(engine, tenant, priority="high", status="in-progress")
    _attachment(engine, ticket, f"voiceai-ticket-attachments/{tenant}/images/HH-0001_image1.png")
    _attachment(engine, ticket, f"voiceai-ticket-attachments/{tenant}/files/HH-0001_file1.pdf", "c.pdf", "application/pdf", 5)
    _comment(engine, ticket, "Please help", at="2026-01-01T10:00:00Z")
    _comment(engine, ticket, "tenant staff only", internal=True, at="2026-01-01T10:01:00Z")
    _comment(engine, ticket, "We are looking", sender="support", author="Super Admin", at="2026-01-01T10:02:00Z")
    assert app_client.post(f"/api/support/tickets/{ticket}/remarks", json={"text": "Checked the logs"}).status_code == 200
    body = app_client.get(f"/api/support/tickets/{ticket}").json()
    assert body["description"] == "It rings and stops." and (body["priority"], body["status"]) == ("high", "in-progress")
    assert [f["kind"] for f in body["files"]] == ["image", "file"] and all(f["url"].startswith("https://signed.example/") for f in body["files"])
    assert [(m["seq"], m["sender"], m["text"]) for m in body["chat"]] == [(1, "tenant", "Please help"), (2, "support", "We are looking")]
    assert "tenant staff only" not in json.dumps(body)
    assert [(r["author"], r["text"]) for r in body["remarks"]] == [(ACTOR, "Checked the logs")]
    assert (body["attachment_count"], body["message_count"]) == (2, 2)


def test_detail_has_the_status_history_from_the_ticket_and_its_status_events(engine, app_client):
    ticket = _ticket(engine, _tenant(engine))
    first = app_client.get(f"/api/support/tickets/{ticket}").json()["history"]
    assert [(h["status"], h["previous"]) for h in first] == [("open", None)]
    for new in ("in-progress", "resolved", "open"):
        assert app_client.patch(f"/api/support/tickets/{ticket}", json={"status": new}).status_code == 200
    # A priority change is not a status step.
    assert app_client.patch(f"/api/support/tickets/{ticket}", json={"priority": "urgent"}).status_code == 200
    steps = app_client.get(f"/api/support/tickets/{ticket}").json()["history"]
    assert [(h["status"], h["previous"]) for h in steps] == [("open", None), ("in-progress", "open"), ("resolved", "in-progress"), ("open", "resolved")]
    assert all(h["by_type"] == "support" and h["by"] == ACTOR for h in steps[1:])
    assert [h["at"] for h in steps] == sorted(h["at"] for h in steps)


def test_status_changes_written_by_the_tenant_app_are_in_the_history_too(engine, app_client):
    """The tenant app writes the kind 'status' (a change of its own, or the reopen after a reply). This app writes 'status_changed'. Both are steps."""
    # Raised before the hand-made events below (all dated 2026-12-01). Left to now(), the "ticket raised" step would sort last.
    ticket = _ticket(engine, _tenant(engine), created_at=datetime(2026, 12, 1, 8, 0, tzinfo=timezone.utc))
    uid = _uuid(engine, ticket)

    def event(kind, actor, actor_type, old, new, at):
        with engine.begin() as c:
            c.execute(
                text(
                    "INSERT INTO support_ticket_events (ticket_id, tenant_id, actor, actor_type, kind, from_value, to_value, created_at) "
                    "SELECT id, tenant_id, :a, :t, :k, :f, :v, CAST(:at AS timestamptz) FROM support_tickets WHERE id = :i"
                ),
                {"i": uid, "a": actor, "t": actor_type, "k": kind, "f": old, "v": new, "at": at},
            )

    event("status_changed", "Support", "support", "open", "resolved", "2026-12-01 10:00:00+00")
    event("status", "Asha", "tenant", "resolved", "open", "2026-12-01 11:00:00+00")  # the tenant replied, the ticket reopened
    event("priority", "Asha", "tenant", "medium", "high", "2026-12-01 11:30:00+00")  # not a status step
    event("created", "Asha", "tenant", None, "medium", "2026-12-01 09:00:00+00")  # not a status step
    event("status", "Asha", "tenant", "open", None, "2026-12-01 12:00:00+00")  # no new value: skipped
    steps = app_client.get(f"/api/support/tickets/{ticket}").json()["history"]
    assert [(h["status"], h["previous"], h["by"], h["by_type"]) for h in steps] == [
        ("open", None, steps[0]["by"], "tenant"), ("resolved", "open", "Support", "support"), ("open", "resolved", "Asha", "tenant")
    ]
    assert [h["at"] for h in steps] == sorted(h["at"] for h in steps)


def test_an_unknown_or_badly_formed_ticket_id(app_client):
    assert app_client.get("/api/support/tickets/HH-9999").status_code == 404
    assert app_client.get("/api/support/tickets/abc").status_code == 422
    assert app_client.patch("/api/support/tickets/HH-9999", json={"status": "resolved"}).status_code == 404
    assert app_client.post("/api/support/tickets/HH-9999/chat", json={"text": "hi"}).status_code == 404
    assert app_client.post("/api/support/tickets/HH-9999/remarks", json={"text": "hi"}).status_code == 404


def test_a_file_outside_the_tenants_folder_is_listed_without_a_link(engine, app_client, links):
    tenant, other = _tenant(engine, "One"), _tenant(engine, "Two")
    ticket = _ticket(engine, tenant)
    _attachment(engine, ticket, f"voiceai-ticket-attachments/{other}/images/HH-0001_image1.png", "secret.png")
    body = app_client.get(f"/api/support/tickets/{ticket}").json()
    assert body["files"][0]["url"] is None and body["files"][0]["file_name"] == "secret.png" and links.asked == []
    # the old shape is refused too, even for the tenant's own folder
    ticket2 = _ticket(engine, tenant)
    _attachment(engine, ticket2, f"{tenant}_attachments/images/a.png", "old.png")
    body2 = app_client.get(f"/api/support/tickets/{ticket2}").json()
    assert body2["files"][0]["url"] is None and body2["files"][0]["file_name"] == "old.png" and links.asked == []


# ------------------------------------------------------------------ changes by the Super Admin
def test_changing_status_and_priority_writes_events_and_one_audit_row_each(engine, app_client):
    tenant = _tenant(engine)
    ticket = _ticket(engine, tenant)
    response = app_client.patch(f"/api/support/tickets/{ticket}", json={"status": "resolved", "priority": "urgent"})
    assert response.status_code == 200 and (response.json()["status"], response.json()["priority"]) == ("resolved", "urgent")
    assert response.json()["resolved_at"] is not None
    rows = _audit(engine, ticket)
    assert [(r[0], r[1], r[2]) for r in rows] == [("ticket_status_changed", "open", "resolved"), ("ticket_priority_changed", "medium", "urgent")]
    assert rows[0][3]["target"] == ticket
    # Both events are written in one transaction, so they share a time: compare without the order.
    assert sorted(tuple(e) for e in _events(engine, ticket)) == [
        (ACTOR, "support", "priority_changed", "medium", "urgent"),
        (ACTOR, "support", "status_changed", "open", "resolved"),
    ]
    assert _ticket_row(engine, ticket)["updated_at"] is not None


def test_resolved_at_is_set_once_and_cleared_when_the_ticket_is_reopened(engine, app_client):
    ticket = _ticket(engine, _tenant(engine))
    first = app_client.patch(f"/api/support/tickets/{ticket}", json={"status": "resolved"}).json()["resolved_at"]
    again = app_client.patch(f"/api/support/tickets/{ticket}", json={"status": "closed"}).json()["resolved_at"]
    assert first is not None and again == first  # resolved to closed keeps the time
    reopened = app_client.patch(f"/api/support/tickets/{ticket}", json={"status": "in-progress"}).json()
    assert reopened["resolved_at"] is None and reopened["status"] == "in-progress"


def test_a_change_to_the_same_value_writes_nothing(engine, app_client):
    ticket = _ticket(engine, _tenant(engine))
    assert app_client.patch(f"/api/support/tickets/{ticket}", json={"status": "open"}).status_code == 200
    assert _audit(engine, ticket) == [] and _events(engine, ticket) == []


@pytest.mark.parametrize("body", [{}, {"status": "bogus"}, {"priority": "normal"}, {"title": "x"}, {"status": None, "priority": None}])
def test_a_bad_change_is_refused(engine, app_client, body):
    ticket = _ticket(engine, _tenant(engine))
    assert app_client.patch(f"/api/support/tickets/{ticket}", json=body).status_code == 422
    assert _ticket_row(engine, ticket)["status"] == "open"


def test_a_status_the_admin_app_wrote_is_shown_as_it_is(engine, app_client):
    ticket = _ticket(engine, _tenant(engine), status="on_hold")
    assert app_client.get(f"/api/support/tickets/{ticket}").json()["status"] == "on_hold"
    assert app_client.get("/api/support/tickets").json()[0]["status"] == "on_hold"


def test_support_chat_is_a_comment_from_support_and_is_audited_without_the_text(engine, app_client):
    ticket = _ticket(engine, _tenant(engine))
    response = app_client.post(f"/api/support/tickets/{ticket}/chat", json={"text": "  We are on it  "})
    assert response.status_code == 200 and [(m["sender"], m["text"]) for m in response.json()["chat"]] == [("support", "We are on it")]
    with engine.connect() as c:
        row = c.execute(text("SELECT author, sender_type, is_internal_note, body FROM support_ticket_comments")).one()
    assert tuple(row) == (ACTOR, "support", False, "We are on it")
    rows = _audit(engine, ticket)
    assert [r[0] for r in rows] == ["ticket_chat_sent"] and "We are on it" not in json.dumps(rows[0][3])
    assert [(e[1], e[2]) for e in _events(engine, ticket)] == [("support", "replied")]
    assert _ticket_row(engine, ticket)["last_message_at"] is not None


def test_two_messages_come_back_in_order_and_the_first_response_time_is_kept(engine, app_client):
    ticket = _ticket(engine, _tenant(engine))
    app_client.post(f"/api/support/tickets/{ticket}/chat", json={"text": "one"})
    first = _overlay(engine, ticket)["first_response_at"]
    body = app_client.post(f"/api/support/tickets/{ticket}/chat", json={"text": "two"}).json()
    assert [(m["seq"], m["text"]) for m in body["chat"]] == [(1, "one"), (2, "two")]
    assert first is not None and _overlay(engine, ticket)["first_response_at"] == first


def test_a_remark_goes_to_the_overlay_only(engine, app_client):
    ticket = _ticket(engine, _tenant(engine))
    assert app_client.post(f"/api/support/tickets/{ticket}/remarks", json={"text": "Internal view"}).status_code == 200
    app_client.post(f"/api/support/tickets/{ticket}/remarks", json={"text": "Second"})
    assert "Internal view" in _overlay(engine, ticket)["remarks"] and "Second" in _overlay(engine, ticket)["remarks"]
    with engine.connect() as c:
        everything = json.dumps([list(map(str, r)) for r in c.execute(text("SELECT * FROM support_tickets"))]) + json.dumps([list(map(str, r)) for r in c.execute(text("SELECT * FROM support_ticket_comments"))])
    assert "Internal view" not in everything
    assert [r[0] for r in _audit(engine, ticket)] == ["ticket_remark_added"] * 2


@pytest.mark.parametrize("path", ["chat", "remarks"])
@pytest.mark.parametrize("body", [{"text": ""}, {"text": "   "}, {"text": "x" * 4001}, {"text": "ok", "extra": 1}, {}])
def test_an_empty_or_too_long_text_is_refused(engine, app_client, path, body):
    ticket = _ticket(engine, _tenant(engine))
    assert app_client.post(f"/api/support/tickets/{ticket}/{path}", json=body).status_code == 422
    with engine.connect() as c:
        assert c.execute(text("SELECT count(*) FROM support_ticket_comments")).scalar() == 0
    assert _overlay(engine, ticket) is None and _audit(engine, ticket) == [] and _events(engine, ticket) == []


def test_the_routes_need_the_super_admin_sign_in(engine, anonymous_client):
    ticket = _ticket(engine, _tenant(engine))
    assert anonymous_client.get("/api/support/tickets").status_code == 401
    assert anonymous_client.get(f"/api/support/tickets/{ticket}").status_code == 401
    assert anonymous_client.patch(f"/api/support/tickets/{ticket}", json={"status": "resolved"}).status_code == 401
    assert anonymous_client.post(f"/api/support/tickets/{ticket}/chat", json={"text": "hi"}).status_code == 401
    assert anonymous_client.post(f"/api/support/tickets/{ticket}/remarks", json={"text": "hi"}).status_code == 401


# ------------------------------------------------------------------ the migrations
def _run(engine, name: str, direction: str) -> None:
    from alembic.migration import MigrationContext
    from alembic.operations import Operations

    migration = load_migration(VERSIONS / name)
    with engine.begin() as c, Operations.context(MigrationContext.configure(c)):
        getattr(migration, direction)()


OVERLAY = "u4b0d2f6c853_sa_support_tickets_overlay.py"
ADMIN = "t3a9c1e5b742_support_on_admin_tables.py"


def _columns(engine, table) -> set:
    with engine.connect() as c:
        return {r[0] for r in c.execute(text("SELECT column_name FROM information_schema.columns WHERE table_name = :t"), {"t": table})}


def test_the_overlay_migration_refuses_rows_and_goes_down_and_up_again(make_database):
    engine = make_database("tickets_overlay")
    assert _columns(engine, "sa_support_tickets") == {"support_ticket_id", "tenant_id", "remarks", "sa_assigned_to", "first_response_at", "created_at", "updated_at"}
    tenant = _tenant(engine)
    ticket = _ticket(engine, tenant)
    with engine.begin() as c:
        c.execute(text("INSERT INTO sa_support_tickets (support_ticket_id, tenant_id) VALUES (:i, :t)"), {"i": _uuid(engine, ticket), "t": tenant})
    with pytest.raises(RuntimeError, match="holds 1 rows"):
        _run(engine, OVERLAY, "downgrade")
    with engine.begin() as c:
        c.execute(text("DELETE FROM sa_support_tickets"))
    _run(engine, OVERLAY, "downgrade")  # the old shape comes back, empty
    assert {"ticket_id", "title", "description", "status", "priority", "date_created", "live_chat", "attachment_details", "remarks"} <= _columns(engine, "sa_support_tickets")
    with engine.connect() as c:
        assert c.execute(text("SELECT to_regclass('sa_support_ticket_seq')")).scalar() is not None
    with engine.begin() as c:
        c.execute(text("INSERT INTO sa_support_tickets (tenant_id, title, description) VALUES (:t, 'a', 'b')"), {"t": tenant})
    with pytest.raises(RuntimeError, match="holds 1 rows"):
        _run(engine, OVERLAY, "upgrade")
    with engine.begin() as c:
        c.execute(text("DELETE FROM sa_support_tickets"))
    _run(engine, OVERLAY, "upgrade")
    assert "support_ticket_id" in _columns(engine, "sa_support_tickets")
    with engine.connect() as c:
        assert c.execute(text("SELECT to_regclass('sa_support_ticket_seq')")).scalar() is None


def test_the_admin_table_migration_only_adds_and_goes_down_and_up_again(make_database):
    engine = make_database("tickets_admin")
    tenant = _tenant(engine)
    ticket = _ticket(engine, tenant)
    _comment(engine, ticket, "kept")
    _run(engine, OVERLAY, "downgrade")
    _run(engine, ADMIN, "downgrade")
    assert not {"deleted_at", "last_message_at"} & _columns(engine, "support_tickets")
    assert "sender_type" not in _columns(engine, "support_ticket_comments") and "actor_type" not in _columns(engine, "support_ticket_events")
    with engine.connect() as c:  # nothing the admin app wrote is lost
        assert c.execute(text("SELECT count(*) FROM support_tickets")).scalar() == 1 and c.execute(text("SELECT body FROM support_ticket_comments")).scalar() == "kept"
    _run(engine, ADMIN, "upgrade")
    _run(engine, OVERLAY, "upgrade")
    assert {"deleted_at", "last_message_at"} <= _columns(engine, "support_tickets")
    with engine.connect() as c:
        assert c.execute(text("SELECT sender_type FROM support_ticket_comments")).scalar() == "tenant"


def test_the_support_revision_still_adds_exactly_the_support_actions():
    from app.modules.tenants.models import SUPPORT_ACTIONS

    assert set(load_migration(VERSIONS / "s2e8b4d6f071_sa_support_tickets_rebuild.py").NEW_ACTIONS) == set(SUPPORT_ACTIONS)


# ------------------------------------------------------------------ the PII key (used for other personal data)
def test_the_pii_key_accepts_standard_and_url_safe_base64_and_is_checked(monkeypatch):
    import base64
    import dataclasses

    raw = bytes([251, 255, 254, 253] * 8)  # standard base64 has "+" and "/" here, url-safe has "-" and "_"
    standard, urlsafe = base64.b64encode(raw).decode(), base64.urlsafe_b64encode(raw).decode()
    assert standard != urlsafe
    ct = None
    for key in (standard, urlsafe):
        monkeypatch.setattr(crypto, "settings", dataclasses.replace(crypto.settings, pii_encryption_master_key=key))
        if ct is None:
            ct = crypto.encrypt_for_tenant("hello", TENANT, "aad")
        assert crypto.decrypt_for_tenant(*ct[:1], ct[1], TENANT, "aad") == "hello"  # the same key, spelled two ways
    for bad in ("", "not base64!!", base64.b64encode(b"short").decode()):
        monkeypatch.setattr(crypto, "settings", dataclasses.replace(crypto.settings, pii_encryption_master_key=bad))
        with pytest.raises(crypto.CryptoError):
            crypto.encrypt_for_tenant("x", TENANT, "aad")
