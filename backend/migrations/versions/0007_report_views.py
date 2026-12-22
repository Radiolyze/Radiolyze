"""report_views: which version of a report a user had open last

Revision ID: 0007_report_views
Revises: 0006_report_addenda
Create Date: 2026-12-22 07:10:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0007_report_views"
down_revision: str | Sequence[str] | None = "0006_report_addenda"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        "report_views",
        sa.Column("report_id", sa.String(), nullable=False),
        sa.Column("user_id", sa.String(), nullable=False),
        sa.Column("version", sa.String(), nullable=False),
        sa.Column("viewed_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("report_id", "user_id"),
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_table("report_views")
