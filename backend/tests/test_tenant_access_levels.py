"""Edit or View for a module, its sub-pages, tabs and actions: storage, the parent and child rule, option A (a child keeps its own choice
when the module is lowered and raised), the audit rows, and the table rules.

The test database gets small stand-ins for the SaaS tables `pages` and `sub_pages` (conftest PRE_STATE, the shape the SaaS migrations
leave). The migration seeds the tabs and buttons into sa_access_items under 'agent_studio.agents'.
"""

import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from app.modules.tenant_modules.catalogue import load_catalogue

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
    "agent_studio.agents.action.new_agent",
    "agent_studio.agents.action.edit_details",
    "agent_studio.agents.action.delete_agent",
    "agent_studio.tools.action.new_tool",
    "agent_studio.tools.action.edit_tool",
    "agent_studio.tools.action.delete_tool",
    "agent_studio.tools.action.test_tool",
    "agent_studio.knowledge_base.action.new_collection",
    "agent_studio.knowledge_base.action.delete_collection",
    "agent_studio.knowledge_base.action.upload_documents",
    "agent_studio.knowledge_base.action.delete_documents",
    "agent_studio.regression_tests.action.new_scenario",
    "agent_studio.regression_tests.action.build_scenario",
    "agent_studio.regression_tests.action.delete_scenario",
    "agent_studio.regression_tests.action.run_suite",
]
SUB_PAGES = ["agent_studio.agents", "agent_studio.tools", "agent_studio.knowledge_base", "agent_studio.regression_tests"]
FIRST_MIGRATION_KEYS = EXPECTED_KEYS[4:15]  # the 8 tabs and 3 buttons of revision y9f5b1d3e607
SECOND_MIGRATION_KEYS = EXPECTED_KEYS[15:]  # the 15 buttons of revision z0a6c2e4f718
DELETE_TOOL = "agent_studio.tools.action.delete_tool"
UPLOAD = "agent_studio.knowledge_base.action.upload_documents"
RUN_SUITE = "agent_studio.regression_tests.action.run_suite"


@pytest.fixture(autouse=True)
def saas_tables(engine):
    with engine.begin() as c:
        c.execute(text("ALTER TABLE users ADD COLUMN IF NOT EXISTS tenant_id uuid, ADD COLUMN IF NOT EXISTS role text, ADD COLUMN IF NOT EXISTS email text, ADD COLUMN IF NOT EXISTS created_at timestamptz DEFAULT now()"))
        c.execute(text("CREATE TABLE IF NOT EXISTS user_page_access (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL, user_id uuid NOT NULL, sub_page_id uuid NOT NULL REFERENCES sub_pages(id), level text NOT NULL, granted_by uuid, created_at timestamptz DEFAULT now(), CONSTRAINT uq_upa UNIQUE (user_id, sub_page_id))"))
        c.execute(text("CREATE TABLE IF NOT EXISTS sa_tenant_page_access (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE, page_id uuid NOT NULL REFERENCES pages(id), level text NOT NULL DEFAULT 'edit' CHECK (level IN ('view','edit')), granted_by varchar(320), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), CONSTRAINT uq_tpa UNIQUE (tenant_id, page_id))"))
        c.execute(text("TRUNCATE user_page_access, sa_tenant_page_access, sa_tenant_access_caps"))
        c.execute(text("DELETE FROM users WHERE tenant_id IS NOT NULL"))
        c.execute(text("UPDATE sa_access_items SET is_active = true"))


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
        return {
            r[0]
            for r in c.execute(
                text(
                    "SELECT s.key FROM sa_tenant_access_caps c JOIN sub_pages s ON s.id = c.sub_page_id WHERE c.tenant_id = :t "
                    "UNION SELECT i.key FROM sa_tenant_access_caps c JOIN sa_access_items i ON i.id = c.item_id WHERE c.tenant_id = :t"
                ),
                {"t": tenant},
            )
        }


def _audit(engine, tenant, action="access_level_changed"):
    with engine.connect() as c:
        return c.execute(
            text("SELECT old_value, new_value, category, details FROM sa_audit_log WHERE tenant_id = :t AND action = :a ORDER BY seq"),
            {"t": tenant, "a": action},
        ).all()


# ------------------------------------------------------------------ the list of items
def test_the_catalogue_is_exactly_the_agreed_list(engine):
    from sqlalchemy.orm import Session

    with Session(bind=engine) as db:
        cat = load_catalogue(db)
    assert [i.key for i in cat.items] == EXPECTED_KEYS
    assert [i.key for i in cat.items_of_page("agent_studio")] == EXPECTED_KEYS
    assert cat.items_of_page("dashboard") == []
    # every item has its own id and a parent
    assert all(i.id is not None for i in cat.items)
    assert {i.parent for i in cat.items if i.kind in ("tab", "action")} == set(SUB_PAGES)
    assert len(cat.items) == 4 + 26  # 4 sub-pages, 8 tabs and 18 buttons
    # a button sits under the sub-page its own key names
    for item in cat.items:
        if item.kind != "sub_page":
            assert item.key.startswith(item.parent + "."), item.key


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


def test_a_button_on_another_sub_page_is_stored_by_item_id_and_audited(engine, app_client):
    tenant = _tenant(engine)
    _save(app_client, tenant, enabled={"agent_studio": True})
    assert _save(app_client, tenant, levels={DELETE_TOOL: "view", UPLOAD: "view"}).status_code == 200
    page = _page(app_client, tenant)
    assert _item(page, DELETE_TOOL)["parent"] == TOOLS_PAGE
    assert _item(page, UPLOAD)["parent"] == "agent_studio.knowledge_base"
    assert _item(page, DELETE_TOOL)["effective"] == "view"
    assert _item(page, "agent_studio.tools.action.new_tool")["effective"] == "edit"  # a sibling button
    assert _caps(engine, tenant) == {DELETE_TOOL, UPLOAD}
    with engine.connect() as c:  # stored against the item id, not a sub-page id
        stored = c.execute(text("SELECT item_id, sub_page_id FROM sa_tenant_access_caps WHERE tenant_id = :t"), {"t": tenant}).all()
    assert len(stored) == 2 and all(r[0] is not None and r[1] is None for r in stored)
    rows = _audit(engine, tenant)
    assert sorted((r[0], r[1], r[2]) for r in rows) == sorted(
        [("Delete tool: Edit", "Delete tool: View", "access"), ("Upload documents: Edit", "Upload documents: View", "access")]
    )
    assert {r[3]["item"]["path"] for r in rows} == {DELETE_TOOL, UPLOAD}


def test_a_view_sub_page_blocks_edit_on_its_own_buttons_only(engine, app_client):
    tenant = _tenant(engine)
    _save(app_client, tenant, enabled={"agent_studio": True})
    assert _save(app_client, tenant, levels={DELETE_TOOL: "view", TOOLS_PAGE: "view"}).status_code == 200
    page = _page(app_client, tenant)
    tools = [i for i in page["items"] if i["parent"] == TOOLS_PAGE]
    assert len(tools) == 4 and {i["effective"] for i in tools} == {"view"}
    assert _item(page, UPLOAD)["effective"] == "edit" and _item(page, RUN_SUITE)["effective"] == "edit"
    assert _save(app_client, tenant, levels={DELETE_TOOL: "edit"}).status_code == 422  # its sub-page is View
    assert _save(app_client, tenant, levels={UPLOAD: "view"}).status_code == 200  # another sub-page is free
    # raising the sub-page gives the button back its own saved choice (option A)
    assert _save(app_client, tenant, levels={TOOLS_PAGE: "edit"}).status_code == 200
    page = _page(app_client, tenant)
    assert _item(page, DELETE_TOOL)["effective"] == "view"
    assert _item(page, "agent_studio.tools.action.new_tool")["effective"] == "edit"


def test_every_button_of_every_sub_page_can_be_set_and_reset(engine, app_client):
    tenant = _tenant(engine)
    _save(app_client, tenant, enabled={"agent_studio": True})
    buttons = [k for k in EXPECTED_KEYS if ".action." in k]
    assert len(buttons) == 18
    assert _save(app_client, tenant, levels={k: "view" for k in buttons}).status_code == 200
    assert _caps(engine, tenant) == set(buttons)
    assert len(_audit(engine, tenant)) == 18
    assert _save(app_client, tenant, levels={k: "edit" for k in buttons}).status_code == 200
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


# ------------------------------------------------------------------ the tables
def _item_id(engine, key):
    with engine.connect() as c:
        return c.execute(text("SELECT id FROM sa_access_items WHERE key = :k"), {"k": key}).scalar_one()


def _sub_page_id(engine, key):
    with engine.connect() as c:
        return c.execute(text("SELECT id FROM sub_pages WHERE key = :k"), {"k": key}).scalar_one()


def test_the_items_are_seeded_with_fixed_ids_and_one_parent(engine):
    import uuid

    with engine.connect() as c:
        rows = c.execute(
            text("SELECT i.key, i.kind, i.is_active, s.key FROM sa_access_items i JOIN sub_pages s ON s.id = i.sub_page_id ORDER BY i.sort_order")
        ).all()
    assert [r[0] for r in rows] == EXPECTED_KEYS[4:]
    assert len(rows) == 26  # 8 tabs and 18 buttons
    assert {r[3] for r in rows if r[1] == "tab"} == {AGENTS}
    assert {r[3] for r in rows if r[1] == "action"} == set(SUB_PAGES)
    assert all(r[0].startswith(r[3] + ".") for r in rows)
    assert all(r[2] for r in rows)
    ns = uuid.UUID("5d0a8f4e-2f0c-4a77-9d3b-6c1e1b7a9f10")
    assert _item_id(engine, VOICE) == uuid.uuid5(ns, f"access_item:{VOICE}")
    assert _item_id(engine, DELETE_TOOL) == uuid.uuid5(ns, f"access_item:{DELETE_TOOL}")  # the second migration uses the same pattern


def test_an_item_needs_a_real_sub_page_and_a_known_kind(engine):
    with pytest.raises(IntegrityError), engine.begin() as c:
        c.execute(text("INSERT INTO sa_access_items (key, name, kind, sub_page_id) VALUES ('x.y', 'X', 'tab', gen_random_uuid())"))
    with pytest.raises(IntegrityError), engine.begin() as c:
        c.execute(
            text("INSERT INTO sa_access_items (key, name, kind, sub_page_id) VALUES ('x.y', 'X', 'panel', :s)"),
            {"s": _sub_page_id(engine, AGENTS)},
        )


def test_an_item_key_is_unique(engine):
    with pytest.raises(IntegrityError), engine.begin() as c:
        c.execute(
            text("INSERT INTO sa_access_items (key, name, kind, sub_page_id) VALUES (:k, 'Dup', 'tab', :s)"),
            {"k": VOICE, "s": _sub_page_id(engine, AGENTS)},
        )


def test_a_sub_page_that_has_items_cannot_be_deleted(engine):
    with pytest.raises(IntegrityError), engine.begin() as c:
        c.execute(text("DELETE FROM sub_pages WHERE key = :k"), {"k": AGENTS})


def test_the_table_only_accepts_view(engine):
    tenant = _tenant(engine)
    with pytest.raises(IntegrityError), engine.begin() as c:
        c.execute(
            text("INSERT INTO sa_tenant_access_caps (tenant_id, item_id, level) VALUES (:t, :i, 'edit')"),
            {"t": tenant, "i": _item_id(engine, VOICE)},
        )


def test_a_cap_points_at_exactly_one_target(engine):
    tenant = _tenant(engine)
    with pytest.raises(IntegrityError), engine.begin() as c:  # neither
        c.execute(text("INSERT INTO sa_tenant_access_caps (tenant_id) VALUES (:t)"), {"t": tenant})
    with pytest.raises(IntegrityError), engine.begin() as c:  # both
        c.execute(
            text("INSERT INTO sa_tenant_access_caps (tenant_id, item_id, sub_page_id) VALUES (:t, :i, :s)"),
            {"t": tenant, "i": _item_id(engine, VOICE), "s": _sub_page_id(engine, AGENTS)},
        )


def test_a_cap_needs_a_real_item_and_a_real_sub_page(engine):
    tenant = _tenant(engine)
    with pytest.raises(IntegrityError), engine.begin() as c:
        c.execute(text("INSERT INTO sa_tenant_access_caps (tenant_id, item_id) VALUES (:t, gen_random_uuid())"), {"t": tenant})
    with pytest.raises(IntegrityError), engine.begin() as c:
        c.execute(text("INSERT INTO sa_tenant_access_caps (tenant_id, sub_page_id) VALUES (:t, gen_random_uuid())"), {"t": tenant})


def test_one_row_per_tenant_and_item_and_per_tenant_and_sub_page(engine):
    tenant = _tenant(engine)
    item, sub = _item_id(engine, VOICE), _sub_page_id(engine, AGENTS)
    with engine.begin() as c:
        c.execute(text("INSERT INTO sa_tenant_access_caps (tenant_id, item_id) VALUES (:t, :i)"), {"t": tenant, "i": item})
        c.execute(text("INSERT INTO sa_tenant_access_caps (tenant_id, sub_page_id) VALUES (:t, :s)"), {"t": tenant, "s": sub})
    with pytest.raises(IntegrityError), engine.begin() as c:
        c.execute(text("INSERT INTO sa_tenant_access_caps (tenant_id, item_id) VALUES (:t, :i)"), {"t": tenant, "i": item})
    with pytest.raises(IntegrityError), engine.begin() as c:
        c.execute(text("INSERT INTO sa_tenant_access_caps (tenant_id, sub_page_id) VALUES (:t, :s)"), {"t": tenant, "s": sub})


def test_deleting_a_tenant_deletes_its_caps(engine):
    tenant = _tenant(engine)
    with engine.begin() as c:
        c.execute(text("INSERT INTO sa_tenant_access_caps (tenant_id, item_id) VALUES (:t, :i)"), {"t": tenant, "i": _item_id(engine, VOICE)})
        c.execute(text("DELETE FROM users WHERE tenant_id = :t"), {"t": tenant})
        c.execute(text("DELETE FROM tenants WHERE id = :t"), {"t": tenant})
    assert _caps(engine, tenant) == set()


def test_a_retired_item_is_hidden_and_its_cap_is_ignored(engine, app_client):
    tenant = _tenant(engine)
    _save(app_client, tenant, enabled={"agent_studio": True})
    assert _save(app_client, tenant, levels={PUBLISH: "view"}).status_code == 200
    with engine.begin() as c:
        c.execute(text("UPDATE sa_access_items SET is_active = false WHERE key = :k"), {"k": PUBLISH})
    page = _page(app_client, tenant)
    assert PUBLISH not in [i["key"] for i in page["items"]]
    assert {(i["level"], i["effective"]) for i in page["items"]} == {("edit", "edit")}
    assert _save(app_client, tenant, levels={PUBLISH: "edit"}).status_code == 422  # a retired item is unknown to a save


def test_a_new_row_in_the_items_table_shows_on_the_screen_and_can_be_capped(engine, app_client):
    """Adding a tab is adding a row: it gets its own id and the Super Admin can set it, with no code change on this side."""
    tenant = _tenant(engine)
    _save(app_client, tenant, enabled={"agent_studio": True})
    new_key = "agent_studio.agents.tab.compliance"
    with engine.begin() as c:
        c.execute(
            text("INSERT INTO sa_access_items (key, name, kind, sub_page_id, sort_order) VALUES (:k, 'Compliance', 'tab', :s, 200)"),
            {"k": new_key, "s": _sub_page_id(engine, AGENTS)},
        )
    try:
        assert _item(_page(app_client, tenant), new_key)["parent"] == AGENTS
        assert _save(app_client, tenant, levels={new_key: "view"}).status_code == 200
        assert new_key in _caps(engine, tenant)
    finally:
        with engine.begin() as c:
            c.execute(text("DELETE FROM sa_access_items WHERE key = :k"), {"k": new_key})


def test_the_second_migration_lists_exactly_its_own_rows_and_a_downgrade_removes_only_them(engine):
    """Its downgrade deletes the 15 rows it added. A cap on one of them goes with it (ON DELETE CASCADE). The first 11 rows stay."""
    import importlib.util

    from tests.conftest import VERSIONS

    spec = importlib.util.spec_from_file_location("z0a6_migration", VERSIONS / "z0a6c2e4f718_sa_access_items_agent_studio.py")
    migration = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(migration)
    assert len(migration.KEYS) == 15
    assert set(migration.KEYS) == set(SECOND_MIGRATION_KEYS)
    assert not set(migration.KEYS) & set(FIRST_MIGRATION_KEYS)
    tenant = _tenant(engine)
    with engine.begin() as c:
        c.execute(text("INSERT INTO sa_tenant_access_caps (tenant_id, item_id) VALUES (:t, :i)"), {"t": tenant, "i": _item_id(engine, DELETE_TOOL)})
        c.execute(text("INSERT INTO sa_tenant_access_caps (tenant_id, item_id) VALUES (:t, :i)"), {"t": tenant, "i": _item_id(engine, VOICE)})
    with engine.begin() as c:
        saved = c.execute(
            text("SELECT id, key, name, kind, sub_page_id, sort_order FROM sa_access_items WHERE key = ANY(:k)"), {"k": list(migration.KEYS)}
        ).all()
    assert len(saved) == 15
    try:
        with engine.begin() as c:  # the statement the downgrade runs
            c.execute(text("DELETE FROM sa_access_items WHERE key = ANY(:k)"), {"k": list(migration.KEYS)})
        assert _caps(engine, tenant) == {VOICE}
        with engine.connect() as c:
            assert c.execute(text("SELECT count(*) FROM sa_access_items")).scalar() == 11
    finally:  # put the rows back for the other tests
        with engine.begin() as c:
            for row in saved:
                c.execute(
                    text("INSERT INTO sa_access_items (id, key, name, kind, sub_page_id, sort_order) VALUES (:i, :k, :n, :kind, :s, :o)"),
                    {"i": row[0], "k": row[1], "n": row[2], "kind": row[3], "s": row[4], "o": row[5]},
                )


def test_the_action_name_fits_and_has_a_label():
    from app.modules.audit import registry
    from app.modules.tenants.models import ALL_ACTIONS

    assert "access_level_changed" in ALL_ACTIONS and "access_level_changed" in registry.LABELS
