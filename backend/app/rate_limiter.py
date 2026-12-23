"""Distributed rate limiter with Redis backend and in-memory fallback."""

from __future__ import annotations

import logging
import os
import time
from collections import defaultdict

from fastapi import Request

from .auth import AUTH_COOKIE_NAME, decode_access_token

logger = logging.getLogger(__name__)


def get_client_ip(request: Request) -> str:
    """Resolve the client IP, optionally trusting proxy headers.

    Only honored when RATE_LIMIT_TRUST_PROXY_HEADERS is enabled, since
    trusting X-Forwarded-For/X-Real-IP from an untrusted source lets a
    client spoof its rate-limit bucket. Enable this only when the app sits
    behind a proxy that overwrites (rather than appends to) these headers.
    """
    trust_proxy = os.getenv("RATE_LIMIT_TRUST_PROXY_HEADERS", "").lower() in {"1", "true", "yes"}
    if trust_proxy:
        forwarded_for = request.headers.get("x-forwarded-for")
        if forwarded_for:
            return forwarded_for.split(",")[0].strip()
        real_ip = request.headers.get("x-real-ip")
        if real_ip:
            return real_ip.strip()
    return request.client.host if request.client else "unknown"


def get_caller(request: Request) -> str:
    """Whose requests are counted together: the user's, or those of an address.

    Behind a proxy or in one building many users share an address, and one of
    them could use up the limit for all.
    """
    scheme, _, bearer = request.headers.get("authorization", "").partition(" ")
    token = request.cookies.get(AUTH_COOKIE_NAME) or (bearer if scheme.lower() == "bearer" else "")
    if token:
        try:
            return f"user:{decode_access_token(token)['sub']}"
        except Exception:
            pass  # Not a session. The route will say so.
    return f"ip:{get_client_ip(request)}"


class RateLimiter:
    """Sliding-window rate limiter backed by Redis sorted sets.

    Falls back to an in-memory store when Redis is unavailable, ensuring the
    application never crashes due to a missing Redis connection. The
    in-memory fallback is process-local and therefore best-effort only: with
    multiple uvicorn/gunicorn workers (or replicas), each process enforces
    its own limit independently, so the effective limit is not global.
    A reachable Redis instance is required for correct multi-worker limiting.
    """

    def __init__(self, window_seconds: float = 60, cleanup_interval: float = 300.0) -> None:
        self._window = window_seconds
        self._cleanup_interval = cleanup_interval
        self._last_cleanup = time.time()
        self._fallback_store: dict[str, list[float]] = defaultdict(list)
        self._redis = None
        self._redis_available = False
        self._init_redis()

    def _init_redis(self) -> None:
        try:
            from .queue import get_redis

            r = get_redis()
            r.ping()
            self._redis = r
            self._redis_available = True
            logger.info("Rate limiter using Redis backend")
        except Exception:
            self._redis_available = False
            logger.warning("Rate limiter falling back to in-memory store (Redis unavailable)")

    def check(self, key: str, limit: int) -> tuple[bool, int, int]:
        """Check if the request is within the rate limit.

        Returns (allowed, remaining, retry_after_seconds).
        """
        if self._redis_available:
            try:
                return self._check_redis(key, limit)
            except Exception:
                logger.warning("Redis rate limit check failed, using in-memory fallback")
                self._redis_available = False
        return self._check_memory(key, limit)

    def _check_redis(self, key: str, limit: int) -> tuple[bool, int, int]:
        assert self._redis is not None
        now = time.time()
        window_start = now - self._window
        pipe = self._redis.pipeline()
        redis_key = f"rl:{key}"

        pipe.zremrangebyscore(redis_key, 0, window_start)
        pipe.zcard(redis_key)
        pipe.zadd(redis_key, {f"{now}": now})
        pipe.expire(redis_key, self._window + 1)
        results = pipe.execute()

        current_count = results[1]
        if current_count >= limit:
            # Remove the entry we just added since we're denying
            self._redis.zrem(redis_key, f"{now}")
            return False, 0, self._window

        remaining = max(0, limit - current_count - 1)
        return True, remaining, 0

    def _check_memory(self, key: str, limit: int) -> tuple[bool, int, int]:
        now = time.time()
        self._maybe_cleanup(now)
        window_start = now - self._window
        self._fallback_store[key] = [t for t in self._fallback_store[key] if t > window_start]

        if len(self._fallback_store[key]) >= limit:
            return False, 0, self._window

        self._fallback_store[key].append(now)
        remaining = max(0, limit - len(self._fallback_store[key]))
        return True, remaining, 0

    def _maybe_cleanup(self, now: float) -> None:
        """Purge stale keys from the in-memory fallback store.

        Without this, a key is only pruned when it is looked up again — a
        client/path combination seen once (e.g. a single scanning IP) would
        otherwise sit in the dict forever, growing unbounded when Redis is
        unavailable for an extended period.
        """
        if now - self._last_cleanup < self._cleanup_interval:
            return
        self._last_cleanup = now

        window_start = now - self._window
        stale_keys: list[str] = []
        for existing_key, timestamps in self._fallback_store.items():
            fresh = [t for t in timestamps if t > window_start]
            if fresh:
                self._fallback_store[existing_key] = fresh
            else:
                stale_keys.append(existing_key)

        for existing_key in stale_keys:
            del self._fallback_store[existing_key]
