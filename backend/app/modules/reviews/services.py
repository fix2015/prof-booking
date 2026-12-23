"""Review visibility rules shared by every public read of reviews and rating aggregates."""
from typing import Dict, Iterable, Optional, Tuple

from fastapi import HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Query, Session

from app.core.attempts import check_attempts, record_failed_attempt
from app.modules.booking.services import confirmation_code_for
from app.modules.reviews.models import Review, ReviewReport, ReviewReportStatus
from app.modules.reviews.schemas import ReviewCreate
from app.modules.sessions.models import Session as BookingSession, SessionStatus
from app.modules.users.models import User

# A review with this many open reports is hidden from public endpoints and rating aggregates until an admin
# resolves the reports (App Store guideline 1.2).
HIDE_THRESHOLD = 3


def hidden_review_ids(db: Session):
    """Subquery of review ids that currently have HIDE_THRESHOLD or more open reports."""
    return (
        db.query(ReviewReport.review_id)
        .filter(ReviewReport.status == ReviewReportStatus.OPEN)
        .group_by(ReviewReport.review_id)
        .having(func.count(ReviewReport.id) >= HIDE_THRESHOLD)
        .subquery()
    )


def visible(db: Session, q: Query) -> Query:
    """Restrict a Review query to reviews the public may see: published, not hidden by open reports, and written by a
    real client (sample reviews from seed_demo.py are never shown or counted)."""
    hidden = hidden_review_ids(db)
    return q.filter(
        Review.is_published == True, Review.is_demo == False,  # noqa: E712
        ~Review.id.in_(db.query(hidden.c.review_id)),
    )


def provider_ratings(db: Session, provider_ids: Iterable[int]) -> Dict[int, Tuple[float, int]]:
    """{provider_id: (average rating, review count)} over visible reviews only."""
    ids = list({pid for pid in provider_ids if pid is not None})
    if not ids:
        return {}
    rows = visible(
        db,
        db.query(Review.provider_id, func.avg(Review.rating), func.count(Review.id)).filter(Review.provider_id.in_(ids)),
    ).group_by(Review.provider_id).all()
    return {pid: (round(float(avg), 2), int(cnt)) for pid, avg, cnt in rows}


def attach_ratings(db: Session, providers):
    """Set avg_rating / review_count on Provider objects (read by the ProviderPublic schema). Returns providers."""
    single = not isinstance(providers, (list, tuple))
    items = [providers] if single else list(providers)
    ratings = provider_ratings(db, [p.id for p in items])
    for p in items:
        avg, cnt = ratings.get(p.id, (None, 0))
        p.avg_rating = avg
        p.review_count = cnt
    return providers


def get_reviewable_booking(db: Session, data: ReviewCreate, user: Optional[User]) -> BookingSession:
    """The completed booking this person made and has not reviewed yet; an HTTP error otherwise."""
    if data.session_id is None:
        raise HTTPException(status_code=403, detail="Only clients with a completed visit can leave a review")
    booking = db.query(BookingSession).filter(BookingSession.id == data.session_id).first()
    if not (booking and user and booking.client_user_id == user.id):
        phone = (data.client_phone or "").strip()
        attempt_key = f"booking:{phone}"
        check_attempts(attempt_key)
        if (
            not booking or not phone or booking.client_phone.strip() != phone
            or (data.confirmation_code or "").strip().upper() != confirmation_code_for(booking.id)
        ):
            record_failed_attempt(attempt_key)
            raise HTTPException(status_code=403, detail="Only the client who made this booking can review it")
    if booking.status != SessionStatus.COMPLETED:
        raise HTTPException(status_code=409, detail="You can leave a review once the visit is completed")
    if booking.professional_id is None:
        raise HTTPException(status_code=409, detail="This visit has no professional to review")
    if db.query(Review.id).filter(Review.session_id == booking.id).first():
        raise HTTPException(status_code=409, detail="You have already reviewed this visit")
    return booking
