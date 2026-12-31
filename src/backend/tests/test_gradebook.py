from uuid import uuid4

from booking_support import open_test_window
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app
from app.modules.auth.repository import find_user
from app.modules.bookings.demo import LABS, prepare_demo
from app.modules.groups.roster import Roster, save_roster


def test_trusted_roster_and_teacher_report(tmp_path):
    app = create_app(Settings(database_url=f"sqlite:///{tmp_path}/db"))
    with TestClient(app, base_url="http://localhost", client=("127.0.0.1", 1254)) as http:
        with app.state.session_factory() as db, db.begin():
            _, credentials = prepare_demo(db)
            accounts = dict(credentials)
            teacher = find_user(db, "fpga-demo-teacher@example.com")
            student = find_user(db, "fpga-demo-student@example.com")
            t, s = teacher.id, student.id

        def login(role):
            email = f"fpga-demo-{role}@example.com"
            return {
                "X-CSRF-Token": http.post(
                    "/auth/login", json={"email": email, "password": accounts[email]}
                ).json()["csrf_token"]
            }

        h = login("teacher")
        group_id = uuid4()
        roster = {"name": "8К51Т13", "teacher_id": str(t), "student_ids": [str(s)]}
        with app.state.session_factory() as db, db.begin():
            save_roster(db, group_id, Roster(**roster))
        lab = LABS[0][0]
        group = f"/teacher/groups/{group_id}"
        path = group + f"/assignments/{lab}"
        due = {"deadline": "2020-01-01T00:00:00Z"}
        assert http.put(path, json=due, headers=h).status_code == 200
        assert http.get(path + "/results").json()[0]["status"] == "not_started"
        summary = group + f"/students/{s}/progress"
        assert http.get(summary).json()[0]["status"] == "not_started"
        assert http.get(group + f"/students/{uuid4()}/progress").status_code == 404
        hs = login("student")
        assert http.get(summary).status_code == 403
        assert http.get(path + "/results").status_code == 403
        assert http.get("/me/assignments").json()[0]["lab_id"] == str(lab)
        assert http.get(f"/labs/{lab}").json()["deadline"].startswith("2020")
        open_test_window(http, lab)
        attempt = http.post(
            f"/labs/{lab}/submissions",
            json={"source_code": "module student_top; endmodule"},
            headers=hs,
        ).json()["id"]
        h = login("teacher")
        assert http.get(path + "/results").json()[0]["attempts"] == 1
        attempts = path + f"/students/{s}/submissions"
        assert http.get(attempts).json()[0]["id"] == attempt
        page = http.get(attempts + "?include_total=true").json()
        assert page["total"] == 1
        item = page["items"][0]
        assert item["run_state"] == "queued" and item["language"] == "verilog"
        assert not item["hardware_verified"] and not item["is_trial"]
        assert http.get(attempts + "?include_total=true&offset=2").json() == {
            "items": [], "total": 1
        }
        assert http.get(group + "/students").json()[0]["avatar_url"] is None
        assert http.get(group + f"/submissions/{attempt}").json()["run"]["state"] == "queued"
        report = group + f"/submissions/{attempt}"
        result = http.get(summary).json()[0]
        assert result["lab_id"] == str(lab) and result["attempts"] == 1
        assert result["status"] == "in_progress"
        history_url = group + f"/students/{s}/submissions"
        page = http.get(history_url).json()
        assert page["total"] == 1 and page["items"][0]["id"] == attempt
        assert http.get(history_url + "?offset=1").json() == {"items": [], "total": 1}
        logs = http.get(report + "/logs").json()
        assert logs["run_id"] == http.get(report).json()["run"]["run_id"]
        assert {"build", "program", "error"} <= logs.keys()
        foreign = group.replace(str(group_id), str(uuid4()))
        assert http.get(foreign + f"/submissions/{attempt}/logs").status_code == 404
        roster["student_ids"] = []
        with app.state.session_factory() as db, db.begin():
            save_roster(db, group_id, Roster(**roster))
        assert http.get(group + f"/submissions/{attempt}").status_code == 404
        assert http.get(report + "/logs").status_code == 404
        assert http.get(summary).status_code == 404
        peer = {"email": "peer@example.com", "password": "university-example-password"}
        http.post("/auth/register", json={**peer, "full_name": "Другой преподаватель"})
        with app.state.session_factory() as db, db.begin():
            find_user(db, peer["email"]).role = "teacher"
            save_roster(db, group_id, Roster(**{**roster, "student_ids": [s]}))
        assert http.post("/auth/login", json=peer).status_code == 200
        assert http.get(summary).status_code == 404
        assert http.get(report).status_code == 404
        assert http.get(report + "/logs").status_code == 404
        assert http.get(history_url).status_code == 404
