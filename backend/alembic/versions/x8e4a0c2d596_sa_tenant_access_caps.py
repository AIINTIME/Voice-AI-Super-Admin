"""sa_tenant_access_caps: View caps below the module level, set by the Super Admin

Revision ID: x8e4a0c2d596
Revises: 8121b65dfe16
Create Date: 2026-12-05

Chain here: v6c2e8a0d374 -> w7d3f9b1c485 (call usage tables, a tenant app revision kept here unchanged) -> 8121b65dfe16 (tenant AI
defaults) -> x8e4a0c2d596. One head.

What the Super Admin lowers to View for a tenant, below the module level (sa_tenant_page_access.level keeps the module level):

  id          primary key
  tenant_id   foreign key to tenants.id (ON DELETE CASCADE, so it never blocks the SaaS app deleting a tenant)
  cap_key     text. A sub-page ('agent_studio.agents'), a tab ('agent_studio.agents.tab.voice_models') or an action
              ('agent_studio.agents.action.publish'). Plain text on purpose: tabs and actions are not rows of the SaaS-owned
              `sub_pages` table, so they stay off the tenant Admin's own permission screen.
  level       always 'view'. A row means View. No row means no cap (Edit, still limited by the levels above it).
  granted_by  the Super Admin's e-mail
  created_at, updated_at

Unique (tenant_id, cap_key). No row, no cap: every existing tenant is unchanged.

The same revision lets sa_audit_log accept one new action: access_level_changed. sa_audit_category() is replaced so that it files the
action under "access" (the same group as page_enabled and page_disabled). Only that one line of the function differs from the version
in revision p8b3d5f7a621. The allowed list is read from the live constraint (the same way revision t5b1d7f9a263 does it), so no
earlier action is lost.

Additive only. No SaaS table is changed.

Rollback: `alembic downgrade -1`. It drops sa_tenant_access_caps (the caps are lost, so the tenant is back to Edit everywhere), puts
the old category function back, and puts the old action check back as NOT VALID. NOT VALID is deliberate: sa_audit_log is append-only, so audit rows already written
with access_level_changed stay, and the old rule applies to new rows only.
"""
import re
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = "x8e4a0c2d596"
down_revision: Union[str, None] = "8121b65dfe16"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

NEW_ACTIONS = ("access_level_changed",)

# The category function as revision p8b3d5f7a621 made it, with one change: access_level_changed is in the 'access' line.
_CATEGORY_BODY = r"""
    SELECT CASE
        WHEN a IN ('password_generated', 'password_regenerated', 'status_changed', 'password_emailed', 'password_email_failed') THEN 'tenant'
        WHEN a IN ({access}) OR a LIKE '%\_access\_denied' THEN 'access'
        WHEN a LIKE '%\_palloc\_limit' OR a LIKE '%\_palloc\_unit' OR a LIKE '%\_balance\_updated' THEN 'tokens'
        WHEN a LIKE '%\_palloc\_%' OR a LIKE '%\_alloc\_%' THEN 'allocation'
        WHEN a LIKE '%\_key\_%' OR a LIKE '%\_cred\_%' OR a LIKE '%\_credit\_%' THEN 'key'
        WHEN a LIKE '%\_model\_%' THEN 'model'
        WHEN a LIKE '%\_provider\_%' OR a LIKE '%\_version\_%' THEN 'provider'
        WHEN a IN ('change_refused', 'audit_exported') THEN 'audit'
        ELSE 'other'
    END
"""


def _category_function(access: str) -> str:
    return "CREATE OR REPLACE FUNCTION sa_audit_category(a text) RETURNS text LANGUAGE sql IMMUTABLE AS $$" + _CATEGORY_BODY.format(access=access) + "$$"


def _in(names) -> str:
    return "action IN (" + ",".join(f"'{n}'" for n in names) + ")"


def _allowed_actions() -> list[str]:
    definition = op.get_bind().execute(
        sa.text("SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conname = 'ck_sa_audit_log_action' AND conrelid = 'sa_audit_log'::regclass")
    ).scalar_one()
    return re.findall(r"'([a-z_]+)'", definition)


def upgrade() -> None:
    op.create_table(
        "sa_tenant_access_caps",
        sa.Column("id", sa.UUID(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("tenant_id", sa.UUID(), nullable=False),
        sa.Column("cap_key", sa.String(length=200), nullable=False),
        sa.Column("level", sa.String(), server_default=sa.text("'view'"), nullable=False),
        sa.Column("granted_by", sa.String(length=320), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_sa_tenant_access_caps"),
        sa.ForeignKeyConstraint(["tenant_id"], ["tenants.id"], name="fk_sa_tenant_access_caps_tenant_id", ondelete="CASCADE"),
        sa.UniqueConstraint("tenant_id", "cap_key", name="uq_sa_tenant_access_caps_tenant_key"),
        sa.CheckConstraint("level IN ('view')", name="ck_sa_tenant_access_caps_level"),
    )
    op.create_index("idx_sa_tenant_access_caps_tenant_id", "sa_tenant_access_caps", ["tenant_id"])

    op.execute(sa.text(_category_function("'page_enabled', 'page_disabled', 'access_level_changed'")))
    allowed = _allowed_actions()
    missing = [a for a in NEW_ACTIONS if a not in allowed]
    if missing:
        op.drop_constraint("ck_sa_audit_log_action", "sa_audit_log", type_="check")
        op.create_check_constraint("ck_sa_audit_log_action", "sa_audit_log", _in(allowed + missing))


def downgrade() -> None:
    allowed = [a for a in _allowed_actions() if a not in NEW_ACTIONS]
    op.drop_constraint("ck_sa_audit_log_action", "sa_audit_log", type_="check")
    # NOT VALID: the audit log cannot be edited, so old access_level_changed rows stay. Only new rows are checked.
    op.execute(sa.text(f"ALTER TABLE sa_audit_log ADD CONSTRAINT ck_sa_audit_log_action CHECK ({_in(allowed)}) NOT VALID"))
    op.execute(sa.text(_category_function("'page_enabled', 'page_disabled'")))
    op.drop_index("idx_sa_tenant_access_caps_tenant_id", table_name="sa_tenant_access_caps")
    op.drop_table("sa_tenant_access_caps")
