"""Password changes, account deactivation and the first-admin bootstrap."""

from __future__ import annotations

import os
from unittest.mock import patch

import pytest

from app.auth import AUTH_COOKIE_NAME, create_access_token
from app.main import _ensure_admin_user, app
from app.models import AuditEvent, User

NEW_PASSWORD = "correct-horse-battery"


@pytest.fixture(autouse=True)
def auth_required():
    with patch.dict(os.environ, {"AUTH_REQUIRED": "true"}):
        yield


@pytest.fixture()
def make_client():
    """Independent clients, so that one test can hold several sessions."""
    from fastapi.testclient import TestClient

    return lambda: TestClient(app)


def _login(client, username: str, password: str):
    return client.post(
        "/api/v1/auth/login", json={"username": username, "password": password}
    ).status_code


# --- changing one's own password --------------------------------------------


def test_password_change_keeps_this_session_and_ends_the_others(make_client, seed_radiologist, db):
    here, elsewhere = make_client(), make_client()
    assert _login(here, "testradiologist", "radiopass") == 200
    assert _login(elsewhere, "testradiologist", "radiopass") == 200

    resp = here.post(
        "/api/v1/auth/me/password",
        json={"current_password": "radiopass", "new_password": NEW_PASSWORD},
    )

    assert resp.status_code == 204
    assert here.get("/api/v1/auth/session").status_code == 204
    assert elsewhere.get("/api/v1/auth/session").status_code == 401
    assert _login(make_client(), "testradiologist", "radiopass") == 401
    assert _login(make_client(), "testradiologist", NEW_PASSWORD) == 200
    event = db.query(AuditEvent).filter(AuditEvent.event_type == "user_password_changed").one()
    assert event.actor_id == seed_radiologist


def test_password_change_needs_the_current_password(client, seed_radiologist):
    _login(client, "testradiologist", "radiopass")
    resp = client.post(
        "/api/v1/auth/me/password",
        json={"current_password": "guess", "new_password": NEW_PASSWORD},
    )
    assert resp.status_code == 400
    assert client.get("/api/v1/auth/session").status_code == 204


@pytest.mark.parametrize("password", ["short", "x" * 73, "ü" * 37])
def test_unusable_passwords_are_rejected(client, seed_radiologist, password):
    _login(client, "testradiologist", "radiopass")
    resp = client.post(
        "/api/v1/auth/me/password",
        json={"current_password": "radiopass", "new_password": password},
    )
    assert resp.status_code == 422


def test_overlong_password_at_login_is_a_failed_login(client, seed_radiologist):
    """bcrypt raises beyond 72 bytes; that must not surface as a 500."""
    assert _login(client, "testradiologist", "x" * 100) == 401


def test_token_without_a_password_fingerprint_is_rejected(client, seed_admin):
    client.cookies.set(AUTH_COOKIE_NAME, create_access_token({"sub": seed_admin}))
    assert client.get("/api/v1/auth/session").status_code == 401


# --- administration ----------------------------------------------------------


def test_deactivation_ends_open_sessions(make_client, seed_admin, seed_radiologist, db):
    admin, user = make_client(), make_client()
    _login(admin, "testadmin", "adminpass")
    _login(user, "testradiologist", "radiopass")

    resp = admin.patch(f"/api/v1/auth/users/{seed_radiologist}", json={"is_active": False})

    assert resp.status_code == 200
    assert resp.json()["is_active"] is False
    assert user.get("/api/v1/auth/session").status_code == 403
    assert _login(user, "testradiologist", "radiopass") == 403
    event = db.query(AuditEvent).filter(AuditEvent.event_type == "user_deactivated").one()
    assert event.actor_id == seed_admin
    assert event.metadata_json["user_id"] == seed_radiologist

    admin.patch(f"/api/v1/auth/users/{seed_radiologist}", json={"is_active": True})
    assert _login(user, "testradiologist", "radiopass") == 200


def test_admin_password_reset_ends_open_sessions(make_client, seed_admin, seed_radiologist):
    admin, user = make_client(), make_client()
    _login(admin, "testadmin", "adminpass")
    _login(user, "testradiologist", "radiopass")

    resp = admin.patch(f"/api/v1/auth/users/{seed_radiologist}", json={"password": NEW_PASSWORD})

    assert resp.status_code == 200
    assert "password" not in resp.text
    assert user.get("/api/v1/auth/session").status_code == 401
    assert _login(user, "testradiologist", NEW_PASSWORD) == 200


def test_admin_cannot_lock_themselves_out(client, seed_admin):
    _login(client, "testadmin", "adminpass")
    resp = client.patch(f"/api/v1/auth/users/{seed_admin}", json={"is_active": False})
    assert resp.status_code == 409
    assert client.get("/api/v1/auth/session").status_code == 204


def test_user_administration_is_admin_only(client, seed_admin, seed_radiologist):
    _login(client, "testradiologist", "radiopass")
    assert client.get("/api/v1/auth/users").status_code == 403
    resp = client.patch(f"/api/v1/auth/users/{seed_admin}", json={"password": NEW_PASSWORD})
    assert resp.status_code == 403


def test_user_list_finds_the_id_to_deactivate(client, seed_admin, seed_radiologist):
    _login(client, "testadmin", "adminpass")
    users = client.get("/api/v1/auth/users").json()
    assert {u["username"]: u["id"] for u in users} == {
        "testadmin": seed_admin,
        "testradiologist": seed_radiologist,
    }
    assert "password" not in str(users)


# --- first admin ---------------------------------------------------------------


def test_first_admin_uses_the_configured_credentials(client, db):
    env = {
        "ENVIRONMENT": "production",
        "ADMIN_USERNAME": "chief",
        "ADMIN_PASSWORD": NEW_PASSWORD,
    }
    with patch.dict(os.environ, env):
        _ensure_admin_user()
        _ensure_admin_user()  # a restart must neither fail nor add another one
    assert [(u.username, u.role) for u in db.query(User).all()] == [("chief", "admin")]
    assert _login(client, "chief", NEW_PASSWORD) == 200


@pytest.mark.parametrize("password", ["", "admin", "short"])
def test_production_refuses_a_weak_first_admin(db, password):
    with patch.dict(os.environ, {"ENVIRONMENT": "production", "ADMIN_PASSWORD": password}):
        with pytest.raises(RuntimeError, match="ADMIN_PASSWORD"):
            _ensure_admin_user()
    assert db.query(User).count() == 0


def test_blank_admin_password_never_becomes_an_empty_one(client):
    """Compose hands a variable that is present but unset over as ""."""
    with patch.dict(os.environ, {"ADMIN_USERNAME": "", "ADMIN_PASSWORD": ""}):
        _ensure_admin_user()
    assert _login(client, "admin", "") == 401
    assert _login(client, "admin", "admin") == 200


def test_production_refuses_the_default_password_whatever_the_username(db):
    with patch.dict(os.environ, {"ADMIN_USERNAME": "chief", "ADMIN_PASSWORD": ""}):
        _ensure_admin_user()
        with patch.dict(os.environ, {"ENVIRONMENT": "production"}):
            with pytest.raises(RuntimeError, match="default password"):
                _ensure_admin_user()
