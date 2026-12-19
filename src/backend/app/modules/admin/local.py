"""Run with uvicorn app.modules.admin.local:app --host 127.0.0.1 --port 8001 --no-proxy-headers."""

from starlette.middleware.trustedhost import TrustedHostMiddleware

from app.core.config import get_settings
from app.main import create_app
from app.modules.admin.page import pages
from app.modules.admin.router import router


def create_local_app(settings=None):
    settings = (settings or get_settings()).model_copy(update={"cors_origins": []})
    app = create_app(settings)
    app.include_router(router)
    app.include_router(pages)
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1", "localhost"])
    return app


app = create_local_app()
