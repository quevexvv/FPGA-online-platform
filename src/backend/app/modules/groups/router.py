from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import AwareDatetime, BaseModel, ConfigDict
from sqlalchemy import and_, func, select

from app.modules.auth.router import Db, get_current_user, require_csrf
from app.modules.bookings.service import lock_board
from app.modules.groups.models import Assignment, Member, TeachingGroup
from app.modules.labs.authoring import Teacher
from app.modules.labs.models import Lab
from app.modules.runs.models import Run
from app.modules.runs.samples import After, PageSize, SamplePage, sample_page
from app.modules.runs.schemas import PublicLogs
from app.modules.runs.service import get_logs, get_run, utc
from app.modules.submissions.models import Submission
from app.modules.submissions.schemas import SubmissionHistoryPage
from app.modules.submissions.service import history
from app.modules.users.models import User

router = APIRouter(prefix="/teacher/groups", tags=["Teacher groups"])
write = [Depends(require_csrf)]
Limit = Annotated[int, Query(ge=1, le=100)]
Offset = Annotated[int, Query(ge=0)]


class Due(BaseModel):
    model_config = ConfigDict(extra="forbid")
    deadline: AwareDatetime | None = None


def group_info(group):
    return {"id": group.id, "name": group.name, "teacher_id": group.teacher_id}


def owned_group(db, user, group_id):
    group = db.get(TeachingGroup, group_id)
    if group is None or group.teacher_id != user.id:
        raise HTTPException(404, "Group not found")
    return group


@router.get("")
def groups(user: Teacher, db: Db, limit: Limit = 50, offset: Offset = 0):
    return [
        group_info(g)
        for g in db.scalars(
            select(TeachingGroup)
            .where(TeachingGroup.teacher_id == user.id)
            .order_by(TeachingGroup.name, TeachingGroup.id)
            .offset(offset)
            .limit(limit)
        )
    ]


@router.get("/{group_id}/students")
def students(group_id: UUID, user: Teacher, db: Db, limit: Limit = 50, offset: Offset = 0):
    owned_group(db, user, group_id)
    return [
        dict(row)
        for row in db.execute(
            select(User.id, User.full_name, User.avatar_url)
            .join(Member, Member.student_id == User.id)
            .where(Member.group_id == group_id)
            .order_by(User.full_name, User.id)
            .offset(offset)
            .limit(limit)
        ).mappings()
    ]


@router.get("/{group_id}/assignments")
def assignments(group_id: UUID, user: Teacher, db: Db):
    owned_group(db, user, group_id)
    return [
        dict(row)
        for row in db.execute(
            select(Lab.id.label("lab_id"), Lab.title, Assignment.deadline)
            .join(Assignment, Assignment.lab_id == Lab.id)
            .where(Assignment.group_id == group_id)
            .order_by(Lab.title, Lab.id)
        ).mappings()
    ]


@router.put("/{group_id}/assignments/{lab_id}", dependencies=write)
def assign(group_id: UUID, lab_id: UUID, data: Due, user: Teacher, db: Db):
    lock_board(db)
    owned_group(db, user, group_id)
    lab = db.get(Lab, lab_id)
    if lab is None or not lab.is_published:
        raise HTTPException(404, "Published laboratory not found")
    row = db.get(Assignment, (group_id, lab_id)) or Assignment(group_id=group_id, lab_id=lab_id)
    row.deadline = utc(data.deadline) if data.deadline else None
    db.add(row)
    db.commit()
    return {"lab_id": lab_id, "deadline": row.deadline and utc(row.deadline)}


def require_assignment(db, user, group_id, lab_id):
    owned_group(db, user, group_id)
    if not db.get(Assignment, (group_id, lab_id)):
        raise HTTPException(404, "Assignment not found")


@router.get("/{group_id}/assignments/{lab_id}/results")
def results(
    group_id: UUID, lab_id: UUID, user: Teacher, db: Db, limit: Limit = 50, offset: Offset = 0
):
    require_assignment(db, user, group_id, lab_id)
    query = (
        select(User.id, User.full_name, func.count(Submission.id), func.max(Submission.created_at))
        .join(Member, Member.student_id == User.id)
        .outerjoin(
            Submission,
            and_(
                Submission.user_id == User.id,
                Submission.lab_id == lab_id,
                Submission.is_trial.is_(False),
            ),
        )
        .where(Member.group_id == group_id)
        .group_by(User.id, User.full_name)
        .order_by(User.full_name, User.id)
        .offset(offset)
        .limit(limit)
    )
    page = db.execute(query).all()
    passed = set(
        db.scalars(
            select(Submission.user_id)
            .join(Run, Run.submission_id == Submission.id)
            .where(
                Submission.lab_id == lab_id,
                Submission.user_id.in_([item[0] for item in page]),
                Submission.is_trial.is_(False),
                Run.mode == "hardware",
                Run.result_snapshot["status"].as_string() == "passed",
                Run.result_snapshot["hardware_verified"].as_boolean().is_(True),
            )
            .distinct()
        )
    )
    rows = []
    for student_id, name, count, last in page:
        state = "passed" if student_id in passed else "in_progress" if count else "not_started"
        rows.append(
            {
                "student_id": student_id,
                "full_name": name,
                "attempts": count,
                "last_submitted_at": utc(last) if last else None,
                "status": state,
            }
        )
    return rows


@router.get("/{group_id}/assignments/{lab_id}/students/{student_id}/submissions")
def attempts(
    group_id: UUID,
    lab_id: UUID,
    student_id: UUID,
    user: Teacher,
    db: Db,
    limit: Limit = 50,
    offset: Offset = 0,
    include_total: bool = False,
):
    require_assignment(db, user, group_id, lab_id)
    if db.get(Member, (group_id, student_id)) is None:
        raise HTTPException(404, "Student not found")
    items = history(db, student_id, limit, offset, labs=[lab_id])
    if not include_total:
        return items
    total = db.scalar(
        select(func.count(Submission.id)).where(
            Submission.user_id == student_id,
            Submission.lab_id == lab_id,
            Submission.is_trial.is_(False),
        )
    )
    return SubmissionHistoryPage(items=items, total=total)


def scoped_submission(db, user, group_id, submission_id):
    owned_group(db, user, group_id)
    row = db.get(Submission, submission_id)
    if (
        row is None
        or row.is_trial
        or not db.get(Member, (group_id, row.user_id))
        or not db.get(Assignment, (group_id, row.lab_id))
    ):
        raise HTTPException(404, "Submission not found")
    return row


@router.get("/{group_id}/submissions/{submission_id}/run/samples", response_model=SamplePage)
def samples(
    group_id: UUID,
    submission_id: UUID,
    run_id: UUID,
    user: Teacher,
    db: Db,
    after: After = 0,
    limit: PageSize = 200,
):
    row = scoped_submission(db, user, group_id, submission_id)
    return sample_page(db, row.user_id, row.id, run_id, after, limit)


@router.get("/{group_id}/submissions/{submission_id}/logs", response_model=PublicLogs)
def logs(group_id: UUID, submission_id: UUID, user: Teacher, db: Db):
    row = scoped_submission(db, user, group_id, submission_id)
    return get_logs(db, row.user_id, row.id)


@router.get("/{group_id}/submissions/{submission_id}")
def report(group_id: UUID, submission_id: UUID, user: Teacher, db: Db):
    row = scoped_submission(db, user, group_id, submission_id)
    return {
        "id": row.id,
        "source_code": row.source_code,
        "language": row.language,
        "run": get_run(db, row.user_id, row.id),
    }


def require_student(db, user, group_id, student_id):
    owned_group(db, user, group_id)
    if db.get(Member, (group_id, student_id)) is None:
        raise HTTPException(404, "Student not found")


@router.get("/{group_id}/students/{student_id}/submissions", response_model=SubmissionHistoryPage)
def student_history(
    group_id: UUID, student_id: UUID, user: Teacher, db: Db, limit: Limit = 50, offset: Offset = 0
):
    require_student(db, user, group_id, student_id)
    assigned = select(Assignment.lab_id).where(Assignment.group_id == group_id)
    total = db.scalar(
        select(func.count(Submission.id)).where(
            Submission.user_id == student_id,
            Submission.lab_id.in_(assigned),
            Submission.is_trial.is_(False),
        )
    )
    items = history(db, student_id, limit, offset, labs=assigned)
    return SubmissionHistoryPage(items=items, total=total)


@router.get("/{group_id}/students/{student_id}/progress")
def student_progress(
    group_id: UUID, student_id: UUID, user: Teacher, db: Db, limit: Limit = 50, offset: Offset = 0
):
    require_student(db, user, group_id, student_id)
    query = (
        select(Lab.id, Lab.title, func.count(Submission.id), func.max(Submission.created_at))
        .join(Assignment, Assignment.lab_id == Lab.id)
        .outerjoin(
            Submission,
            and_(
                Submission.lab_id == Lab.id,
                Submission.user_id == student_id,
                Submission.is_trial.is_(False),
            ),
        )
        .where(Assignment.group_id == group_id)
        .group_by(Lab.id, Lab.title)
        .order_by(Lab.title, Lab.id)
        .offset(offset)
        .limit(limit)
    )
    page = db.execute(query).all()
    passed = set(
        db.scalars(
            select(Submission.lab_id)
            .join(Run, Run.submission_id == Submission.id)
            .where(
                Submission.user_id == student_id,
                Submission.lab_id.in_([lab_id for lab_id, *_ in page]),
                Submission.is_trial.is_(False),
                Run.mode == "hardware",
                Run.result_snapshot["status"].as_string() == "passed",
                Run.result_snapshot["hardware_verified"].as_boolean().is_(True),
            )
            .distinct()
        )
    )
    return [
        {
            "lab_id": lab_id,
            "title": title,
            "attempts": count,
            "last_submitted_at": utc(last) if last else None,
            "status": "passed" if lab_id in passed else "in_progress" if count else "not_started",
        }
        for lab_id, title, count, last in page
    ]


student_router = APIRouter(tags=["Assignments"])


@student_router.get("/me/assignments")
def my_assignments(
    user: Annotated[User, Depends(get_current_user)], db: Db, limit: Limit = 50, offset: Offset = 0
):
    rows = db.execute(
        select(Assignment.group_id, Lab.id.label("lab_id"), Lab.title, Assignment.deadline)
        .join(Lab, Lab.id == Assignment.lab_id)
        .join(Member, Member.group_id == Assignment.group_id)
        .where(Member.student_id == user.id, Lab.is_published.is_(True))
        .order_by(Lab.title, Lab.id, Assignment.group_id)
        .offset(offset)
        .limit(limit)
    )
    return [
        {**r, "deadline": utc(r["deadline"]) if r["deadline"] else None} for r in rows.mappings()
    ]
