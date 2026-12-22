from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import or_
from sqlalchemy.orm import Session

from ..audit import actor_id_of, add_audit_event, verify_audit_chain
from ..deps import get_current_user, get_db, require_admin, require_radiologist_or_admin
from ..models import AuditEvent, Report, User
from ..schemas import AuditChainVerificationResponse, AuditEventRequest, AuditEventResponse

router = APIRouter()


def _serialize_audit_events(db: Session, events: list[AuditEvent]) -> list[AuditEventResponse]:
    actor_ids = {event.actor_id for event in events if event.actor_id}
    names = {u.id: u.username for u in db.query(User).filter(User.id.in_(actor_ids))}
    return [_serialize_audit_event(event, names.get(event.actor_id or "")) for event in events]


def _serialize_audit_event(event: AuditEvent, actor_name: str | None) -> AuditEventResponse:
    return AuditEventResponse(
        id=event.id,
        seq=event.seq,
        event_type=event.event_type,
        actor_id=event.actor_id,
        actor_name=actor_name,
        report_id=event.report_id,
        study_id=event.study_id,
        timestamp=event.timestamp,
        metadata=event.metadata_json,
        prev_hash=event.prev_hash,
        event_hash=event.event_hash,
    )


@router.post("/api/v1/audit-log", response_model=AuditEventResponse)
def create_audit_event(
    payload: AuditEventRequest,
    user: User | None = Depends(get_current_user),
    _: None = require_radiologist_or_admin,
    db: Session = Depends(get_db),
) -> AuditEventResponse:
    """Record what only the client knows. Actor, study and time come from here."""
    report = db.get(Report, payload.report_id)
    if not report:
        raise HTTPException(status_code=404, detail="Report not found")
    event = add_audit_event(
        db,
        event_type=payload.event_type,
        actor_id=actor_id_of(user),
        report_id=report.id,
        study_id=report.study_id,
        source="client",
    )
    db.commit()
    db.refresh(event)
    return _serialize_audit_events(db, [event])[0]


@router.get("/api/v1/audit-log", response_model=list[AuditEventResponse])
def list_audit_events(
    study_id: str | None = None,
    report_id: str | None = None,
    limit: int = Query(100, ge=1, le=500),
    offset: int = Query(0, ge=0),
    user: User | None = Depends(get_current_user),
    _: None = require_radiologist_or_admin,
    db: Session = Depends(get_db),
) -> list[AuditEventResponse]:
    query = db.query(AuditEvent)
    if user is not None and user.role != "admin":
        # Logins and accounts of colleagues are not theirs to read.
        query = query.filter(or_(AuditEvent.report_id.isnot(None), AuditEvent.study_id.isnot(None)))
    if study_id:
        query = query.filter(AuditEvent.study_id == study_id)
    if report_id:
        query = query.filter(AuditEvent.report_id == report_id)
    events = query.order_by(AuditEvent.timestamp.desc()).offset(offset).limit(limit).all()
    return _serialize_audit_events(db, events)


@router.get("/api/v1/audit-log/verify", response_model=AuditChainVerificationResponse)
def verify_audit_log(
    _: None = require_admin,
    db: Session = Depends(get_db),
) -> AuditChainVerificationResponse:
    """Recompute the audit event hash chain and report any tampering."""
    valid, broken_seqs = verify_audit_chain(db)
    events_checked = db.query(AuditEvent).count()
    return AuditChainVerificationResponse(
        valid=valid, broken_seqs=broken_seqs, events_checked=events_checked
    )
