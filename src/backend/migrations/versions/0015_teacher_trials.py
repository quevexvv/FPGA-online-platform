"""Identify practice submissions and allow an optional roster photo."""

import sqlalchemy as sa
from alembic import op

revision = "0015_teacher_trials"
down_revision = "0014_run_samples"
branch_labels = depends_on = None


def upgrade():
    op.add_column(
        "submissions",
        sa.Column("is_trial", sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    op.add_column("users", sa.Column("avatar_url", sa.String(2048), nullable=True))


def downgrade():
    op.drop_column("users", "avatar_url")
    op.drop_column("submissions", "is_trial")
