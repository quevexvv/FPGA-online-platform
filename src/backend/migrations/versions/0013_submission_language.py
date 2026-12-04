"""Keep the accepted source language with each submission."""

import sqlalchemy as sa
from alembic import op

revision = "0013_submission_language"
down_revision = "0012_teaching_groups"
branch_labels = depends_on = None


def upgrade():
    op.add_column(
        "submissions",
        sa.Column("language", sa.String(16), nullable=False, server_default="verilog"),
    )


def downgrade():
    op.drop_column("submissions", "language")
