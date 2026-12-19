"""Load an operator-provided group roster from a local JSON file."""

import argparse
from pathlib import Path
from typing import Annotated
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StringConstraints
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.db.session import create_database_engine
from app.modules.bookings.service import lock_board
from app.modules.groups.models import Member, TeachingGroup
from app.modules.users.models import User


class Roster(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]
    teacher_id: UUID
    student_ids: list[UUID] = Field(max_length=500)


def save_roster(db, group_id: UUID, data: Roster):
    lock_board(db)
    teacher = db.get(User, data.teacher_id)
    if teacher is None or teacher.role != "teacher" or not teacher.is_active:
        raise ValueError("Active teacher required")
    members = set(data.student_ids)
    found = set(
        db.scalars(
            select(User.id).where(
                User.id.in_(members), User.is_active.is_(True), User.role == "student"
            )
        )
    )
    if found != members:
        raise ValueError("Active students required")
    group = db.get(TeachingGroup, group_id) or TeachingGroup(id=group_id)
    group.teacher_id, group.name = teacher.id, data.name
    db.add(group)
    db.flush()
    db.execute(delete(Member).where(Member.group_id == group_id))
    db.add_all(Member(group_id=group_id, student_id=member) for member in members)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--group-id", required=True, type=UUID)
    parser.add_argument("file", type=Path)
    args = parser.parse_args()
    roster = Roster.model_validate_json(args.file.read_bytes())
    engine = create_database_engine(get_settings())
    try:
        with Session(engine) as db, db.begin():
            save_roster(db, args.group_id, roster)
    finally:
        engine.dispose()


if __name__ == "__main__":
    main()
