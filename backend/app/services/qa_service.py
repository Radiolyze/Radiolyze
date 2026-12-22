"""Quality-assurance checks on a report's findings and impression.

Holds the business logic that previously lived inline in the
``/api/v1/reports/qa-check`` route handler: choosing between the configured
``QARule`` rows and the built-in fallback checks, deriving the pass/warn/fail
verdict, and persisting the result onto the report plus its audit trail. HTTP
concerns (the response model, the WebSocket broadcast) stay in
``app.api.reports``.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime

from sqlalchemy.orm import Session

from ..audit import add_audit_event
from ..mock_logic import run_qa_checks
from ..models import QACheckResult, QARule, Report
from ..qa_engine import evaluate_rules
from ..schemas import QACheck, QACheckRequest
from ..utils.hashing import compute_text_hash
from ..utils.time import utc_now
from .report_lock import is_final, load_for_write

# Identifies the rules engine in the audit trail, so a stored result can be
# traced back to the logic that produced it.
ENGINE_VERSION = "qa-rules-v1"


@dataclass(frozen=True)
class QAResult:
    checks: list[QACheck]
    warnings: list[str]
    failures: list[str]
    quality_score: float
    status: str
    persisted: bool

    @property
    def passes(self) -> bool:
        return not self.failures


class QAService:
    def __init__(self, db: Session) -> None:
        self.db = db

    # ------------------------------------------------------------------
    # Evaluation
    # ------------------------------------------------------------------
    def evaluate(
        self, findings_text: str | None, impression_text: str | None
    ) -> tuple[list[QACheck], list[str], list[str], float]:
        """Run the configured rules, falling back to the built-in checks.

        Any active ``QARule`` rows replace the hardcoded logic wholesale rather
        than adding to it — a deployment that configures its own rules gets
        exactly those.
        """
        active_rules = self.db.query(QARule).filter(QARule.is_active).all()
        if active_rules:
            return evaluate_rules(active_rules, findings_text or "", impression_text or "")
        return run_qa_checks(findings_text, impression_text)

    @staticmethod
    def derive_status(warnings: list[str], failures: list[str]) -> str:
        if failures:
            return "fail"
        if warnings:
            return "warn"
        return "pass"

    # ------------------------------------------------------------------
    # Run + persist
    # ------------------------------------------------------------------
    def check(
        self, findings_text: str | None, impression_text: str | None, *, persisted: bool = True
    ) -> QAResult:
        """Evaluate a text and derive the verdict, storing nothing."""
        checks, warnings, failures, score = self.evaluate(findings_text, impression_text)
        return QAResult(
            checks=checks,
            warnings=warnings,
            failures=failures,
            quality_score=score,
            status=self.derive_status(warnings, failures),
            persisted=persisted,
        )

    def run(self, payload: QACheckRequest, *, actor_id: str | None = None) -> QAResult:
        """Evaluate a report and, when one is named, record the outcome.

        A ``report_id`` naming a report that does not exist is not an error:
        the check still runs and is stored, matching the pre-existing route
        behaviour — the result row and audit event stand on their own, and the
        caller may be checking text that has not been saved yet.
        """
        result = self.check(
            payload.findings_text, payload.impression_text, persisted=bool(payload.report_id)
        )
        if not payload.report_id:
            return result

        self.record(
            result,
            report=load_for_write(self.db, payload.report_id),
            report_id=payload.report_id,
            findings_text=payload.findings_text,
            impression_text=payload.impression_text,
            timestamp=utc_now(),
            actor_id=actor_id,
        )
        self.db.commit()
        return result

    def record(
        self,
        result: QAResult,
        *,
        report: Report | None,
        report_id: str,
        findings_text: str | None,
        impression_text: str | None,
        timestamp: datetime,
        actor_id: str | None,
    ) -> None:
        """Store the verdict and its audit event. The caller commits.

        A finalized report keeps the verdict it was signed with.
        """
        if report and not is_final(report):
            report.qa_status = result.status
            report.qa_warnings = result.warnings
            report.updated_at = timestamp

        self.db.add(
            QACheckResult(
                report_id=report_id,
                status=result.status,
                checks=[check.model_dump() for check in result.checks],
                warnings=result.warnings,
                failures=result.failures,
                quality_score=result.quality_score,
                created_at=timestamp,
            )
        )
        warnings_count = len(result.warnings)
        failures_count = len(result.failures)
        add_audit_event(
            self.db,
            event_type="qa_check_run",
            actor_id=actor_id or "system",
            report_id=report_id,
            study_id=report.study_id if report else None,
            metadata={
                "model_version": ENGINE_VERSION,
                "engine": "rules",
                "engine_version": ENGINE_VERSION,
                "status": result.status,
                "warnings_count": warnings_count,
                "failures_count": failures_count,
                "checks_count": len(result.checks),
                "quality_score": result.quality_score,
                "input_hash": compute_text_hash(findings_text, impression_text),
                "output_summary": (
                    f"{result.status} (warnings={warnings_count}, failures={failures_count})"
                ),
            },
            timestamp=timestamp,
            source="api",
        )
