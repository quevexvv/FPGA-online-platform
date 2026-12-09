import json
import shutil
from pathlib import Path
from uuid import UUID

import pytest
from booking_support import open_test_window
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.integrations.fpga.client import DispatcherClient
from app.integrations.fpga.package import LabBindings, prepare_package
from app.integrations.fpga.worker import queue_step
from app.main import create_app
from app.modules.auth.repository import find_user
from app.modules.labs.course import LAB2_ID, install_lab2


def test_course_lab2_from_catalog_to_dispatch(tmp_path, monkeypatch):
    catalog = tmp_path / "catalog"
    catalog.mkdir()
    settings = Settings(database_url=f"sqlite:///{tmp_path}/school.db", published_tests_dir=catalog)
    fpga = Path(__file__).resolve().parents[2] / "fpga"
    example = fpga / "examples/lab2"
    source = (example / "student_top.v").read_text()
    with TestClient(create_app(settings)) as http:
        teacher_id = None
        for role in ("teacher", "student"):
            email = f"{role}@example.com"
            credentials = {"email": email, "password": "course-example-password"}
            assert (
                http.post("/auth/register", json={**credentials, "full_name": role}).status_code
                == 201
            )
            if role == "teacher":
                with http.app.state.session_factory() as db, db.begin():
                    teacher = find_user(db, email)
                    teacher.role = "teacher"
                    teacher_id = teacher.id
            else:
                token = http.post("/auth/login", json=credentials).json()["csrf_token"]
        with http.app.state.session_factory() as db, db.begin():
            assert install_lab2(db, teacher_id, catalog)
        with http.app.state.session_factory() as db, db.begin():
            assert not install_lab2(db, teacher_id, catalog)
        url = f"/labs/{LAB2_ID}"
        lab = http.get(url).json()
        assert lab["kind"] == "sequential" and lab["position"] == 2
        assert lab["template"] != source
        reference = json.loads((example / "lab2_running_led.json").read_text())
        for vector in reference:
            vector.pop("description")
        assert lab["open_examples"] == reference
        assert json.loads(next(catalog.glob("*.json")).read_text()) == reference

        open_test_window(http, LAB2_ID)
        response = http.post(
            url + "/submissions", json={"source_code": source}, headers={"X-CSRF-Token": token}
        )
        assert response.status_code == 201
        run = UUID(http.get(f"/submissions/{response.json()['id']}/run").json()["run_id"])
        bindings = LabBindings(schema_version=1, labs={})
        with http.app.state.session_factory() as db:
            package = prepare_package(db, run, bindings)
        assert package.source == source.encode()
        assert (catalog / (package.manifest["test_set"] + ".json")).is_file()
        if not (shutil.which("iverilog") and shutil.which("jq")):
            pytest.skip("FPGA dispatcher integration requires jq and Icarus Verilog")
        jobs = tmp_path / "jobs"
        (jobs / "incoming").mkdir(parents=True)
        monkeypatch.setenv("PUBLISHED_TESTS_DIR", str(catalog))
        client = DispatcherClient(fpga / "bin/fpga-dispatch", jobs, launch="manual")
        engine = http.app.state.session_factory.kw["bind"]
        assert queue_step(engine, client, bindings) == (run, "running")
        ready = jobs / "runs" / str(run)
        assert (ready / "input/src/student_top.v").read_text() == source
        assert json.loads((ready / "work/test-set.json").read_text()) == reference
