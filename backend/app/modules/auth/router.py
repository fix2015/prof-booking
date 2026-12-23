import json
import logging
from urllib.parse import urlencode

from fastapi import APIRouter, BackgroundTasks, Depends, Form, HTTPException, Request
from fastapi.responses import RedirectResponse
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies import get_current_user
from app.modules.auth.schemas import (
    LoginRequest, TokenResponse, RefreshRequest,
    OwnerRegisterRequest, ProfessionalRegisterRequest, ClientRegisterRequest,
    SocialLoginRequest, SocialTokenResponse, ProvidersResponse, SetPasswordRequest,
    ForgotPasswordRequest, ResetPasswordRequest,
)
from app.modules.auth import social
from app.config import settings
from app.core.alerts import notify_admin
from app.core.attempts import check_attempts, record_failed_attempt
from app.modules.auth.services import (
    authenticate_user, create_access_token, create_refresh_token,
    refresh_access_token, reset_password, revoke_all_tokens, send_password_reset,
)
from app.modules.users.models import AuthIdentity, AuthProvider, User, UserRole
from app.modules.users.services import create_user, get_user_by_email, hash_password, verify_password
from app.modules.users.schemas import UserCreate
from app.modules.salons.claims import create_claim
from app.modules.salons.services import create_provider_for_owner
from app.modules.masters.services import add_owner_to_team, create_professional_profile
from app.modules.masters.models import ProfessionalProvider, ProfessionalStatus
from app.modules.invites.services import consume_invite, validate_invite_token

router = APIRouter()
logger = logging.getLogger(__name__)


@router.post("/login", response_model=TokenResponse)
def login(data: LoginRequest, db: Session = Depends(get_db)):
    user = authenticate_user(db, data.password, email=data.email, phone=data.phone)
    access_token = create_access_token(user)
    refresh_token = create_refresh_token(db, user)
    return TokenResponse(
        access_token=access_token,
        refresh_token=refresh_token,
        user_id=user.id,
        role=user.role,
    )


@router.post("/refresh", response_model=TokenResponse)
def refresh(data: RefreshRequest, db: Session = Depends(get_db)):
    access_token, new_refresh = refresh_access_token(db, data.refresh_token)
    from app.modules.users.models import RefreshToken
    rt = db.query(RefreshToken).filter(RefreshToken.token == new_refresh).first()
    return TokenResponse(
        access_token=access_token,
        refresh_token=new_refresh,
        user_id=rt.user_id,
        role=rt.user.role,
    )


@router.post("/logout", status_code=204)
def logout(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    revoke_all_tokens(db, current_user.id)


@router.post("/register/owner", response_model=TokenResponse, status_code=201)
def register_owner(data: OwnerRegisterRequest, db: Session = Depends(get_db)):
    user = create_user(
        db,
        UserCreate(
            email=data.email,
            phone=data.phone,
            password=data.password,
            role=UserRole.PROVIDER_OWNER,
            name=data.name,
        ),
        commit=False,
    )
    if data.claim_provider_id is not None:
        create_claim(db, user, data.claim_provider_id)
    else:
        create_provider_for_owner(
            db,
            owner_user=user,
            provider_name=data.provider_name.strip(),
            provider_address=(data.provider_address or "").strip(),
            worker_payment_amount=data.worker_payment_amount,
            phone=data.phone,
        )
        if data.works_there:
            add_owner_to_team(db, user, (data.name or "").strip() or data.provider_name.strip())
    notify_admin(f"🎉 New sign-up: owner {user.email}")
    access_token = create_access_token(user)
    refresh_token = create_refresh_token(db, user)
    return TokenResponse(
        access_token=access_token,
        refresh_token=refresh_token,
        user_id=user.id,
        role=user.role,
    )


@router.post("/register/professional", response_model=TokenResponse, status_code=201)
def register_professional(data: ProfessionalRegisterRequest, db: Session = Depends(get_db)):
    invite = validate_invite_token(db, data.invite_token) if data.invite_token else None  # before creating anything
    user = create_user(
        db,
        UserCreate(
            email=data.email,
            phone=data.phone,
            password=data.password,
            role=UserRole.PROFESSIONAL,
            name=data.name,
        ),
        commit=False,
    )
    provider_id = consume_invite(invite, user) if invite else None

    professional = create_professional_profile(
        db,
        user=user,
        name=data.name,
        phone=data.phone,
        social_links=data.social_links or {},
        provider_id=provider_id,
        # The owner already chose this person; anyone else holding the link still needs approval
        provider_status=(
            ProfessionalStatus.ACTIVE if invite and invite.invited_email == user.email else ProfessionalStatus.PENDING
        ),
    )

    # Self-selected providers (without invite) — create PENDING requests
    for pid in (data.provider_ids or []):
        if pid == provider_id:
            continue  # already handled via invite
        existing = db.query(ProfessionalProvider).filter(
            ProfessionalProvider.professional_id == professional.id,
            ProfessionalProvider.provider_id == pid,
        ).first()
        if not existing:
            db.add(ProfessionalProvider(
                professional_id=professional.id,
                provider_id=pid,
                status=ProfessionalStatus.PENDING,
            ))
    db.commit()
    notify_admin(f"🎉 New sign-up: professional {user.email}")
    access_token = create_access_token(user)
    refresh_token = create_refresh_token(db, user)
    return TokenResponse(
        access_token=access_token,
        refresh_token=refresh_token,
        user_id=user.id,
        role=user.role,
    )


@router.post("/register/client", response_model=TokenResponse, status_code=201)
def register_client(data: ClientRegisterRequest, db: Session = Depends(get_db)):
    user = create_user(db, UserCreate(
        email=data.email,
        phone=data.phone,
        password=data.password,
        role=UserRole.CLIENT,
        name=data.name,
    ))
    notify_admin(f"🎉 New sign-up: client {user.email}")
    access_token = create_access_token(user)
    refresh_token = create_refresh_token(db, user)
    return TokenResponse(
        access_token=access_token,
        refresh_token=refresh_token,
        user_id=user.id,
        role=user.role,
    )


# Backward-compat alias — keeps old /register/master endpoint working
@router.post("/register/master", response_model=TokenResponse, status_code=201, include_in_schema=False)
def register_master(data: ProfessionalRegisterRequest, db: Session = Depends(get_db)):
    return register_professional(data, db)


# ─── Sign in with Apple / Google ───

@router.get("/providers", response_model=ProvidersResponse)
def providers():
    return {**social.provider_status(), "password_reset": settings.EMAIL_CONFIGURED}


@router.post("/password/forgot", status_code=202)
def forgot_password(data: ForgotPasswordRequest, background: BackgroundTasks, db: Session = Depends(get_db)):
    """Always 202, so the answer does not reveal which emails have an account."""
    key = f"forgot:{data.email.lower()}"
    check_attempts(key)
    record_failed_attempt(key)
    user = get_user_by_email(db, data.email)
    if user and user.is_active:
        background.add_task(send_password_reset, user)
    return {"ok": True}


@router.post("/password/reset", status_code=204)
def reset_password_endpoint(data: ResetPasswordRequest, db: Session = Depends(get_db)):
    reset_password(db, data.token, data.password)


def _save_apple_refresh_token(db: Session, identity: AuthIdentity, refresh_token: str | None, client_id: str) -> None:
    if not refresh_token:
        return
    identity.apple_refresh_token = social.encrypt_secret(refresh_token)
    identity.apple_client_id = client_id
    db.commit()


def _resolve_social_user(db: Session, verified: social.VerifiedIdentity, display_name: str | None):
    """Known identity → its user; verified email of an existing account → link; else a new client account."""
    provider = AuthProvider(verified.provider)
    identity = db.query(AuthIdentity).filter(
        AuthIdentity.provider == provider, AuthIdentity.provider_user_id == verified.sub,
    ).first()
    if identity:
        return identity.user, identity, False

    if not verified.email:
        raise social.SocialAuthError("Your account did not share an email address", 400)

    user = get_user_by_email(db, verified.email)
    is_new = user is None
    if user and not verified.email_verified:
        raise social.SocialAuthError("An account with this email already exists. Sign in with your password.", 409)
    if is_new:
        user = User(
            email=verified.email,
            name=(display_name or verified.name or "").strip()[:255] or None,
            hashed_password=None,
            role=UserRole.CLIENT,
            is_verified=verified.email_verified,
        )
        db.add(user)
        db.flush()
    identity = AuthIdentity(user_id=user.id, provider=provider, provider_user_id=verified.sub, email=verified.email)
    db.add(identity)
    db.commit()
    db.refresh(user)
    if is_new:
        notify_admin(f"🎉 New sign-up: client {user.email} (via {provider.value})")
    return user, identity, is_new


@router.post("/social", response_model=SocialTokenResponse)
def social_login(data: SocialLoginRequest, request: Request, db: Session = Depends(get_db)):
    ip = request.client.host if request.client else "unknown"
    try:
        social.check_rate_limit(ip)
        if not social.provider_status()[data.provider]:
            raise social.SocialAuthError(
                f"{'Apple' if data.provider == 'apple' else 'Google'} sign-in is not configured", 503,
            )
        verified = social.verify_id_token(data.provider, data.token)
        # Android hand-off: the Apple callback already redeemed the code and kept the refresh token + name
        handoff = social.take_apple_sign_in(data.token) if data.provider == "apple" else None
        user, identity, is_new = _resolve_social_user(db, verified, data.name or (handoff or {}).get("name"))
    except social.SocialAuthError as exc:
        if exc.status_code in (400, 401, 409):
            social.record_failure(ip)
        raise HTTPException(status_code=exc.status_code, detail=str(exc))

    if not user.is_active:
        raise HTTPException(status_code=403, detail="Account is disabled")

    if data.provider == "apple":
        try:
            if data.authorization_code:
                tokens = social.exchange_apple_code(data.authorization_code, verified.audience)
                _save_apple_refresh_token(db, identity, tokens.get("refresh_token"), verified.audience)
            elif handoff:
                _save_apple_refresh_token(db, identity, handoff.get("refresh_token"), handoff["client_id"])
        except Exception as exc:  # noqa: BLE001 — sign-in still succeeds; only revocation would be impossible
            logger.error("Storing Apple refresh token failed: %s", exc)

    return SocialTokenResponse(
        access_token=create_access_token(user),
        refresh_token=create_refresh_token(db, user),
        user_id=user.id,
        role=user.role,
        is_new_user=is_new,
    )


@router.post("/apple/callback", include_in_schema=False)
def apple_callback(
    code: str | None = Form(None),
    id_token: str | None = Form(None),
    user: str | None = Form(None),
    error: str | None = Form(None),
):
    """Apple's form_post return URL for the Android flow: redeems the code, keeps the refresh token for
    /auth/social and hands the id_token to the app through its custom URL scheme."""
    def back(**params):
        return RedirectResponse(f"{settings.APPLE_ANDROID_APP_SCHEME}://apple-login?{urlencode(params)}", status_code=303)

    if not social.provider_status()["apple"]:
        return back(success="false", error="not_configured")
    if not code or not id_token:
        return back(success="false", error=error or "missing_code")
    try:
        verified = social.verify_id_token("apple", id_token)
        tokens = social.exchange_apple_code(code, verified.audience)
    except Exception as exc:  # noqa: BLE001
        logger.error("Apple callback failed: %s", exc)
        return back(success="false", error="server_error")

    name = None
    try:
        parsed = json.loads(user or "null") or {}
        name = " ".join(filter(None, [parsed.get("name", {}).get("firstName"), parsed.get("name", {}).get("lastName")])) or None
    except (ValueError, AttributeError):
        pass  # `user` is only sent on the first sign-in

    final_token = tokens.get("id_token") or id_token
    social.stash_apple_sign_in(final_token, refresh_token=tokens.get("refresh_token"), client_id=verified.audience, name=name)
    return back(success="true", id_token=final_token, access_token=tokens.get("access_token", ""))


@router.post("/password", status_code=204)
def set_password(
    data: SetPasswordRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Add a password to an Apple / Google account, or change it (requires the current password)."""
    if current_user.hashed_password and not (
        data.current_password and verify_password(data.current_password, current_user.hashed_password)
    ):
        raise HTTPException(status_code=401, detail="Current password is incorrect")
    current_user.hashed_password = hash_password(data.password)
    db.commit()
