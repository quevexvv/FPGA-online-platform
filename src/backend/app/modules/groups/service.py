from sqlalchemy import func, select

from app.modules.groups.models import Assignment, Member


def assigned_deadlines(db, user_id):
    return dict(
        db.execute(
            select(Assignment.lab_id, func.min(Assignment.deadline))
            .join(Member, Member.group_id == Assignment.group_id)
            .where(Member.student_id == user_id)
            .group_by(Assignment.lab_id)
        ).all()
    )
