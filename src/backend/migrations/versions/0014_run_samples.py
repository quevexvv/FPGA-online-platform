"""Persist public measurements independently of dispatcher cleanup."""

import sqlalchemy as sa
from alembic import op

revision = "0014_run_samples"
down_revision = "0013_submission_language"
branch_labels = depends_on = None


def upgrade():
    op.create_table(
        "run_samples",
        sa.Column("run_id", sa.Uuid(), sa.ForeignKey("runs.id"), primary_key=True),
        sa.Column("seq", sa.Integer(), primary_key=True),
        sa.Column("payload", sa.JSON(), nullable=False),
    )


def downgrade():
    op.drop_table("run_samples")
