import json
from uuid import UUID

import pytest
from booking_support import open_test_window
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.integrations.fpga.package import LabBindings, prepare_package
from app.main import create_app
from app.modules.bookings.demo import prepare_demo
from app.modules.runs.service import configure_public_vectors


@pytest.fixture
def school(tmp_path):
    root = tmp_path / "catalog"
    root.mkdir()
    app = create_app(
        Settings(database_url=f"sqlite:///{tmp_path}/school.db", published_tests_dir=root)
    )
    with TestClient(app) as http:
        with app.state.session_factory() as db, db.begin():
            _, accounts = prepare_demo(db)

        def login(role):
            email = f"fpga-demo-{role}@example.com"
            result = http.post(
                "/auth/login", json={"email": email, "password": dict(accounts)[email]}
            )
            return {"X-CSRF-Token": result.json()["csrf_token"]}

        yield http, login, root


def lesson():
    return {
        "title": "Lab",
        "description": "Test",
        "statement": "Implement the interface",
        "kind": "combinational",
        "vectors": [
            {
                "is_public": i < 3,
                "din": f"0x{i:03x}",
                "steps": 0,
                "reset_before": False,
                "expected_dout": f"0x{i:05x}",
            }
            for i in range(4)
        ],
    }


def test_publish_pin_revise_and_retry(school):
    http, login, root = school
    h = login("teacher")
    content = lesson()
    created = http.post("/teacher/labs", json=content, headers=h)
    assert created.status_code == 201, created.text
    lab_id = created.json()["lab_id"]
    url = f"/teacher/labs/{lab_id}"
    v1 = created.json()["draft_id"]
    assert http.get(f"/labs/{lab_id}").status_code == 404
    for _ in range(2):
        assert http.post(url + "/publish", json={"draft_id": v1}, headers=h).status_code == 200
    file = root / f"lab-{v1}.json"
    assert len(json.loads(file.read_bytes())) == 4
    assert "is_public" not in file.read_text()
    student = login("student")
    assert http.get(url).status_code == 403
    assert len(http.get(f"/labs/{lab_id}").json()["open_examples"]) == 3
    open_test_window(http, UUID(lab_id))
    submission = http.post(
        f"/labs/{lab_id}/submissions",
        headers=student,
        json={"source_code": "module student_top; endmodule"},
    ).json()["id"]
    run_id = UUID(http.get(f"/submissions/{submission}/run").json()["run_id"])
    h = login("teacher")
    content.update(kind="sequential", title="New")
    content["vectors"][0]["steps"] = 2
    edit = http.put(url, json={"draft_id": v1, "content": content}, headers=h).json()
    v2 = edit["draft_id"]
    assert http.post(url + "/publish", json={"draft_id": v1}, headers=h).status_code == 409
    other = root / f"lab-{v2}.json"
    other.write_text("collision")
    assert http.post(url + "/publish", json={"draft_id": v2}, headers=h).status_code == 503
    assert http.get(f"/labs/{lab_id}").json()["title"] == "Lab"
    other.unlink()
    assert http.post(url + "/publish", json={"draft_id": v2}, headers=h).status_code == 200
    with http.app.state.session_factory() as db:
        package = prepare_package(db, run_id, LabBindings(schema_version=1, labs={}))
        assert (package.manifest["kind"], package.manifest["test_set"]) == (
            "combinational",
            f"lab-{v1}",
        )
        with pytest.raises(ValueError):
            configure_public_vectors(db, run_id, [3])


@pytest.mark.parametrize("malformed", [False, True])
def test_dispatcher_registers_catalog_failure_before_hardware(
    school, tmp_path, monkeypatch, malformed
):
    from pathlib import Path

    from app.integrations.fpga.client import DispatcherClient
    from app.integrations.fpga.runner import advance_run

    http, login, root = school
    h = login("teacher")
    created = http.post("/teacher/labs", json=lesson(), headers=h).json()
    lab_id, revision = created["lab_id"], created["draft_id"]
    assert (
        http.post(
            f"/teacher/labs/{lab_id}/publish", json={"draft_id": revision}, headers=h
        ).status_code
        == 200
    )
    h = login("student")
    open_test_window(http, UUID(lab_id))
    attempt = http.post(
        f"/labs/{lab_id}/submissions",
        headers=h,
        json={"source_code": "module student_top; endmodule"},
    ).json()["id"]
    run = UUID(http.get(f"/submissions/{attempt}/run").json()["run_id"])
    file = root / f"lab-{revision}.json"
    if malformed:
        file.write_text("[]")
    else:
        file.unlink()
    jobs = tmp_path / "jobs"
    (jobs / "incoming").mkdir(parents=True)
    monkeypatch.setenv("PUBLISHED_TESTS_DIR", str(root))
    executable = Path(__file__).resolve().parents[2] / "fpga/bin/fpga-dispatch"
    client = DispatcherClient(executable, jobs, launch="manual")
    engine = http.app.state.session_factory.kw["bind"]
    assert advance_run(engine, client, LabBindings(schema_version=1, labs={}), run) == "finished"
    result = client.result(run, "hardware")
    assert result.status == "internal_error" and not result.hardware_verified
    assert result.error.code == ("test_set_invalid" if malformed else "test_set_unavailable")
    assert result.error.stage == "validating" and result.summary.executed == 0
    assert client.submit(run, "hardware").disposition == "existing"


def test_template_policy_and_publication_lifecycle(school):
    http, login, _ = school
    headers = login("teacher")
    content = lesson()
    content["template"] = "module student_top; /* edit me */ endmodule"
    content["interface_description"] = "clk, reset, din[9:0], dout[17:0]"
    draft = http.post("/teacher/labs", headers=headers, json=content).json()
    url = f"/teacher/labs/{draft['lab_id']}"
    lab = f"/labs/{draft['lab_id']}"
    assert http.get(lab + "/policy").json()["min_minutes"] == 5
    policy = {"min_minutes": 8, "max_minutes": 25, "deadline": "2020-01-01T04:00:00Z",
              "position": 0}
    assert http.put(lab + "/policy", headers=headers, json=policy).status_code == 200
    assert http.get(lab + "/policy").json() == policy
    rev = {"draft_id": draft["draft_id"]}
    assert http.post(url + "/publish", headers=headers, json=rev).status_code == 200
    detail = http.get(lab).json()
    assert detail["template"] == content["template"]
    assert detail["interface_description"] == content["interface_description"]
    assert detail["is_locked"] is False
    assert http.post(url + "/unpublish", headers=headers, json=rev).json()["active_id"] is None
    assert http.get(lab).status_code == 404
    assert http.post(url + "/publish", headers=headers, json=rev).status_code == 200
    login("student")
    assert http.get(lab + "/policy").status_code == 403
