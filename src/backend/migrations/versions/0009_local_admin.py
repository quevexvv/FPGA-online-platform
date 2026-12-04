"""Local administrator grants for existing accounts."""

import sqlalchemy as sa
from alembic import op

revision = "0009_local_admin"
down_revision = "0008_board_and_logs"
branch_labels = depends_on = None


def upgrade():
    op.add_column(
        "users", sa.Column("local_admin", sa.Boolean(), nullable=False, server_default=sa.false())
    )


def downgrade():
    op.drop_column("users", "local_admin")
