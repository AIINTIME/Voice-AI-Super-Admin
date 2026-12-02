"""merge: the support tickets revision (s2e8b4d6f071) and the profile and sessions revision (s3f9b5d7c041) into one head

Revision ID: t4a0c6e8d152
Revises: s2e8b4d6f071, s3f9b5d7c041
Create Date: 2026-12-02

Two revisions were made on separate branches of the same database, both on top of r1d7f3a9c850:

  - s2e8b4d6f071 (support tickets) rebuilds sa_support_tickets and widens the audit action check. It reads the actions the check allows now
    and adds its own, so it does not depend on the order.
  - q9c4e6a8b732 (profile) and s3f9b5d7c041 (device on sessions) change the profile and session tables only. Neither touches the audit check.

The two sets of changes touch different tables, so the order does not matter. This merge only joins the two heads, so that
"alembic upgrade head" has a single target. It does not change any table or any row. Downgrade does nothing.
"""
from typing import Sequence, Union

# revision identifiers, used by Alembic.
revision: str = "t4a0c6e8d152"
down_revision: Union[str, Sequence[str], None] = ("s2e8b4d6f071", "s3f9b5d7c041")
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    pass


def downgrade() -> None:
    pass
