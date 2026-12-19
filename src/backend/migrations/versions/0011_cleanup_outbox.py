"""Persist cleanup requests together with final results."""

import sqlalchemy as sa
from alembic import op

revision = "0011_cleanup_outbox"
down_revision = "0010_lab_versions"
branch_labels = depends_on = None


def upgrade():
    op.create_table(
        "pending_run_cleanups",
        sa.Column("run_id", sa.Uuid, sa.ForeignKey("runs.id"), primary_key=True),
        sa.Column("retry_at", sa.DateTime(timezone=True), nullable=False),
    )


def downgrade():
    op.drop_table("pending_run_cleanups")
