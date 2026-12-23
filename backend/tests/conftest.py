"""Shared test fixtures for backend tests."""

from __future__ import annotations

import os
import tempfile
from unittest.mock import patch

import fakeredis
import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import sessionmaker

# Shared named in-memory SQLite so all connections see the same DB, unless
# TEST_DATABASE_URL names a real one. Every table in it is dropped, which is why
# DATABASE_URL is not used for this.
os.environ["DATABASE_URL"] = (
    os.getenv("TEST_DATABASE_URL") or "sqlite:///file:testdb?mode=memory&cache=shared&uri=true"
)
os.environ["AUTH_REQUIRED"] = "false"
os.environ["VLLM_ENABLED"] = "false"
os.environ["VLLM_FALLBACK_TO_MOCK"] = "true"
os.environ["MEDASR_FALLBACK_TO_MOCK"] = "true"
os.environ["ENVIRONMENT"] = "development"

# Segmentation artefacts: default is /data/segmentations, which only exists inside
# the container. `segmentation_data_dir()` mkdir's it, so without an override the
# segmentation tests pass for anyone running as root and fail everywhere else
# (notably on CI runners) with PermissionError: '/data'.
os.environ.setdefault("SEGMENTATION_DATA_DIR", tempfile.mkdtemp(prefix="radiolyze-seg-test-"))

# RQ/Redis: in-memory fake so CI and local pytest need no Redis daemon
_fake_redis = fakeredis.FakeStrictRedis(decode_responses=False)
_patch_redis = patch("app.queue.get_redis", lambda: _fake_redis)
_patch_redis.start()

from app.db import Base, engine  # noqa: E402
from app.deps import get_db  # noqa: E402
from app.main import app  # noqa: E402

# An in-memory URL gets SQLAlchemy's SingletonThreadPool: one connection per
# thread, and beyond five threads it closes one that may still be in use. The
# test client serves requests from a thread pool, so under load a `db` fixture
# holding an open transaction lost its connection. Sized past that pool's 40.
if engine.dialect.name == "sqlite":
    engine.pool.size = 64

# Re-use the app's engine so tables are shared between app and tests
TestSession = sessionmaker(bind=engine, autoflush=False, autocommit=False)


@pytest.fixture(autouse=True)
def setup_db():
    """Create all tables before each test and drop after."""
    _fake_redis.flushall()
    Base.metadata.create_all(bind=engine)
    yield
    Base.metadata.drop_all(bind=engine)
    engine.dispose()
    _fake_redis.flushall()


def _override_get_db():
    db = TestSession()
    try:
        yield db
    finally:
        db.close()


app.dependency_overrides[get_db] = _override_get_db


@pytest.fixture()
def client():
    """FastAPI test client."""
    return TestClient(app)


@pytest.fixture()
def db():
    """Direct DB session for test setup."""
    session = TestSession()
    try:
        yield session
    finally:
        session.close()


def token_for_new_user(username: str) -> str:
    """Create an active radiologist and return a session token for them.

    For tests about transport rather than login: a token is only accepted for
    an account that exists, so a made-up subject will not do.
    """
    from app.auth import create_user_token
    from app.models import User
    from app.utils.time import utc_now

    session = TestSession()
    try:
        user = User(
            username=username,
            password_hash="unused",
            role="radiologist",
            is_active=True,
            created_at=utc_now(),
        )
        session.add(user)
        session.commit()
        return create_user_token(user)
    finally:
        session.close()


@pytest.fixture()
def seed_admin():
    """Create a default admin user and return its ID."""
    from app.auth import hash_password
    from app.models import User
    from app.utils.time import utc_now

    session = TestSession()
    try:
        admin = User(
            id="admin-001",
            username="testadmin",
            password_hash=hash_password("adminpass"),
            role="admin",
            is_active=True,
            created_at=utc_now(),
        )
        session.add(admin)
        session.commit()
        return admin.id
    finally:
        session.close()


@pytest.fixture()
def seed_radiologist():
    """Create a radiologist user and return its ID."""
    from app.auth import hash_password
    from app.models import User
    from app.utils.time import utc_now

    session = TestSession()
    try:
        user = User(
            id="radio-001",
            username="testradiologist",
            password_hash=hash_password("radiopass"),
            role="radiologist",
            is_active=True,
            created_at=utc_now(),
        )
        session.add(user)
        session.commit()
        return user.id
    finally:
        session.close()


@pytest.fixture()
def sample_report(client):
    """Create and return a sample report via the API."""
    resp = client.post(
        "/api/v1/reports/create",
        json={
            "study_id": "study-001",
            "patient_id": "patient-001",
            "findings_text": "Normal chest x-ray.",
            "impression_text": "",
        },
    )
    assert resp.status_code == 200
    return resp.json()
