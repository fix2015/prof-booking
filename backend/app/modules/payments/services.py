import logging
from urllib.parse import urlparse

import stripe
from sqlalchemy.orm import Session
from fastapi import HTTPException
from typing import Optional

from app.config import settings
from app.core.alerts import notify_admin
from app.core.money import percent_of, to_pence, to_pounds
from app.modules.payments.models import Payment, PaymentStatus, PaymentType
from app.modules.payments.schemas import CreatePaymentIntent
from app.modules.sessions.services import get_session_or_404
from app.modules.sessions.models import Session as BookingSession, SessionStatus

logger = logging.getLogger(__name__)
stripe.api_key = settings.STRIPE_SECRET_KEY


def amount_due(session: BookingSession, payment_type: PaymentType) -> int:
    """Pence to charge now: the provider's deposit share, or everything not paid yet."""
    price = to_pence(session.price)
    paid = to_pence(session.total_paid)
    if payment_type == PaymentType.DEPOSIT:
        if paid:
            raise HTTPException(status_code=409, detail="A payment was already made for this booking")
        due = to_pence(percent_of(session.price, session.provider.deposit_percentage))
    else:
        due = price - paid
    if due <= 0:
        raise HTTPException(status_code=409, detail="Nothing left to pay for this booking")
    return due


def _assert_own_url(url: str) -> None:
    """Only send people back to our own site after paying (no open redirect through Stripe)."""
    parsed = urlparse(url)
    if f"{parsed.scheme}://{parsed.netloc}" not in [settings.PUBLIC_APP_URL, *settings.ALLOWED_ORIGINS]:
        raise HTTPException(status_code=400, detail="Invalid return URL")


def create_checkout_session(db: Session, data: CreatePaymentIntent) -> tuple[str, Payment]:
    session = get_session_or_404(db, data.session_id)
    if not session.price:
        raise HTTPException(status_code=400, detail="Session has no price set")
    if session.status not in (SessionStatus.PENDING, SessionStatus.CONFIRMED, SessionStatus.COMPLETED):
        raise HTTPException(status_code=409, detail=f"Booking cannot be paid (status: {session.status.value})")
    _assert_own_url(data.success_url)
    _assert_own_url(data.cancel_url)
    pence = amount_due(session, data.payment_type)

    # An older unpaid checkout page would let the client pay twice: close it first
    open_payments = db.query(Payment).filter(
        Payment.session_id == session.id, Payment.status == PaymentStatus.PENDING
    ).all()
    try:
        for old in open_payments:
            try:
                stripe.checkout.Session.expire(old.stripe_checkout_session_id)
            except stripe.InvalidRequestError:
                # Not open any more: expired on its own, or paid and the webhook is still on its way
                if stripe.checkout.Session.retrieve(old.stripe_checkout_session_id).payment_status == "paid":
                    raise HTTPException(status_code=409, detail="A payment for this booking is being processed")
            old.status = PaymentStatus.FAILED
            old.failure_message = "Replaced by a newer checkout"
        checkout = stripe.checkout.Session.create(
            payment_method_types=["card"],
            line_items=[
                {
                    "price_data": {
                        "currency": "gbp",
                        "product_data": {"name": f"Booking #{session.id}"},
                        "unit_amount": pence,
                    },
                    "quantity": 1,
                }
            ],
            mode="payment",
            success_url=data.success_url + ("&" if "?" in data.success_url else "?") + f"session_id={session.id}",
            cancel_url=data.cancel_url,
            metadata={"nail_session_id": str(session.id), "payment_type": data.payment_type.value},
        )
    except stripe.StripeError as e:
        db.rollback()
        logger.error("Stripe checkout for booking %s failed: %s", session.id, e)
        raise HTTPException(status_code=502, detail="Payment is not available right now")

    payment = Payment(
        session_id=session.id,
        stripe_checkout_session_id=checkout.id,
        amount=to_pounds(pence),
        currency="gbp",
        payment_type=data.payment_type,
        status=PaymentStatus.PENDING,
    )
    db.add(payment)
    db.commit()
    db.refresh(payment)
    return checkout.url, payment


def handle_stripe_webhook(db: Session, payload: bytes, sig_header: str) -> None:
    try:
        event = stripe.Webhook.construct_event(
            payload, sig_header, settings.STRIPE_WEBHOOK_SECRET
        )
    except (ValueError, stripe.SignatureVerificationError) as e:
        raise HTTPException(status_code=400, detail=str(e))

    if event["type"] == "checkout.session.completed":
        stripe_session = event["data"]["object"]
        checkout_id = stripe_session["id"]
        payment = db.query(Payment).filter(
            Payment.stripe_checkout_session_id == checkout_id
        ).first()
        # Stripe can redeliver the event: only act (and alert) on the first transition to paid
        if payment and payment.status != PaymentStatus.SUCCEEDED:
            payment.status = PaymentStatus.SUCCEEDED
            payment.stripe_payment_intent_id = stripe_session.get("payment_intent")
            booking_session = payment.session
            # total_paid is everything received so far, the deposit included
            booking_session.total_paid = to_pounds(to_pence(booking_session.total_paid) + to_pence(payment.amount))
            if payment.payment_type == PaymentType.DEPOSIT:
                booking_session.deposit_paid = payment.amount
            if booking_session.status == SessionStatus.PENDING:
                booking_session.status = SessionStatus.CONFIRMED
            refund_note = (
                " ⚠️ the booking is cancelled, refund it" if booking_session.status == SessionStatus.CANCELLED else ""
            )
            db.commit()
            notify_admin(
                f"💷 Paid: {payment.payment_type.value} £{payment.amount:.2f} — booking #{booking_session.id}"
                + (f" — {booking_session.client_email}" if booking_session.client_email else "")
                + refund_note
            )

    elif event["type"] == "checkout.session.expired":
        # A declined card is not final (the client can retry on the same page); an expired page is
        payment = db.query(Payment).filter(
            Payment.stripe_checkout_session_id == event["data"]["object"]["id"]
        ).first()
        if payment and payment.status == PaymentStatus.PENDING:
            payment.status = PaymentStatus.FAILED
            payment.failure_message = "Checkout expired"
            db.commit()


def get_payment_by_session(db: Session, session_id: int) -> Optional[Payment]:
    return db.query(Payment).filter(Payment.session_id == session_id).order_by(Payment.id.desc()).first()
