"""The one rule every writer of a report follows: a signed report is closed."""

from __future__ import annotations

from sqlalchemy.orm import Session

from ..models import Report

# "approved" is no longer written, but older rows may carry it.
FINAL_STATUSES = frozenset({"approved", "finalized"})


def is_final(report: Report) -> bool:
    return report.status in FINAL_STATUSES


def load_for_write(db: Session, report_id: str) -> Report | None:
    """Load a report and hold its row until the transaction ends.

    Without the lock, a writer that read the report as a draft could still
    commit after someone else signed it. Take it before ``add_audit_event``,
    which locks the audit chain: every path must use the same order. SQLite
    ignores the row lock.
    """
    return db.get(Report, report_id, with_for_update=True, populate_existing=True)
