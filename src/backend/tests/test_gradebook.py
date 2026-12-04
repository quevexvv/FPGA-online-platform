from uuid import uuid4

from booking_support import open_test_window
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.modules.admin.local import create_local_app
from app.modules.auth.repository import find_user
from app.modules.bookings.demo import LABS, prepare_demo


def test_trusted_roster_and_teacher_report(tmp_path):
    app = create_local_app(Settings(database_url=f"sqlite:///{tmp_path}/db"))
    with TestClient(app, base_url="http://localhost", client=("127.0.0.1", 1254)) as http:
        with app.state.session_factory() as db, db.begin():
            _, credentials = prepare_demo(db)
            accounts = dict(credentials)
            teacher = find_user(db, "fpga-demo-teacher@example.com")
            student = find_user(db, "fpga-demo-student@example.com")
            teacher.local_admin = True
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
        assert http.put(f"/admin/groups/{group_id}", json=roster, headers=h).status_code == 200
        lab = LABS[0][0]
        group = f"/teacher/groups/{group_id}"
        path = group + f"/assignments/{lab}"
        due = {"deadline": "2090-01-01T00:00:00Z"}
        assert http.put(path, json=due, headers=h).status_code == 200
        assert http.get(path + "/results").json()[0]["status"] == "not_started"
        hs = login("student")
        assert http.get(path + "/results").status_code == 403
        assert http.get("/me/assignments").json()[0]["lab_id"] == str(lab)
        assert http.get(f"/labs/{lab}").json()["deadline"].startswith("2090")
        open_test_window(http, lab)
        attempt = http.post(
            f"/labs/{lab}/submissions",
            json={"source_code": "module student_top; endmodule"},
            headers=hs,
        ).json()["id"]
        h = login("teacher")
        assert http.get(path + "/results").json()[0]["attempts"] == 1
        assert http.get(path + f"/students/{s}/submissions").json()[0]["id"] == attempt
        assert http.get(group + f"/submissions/{attempt}").json()["run"]["state"] == "queued"
        roster["student_ids"] = []
        http.put(f"/admin/groups/{group_id}", json=roster, headers=h)
        assert http.get(group + f"/submissions/{attempt}").status_code == 404
