import json
import shutil
from types import SimpleNamespace
from uuid import UUID, uuid4

import pytest
from booking_support import open_test_window
from fastapi.testclient import TestClient
from sqlalchemy import select
from test_fpga_client_runner import FakeDispatcher, finished

from app.core.config import Settings
from app.integrations.fpga.package import LabBindings
from app.integrations.fpga.runner import sync_run
from app.integrations.fpga.samples import wait_for_samples
from app.integrations.fpga.worker import cleanup_step, queue_step
from app.main import create_app
from app.modules.auth.repository import find_user
from app.modules.groups.roster import Roster, save_roster
from app.modules.labs.course import LAB2_ID, install_lab2
from app.modules.labs.models import LabVersion, RunVersion
from app.modules.runs.models import Run, RunSample


@pytest.fixture
def trace(tmp_path):
    catalog = tmp_path / "catalog"
    catalog.mkdir()
    jobs = tmp_path / "jobs"
    (jobs / "incoming").mkdir(parents=True)
    settings = Settings(database_url=f"sqlite:///{tmp_path}/trace.db", published_tests_dir=catalog)
    with TestClient(create_app(settings)) as http:
        factory = http.app.state.session_factory
        users = {}

        def login(name):
            credentials = {"email": f"{name}@example.com", "password": "trace-example-password"}
            token = http.post("/auth/login", json=credentials).json()["csrf_token"]
            return {"X-CSRF-Token": token}

        for name in ("teacher", "student", "other"):
            account = {
                "email": f"{name}@example.com",
                "password": "trace-example-password",
                "full_name": name,
            }
            users[name] = UUID(http.post("/auth/register", json=account).json()["id"])
        group = uuid4()
        with factory() as db, db.begin():
            find_user(db, "teacher@example.com").role = "teacher"
            install_lab2(db, users["teacher"], catalog)
            for name, group_id in [("student", group), ("other", uuid4())]:
                save_roster(
                    db,
                    group_id,
                    Roster(name=name, teacher_id=users["teacher"], student_ids=[users[name]]),
                )
        prefix = f"/teacher/groups/{group}"
        assert (
            http.put(
                f"{prefix}/assignments/{LAB2_ID}", json={}, headers=login("teacher")
            ).status_code
            == 200
        )
        headers = login("student")
        assert not http.get(f"/labs/{LAB2_ID}").json()["is_locked"]
        open_test_window(http, LAB2_ID)
        response = http.post(
            f"/labs/{LAB2_ID}/submissions",
            headers=headers,
            json={"source_code": "module student_top; endmodule"},
        )
        url = response.headers["location"] + "/run"
        run_id = UUID(http.get(url).json()["run_id"])
        engine = factory.kw["bind"]
        client = FakeDispatcher(jobs, run_id)
        bindings = LabBindings(schema_version=1, labs={})
        assert queue_step(engine, client, bindings) == (run_id, "running")
        directory = jobs / "runs" / str(run_id) / "output" / "samples"
        directory.mkdir(parents=True)

        def write(seq, **changes):
            index, step = [(0, 0), (1, 1), (1, 2), (1, 3), (2, 1)][seq - 1]
            data = {
                "run_id": str(run_id),
                "seq": seq,
                "vector_index": index,
                "step": step,
                "elapsed_us": None if seq == 1 else 100 * seq,
                "din": "0x001" if index == 2 else "0x000",
                "dout": "0x00000",
                **changes,
            }
            (directory / f"{seq}.json").write_text(json.dumps(data))

        yield SimpleNamespace(
            http=http,
            url=url + f"/samples?run_id={run_id}",
            group=prefix,
            factory=factory,
            engine=engine,
            client=client,
            run_id=run_id,
            write=write,
            directory=directory,
            login=login,
            users=users,
            group_id=group,
        )


def test_live_gap_resume_and_replay_after_cleanup(trace):
    t = trace
    empty = t.http.get(t.url).json()
    assert not empty["finished"] and not empty["complete"] and empty["next_after"] == 0
    assert t.http.get(t.url + "&after=-1").status_code == 422
    assert t.http.get(t.url + "&limit=201").status_code == 422
    assert t.http.get(t.url.replace(str(t.run_id), str(uuid4()))).status_code == 404
    t.write(1)
    t.write(3)
    wait_for_samples(t.engine, t.client.jobs_root, t.run_id, 0.02)
    assert t.http.get(t.url).json()["next_after"] == 1
    t.write(2)
    sync_run(t.engine, t.client, t.run_id)
    sync_run(t.engine, t.client, t.run_id)
    page = t.http.get(t.url + "&after=1&limit=1").json()
    assert [s["seq"] for s in page["items"]] == [2]
    assert page["has_more"] and page["next_after"] == 2
    assert not page["complete"] and not page["incomplete"]
    t.write(4)
    t.write(5)
    t.client.snapshot, t.client.report = finished(t.run_id)
    assert sync_run(t.engine, t.client, t.run_id) == "finished"

    def cleanup(run_id):
        with t.factory() as db:
            assert len(db.scalars(select(RunSample)).all()) == 5
        shutil.rmtree(t.directory.parent.parent)

    t.client.cleanup = cleanup
    cleanup_step(t.engine, t.client)
    result = t.http.get(t.url)
    assert result.headers["cache-control"] == "no-store"
    replay = result.json()
    assert replay["finished"] and replay["complete"] and not replay["incomplete"]
    assert [s["seq"] for s in replay["items"]] == [1, 2, 3, 4, 5]
    assert replay["items"][0]["elapsed_us"] is None
    assert replay["items"][4]["dout"] == "0x00000"
    assert t.http.get(t.url + "&after=5").json()["items"] == []
    t.login("other")
    assert t.http.get(t.url).status_code == 404
    assert t.http.get(t.group + t.url).status_code == 403
    t.login("teacher")
    assert t.http.get(t.url).status_code == 404
    assert t.http.get(t.group + t.url).json() == replay
    with t.factory() as db, db.begin():
        save_roster(db, t.group_id, Roster(name="A", teacher_id=t.users["teacher"], student_ids=[]))
    assert t.http.get(t.group + t.url).status_code == 404


def test_bad_files_mark_a_gap_without_changing_grading(trace):
    t = trace
    t.write(1)
    t.write(2, run_id=str(uuid4()))
    t.write(3, vector_index=3)
    (t.directory / "4.json").symlink_to(t.directory / "1.json")
    t.write(5)
    t.client.snapshot, t.client.report = finished(t.run_id)
    sync_run(t.engine, t.client, t.run_id)
    page = t.http.get(t.url).json()
    assert page["finished"] and page["incomplete"] and not page["complete"]
    assert [s["seq"] for s in page["items"]] == [1, 5]
    assert t.http.get(t.url.split("/samples")[0]).json()["result_status"] == "passed"


@pytest.mark.parametrize("visibility", ["pinned", "run"])
def test_closed_vectors_cannot_be_exposed_by_dispatcher(trace, visibility):
    t = trace
    with t.factory() as db, db.begin():
        if visibility == "run":
            db.get(Run, t.run_id).public_vector_indices = [0, 2]
        else:
            version = db.get(LabVersion, db.get(RunVersion, t.run_id).version_id)
            vectors = [dict(v) for v in version.content["vectors"]]
            vectors[1]["is_public"] = False
            version.content = {**version.content, "vectors": vectors}
    for seq in range(1, 6):
        t.write(seq)
    sync_run(t.engine, t.client, t.run_id)
    assert t.http.get(t.url).json()["items"] == []
    with t.factory() as db:
        assert db.scalar(select(RunSample)) is None
