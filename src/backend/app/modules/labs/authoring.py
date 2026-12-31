import json
import os
from pathlib import Path
from tempfile import NamedTemporaryFile
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from pydantic import BaseModel, ConfigDict, Field, StrictBool, StringConstraints, model_validator
from sqlalchemy import select

from app.integrations.fpga.delivery import require_directory
from app.modules.auth.router import Db, get_current_user, require_csrf
from app.modules.bookings import service as bookings
from app.modules.bookings.models import LabPolicy
from app.modules.bookings.schemas import Interval, Policy, Slot
from app.modules.bookings.service import lock_board
from app.modules.labs.models import AuthoredLab, Lab, LabKind, LabVersion
from app.modules.submissions.schemas import SubmissionCreate, SubmissionSummary
from app.modules.submissions.service import queue_solution
from app.modules.users.models import User, UserRole

INTERFACE = "student_top(clk, reset, din[9:0], dout[17:0])"
TEMPLATE = (
    "module student_top(input wire clk, reset, input wire [9:0] din, "
    "output wire [17:0] dout);\n    assign dout = 18'b0;\nendmodule\n"
)
Word = Annotated[str, Field(pattern=r"^0x[0-3][0-9a-f]{4}$")]


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Vector(StrictModel):
    is_public: StrictBool
    reset_before: StrictBool
    din: Annotated[str, Field(pattern=r"^0x[0-3][0-9a-f]{2}$")]
    steps: Annotated[int, Field(strict=True, ge=0, le=65535)]
    expected_dout: Word
    mask: Word = "0x3ffff"

    @model_validator(mode="after")
    def nonzero_mask(self):
        if int(self.mask, 16) == 0:
            raise ValueError("Mask must be nonzero")
        return self


class Content(StrictModel):
    title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
    description: Annotated[str, Field(max_length=4000)]
    statement: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=32000)
    ]
    template: Annotated[str, Field(min_length=1, max_length=65536)] = TEMPLATE
    interface_description: Annotated[str, Field(min_length=1, max_length=4000)] = INTERFACE
    kind: LabKind
    vectors: Annotated[list[Vector], Field(max_length=128)]

    @model_validator(mode="after")
    def validate_timing(self):
        if self.kind == LabKind.combinational and any(
            v.steps or v.reset_before for v in self.vectors
        ):
            raise ValueError("Combinational vectors cannot use steps or reset")
        return self


class Revision(StrictModel):
    draft_id: UUID


class Edit(Revision):
    content: Content


class Draft(Revision):
    lab_id: UUID
    active_id: UUID | None
    content: Content


def teacher(user: Annotated[User, Depends(get_current_user)]):
    if user.role != UserRole.teacher:
        raise HTTPException(403, "Teacher role required")
    return user


Teacher = Annotated[User, Depends(teacher)]
router = APIRouter(prefix="/teacher/labs", tags=["Lab authoring"])
write = [Depends(require_csrf)]


def owned(db, user, lab_id):
    row = db.get(AuthoredLab, lab_id)
    if row is None or row.owner_id != user.id:
        raise HTTPException(404, "Laboratory not found")
    return row


def current(db, user, lab_id, draft_id):
    lock_board(db)
    row = owned(db, user, lab_id)
    if row.draft_id != draft_id:
        raise HTTPException(409, "Draft has changed")
    return row


def draft(db, row):
    return Draft(
        lab_id=row.lab_id,
        draft_id=row.draft_id,
        active_id=row.active_id,
        content=db.get(LabVersion, row.draft_id).content,
    )


def save_version(db, lab_id, content):
    version = LabVersion(lab_id=lab_id, content=content.model_dump(mode="json"))
    db.add(version)
    db.flush()
    return version.id


def write_vectors(root: Path, version_id: UUID, vectors: list[Vector]):
    require_directory(root)
    path = root / f"lab-{version_id}.json"
    payload = json.dumps(
        [{"vector_index": i, **v.model_dump(exclude={"is_public"})} for i, v in enumerate(vectors)],
        separators=(",", ":"),
    ).encode()
    with NamedTemporaryFile(dir=root, delete=False) as temp:
        try:
            temp.write(payload)
            temp.flush()
            os.fchmod(temp.fileno(), 0o640)
            os.fsync(temp.fileno())
            try:
                os.link(temp.name, path)
            except FileExistsError:
                from app.integrations.fpga.delivery import read_regular_file

                if read_regular_file(path, 65536) != payload:
                    raise ValueError("Published file differs")
            fd = os.open(root, os.O_RDONLY | os.O_DIRECTORY)
            try:
                os.fsync(fd)
            finally:
                os.close(fd)
        finally:
            Path(temp.name).unlink(missing_ok=True)


@router.post("", status_code=201, response_model=Draft, dependencies=write)
def create(content: Content, user: Teacher, db: Db):
    lab = Lab(**content.model_dump(exclude={"vectors"}))
    db.add(lab)
    db.flush()
    row = AuthoredLab(lab_id=lab.id, owner_id=user.id, draft_id=save_version(db, lab.id, content))
    db.add(row)
    db.commit()
    return draft(db, row)


@router.get("", response_model=list[Draft])
def listing(
    user: Teacher,
    db: Db,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    offset: Annotated[int, Query(ge=0)] = 0,
):
    rows = db.scalars(
        select(AuthoredLab)
        .where(AuthoredLab.owner_id == user.id)
        .order_by(AuthoredLab.lab_id)
        .limit(limit)
        .offset(offset)
    )
    return [draft(db, row) for row in rows]


@router.get("/{lab_id}", response_model=Draft)
def get(lab_id: UUID, user: Teacher, db: Db):
    return draft(db, owned(db, user, lab_id))


@router.put("/{lab_id}", response_model=Draft, dependencies=write)
def edit(lab_id: UUID, edit: Edit, user: Teacher, db: Db):
    row = current(db, user, lab_id, edit.draft_id)
    previous = draft(db, row).content
    content = edit.content.model_copy(
        update={
            name: getattr(previous, name)
            for name in ("template", "interface_description")
            if name not in edit.content.model_fields_set
        }
    )
    if previous != content:
        row.draft_id = save_version(db, lab_id, content)
    db.commit()
    return draft(db, row)


def prepare_tests(root, version_id, vectors):
    if root is None:
        raise HTTPException(503, "Test catalog is not configured")
    try:
        write_vectors(root, version_id, vectors)
    except (OSError, ValueError) as exc:
        raise HTTPException(503, "Test catalog unavailable or inconsistent") from exc


def publish_draft(db, row, root):
    content = draft(db, row).content
    if sum(v.is_public for v in content.vectors) < 3:
        raise HTTPException(422, "At least three public vectors are required")
    prepare_tests(root, row.draft_id, content.vectors)
    lab = db.get(Lab, row.lab_id)
    for name in ("title", "statement", "description", "kind", "template", "interface_description"):
        setattr(lab, name, getattr(content, name))
    lab.is_published = True
    row.active_id = row.draft_id


@router.post("/{lab_id}/publish", response_model=Draft, dependencies=write)
def publish(lab_id: UUID, revision: Revision, user: Teacher, db: Db, request: Request):
    row = current(db, user, lab_id, revision.draft_id)
    publish_draft(db, row, request.app.state.settings.published_tests_dir)
    db.commit()
    return draft(db, row)


@router.post("/{lab_id}/unpublish", response_model=Draft, dependencies=write)
def unpublish(lab_id: UUID, revision: Revision, user: Teacher, db: Db):
    row = current(db, user, lab_id, revision.draft_id)
    db.get(Lab, lab_id).is_published = False
    row.active_id = None
    db.commit()
    return draft(db, row)


class Trial(SubmissionCreate):
    version_id: UUID


@router.post("/{lab_id}/trial-bookings", response_model=Slot, status_code=201, dependencies=write)
def trial_booking(lab_id: UUID, data: Interval, user: Teacher, db: Db):
    lock_board(db)
    owned(db, user, lab_id)
    rule = db.get(LabPolicy, lab_id) or Policy()
    return bookings.reserve_interval(db, user.id, lab_id, data, rule, bookings.now_utc())


@router.post(
    "/{lab_id}/trials", response_model=SubmissionSummary, status_code=201, dependencies=write
)
def trial(lab_id: UUID, data: Trial, user: Teacher, db: Db, request: Request, response: Response):
    lock_board(db)
    row = owned(db, user, lab_id)
    if data.version_id not in (row.draft_id, row.active_id):
        raise HTTPException(409, "Select the current draft or published version")
    version = db.get(LabVersion, data.version_id)
    if version is None or version.lab_id != lab_id:
        raise HTTPException(404, "Laboratory version not found")
    booking = bookings.active_booking(db, user.id, lab_id, bookings.now_utc())
    content = Content.model_validate(version.content)
    if not content.vectors:
        raise HTTPException(422, "At least one test vector is required")
    prepare_tests(request.app.state.settings.published_tests_dir, version.id, content.vectors)
    submission = queue_solution(db, booking, data, version, trial=True)
    response.headers["Location"] = f"/submissions/{submission.id}"
    return submission
