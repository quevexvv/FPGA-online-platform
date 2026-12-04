from datetime import datetime
from uuid import UUID

from sqlalchemy import DateTime, ForeignKey, String, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class TeachingGroup(Base):
    __tablename__ = "teaching_groups"
    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True)
    teacher_id: Mapped[UUID] = mapped_column(ForeignKey("users.id"), index=True)
    name: Mapped[str] = mapped_column(String(80))


class Member(Base):
    __tablename__ = "teaching_members"
    group_id: Mapped[UUID] = mapped_column(ForeignKey("teaching_groups.id"), primary_key=True)
    student_id: Mapped[UUID] = mapped_column(ForeignKey("users.id"), primary_key=True, index=True)


class Assignment(Base):
    __tablename__ = "group_assignments"
    group_id: Mapped[UUID] = mapped_column(ForeignKey("teaching_groups.id"), primary_key=True)
    lab_id: Mapped[UUID] = mapped_column(ForeignKey("labs.id"), primary_key=True)
    deadline: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
