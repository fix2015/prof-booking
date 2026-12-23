from fastapi import APIRouter, Depends, Query
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session as DBSession
from typing import List, Optional
from datetime import date, datetime

from app.database import get_db
from app.dependencies import get_current_user, get_current_professional_or_owner
from app.modules.sessions.schemas import (
    SessionUpdate, SessionResponse, SessionSummary, EarningsInput, AttendanceUpdate, AgendaItem,
)
from app.modules.sessions.services import (
    get_session_or_404, update_session,
    list_sessions, record_earnings, get_professional_today_sessions,
    build_confirmation_pdf, assert_can_manage_session, set_attendance, get_agenda,
)
from app.modules.sessions.models import SessionStatus
from app.modules.users.models import User, UserRole
from app.modules.masters.services import get_professional_by_user_id

router = APIRouter()


@router.get("/today", response_model=List[SessionSummary])
def my_today_sessions(
    current_user: User = Depends(get_current_user),
    db: DBSession = Depends(get_db),
):
    professional = get_professional_by_user_id(db, current_user.id)
    if not professional:
        from fastapi import HTTPException
        raise HTTPException(status_code=404, detail="Professional profile not found")
    return get_professional_today_sessions(db, professional.id)


@router.get("/agenda", response_model=List[AgendaItem])
def agenda(
    day: date = Query(..., alias="date", description="Local date of the Today view (YYYY-MM-DD)"),
    current_user: User = Depends(get_current_professional_or_owner),
    db: DBSession = Depends(get_db),
):
    """Today view: an owner sees their provider's day, a professional their own day (all statuses)."""
    from fastapi import HTTPException
    if current_user.role == UserRole.PROFESSIONAL:
        professional = get_professional_by_user_id(db, current_user.id)
        if not professional:
            raise HTTPException(status_code=404, detail="Professional profile not found")
        return get_agenda(db, day, professional_id=professional.id)
    if current_user.role == UserRole.PROVIDER_OWNER:
        from app.modules.salons.models import ProviderOwner
        ownership = db.query(ProviderOwner).filter(ProviderOwner.user_id == current_user.id).first()
        if not ownership:
            return []
        return get_agenda(db, day, provider_id=ownership.provider_id)
    return get_agenda(db, day)


@router.post("/{session_id}/attendance", response_model=SessionResponse)
def update_attendance(
    session_id: int,
    data: AttendanceUpdate,
    current_user: User = Depends(get_current_professional_or_owner),
    db: DBSession = Depends(get_db),
):
    """Mark a booking as no-show / late cancellation, or back to attended. Feeds owner analytics."""
    session = get_session_or_404(db, session_id)
    assert_can_manage_session(db, current_user, session)
    return set_attendance(db, session, data.outcome)


@router.get("/", response_model=List[SessionSummary])
def get_sessions(
    provider_id: Optional[int] = Query(None),
    professional_id: Optional[int] = Query(None),
    status: Optional[SessionStatus] = Query(None),
    date_from: Optional[datetime] = Query(None),
    date_to: Optional[datetime] = Query(None),
    skip: int = Query(0, ge=0),
    limit: int = Query(100, le=500),
    current_user: User = Depends(get_current_professional_or_owner),
    db: DBSession = Depends(get_db),
):
    # Professionals can only see their own sessions
    if current_user.role == UserRole.PROFESSIONAL:
        professional = get_professional_by_user_id(db, current_user.id)
        if not professional:
            return []
        professional_id = professional.id
    # Owners can only see sessions for their own provider
    elif current_user.role == UserRole.PROVIDER_OWNER:
        from app.modules.salons.models import ProviderOwner
        ownership = db.query(ProviderOwner).filter(ProviderOwner.user_id == current_user.id).first()
        if not ownership:
            return []
        provider_id = ownership.provider_id
    return list_sessions(db, provider_id, professional_id, status, date_from, date_to, skip, limit)


@router.get("/{session_id}", response_model=SessionResponse)
def get_session(
    session_id: int,
    current_user: User = Depends(get_current_professional_or_owner),
    db: DBSession = Depends(get_db),
):
    session = get_session_or_404(db, session_id)
    assert_can_manage_session(db, current_user, session)
    return session


@router.patch("/{session_id}", response_model=SessionResponse)
def update_session_endpoint(
    session_id: int,
    data: SessionUpdate,
    current_user: User = Depends(get_current_professional_or_owner),
    db: DBSession = Depends(get_db),
):
    session = get_session_or_404(db, session_id)
    assert_can_manage_session(db, current_user, session)
    return update_session(db, session, data)


@router.post("/{session_id}/earnings", response_model=SessionResponse)
def post_earnings(
    session_id: int,
    data: EarningsInput,
    current_user: User = Depends(get_current_professional_or_owner),
    db: DBSession = Depends(get_db),
):
    session = get_session_or_404(db, session_id)
    assert_can_manage_session(db, current_user, session)
    return record_earnings(db, session, data)


@router.get("/{session_id}/confirmation.pdf")
def get_confirmation_pdf(
    session_id: int,
    current_user: User = Depends(get_current_professional_or_owner),
    db: DBSession = Depends(get_db),
):
    """Download a PDF booking confirmation for a session."""
    session = get_session_or_404(db, session_id)
    assert_can_manage_session(db, current_user, session)
    buf = build_confirmation_pdf(session)
    return StreamingResponse(
        buf,
        media_type="application/pdf",
        headers={"Content-Disposition": f'inline; filename="confirmation-{session_id}.pdf"'},
    )
