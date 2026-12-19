from collections.abc import Sequence
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import Row, Select, select
from sqlalchemy.orm import Session

from app.modules.bookings.models import RunBooking
from app.modules.bookings.service import for_submission
from app.modules.labs.models import AuthoredLab, Lab, LabVersion, RunVersion
from app.modules.runs.models import Run
from app.modules.runs.service import enqueue, public_run
from app.modules.submissions import repository
from app.modules.submissions.models import Submission
from app.modules.submissions.schemas import SubmissionCreate, SubmissionHistoryItem
from app.modules.users.models import User, UserRole


def submit(db: Session, user: User, lab_id: UUID, data: SubmissionCreate) -> Submission:
    if user.role != UserRole.student:
        raise HTTPException(status_code=403, detail="Only students can submit solutions")
    booking = for_submission(db, user.id, lab_id)
    authored = db.get(AuthoredLab, lab_id)
    version = db.get(LabVersion, authored.active_id) if authored else None
    return queue_solution(db, booking, data, version, trial=False)


def queue_solution(db, booking, data: SubmissionCreate, version: LabVersion | None, *, trial: bool):
    submission = repository.create(
        db, booking.user_id, booking.lab_id, data.source_code, data.language
    )
    submission.is_trial = trial
    indices = ()
    if version:
        indices = tuple(i for i, v in enumerate(version.content["vectors"]) if v["is_public"])
    run = enqueue(db, submission.id, public_vector_indices=indices)
    if version:
        db.add(RunVersion(run_id=run.id, version_id=version.id))
    db.add(RunBooking(run_id=run.id, booking_id=booking.id))
    db.commit()
    return submission


def list_submissions(
    db: Session, user_id: UUID, lab_id: UUID, limit: int, offset: int
) -> Sequence[Row]:
    return repository.list_owned(db, user_id, lab_id, limit, offset)


def get_submission(db: Session, user_id: UUID, submission_id: UUID) -> Submission:
    submission = repository.find_owned(db, user_id, submission_id)
    if submission is None:
        raise HTTPException(status_code=404, detail="Submission not found")
    return submission


def history(
    db: Session, user_id: UUID, limit: int, offset: int, *, labs: Select | list[UUID] | None = None
) -> list[SubmissionHistoryItem]:
    latest = (
        select(Run.id)
        .where(Run.submission_id == Submission.id)
        .order_by(Run.created_at.desc(), Run.id.desc())
        .limit(1)
        .correlate(Submission)
        .scalar_subquery()
    )
    query = (
        select(
            Submission.id,
            Submission.lab_id,
            Submission.created_at,
            Submission.language,
            Submission.is_trial,
            Lab.title,
            Run,
        )
        .join(Lab, Lab.id == Submission.lab_id)
        .outerjoin(Run, Run.id == latest)
        .where(Submission.user_id == user_id)
    )
    if labs is not None:
        query = query.where(Submission.lab_id.in_(labs), Submission.is_trial.is_(False))
    rows = db.execute(
        query.order_by(Submission.created_at.desc(), Submission.id.desc())
        .limit(limit)
        .offset(offset)
    )
    items = []
    for submission_id, lab_id, created_at, language, is_trial, title, run in rows:
        status = public_run(submission_id, run)
        items.append(
            SubmissionHistoryItem(
                id=submission_id,
                lab_id=lab_id,
                lab_title=title,
                language=language,
                is_trial=is_trial,
                run_id=status.run_id,
                hardware_verified=status.hardware_verified,
                error_code=status.error.code if status.error else None,
                created_at=created_at,
                run_state=status.state,
                result_status=status.result_status,
                elapsed_seconds=status.elapsed_seconds,
                open_passed=sum(test.match for test in status.tests) if status.summary else None,
                open_total=len(status.tests) if status.summary else None,
                total_passed=status.summary.passed if status.summary else None,
                total_tests=status.summary.planned if status.summary else None,
            )
        )
    return items
