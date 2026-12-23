"""Regressions from the December 2026 audit: sign-up, booking privacy, tenant isolation, claims and money."""
from datetime import datetime, timedelta
from types import SimpleNamespace

import pytest

from app.config import settings
from app.core import attempts
from app.core.clock import salon_now, to_salon_time
from app.core.money import percent_of, to_pence
from app.modules.auth import services as auth_services
from app.modules.booking.services import confirmation_code_for
from app.modules.calendar.google_sync import read_oauth_state, sign_oauth_state
from app.modules.payments import services as payments
from app.modules.payments.models import Payment, PaymentStatus, PaymentType
from app.modules.salons.models import Provider
from app.modules.sessions.models import Session as Booking, SessionStatus
from app.modules.users.models import User, UserRole

from tests.test_review_reports import completed_visit

API = "/api/v1"
PHONE = "07700900111"


@pytest.fixture(autouse=True)
def _reset_attempts():
    attempts._failures.clear()


def _auth(resp):
    assert resp.status_code == 201, resp.text
    return {"Authorization": f"Bearer {resp.json()['access_token']}"}


def _owner(client, email="second@test.com", **extra):
    return _auth(client.post(f"{API}/auth/register/owner", json={
        "email": email, "phone": "07700900222", "password": "testpass123",
        **({} if extra else {"provider_name": "Second Salon", "provider_address": "2 High St"}), **extra,
    }))


def _client(client, email="ann@test.com", **extra):
    return _auth(client.post(f"{API}/auth/register/client", json={
        "email": email, "password": "testpass123", "name": "Ann Lee", **extra,
    }))


def _admin(client, db):
    headers = _client(client, "admin@test.com")
    db.query(User).filter(User.email == "admin@test.com").update({"role": UserRole.PLATFORM_ADMIN})
    db.commit()
    return headers


def _service(client, headers, price=30, minutes=60):
    pid = client.get(f"{API}/providers/my", headers=headers).json()["id"]
    r = client.post(f"{API}/services/", headers=headers,
                    json={"name": "Gel", "price": price, "duration_minutes": minutes})
    assert r.status_code == 201, r.text
    return pid, r.json()["id"]


def _book(client, pid, sid, starts="2031-03-03T10:00:00", headers=None, **extra):
    return client.post(f"{API}/booking/", headers=headers or {}, json={
        "provider_id": pid, "service_id": sid, "client_name": "Ann", "client_phone": PHONE, "starts_at": starts, **extra,
    })


def _pro_id(client, headers):
    return client.get(f"{API}/professionals/me", headers=headers).json()["id"]


def _slot(client, headers, pid, day="2031-03-03", start="09:00", end="12:00"):
    return client.post(f"{API}/calendar/slots", headers=headers,
                       json={"provider_id": pid, "slot_date": day, "start_time": start, "end_time": end})


# ── Sign-up ───────────────────────────────────────────────────────────────────

@pytest.mark.parametrize("path,extra", [
    ("client", {}), ("owner", {"provider_name": "S"}), ("professional", {"name": "P"}),
])
def test_short_password_is_a_clear_validation_error(client, path, extra):
    r = client.post(f"{API}/auth/register/{path}",
                    json={"email": "x@test.com", "phone": "1", "password": "abc123", **extra})
    assert r.status_code == 422
    assert r.json()["detail"][0]["loc"][-1] == "password"


def test_client_name_is_saved_and_phone_is_optional(client):
    assert client.get(f"{API}/users/me", headers=_client(client)).json()["name"] == "Ann Lee"


def test_bad_invite_does_not_leave_an_account_behind(client):
    body = {"email": "p@test.com", "phone": "1", "password": "testpass123", "name": "P"}
    assert client.post(f"{API}/auth/register/professional", json={**body, "invite_token": "nope"}).status_code == 404
    assert client.post(f"{API}/auth/register/professional", json=body).status_code == 201


@pytest.mark.parametrize("email,status", [("invited@test.com", "active"), ("other@test.com", "pending")])
def test_invited_professional_is_active_only_with_the_invited_email(client, owner_headers, email, status):
    pid = client.get(f"{API}/providers/my", headers=owner_headers).json()["id"]
    token = client.post(f"{API}/invites/provider/{pid}", headers=owner_headers,
                        json={"invited_email": "invited@test.com"}).json()["token"]
    _auth(client.post(f"{API}/auth/register/professional", json={
        "email": email, "phone": "1", "password": "testpass123", "name": "P", "invite_token": token}))
    team = client.get(f"{API}/professionals/provider/{pid}", headers=owner_headers).json()
    assert [m["status"] for m in team] == [status]


def test_login_is_limited_after_repeated_failures(client):
    _client(client)
    for _ in range(attempts.MAX_FAILURES):
        assert client.post(f"{API}/auth/login", json={"email": "ann@test.com", "password": "wrong"}).status_code == 401
    good = {"email": "ANN@test.com", "password": "testpass123"}
    assert client.post(f"{API}/auth/login", json=good).status_code == 429


def test_password_reset_link_works_once(client, db, monkeypatch):
    _client(client)
    sent = []
    monkeypatch.setattr(auth_services, "send_email", lambda to, subject, html: sent.append((to, html)) or True)
    assert client.post(f"{API}/auth/password/forgot", json={"email": "nobody@test.com"}).status_code == 202
    assert client.post(f"{API}/auth/password/forgot", json={"email": "ann@test.com"}).status_code == 202
    assert [to for to, _ in sent] == ["ann@test.com"]
    token = sent[0][1].split("token=")[1].split('"')[0]
    body = {"token": token, "password": "brandnew123"}
    # a reset token is not a login token
    assert client.get(f"{API}/users/me", headers={"Authorization": f"Bearer {token}"}).status_code == 401
    assert client.post(f"{API}/auth/password/reset", json=body).status_code == 204
    assert client.post(f"{API}/auth/password/reset", json=body).status_code == 400
    assert client.post(f"{API}/auth/login", json={"email": "ann@test.com", "password": "brandnew123"}).status_code == 200


@pytest.mark.parametrize("at_sign_up", [True, False])
def test_solo_owner_can_publish_hours_and_be_booked(client, at_sign_up):
    solo = _auth(client.post(f"{API}/auth/register/owner", json={
        "email": "solo@test.com", "phone": "1", "password": "testpass123", "name": "Mia",
        "provider_name": "Mia Nails", "works_there": at_sign_up}))
    if not at_sign_up:
        assert client.post(f"{API}/professionals/me/own-provider", headers=solo).status_code == 201
        assert client.post(f"{API}/professionals/me/own-provider", headers=solo).status_code == 201  # repeatable
    pid, sid = _service(client, solo)
    assert _slot(client, solo, pid).status_code == 201
    r = _book(client, pid, sid)
    assert r.status_code == 201 and r.json()["professional_name"] == "Mia"
    assert len(client.get(f"{API}/sessions/", headers=solo).json()) == 1


def test_expired_token_is_not_treated_as_a_guest(client):
    assert client.get(f"{API}/booking/lookup", headers={"Authorization": "Bearer old"}).status_code == 401


# ── Bookings: privacy ─────────────────────────────────────────────────────────

def test_phone_alone_reveals_nothing(client, owner_headers):
    pid, sid = _service(client, owner_headers)
    first = _book(client, pid, sid).json()
    second = _book(client, pid, sid, "2031-03-04T10:00:00").json()
    assert client.get(f"{API}/booking/lookup", params={"phone": PHONE}).json() == []
    found = client.post(f"{API}/booking/find", json={"phone": PHONE, "codes": [first["confirmation_code"].lower()]})
    assert [b["session_id"] for b in found.json()] == [first["session_id"]]  # one code does not open the other
    assert client.post(f"{API}/booking/find", json={"phone": "1", "codes": [second["confirmation_code"]]}).json() == []


def test_booking_code_guessing_is_limited(client):
    for _ in range(attempts.MAX_FAILURES):
        assert client.post(f"{API}/booking/find", json={"phone": PHONE, "codes": ["AAAAAAAA"]}).status_code == 200
    assert client.post(f"{API}/booking/find", json={"phone": PHONE, "codes": ["AAAAAAAA"]}).status_code == 429


def test_guest_booking_can_be_claimed_after_sign_up(client, owner_headers):
    pid, sid = _service(client, owner_headers)
    code = _book(client, pid, sid).json()["confirmation_code"]
    ann, eve = _client(client), _client(client, "eve@test.com")
    body = {"phone": PHONE, "codes": [code]}
    assert len(client.post(f"{API}/booking/claim", json=body, headers=ann).json()) == 1
    assert client.post(f"{API}/booking/claim", json=body, headers=eve).json() == []  # already Ann's
    assert len(client.get(f"{API}/booking/lookup", headers=ann).json()) == 1
    assert client.get(f"{API}/booking/lookup", headers=eve).json() == []
    # booking while signed in links straight away
    assert _book(client, pid, sid, "2031-03-05T10:00:00", ann).status_code == 201
    assert len(client.get(f"{API}/booking/lookup", headers=ann).json()) == 2


# ── Bookings: rules ───────────────────────────────────────────────────────────

def test_booking_validates_service_professional_and_time(client, owner_headers, professional_headers):
    pid, sid = _service(client, owner_headers)
    other_pid, other_sid = _service(client, _owner(client))
    assert _book(client, pid, other_sid).status_code == 400
    assert _book(client, other_pid, other_sid, professional_id=_pro_id(client, professional_headers)).status_code == 400
    assert _book(client, pid, sid, "2020-01-01T10:00:00").status_code == 400


def test_any_professional_is_assigned_and_cannot_be_double_booked(client, owner_headers, professional_headers):
    pid, sid = _service(client, owner_headers)
    assert _slot(client, professional_headers, pid).status_code == 201
    r = _book(client, pid, sid)
    assert r.status_code == 201 and r.json()["professional_name"] == "Test Pro"
    assert _book(client, pid, sid).status_code == 409
    assert _book(client, pid, sid, "2031-03-03T11:30:00").status_code == 409  # would end after the shift
    assert _book(client, pid, sid, "2031-03-03T11:00:00").status_code == 201


def test_unassigned_bookings_do_not_block_other_salons(client, owner_headers):
    a, b = _service(client, owner_headers), _service(client, _owner(client))
    assert _book(client, *a).status_code == 201
    assert _book(client, *b).status_code == 201


def test_google_blocked_time_is_not_offered(client, db, owner_headers, professional_headers):
    from app.modules.calendar.models import WorkSlot
    pid, sid = _service(client, owner_headers)
    _slot(client, professional_headers, pid)
    slot = db.query(WorkSlot).one()
    db.add(WorkSlot(professional_id=slot.professional_id, provider_id=pid, slot_date=slot.slot_date,
                    start_time=slot.start_time, end_time=slot.start_time.replace(hour=11), is_available=False))
    db.commit()
    free = client.get(f"{API}/calendar/availability", params={"provider_id": pid, "date": "2031-03-03"}).json()
    assert [s["start_time"] for s in free] == ["11:00:00"]
    assert _book(client, pid, sid, "2031-03-03T10:00:00").status_code == 409


def test_professional_cannot_publish_hours_at_a_strangers_salon(client, owner_headers, professional_headers):
    other = client.get(f"{API}/providers/my", headers=_owner(client)).json()["id"]
    assert _slot(client, professional_headers, other).status_code == 403


def test_finished_or_past_bookings_cannot_be_cancelled(client, db, owner_headers):
    pid, sid = _service(client, owner_headers)
    b = _book(client, pid, sid).json()
    row = db.get(Booking, b["session_id"])
    body = {"confirmation_code": b["confirmation_code"], "phone": PHONE}
    row.status = SessionStatus.COMPLETED
    db.commit()
    assert client.post(f"{API}/booking/{row.id}/cancel", json=body).status_code == 409
    row.status, row.starts_at = SessionStatus.CONFIRMED, salon_now() - timedelta(minutes=5)
    db.commit()
    assert client.post(f"{API}/booking/{row.id}/cancel", json=body).status_code == 409


def test_rescheduling_moves_the_end_and_checks_conflicts(client, owner_headers, professional_headers):
    pid, sid = _service(client, owner_headers)
    pro = _pro_id(client, professional_headers)
    first = _book(client, pid, sid, professional_id=pro).json()["session_id"]
    _book(client, pid, sid, "2031-03-03T14:00:00", professional_id=pro)
    url = f"{API}/sessions/{first}"
    r = client.patch(url, headers=owner_headers, json={"starts_at": "2031-03-03T12:00:00"})
    assert r.status_code == 200 and r.json()["ends_at"] == "2031-03-03T13:00:00"
    assert client.patch(url, headers=owner_headers, json={"starts_at": "2031-03-03T13:30:00"}).status_code == 409
    assert client.get(url, headers=owner_headers).json()["starts_at"] == "2031-03-03T12:00:00"


def test_aware_times_become_uk_local():
    assert to_salon_time(datetime.fromisoformat("2031-07-01T09:00:00+00:00")) == datetime(2031, 7, 1, 10)


# ── Tenant isolation ──────────────────────────────────────────────────────────

def test_owner_can_list_and_create_services_but_not_for_others(client, owner_headers):
    pid, sid = _service(client, owner_headers)
    assert [s["id"] for s in client.get(f"{API}/services/my", headers=owner_headers).json()] == [sid]
    other = client.get(f"{API}/providers/my", headers=_owner(client)).json()["id"]
    body = {"name": "X", "price": 1, "provider_ids": [other]}
    assert client.post(f"{API}/services/", headers=owner_headers, json=body).status_code == 403
    assert client.post(f"{API}/services/provider/{pid}", headers=owner_headers, json=body).status_code == 403
    assert client.patch(f"{API}/services/{sid}", headers=owner_headers, json={"provider_ids": [pid, other]}).status_code == 403


def test_owner_without_a_business_sees_no_sessions(client, db, owner_headers):
    pid, sid = _service(client, owner_headers)
    _book(client, pid, sid)
    db.add(Provider(name="Listed", settings={}))
    db.commit()
    listed = db.query(Provider).filter(Provider.name == "Listed").one().id
    waiting = _owner(client, claim_provider_id=listed)
    assert client.get(f"{API}/sessions/", headers=waiting).json() == []


def test_strangers_cannot_read_clients_reports_payments_or_pay(client, db, owner_headers, professional_headers):
    pid, sid = _service(client, owner_headers)
    pro = _pro_id(client, professional_headers)
    booking = _book(client, pid, sid, professional_id=pro).json()["session_id"]
    client_id = client.get(f"{API}/clients/", headers=owner_headers).json()[0]["id"]
    db.add(Payment(session_id=booking, amount=30, status=PaymentStatus.PENDING))
    db.commit()
    stranger = _owner(client)
    assert client.get(f"{API}/clients/{client_id}", headers=stranger).status_code == 404
    assert client.patch(f"{API}/clients/{client_id}", headers=stranger, json={"name": "Hacked"}).status_code == 404
    assert client.get(f"{API}/clients/lookup", params={"phone": PHONE}, headers=stranger).status_code == 404
    assert client.get(f"{API}/reports/professional/{pro}", headers=stranger).status_code == 404
    assert client.get(f"{API}/payments/session/{booking}", headers=stranger).status_code == 403
    assert client.get(f"{API}/professionals/{pro}/providers", headers=stranger).status_code == 403
    assert client.get(f"{API}/clients/{client_id}", headers=owner_headers).json()["name"] == "Ann"
    assert client.get(f"{API}/reports/professional/{pro}", headers=owner_headers).status_code == 200
    public = client.get(f"{API}/professionals/{pro}").json()
    assert "payment_amount" not in public["professional_providers"][0]
    assert "total_revenue" not in client.get(f"{API}/professionals/{pro}/stats").json()


def test_only_the_client_of_a_completed_visit_can_review_it(client, db, owner_headers, professional_headers):
    pid = client.get(f"{API}/providers/my", headers=owner_headers).json()["id"]
    pro = _pro_id(client, professional_headers)
    ann, eve = _client(client), _client(client, "eve@test.com")
    ann_id = client.get(f"{API}/users/me", headers=ann).json()["id"]
    visit = completed_visit(db, pro, pid, client_user_id=ann_id)
    booked = completed_visit(db, pro, pid, client_user_id=ann_id, status=SessionStatus.CONFIRMED)

    def review(headers=None, **data):
        return client.post(f"{API}/reviews/", headers=headers or {}, json={"rating": 5, **data})

    assert review(professional_id=pro, provider_id=pid, client_name="Fake").status_code == 403
    assert review(session_id=visit.id).status_code == 403
    assert review(session_id=visit.id, client_phone=visit.client_phone, confirmation_code="WRONG").status_code == 403
    assert review(eve, session_id=visit.id).status_code == 403
    assert review(ann, session_id=booked.id).status_code == 409
    assert review(ann, session_id=visit.id).status_code == 201
    assert review(ann, session_id=visit.id).status_code == 409
    assert len(client.get(f"{API}/reviews/", params={"provider_id": pid}).json()) == 1
    assert len(client.get(f"{API}/reviews/mine", headers=ann).json()) == 1
    assert client.get(f"{API}/reviews/mine", headers=eve).json() == []
    assert {b["session_id"]: b["reviewed"] for b in client.get(f"{API}/booking/lookup", headers=ann).json()} == {
        visit.id: True, booked.id: False}


def test_owner_moderates_only_own_reviews(client, db, owner_headers, professional_headers):
    pid = client.get(f"{API}/providers/my", headers=owner_headers).json()["id"]
    visit = completed_visit(db, _pro_id(client, professional_headers), pid)
    review = client.post(f"{API}/reviews/", json={
        "session_id": visit.id, "client_phone": visit.client_phone, "confirmation_code": confirmation_code_for(visit.id),
        "rating": 1,
    }).json()["id"]
    url = f"{API}/reviews/{review}/publish?published=false"
    assert client.patch(url, headers=_owner(client)).status_code == 403
    assert client.patch(url, headers=owner_headers).status_code == 200


def test_admin_user_list_has_no_password_hashes(client, db, owner_headers):
    rows = client.get(f"{API}/admin/users", headers=_admin(client, db)).json()
    assert rows and all("hashed_password" not in r for r in rows)


def test_google_calendar_state_cannot_be_forged():
    assert read_oauth_state(sign_oauth_state(7)) == 7
    assert read_oauth_state("7") is None


# ── Claiming a listing ────────────────────────────────────────────────────────

def test_claiming_a_listing(client, db):
    listing = Provider(name="Rose Nails", address="1 Rd", logo_url="https://picsum.photos/x",
                       settings={"import_source": "scraped-uk-import", "website": "https://rose.example"})
    db.add(listing)
    db.commit()
    pid = listing.id
    assert client.get(f"{API}/providers/public/{pid}").json()["is_claimed"] is False
    first, second = _owner(client, "rose@test.com", claim_provider_id=pid), _owner(client, "fake@test.com", claim_provider_id=pid)
    assert client.get(f"{API}/providers/my", headers=first).status_code == 404  # nothing before approval
    assert client.get(f"{API}/providers/my/claim", headers=first).json()["status"] == "pending"
    admin = _admin(client, db)
    assert client.get(f"{API}/admin/claims", headers=first).status_code == 403
    claims = client.get(f"{API}/admin/claims", headers=admin).json()
    assert [c["user_email"] for c in claims] == ["rose@test.com", "fake@test.com"]
    assert client.patch(f"{API}/admin/claims/{claims[0]['id']}?approve=true", headers=admin).status_code == 200
    mine = client.get(f"{API}/providers/my", headers=first).json()
    assert mine["id"] == pid and mine["logo_url"] is None
    assert mine["settings"] == {"website": "https://rose.example"}  # the importer no longer owns it
    assert client.get(f"{API}/providers/my/claim", headers=second).json()["status"] == "rejected"
    assert client.get(f"{API}/providers/public/{pid}").json()["is_claimed"] is True
    late = client.post(f"{API}/auth/register/owner", json={
        "email": "late@test.com", "phone": "1", "password": "testpass123", "claim_provider_id": pid})
    assert late.status_code == 409
    db.rollback()  # what closing the request's session does in production
    assert db.query(User).filter(User.email == "late@test.com").count() == 0


def test_unclaimed_listing_takes_no_bookings(client, db, owner_headers):
    _, sid = _service(client, owner_headers)
    db.add(Provider(name="Listed"))
    db.commit()
    pid = db.query(Provider).filter(Provider.name == "Listed").one().id
    assert _book(client, pid, sid).status_code == 403


# ── Money ─────────────────────────────────────────────────────────────────────

def test_pence_are_never_lost():
    assert all(to_pence(p / 100) == p for p in range(100_000))
    assert percent_of(19.99, 30) == 6.0
    assert percent_of(0.05, 50) == 0.03  # half a penny rounds up


def _fake_stripe(monkeypatch):
    created = []

    def create(**kw):
        created.append(kw)
        return SimpleNamespace(id=f"cs_{len(created)}", url="https://stripe.example")
    monkeypatch.setattr(payments.stripe.checkout.Session, "create", create)
    monkeypatch.setattr(payments.stripe.checkout.Session, "expire", lambda sid: None)
    return created


def _webhook(client, monkeypatch, checkout_id):
    event = {"type": "checkout.session.completed", "data": {"object": {"id": checkout_id, "payment_intent": f"pi_{checkout_id}"}}}
    monkeypatch.setattr(payments.stripe.Webhook, "construct_event", lambda *a: event)
    assert client.post(f"{API}/payments/webhook", content=b"{}").status_code == 200


def _checkout(client, booking, kind, url=None):
    url = url or settings.PUBLIC_APP_URL + "/ok"
    return client.post(f"{API}/payments/checkout", json={
        "session_id": booking, "payment_type": kind, "success_url": url, "cancel_url": url})


def test_deposit_then_balance_adds_up_to_the_price(client, db, owner_headers, monkeypatch):
    created = _fake_stripe(monkeypatch)
    pid, sid = _service(client, owner_headers, price=19.99)
    client.patch(f"{API}/providers/{pid}", headers=owner_headers, json={"deposit_percentage": 25})
    booking = _book(client, pid, sid).json()["session_id"]

    assert _checkout(client, booking, "deposit").status_code == 200
    _webhook(client, monkeypatch, "cs_1")
    _webhook(client, monkeypatch, "cs_1")  # redelivered
    assert _checkout(client, booking, "deposit").status_code == 409
    assert _checkout(client, booking, "full").status_code == 200
    _webhook(client, monkeypatch, "cs_2")

    charged = [c["line_items"][0]["price_data"]["unit_amount"] for c in created]
    assert charged == [500, 1499]
    row = db.get(Booking, booking)
    assert (row.deposit_paid, row.total_paid, row.status) == (5.0, 19.99, SessionStatus.CONFIRMED)
    assert _checkout(client, booking, "full").status_code == 409


def test_checkout_guards(client, db, owner_headers, monkeypatch):
    _fake_stripe(monkeypatch)
    pid, sid = _service(client, owner_headers)
    booking = _book(client, pid, sid).json()["session_id"]
    assert _checkout(client, booking, "full", "https://evil.example/x").status_code == 400
    assert _checkout(client, booking, "full").status_code == 200
    db.get(Booking, booking).status = SessionStatus.CANCELLED
    db.commit()
    assert _checkout(client, booking, "full").status_code == 409
    _webhook(client, monkeypatch, "cs_1")  # paid just as it was cancelled: record it, do not revive the booking
    row = db.get(Booking, booking)
    assert row.status == SessionStatus.CANCELLED and row.total_paid == 30
    assert db.query(Payment).one().payment_type == PaymentType.FULL
