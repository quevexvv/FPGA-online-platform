"""Public Lab 2 trace. The three graded vectors produce five measurements."""

from typing import Annotated
from uuid import UUID

from fastapi import HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.labs.course import LAB2
from app.modules.labs.models import LabVersion, RunVersion
from app.modules.runs.models import Run, RunSample
from app.modules.runs.schemas import ContractModel, Count
from app.modules.submissions.models import Submission

After = Annotated[int, Query(ge=0, le=2**63 - 1)]
PageSize = Annotated[int, Query(ge=1, le=200)]
STEPS = tuple(
    (index, step, vector.din)
    for index, vector in enumerate(LAB2.vectors)
    for step in (range(1, vector.steps + 1) if vector.steps else [0])
)
PREFIX = [v.model_dump(mode="json") for v in LAB2.vectors]


class Sample(ContractModel):
    run_id: UUID
    seq: Annotated[int, Field(strict=True, ge=1, le=len(STEPS))]
    vector_index: Count
    step: Count
    elapsed_us: Annotated[int, Field(strict=True, ge=0, le=2**63 - 1)] | None
    din: Annotated[str, Field(strict=True, pattern=r"^0x[0-3][0-9a-f]{2}$")]
    dout: Annotated[str, Field(strict=True, pattern=r"^0x[0-3][0-9a-f]{4}$")]

    def matches(self, run_id, seq):
        return (
            self.run_id == run_id
            and self.seq == seq
            and (self.vector_index, self.step, self.din) == STEPS[seq - 1]
        )


class SamplePage(BaseModel):
    run_id: UUID
    items: list[Sample]
    next_after: int
    has_more: bool
    finished: bool
    complete: bool
    incomplete: bool


def supports_samples(db: Session, run: Run) -> bool:
    # A hidden earlier step can affect all subsequent states in a sequential circuit.
    if not set(range(len(PREFIX))).issubset(run.public_vector_indices):
        return False
    version = db.scalar(
        select(LabVersion)
        .join(RunVersion, RunVersion.version_id == LabVersion.id)
        .join(Submission, Submission.lab_id == LabVersion.lab_id)
        .where(RunVersion.run_id == run.id, Submission.id == run.submission_id)
    )
    return bool(
        version
        and version.content["kind"] == "sequential"
        and version.content["vectors"][: len(PREFIX)] == PREFIX
    )


def sample_page(db: Session, owner_id, submission_id, run_id, after, limit) -> SamplePage:
    run = db.scalar(
        select(Run)
        .join(Submission, Submission.id == Run.submission_id)
        .where(Run.id == run_id, Submission.id == submission_id, Submission.user_id == owner_id)
    )
    if run is None:
        raise HTTPException(404, "Run not found")
    finished = run.result_snapshot is not None or run.withdrawn_at is not None
    supported = supports_samples(db, run)
    items = []
    if supported:
        rows = db.scalars(
            select(RunSample).where(RunSample.run_id == run.id).order_by(RunSample.seq)
        )
        for row in rows:
            # During capture never advance the cursor past a temporarily missing file.
            if not finished and row.seq != len(items) + 1:
                break
            sample = Sample.model_validate(row.payload)
            if sample.matches(run.id, row.seq):
                items.append(sample)
    complete = finished and len(items) == len(STEPS)
    remaining = [item for item in items if item.seq > after]
    page = remaining[:limit]
    return SamplePage(
        run_id=run.id,
        items=page,
        next_after=page[-1].seq if page else after,
        has_more=len(remaining) > limit,
        finished=finished,
        complete=complete,
        incomplete=finished and supported and not complete,
    )
