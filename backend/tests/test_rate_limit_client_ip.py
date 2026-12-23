"""Whose requests the rate limiter counts together."""

from __future__ import annotations

import os
from unittest.mock import patch

from starlette.requests import Request

from app.auth import create_access_token
from app.rate_limiter import get_caller, get_client_ip


def _make_request(headers: dict[str, str], client_host: str | None = "10.0.0.1") -> Request:
    scope = {
        "type": "http",
        "headers": [(k.lower().encode(), v.encode()) for k, v in headers.items()],
        "client": (client_host, 12345) if client_host else None,
    }
    return Request(scope)


def test_ignores_forwarded_headers_by_default():
    request = _make_request({"x-forwarded-for": "203.0.113.1, 10.0.0.1"})
    with patch.dict(os.environ, {"RATE_LIMIT_TRUST_PROXY_HEADERS": ""}, clear=False):
        assert get_client_ip(request) == "10.0.0.1"


def test_uses_leftmost_forwarded_for_when_trusted():
    request = _make_request({"x-forwarded-for": "203.0.113.1, 198.51.100.2"})
    with patch.dict(os.environ, {"RATE_LIMIT_TRUST_PROXY_HEADERS": "true"}, clear=False):
        assert get_client_ip(request) == "203.0.113.1"


def test_falls_back_to_x_real_ip_when_trusted():
    request = _make_request({"x-real-ip": "203.0.113.9"})
    with patch.dict(os.environ, {"RATE_LIMIT_TRUST_PROXY_HEADERS": "1"}, clear=False):
        assert get_client_ip(request) == "203.0.113.9"


def test_falls_back_to_direct_client_when_trusted_but_no_headers_present():
    request = _make_request({})
    with patch.dict(os.environ, {"RATE_LIMIT_TRUST_PROXY_HEADERS": "yes"}, clear=False):
        assert get_client_ip(request) == "10.0.0.1"


def test_returns_unknown_when_no_client_and_not_trusted():
    request = _make_request({}, client_host=None)
    with patch.dict(os.environ, {"RATE_LIMIT_TRUST_PROXY_HEADERS": ""}, clear=False):
        assert get_client_ip(request) == "unknown"


def test_users_at_one_address_do_not_share_a_limit():
    tokens = [create_access_token({"sub": user}) for user in ("u-1", "u-2")]
    by_cookie = _make_request({"cookie": f"radiolyze_token={tokens[0]}"})
    by_header = _make_request({"authorization": f"Bearer {tokens[1]}"})
    assert [get_caller(by_cookie), get_caller(by_header)] == ["user:u-1", "user:u-2"]


def test_a_forged_session_counts_for_the_address():
    for headers in ({}, {"cookie": "radiolyze_token=forged"}, {"authorization": "Bearer x"}):
        assert get_caller(_make_request(headers)) == "ip:10.0.0.1"


def _login(client, username: str, password: str = "wrong"):
    body = {"username": username, "password": password}
    return client.post("/api/v1/auth/login", json=body)


def test_guessing_one_password_does_not_lock_out_others(client, seed_radiologist, seed_admin):
    codes = [_login(client, "testradiologist").status_code for _ in range(5)]
    assert codes == [401] * 5
    refused = _login(client, " TestRadiologist ", "radiopass")
    assert refused.status_code == 429
    assert int(refused.headers["Retry-After"]) > 0

    assert _login(client, "testadmin", "adminpass").status_code == 200


def test_trying_many_accounts_is_limited_per_address(client):
    codes = [_login(client, f"user-{n}").status_code for n in range(31)]
    assert codes == [401] * 30 + [429]
