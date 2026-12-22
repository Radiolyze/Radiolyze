"""Critical finding detection, alerting and acknowledgement.

Holds the business logic that previously lived inline in the
``/api/v1/reports/{report_id}/check-critical`` and ``critical-alerts`` route
handlers. HTTP concerns (status-code translation, WebSocket broadcasts) remain
in ``app.api.reports``, which delegates the domain work here.
"""

from __future__ import annotations

from sqlalchemy.orm import Session

from ..audit import add_audit_event
from ..critical_findings import detect_critical_findings
from ..models import CriticalFindingAlert, QARule, Report, User
from ..schemas import CriticalFindingAlertResponse
from ..utils.time import utc_now
from .exceptions import ConflictError, NotFoundError, ValidationError
from .report_lock import is_final, load_for_write


class CriticalFindingService:
    def __init__(self, db: Session) -> None:
        self.db = db

    # ------------------------------------------------------------------
    # Serialization
    # ------------------------------------------------------------------
    @staticmethod
    def serialize(alert: CriticalFindingAlert) -> CriticalFindingAlertResponse:
        return CriticalFindingAlertResponse(
            id=alert.id,
            report_id=alert.report_id,
            finding_type=alert.finding_type,
            severity=alert.severity,
            matched_text=alert.matched_text,
            notified_at=alert.notified_at,
            acknowledged_by=alert.acknowledged_by,
            acknowledged_at=alert.acknowledged_at,
        )

    # ------------------------------------------------------------------
    # Queries
    # ------------------------------------------------------------------
    def list_for_report(self, report_id: str) -> list[CriticalFindingAlert]:
        return (
            self.db.query(CriticalFindingAlert)
            .filter(CriticalFindingAlert.report_id == report_id)
            .order_by(CriticalFindingAlert.notified_at.desc())
            .all()
        )

    # Mutations
    # ------------------------------------------------------------------
    def check(self, report_id: str) -> tuple[list[CriticalFindingAlert], bool]:
        """Bring the alerts of a report in line with its saved text.

        Returns all its alerts and whether there are new ones. Can be repeated:
        a finding is reported once. A signed report keeps the alerts it has.
        """
        report = load_for_write(self.db, report_id)
        if not report:
            raise NotFoundError(f"Report {report_id} not found")
        has_new = False if is_final(report) else self.sync(report)
        self.db.commit()
        return self.list_for_report(report_id), has_new

    def sync(self, report: Report) -> bool:
        """Add alerts for new findings, drop open ones the text no longer has.

        Needs the report's row lock and leaves the commit to the caller. Returns
        whether alerts were added. Acknowledged ones stay as they are.
        """
        rules = self.db.query(QARule).filter(QARule.is_active).all()
        detected = {
            item["finding_type"]: item
            for item in detect_critical_findings(
                report.findings_text, report.impression_text, rules
            )
        }
        known = self.list_for_report(report.id)
        now = utc_now()

        for alert in known:
            if alert.acknowledged_at is None and alert.finding_type not in detected:
                self._audit("critical_finding_withdrawn", alert, report.study_id)
                self.db.delete(alert)

        new = [
            item for name, item in detected.items() if name not in {a.finding_type for a in known}
        ]
        for item in new:
            alert = CriticalFindingAlert(
                report_id=report.id,
                finding_type=item["finding_type"],
                severity=item["severity"],
                matched_text=item["matched_text"],
                notified_at=now,
            )
            self.db.add(alert)
            # Flushed per alert so the generated id is available for the audit
            # event that references it.
            self.db.flush()
            self._audit("critical_finding_detected", alert, report.study_id)
        self.db.flush()
        return bool(new)

    def acknowledge(
        self,
        report_id: str,
        alert_id: str,
        *,
        user: User | None,
        claimed_name: str | None = None,
    ) -> CriticalFindingAlert:
        """Acknowledge an alert once; a second attempt is a conflict.

        The session decides who does; ``claimed_name`` counts only without one.
        """
        # The report's lock keeps a check from dropping the alert meanwhile.
        report = load_for_write(self.db, report_id)
        alert = self.db.get(CriticalFindingAlert, alert_id)
        if not alert or alert.report_id != report_id:
            raise NotFoundError(f"Alert {alert_id} not found")
        if alert.acknowledged_at:
            raise ConflictError("Alert already acknowledged")
        name = user.username if user is not None else (claimed_name or "").strip()
        if not name:
            raise ValidationError("A name is required", status_code=422)

        alert.acknowledged_by = name
        alert.acknowledged_at = utc_now()
        self._audit(
            "critical_finding_acknowledged",
            alert,
            report.study_id if report else None,
            actor_id=user.id if user is not None else name,
        )
        self.db.commit()
        return alert

    def _audit(
        self,
        event_type: str,
        alert: CriticalFindingAlert,
        study_id: str | None,
        *,
        actor_id: str = "system",
    ) -> None:
        add_audit_event(
            self.db,
            event_type=event_type,
            actor_id=actor_id,
            report_id=alert.report_id,
            study_id=study_id,
            metadata={
                "alert_id": alert.id,
                "finding_type": alert.finding_type,
                "severity": alert.severity,
            },
            timestamp=utc_now(),
            source="api",
        )
