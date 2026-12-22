"""Critical findings: what counts as one, and the life of an alert."""

from __future__ import annotations

import pytest

from app.critical_findings import detect_critical_findings
from app.models import AuditEvent, QARule

REPORTS = "/api/v1/reports"


def _types(findings: str, impression: str = "", rules: list[QARule] | None = None) -> list[str]:
    return [f["finding_type"] for f in detect_critical_findings(findings, impression, rules)]


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("Pneumothorax rechts.", ["Pneumothorax"]),
        ("Hämatopneumothorax links.", ["Pneumothorax"]),
        ("Kleiner PTX apikal.", ["Pneumothorax"]),
        ("Spannungspneumothorax links.", ["Spannungspneumothorax"]),
        ("Tension pneumothorax.", ["Tension Pneumothorax"]),
        ("Lungenembolie beidseits.", ["Lungenembolie"]),
        ("Lungenarterienembolie rechts.", ["Lungenembolie"]),
        ("Lungenarterien-Embolie rechts.", ["Lungenembolie"]),
        ("Zentrale Pulmonalarterienembolie.", ["Lungenembolie"]),
        ("Segmentale LAE im Unterlappen.", ["Lungenembolie"]),
        ("Acute pulmonary emboli.", ["Pulmonary Embolism"]),
        ("Pulmonary artery embolism.", ["Pulmonary Embolism"]),
        ("Aortendissektion Typ A.", ["Aortendissektion"]),
        ("Typ-B-Dissektion.", ["Aortendissektion"]),
        ("Dissektion der thorakalen Aorta.", ["Aortendissektion"]),
        ("Dissection of the ascending aorta.", ["Aortic Dissection"]),
        ("Subarachnoidalblutung.", ["Intrakranielle Blutung"]),
        ("Hirnblutung links frontal.", ["Intrakranielle Blutung"]),
        ("Kleinhirnblutung.", ["Intrakranielle Blutung"]),
        ("Subdurales Hämatom links.", ["Intrakranielle Blutung"]),
        ("Subduralhaematom links.", ["Intrakranielle Blutung"]),
        ("Intrazerebrale Einblutung.", ["Intrakranielle Blutung"]),
        ("Subarachnoid haemorrhage.", ["Intracranial Hemorrhage"]),
        ("Acute subdural hematoma.", ["Intracranial Hemorrhage"]),
        ("Mediainfarkt links.", ["Schlaganfall"]),
        ("Ischämischer Insult.", ["Schlaganfall"]),
        ("Acute stroke detected", ["Stroke"]),
        ("Cerebellar infarction.", ["Stroke"]),
        ("Perikarderguss.", ["Perikarderguss"]),
        ("Herzbeuteltamponade.", ["Perikarderguss"]),
        ("Cardiac tamponade.", ["Pericardial Effusion"]),
        ("Freie intraabdominelle Luft.", ["Freie abdominelle Luft"]),
        ("Pneumoperitoneum.", ["Freie abdominelle Luft"]),
        ("Free intraperitoneal air.", ["Free Abdominal Air"]),
        ("Normalbefund. Stroke volume 70 ml.", []),
        # Ambiguous in lower case or altogether
        ("PE nicht erforderlich.", []),
    ],
)
def test_names_and_synonyms(text, expected):
    assert _types(text) == expected


@pytest.mark.parametrize(
    "text",
    [
        "Kein Pneumothorax.",
        "Rechts kein Pneumothorax.",
        "KEIN PNEUMOTHORAX.",
        "Kein Hinweis auf einen Pneumothorax.",
        "Ohne Nachweis eines Pneumothorax.",
        "Kein Pleuraerguss oder Pneumothorax.",
        "Kein Infiltrat, Erguss oder Pneumothorax.",
        "Kein Infiltrat, Pneumothorax oder Erguss.",
        "Weder Erguss noch Pneumothorax.",
        "Kein Erguss, kein Pneumothorax.",
        "Pneumothorax nicht nachweisbar.",
        "Pneumothorax rechts ist nicht mehr nachweisbar.",
        "Ein Pneumothorax konnte ausgeschlossen werden.",
        "Pneumothorax: nein",
        "No pneumothorax.",
        "No evidence of acute pulmonary embolism.",
        "No pleural effusion or pneumothorax.",
        "No effusion, consolidation, or pneumothorax.",
        "No effusion, pneumothorax, or consolidation.",
        "No acute intracranial hemorrhage or stroke.",
        "Kein Hinweis auf eine akute intrakranielle Blutung oder einen Schlaganfall.",
        "Pneumothorax is not seen.",
        "Pneumothorax was ruled out.",
        "Kein Spannungspneumothorax.",
    ],
)
def test_a_finding_that_is_ruled_out_raises_no_alert(text):
    assert _types(text) == []


@pytest.mark.parametrize(
    "text",
    [
        # Another finding is absent, this one is not
        "Kein Erguss, Pneumothorax rechts.",
        "Kein Erguss, Pneumothorax rechts oder beidseits.",
        "Kein Erguss, kleiner Pneumothorax oder Bulla.",
        "Keine Fraktur bei Pneumothorax.",
        "Kein Erguss. Pneumothorax rechts.",
        "Kein Erguss\nPneumothorax rechts",
        "Kein Erguss Pneumothorax rechts",
        "Kein Erguss, aber Pneumothorax.",
        "Kein Erguss, noch Pneumothorax rechts.",
        "Es besteht noch ein Pneumothorax.",
        "Pneumothorax rechts, Fraktur ausgeschlossen.",
        "Pneumothorax rechts Fraktur ausgeschlossen.",
        "Rechts kein, links Pneumothorax.",
        "Kein Pneumothorax rechts, links Pneumothorax.",
        "No effusion, pneumothorax on the right.",
        # Something about it is absent, not the finding
        "Keine Zunahme des Pneumothorax.",
        "No change in pneumothorax.",
        "Kein großer Pneumothorax.",
        "Kein neuer Pneumothorax.",
        "No significant pneumothorax.",
        "Ohne Zweifel Pneumothorax.",
        "Pneumothorax ohne Spannungspneumothorax.",
        # Not certain
        "Pneumothorax nicht ausgeschlossen.",
        "Pneumothorax nicht sicher auszuschließen.",
        "Kein Pneumothorax erkennbar, jedoch nicht auszuschließen.",
        "Kein sicherer Ausschluss eines Pneumothorax.",
        "Pneumothorax cannot be excluded.",
        "Verdacht auf Pneumothorax.",
    ],
)
def test_every_doubt_counts_as_a_finding(text):
    assert _types(text) == ["Pneumothorax"]


def test_findings_and_impression_are_judged_separately():
    assert _types("Kein", "Pneumothorax rechts.") == ["Pneumothorax"]
    assert _types("Pneumothorax rechts.", "Kein Pneumothorax.") == ["Pneumothorax"]
    assert _types("Pneumothorax rechts.", "Pneumothorax.") == ["Pneumothorax"]


def _rule(keyword: str, name: str) -> QARule:
    return QARule(
        name=name,
        rule_type="critical_finding",
        severity="critical",
        is_active=True,
        config_json={"keyword": keyword},
    )


def test_custom_rules_come_first_and_know_negation():
    assert _types("Fraktur des Femurs", rules=[_rule("fraktur", "Fraktur")]) == ["Fraktur"]
    assert _types("Keine Fraktur", rules=[_rule("fraktur", "Fraktur")]) == []
    custom = _rule("pneumothorax", "Custom")
    assert _types("Pneumothorax rechts", rules=[custom]) == ["Custom"]


# ---------------------------------------------------------------------------
# Alerts
# ---------------------------------------------------------------------------


def _write(client, report_id: str, findings: str, impression: str = "Siehe Befund.") -> None:
    payload = {"findings_text": findings, "impression_text": impression}
    assert client.patch(f"{REPORTS}/{report_id}", json=payload).status_code == 200


def _check(client, report_id: str) -> list[dict]:
    response = client.post(f"{REPORTS}/{report_id}/check-critical")
    assert response.status_code == 200
    return response.json()


def _acknowledge(client, alert: dict, name: str | None = "dr-mueller"):
    return client.patch(
        f"{REPORTS}/{alert['report_id']}/critical-alerts/{alert['id']}/acknowledge",
        json={"acknowledgedBy": name},
    )


def _finalize(client, report_id: str):
    return client.post(f"{REPORTS}/{report_id}/finalize", json={"approvedBy": "dr-mueller"})


def test_checking_again_adds_nothing(client, sample_report):
    report_id = sample_report["id"]
    assert _check(client, report_id) == []

    _write(client, report_id, "Großer Pneumothorax rechts. Aortendissektion Typ A.")
    first = _check(client, report_id)
    assert {a["finding_type"] for a in first} == {"Pneumothorax", "Aortendissektion"}
    assert _check(client, report_id) == first
    assert client.get(f"{REPORTS}/{report_id}/critical-alerts").json() == first


def test_a_corrected_text_withdraws_open_alerts_only(client, db, sample_report):
    report_id = sample_report["id"]
    _write(client, report_id, "Pneumothorax rechts. Perikarderguss.")
    alerts = {a["finding_type"]: a for a in _check(client, report_id)}
    assert _acknowledge(client, alerts["Pneumothorax"]).status_code == 200

    _write(client, report_id, "Kein Pneumothorax, kein Perikarderguss.")
    assert [a["finding_type"] for a in _check(client, report_id)] == ["Pneumothorax"]
    events = db.query(AuditEvent).filter_by(event_type="critical_finding_withdrawn").all()
    assert [e.metadata_json["finding_type"] for e in events] == ["Perikarderguss"]


def test_a_report_cannot_be_signed_before_its_findings_are_acknowledged(client, sample_report):
    report_id = sample_report["id"]
    _write(client, report_id, "Pneumothorax rechts, ein Befund mit ausreichend Text.")

    refused = _finalize(client, report_id)
    assert refused.status_code == 422
    assert "Pneumothorax" in refused.json()["detail"]

    # The refusal itself created the alert, no client had to ask for a check.
    [alert] = client.get(f"{REPORTS}/{report_id}/critical-alerts").json()
    assert _acknowledge(client, alert).status_code == 200
    assert _finalize(client, report_id).status_code == 200


def test_a_signed_report_gets_no_new_alerts(client, db, sample_report):
    from app.models import Report

    report = db.get(Report, sample_report["id"])
    report.findings_text = "Pneumothorax rechts."
    report.status = "finalized"
    db.commit()
    assert _check(client, report.id) == []


def test_acknowledging_twice_is_a_conflict(client, sample_report):
    _write(client, sample_report["id"], "Pneumothorax rechts")
    [alert] = _check(client, sample_report["id"])

    data = _acknowledge(client, alert).json()
    assert data["acknowledged_by"] == "dr-mueller"
    assert data["acknowledged_at"] is not None
    assert _acknowledge(client, alert, "dr-schmidt").status_code == 409


def test_without_a_login_a_name_is_required(client, sample_report):
    _write(client, sample_report["id"], "Pneumothorax rechts")
    [alert] = _check(client, sample_report["id"])
    assert _acknowledge(client, alert, " ").status_code == 422
