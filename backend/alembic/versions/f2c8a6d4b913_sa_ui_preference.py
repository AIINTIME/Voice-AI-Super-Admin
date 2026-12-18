"""sa_ui_preference: a Super Admin's saved screen settings, kept on the server so they follow the person to every device

Revision ID: f2c8a6d4b913
Revises: e5f1b7d4a368
Create Date: 2026-12-17 10:00:00.000000

One new table, sa_ui_preference, with these columns: email (the sign-in email), name, value (JSON), updated_at. The key is (email, name).
Today it holds the Dashboard and Revenue & Usage card layouts (names 'dashboard-layout' and 'revenue-layout'). Before this, those were
kept only in the browser, so a second device showed the default cards.

No existing table is touched and no row is inserted. Until a person saves a layout, nothing is stored for them; a device that already has a
layout in its browser uploads it the first time the page opens.

Rollback: `alembic downgrade -1` drops the table. Saved layouts are lost with it; each browser still keeps its own copy.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "f2c8a6d4b913"
down_revision: Union[str, None] = "e5f1b7d4a368"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "sa_ui_preference",
        sa.Column("email", sa.String(320), nullable=False),
        sa.Column("name", sa.String(60), nullable=False),
        sa.Column("value", postgresql.JSONB(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.PrimaryKeyConstraint("email", "name"),
    )


def downgrade() -> None:
    op.drop_table("sa_ui_preference")
