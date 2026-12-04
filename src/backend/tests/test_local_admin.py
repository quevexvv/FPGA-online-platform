from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app
from app.modules.admin.local import create_local_app
from app.modules.auth.repository import find_user
from app.modules.bookings.demo import prepare_demo


def test_local_role_management(tmp_path):
    settings = Settings(database_url=f"sqlite:///{tmp_path}/site.db")
    local = create_local_app(settings)
    with TestClient(create_app(settings)) as public:
        assert public.get("/admin/users").status_code == 404
    with TestClient(local, base_url="http://localhost", client=("127.0.0.1", 1234)) as http:
        with local.state.session_factory() as db, db.begin():
            _, accounts = prepare_demo(db)
            admin_email = "fpga-demo-teacher@example.com"
            student_email = "fpga-demo-student@example.com"
            find_user(db, admin_email).local_admin = True
            student_id = find_user(db, student_email).id

        def login(email):
            return http.post(
                "/auth/login", json={"email": email, "password": dict(accounts)[email]}
            ).json()

        login(student_email)
        assert http.get("/admin/users").status_code == 403
        headers = {"X-CSRF-Token": login(admin_email)["csrf_token"]}
        assert len(http.get("/admin/users").json()) == 2
        path = f"/admin/users/{student_id}/role"
        assert http.patch(path, json={"role": "teacher"}).status_code == 403
        for role in ["teacher", "student"]:
            assert http.patch(path, json={"role": role}, headers=headers).json()["role"] == role
        assert http.patch(path, json={"role": "admin"}, headers=headers).status_code == 422
