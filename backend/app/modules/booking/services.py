import hashlib
import hmac
from datetime import datetime, timedelta
from typing import List, Optional
from sqlalchemy.orm import Session, joinedload
from fastapi import HTTPException

from app.modules.booking.schemas import PublicBookingRequest, BookingConfirmation, BookingLookupResponse
from app.modules.sessions.services import assert_professional_free, create_session
from app.modules.sessions.schemas import SessionCreate
from app.modules.sessions.models import Session as SessionModel, SessionStatus
from app.modules.salons.services import get_provider_or_404
from app.modules.services.services import get_service_or_404
from app.modules.calendar.models import WorkSlot
from app.modules.calendar.services import get_blocked_periods
from app.modules.masters.models import ProfessionalProvider, ProfessionalStatus
from app.modules.masters.services import get_professional_by_id
from app.config import settings
from app.core.alerts import notify_admin
from app.core.attempts import check_attempts, record_failed_attempt
from app.core.clock import salon_now, to_salon_time


def _session_joins():
    """Return joinedload options lazily to avoid triggering mapper config at import time."""
    return [
        joinedload(SessionModel.review), joinedload(SessionModel.provider),
        joinedload(SessionModel.service),
        joinedload(SessionModel.professional),
    ]


def confirmation_code_for(session_id: int) -> str:
    """Deterministic short confirmation code from session id."""
    token = hmac.new(
        settings.APP_SECRET_KEY.encode(),
        str(session_id).encode(),
        hashlib.sha256,
    ).hexdigest()[:8].upper()
    return token


def _pick_professional(
    db: Session, provider_id: int, starts_at: datetime, duration_minutes: int, wanted_id: Optional[int],
) -> Optional[int]:
    """The professional who takes the booking. A chosen one must work here and, once they publish hours at this
    provider, the booking must fit inside them. "Any professional" goes to the first one who is free; None when
    nobody has published hours that cover the time (the owner assigns it)."""
    ends_at = starts_at + timedelta(minutes=duration_minutes)
    active = {
        pid for (pid,) in db.query(ProfessionalProvider.professional_id).filter(
            ProfessionalProvider.provider_id == provider_id,
            ProfessionalProvider.status == ProfessionalStatus.ACTIVE,
        )
    }
    if wanted_id is not None and wanted_id not in active:
        raise HTTPException(status_code=400, detail="This professional does not work at this provider")
    slots = db.query(WorkSlot).filter(
        WorkSlot.provider_id == provider_id,
        WorkSlot.professional_id.in_([wanted_id] if wanted_id is not None else active),
        WorkSlot.slot_date >= salon_now().date(),
        WorkSlot.is_available == True,  # noqa: E712
    ).order_by(WorkSlot.professional_id).all()
    blocked = {
        pid for pid, start, end in get_blocked_periods(
            db, [s.professional_id for s in slots], starts_at.date(), ends_at.date()
        ) if start < ends_at and end > starts_at
    }
    covering = [
        s.professional_id for s in slots
        if s.professional_id not in blocked
        and datetime.combine(s.slot_date, s.start_time) <= starts_at and ends_at <= datetime.combine(s.slot_date, s.end_time)
    ]
    if wanted_id is not None:
        if slots and not covering:
            raise HTTPException(status_code=409, detail="This time is no longer available")
        return wanted_id
    for pid in dict.fromkeys(covering):
        try:
            assert_professional_free(db, pid, starts_at, ends_at)
            return pid
        except HTTPException:
            continue
    if slots:
        raise HTTPException(status_code=409, detail="This time is no longer available")
    return None


def create_public_booking(
    db: Session, data: PublicBookingRequest, client_user_id: Optional[int] = None,
) -> BookingConfirmation:
    # Validate references
    provider = get_provider_or_404(db, data.provider_id)
    if getattr(provider, "is_demo", False):
        raise HTTPException(status_code=403, detail="This is a sample listing for demonstration only and cannot take bookings.")
    if not provider.is_active or not provider.is_claimed:
        raise HTTPException(status_code=403, detail="This business does not take online bookings yet")
    service = get_service_or_404(db, data.service_id)
    if not service.is_active or provider.id not in service.provider_ids:
        raise HTTPException(status_code=400, detail="This service is not available here")
    starts_at = to_salon_time(data.starts_at)
    if starts_at <= salon_now():
        raise HTTPException(status_code=400, detail="Choose a time in the future")
    professional = None
    if data.professional_id:
        professional = get_professional_by_id(db, data.professional_id)
        if not professional:
            raise HTTPException(status_code=404, detail="Professional not found")
    professional_id = _pick_professional(db, provider.id, starts_at, service.duration_minutes, data.professional_id)
    if professional_id and not professional:
        professional = get_professional_by_id(db, professional_id)

    session = create_session(
        db,
        SessionCreate(
            provider_id=data.provider_id,
            professional_id=professional_id,
            service_id=data.service_id,
            client_name=data.client_name,
            client_phone=data.client_phone,
            client_email=data.client_email,
            client_notes=data.client_notes,
            starts_at=starts_at,
            duration_minutes=service.duration_minutes,
            price=service.price,
        ),
        client_user_id=client_user_id,
    )

    # Save an in-app notification for the professional synchronously
    try:
        from app.modules.notifications.models import Notification, NotificationType, NotificationStatus
        if session.professional_id:
            notif_body = (
                f"New booking: {session.client_name} on "
                f"{session.starts_at.strftime('%b %d at %I:%M %p')}"
            )
            db.add(Notification(
                session_id=session.id,
                notification_type=NotificationType.SMS_CONFIRMATION,
                recipient=session.client_phone,
                subject="New Booking",
                body=notif_body,
                status=NotificationStatus.PENDING,
            ))
            db.commit()
    except Exception:
        pass  # Non-critical

    # Queue async SMS/email notifications (non-blocking)
    try:
        from app.modules.notifications.tasks import queue_booking_confirmation
        from threading import Thread
        Thread(target=queue_booking_confirmation, args=(session.id,), daemon=True).start()
    except Exception:
        pass  # Non-critical

    # Send Telegram notification to the professional (non-blocking)
    try:
        from app.modules.masters.models import Professional
        if session.professional_id:
            prof = db.query(Professional).filter(Professional.id == session.professional_id).first()
            if prof and prof.user_id:
                _prof_user_id = prof.user_id
                _session_id = session.id
                _tg_text = (
                    f"📅 <b>New Booking</b>\n\n"
                    f"Client: {session.client_name}\n"
                    f"Phone: {session.client_phone}\n"
                    f"Date: {session.starts_at.strftime('%b %d, %Y at %I:%M %p')}\n"
                    f"Service: {service.name}"
                )
                if session.price:
                    _tg_text += f"\nPrice: £{session.price:.2f}"

                def _send_tg():
                    from app.database import SessionLocal
                    from app.modules.notifications.telegram import send_telegram
                    tg_db = SessionLocal()
                    try:
                        send_telegram(tg_db, _prof_user_id, _tg_text, _session_id)
                    finally:
                        tg_db.close()

                from threading import Thread as TgThread
                TgThread(target=_send_tg, daemon=True).start()
    except Exception:
        pass  # Non-critical

    # Send Web Push notification to the professional (non-blocking)
    try:
        from app.modules.masters.models import Professional as ProfModel
        if session.professional_id:
            wp_prof = db.query(ProfModel).filter(ProfModel.id == session.professional_id).first()
            if wp_prof and wp_prof.user_id:
                _wp_user_id = wp_prof.user_id
                _wp_session_id = session.id
                _wp_title = "New Booking"
                _wp_body = (
                    f"{session.client_name} on "
                    f"{session.starts_at.strftime('%b %d, %Y at %I:%M %p')}"
                    f" — {service.name}"
                )

                def _send_wp():
                    from app.database import SessionLocal
                    from app.modules.notifications.webpush import send_web_push
                    wp_db = SessionLocal()
                    try:
                        send_web_push(wp_db, _wp_user_id, _wp_title, _wp_body,
                                      url="/sessions", session_id=_wp_session_id)
                    finally:
                        wp_db.close()

                from threading import Thread as WpThread
                WpThread(target=_send_wp, daemon=True).start()
    except Exception:
        pass  # Non-critical

    notify_admin(
        f"📅 New booking: {service.name} at {provider.name}, {session.starts_at.strftime('%a %d %b %Y %H:%M')}"
        + (f" (£{session.price:.2f})" if session.price else "")
    )

    confirmation_code = confirmation_code_for(session.id)

    return BookingConfirmation(
        session_id=session.id,
        client_name=session.client_name,
        client_phone=session.client_phone,
        provider_name=provider.name,
        service_name=service.name,
        professional_name=professional.name if professional else None,
        starts_at=session.starts_at,
        ends_at=session.ends_at,
        price=session.price,
        confirmation_code=confirmation_code,
    )


def _session_to_lookup_response(session: SessionModel) -> BookingLookupResponse:
    confirmation_code = confirmation_code_for(session.id)
    return BookingLookupResponse(
        session_id=session.id,
        client_name=session.client_name,
        client_phone=session.client_phone,
        provider_id=session.provider_id,
        provider_name=session.provider.name if session.provider else "",
        provider_address=session.provider.address if session.provider else None,
        provider_phone=session.provider.phone if session.provider else None,
        service_id=session.service_id,
        service_name=session.service.name if session.service else None,
        professional_id=session.professional_id,
        professional_name=session.professional.name if session.professional else None,
        professional_phone=session.professional.phone if session.professional else None,
        starts_at=session.starts_at,
        ends_at=session.ends_at,
        price=session.price,
        status=session.status.value,
        reviewed=session.review is not None,
        cancellation_reason=session.cancellation_reason,
        confirmation_code=confirmation_code,
        created_at=session.created_at,
    )


def list_bookings_of_user(db: Session, user_id: int) -> List[BookingLookupResponse]:
    sessions = (
        db.query(SessionModel)
        .options(*_session_joins())
        .filter(SessionModel.client_user_id == user_id)
        .order_by(SessionModel.starts_at.desc())
        .limit(50)
        .all()
    )
    return [_session_to_lookup_response(s) for s in sessions]


def find_bookings(
    db: Session, phone: str, codes: List[str], claim_for: Optional[int] = None,
) -> List[BookingLookupResponse]:
    """Bookings made with `phone` whose confirmation code is in `codes`. Only the matching ones: anybody can make
    a booking with another person's number, so one valid code must not open the rest. `claim_for` links them to
    that user unless another account already has them."""
    phone = phone.strip()
    attempt_key = f"booking:{phone}"
    check_attempts(attempt_key)
    wanted = {c.strip().upper() for c in codes}
    matches = [
        s for s in db.query(SessionModel).options(*_session_joins())
        .filter(SessionModel.client_phone == phone).order_by(SessionModel.starts_at.desc()).all()
        if confirmation_code_for(s.id) in wanted
    ]
    if not matches:
        record_failed_attempt(attempt_key)
    if claim_for is not None:
        matches = [s for s in matches if s.client_user_id in (None, claim_for)]
        for s in matches:
            s.client_user_id = claim_for
        db.commit()
    return [_session_to_lookup_response(s) for s in matches]


def cancel_booking(db: Session, session_id: int, confirmation_code: str, phone: str, reason: str | None) -> BookingLookupResponse:
    """Cancel a booking after verifying confirmation code + phone."""
    session = (
        db.query(SessionModel)
        .options(*_session_joins())
        .filter(SessionModel.id == session_id)
        .first()
    )
    if not session:
        raise HTTPException(status_code=404, detail="Booking not found")

    # Check both credentials together to avoid leaking which one failed
    expected_code = confirmation_code_for(session.id)
    attempt_key = f"booking:{phone.strip()}"
    check_attempts(attempt_key)
    if session.client_phone.strip() != phone.strip() or confirmation_code.strip().upper() != expected_code:
        record_failed_attempt(attempt_key)
        raise HTTPException(status_code=403, detail="Invalid phone or confirmation code")

    if session.status not in (SessionStatus.PENDING, SessionStatus.CONFIRMED):
        raise HTTPException(status_code=409, detail=f"Booking cannot be cancelled (status: {session.status.value})")
    if session.starts_at <= salon_now():
        raise HTTPException(status_code=409, detail="This appointment has already started")

    session.status = SessionStatus.CANCELLED
    session.cancellation_reason = reason
    db.commit()
    db.refresh(session)

    # Send cancellation notifications
    try:
        from app.modules.notifications.models import Notification, NotificationType, NotificationStatus
        from app.modules.masters.models import Professional

        provider_name = session.provider.name if session.provider else "the salon"
        date_str = session.starts_at.strftime("%b %d at %I:%M %p")
        client_name = session.client_name
        reason_str = f" Reason: {reason}" if reason else ""

        notifs = [
            Notification(
                session_id=session.id,
                notification_type=NotificationType.SMS_CONFIRMATION,
                recipient=session.client_phone,
                subject="Booking Cancelled",
                body=f"Your appointment on {date_str} at {provider_name} has been cancelled.{reason_str}",
                status=NotificationStatus.SENT,
            ),
        ]

        if session.professional_id:
            pro = db.query(Professional).filter(Professional.id == session.professional_id).first()
            notifs.append(Notification(
                session_id=session.id,
                notification_type=NotificationType.SMS_CONFIRMATION,
                recipient=pro.phone if pro and pro.phone else "app",
                subject="Booking Cancelled",
                body=f"Booking cancelled: {client_name} on {date_str}.{reason_str}",
                status=NotificationStatus.SENT,
            ))

        if session.provider_id:
            notifs.append(Notification(
                session_id=session.id,
                notification_type=NotificationType.SMS_CONFIRMATION,
                recipient="app",
                subject="Booking Cancelled",
                body=f"Booking cancelled at {provider_name}: {client_name} · {date_str}.{reason_str}",
                status=NotificationStatus.SENT,
            ))

        for n in notifs:
            db.add(n)
        db.commit()
    except Exception:
        pass  # Non-critical

    # Send instant cancellation alert to professional
    try:
        from app.modules.notifications.scheduled_alerts import send_cancellation_alert
        send_cancellation_alert(db, session)
    except Exception:
        pass  # Non-critical

    # Re-fetch with joins after refresh clears the instance state
    return _session_to_lookup_response(
        db.query(SessionModel).options(*_session_joins()).filter(SessionModel.id == session_id).first()
    )
