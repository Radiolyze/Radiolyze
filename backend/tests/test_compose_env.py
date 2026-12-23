"""What env.example documents has to reach the containers.

Compose passes on only what docker-compose.yml names. A setting it does not
name, or gives a fixed value, can be written into .env without any effect.
"""

from __future__ import annotations

import re
from pathlib import Path

import pytest
import yaml

ROOT = Path(__file__).resolve().parents[2]
SOURCES = {
    "backend": "backend/app",
    "worker": "backend/app",
    "segmenter": "services/segmenter/app",
    "frontend": "src",
}
# Addresses and paths inside the compose network. env.example lists them for
# running a service without Docker.
INTERNAL = {"DICOM_WEB_BASE_URL", "SEGMENTER_URL", "SEGMENTATION_DATA_DIR"}
# Reach the containers under another name, or have one already.
RENAMED = {
    "ORTHANC_USERNAME",  # DICOM_WEB_USERNAME
    "ORTHANC_PASSWORD",
    "OTEL_SERVICE_NAME",  # told apart by the code
}
# Only the API has sessions, limits, sockets and a scheduler.
API_ONLY = re.compile(
    r"^(JWT_|COOKIE_|ENABLE_HSTS|RATE_LIMIT_|WS_|DRIFT_|CORS_|ADMIN_|ENVIRONMENT"
    r"|SEGMENTATION_AUDIT_|PSEUDONYM_)"
)


def _documented() -> list[str]:
    text = (ROOT / "env.example").read_text(encoding="utf-8")
    return sorted(set(re.findall(r"^#? ?([A-Z][A-Z0-9_]+)=", text, re.M)))


def _source(service: str) -> str:
    files = (ROOT / SOURCES[service]).rglob("*")
    code = [f for f in files if f.suffix in {".py", ".ts", ".tsx"} and "__tests__" not in f.parts]
    return "\n".join(f.read_text(encoding="utf-8") for f in code)


@pytest.mark.parametrize("service", SOURCES)
def test_documented_settings_reach_the_container(service):
    compose = yaml.safe_load((ROOT / "docker-compose.yml").read_text(encoding="utf-8"))
    environment = compose["services"][service]["environment"]
    source = _source(service)

    without_effect = []
    for name in _documented():
        if name in INTERNAL | RENAMED or (service == "worker" and API_ONLY.match(name)):
            continue
        # The browser only ever sees VITE_*.
        if service == "frontend" and not name.startswith("VITE_"):
            continue
        # Read by the code, not merely mentioned in a message.
        if not re.search(rf"""["'.]{name}\b["']?""", source):
            continue
        value = environment.get(name, "missing")
        if value is not None and "${" not in str(value):
            without_effect.append(name)
    assert without_effect == []
