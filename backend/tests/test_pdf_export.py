"""The PDF export renders report text verbatim, whatever characters it contains."""

from __future__ import annotations

import re
from datetime import UTC, datetime

import pytest

from app.models import Report
from app.pdf_export import build_pdf_export


@pytest.fixture(autouse=True)
def _readable_page_streams(monkeypatch):
    monkeypatch.setattr("reportlab.rl_config.pageCompression", 0)


def _report(**overrides) -> Report:
    values = {
        "id": "rep-1",
        "study_id": "study-1",
        "patient_id": "pat-1",
        "status": "finalized",
        "findings_text": "",
        "impression_text": "",
        "qa_status": "pass",
        "qa_warnings": [],
        "approved_by": None,
        "approved_at": None,
        "created_at": datetime(2026, 12, 22, tzinfo=UTC),
        "updated_at": datetime(2026, 12, 22, tzinfo=UTC),
    }
    return Report(**{**values, **overrides})


def _page_text(report: Report) -> str:
    """The drawn text. Reportlab splits a line at every escaped character."""
    pdf, _ = build_pdf_export(report)
    return b"".join(re.findall(rb"\((.*?)\) Tj", pdf)).decode("latin-1")


def test_comparisons_reach_the_page():
    text = _page_text(
        _report(
            findings_text="Rundherd <5 mm rechts, zweiter Herd >10 mm links.",
            impression_text="Abstand <b 5 mm & stabil",
        )
    )

    assert "Rundherd <5 mm rechts, zweiter Herd >10 mm links." in text
    assert "Abstand <b 5 mm & stabil" in text


def test_markup_is_printed_rather_than_interpreted():
    text = _page_text(
        _report(
            id="rep<i>1",
            findings_text="<b>fett</b>",
            qa_warnings=["Grenzwert </para> >3"],
            approved_by="Dr. <A> & Partner",
        )
    )

    assert "<b>fett</b>" in text
    assert "Grenzwert </para> >3" in text
    assert "Digital signiert von: Dr. <A> & Partner" in text
    assert "Report-ID: rep<i>1" in text
