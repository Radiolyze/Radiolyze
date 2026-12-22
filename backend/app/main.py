import asyncio
import contextlib
import contextvars
import logging
import os
import uuid
from typing import Any

from apscheduler.schedulers.background import BackgroundScheduler
from fastapi import Depends, FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from starlette.middleware.base import RequestResponseEndpoint

from .api import annotations as annotations_api
from .api import (
    audit,
    auth,
    guidelines,
    inference,
    monitoring,
    prompts,
    qa,
    reports,
    segmentation,
    templates,
    training,
    ws,
)
from .db import Base, engine
from .deps import get_current_user
from .rate_limiter import RateLimiter
from .tracing import instrument_fastapi, set_current_span_attribute, setup_tracing
from .ws_events import run_ws_bridge
from .ws_manager import manager

# ---------------------------------------------------------------------------
# Structured JSON logging
# ---------------------------------------------------------------------------
logging.basicConfig(
    level=logging.INFO,
    format='{"time":"%(asctime)s","level":"%(levelname)s","logger":"%(name)s","message":"%(message)s"}',
)
logger = logging.getLogger(__name__)


@contextlib.asynccontextmanager
async def lifespan(app: FastAPI):
    """App lifespan: replaces the deprecated `@app.on_event` startup/shutdown hooks.

    `_run_startup`/`_run_shutdown` are defined further down in this module;
    that's fine since they're only looked up when the server actually starts,
    by which point the whole module has finished importing.
    """
    await _run_startup(app)
    yield
    await _run_shutdown(app)


app = FastAPI(title="Orchestrator API", version="0.1.0", lifespan=lifespan)

# Distributed tracing (GAP-05): opt-in via ENABLE_TRACING, no-op otherwise.
setup_tracing("radiolyze-backend")
instrument_fastapi(app)


# ---------------------------------------------------------------------------
# Security Headers Middleware
# ---------------------------------------------------------------------------
@app.middleware("http")
async def security_headers_middleware(
    request: Request, call_next: RequestResponseEndpoint
) -> Response:
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["X-XSS-Protection"] = "1; mode=block"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "camera=(), microphone=(self), geolocation=()"
    csp = os.getenv(
        "CSP_POLICY",
        "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'",
    )
    response.headers["Content-Security-Policy"] = csp
    if os.getenv("ENABLE_HSTS", "").lower() in {"1", "true", "yes"}:
        response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
    return response


cors_origins = os.getenv("CORS_ORIGINS", "http://localhost:5173,http://localhost:3000")
origin_list = [origin.strip() for origin in cors_origins.split(",") if origin.strip()]
# Never fall back to a wildcard: allow_origins=["*"] together with
# allow_credentials=True is an insecure (and browser-rejected) configuration.
# An empty CORS_ORIGINS therefore disables cross-origin requests entirely.

app.add_middleware(
    CORSMiddleware,
    allow_origins=origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ---------------------------------------------------------------------------
# Request-ID Middleware for distributed tracing
# ---------------------------------------------------------------------------
request_id_ctx: contextvars.ContextVar[str] = contextvars.ContextVar("request_id", default="")


@app.middleware("http")
async def request_id_middleware(request: Request, call_next: RequestResponseEndpoint) -> Response:
    rid = request.headers.get("X-Request-ID") or str(uuid.uuid4())
    request_id_ctx.set(rid)
    request.state.request_id = rid
    # Link the request id to the active trace span for cross-referencing.
    set_current_span_attribute("request.id", rid)
    response = await call_next(request)
    response.headers["X-Request-ID"] = rid
    return response


# ---------------------------------------------------------------------------
# Rate Limiting Middleware (Redis-backed with in-memory fallback)
# ---------------------------------------------------------------------------
RATE_LIMIT_DEFAULT = int(os.getenv("RATE_LIMIT_DEFAULT", "100"))
RATE_LIMIT_CLEANUP_INTERVAL = 300  # purge stale keys every 5 minutes

# Stricter limits for specific paths
_PATH_LIMITS: dict[str, int] = {
    "/api/v1/auth/login": 5,
    "/api/v1/inference/queue": 10,
    "/api/v1/inference/localize": 10,
    "/api/v1/reports/asr-transcript": 20,
    "/api/v1/segmentation/jobs": 5,
}

_rate_limiter = RateLimiter(window_seconds=60, cleanup_interval=RATE_LIMIT_CLEANUP_INTERVAL)


def _get_client_ip(request: Request) -> str:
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


@app.middleware("http")
async def rate_limit_middleware(request: Request, call_next: RequestResponseEndpoint) -> Response:
    if (
        request.url.path.startswith("/api/v1/health")
        or request.url.path.startswith("/api/v1/ws")
        # Asked once per DICOMweb request by the reverse proxy. A single CT
        # series is several hundred of those, all arriving from the proxy's IP.
        or request.url.path == "/api/v1/auth/session"
    ):
        return await call_next(request)

    client_ip = _get_client_ip(request)
    path = request.url.path
    key = f"{client_ip}:{path}"

    limit = _PATH_LIMITS.get(path, RATE_LIMIT_DEFAULT)
    allowed, remaining, retry_after = _rate_limiter.check(key, limit)

    if not allowed:
        return Response(
            content='{"detail":"Rate limit exceeded"}',
            status_code=429,
            media_type="application/json",
            headers={
                "Retry-After": str(retry_after),
                "X-RateLimit-Remaining": "0",
            },
        )

    response = await call_next(request)
    response.headers["X-RateLimit-Remaining"] = str(remaining)
    return response


# Authentication is the default, not something each route has to remember: a
# route added to any of these routers is protected without further action, and
# role checks are layered on top per route. `auth` (login/logout) and `ws`
# (authenticates during the handshake) are the only routers mounted without it.
# tests/test_authz_endpoints.py walks every route and fails on a public one
# that is not on its explicit allowlist.
_authenticated = [Depends(get_current_user)]

app.include_router(auth.router)
app.include_router(ws.router)
for _router in (
    qa.router,
    templates.router,
    annotations_api.router,
    training.router,
    reports.router,
    inference.router,
    prompts.router,
    audit.router,
    monitoring.router,
    guidelines.router,
    segmentation.router,
):
    app.include_router(_router, dependencies=_authenticated)


def _get_drift_schedule_hours() -> int:
    try:
        return max(0, int(os.getenv("DRIFT_SCHEDULE_HOURS", "24")))
    except ValueError:
        return 24


def _run_scheduled_drift() -> None:
    """Periodic drift snapshot – runs in APScheduler background thread."""
    from .api.monitoring import compute_drift_snapshot
    from .db import SessionLocal

    window_days = int(os.getenv("DRIFT_WINDOW_DAYS", "7"))
    baseline_env = os.getenv("DRIFT_BASELINE_DAYS")
    baseline_days = int(baseline_env) if baseline_env else None

    db = SessionLocal()
    try:
        compute_drift_snapshot(
            db, window_days=window_days, baseline_days=baseline_days, persist=True
        )
        logger.info("Scheduled drift snapshot created (window=%dd)", window_days)
    except Exception:
        logger.exception("Scheduled drift snapshot failed")
    finally:
        db.close()


def _setup_pgvector() -> None:
    """Enable pgvector extension and add native vector column on PostgreSQL.

    No-op for SQLite. Errors are logged but do not prevent startup; the
    semantic-search endpoint falls back to in-memory cosine similarity.
    """
    from sqlalchemy import text

    from .db import DATABASE_URL

    if not DATABASE_URL.startswith("postgresql"):
        return

    dim = int(os.getenv("EMBEDDING_DIM", "768"))
    try:
        with engine.connect() as conn:
            conn.execute(text("CREATE EXTENSION IF NOT EXISTS vector"))
            conn.execute(
                text(f"ALTER TABLE guidelines ADD COLUMN IF NOT EXISTS embedding vector({dim})")
            )
            conn.commit()
    except Exception:
        logger.exception("pgvector setup failed – semantic search will use in-memory cosine")
        return

    try:
        with engine.connect() as conn:
            conn.execute(
                text(
                    "CREATE INDEX IF NOT EXISTS guidelines_embedding_hnsw_idx"
                    " ON guidelines USING hnsw (embedding vector_cosine_ops)"
                )
            )
            conn.commit()
        logger.info("pgvector ready (dim=%d, HNSW index)", dim)
    except Exception:
        logger.warning("pgvector HNSW index skipped (requires pgvector >= 0.5)")

    try:
        from .queue import get_queue
        from .tasks import embed_guideline

        with engine.connect() as conn:
            rows = conn.execute(
                text(
                    "SELECT id FROM guidelines"
                    " WHERE embedding IS NULL AND embedding_vec IS NOT NULL"
                )
            ).all()
        if rows:
            q = get_queue()
            for (gid,) in rows:
                q.enqueue(embed_guideline, gid)
            logger.info("Enqueued %d guidelines for pgvector backfill", len(rows))
    except Exception:
        logger.warning("pgvector backfill enqueue failed (non-critical)")


def _ensure_admin_user() -> None:
    """Create the first admin, and refuse the default password in production.

    ``ADMIN_USERNAME``/``ADMIN_PASSWORD`` only matter while the user table is
    empty. Afterwards the password is changed through the API, so a later edit
    of ``.env`` does not touch an existing account.
    """
    from .auth import hash_password, is_production_env, validate_new_password, verify_password
    from .db import SessionLocal
    from .models import User
    from .utils.time import utc_now

    # `or`: compose passes a variable that is present but blank as "".
    username = os.getenv("ADMIN_USERNAME") or "admin"
    password = os.getenv("ADMIN_PASSWORD") or "admin"

    db = SessionLocal()
    try:
        if db.query(User).count() == 0:
            if is_production_env():
                try:
                    validate_new_password(password)
                except ValueError as exc:
                    raise RuntimeError(
                        f"FATAL: ADMIN_PASSWORD is not acceptable for production: {exc}"
                    ) from exc
            elif password == "admin":
                logger.warning(
                    "Creating the first admin with the default password. "
                    "Set ADMIN_PASSWORD for anything but local development."
                )
            db.add(
                User(
                    username=username,
                    password_hash=hash_password(password),
                    role="admin",
                    is_active=True,
                    created_at=utc_now(),
                )
            )
            db.commit()
            logger.info("Created the first admin user")
            return

        existing = db.query(User).filter(
            User.username.in_({"admin", username}), User.is_active.is_(True)
        )
        if any(verify_password("admin", user.password_hash) for user in existing):
            if is_production_env():
                raise RuntimeError(
                    "FATAL: Admin user still has the default password 'admin'. Start once with "
                    "ENVIRONMENT=development, change it via POST /api/v1/auth/me/password, "
                    "then switch back."
                )
            logger.warning(
                "Admin user still has the default password. "
                "Change it before deploying to production."
            )
    finally:
        db.close()


async def _run_startup(app: FastAPI) -> None:
    # Validate JWT configuration before anything else
    from .auth import is_production_env, validate_jwt_config

    validate_jwt_config()

    if is_production_env():
        # Production/staging schema changes are applied via `alembic upgrade
        # head` in the Docker entrypoint/CI before the app starts - create_all
        # only adds missing tables and never migrates existing ones, so it
        # must not run here.
        logger.info("Skipping create_all in production/staging - schema is Alembic-managed")
    else:
        Base.metadata.create_all(bind=engine)
    _setup_pgvector()
    _ensure_admin_user()
    app.state.ws_bridge_task = asyncio.create_task(run_ws_bridge(manager))

    schedule_hours = _get_drift_schedule_hours()
    if schedule_hours > 0:
        scheduler = BackgroundScheduler(daemon=True)
        scheduler.add_job(
            _run_scheduled_drift,
            trigger="interval",
            hours=schedule_hours,
            id="drift_monitoring",
            max_instances=1,
            coalesce=True,
        )
        scheduler.start()
        app.state.drift_scheduler = scheduler
        logger.info("Drift scheduler started: interval=%dh", schedule_hours)
    else:
        logger.info("Drift scheduler disabled (DRIFT_SCHEDULE_HOURS=0)")


async def _run_shutdown(app: FastAPI) -> None:
    task = getattr(app.state, "ws_bridge_task", None)
    if task:
        task.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            await task

    scheduler = getattr(app.state, "drift_scheduler", None)
    if scheduler is not None:
        scheduler.shutdown(wait=False)


@app.get("/api/v1/health")
def health() -> dict[str, Any]:
    """Shallow, public liveness check.

    Deliberately does not touch the database, Redis, or any downstream
    service — it only confirms the process is up and serving requests. Used
    by the Docker healthcheck and the deployment smoke test, both of which
    need a fast, unauthenticated 200. For a full dependency breakdown, see
    `/api/v1/health/detailed`.
    """
    return {"status": "ok"}


async def _collect_service_health() -> dict[str, dict[str, Any]]:
    """Run all downstream dependency probes concurrently."""
    import httpx
    from sqlalchemy import text

    from .db import SessionLocal
    from .queue import get_redis

    timeout = float(os.getenv("HEALTH_CHECK_TIMEOUT_SECONDS", "2"))
    services: dict[str, dict[str, Any]] = {}

    def _check_database() -> tuple[str, dict[str, Any]]:
        try:
            db = SessionLocal()
            try:
                db.execute(text("SELECT 1"))
                return "database", {"status": "ok"}
            finally:
                db.close()
        except Exception as exc:
            return "database", {"status": "error", "detail": str(exc)}

    def _check_redis() -> tuple[str, dict[str, Any]]:
        try:
            get_redis().ping()
            return "redis", {"status": "ok"}
        except Exception as exc:
            return "redis", {"status": "error", "detail": str(exc)}

    async def _check_url(
        client: httpx.AsyncClient, name: str, url: str, path: str
    ) -> tuple[str, dict[str, Any]]:
        if not url:
            return name, {"status": "disabled"}
        try:
            resp = await client.get(f"{url}{path}", timeout=timeout)
            return name, {"status": "ok" if resp.status_code == 200 else "degraded"}
        except Exception as exc:
            return name, {"status": "error", "detail": str(exc)}

    async with httpx.AsyncClient() as client:
        checks = [
            asyncio.to_thread(_check_database),
            asyncio.to_thread(_check_redis),
            _check_url(client, "vllm", os.getenv("VLLM_BASE_URL", ""), "/health"),
            _check_url(client, "medasr", os.getenv("MEDASR_BASE_URL", ""), "/health"),
            _check_url(client, "segmenter", os.getenv("SEGMENTER_URL", ""), "/health"),
        ]

        # OpenAI-compatible ASR (e.g. hwdsl2/whisper-server: /docs for liveness)
        asr_provider = os.getenv("ASR_PROVIDER", "medasr").strip().lower()
        if asr_provider in {"openai", "openai_audio", "whisper", "whisper_http"}:
            openai_asr_base = (os.getenv("ASR_OPENAI_BASE_URL") or "").rstrip("/")
            if openai_asr_base:
                checks.append(_check_url(client, "asr_openai", openai_asr_base, "/docs"))

        orthanc_url = os.getenv("DICOM_WEB_BASE_URL", "")
        checks.append(
            _check_url(
                client,
                "orthanc",
                orthanc_url.replace("/dicom-web", "") if orthanc_url else "",
                "/system",
            )
        )

        for name, result in await asyncio.gather(*checks):
            services[name] = result

    return services


@app.get("/api/v1/health/detailed")
async def health_detailed(user=Depends(get_current_user)) -> dict[str, Any]:
    """Authenticated, deep readiness check with a per-service breakdown.

    Exposes internal topology and downstream error details, so unlike the
    shallow `/api/v1/health`, this requires a logged-in user. Probes run
    concurrently instead of serially to keep the worst case bounded by the
    slowest single check rather than their sum.
    """
    services = await _collect_service_health()

    overall = "ok"
    for svc in services.values():
        if svc["status"] == "error":
            overall = "degraded"
            break

    return {"status": overall, "services": services}
