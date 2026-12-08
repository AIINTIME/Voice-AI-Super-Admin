"""The Profile screen opens even when the account has no sa_profile row, and the first save creates the row.

A row is normally made by migration q9c4e6a8b732, but only when SUPERADMIN_EMAIL was set where that migration ran. On a database where it
was not, the table exists and is empty. The screen must still open, empty, and Edit Details must work.
"""
from datetime import date

import pytest
from sqlalchemy import text

from tests.conftest import ACTOR

# The table as migration q9c4e6a8b732 creates it. The test database is built without that migration, so the test makes the table itself.
CREATE_TABLE = """
CREATE TABLE IF NOT EXISTS sa_profile (
    email varchar(320) PRIMARY KEY,
    full_name varchar(100) NOT NULL,
    phone_number varchar(30) NOT NULL,
    role varchar(50) NOT NULL,
    org_name varchar(100) NOT NULL,
    org_id varchar(30) NOT NULL,
    account_created_on date NOT NULL
)
"""


@pytest.fixture(autouse=True)
def profile_table(engine):
    """An empty sa_profile before every test here."""
    with engine.begin() as connection:
        connection.execute(text(CREATE_TABLE))
        connection.execute(text("DELETE FROM sa_profile"))
    yield
    with engine.begin() as connection:
        connection.execute(text("DELETE FROM sa_profile"))


def _rows(engine):
    with engine.connect() as connection:
        return connection.execute(text("SELECT email, full_name, phone_number, role, org_name, org_id, account_created_on FROM sa_profile")).all()


def test_get_with_no_row_is_200_and_empty_and_writes_nothing(app_client, engine):
    response = app_client.get("/api/profile")
    assert response.status_code == 200
    assert response.json() == {
        "full_name": "",
        "email": ACTOR,
        "phone_number": "",
        "role": "Super Admin",
        "org_name": "InTime",
        "org_id": "INT",
        "account_created_on": None,
    }
    assert _rows(engine) == []


def test_get_with_a_row_returns_it(app_client, engine):
    with engine.begin() as connection:
        connection.execute(
            text("INSERT INTO sa_profile VALUES (:e, 'Asha Rao', '+91 99999 11111', 'Super Admin', 'InTime', 'INT', '2026-12-01')"), {"e": ACTOR}
        )
    body = app_client.get("/api/profile").json()
    assert body["full_name"] == "Asha Rao"
    assert body["phone_number"] == "+91 99999 11111"
    assert body["account_created_on"] == "2026-12-01"


def test_the_first_save_creates_the_row(app_client, engine):
    response = app_client.patch("/api/profile", json={"full_name": "Parna Das", "phone_number": "+91 98765 43210"})
    assert response.status_code == 200
    body = response.json()
    assert body["full_name"] == "Parna Das"
    assert body["email"] == ACTOR
    assert body["role"] == "Super Admin"
    assert body["org_name"] == "InTime"
    assert body["org_id"] == "INT"
    assert body["account_created_on"] == date.today().isoformat()
    rows = _rows(engine)
    assert len(rows) == 1
    assert rows[0].email == ACTOR and rows[0].full_name == "Parna Das" and rows[0].phone_number == "+91 98765 43210"
    # A reload now reads the saved row.
    again = app_client.get("/api/profile").json()
    assert again["full_name"] == "Parna Das"
    assert again["account_created_on"] == date.today().isoformat()


def test_a_second_save_updates_the_same_row(app_client, engine):
    app_client.patch("/api/profile", json={"full_name": "Parna Das", "phone_number": "+91 98765 43210"})
    response = app_client.patch("/api/profile", json={"full_name": "Parna D", "phone_number": "+91 11111 22222"})
    assert response.status_code == 200
    rows = _rows(engine)
    assert len(rows) == 1
    assert rows[0].full_name == "Parna D" and rows[0].phone_number == "+91 11111 22222"
    # The created date is kept from the first save.
    assert rows[0].account_created_on == date.today()


def test_a_save_updates_only_name_and_phone_of_an_existing_row(app_client, engine):
    with engine.begin() as connection:
        connection.execute(
            text("INSERT INTO sa_profile VALUES (:e, 'Asha Rao', '+91 99999 11111', 'Platform Owner', 'Other Org', 'OTH', '2025-01-02')"), {"e": ACTOR}
        )
    app_client.patch("/api/profile", json={"full_name": "Asha R", "phone_number": "+91 22222 33333"})
    row = _rows(engine)[0]
    assert (row.full_name, row.phone_number) == ("Asha R", "+91 22222 33333")
    assert (row.role, row.org_name, row.org_id, row.account_created_on) == ("Platform Owner", "Other Org", "OTH", date(2025, 1, 2))


def test_the_email_is_matched_ignoring_case_and_stored_in_lower_case(app_client, engine):
    from app.core.deps import require_super_admin
    from app.main import app

    app.dependency_overrides[require_super_admin] = lambda: "  Super@Example.COM "
    response = app_client.patch("/api/profile", json={"full_name": "Parna Das", "phone_number": "+91 98765 43210"})
    assert response.status_code == 200
    assert [r.email for r in _rows(engine)] == ["super@example.com"]
    # A later request with another spelling of the same email finds that row and does not make a second one.
    app.dependency_overrides[require_super_admin] = lambda: "SUPER@example.com"
    assert app_client.get("/api/profile").json()["full_name"] == "Parna Das"
    app_client.patch("/api/profile", json={"full_name": "Parna D", "phone_number": "+91 98765 43210"})
    assert len(_rows(engine)) == 1


@pytest.mark.parametrize(
    "body",
    [
        {"full_name": "A", "phone_number": "+91 98765 43210"},
        {"full_name": "Parna Das", "phone_number": "abc"},
        {"full_name": "Parna Das", "phone_number": "12"},
    ],
)
def test_a_bad_save_is_refused_and_creates_nothing(app_client, engine, body):
    assert app_client.patch("/api/profile", json=body).status_code == 422
    assert _rows(engine) == []


def test_without_a_token_it_is_401(anonymous_client):
    assert anonymous_client.get("/api/profile").status_code == 401
    assert anonymous_client.patch("/api/profile", json={"full_name": "Parna Das", "phone_number": "+91 98765 43210"}).status_code == 401
