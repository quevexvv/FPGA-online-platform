import sys
from contextlib import closing

from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app
from app.modules.admin import grant
from app.modules.admin.local import create_local_app
from app.modules.auth.repository import find_user
from app.modules.bookings.demo import prepare_demo


def test_local_role_management(tmp_path, monkeypatch):
    settings = Settings(database_url=f"sqlite:///{tmp_path}/site.db")
    local = create_local_app(settings)
    admin_paths = ("/admin/", "/admin/login", "/admin/users", "/admin/admin.css", "/admin/admin.js")
    with TestClient(create_app(settings)) as public:
        for path in admin_paths:
            assert public.get(path).status_code == 404
    with TestClient(local, base_url="http://localhost", client=("127.0.0.1", 1234)) as http:
        response = http.get("/admin/", follow_redirects=False)
        assert response.status_code == 303 and response.headers["location"] == "/admin/login"
        assert "Управление ролями" in http.get("/admin/login").text
        with local.state.session_factory() as db, db.begin():
            _, accounts = prepare_demo(db)
            admin_email = "fpga-demo-teacher@example.com"
            student_email = "fpga-demo-student@example.com"
            student_id = find_user(db, student_email).id

        def login(email):
            return http.post(
                "/auth/login", json={"email": email, "password": dict(accounts)[email]}
            ).json()

        login(student_email)
        assert http.get("/admin/users").status_code == 403
        response = http.get("/admin/", follow_redirects=False)
        assert response.status_code == 303 and response.headers["location"] == "/admin/login"
        assert 'id="login"' in http.get("/admin/").text
        student_cookies = dict(http.cookies)
        http.cookies.clear()
        monkeypatch.setattr(grant, "get_settings", lambda: settings)
        monkeypatch.setattr(sys, "argv", ["grant", admin_email])
        grant.main()
        headers = {"X-CSRF-Token": login(admin_email)["csrf_token"]}
        admin_id = http.get("/auth/me").json()["id"]
        response = http.get("/admin/")
        assert response.status_code == 200 and '<table id="account-table"' in response.text
        assert response.headers["cache-control"] == "no-store"
        assert "frame-ancestors 'none'" in response.headers["content-security-policy"]
        assert http.get("/admin/admin.css").headers["content-type"].startswith("text/css")
        assert http.get("/admin/admin.js").headers["content-type"].startswith("text/javascript")
        with closing(
            TestClient(local, base_url="http://localhost", client=("192.0.2.1", 1234))
        ) as remote:
            remote.cookies.update(http.cookies)
            for path in admin_paths:
                assert remote.get(path).status_code == 403
        cross_origin = http.get("/admin/users", headers={"Origin": "http://localhost:5173"})
        assert "access-control-allow-origin" not in cross_origin.headers
        assert len(http.get("/admin/users").json()) == 2
        path = f"/admin/users/{student_id}/role"
        assert http.patch(path, json={"role": "teacher"}).status_code == 403
        with closing(
            TestClient(local, base_url="http://localhost", client=("127.0.0.1", 1235))
        ) as student:
            student.cookies.update(student_cookies)
            for role in ["teacher", "teacher", "student"]:
                assert http.patch(path, json={"role": role}, headers=headers).json()["role"] == role
                assert student.get("/auth/me").json()["role"] == role
        assert http.patch(path, json={"role": "admin"}, headers=headers).status_code == 422
        change_admin = http.patch(
            f"/admin/users/{admin_id}/role", json={"role": "student"}, headers=headers
        )
        assert change_admin.status_code == 409
        monkeypatch.setattr(sys, "argv", ["grant", admin_email, "--revoke"])
        grant.main()
        assert http.get("/admin/users").status_code == 403
