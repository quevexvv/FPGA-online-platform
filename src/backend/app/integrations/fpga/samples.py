"""Import atomically published 1.json ... 5.json from a single executor run."""

import errno
import logging
import os
import stat
import time
from contextlib import ExitStack, contextmanager

from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.modules.runs.models import Run, RunSample
from app.modules.runs.samples import STEPS, Sample, supports_samples

logger = logging.getLogger(__name__)
MAX_BYTES = 2048
SAMPLE_INTERVAL = 0.1


@contextmanager
def sample_directory(root, run_id):
    with ExitStack() as stack:
        parent = None
        for part in (root, "runs", str(run_id), "output", "samples"):
            parent = os.open(part, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=parent)
            stack.callback(os.close, parent)
        yield parent


def read_sample(directory, run_id, seq):
    flags = os.O_RDONLY | os.O_NONBLOCK | os.O_NOFOLLOW
    fd = os.open(f"{seq}.json", flags, dir_fd=directory)
    with os.fdopen(fd, "rb") as stream:
        info = os.fstat(fd)
        if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1:
            raise ValueError("Unsafe sample file")
        data = stream.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise ValueError("Oversized sample")
    sample = Sample.model_validate_json(data)
    if not sample.matches(run_id, seq):
        raise ValueError("Sample identity or step mismatch")
    return sample


def import_samples(db, root, run):
    if not supports_samples(db, run):
        return
    existing = set(db.scalars(select(RunSample.seq).where(RunSample.run_id == run.id)))
    if len(existing) == len(STEPS):
        return
    try:
        with sample_directory(root, run.id) as directory:
            for seq in range(1, len(STEPS) + 1):
                if seq in existing:
                    continue
                try:
                    sample = read_sample(directory, run.id, seq)
                except FileNotFoundError:
                    continue
                except ValueError:
                    logger.warning("Rejected sample %s for run %s", seq, run.id)
                    continue
                except OSError as exc:
                    if exc.errno not in (errno.ELOOP, errno.ENXIO, errno.ENOTDIR):
                        raise
                    continue
                db.add(RunSample(run_id=run.id, seq=seq, payload=sample.model_dump(mode="json")))
    except (FileNotFoundError, NotADirectoryError):
        return


def capture(db, root, run_id, *, before_cleanup=False):
    run = db.get(Run, run_id, with_for_update=True)
    if run is None or (run.result_snapshot is not None and not before_cleanup):
        return
    try:
        import_samples(db, root, run)
    except OSError:
        if before_cleanup:
            raise
        # The outbox retries I/O before deleting files. Grading remains independent.
        logger.warning("Sample read pending for run %s", run_id)


def wait_for_samples(engine, root, run_id, duration):
    deadline = time.monotonic() + duration
    path = root / "runs" / str(run_id) / "output" / "samples"
    last_change = None
    while (remaining := deadline - time.monotonic()) > 0:
        time.sleep(min(SAMPLE_INTERVAL, remaining))
        try:
            changed = path.lstat().st_mtime_ns
            if changed != last_change:
                with Session(engine) as db, db.begin():
                    capture(db, root, run_id)
                last_change = changed
        except FileNotFoundError:
            continue
        except (OSError, SQLAlchemyError) as exc:
            logger.warning("Live samples deferred for %s: %s", run_id, type(exc).__name__)
            return
