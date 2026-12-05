"""Edit or View for a module, its sub-pages, tabs and actions: storage, the parent and child rule, option A (a child keeps its own choice
when the module is lowered and raised), the audit rows, and the table rules.

The test database has no SaaS tables for pages, so a small stand-in is made here (the shape the SaaS migrations leave).
"""

import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from app.modules.tenant_modules.catalogue import CAP_ITEMS, items_of_page

AGENTS = "agent_studio.agents"
VOICE = "agent_studio.agents.tab.voice_models"
PUBLISH = "agent_studio.agents.action.publish"
TOOLS_PAGE = "agent_studio.tools"

EXPECTED_KEYS = [
    "agent_studio.agents",
    "agent_studio.tools",
    "agent_studio.knowledge_base",
    "agent_studio.regression_tests",
    "agent_studio.agents.tab.basic_settings",
    "agent_studio.agents.tab.voice_models",
    "agent_studio.agents.tab.tools",
    "agent_studio.agents.tab.transfers",
    "agent_studio.agents.tab.advanced_settings",
    "agent_studio.agents.tab.background_audio",
    "agent_studio.agents.tab.post_call_analysis",
    "agent_studio.agents.tab.advanced_analytics",
    "agent_studio.agents.action.test_agent",
    "agent_studio.agents.action.publish",
    "agent_studio.agents.action.revert_version",
]


@pytest.fixture(autouse=True)
def saas_tables(engine):
    with engine.begin() as c:
        c.execute(text("ALTER TABLE users ADD COLUMN IF NOT EXISTS tenant_id uuid, ADD COLUMN IF NOT EXISTS role text, ADD COLUMN IF NOT EXISTS email text, ADD COLUMN IF NOT EXISTS created_at timestamptz DEFAULT now()"))
        c.execute(text("CREATE TABLE IF NOT EXISTS pages (id uuid PRIMARY KEY, key text UNIQUE NOT NULL, name text NOT NULL, sort_order int NOT NULL DEFAULT 0, admin_only boolean NOT NULL DEFAULT false)"))
        c.execute(text("CREATE TABLE IF NOT EXISTS sub_pages (id uuid PRIMARY KEY, page_id uuid NOT NULL REFERENCES pages(id), key text UNIQUE NOT NULL, name text NOT NULL, sort_order int NOT NULL DEFAULT 0, admin_only boolean NOT NULL DEFAULT false)"))
        c.execute(text("CREATE TABLE IF NOT EXISTS user_page_access (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL, user_id uuid NOT NULL, sub_page_id uuid NOT NULL REFERENCES sub_pages(id), level text NOT NULL, granted_by uuid, created_at timestamptz DEFAULT now(), CONSTRAINT uq_upa UNIQUE (user_id, sub_page_id))"))
        c.execute(text("CREATE TABLE IF NOT EXISTS sa_tenant_page_access (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE, page_id uuid NOT NULL REFERENCES pages(id), level text NOT NULL DEFAULT 'edit' CHECK (level IN ('view','edit')), granted_by varchar(320), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), CONSTRAINT uq_tpa UNIQUE (tenant_id, page_id))"))
        c.execute(text("TRUNCATE user_page_access, sa_tenant_page_access, sa_tenant_access_caps"))
        c.execute(text("DELETE FROM users WHERE tenant_id IS NOT NULL"))
        c.execute(text("DELETE FROM sub_pages"))
        c.execute(text("DELETE FROM pages"))
        c.execute(text("INSERT INTO pages (id, key, name, sort_order) VALUES (gen_random_uuid(), 'dashboard', 'Dashboard', 1), (gen_random_uuid(), 'agent_studio', 'Agent Studio', 2)"))
        for n, key in enumerate(["agents", "tools", "knowledge_base", "regression_tests"], start=1):
            c.execute(
                text("INSERT INTO sub_pages (id, page_id, key, name, sort_order) SELECT gen_random_uuid(), id, :k, :n, :o FROM pages WHERE key = 'agent_studio'"),
                {"k": f"agent_studio.{key}", "n": key, "o": n},
            )
        c.execute(text("INSERT INTO sub_pages (id, page_id, key, name) SELECT gen_random_uuid(), id, 'dashboard.main', 'Dashboard' FROM pages WHERE key = 'dashboard'"))


def _tenant(engine) -> str:
    with engine.begin() as c:
        tenant = str(c.execute(text("INSERT INTO tenants (name, status) VALUES ('AL', 'active') RETURNING id")).scalar())
        c.execute(text("INSERT INTO users (tenant_id, role, email) VALUES (:t, 'admin', 'admin@al.test')"), {"t": tenant})
    return tenant


def _url(tenant) -> str:
    return f"/api/tenants/{tenant}/modules"


def _save(client, tenant, enabled=None, levels=None):
    body = {}
    if enabled is not None:
        body["enabled"] = enabled
    if levels is not None:
        body["levels"] = levels
    return client.put(_url(tenant), json=body)


def _page(client, tenant, key="agent_studio"):
    return next(p for p in client.get(_url(tenant)).json()["pages"] if p["key"] == key)


def _item(page, key):
    return next(i for i in page["items"] if i["key"] == key)


def _caps(engine, tenant) -> set[str]:
    with engine.connect() as c:
        return {r[0] for r in c.execute(text("SELECT cap_key FROM sa_tenant_access_caps WHERE tenant_id = :t"), {"t": tenant})}


def _audit(engine, tenant, action="access_level_changed"):
    with engine.connect() as c:
        return c.execute(
            text("SELECT old_value, new_value, category, details FROM sa_audit_log WHERE tenant_id = :t AND action = :a ORDER BY seq"),
            {"t": tenant, "a": action},
        ).all()


# ------------------------------------------------------------------ the list of items
def test_the_catalogue_is_exactly_the_agreed_list():
    assert [i.key for i in CAP_ITEMS] == EXPECTED_KEYS
    assert [i.key for i in items_of_page("agent_studio")] == EXPECTED_KEYS
    assert items_of_page("dashboard") == []


def test_every_item_starts_at_edit_and_a_module_starts_at_edit(engine, app_client):
    tenant = _tenant(engine)
    assert _save(app_client, tenant, enabled={"agent_studio": True}).status_code == 200
    page = _page(app_client, tenant)
    assert page["enabled"] and page["level"] == "edit"
    assert [i["key"] for i in page["items"]] == EXPECTED_KEYS
    assert {(i["level"], i["effective"]) for i in page["items"]} == {("edit", "edit")}
    assert _caps(engine, tenant) == set()
    assert _audit(engine, tenant) == []


def test_a_page_with_no_items_has_an_empty_list(engine, app_client):
    tenant = _tenant(engine)
    assert _page(app_client, tenant, "dashboard")["items"] == []


# ------------------------------------------------------------------ caps
def test_a_tab_lowered_to_view_is_stored_shown_and_audited(engine, app_client):
    tenant = _tenant(engine)
    _save(app_client, tenant, enabled={"agent_studio": True})
    response = _save(app_client, tenant, levels={VOICE: "view", PUBLISH: "view"})
    assert response.status_code == 200, response.text
    page = _page(app_client, tenant)
    assert _item(page, VOICE)["level"] == "view" and _item(page, VOICE)["effective"] == "view"
    assert _item(page, "agent_studio.agents.tab.transfers")["effective"] == "edit"
    assert _caps(engine, tenant) == {VOICE, PUBLISH}
    rows = _audit(engine, tenant)
    assert len(rows) == 2
    old, new, category, details = rows[0]
    assert (old, new, category) == ("Voice & Models: Edit", "Voice & Models: View", "access")
    assert details["item"]["path"] == VOICE and details["level"] == {"old": "edit", "new": "view"}


def test_setting_a_tab_to_the_level_it_already_has_writes_nothing(engine, app_client):
    tenant = _tenant(engine)
    _save(app_client, tenant, enabled={"agent_studio": True})
    assert _save(app_client, tenant, levels={VOICE: "edit"}).status_code == 200
    assert _caps(engine, tenant) == set() and _audit(engine, tenant) == []
    _save(app_client, tenant, levels={VOICE: "view"})
    _save(app_client, tenant, levels={VOICE: "view"})
    assert len(_audit(engine, tenant)) == 1


def test_raising_a_tab_back_to_edit_removes_its_row(engine, app_client):
    tenant = _tenant(engine)
    _save(app_client, tenant, enabled={"agent_studio": True})
    _save(app_client, tenant, levels={VOICE: "view"})
    assert _save(app_client, tenant, levels={VOICE: "edit"}).status_code == 200
    assert _caps(engine, tenant) == set()
    assert [r[1] for r in _audit(engine, tenant)] == ["Voice & Models: View", "Voice & Models: Edit"]


# ------------------------------------------------------------------ the parent and child rule, and option A
def test_lowering_the_module_lowers_everything_under_it_without_touching_the_children(engine, app_client):
    tenant = _tenant(engine)
    _save(app_client, tenant, enabled={"agent_studio": True})
    _save(app_client, tenant, levels={VOICE: "view"})
    assert _save(app_client, tenant, levels={"agent_studio": "view"}).status_code == 200
    page = _page(app_client, tenant)
    assert page["level"] == "view"
    assert {i["effective"] for i in page["items"]} == {"view"}
    assert _item(page, "agent_studio.agents.tab.transfers")["level"] == "edit"  # its own choice is kept
    assert _caps(engine, tenant) == {VOICE}  # no row was written for the children


def test_raising_the_module_again_gives_each_child_back_its_own_choice(engine, app_client):
    tenant = _tenant(engine)
    _save(app_client, tenant, enabled={"agent_studio": True})
    _save(app_client, tenant, levels={VOICE: "view"})
    _save(app_client, tenant, levels={"agent_studio": "view"})
    assert _save(app_client, tenant, levels={"agent_studio": "edit"}).status_code == 200
    page = _page(app_client, tenant)
    assert _item(page, VOICE)["effective"] == "view"
    assert _item(page, "agent_studio.agents.tab.transfers")["effective"] == "edit"
    assert _item(page, PUBLISH)["effective"] == "edit"


def test_a_child_cannot_be_raised_to_edit_while_the_module_is_view(engine, app_client):
    tenant = _tenant(engine)
    _save(app_client, tenant, enabled={"agent_studio": True})
    _save(app_client, tenant, levels={VOICE: "view"})
    _save(app_client, tenant, levels={"agent_studio": "view"})
    response = _save(app_client, tenant, levels={VOICE: "edit"})
    assert response.status_code == 422
    assert _caps(engine, tenant) == {VOICE}
    assert len(_audit(engine, tenant)) == 2  # the earlier two only


def test_a_tab_cannot_be_raised_to_edit_while_its_sub_page_is_view(engine, app_client):
    tenant = _tenant(engine)
    _save(app_client, tenant, enabled={"agent_studio": True})
    _save(app_client, tenant, levels={VOICE: "view", AGENTS: "view"})
    assert _save(app_client, tenant, levels={VOICE: "edit"}).status_code == 422
    # both in one Save: the sub-page goes back to Edit first in the same request, so the tab may follow
    assert _save(app_client, tenant, levels={AGENTS: "edit", VOICE: "edit"}).status_code == 200
    assert _caps(engine, tenant) == set()


def test_a_sibling_of_a_view_sub_page_is_not_affected(engine, app_client):
    tenant = _tenant(engine)
    _save(app_client, tenant, enabled={"agent_studio": True})
    _save(app_client, tenant, levels={AGENTS: "view"})
    page = _page(app_client, tenant)
    assert _item(page, TOOLS_PAGE)["effective"] == "edit"
    assert _item(page, VOICE)["effective"] == "view"


def test_resending_a_child_that_is_already_edit_under_a_view_module_is_not_refused(engine, app_client):
    tenant = _tenant(engine)
    _save(app_client, tenant, enabled={"agent_studio": True})
    _save(app_client, tenant, levels={"agent_studio": "view"})
    assert _save(app_client, tenant, levels={"agent_studio.agents.tab.transfers": "edit"}).status_code == 200


# ------------------------------------------------------------------ the module level
def test_saving_an_enabled_module_again_does_not_reset_its_level(engine, app_client):
    tenant = _tenant(engine)
    _save(app_client, tenant, enabled={"agent_studio": True})
    _save(app_client, tenant, levels={"agent_studio": "view"})
    assert _save(app_client, tenant, enabled={"agent_studio": True}).status_code == 200
    assert _page(app_client, tenant)["level"] == "view"


def test_a_module_can_be_switched_on_at_view_in_one_save(engine, app_client):
    tenant = _tenant(engine)
    assert _save(app_client, tenant, enabled={"agent_studio": True}, levels={"agent_studio": "view"}).status_code == 200
    assert _page(app_client, tenant)["level"] == "view"
    assert len(_audit(engine, tenant, "page_enabled")) == 1
    rows = _audit(engine, tenant)
    assert [(r[0], r[1]) for r in rows] == [("Agent Studio: Edit", "Agent Studio: View")]


def test_the_module_level_is_written_to_the_page_row(engine, app_client):
    tenant = _tenant(engine)
    _save(app_client, tenant, enabled={"agent_studio": True})
    _save(app_client, tenant, levels={"agent_studio": "view"})
    with engine.connect() as c:
        assert c.execute(text("SELECT level FROM sa_tenant_page_access WHERE tenant_id = :t"), {"t": tenant}).scalar() == "view"


def test_switching_a_module_off_keeps_its_caps_and_on_again_starts_at_edit(engine, app_client):
    tenant = _tenant(engine)
    _save(app_client, tenant, enabled={"agent_studio": True})
    _save(app_client, tenant, levels={VOICE: "view", "agent_studio": "view"})
    _save(app_client, tenant, enabled={"agent_studio": False})
    assert _caps(engine, tenant) == {VOICE}
    _save(app_client, tenant, enabled={"agent_studio": True})
    page = _page(app_client, tenant)
    assert page["level"] == "edit"
    assert _item(page, VOICE)["effective"] == "view"


# ------------------------------------------------------------------ refusals
def test_an_unknown_item_is_refused_and_nothing_changes(engine, app_client):
    tenant = _tenant(engine)
    _save(app_client, tenant, enabled={"agent_studio": True})
    assert _save(app_client, tenant, levels={"agent_studio.agents.tab.nope": "view", VOICE: "view"}).status_code == 422
    assert _caps(engine, tenant) == set()


def test_a_bad_level_is_refused(engine, app_client):
    tenant = _tenant(engine)
    assert _save(app_client, tenant, levels={VOICE: "admin"}).status_code == 422


def test_an_empty_save_is_refused(engine, app_client):
    tenant = _tenant(engine)
    assert app_client.put(_url(tenant), json={}).status_code == 422


def test_a_level_for_a_module_the_tenant_does_not_have_is_refused(engine, app_client):
    tenant = _tenant(engine)
    assert _save(app_client, tenant, levels={"agent_studio": "view"}).status_code == 422


def test_a_level_for_a_module_being_switched_off_is_refused(engine, app_client):
    tenant = _tenant(engine)
    _save(app_client, tenant, enabled={"agent_studio": True})
    assert _save(app_client, tenant, enabled={"agent_studio": False}, levels={"agent_studio": "view"}).status_code == 422


def test_a_suspended_tenant_cannot_have_levels_changed(engine, app_client):
    tenant = _tenant(engine)
    _save(app_client, tenant, enabled={"agent_studio": True})
    with engine.begin() as c:
        c.execute(text("UPDATE tenants SET status = 'suspended' WHERE id = :t"), {"t": tenant})
    assert _save(app_client, tenant, levels={VOICE: "view"}).status_code == 409


# ------------------------------------------------------------------ the table
def test_the_table_only_accepts_view(engine):
    tenant = _tenant(engine)
    with pytest.raises(IntegrityError), engine.begin() as c:
        c.execute(text("INSERT INTO sa_tenant_access_caps (tenant_id, cap_key, level) VALUES (:t, 'x', 'edit')"), {"t": tenant})


def test_one_row_per_tenant_and_key(engine):
    tenant = _tenant(engine)
    with engine.begin() as c:
        c.execute(text("INSERT INTO sa_tenant_access_caps (tenant_id, cap_key) VALUES (:t, 'x')"), {"t": tenant})
    with pytest.raises(IntegrityError), engine.begin() as c:
        c.execute(text("INSERT INTO sa_tenant_access_caps (tenant_id, cap_key) VALUES (:t, 'x')"), {"t": tenant})


def test_deleting_a_tenant_deletes_its_caps(engine):
    tenant = _tenant(engine)
    with engine.begin() as c:
        c.execute(text("INSERT INTO sa_tenant_access_caps (tenant_id, cap_key) VALUES (:t, 'x')"), {"t": tenant})
        c.execute(text("DELETE FROM users WHERE tenant_id = :t"), {"t": tenant})
        c.execute(text("DELETE FROM tenants WHERE id = :t"), {"t": tenant})
    assert _caps(engine, tenant) == set()


def test_the_action_name_fits_and_has_a_label():
    from app.modules.audit import registry
    from app.modules.tenants.models import ALL_ACTIONS

    assert "access_level_changed" in ALL_ACTIONS and "access_level_changed" in registry.LABELS
