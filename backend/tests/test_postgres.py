"""What only a database with several writers can show.

Skipped on SQLite. To run them, and all other tests, against Postgres, set
TEST_DATABASE_URL to an empty database; its tables are dropped after each test.
"""

from __future__ import annotations

import threading
import time
from concurrent.futures import ThreadPoolExecutor

import pytest

from app.audit import add_audit_event, verify_audit_chain
from app.db import engine
from app.models import AuditEvent, Report
from app.schemas import ReportUpdateRequest
from app.services.exceptions import ConflictError
from app.services.report_lock import load_for_write
from app.services.report_service import ReportService
from tests.conftest import TestSession

pytestmark = pytest.mark.skipif(
    engine.dialect.name != "postgresql", reason="needs TEST_DATABASE_URL"
)


def test_parallel_writers_leave_one_unbroken_audit_chain(db):
    writers, events = 8, 5
    start = threading.Barrier(writers)

    def write(writer: int) -> None:
        with TestSession() as session:
            start.wait()
            for number in range(events):
                add_audit_event(session, event_type=f"event-{writer}-{number}")
                session.commit()

    with ThreadPoolExecutor(writers) as pool:
        list(pool.map(write, range(writers)))

    numbers = [seq for (seq,) in db.query(AuditEvent.seq).order_by(AuditEvent.seq)]
    assert numbers == list(range(1, writers * events + 1))
    assert verify_audit_chain(db) == (True, [])


def test_an_edit_waits_for_a_signature_and_is_then_refused(sample_report):
    report_id = sample_report["id"]
    outcome: list[object] = []

    def edit() -> None:
        with TestSession() as session:
            try:
                ReportService(session).update(
                    report_id,
                    ReportUpdateRequest(findings_text="Changed after signing"),
                    actor_id=None,
                )
                outcome.append("saved")
            except ConflictError as exc:
                outcome.append(exc)

    with TestSession() as signing:
        report = load_for_write(signing, report_id)
        assert report is not None
        editor = threading.Thread(target=edit)
        editor.start()
        time.sleep(0.5)
        assert outcome == []  # It waits instead of reading the draft.
        report.status = "finalized"
        signing.commit()
    editor.join(timeout=10)

    assert isinstance(outcome[0], ConflictError)
    with TestSession() as session:
        stored = session.get(Report, report_id)
        assert stored is not None
        assert stored.findings_text == sample_report["findings_text"]
