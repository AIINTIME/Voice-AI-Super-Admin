"""sa_support_tickets: the table, the S3 layout and encryption rules, and the Super Admin API.

S3 is replaced by a fake that records what would be stored, so no test touches the real bucket.
"""

import json

import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core import crypto, s3
from app.modules.support import store
from tests.conftest import ACTOR, VERSIONS, load_migration

PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 32
JPG = b"\xff\xd8\xff\xe0" + b"0" * 32
PDF = b"%PDF-1.4 test"
TENANT = "5b27a0e0-f2bb-4843-b2a1-a66364e9f153"


# ------------------------------------------------------------------ helpers
@pytest.fixture()
def bucket(monkeypatch):
    """A fake bucket. `put` holds the stored files, `deleted` the keys that were removed again."""

    class Bucket:
        put: dict[str, tuple[bytes, str]] = {}
        deleted: list[str] = []
        fail_on_put = 0  # make the nth upload fail (1-based), 0 = never
        calls = 0

    b = Bucket()
    b.put, b.deleted = {}, []

    def put_object(key, body, content_type):
        b.calls += 1
        if b.fail_on_put and b.calls == b.fail_on_put:
            raise s3.StorageError("boom")
        b.put[key] = (body, content_type)

    monkeypatch.setattr(s3, "put_object", put_object)
    monkeypatch.setattr(s3, "delete_objects", lambda keys: b.deleted.extend(keys))
    monkeypatch.setattr(s3, "presigned_get_url", lambda key, filename=None, expires=900: f"https://signed.example/{key}?expires={expires}")
    return b


def _tenant(engine, name="Acme") -> str:
    with engine.begin() as c:
        return str(c.execute(text("INSERT INTO tenants (name) VALUES (:n) RETURNING id"), {"n": name}).scalar())


def _ticket(engine, tenant, files=None, **extra) -> str:
    with Session(engine) as db:
        return store.create_ticket(db, tenant, extra.pop("title", "Call not connecting"), extra.pop("description", "It rings and stops."), files=files, **extra)


def _row(engine, ticket_id) -> dict:
    with engine.connect() as c:
        return dict(c.execute(text("SELECT * FROM sa_support_tickets WHERE ticket_id = :t"), {"t": ticket_id}).mappings().one())


def _audit(engine, ticket_id) -> list:
    with engine.connect() as c:
        return c.execute(text("SELECT action, old_value, new_value, details FROM sa_audit_log WHERE entity_id = :t ORDER BY seq"), {"t": ticket_id}).all()


# ------------------------------------------------------------------ the table
def test_a_new_ticket_gets_the_next_id_and_the_defaults(engine):
    tenant = _tenant(engine)
    with engine.begin() as c:
        a = c.execute(text("INSERT INTO sa_support_tickets (tenant_id, title, description) VALUES (:t, 'a', 'b') RETURNING ticket_id"), {"t": tenant}).scalar()
        b = c.execute(text("INSERT INTO sa_support_tickets (tenant_id, title, description) VALUES (:t, 'a', 'b') RETURNING ticket_id"), {"t": tenant}).scalar()
    first, second = int(a.split("-")[1]), int(b.split("-")[1])
    assert a.startswith("HH-") and len(a.split("-")[1]) >= 4 and second == first + 1
    row = _row(engine, a)
    assert (row["status"], row["priority"]) == ("open", "medium")
    assert row["date_created"] is not None and row["live_chat"] is None and row["attachment_details"] is None and row["remarks"] is None


def test_the_id_pads_to_four_digits_and_grows_past_9999(engine):
    tenant = _tenant(engine)
    with engine.begin() as c:
        c.execute(text("SELECT setval('sa_support_ticket_seq', 22)"))
        assert c.execute(text("INSERT INTO sa_support_tickets (tenant_id, title, description) VALUES (:t, 'a', 'b') RETURNING ticket_id"), {"t": tenant}).scalar() == "HH-0023"
        c.execute(text("SELECT setval('sa_support_ticket_seq', 9999)"))
        assert c.execute(text("INSERT INTO sa_support_tickets (tenant_id, title, description) VALUES (:t, 'a', 'b') RETURNING ticket_id"), {"t": tenant}).scalar() == "HH-10000"


@pytest.mark.parametrize(
    "column,value",
    [("status", "closed"), ("status", "waiting-on-client"), ("priority", "urgent"), ("priority", "normal"), ("ticket_id", "TK-0001"), ("ticket_id", "HH-12"), ("ticket_id", "hh-0001")],
)
def test_the_database_refuses_values_outside_the_rules(engine, column, value):
    tenant = _tenant(engine)
    with pytest.raises(IntegrityError), engine.begin() as c:
        c.execute(
            text(f"INSERT INTO sa_support_tickets (tenant_id, title, description, {column}) VALUES (:t, 'a', 'b', :v)"),
            {"t": tenant, "v": value},
        )


def test_the_tenant_must_exist_and_cannot_be_deleted_while_it_has_tickets(engine):
    with pytest.raises(IntegrityError), engine.begin() as c:
        c.execute(text("INSERT INTO sa_support_tickets (tenant_id, title, description) VALUES (gen_random_uuid(), 'a', 'b')"))
    tenant = _tenant(engine)
    _ticket(engine, tenant)
    with pytest.raises(IntegrityError), engine.begin() as c:
        c.execute(text("DELETE FROM tenants WHERE id = :t"), {"t": tenant})


def test_title_and_description_are_required(engine):
    tenant = _tenant(engine)
    for column in ("title", "description"):
        other = "description" if column == "title" else "title"
        with pytest.raises(IntegrityError), engine.begin() as c:
            c.execute(text(f"INSERT INTO sa_support_tickets (tenant_id, {other}) VALUES (:t, 'x')"), {"t": tenant})


# ------------------------------------------------------------------ files
def test_check_file_accepts_the_allowed_types_and_sorts_images_from_files():
    assert store.check_file("shot.png", PNG).kind == "image"
    assert store.check_file("photo.JPG", JPG).kind == "image"
    assert store.check_file("report.pdf", PDF).kind == "file"
    assert store.check_file("notes.txt", "héllo".encode()).kind == "file"
    assert store.check_file("report.pdf", PDF).content_type == "application/pdf"


@pytest.mark.parametrize(
    "name,data",
    [
        ("run.exe", b"MZ" + b"0" * 10),  # type not allowed
        ("noext", PNG),
        ("fake.png", PDF),  # the bytes do not match the name
        ("fake.pdf", PNG),
        ("empty.png", b""),
        ("binary.txt", b"a\x00b"),  # text files must be text
        ("latin.csv", "é".encode("latin-1")),  # not UTF-8
        ("big.png", PNG + b"0" * store.MAX_FILE_BYTES),
    ],
)
def test_check_file_refuses_a_bad_file(name, data):
    with pytest.raises(store.AttachmentError):
        store.check_file(name, data)


def test_clean_name_drops_folders_and_control_characters():
    assert store.clean_name("..\\..\\etc/passwd") == "passwd"
    assert store.clean_name("a\x00b\nc.png") == "abc.png"
    assert len(store.clean_name("x" * 500 + ".png")) == 120


def test_the_object_key_layout():
    assert store.object_key("T1", "HH-0023", "image", 1, "png") == "T1_attachments/images/HH-0023_image_1.png"
    assert store.object_key("T1", "HH-0023", "file", 2, "pdf") == "T1_attachments/files/HH-0023_file_2.pdf"


def test_a_ticket_with_files_stores_them_in_the_right_folders_with_counters(engine, bucket):
    tenant = _tenant(engine)
    ticket = _ticket(engine, tenant, files=[("a.png", PNG), ("b.jpg", JPG), ("c.pdf", PDF)])
    assert sorted(bucket.put) == [
        f"{tenant}_attachments/files/{ticket}_file_1.pdf",
        f"{tenant}_attachments/images/{ticket}_image_1.png",
        f"{tenant}_attachments/images/{ticket}_image_2.jpg",
    ]
    assert bucket.put[f"{tenant}_attachments/images/{ticket}_image_1.png"] == (PNG, "image/png")
    details = _row(engine, ticket)["attachment_details"]
    assert details["folder_name"] == f"{tenant}_attachments"
    assert [f["file_name"] for f in details["files"]] == ["a.png", "b.jpg", "c.pdf"]


def test_the_stored_key_is_encrypted_and_readable_back(engine, bucket):
    tenant = _tenant(engine)
    ticket = _ticket(engine, tenant, files=[("a.png", PNG)])
    details = _row(engine, ticket)["attachment_details"]
    raw = json.dumps(details)
    assert "_attachments/images" not in raw and ticket + "_image" not in raw  # the key is not in the clear
    files = store.read_files(ticket, tenant, details)
    assert files[0]["url"] == f"https://signed.example/{tenant}_attachments/images/{ticket}_image_1.png?expires=900"
    assert (files[0]["kind"], files[0]["file_name"], files[0]["size"]) == ("image", "a.png", len(PNG))


def test_a_key_copied_to_another_ticket_cannot_be_read(engine, bucket):
    tenant = _tenant(engine)
    a = _ticket(engine, tenant, files=[("a.png", PNG)])
    b = _ticket(engine, tenant)
    stolen = _row(engine, a)["attachment_details"]
    assert store.read_files(b, tenant, stolen)[0]["url"] is None  # wrong associated data: no link, no crash


def test_a_failed_upload_removes_the_files_already_stored_and_leaves_no_ticket(engine, bucket):
    tenant = _tenant(engine)
    bucket.fail_on_put = 2
    with pytest.raises(s3.StorageError):
        _ticket(engine, tenant, files=[("a.png", PNG), ("b.png", PNG)])
    assert len(bucket.deleted) == 1 and bucket.deleted[0].endswith("_image_1.png")
    with engine.connect() as c:
        assert c.execute(text("SELECT count(*) FROM sa_support_tickets")).scalar() == 0


def test_too_many_files_or_a_bad_file_make_no_ticket_and_store_nothing(engine, bucket):
    tenant = _tenant(engine)
    with pytest.raises(store.AttachmentError):
        _ticket(engine, tenant, files=[(f"{i}.png", PNG) for i in range(store.MAX_FILES + 1)])
    with pytest.raises(store.AttachmentError):
        _ticket(engine, tenant, files=[("a.png", PNG), ("evil.exe", b"MZ")])
    assert bucket.put == {}
    with engine.connect() as c:
        assert c.execute(text("SELECT count(*) FROM sa_support_tickets")).scalar() == 0


# ------------------------------------------------------------------ chat
def test_chat_messages_are_encrypted_in_order_and_read_back(engine):
    tenant = _tenant(engine)
    ticket = _ticket(engine, tenant)
    with Session(engine) as db:
        store.append_message(db, ticket, "tenant", "My calls drop after 30 seconds")
        store.append_message(db, ticket, "support", "Looking into it")
        db.commit()
    chat = _row(engine, ticket)["live_chat"]
    assert [m["seq"] for m in chat] == [1, 2] and [m["sender"] for m in chat] == ["tenant", "support"]
    assert "calls drop" not in json.dumps(chat) and "Looking into" not in json.dumps(chat)
    assert [(m["seq"], m["sender"], m["text"]) for m in store.read_chat(ticket, tenant, chat)] == [(1, "tenant", "My calls drop after 30 seconds"), (2, "support", "Looking into it")]


def test_a_chat_message_moved_to_another_ticket_or_position_is_unreadable(engine):
    tenant = _tenant(engine)
    a, b = _ticket(engine, tenant), _ticket(engine, tenant)
    with Session(engine) as db:
        store.append_message(db, a, "tenant", "secret")
        db.commit()
    message = _row(engine, a)["live_chat"]
    assert store.read_chat(b, tenant, message)[0]["unreadable"] is True  # another ticket
    moved = [{**message[0], "seq": 2}]
    assert store.read_chat(a, tenant, moved)[0]["unreadable"] is True  # another position
    assert store.read_chat(a, tenant, message)[0]["unreadable"] is False


def test_an_empty_or_too_long_message_is_refused(engine):
    with pytest.raises(ValueError):
        store.encrypt_message("HH-0001", TENANT, 1, "tenant", "   ")
    with pytest.raises(ValueError):
        store.encrypt_message("HH-0001", TENANT, 1, "tenant", "x" * (store.MAX_CHAT_CHARS + 1))
    with pytest.raises(ValueError):
        store.encrypt_message("HH-0001", TENANT, 1, "robot", "hi")


# ------------------------------------------------------------------ remarks
def test_remarks_are_added_and_read_back_with_author_and_time():
    text_ = store.add_remark_text(None, "a@b.c", "Called the tenant")
    text_ = store.add_remark_text(text_, "d@e.f", "Line one\n---\nLine two")  # a line of dashes must not split the remark
    remarks = store.read_remarks(text_)
    assert [r["author"] for r in remarks] == ["a@b.c", "d@e.f"]
    assert remarks[0]["text"] == "Called the tenant"
    assert remarks[1]["text"] == "Line one\n- - -\nLine two"
    assert remarks[0]["at"].endswith("UTC")
    assert store.read_remarks(None) == []


# ------------------------------------------------------------------ the API
def test_list_returns_every_tenants_tickets_and_filters_by_tenant(engine, app_client):
    a, b = _tenant(engine, "Alpha"), _tenant(engine, "Beta")
    t1, t2, t3 = _ticket(engine, a, title="One"), _ticket(engine, b, title="Two"), _ticket(engine, a, title="Three")
    everything = app_client.get("/api/support/tickets").json()
    assert {r["ticket_id"] for r in everything} == {t1, t2, t3}
    mine = app_client.get(f"/api/support/tickets?tenant_id={a}").json()
    assert {r["ticket_id"] for r in mine} == {t1, t3} and {r["tenant_name"] for r in mine} == {"Alpha"}
    row = next(r for r in everything if r["ticket_id"] == t2)
    assert (row["tenant_status"], row["status"], row["priority"], row["attachment_count"], row["message_count"]) == ("active", "open", "medium", 0, 0)


def test_list_is_empty_with_no_tickets(app_client):
    assert app_client.get("/api/support/tickets").json() == []


def test_detail_has_the_decrypted_chat_the_links_and_the_remarks(engine, app_client, bucket):
    tenant = _tenant(engine)
    ticket = _ticket(engine, tenant, files=[("a.png", PNG), ("c.pdf", PDF)], priority="high")
    with Session(engine) as db:
        store.append_message(db, ticket, "tenant", "Please help")
        db.commit()
    assert app_client.post(f"/api/support/tickets/{ticket}/remarks", json={"text": "Checked the logs"}).status_code == 200
    body = app_client.get(f"/api/support/tickets/{ticket}").json()
    assert body["description"] == "It rings and stops." and body["priority"] == "high"
    assert [f["kind"] for f in body["files"]] == ["image", "file"] and all(f["url"].startswith("https://signed.example/") for f in body["files"])
    assert [(m["sender"], m["text"]) for m in body["chat"]] == [("tenant", "Please help")]
    assert [(r["author"], r["text"]) for r in body["remarks"]] == [(ACTOR, "Checked the logs")]
    assert (body["attachment_count"], body["message_count"]) == (2, 1)


def test_an_unknown_or_badly_formed_ticket_id(app_client):
    assert app_client.get("/api/support/tickets/HH-9999").status_code == 404
    assert app_client.get("/api/support/tickets/abc").status_code == 422
    assert app_client.patch("/api/support/tickets/HH-9999", json={"status": "resolved"}).status_code == 404
    assert app_client.post("/api/support/tickets/HH-9999/chat", json={"text": "hi"}).status_code == 404
    assert app_client.post("/api/support/tickets/HH-9999/remarks", json={"text": "hi"}).status_code == 404


def test_changing_status_and_priority_writes_one_audit_row_each(engine, app_client):
    tenant = _tenant(engine)
    ticket = _ticket(engine, tenant)
    response = app_client.patch(f"/api/support/tickets/{ticket}", json={"status": "resolved", "priority": "high"})
    assert response.status_code == 200 and (response.json()["status"], response.json()["priority"]) == ("resolved", "high")
    rows = _audit(engine, ticket)
    assert [(r[0], r[1], r[2]) for r in rows] == [("ticket_status_changed", "open", "resolved"), ("ticket_priority_changed", "medium", "high")]
    assert rows[0][3]["target"] == ticket


def test_a_change_to_the_same_value_writes_nothing(engine, app_client):
    ticket = _ticket(engine, _tenant(engine))
    assert app_client.patch(f"/api/support/tickets/{ticket}", json={"status": "open"}).status_code == 200
    assert _audit(engine, ticket) == []


@pytest.mark.parametrize("body", [{}, {"status": "closed"}, {"priority": "urgent"}, {"title": "x"}, {"status": None, "priority": None}])
def test_a_bad_change_is_refused(engine, app_client, body):
    ticket = _ticket(engine, _tenant(engine))
    assert app_client.patch(f"/api/support/tickets/{ticket}", json=body).status_code == 422
    assert _row(engine, ticket)["status"] == "open"


def test_support_chat_is_saved_encrypted_and_audited_without_the_text(engine, app_client):
    ticket = _ticket(engine, _tenant(engine))
    response = app_client.post(f"/api/support/tickets/{ticket}/chat", json={"text": "  We are on it  "})
    assert response.status_code == 200 and [(m["sender"], m["text"]) for m in response.json()["chat"]] == [("support", "We are on it")]
    assert "We are on it" not in json.dumps(_row(engine, ticket)["live_chat"])
    rows = _audit(engine, ticket)
    assert [r[0] for r in rows] == ["ticket_chat_sent"] and "We are on it" not in json.dumps(rows[0][3])


def test_two_messages_get_two_seq_numbers(engine, app_client):
    ticket = _ticket(engine, _tenant(engine))
    app_client.post(f"/api/support/tickets/{ticket}/chat", json={"text": "one"})
    body = app_client.post(f"/api/support/tickets/{ticket}/chat", json={"text": "two"}).json()
    assert [(m["seq"], m["text"]) for m in body["chat"]] == [(1, "one"), (2, "two")]


@pytest.mark.parametrize("path", ["chat", "remarks"])
@pytest.mark.parametrize("body", [{"text": ""}, {"text": "   "}, {"text": "x" * 4001}, {"text": "ok", "extra": 1}, {}])
def test_an_empty_or_too_long_text_is_refused(engine, app_client, path, body):
    ticket = _ticket(engine, _tenant(engine))
    assert app_client.post(f"/api/support/tickets/{ticket}/{path}", json=body).status_code == 422
    row = _row(engine, ticket)
    assert row["live_chat"] is None and row["remarks"] is None and _audit(engine, ticket) == []


def test_the_routes_need_the_super_admin_sign_in(engine, anonymous_client):
    ticket = _ticket(engine, _tenant(engine))
    assert anonymous_client.get("/api/support/tickets").status_code == 401
    assert anonymous_client.get(f"/api/support/tickets/{ticket}").status_code == 401
    assert anonymous_client.patch(f"/api/support/tickets/{ticket}", json={"status": "resolved"}).status_code == 401
    assert anonymous_client.post(f"/api/support/tickets/{ticket}/chat", json={"text": "hi"}).status_code == 401
    assert anonymous_client.post(f"/api/support/tickets/{ticket}/remarks", json={"text": "hi"}).status_code == 401


def test_a_file_whose_key_cannot_be_read_is_listed_without_a_link(engine, app_client, bucket, monkeypatch):
    ticket = _ticket(engine, _tenant(engine), files=[("a.png", PNG)])
    monkeypatch.setattr(crypto, "decrypt_secret", lambda *a, **k: (_ for _ in ()).throw(crypto.CryptoError("x")))
    body = app_client.get(f"/api/support/tickets/{ticket}").json()
    assert body["files"][0]["url"] is None and body["files"][0]["file_name"] == "a.png"


# ------------------------------------------------------------------ the migration
def test_the_migration_refuses_to_drop_a_table_that_has_rows_and_rolls_back_cleanly(make_database):
    from alembic.migration import MigrationContext
    from alembic.operations import Operations

    engine = make_database("tickets_mig")
    migration = load_migration(VERSIONS / "s2e8b4d6f071_sa_support_tickets_rebuild.py")
    tenant = _tenant(engine)
    _ticket(engine, tenant)

    with engine.begin() as c, Operations.context(MigrationContext.configure(c)):
        migration.downgrade()  # the old table comes back, empty
    with engine.connect() as c:
        assert {r[0] for r in c.execute(text("SELECT column_name FROM information_schema.columns WHERE table_name = 'sa_support_tickets'"))} >= {"subject", "problem", "admin_id"}
        assert c.execute(text("SELECT to_regclass('sa_support_ticket_seq')")).scalar() is None
        c.execute(text("SELECT 1"))
    with engine.begin() as c:
        c.execute(
            text("INSERT INTO sa_support_tickets (id, subject, problem, admin_id, category, priority, status, created_at, updated_at) VALUES ('x','s','p','a','bug','low','open',1,1)")
        )
    with pytest.raises(RuntimeError, match="holds 1 rows"), engine.begin() as c, Operations.context(MigrationContext.configure(c)):
        migration.upgrade()
    with engine.begin() as c:
        c.execute(text("DELETE FROM sa_support_tickets"))
    with engine.begin() as c, Operations.context(MigrationContext.configure(c)):
        migration.upgrade()  # and it goes up again
    with engine.connect() as c:
        assert c.execute(text("SELECT to_regclass('sa_support_ticket_seq')")).scalar() is not None


def test_the_migration_adds_exactly_the_support_actions(make_database):
    from app.modules.tenants.models import SUPPORT_ACTIONS

    assert set(load_migration(VERSIONS / "s2e8b4d6f071_sa_support_tickets_rebuild.py").NEW_ACTIONS) == set(SUPPORT_ACTIONS)


# ------------------------------------------------------------------ which key locks the data
def test_chat_and_file_keys_use_the_pii_key_per_tenant_and_not_the_llm_key(engine, bucket, monkeypatch):
    import dataclasses

    tenant, other = _tenant(engine, "One"), _tenant(engine, "Two")
    ticket = _ticket(engine, tenant, files=[("a.png", PNG)])
    with Session(engine) as db:
        store.append_message(db, ticket, "tenant", "private words")
        db.commit()
    row = _row(engine, ticket)
    # Another tenant's key cannot open it (even with the right ticket id).
    assert store.read_chat(ticket, other, row["live_chat"])[0]["unreadable"] is True
    assert store.read_files(ticket, other, row["attachment_details"])[0]["url"] is None
    # The LLM key is not used: changing it changes nothing...
    monkeypatch.setattr(crypto, "settings", dataclasses.replace(crypto.settings, llm_key_encryption_key=""))
    assert store.read_chat(ticket, tenant, row["live_chat"])[0]["text"] == "private words"
    assert store.read_files(ticket, tenant, row["attachment_details"])[0]["url"] is not None
    # ...and a different PII key cannot open the data.
    wrong = "A" * 43 + "="
    monkeypatch.setattr(crypto, "settings", dataclasses.replace(crypto.settings, pii_encryption_master_key=wrong))
    assert store.read_chat(ticket, tenant, row["live_chat"])[0]["unreadable"] is True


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
