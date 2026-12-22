"""AuthZ enforcement tests for previously-unprotected endpoints.

These endpoints were identified in issue #96 as reachable without
authentication despite exposing PHI (findings/impression text, patient/study
IDs) or gating expensive LLM/ASR operations. Each case below asserts that,
with AUTH_REQUIRED=true, an unauthenticated request is rejected with 401
before any business logic runs.
"""

from __future__ import annotations

import os
import re
from unittest.mock import patch

import pytest

UNPROTECTED_ENDPOINTS = [
    ("GET", "/api/v1/reports/nonexistent/export-sr", None, None),
    ("GET", "/api/v1/reports/nonexistent/export-pdf", None, None),
    ("GET", "/api/v1/reports/nonexistent/revisions", None, None),
    ("POST", "/api/v1/reports/nonexistent/finalize", {}, None),
    ("POST", "/api/v1/reports/nonexistent/views", {"version": "x"}, None),
    ("POST", "/api/v1/reports/nonexistent/addenda", {"text": "x"}, None),
    (
        "POST",
        "/api/v1/reports/generate-impression",
        {"findings_text": "Normal chest x-ray."},
        None,
    ),
    (
        "POST",
        "/api/v1/reports/qa-check",
        {"findings_text": "x", "impression_text": "y"},
        None,
    ),
    (
        "POST",
        "/api/v1/reports/asr-transcript",
        None,
        {"file": ("audio.wav", b"RIFF....WAVEfmt ", "audio/wav")},
    ),
    ("POST", "/api/v1/reports/nonexistent/check-critical", {}, None),
    ("GET", "/api/v1/reports/nonexistent/critical-alerts", None, None),
    (
        "PATCH",
        "/api/v1/reports/nonexistent/critical-alerts/nonexistent/acknowledge",
        {"acknowledgedBy": "someone"},
        None,
    ),
    (
        "POST",
        "/api/v1/reports/nonexistent/request-review",
        {"assignedTo": "someone"},
        None,
    ),
    ("GET", "/api/v1/reports/nonexistent/reviews", None, None),
    (
        "POST",
        "/api/v1/reports/nonexistent/reviews/nonexistent/submit",
        {"reviewComment": "looks good", "decision": "agree"},
        None,
    ),
    ("GET", "/api/v1/report-templates", None, None),
    (
        "POST",
        "/api/v1/report-templates",
        {"name": "tmpl", "templateText": "text"},
        None,
    ),
    ("POST", "/api/v1/report-templates/populate", {"templateId": "nonexistent"}, None),
    ("GET", "/api/v1/report-templates/nonexistent/schema", None, None),
    ("GET", "/api/v1/metrics", None, None),
    ("GET", "/api/v1/monitoring/drift", None, None),
    ("GET", "/api/v1/monitoring/drift/snapshots", None, None),
]


@pytest.mark.parametrize("method,path,json_body,files", UNPROTECTED_ENDPOINTS)
def test_endpoint_requires_authentication(client, method, path, json_body, files):
    """Every PHI-/cost-exposing endpoint must 401 without a bearer token."""
    with patch.dict(os.environ, {"AUTH_REQUIRED": "true"}):
        response = client.request(method, path, json=json_body, files=files)
        assert response.status_code == 401, (
            f"{method} {path} did not require authentication "
            f"(got {response.status_code}: {response.text})"
        )


# Routes that answer without a session, each for a stated reason. Everything
# else must reject an anonymous request -- including routes added later, which
# is the point: the list above only covers endpoints someone thought of.
PUBLIC_ROUTES = {
    ("GET", "/api/v1/health"),  # liveness probe, returns a constant
    ("POST", "/api/v1/auth/login"),
    ("POST", "/api/v1/auth/logout"),  # only clears the caller's own cookie
}


def _all_api_routes() -> list[tuple[str, str]]:
    from app.main import app

    return sorted(
        (method.upper(), path)
        for path, operations in app.openapi()["paths"].items()
        for method in operations
    )


def test_route_walk_sees_the_whole_api():
    """Guards the parametrization below against silently collecting nothing."""
    routes = _all_api_routes()
    assert len(routes) > 60
    assert set(routes) >= PUBLIC_ROUTES
    assert ("DELETE", "/api/v1/segmentation/jobs/{job_id}") in routes


@pytest.mark.parametrize("method,path", [r for r in _all_api_routes() if r not in PUBLIC_ROUTES])
def test_every_route_rejects_anonymous_requests(client, method, path):
    url = re.sub(r"\{\w+\}", "1", path)
    with patch.dict(os.environ, {"AUTH_REQUIRED": "true"}):
        response = client.request(method, url)
    assert response.status_code == 401, f"{method} {path} answered {response.status_code}"


def test_session_check_accepts_a_logged_in_user(client, seed_radiologist):
    with patch.dict(os.environ, {"AUTH_REQUIRED": "true"}):
        assert client.get("/api/v1/auth/session").status_code == 401
        client.post(
            "/api/v1/auth/login",
            json={"username": "testradiologist", "password": "radiopass"},
        )
        assert client.get("/api/v1/auth/session").status_code == 204


def test_session_check_is_not_rate_limited(client):
    """The proxy asks once per DICOM frame; a CT series exceeds any sane limit."""
    from app.main import RATE_LIMIT_DEFAULT

    codes = {client.get("/api/v1/auth/session").status_code for _ in range(RATE_LIMIT_DEFAULT + 20)}
    assert codes == {204}


@pytest.mark.parametrize(
    "method,path",
    [
        ("DELETE", "/api/v1/segmentation/jobs/nonexistent"),
        ("POST", "/api/v1/segmentation/jobs/nonexistent/push-to-pacs"),
    ],
)
def test_segmentation_writes_need_a_clinical_role(client, db, seed_radiologist, method, path):
    from app.models import User

    with patch.dict(os.environ, {"AUTH_REQUIRED": "true"}):
        client.post(
            "/api/v1/auth/login",
            json={"username": "testradiologist", "password": "radiopass"},
        )
        assert client.request(method, path).status_code == 404
        db.get(User, seed_radiologist).role = "viewer"
        db.commit()
        assert client.request(method, path).status_code == 403
