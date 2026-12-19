from enum import StrEnum
from uuid import UUID, uuid4

from sqlalchemy import JSON, Boolean, CheckConstraint, ForeignKey, String, Text, Uuid, text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class LabKind(StrEnum):
    combinational = "combinational"
    sequential = "sequential"


class Lab(Base):
    __tablename__ = "labs"
    __table_args__ = (
        CheckConstraint("kind IN ('combinational', 'sequential')", name="kind_allowed"),
        CheckConstraint("length(trim(title)) > 0", name="title_not_blank"),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    statement: Mapped[str] = mapped_column(Text, nullable=False)
    template: Mapped[str] = mapped_column(Text, nullable=False)
    interface_description: Mapped[str] = mapped_column(Text, nullable=False)
    kind: Mapped[str] = mapped_column(String(20), nullable=False)
    is_published: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=text("false")
    )
    is_demo: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=text("false")
    )


class LabVersion(Base):
    __tablename__ = "lab_versions"

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    lab_id: Mapped[UUID] = mapped_column(ForeignKey("labs.id"), index=True)
    content: Mapped[dict] = mapped_column(JSON)


class AuthoredLab(Base):
    __tablename__ = "authored_labs"

    lab_id: Mapped[UUID] = mapped_column(ForeignKey("labs.id"), primary_key=True)
    owner_id: Mapped[UUID] = mapped_column(ForeignKey("users.id"), index=True)
    draft_id: Mapped[UUID] = mapped_column(ForeignKey("lab_versions.id"))
    active_id: Mapped[UUID | None] = mapped_column(ForeignKey("lab_versions.id"))


class RunVersion(Base):
    __tablename__ = "run_lab_versions"

    run_id: Mapped[UUID] = mapped_column(ForeignKey("runs.id"), primary_key=True)
    version_id: Mapped[UUID] = mapped_column(ForeignKey("lab_versions.id"))
