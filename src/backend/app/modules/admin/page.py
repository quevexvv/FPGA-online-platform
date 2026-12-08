import os
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import FileResponse, RedirectResponse

from app.modules.admin.router import require_loopback
from app.modules.auth.router import Db, get_current_session

pages = APIRouter(
    prefix="/admin", dependencies=[Depends(require_loopback)], include_in_schema=False
)
frontend_assets = Path(__file__).resolve().parents[4] / "frontend" / "admin"
assets = Path(os.environ.get("FPGA_ADMIN_ASSETS_DIR", frontend_assets))
page_headers = {
    "Content-Security-Policy": (
        "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; "
        "form-action 'none'; frame-ancestors 'none'; base-uri 'none'"
    ),
}


@pages.get("/login")
def login_page():
    return FileResponse(assets / "admin.html", headers=page_headers)


@pages.get("/")
def admin_page(request: Request, db: Db):
    try:
        _, user = get_current_session(request, db)
    except HTTPException as error:
        if error.status_code != 401:
            raise
        return RedirectResponse("/admin/login", status_code=303)
    if not user.local_admin:
        return RedirectResponse("/admin/login", status_code=303)
    return FileResponse(assets / "admin.html", headers=page_headers)


@pages.get("/admin.css")
def stylesheet():
    return FileResponse(assets / "admin.css", media_type="text/css")


@pages.get("/admin.js")
def javascript():
    return FileResponse(assets / "admin.js", media_type="text/javascript")
