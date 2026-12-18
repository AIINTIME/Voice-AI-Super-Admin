"""A Super Admin's saved card layout is kept on the server, per person, so every device shows the same cards.

The table is made here the way migration f2c8a6d4b913 makes it (the test database is built without that migration).
"""
import importlib.util
from pathlib import Path

import pytest
from sqlalchemy import text

from tests.conftest import ACTOR

CREATE_TABLE = """
CREATE TABLE IF NOT EXISTS sa_ui_preference (
    email varchar(320) NOT NULL,
    name varchar(60) NOT NULL,
    value jsonb NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (email, name)
)
"""
LAYOUT = {"kpis": ["totalTenants", "openTickets"], "widgets": ["funnel"]}
MIGRATION = Path(__file__).resolve().parents[1] / "alembic" / "versions" / "f2c8a6d4b913_sa_ui_preference.py"


@pytest.fixture(autouse=True)
def table(engine):
    with engine.begin() as connection:
        connection.execute(text(CREATE_TABLE))
        connection.execute(text("DELETE FROM sa_ui_preference"))
    yield
    with engine.begin() as connection:
        connection.execute(text("DELETE FROM sa_ui_preference"))


def test_nothing_saved_answers_empty_and_writes_nothing(app_client, engine):
    response = app_client.get("/api/preferences/dashboard-layout")
    assert response.status_code == 200
    assert response.json() == {"name": "dashboard-layout", "value": None, "updated_at": None}
    with engine.connect() as connection:
        assert connection.execute(text("SELECT count(*) FROM sa_ui_preference")).scalar() == 0


def test_a_saved_layout_comes_back_the_same(app_client):
    saved = app_client.put("/api/preferences/dashboard-layout", json={"value": LAYOUT})
    assert saved.status_code == 200
    body = app_client.get("/api/preferences/dashboard-layout").json()
    assert body["value"] == {**LAYOUT, "order": None}
    assert body["updated_at"]


def test_the_newest_save_wins_and_keeps_one_row(app_client, engine):
    app_client.put("/api/preferences/revenue-layout", json={"value": LAYOUT})
    newer = {"kpis": ["totalRevenue"], "widgets": [], "order": ["totalRevenue"]}
    app_client.put("/api/preferences/revenue-layout", json={"value": newer})
    assert app_client.get("/api/preferences/revenue-layout").json()["value"] == newer
    with engine.connect() as connection:
        assert connection.execute(text("SELECT count(*) FROM sa_ui_preference")).scalar() == 1


def test_the_two_boards_are_kept_apart(app_client):
    app_client.put("/api/preferences/dashboard-layout", json={"value": LAYOUT})
    assert app_client.get("/api/preferences/revenue-layout").json()["value"] is None


def test_each_person_has_their_own(app_client, engine):
    from app.core.deps import require_super_admin
    from app.main import app

    app_client.put("/api/preferences/dashboard-layout", json={"value": LAYOUT})
    app.dependency_overrides[require_super_admin] = lambda: "other@example.com"
    assert app_client.get("/api/preferences/dashboard-layout").json()["value"] is None
    app_client.put("/api/preferences/dashboard-layout", json={"value": {"kpis": [], "widgets": []}})
    app.dependency_overrides[require_super_admin] = lambda: ACTOR
    assert app_client.get("/api/preferences/dashboard-layout").json()["value"]["kpis"] == LAYOUT["kpis"]


def test_the_email_case_does_not_make_a_second_person(app_client):
    from app.core.deps import require_super_admin
    from app.main import app

    app_client.put("/api/preferences/dashboard-layout", json={"value": LAYOUT})
    app.dependency_overrides[require_super_admin] = lambda: ACTOR.upper()
    assert app_client.get("/api/preferences/dashboard-layout").json()["value"]["kpis"] == LAYOUT["kpis"]


@pytest.mark.parametrize(
    "value",
    [
        {"kpis": "x", "widgets": []},
        {"kpis": [""], "widgets": []},
        {"kpis": ["a b"], "widgets": []},
        {"kpis": ["x" * 61], "widgets": []},
        {"kpis": ["a"] * 101, "widgets": []},
        {"widgets": []},
    ],
)
def test_a_bad_layout_is_refused(app_client, value):
    assert app_client.put("/api/preferences/dashboard-layout", json={"value": value}).status_code == 422


def test_an_unknown_setting_is_refused_on_read_and_write(app_client):
    assert app_client.get("/api/preferences/anything").status_code == 404
    assert app_client.put("/api/preferences/anything", json={"value": LAYOUT}).status_code == 404


def test_it_needs_a_sign_in(anonymous_client):
    assert anonymous_client.get("/api/preferences/dashboard-layout").status_code == 401
    assert anonymous_client.put("/api/preferences/dashboard-layout", json={"value": LAYOUT}).status_code == 401


def test_the_migration_makes_the_table_and_removes_it():
    spec = importlib.util.spec_from_file_location("ui_pref_migration", MIGRATION)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    assert module.revision == "f2c8a6d4b913" and module.down_revision == "e5f1b7d4a368"
    source = MIGRATION.read_text(encoding="utf-8")
    assert 'create_table(\n        "sa_ui_preference"' in source and 'drop_table("sa_ui_preference")' in source
