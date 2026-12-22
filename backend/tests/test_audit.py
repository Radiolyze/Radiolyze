"""Tests for audit log API."""

from __future__ import annotations

import os
from unittest.mock import patch

import pytest

from app.audit import add_audit_event
from app.models import Annotation, AuditEvent


def _open(client, report_id: str, **extra):
    return client.post(
        "/api/v1/audit-log", json={"eventType": "report_opened", "reportId": report_id, **extra}
    )


def test_a_client_can_only_report_what_it_alone_knows(client, sample_report):
    """Everything else, an approval above all, is recorded where it happens."""
    response = _open(
        client,
        sample_report["id"],
        actorId="somebody-else",
        studyId="another-study",
        timestamp="2020-01-01T00:00:00Z",
        metadata={"source": "api", "signature": "Dr. Chief"},
    )
    assert response.status_code == 200
    event = response.json()
    assert event["actor_id"] is None  # no login in dev mode, whatever the client claims
    assert event["study_id"] == sample_report["study_id"]
    assert event["metadata"] == {"source": "client"}
    assert not event["timestamp"].startswith("2020")

    for forged in ("report_approved", "anything"):
        body = {"eventType": forged, "reportId": sample_report["id"]}
        assert client.post("/api/v1/audit-log", json=body).status_code == 422
    assert _open(client, "no-such-report").status_code == 404


def test_the_given_source_cannot_be_overridden(db):
    event = add_audit_event(db, event_type="e", metadata={"source": "api"}, source="client")
    assert event.metadata_json == {"source": "client"}


def test_list_audit_events_by_study(client, sample_report):
    add = {"study_id": "study-b", "patient_id": "p"}
    other = client.post("/api/v1/reports/create", json=add).json()
    _open(client, sample_report["id"])
    _open(client, other["id"])

    events = client.get("/api/v1/audit-log?study_id=study-b").json()
    assert len(events) == 2
    assert all(e["study_id"] == "study-b" for e in events)


def test_hash_chain_links_sequential_events(client, sample_report):
    e2 = _open(client, sample_report["id"]).json()
    e3 = _open(client, sample_report["id"]).json()

    # The first one is the creation of the report.
    assert [e2["seq"], e3["seq"]] == [2, 3]
    assert e2["prev_hash"]
    assert e3["prev_hash"] == e2["event_hash"]


def test_verify_audit_log_valid_chain(client, sample_report):
    _open(client, sample_report["id"])

    response = client.get("/api/v1/audit-log/verify")
    assert response.status_code == 200
    data = response.json()
    assert data["valid"] is True
    assert data["brokenSeqs"] == []
    assert data["eventsChecked"] == 2


def test_verify_audit_log_detects_tampering(client, db, sample_report):
    _open(client, sample_report["id"])
    _open(client, sample_report["id"])

    # Simulate someone editing a row directly in the database after the fact.
    event = db.query(AuditEvent).filter(AuditEvent.seq == 2).one()
    event.event_type = "tampered"
    db.commit()

    response = client.get("/api/v1/audit-log/verify")
    assert response.status_code == 200
    data = response.json()
    assert data["valid"] is False
    # The tampered row's own hash no longer matches, and every row chained
    # after it now has a mismatched prev_hash too.
    assert 2 in data["brokenSeqs"]
    assert 3 in data["brokenSeqs"]


def test_append_takes_advisory_lock_on_postgres():
    """Concurrent appends must serialise, or they collide on audit_events.seq."""
    from unittest.mock import MagicMock

    from app.audit import _lock_audit_chain

    db = MagicMock()
    db.get_bind.return_value.dialect.name = "postgresql"
    _lock_audit_chain(db)

    db.execute.assert_called_once()
    assert "pg_advisory_xact_lock" in str(db.execute.call_args[0][0])


def test_append_skips_advisory_lock_on_sqlite():
    """SQLite has no advisory locks - the statement would just error out."""
    from unittest.mock import MagicMock

    from app.audit import _lock_audit_chain

    db = MagicMock()
    db.get_bind.return_value.dialect.name = "sqlite"
    _lock_audit_chain(db)

    db.execute.assert_not_called()


def test_add_audit_event_requires_caller_commit(db):
    """add_audit_event() does not commit; a caller rollback discards the event."""
    add_audit_event(db, event_type="uncommitted_event")
    db.rollback()

    remaining = db.query(AuditEvent).filter(AuditEvent.event_type == "uncommitted_event").first()
    assert remaining is None


# ---------------------------------------------------------------------------
# Who did it, and nothing left out
# ---------------------------------------------------------------------------

SOMEBODY = "somebody-else"
ANNOTATION = {
    "studyId": "study-001",
    "seriesId": "series-1",
    "instanceId": "instance-1",
    "frameIndex": 0,
    "toolType": "rectangle",
    "handles": [{"x": 1, "y": 2}],
    "label": "Nodule",
    "category": "nodule",
    "actorId": SOMEBODY,
}


@pytest.fixture()
def login(client):
    with patch.dict(os.environ, {"AUTH_REQUIRED": "true"}):

        def _login(username: str, password: str):
            body = {"username": username, "password": password}
            return client.post("/api/v1/auth/login", json=body)

        yield _login


def _events(db, *types: str) -> list[AuditEvent]:
    db.expire_all()
    query = db.query(AuditEvent).filter(AuditEvent.event_type.in_(types))
    return query.order_by(AuditEvent.seq).all()


def test_annotation_changes_are_recorded_for_whoever_is_logged_in(
    client, db, login, seed_radiologist
):
    login("testradiologist", "radiopass")
    created = client.post("/api/v1/annotations", json=ANNOTATION).json()
    url = f"/api/v1/annotations/{created['id']}"
    moved = {"handles": [{"x": 9, "y": 9}], "actorId": SOMEBODY}
    client.patch(url, json=moved)
    verified = client.post(f"{url}/verify", json={"actorId": SOMEBODY}).json()

    assert created["createdBy"] == verified["verifiedBy"] == "testradiologist"
    # The new geometry used to be dropped without a word.
    assert client.get(url).json()["handles"][0]["x"] == 9

    client.delete(f"{url}?actor_id={SOMEBODY}")
    assert db.query(Annotation).count() == 0
    types = [
        "annotation_created",
        "annotation_updated",
        "annotation_verified",
        "annotation_deleted",
    ]
    events = _events(db, *types)
    assert [e.event_type for e in events] == types
    assert {e.actor_id for e in events} == {seed_radiologist}
    assert {e.metadata_json["annotation_id"] for e in events} == {created["id"]}


def test_actions_on_a_report_name_the_session_user(client, db, login, seed_radiologist):
    login("testradiologist", "radiopass")
    report = {"study_id": "study-001", "patient_id": "p", "findings_text": "Befund"}
    report_id = client.post("/api/v1/reports/create", json=report).json()["id"]
    base = f"/api/v1/reports/{report_id}"
    texts = {"report_id": report_id, "findings_text": "Befund", "requested_by": SOMEBODY}

    client.post("/api/v1/reports/qa-check", json=texts)
    client.post("/api/v1/reports/generate-impression", json=texts)
    audio = {"file": ("a.wav", b"audio", "audio/wav")}
    client.post("/api/v1/reports/asr-transcript", files=audio, data={"report_id": report_id})
    client.post("/api/v1/inference/queue", json=texts)
    segmentation = {"study_uid": "1.2", "series_uid": "1.2.3", "requested_by": SOMEBODY}
    client.post("/api/v1/segmentation/jobs", json=segmentation)
    review = client.post(f"{base}/request-review", json={"assignedTo": SOMEBODY}).json()
    client.post(f"{base}/reviews/{review['id']}/submit", json={"reviewComment": "ok"})

    assert review["requested_by"] == "testradiologist"
    types = {
        "report_created",
        "qa_check_run",
        "impression_generated",
        "asr_transcription",
        "inference_queued",
        "segmentation_queued",
        "peer_review_requested",
        "peer_review_submitted",
    }
    events = _events(db, *types)
    assert {e.event_type for e in events} == types
    assert {e.actor_id for e in events} == {seed_radiologist}

    listed = client.get(f"/api/v1/audit-log?report_id={report_id}").json()
    assert {e["actor_name"] for e in listed} == {"testradiologist"}


def test_logins_are_recorded_and_only_admins_see_them(
    client, db, login, seed_admin, seed_radiologist
):
    assert login("testradiologist", "wrong").status_code == 401
    assert login("my-secret-password", "x").status_code == 401
    assert login("testradiologist", "radiopass").status_code == 200
    assert client.get("/api/v1/audit-log").json() == []
    client.post("/api/v1/auth/logout")

    login("testadmin", "adminpass")
    events = list(reversed(client.get("/api/v1/audit-log").json()))
    assert [(e["event_type"], e["actor_id"], e["metadata"].get("reason")) for e in events] == [
        ("user_login_failed", None, "wrong_password"),
        ("user_login_failed", None, "unknown_user"),
        ("user_login", seed_radiologist, None),
        ("user_logout", seed_radiologist, None),
        ("user_login", seed_admin, None),
    ]
    # People type their password into the wrong field.
    assert "my-secret-password" not in str(events)


def test_admin_actions_are_recorded(client, db, login, seed_admin, monkeypatch):
    monkeypatch.setenv("PROMPT_CONFIG_ENABLED", "true")
    login("testadmin", "adminpass")
    client.post("/api/v1/annotations", json=ANNOTATION)

    account = {"username": "new", "password": "a-long-password", "role": "radiologist"}
    user_id = client.post("/api/v1/auth/users", json=account).json()["id"]
    rule = {"name": "Length", "rule_type": "min_length", "config": {"min_length": 5}}
    rule_id = client.post("/api/v1/qa-rules", json=rule).json()["id"]
    client.patch(f"/api/v1/qa-rules/{rule_id}", json={"is_active": False})
    client.delete(f"/api/v1/qa-rules/{rule_id}")
    prompt = {"templateText": "Text {{findings_text}}", "actorId": SOMEBODY}
    client.put("/api/v1/prompts/summary", json=prompt)
    assert client.post("/api/v1/training/export", json={"verifiedOnly": False}).status_code == 200
    client.post("/api/v1/training/manifest", json={"verifiedOnly": False})

    types = [
        "user_created",
        "qa_rule_created",
        "qa_rule_updated",
        "qa_rule_deleted",
        "prompt_updated",
        "training_data_exported",
        "training_manifest_created",
    ]
    events = _events(db, *types)
    assert [e.event_type for e in events] == types
    assert {e.actor_id for e in events} == {seed_admin}
    assert events[0].metadata_json["user_id"] == user_id
    assert events[2].metadata_json["is_active"] is False
    assert events[5].metadata_json["study_ids"] == ["study-001"]
    assert client.get("/api/v1/audit-log/verify").json()["valid"] is True
