"""Signing a report: who signs, what is signed, and that it stays that way."""

from __future__ import annotations

import io

import pydicom
import pytest

from app import tasks
from app.models import AuditEvent, QARule, Report, ReportRevision
from app.utils.time import utc_now

from .conftest import token_for_new_user

FINDINGS = "Kein Infiltrat, kein Erguss, kein Pneumothorax. Herz normal gross."
IMPRESSION = "Unauffälliger Thorax."


@pytest.fixture()
def draft(client) -> dict:
    response = client.post(
        "/api/v1/reports/create",
        json={
            "study_id": "study-1",
            "patient_id": "patient-1",
            "findings_text": FINDINGS,
            "impression_text": IMPRESSION,
        },
    )
    assert response.status_code == 200, response.text
    return response.json()


@pytest.fixture()
def alice() -> dict[str, str]:
    return {"Authorization": f"Bearer {token_for_new_user('alice')}"}


def _open(client, report_id: str, headers: dict[str, str]) -> None:
    """Have the report on screen, like the workspace reports it."""
    url = f"/api/v1/reports/{report_id}"
    version = client.get(url, headers=headers).json()["version"]
    response = client.post(f"{url}/views", json={"version": version}, headers=headers)
    assert response.status_code == 204, response.text


@pytest.fixture()
def signed(client, draft, alice) -> dict:
    _open(client, draft["id"], alice)
    response = client.post(f"/api/v1/reports/{draft['id']}/finalize", json={}, headers=alice)
    assert response.status_code == 200, response.text
    return response.json()


def _text(client, report_id: str) -> tuple[str, str]:
    report = client.get(f"/api/v1/reports/{report_id}").json()
    return report["findings_text"], report["impression_text"]


# --- Who signs ----------------------------------------------------------------


def test_the_session_signs_whatever_name_the_client_sends(client, db, draft, alice):
    _open(client, draft["id"], alice)
    response = client.post(
        f"/api/v1/reports/{draft['id']}/finalize",
        json={"approvedBy": "Dr. Bob", "signature": "Dr. Bob"},
        headers=alice,
    )

    assert response.json()["approved_by"] == "alice"
    event = db.query(AuditEvent).filter(AuditEvent.event_type == "report_approved").one()
    assert event.metadata_json["signature"] == "alice"
    assert event.actor_id not in (None, "Dr. Bob")


def test_without_a_session_a_name_is_required(client, draft):
    url = f"/api/v1/reports/{draft['id']}/finalize"
    assert client.post(url, json={"approvedBy": "  "}).status_code == 422
    assert client.post(url, json={"approvedBy": "Dr. Dev"}).json()["approved_by"] == "Dr. Dev"


# --- What can be signed -------------------------------------------------------


@pytest.mark.parametrize("missing", ["findings_text", "impression_text"])
def test_an_incomplete_report_cannot_be_signed(client, draft, alice, missing):
    client.patch(f"/api/v1/reports/{draft['id']}", json={missing: "  "})
    _open(client, draft["id"], alice)

    response = client.post(f"/api/v1/reports/{draft['id']}/finalize", json={}, headers=alice)

    assert response.status_code == 422
    report = client.get(f"/api/v1/reports/{draft['id']}").json()
    assert (report["status"], report["qa_status"]) == ("draft", "fail")


def test_custom_rules_do_not_allow_an_empty_report(client, db, draft, alice):
    """Active rules replace the built-in checks, which is where emptiness was caught."""
    now = utc_now()
    db.add(
        QARule(
            name="Length",
            rule_type="min_length",
            config_json={"target": "findings", "min_length": 1},
            severity="warn",
            is_active=True,
            created_at=now,
            updated_at=now,
        )
    )
    db.commit()
    client.patch(f"/api/v1/reports/{draft['id']}", json={"impression_text": ""})
    _open(client, draft["id"], alice)

    response = client.post(f"/api/v1/reports/{draft['id']}/finalize", json={}, headers=alice)

    assert response.status_code == 422
    assert "Impression fehlt" in response.json()["detail"]


def test_qa_runs_on_the_stored_text_not_on_what_the_client_checked(client, draft, alice):
    client.patch(f"/api/v1/reports/{draft['id']}", json={"impression_text": ""})
    _open(client, draft["id"], alice)
    checked = client.post(
        "/api/v1/reports/qa-check",
        json={"report_id": draft["id"], "findings_text": FINDINGS, "impression_text": IMPRESSION},
    )
    assert checked.json()["passes"] is True

    response = client.post(f"/api/v1/reports/{draft['id']}/finalize", json={}, headers=alice)

    assert response.status_code == 422


@pytest.mark.parametrize("status", ["finalized", "approved"])
def test_finalize_is_the_only_way_to_a_signed_report(client, draft, status):
    patched = client.patch(f"/api/v1/reports/{draft['id']}", json={"status": status})
    created = client.post(
        "/api/v1/reports/create", json={"study_id": "s", "patient_id": "p", "status": status}
    )

    assert (patched.status_code, created.status_code) == (422, 422)
    assert client.get(f"/api/v1/reports/{draft['id']}").json()["status"] == "pending"


# --- Only what the signer had open --------------------------------------------


def _finalize(client, report_id: str, headers: dict[str, str]) -> int:
    return client.post(
        f"/api/v1/reports/{report_id}/finalize", json={}, headers=headers
    ).status_code


def test_a_report_must_be_opened_before_it_is_signed(client, db, draft, alice):
    bob = {"Authorization": f"Bearer {token_for_new_user('bob')}"}
    _open(client, draft["id"], bob)

    assert _finalize(client, draft["id"], alice) == 409, "someone else opened it"
    assert client.get("/api/v1/reports", headers=alice).json()[0]["viewed_version"] is None

    _open(client, draft["id"], alice)
    listed = client.get("/api/v1/reports", headers=alice).json()[0]
    assert listed["viewed_version"] == listed["version"]
    assert _finalize(client, draft["id"], alice) == 200
    event = db.query(AuditEvent).filter(AuditEvent.event_type == "report_approved").one()
    assert event.metadata_json["viewed_at"]


def test_a_change_by_someone_else_has_to_be_opened_again(client, draft, alice):
    _open(client, draft["id"], alice)
    bob = {"Authorization": f"Bearer {token_for_new_user('bob')}"}
    url = f"/api/v1/reports/{draft['id']}"
    client.patch(url, json={"impression_text": "Neu."}, headers=bob)

    assert _finalize(client, draft["id"], alice) == 409
    client.post(f"{url}/views", json={"version": draft["version"]}, headers=alice)
    assert _finalize(client, draft["id"], alice) == 409, "an outdated copy does not count"

    _open(client, draft["id"], alice)
    client.post(f"{url}/views", json={"version": draft["version"]}, headers=alice)
    assert _finalize(client, draft["id"], alice) == 200, "a late request undoes nothing"


def test_whoever_writes_the_change_knows_the_text(client, draft, alice):
    _open(client, draft["id"], alice)
    client.patch(f"/api/v1/reports/{draft['id']}", json={"impression_text": "Neu."}, headers=alice)
    assert _finalize(client, draft["id"], alice) == 200


def test_changing_half_an_unopened_report_is_not_opening_it(client, draft, alice):
    client.patch(f"/api/v1/reports/{draft['id']}", json={"impression_text": "Neu."}, headers=alice)
    assert _finalize(client, draft["id"], alice) == 409


def test_a_view_needs_an_existing_report(client, alice):
    response = client.post("/api/v1/reports/none/views", json={"version": "x"}, headers=alice)
    assert response.status_code == 404


# --- Which version is signed --------------------------------------------------


def test_only_the_version_on_screen_can_be_signed_or_replaced(client, draft, alice):
    url = f"/api/v1/reports/{draft['id']}"
    changed = client.patch(url, json={"impression_text": "Neuer Text."}).json()
    stale = {**alice, "If-Match": f'"{draft["version"]}"'}

    assert client.post(f"{url}/finalize", json={}, headers=stale).status_code == 409
    assert client.patch(url, json={"impression_text": "x"}, headers=stale).status_code == 409
    assert _text(client, draft["id"])[1] == "Neuer Text."

    _open(client, draft["id"], alice)
    current = {**alice, "If-Match": f'"{changed["version"]}"'}
    assert client.post(f"{url}/finalize", json={}, headers=current).status_code == 200


def test_the_version_only_moves_with_the_text(client, draft):
    """QA, dictation and AI jobs touch the row without changing what is signed."""
    client.post("/api/v1/reports/qa-check", json={"report_id": draft["id"]})
    client.post("/api/v1/inference/queue", json={"report_id": draft["id"]})

    report = client.get(f"/api/v1/reports/{draft['id']}").json()
    assert report["status"] == "in_progress"
    assert report["version"] == draft["version"]


def test_a_repeated_save_is_not_a_conflict(client, db, draft):
    """The client retries when the answer to a successful save got lost."""
    headers = {"If-Match": draft["version"]}
    body = {"impression_text": "Neuer Text."}
    url = f"/api/v1/reports/{draft['id']}"

    first = client.patch(url, json=body, headers=headers)
    second = client.patch(url, json=body, headers=headers)

    assert (first.status_code, second.status_code) == (200, 200)
    assert first.json()["version"] == second.json()["version"]
    assert db.query(ReportRevision).count() == 1


def test_new_text_needs_a_new_qa_verdict(client, draft):
    body = {"report_id": draft["id"], "findings_text": FINDINGS, "impression_text": IMPRESSION}
    client.post("/api/v1/reports/qa-check", json=body)
    url = f"/api/v1/reports/{draft['id']}"

    assert client.get(url).json()["qa_status"] == "pass"
    assert client.patch(url, json={"impression_text": "Neu."}).json()["qa_status"] == "pending"


# --- A signed report stays as it is -------------------------------------------


@pytest.mark.parametrize(
    "body",
    [
        {"findings_text": "x"},
        {"impression_text": "x"},
        {"status": "draft"},
        {"structuredData": {"a": 1}},
    ],
)
def test_a_signed_report_cannot_be_edited(client, signed, alice, body):
    url = f"/api/v1/reports/{signed['id']}"
    assert client.patch(url, json=body, headers=alice).status_code == 409
    assert client.get(url, headers=alice).json() == signed


def test_a_signed_report_cannot_be_signed_again(client, signed):
    headers = {"Authorization": f"Bearer {token_for_new_user('bob')}"}
    response = client.post(f"/api/v1/reports/{signed['id']}/finalize", json={}, headers=headers)
    assert response.status_code == 409
    assert client.get(f"/api/v1/reports/{signed['id']}").json()["approved_by"] == "alice"


def test_ai_and_qa_leave_a_signed_report_alone(client, signed):
    report_id = signed["id"]
    client.post("/api/v1/reports/qa-check", json={"report_id": report_id, "findings_text": ""})
    client.post(
        "/api/v1/reports/generate-impression",
        json={"report_id": report_id, "findings_text": "Rundherd."},
    )
    job = client.post("/api/v1/inference/queue", json={"report_id": report_id}).json()
    payload = {"job_id": job["job_id"], "report_id": report_id, "findings_text": "Rundherd."}
    tasks.run_inference_job(payload)

    report = client.get(f"/api/v1/reports/{report_id}").json()
    kept = ("status", "findings_text", "impression_text", "qa_status", "qa_warnings", "updated_at")
    assert {k: report[k] for k in kept} == {k: signed[k] for k in kept}


def test_a_job_queued_from_a_stale_draft_does_not_reopen_the_report(client, db, draft, alice):
    """The report is signed between loading it for the job and storing the job."""
    from unittest.mock import patch

    from app.services.inference_service import InferenceService

    _open(client, draft["id"], alice)

    def sign_meanwhile(*_args, **_kwargs):
        client.post(f"/api/v1/reports/{draft['id']}/finalize", json={}, headers=alice)

    with patch.object(InferenceService, "find_active_duplicate", side_effect=sign_meanwhile):
        client.post("/api/v1/inference/queue", json={"report_id": draft["id"]})

    db.expire_all()
    assert db.get(Report, draft["id"]).status == "finalized"


# --- Addenda ------------------------------------------------------------------


def test_an_addendum_supplements_a_signed_report(client, db, signed):
    headers = {"Authorization": f"Bearer {token_for_new_user('bob')}"}
    url = f"/api/v1/reports/{signed['id']}"

    response = client.post(
        f"{url}/addenda", json={"text": "Herd ist <5 mm.", "author": "Dr. X"}, headers=headers
    )

    assert response.status_code == 200, response.text
    report = client.get(url).json()
    assert report == response.json()
    assert [(a["text"], a["author_name"]) for a in report["addenda"]] == [
        ("Herd ist <5 mm.", "bob")
    ]
    assert (report["findings_text"], report["approved_by"]) == (FINDINGS, "alice")
    listed = client.get("/api/v1/reports").json()
    assert listed[0]["addenda"] == report["addenda"]
    assert db.query(AuditEvent).filter_by(event_type="report_addendum_added").count() == 1


def test_a_draft_is_edited_rather_than_supplemented(client, draft, alice):
    url = f"/api/v1/reports/{draft['id']}/addenda"
    assert client.post(url, json={"text": "Nachtrag"}, headers=alice).status_code == 409


def test_an_empty_addendum_is_refused(client, signed, alice):
    url = f"/api/v1/reports/{signed['id']}/addenda"
    assert client.post(url, json={"text": " <b></b> "}, headers=alice).status_code == 422


def test_exports_carry_the_addendum(client, signed, alice):
    url = f"/api/v1/reports/{signed['id']}"
    client.post(f"{url}/addenda", json={"text": "Seite korrigiert: links."}, headers=alice)

    sections = client.get(f"{url}/export-sr?format=json").json()["sections"]
    assert sections[-1]["title"] == "Addendum"
    assert sections[-1]["text"].startswith("Seite korrigiert: links.\n\nalice, ")

    binary = client.get(f"{url}/export-sr?format=dicom").content
    items = pydicom.dcmread(io.BytesIO(binary)).ContentSequence[0].ContentSequence
    assert items[-1].ConceptNameCodeSequence[0].CodeMeaning == "Addendum Document"
    assert items[-1].TextValue.startswith("Seite korrigiert: links.")
