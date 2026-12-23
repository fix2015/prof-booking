from sqlalchemy.orm import Session as DBSession
from fastapi import HTTPException
from datetime import datetime, time, timedelta
from typing import Optional, List
import io

from reportlab.lib.pagesizes import A4
from reportlab.lib import colors
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, HRFlowable

from app.core.clock import salon_now, to_salon_time
from app.modules.sessions.models import Session, SessionStatus
from app.modules.sessions.schemas import SessionCreate, SessionUpdate, EarningsInput


def assert_professional_free(
    db: DBSession, professional_id: Optional[int], starts_at: datetime, ends_at: datetime,
    exclude_session_id: Optional[int] = None,
) -> None:
    """409 when the professional already has a booking in that time. Locks the professional's row, so two
    simultaneous requests for the same slot cannot both pass (no-op on SQLite)."""
    if professional_id is None:
        return
    from app.modules.masters.models import Professional
    db.query(Professional.id).filter(Professional.id == professional_id).with_for_update().first()
    q = db.query(Session.id).filter(
        Session.professional_id == professional_id,
        Session.status.notin_([SessionStatus.CANCELLED, SessionStatus.NO_SHOW]),
        Session.starts_at < ends_at,
        Session.ends_at > starts_at,
    )
    if exclude_session_id is not None:
        q = q.filter(Session.id != exclude_session_id)
    if q.first():
        raise HTTPException(status_code=409, detail="Time slot is already booked")


def create_session(db: DBSession, data: SessionCreate, client_user_id: Optional[int] = None) -> Session:
    starts_at = to_salon_time(data.starts_at)
    ends_at = starts_at + timedelta(minutes=data.duration_minutes)
    assert_professional_free(db, data.professional_id, starts_at, ends_at)

    session = Session(
        provider_id=data.provider_id,
        professional_id=data.professional_id,
        service_id=data.service_id,
        client_user_id=client_user_id,
        client_name=data.client_name,
        client_phone=data.client_phone,
        client_email=data.client_email,
        client_notes=data.client_notes,
        starts_at=starts_at,
        ends_at=ends_at,
        duration_minutes=data.duration_minutes,
        price=data.price,
        status=SessionStatus.PENDING,
    )
    db.add(session)
    db.commit()
    db.refresh(session)
    return session


def get_session_or_404(db: DBSession, session_id: int) -> Session:
    session = db.query(Session).filter(Session.id == session_id).first()
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")
    return session


def update_session(db: DBSession, session: Session, data: SessionUpdate) -> Session:
    if data.professional_id is not None and data.professional_id != session.professional_id:
        # Reassignment must stay inside the session's provider.
        from app.modules.masters.models import ProfessionalProvider
        if not db.query(ProfessionalProvider.id).filter(
            ProfessionalProvider.professional_id == data.professional_id,
            ProfessionalProvider.provider_id == session.provider_id,
        ).first():
            raise HTTPException(status_code=404, detail="Professional not found")
    changes = data.model_dump(exclude_none=True)
    if "starts_at" in changes:
        changes["starts_at"] = to_salon_time(changes["starts_at"])
    if changes.keys() & {"professional_id", "starts_at", "duration_minutes"}:
        starts_at = changes.get("starts_at", session.starts_at)
        changes["ends_at"] = starts_at + timedelta(minutes=changes.get("duration_minutes", session.duration_minutes))
        if changes.get("status", session.status) not in (SessionStatus.CANCELLED, SessionStatus.NO_SHOW):
            assert_professional_free(
                db, changes.get("professional_id", session.professional_id), starts_at, changes["ends_at"], session.id
            )
    for field, value in changes.items():
        setattr(session, field, value)
    db.commit()
    db.refresh(session)
    return session


def record_earnings(db: DBSession, session: Session, data: EarningsInput) -> Session:
    if session.status not in (SessionStatus.COMPLETED, SessionStatus.IN_PROGRESS, SessionStatus.CONFIRMED):
        raise HTTPException(
            status_code=400, detail="Can only record earnings for confirmed or completed sessions"
        )
    session.earnings_amount = data.earnings_amount
    session.earnings_recorded_at = datetime.utcnow()
    session.status = SessionStatus.COMPLETED
    db.commit()
    db.refresh(session)
    return session


def list_sessions(
    db: DBSession,
    provider_id: Optional[int] = None,
    professional_id: Optional[int] = None,
    status: Optional[SessionStatus] = None,
    date_from: Optional[datetime] = None,
    date_to: Optional[datetime] = None,
    skip: int = 0,
    limit: int = 100,
) -> List[Session]:
    query = db.query(Session)
    if provider_id:
        query = query.filter(Session.provider_id == provider_id)
    if professional_id:
        query = query.filter(Session.professional_id == professional_id)
    if status:
        query = query.filter(Session.status == status)
    if date_from:
        query = query.filter(Session.starts_at >= date_from)
    if date_to:
        query = query.filter(Session.starts_at <= date_to)
    return query.order_by(Session.starts_at.asc()).offset(skip).limit(limit).all()


def get_professional_today_sessions(db: DBSession, professional_id: int) -> List[Session]:
    today = salon_now().date()
    return (
        db.query(Session)
        .filter(
            Session.professional_id == professional_id,
            Session.starts_at >= datetime.combine(today, datetime.min.time()),
            Session.starts_at < datetime.combine(today, datetime.max.time()),
            Session.status.notin_([SessionStatus.CANCELLED]),
        )
        .order_by(Session.starts_at.asc())
        .all()
    )


# Backward-compat alias
get_master_today_sessions = get_professional_today_sessions


# ── PDF confirmation ───────────────────────────────────────────────────────────

_PINK = colors.HexColor("#ec4899")
_DARK_PINK = colors.HexColor("#831843")
_LIGHT_PINK = colors.HexColor("#fce7f3")


def build_confirmation_pdf(session: Session) -> io.BytesIO:
    """Generate a booking confirmation PDF for a session."""
    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=A4,
        rightMargin=25 * mm,
        leftMargin=25 * mm,
        topMargin=20 * mm,
        bottomMargin=20 * mm,
    )

    styles = getSampleStyleSheet()
    title_style = ParagraphStyle(
        "ConfTitle",
        parent=styles["Heading1"],
        fontSize=22,
        textColor=_DARK_PINK,
        spaceAfter=4,
        alignment=1,  # center
    )
    sub_style = ParagraphStyle(
        "ConfSub",
        parent=styles["Normal"],
        fontSize=11,
        textColor=colors.HexColor("#6b7280"),
        spaceAfter=2,
        alignment=1,
    )
    code_style = ParagraphStyle(
        "ConfCode",
        parent=styles["Normal"],
        fontSize=28,
        textColor=_PINK,
        fontName="Helvetica-Bold",
        spaceAfter=4,
        alignment=1,
    )

    provider_name = session.provider.name if session.provider else "Service Provider"
    provider_addr = session.provider.address if session.provider else ""
    provider_phone = session.provider.phone if session.provider else ""
    service_name = session.service.name if session.service else "Service"
    professional_name = session.professional.name if session.professional else "Assigned professional"
    date_str = session.starts_at.strftime("%B %d, %Y")
    time_str = session.starts_at.strftime("%I:%M %p")
    duration = f"{session.duration_minutes} min"
    price = f"£{session.price:.2f}" if session.price else "—"

    ref = f"#{session.id:06d}"

    story = [
        Paragraph(provider_name, title_style),
        Paragraph("Booking Confirmation", sub_style),
        Spacer(1, 6 * mm),
        HRFlowable(width="100%", thickness=1.5, color=_PINK),
        Spacer(1, 4 * mm),
        Paragraph("Booking Reference", sub_style),
        Paragraph(ref, code_style),
        Spacer(1, 4 * mm),
        HRFlowable(width="100%", thickness=0.5, color=_LIGHT_PINK),
        Spacer(1, 4 * mm),
    ]

    details = [
        ["Client", session.client_name],
        ["Service", f"{service_name} ({duration})"],
        ["Professional", professional_name],
        ["Date", date_str],
        ["Time", time_str],
        ["Price", price],
    ]
    if provider_addr:
        details.append(["Location", provider_addr])

    tbl = Table(details, colWidths=[50 * mm, 110 * mm])
    tbl.setStyle(TableStyle([
        ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
        ("FONTNAME", (1, 0), (1, -1), "Helvetica"),
        ("FONTSIZE", (0, 0), (-1, -1), 11),
        ("TEXTCOLOR", (0, 0), (0, -1), _DARK_PINK),
        ("TEXTCOLOR", (1, 0), (1, -1), colors.HexColor("#111827")),
        ("ROWBACKGROUNDS", (0, 0), (-1, -1), [colors.white, _LIGHT_PINK]),
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
        ("LEFTPADDING", (0, 0), (-1, -1), 6),
    ]))
    story.append(tbl)
    story.append(Spacer(1, 8 * mm))
    story.append(HRFlowable(width="100%", thickness=0.5, color=_LIGHT_PINK))
    story.append(Spacer(1, 4 * mm))

    footer_lines = ["Please arrive 5 minutes early."]
    if provider_phone:
        footer_lines.append(f"Questions? Call us at {provider_phone}")

    footer_style = ParagraphStyle(
        "Footer",
        parent=styles["Normal"],
        fontSize=9,
        textColor=colors.HexColor("#9ca3af"),
        alignment=1,
        spaceAfter=3,
    )
    for line in footer_lines:
        story.append(Paragraph(line, footer_style))

    doc.build(story)
    buf.seek(0)
    return buf


def assert_can_manage_session(db: DBSession, user, session: Session) -> None:
    """Platform admin, the owner of the session's provider, or the session's professional."""
    from app.modules.users.models import UserRole
    from app.modules.salons.models import ProviderOwner
    from app.modules.masters.models import Professional

    if user.role == UserRole.PLATFORM_ADMIN:
        return
    if user.role == UserRole.PROVIDER_OWNER and db.query(ProviderOwner.id).filter(
        ProviderOwner.user_id == user.id, ProviderOwner.provider_id == session.provider_id
    ).first():
        return
    if session.professional_id and db.query(Professional.id).filter(
        Professional.id == session.professional_id, Professional.user_id == user.id
    ).first():
        return
    raise HTTPException(status_code=403, detail="Not allowed to manage this session")


def set_attendance(db: DBSession, session: Session, outcome: str) -> Session:
    """Mark a no-show / late cancellation (or clear it). Both are counted by owner analytics and reports."""
    if outcome == "no_show":
        session.status = SessionStatus.NO_SHOW
        session.late_cancelled = False
    elif outcome == "late_cancel":
        session.status = SessionStatus.CANCELLED
        session.late_cancelled = True
        if not session.cancellation_reason:
            session.cancellation_reason = "Late cancellation"
    else:  # attended — undo a no-show / late-cancel flag
        if session.status in (SessionStatus.NO_SHOW, SessionStatus.CANCELLED):
            session.status = SessionStatus.CONFIRMED
        if session.late_cancelled and session.cancellation_reason == "Late cancellation":
            session.cancellation_reason = None
        session.late_cancelled = False
    db.commit()
    db.refresh(session)
    return session


def get_agenda(db: DBSession, day, provider_id: Optional[int] = None, professional_id: Optional[int] = None) -> list:
    """All appointments on `day` (every status, so no-shows/late cancels can be marked), earliest first."""
    from sqlalchemy.orm import joinedload

    start = datetime.combine(day, time.min)
    q = (
        db.query(Session)
        .options(joinedload(Session.service), joinedload(Session.professional))
        .filter(Session.starts_at >= start, Session.starts_at < start + timedelta(days=1))
    )
    if provider_id is not None:
        q = q.filter(Session.provider_id == provider_id)
    if professional_id is not None:
        q = q.filter(Session.professional_id == professional_id)
    return [
        {
            "id": s.id, "starts_at": s.starts_at, "ends_at": s.ends_at, "status": s.status,
            "late_cancelled": bool(s.late_cancelled), "client_name": s.client_name, "client_phone": s.client_phone,
            "client_notes": s.client_notes, "service_name": s.service.name if s.service else None,
            "professional_id": s.professional_id,
            "professional_name": s.professional.name if s.professional else None, "price": s.price,
        }
        for s in q.order_by(Session.starts_at).all()
    ]
