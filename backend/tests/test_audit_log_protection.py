"""The audit table itself: append-only, chained, verifiable, and still open to the old way of writing a row.

These tests talk to the database only (no API). They prove what the revision p8b3d5f7a621 promises:
  - a row written the old way (id, actor, action, tenant, created_at) still works and gets its seq, time, category and place in the chain,
  - UPDATE, DELETE and TRUNCATE are refused, also for a user who has only INSERT and SELECT,
  - sa_audit_verify() passes on an untouched table and names the first row that was changed or removed,
  - existing rows are kept, marked is_legacy and chained by the upgrade, and the downgrade keeps them.
"""

import threading
import uuid

import pytest
from alembic.migration import MigrationContext
from alembic.operations import Operations
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError

from tests.conftest import MIGRATIONS, load_migration, run_migration

INSERT = "INSERT INTO sa_audit_log (id, actor_email, action, tenant_id, created_at) VALUES (:i, 'a@b.c', :a, NULL, 1)"


def put(connection, action="llm_key_set", **extra):
    """Write one row the old way, with optional extra columns. Returns its id."""
    row_id = str(uuid.uuid4())
    columns = {"id": row_id, "actor_email": "a@b.c", "action": action, "created_at": 1, **extra}
    names = ", ".join(columns)
    values = ", ".join(f":{k}" for k in columns)
    connection.execute(text(f"INSERT INTO sa_audit_log ({names}) VALUES ({values})"), columns)
    return row_id


def verify(connection, start=1, end=None):
    return connection.execute(text("SELECT * FROM sa_audit_verify(:a, :b)"), {"a": start, "b": end}).mappings().one()


def tamper(engine, statement: str, params: dict | None = None) -> None:
    """What someone with owner rights could do: switch the triggers off, change the table, switch them on."""
    with engine.begin() as c:
        c.execute(text("ALTER TABLE sa_audit_log DISABLE TRIGGER USER"))
        c.execute(text(statement), params or {})
        c.execute(text("ALTER TABLE sa_audit_log ENABLE TRIGGER USER"))


# ------------------------------------------------------------------ a row written the old way
def test_old_style_insert_gets_seq_time_category_and_chain(engine):
    with engine.begin() as c:
        first = put(c, "llm_key_set")
        second = put(c, "stt_palloc_limit")
    with engine.connect() as c:
        rows = c.execute(text("SELECT id, seq, occurred_at, category, outcome, actor_type, is_legacy, prev_hash, row_hash FROM sa_audit_log ORDER BY seq")).mappings().all()
    assert [r["id"] for r in rows] == [first, second]
    assert [r["seq"] for r in rows] == [1, 2]
    assert rows[0]["prev_hash"] is None and rows[1]["prev_hash"] == rows[0]["row_hash"]
    assert all(len(r["row_hash"]) == 64 for r in rows)
    assert [r["category"] for r in rows] == ["key", "tokens"]
    assert all(r["outcome"] == "success" and r["actor_type"] == "user" and r["is_legacy"] is False for r in rows)
    assert all(r["occurred_at"] is not None for r in rows)


def test_what_the_writer_sends_for_seq_time_and_hash_is_ignored(engine):
    with engine.begin() as c:
        row_id = put(c, seq=999, occurred_at="2001-01-01T00:00:00Z", row_hash="x" * 64, prev_hash="y" * 64)
    with engine.connect() as c:
        row = c.execute(text("SELECT seq, occurred_at, created_at, prev_hash, row_hash FROM sa_audit_log WHERE id = :i"), {"i": row_id}).mappings().one()
    assert row["seq"] == 1 and row["occurred_at"].year >= 2026 and row["created_at"] > 1_700_000_000
    assert row["prev_hash"] is None and row["row_hash"] != "x" * 64
    with engine.connect() as c:
        assert verify(c)["ok"] is True


def test_one_insert_of_many_rows_is_one_unbroken_chain(engine):
    with engine.begin() as c:
        c.execute(
            text("INSERT INTO sa_audit_log (id, actor_email, action, created_at) VALUES " + ",".join(f"('{uuid.uuid4()}', 'a@b.c', 'llm_key_set', 1)" for _ in range(25)))
        )
    with engine.connect() as c:
        result = verify(c)
        assert result["ok"] is True and result["checked"] == 25 and result["head_seq"] == 25


def test_two_rows_in_one_transaction_chain_to_each_other(engine):
    with engine.begin() as c:
        for _ in range(5):
            put(c)
    with engine.connect() as c:
        assert verify(c)["checked"] == 5


# ------------------------------------------------------------------ append only
@pytest.mark.parametrize(
    "statement",
    [
        "UPDATE sa_audit_log SET actor_email = 'x@y.z'",
        "UPDATE sa_audit_log SET details = '{}'::jsonb",
        "DELETE FROM sa_audit_log",
        "TRUNCATE sa_audit_log",
    ],
)
def test_update_delete_and_truncate_are_refused_even_for_the_owner(engine, statement):
    with engine.begin() as c:
        put(c)
    with pytest.raises(DBAPIError) as caught, engine.begin() as c:
        c.execute(text(statement))
    assert "append-only" in str(caught.value)
    with engine.connect() as c:
        assert c.execute(text("SELECT count(*) FROM sa_audit_log")).scalar() == 1


def test_an_update_that_matches_no_row_is_not_an_error(engine):
    with engine.begin() as c:
        c.execute(text("UPDATE sa_audit_log SET actor_email = 'x@y.z' WHERE false"))
        c.execute(text("DELETE FROM sa_audit_log WHERE false"))


def test_a_user_with_only_insert_and_select_can_add_and_read_but_not_change(engine):
    role = f"audit_app_{uuid.uuid4().hex[:8]}"
    with engine.begin() as c:
        c.execute(text(f"CREATE ROLE {role}"))
        c.execute(text(f"GRANT SELECT, INSERT ON sa_audit_log TO {role}"))
    try:
        with engine.begin() as c:
            c.execute(text(f"SET LOCAL ROLE {role}"))
            put(c, "llm_key_set")
            assert c.execute(text("SELECT count(*) FROM sa_audit_log")).scalar() == 1
        for statement in ("UPDATE sa_audit_log SET actor_email = 'x@y.z'", "DELETE FROM sa_audit_log", "TRUNCATE sa_audit_log"):
            with pytest.raises(DBAPIError) as caught, engine.begin() as c:
                c.execute(text(f"SET LOCAL ROLE {role}"))
                c.execute(text(statement))
            assert "permission denied" in str(caught.value)
        with engine.connect() as c:
            assert verify(c)["ok"] is True
    finally:
        with engine.begin() as c:
            c.execute(text(f"REVOKE ALL ON sa_audit_log FROM {role}"))
            c.execute(text(f"DROP ROLE {role}"))


# ------------------------------------------------------------------ verify
def test_an_empty_table_verifies(engine):
    with engine.connect() as c:
        result = verify(c)
    assert result["ok"] is True and result["checked"] == 0 and result["head_seq"] is None


def test_a_changed_row_is_named(engine):
    with engine.begin() as c:
        ids = [put(c) for _ in range(5)]
    tamper(engine, "UPDATE sa_audit_log SET new_value = 'edited' WHERE id = :i", {"i": ids[2]})
    with engine.connect() as c:
        result = verify(c)
    assert result["ok"] is False and result["first_bad_seq"] == 3 and "changed" in result["reason"] and result["checked"] == 2


def test_a_removed_row_in_the_middle_is_named(engine):
    with engine.begin() as c:
        ids = [put(c) for _ in range(5)]
    tamper(engine, "DELETE FROM sa_audit_log WHERE id = :i", {"i": ids[1]})
    with engine.connect() as c:
        result = verify(c)
    assert result["ok"] is False and result["first_bad_seq"] == 2 and "missing" in result["reason"]


def test_a_row_changed_together_with_its_own_hash_still_breaks_the_next_link(engine):
    with engine.begin() as c:
        ids = [put(c) for _ in range(4)]
    # Someone rewrites row 2 and also recomputes its own hash. Row 3 still points at the old hash.
    tamper(
        engine,
        "UPDATE sa_audit_log SET new_value = 'edited', row_hash = sa_audit_hash(ROW(sa_audit_log.*)::sa_audit_log, prev_hash) WHERE id = :i",
        {"i": ids[1]},
    )
    with engine.connect() as c:
        result = verify(c)
    assert result["ok"] is False and result["first_bad_seq"] in (2, 3)


def test_a_part_of_the_table_can_be_verified(engine):
    with engine.begin() as c:
        ids = [put(c) for _ in range(6)]
    tamper(engine, "UPDATE sa_audit_log SET new_value = 'edited' WHERE id = :i", {"i": ids[0]})
    with engine.connect() as c:
        assert verify(c, 3, 6)["ok"] is True  # the damage is before this part
        assert verify(c, 1, 6)["ok"] is False


def test_verify_does_not_depend_on_the_session_time_zone(engine):
    with engine.begin() as c:
        for _ in range(3):
            put(c)
    with engine.connect() as c:
        # Fixed offsets, because the throwaway server on Windows has no named time zones.
        c.execute(text("SET TIME ZONE INTERVAL '5 hours 30 minutes' HOUR TO MINUTE"))
        assert c.execute(text("SELECT current_setting('TimeZone')")).scalar() != "UTC"
        assert verify(c)["ok"] is True
        c.execute(text("SET TIME ZONE INTERVAL '-8 hours' HOUR TO MINUTE"))
        assert verify(c)["ok"] is True


def test_the_details_are_part_of_the_hash(engine):
    with engine.begin() as c:
        row_id = put(c, details='{"before": 1, "after": 2}')
    tamper(engine, "UPDATE sa_audit_log SET details = '{\"before\": 1, \"after\": 3}'::jsonb WHERE id = :i", {"i": row_id})
    with engine.connect() as c:
        assert verify(c)["ok"] is False


# ------------------------------------------------------------------ many writers at once
def test_parallel_writers_keep_one_chain_with_no_gap(engine):
    errors: list[Exception] = []

    def writer() -> None:
        try:
            for _ in range(8):
                with engine.begin() as c:
                    put(c)
        except Exception as exc:  # noqa: BLE001
            errors.append(exc)

    threads = [threading.Thread(target=writer) for _ in range(6)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert not errors, errors
    with engine.connect() as c:
        result = verify(c)
        assert result["ok"] is True and result["checked"] == 48
        assert c.execute(text("SELECT array_agg(seq ORDER BY seq) FROM sa_audit_log")).scalar() == list(range(1, 49))


def test_a_rolled_back_writer_leaves_no_gap(engine):
    with engine.begin() as c:
        put(c)
    with pytest.raises(RuntimeError), engine.begin() as c:
        put(c)
        raise RuntimeError("stop")
    with engine.begin() as c:
        put(c)
    with engine.connect() as c:
        assert c.execute(text("SELECT array_agg(seq ORDER BY seq) FROM sa_audit_log")).scalar() == [1, 2]
        assert verify(c)["ok"] is True


# ------------------------------------------------------------------ the new columns
def test_new_columns_accept_context_and_details(engine):
    request_id = str(uuid.uuid4())
    with engine.begin() as c:
        row_id = put(
            c, "change_refused", outcome="refused", reason="No room", actor_id="a@b.c", actor_role="super_admin", source_ip="10.1.2.3",
            user_agent="Mozilla/5.0", request_id=request_id, details='{"method": "PUT"}', app_version="1.0.0",
        )
    with engine.connect() as c:
        row = c.execute(text("SELECT outcome, reason, host(source_ip) AS ip, request_id::text AS rid, details, category FROM sa_audit_log WHERE id = :i"), {"i": row_id}).mappings().one()
    assert row["outcome"] == "refused" and row["reason"] == "No room" and row["ip"] == "10.1.2.3"
    assert row["rid"] == request_id and row["details"] == {"method": "PUT"} and row["category"] == "audit"


@pytest.mark.parametrize(
    "column, value",
    [("outcome", "maybe"), ("actor_type", "robot"), ("action", "made_up_action")],
)
def test_bad_values_are_refused(engine, column, value):
    with pytest.raises(DBAPIError), engine.begin() as c:
        put(c, **{column: value})


def test_the_category_function_matches_the_app_for_every_action(engine):
    from app.core.audit import category_for
    from app.modules.tenants.models import ALL_ACTIONS

    with engine.connect() as c:
        in_database = dict(c.execute(text("SELECT a, sa_audit_category(a) FROM unnest(CAST(:actions AS text[])) AS a"), {"actions": list(ALL_ACTIONS)}).all())
    assert {a: category_for(a) for a in ALL_ACTIONS} == in_database
    assert "other" not in in_database.values(), [a for a, c in in_database.items() if c == "other"]


# ------------------------------------------------------------------ the upgrade and the downgrade with data
# The audit revision is not the newest any more: the token limit revision sits on top of it.
AUDIT_INDEX = next(i for i, p in enumerate(MIGRATIONS) if p.name.startswith("p8b3d5f7a621"))


def upgrade_to_before_audit_revision(engine) -> None:
    for path in MIGRATIONS[:AUDIT_INDEX]:
        migration = load_migration(path)
        with engine.begin() as connection:
            with Operations.context(MigrationContext.configure(connection)):
                migration.upgrade()


def test_existing_rows_are_kept_marked_legacy_and_chained(make_database):
    engine = make_database("legacy", migrated=False)
    upgrade_to_before_audit_revision(engine)
    ids = []
    with engine.begin() as c:
        for n, action in enumerate(("llm_key_set", "stt_balance_updated", "status_changed")):
            row_id = str(uuid.uuid4())
            ids.append(row_id)
            c.execute(
                text("INSERT INTO sa_audit_log (id, actor_email, action, tenant_id, old_value, new_value, created_at) VALUES (:i, 'old@x.y', :a, NULL, 'o', 'n', :t)"),
                {"i": row_id, "a": action, "t": 1_700_000_000 + n * 10},
            )
    migration = load_migration(MIGRATIONS[AUDIT_INDEX])
    with engine.begin() as connection:
        with Operations.context(MigrationContext.configure(connection)):
            migration.upgrade()
    with engine.begin() as c:
        rows = c.execute(text("SELECT id, seq, is_legacy, category, outcome, occurred_at, old_value, new_value FROM sa_audit_log ORDER BY seq")).mappings().all()
        assert [r["id"] for r in rows] == ids and [r["seq"] for r in rows] == [1, 2, 3]
        assert all(r["is_legacy"] for r in rows) and [r["category"] for r in rows] == ["key", "tokens", "tenant"]
        assert all(r["outcome"] == "success" and (r["old_value"], r["new_value"]) == ("o", "n") for r in rows)
        assert int(rows[0]["occurred_at"].timestamp()) == 1_700_000_000
        assert verify(c)["ok"] is True and verify(c)["checked"] == 3
        later = put(c)  # a new row continues the chain
        assert verify(c)["checked"] == 4
        assert c.execute(text("SELECT is_legacy FROM sa_audit_log WHERE id = :i"), {"i": later}).scalar() is False
    with engine.begin() as connection:
        with Operations.context(MigrationContext.configure(connection)):
            migration.downgrade()
    with engine.connect() as c:
        assert set(c.execute(text("SELECT id FROM sa_audit_log")).scalars()) == set(ids) | {later}
        columns = {r[0] for r in c.execute(text("SELECT column_name FROM information_schema.columns WHERE table_name = 'sa_audit_log'"))}
        assert not {"seq", "row_hash", "details", "outcome", "is_legacy"} & columns
        assert c.execute(text("SELECT count(*) FROM pg_trigger WHERE tgrelid = 'sa_audit_log'::regclass AND NOT tgisinternal")).scalar() == 0
        assert c.execute(text("SELECT count(*) FROM pg_proc WHERE proname LIKE 'sa\\_audit\\_%'")).scalar() == 0
    with engine.begin() as c:  # the table is open again after the downgrade, and it can go up again
        c.execute(text("DELETE FROM sa_audit_log WHERE id = :i"), {"i": later})
    with engine.begin() as connection:
        with Operations.context(MigrationContext.configure(connection)):
            migration.upgrade()
    with engine.connect() as c:
        assert verify(c)["ok"] is True


def test_the_downgrade_removes_rows_with_the_two_new_actions(make_database):
    engine = make_database("newactions")
    with engine.begin() as c:
        put(c, "change_refused")
        put(c, "audit_exported")
        keep = put(c, "llm_key_set")
    # Only the audit revision and the one on top of it, so the older revisions keep their own rows.
    pool_migration, audit_migration = load_migration(MIGRATIONS[AUDIT_INDEX + 1]), load_migration(MIGRATIONS[AUDIT_INDEX])
    for migration in (pool_migration, audit_migration):
        with engine.begin() as connection:
            with Operations.context(MigrationContext.configure(connection)):
                migration.downgrade()
    with engine.connect() as c:
        assert c.execute(text("SELECT id FROM sa_audit_log")).scalars().all() == [keep]
    for migration in (audit_migration, pool_migration):
        with engine.begin() as connection:
            with Operations.context(MigrationContext.configure(connection)):
                migration.upgrade()
    with engine.connect() as c:
        assert verify(c)["ok"] is True


def test_indexes_and_constraints_exist(engine):
    with engine.connect() as c:
        indexes = {r[0] for r in c.execute(text("SELECT indexname FROM pg_indexes WHERE tablename = 'sa_audit_log'"))}
        checks = {r[0] for r in c.execute(text("SELECT conname FROM pg_constraint WHERE conrelid = 'sa_audit_log'::regclass AND contype = 'c'"))}
        triggers = {r[0] for r in c.execute(text("SELECT tgname FROM pg_trigger WHERE tgrelid = 'sa_audit_log'::regclass AND NOT tgisinternal"))}
    assert {"uq_sa_audit_log_seq", "idx_sa_audit_log_entity", "idx_sa_audit_log_request_id", "idx_sa_audit_log_category"} <= indexes
    assert {"ck_sa_audit_log_action", "ck_sa_audit_log_outcome", "ck_sa_audit_log_actor_type"} <= checks
    assert triggers == {"sa_audit_log_chain", "sa_audit_log_no_update_delete", "sa_audit_log_no_truncate"}
