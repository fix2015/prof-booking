from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy.orm import Session
from typing import List, Optional

from app.database import get_db
from app.dependencies import get_optional_user, require_role
from app.modules.booking.schemas import (
    PublicBookingRequest, BookingConfirmation, BookingLookupResponse, BookingCancelRequest, BookingFindRequest,
)
from app.modules.users.models import User, UserRole
from app.modules.booking.services import (
    create_public_booking, list_bookings_of_user, find_bookings, cancel_booking, confirmation_code_for, _session_joins,
)
from app.modules.booking.ics import build_booking_ics

router = APIRouter()


@router.post("/", response_model=BookingConfirmation, status_code=201)
def book_appointment(
    data: PublicBookingRequest,
    user: Optional[User] = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    """Public: guests can book too. A signed-in client's booking is linked to their account."""
    client_user_id = user.id if user and user.role == UserRole.CLIENT else None
    return create_public_booking(db, data, client_user_id)


@router.get("/lookup", response_model=List[BookingLookupResponse])
def lookup_my_bookings(
    phone: Optional[str] = Query(None, description="Ignored; still sent by older app versions"),
    user: Optional[User] = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    """The signed-in client's own bookings. Guests get an empty list and use /booking/find: a phone number
    alone must not reveal (or allow cancelling) someone's bookings."""
    return list_bookings_of_user(db, user.id) if user else []


@router.post("/find", response_model=List[BookingLookupResponse])
def find_my_bookings(data: BookingFindRequest, db: Session = Depends(get_db)):
    """Public: the bookings whose confirmation codes are given, for the phone they were made with."""
    return find_bookings(db, data.phone, data.codes)


@router.post("/claim", response_model=List[BookingLookupResponse])
def claim_my_bookings(
    data: BookingFindRequest,
    user: User = Depends(require_role(UserRole.CLIENT)),
    db: Session = Depends(get_db),
):
    """Link guest bookings to the signed-in client, e.g. right after creating an account."""
    return find_bookings(db, data.phone, data.codes, claim_for=user.id)


@router.post("/{session_id}/cancel", response_model=BookingLookupResponse)
def cancel_my_booking(
    session_id: int,
    data: BookingCancelRequest,
    db: Session = Depends(get_db),
):
    """
    Public endpoint — cancel a booking.
    Requires the confirmation code and phone to verify ownership.
    """
    return cancel_booking(db, session_id, data.confirmation_code, data.phone, data.reason)


@router.get("/{session_id}/calendar.ics")
def booking_calendar_file(
    session_id: int,
    code: str = Query(..., description="Booking confirmation code"),
    db: Session = Depends(get_db),
):
    """Public: the booking as an .ics file (Add to Calendar), authorised by its confirmation code.
    Contains no client personal data."""
    from app.modules.sessions.models import Session as SessionModel

    booking = db.query(SessionModel).options(*_session_joins()).filter(SessionModel.id == session_id).first()
    if not booking or code.strip().upper() != confirmation_code_for(session_id):
        raise HTTPException(status_code=404, detail="Booking not found")
    provider = booking.provider
    service_name = booking.service.name if booking.service else "Appointment"
    title = f"{service_name} at {provider.name}" if provider else service_name
    details = [f"Confirmation code: {confirmation_code_for(session_id)}"]
    if booking.professional:
        details.insert(0, f"With {booking.professional.name}")
    if provider and provider.phone:
        details.append(f"Salon phone: {provider.phone}")
    ics = build_booking_ics(
        uid=f"booking-{session_id}@probooking.app",
        title=title,
        starts_at=booking.starts_at,
        ends_at=booking.ends_at,
        location=(provider.address if provider else None),
        description="\n".join(details),
    )
    return Response(
        content=ics,
        media_type="text/calendar; charset=utf-8",
        headers={"Content-Disposition": f'inline; filename="probook-booking-{session_id}.ics"'},
    )
