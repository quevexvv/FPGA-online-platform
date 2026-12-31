from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Response
from fastapi.responses import PlainTextResponse
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.modules.auth.router import get_current_user, require_csrf
from app.modules.runs.samples import After, PageSize, SamplePage, sample_page
from app.modules.runs.schemas import PublicLogs, RunPublic
from app.modules.runs.service import get_logs, get_run
from app.modules.submissions import service
from app.modules.submissions.models import Submission
from app.modules.submissions.schemas import (
    SubmissionCreate,
    SubmissionDetail,
    SubmissionHistoryItem,
    SubmissionHistoryPage,
    SubmissionSummary,
)
from app.modules.users.models import User

router = APIRouter(
    tags=["Submissions"],
    responses={401: {"description": "Valid login session required"}},
)
Db = Annotated[Session, Depends(get_db)]
CurrentUser = Annotated[User, Depends(get_current_user)]


@router.get("/submissions", response_model=list[SubmissionHistoryItem] | SubmissionHistoryPage)
def history(
    user: CurrentUser,
    db: Db,
    include_total: bool = False,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    offset: Annotated[int, Query(ge=0)] = 0,
):
    items = service.history(db, user.id, limit, offset)
    if include_total:
        total = db.scalar(select(func.count(Submission.id)).where(Submission.user_id == user.id))
        return SubmissionHistoryPage(items=items, total=total)
    return items


@router.get(
    "/submissions/{submission_id}/run",
    response_model=RunPublic,
    responses={404: {"description": "Submission missing or owned by another user"}},
)
def submission_run(submission_id: UUID, user: CurrentUser, db: Db):
    return get_run(db, user.id, submission_id)


@router.post(
    "/labs/{lab_id}/submissions",
    response_model=SubmissionSummary,
    status_code=201,
    dependencies=[Depends(require_csrf)],
    responses={
        403: {"description": "Student role, allowed Origin and valid CSRF token required"},
        404: {"description": "Laboratory missing or unpublished"},
    },
)
def submit(lab_id: UUID, data: SubmissionCreate, user: CurrentUser, db: Db, response: Response):
    submission = service.submit(db, user, lab_id, data)
    response.headers["Location"] = f"/submissions/{submission.id}"
    return submission


@router.get("/labs/{lab_id}/submissions", response_model=list[SubmissionSummary])
def list_submissions(
    lab_id: UUID,
    user: CurrentUser,
    db: Db,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    offset: Annotated[int, Query(ge=0)] = 0,
):
    return service.list_submissions(db, user.id, lab_id, limit, offset)


@router.get(
    "/submissions/{submission_id}",
    response_model=SubmissionDetail,
    responses={404: {"description": "Submission missing or owned by another user"}},
)
def get_submission(submission_id: UUID, user: CurrentUser, db: Db):
    return service.get_submission(db, user.id, submission_id)


@router.get(
    "/submissions/{submission_id}/source",
    response_class=PlainTextResponse,
    responses={404: {"description": "Submission missing or owned by another user"}},
)
def download_source(submission_id: UUID, user: CurrentUser, db: Db):
    submission = service.get_submission(db, user.id, submission_id)
    extension = "sv" if submission.language == "systemverilog" else "v"
    return PlainTextResponse(
        submission.source_code,
        headers={
            "Content-Disposition": f'attachment; filename="submission-{submission.id}.{extension}"',
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.get("/submissions/{submission_id}/logs", response_model=PublicLogs)
def logs(submission_id: UUID, user: CurrentUser, db: Db):
    return get_logs(db, user.id, submission_id)


@router.get("/submissions/{submission_id}/run/samples", response_model=SamplePage)
def samples(
    submission_id: UUID,
    run_id: UUID,
    user: CurrentUser,
    db: Db,
    after: After = 0,
    limit: PageSize = 200,
):
    return sample_page(db, user.id, submission_id, run_id, after, limit)
