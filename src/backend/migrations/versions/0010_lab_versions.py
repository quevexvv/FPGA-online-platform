"""Authored drafts, published revisions and immutable run bindings."""

import sqlalchemy as sa
from alembic import op

revision = "0010_lab_versions"
down_revision = "0009_local_admin"
branch_labels = depends_on = None


def upgrade():
    op.create_table(
        "lab_versions",
        sa.Column("id", sa.Uuid, primary_key=True),
        sa.Column("lab_id", sa.Uuid, sa.ForeignKey("labs.id"), nullable=False),
        sa.Column("content", sa.JSON, nullable=False),
    )
    op.create_index("ix_lab_versions_lab_id", "lab_versions", ["lab_id"])
    op.create_table(
        "authored_labs",
        sa.Column("lab_id", sa.Uuid, sa.ForeignKey("labs.id"), primary_key=True),
        sa.Column("owner_id", sa.Uuid, sa.ForeignKey("users.id"), nullable=False),
        sa.Column("draft_id", sa.Uuid, sa.ForeignKey("lab_versions.id"), nullable=False),
        sa.Column("active_id", sa.Uuid, sa.ForeignKey("lab_versions.id")),
    )
    op.create_index("ix_authored_labs_owner_id", "authored_labs", ["owner_id"])
    op.create_table(
        "run_lab_versions",
        sa.Column("run_id", sa.Uuid, sa.ForeignKey("runs.id"), primary_key=True),
        sa.Column("version_id", sa.Uuid, sa.ForeignKey("lab_versions.id"), nullable=False),
    )


def downgrade():
    for table in ("run_lab_versions", "authored_labs", "lab_versions"):
        op.drop_table(table)
