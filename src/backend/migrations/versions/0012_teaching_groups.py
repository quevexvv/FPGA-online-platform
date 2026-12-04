"""Trusted teaching rosters and group assignments."""

import sqlalchemy as sa
from alembic import op

revision = "0012_teaching_groups"
down_revision = "0011_cleanup_outbox"
branch_labels = depends_on = None


def upgrade():
    op.create_table(
        "teaching_groups",
        sa.Column("id", sa.Uuid, primary_key=True),
        sa.Column("teacher_id", sa.Uuid, sa.ForeignKey("users.id"), nullable=False),
        sa.Column("name", sa.String(80), nullable=False),
    )
    op.create_index("ix_teaching_groups_teacher_id", "teaching_groups", ["teacher_id"])
    op.create_table(
        "teaching_members",
        sa.Column("group_id", sa.Uuid, sa.ForeignKey("teaching_groups.id"), primary_key=True),
        sa.Column("student_id", sa.Uuid, sa.ForeignKey("users.id"), primary_key=True),
    )
    op.create_index("ix_teaching_members_student_id", "teaching_members", ["student_id"])
    op.create_table(
        "group_assignments",
        sa.Column("group_id", sa.Uuid, sa.ForeignKey("teaching_groups.id"), primary_key=True),
        sa.Column("lab_id", sa.Uuid, sa.ForeignKey("labs.id"), primary_key=True),
        sa.Column("deadline", sa.DateTime(timezone=True)),
    )


def downgrade():
    for name in ("group_assignments", "teaching_members", "teaching_groups"):
        op.drop_table(name)
