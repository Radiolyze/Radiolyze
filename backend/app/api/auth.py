from __future__ import annotations

import hashlib
from typing import Annotated

from fastapi import APIRouter, Cookie, Depends, HTTPException, Request, Response, status
from pydantic import AfterValidator, BaseModel
from sqlalchemy.orm import Session

from ..audit import add_audit_event
from ..auth import (
    AUTH_COOKIE_NAME,
    clear_auth_cookie,
    create_user_token,
    hash_password,
    set_auth_cookie,
    validate_new_password,
    verify_password,
)
from ..deps import get_current_user, get_db, require_admin, user_from_token
from ..models import User
from ..rate_limiter import get_client_ip
from ..utils.time import IsoDateTime, utc_now

router = APIRouter()

NewPassword = Annotated[str, AfterValidator(validate_new_password)]


class LoginRequest(BaseModel):
    username: str
    password: str


class LoginResponse(BaseModel):
    """The JWT itself is never returned in the body - it is set as an
    HttpOnly cookie (see ``set_auth_cookie``) so page JS can never read or
    exfiltrate it. This only carries display data for the frontend."""

    user_id: str
    username: str
    role: str


class UserResponse(BaseModel):
    id: str
    username: str
    role: str
    is_active: bool
    created_at: IsoDateTime


class UserCreateRequest(BaseModel):
    username: str
    password: NewPassword
    role: str = "radiologist"


class PasswordChangeRequest(BaseModel):
    current_password: str
    new_password: NewPassword


class UserUpdateRequest(BaseModel):
    """Both fields are optional; only the ones sent are changed."""

    password: NewPassword | None = None
    is_active: bool | None = None


def _to_response(user: User) -> UserResponse:
    return UserResponse(
        id=user.id,
        username=user.username,
        role=user.role,
        is_active=user.is_active,
        created_at=user.created_at,
    )


# Attempts per minute for one account from one address.
LOGIN_ATTEMPTS = 5


def _limit_attempts(request: Request, username: str) -> None:
    """Slow down guessing without locking out colleagues at the same address.

    Not by account alone: anybody could then lock out anybody else.
    """
    # Hashed, because people type their password into the wrong field.
    account = hashlib.sha256(username.strip().lower().encode()).hexdigest()[:16]
    allowed, _, retry_after = request.app.state.rate_limiter.check(
        f"login:{get_client_ip(request)}:{account}", LOGIN_ATTEMPTS
    )
    if not allowed:
        raise HTTPException(
            status_code=429,
            detail="Too many login attempts",
            headers={"Retry-After": str(int(retry_after))},
        )


def _record_failed_login(db: Session, user: User | None, reason: str) -> None:
    """Note a refused login, without an actor: nobody has proven who they are.

    What was typed as an unknown username is left out. It may be a password.
    """
    add_audit_event(
        db,
        event_type="user_login_failed",
        metadata={"user_id": user.id if user else None, "reason": reason},
        source="api",
    )
    db.commit()


@router.post("/api/v1/auth/login", response_model=LoginResponse)
def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
) -> LoginResponse:
    _limit_attempts(request, payload.username)
    user = db.query(User).filter(User.username == payload.username).first()
    if not user or not verify_password(payload.password, user.password_hash):
        _record_failed_login(db, user, "wrong_password" if user else "unknown_user")
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid credentials")
    if not user.is_active:
        _record_failed_login(db, user, "account_disabled")
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account disabled")
    add_audit_event(db, event_type="user_login", actor_id=user.id, source="api")
    db.commit()
    set_auth_cookie(response, create_user_token(user))
    return LoginResponse(user_id=user.id, username=user.username, role=user.role)


@router.post("/api/v1/auth/logout")
def logout(
    response: Response,
    auth_cookie: str | None = Cookie(default=None, alias=AUTH_COOKIE_NAME),
    db: Session = Depends(get_db),
) -> dict[str, bool]:
    # Works with an expired session too; there is just nobody to name then.
    user = user_from_token(db, auth_cookie) if auth_cookie else None
    if user is not None:
        add_audit_event(db, event_type="user_logout", actor_id=user.id, source="api")
        db.commit()
    clear_auth_cookie(response)
    return {"success": True}


@router.get("/api/v1/auth/me", response_model=UserResponse)
def get_me(current_user: User = Depends(get_current_user)) -> UserResponse:
    return _to_response(current_user)


@router.get("/api/v1/auth/session", status_code=status.HTTP_204_NO_CONTENT)
def check_session(_: User | None = Depends(get_current_user)) -> None:
    """Answer 204 for a valid session, 401/403 otherwise.

    The reverse proxies in front of Orthanc (docker/nginx/app.conf.template and the
    Vite dev server) ask this before they attach the PACS credentials to a
    ``/dicom-web`` request.
    """


@router.post("/api/v1/auth/users", response_model=UserResponse)
def create_user(
    payload: UserCreateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> UserResponse:
    if current_user.role != "admin":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Admin role required")
    existing = db.query(User).filter(User.username == payload.username).first()
    if existing:
        raise HTTPException(status_code=409, detail="Username already taken")
    now = utc_now()
    user = User(
        username=payload.username,
        password_hash=hash_password(payload.password),
        role=payload.role,
        is_active=True,
        created_at=now,
    )
    db.add(user)
    db.flush()
    add_audit_event(
        db,
        event_type="user_created",
        actor_id=current_user.id,
        metadata={"user_id": user.id, "role": user.role},
        source="api",
    )
    db.commit()
    db.refresh(user)
    return _to_response(user)


@router.post("/api/v1/auth/me/password", status_code=status.HTTP_204_NO_CONTENT)
def change_own_password(
    payload: PasswordChangeRequest,
    response: Response,
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_current_user),
) -> None:
    """Change the caller's password and end every other session they have open."""
    if current_user is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Not authenticated")
    if not verify_password(payload.current_password, current_user.password_hash):
        # Not 401: the session is fine, and clients treat 401 as "logged out".
        raise HTTPException(status_code=400, detail="Current password is incorrect")
    current_user.password_hash = hash_password(payload.new_password)
    add_audit_event(
        db,
        event_type="user_password_changed",
        actor_id=current_user.id,
        metadata={"user_id": current_user.id},
        source="api",
    )
    db.commit()
    db.refresh(current_user)
    # The old cookie died with the old password; keep this session going.
    set_auth_cookie(response, create_user_token(current_user))


@router.get("/api/v1/auth/users", response_model=list[UserResponse])
def list_users(_: None = require_admin, db: Session = Depends(get_db)) -> list[UserResponse]:
    return [_to_response(user) for user in db.query(User).order_by(User.username).all()]


@router.patch("/api/v1/auth/users/{user_id}", response_model=UserResponse)
def update_user(
    user_id: str,
    payload: UserUpdateRequest,
    _: None = require_admin,
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_current_user),
) -> UserResponse:
    """Reset a user's password and/or (de)activate the account.

    Either one takes effect immediately, sessions that are already open
    included.
    """
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=404, detail="User not found")
    actor_id = current_user.id if current_user is not None else None
    events: list[str] = []
    if payload.is_active is not None and payload.is_active != user.is_active:
        # Whoever is calling is an active admin, so refusing self-deactivation
        # is enough to never end up without one.
        if user.id == actor_id:
            raise HTTPException(status_code=409, detail="You cannot deactivate your own account")
        user.is_active = payload.is_active
        events.append("user_activated" if payload.is_active else "user_deactivated")
    if payload.password is not None:
        user.password_hash = hash_password(payload.password)
        events.append("user_password_reset")
    for event_type in events:
        add_audit_event(
            db,
            event_type=event_type,
            actor_id=actor_id,
            metadata={"user_id": user.id},
            source="api",
        )
    db.commit()
    db.refresh(user)
    return _to_response(user)
