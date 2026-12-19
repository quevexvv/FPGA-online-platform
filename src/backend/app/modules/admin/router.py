from ipaddress import ip_address
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, ConfigDict
from sqlalchemy import select

from app.modules.auth.router import Db, get_current_user, require_csrf
from app.modules.auth.schemas import UserPublic
from app.modules.users.models import User


def require_loopback(request: Request) -> None:
    try:
        local = request.client and ip_address(request.client.host).is_loopback
    except ValueError:
        local = False
    if not local:
        raise HTTPException(403, "Loopback access required")


def require_local_admin(request: Request, user: Annotated[User, Depends(get_current_user)]) -> None:
    require_loopback(request)
    if not user.local_admin:
        raise HTTPException(403, "Local administrator required")


router = APIRouter(prefix="/admin", dependencies=[Depends(require_local_admin)])


class Account(UserPublic):
    local_admin: bool


class RoleChange(BaseModel):
    model_config = ConfigDict(extra="forbid")
    role: Literal["student", "teacher"]


@router.get("/users", response_model=list[Account])
def accounts(
    db: Db, limit: Annotated[int, Query(ge=1, le=100)] = 50, offset: Annotated[int, Query(ge=0)] = 0
):
    return db.scalars(select(User).order_by(User.email, User.id).offset(offset).limit(limit)).all()


@router.patch("/users/{user_id}/role", response_model=Account, dependencies=[Depends(require_csrf)])
def set_role(user_id: UUID, change: RoleChange, db: Db):
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(404, "User not found")
    if user.local_admin:
        raise HTTPException(409, "Administrator account is managed locally")
    user.role = change.role
    db.commit()
    return user
