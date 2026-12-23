from datetime import datetime, timedelta
from jose import JWTError, jwt
from sqlalchemy.orm import Session
from fastapi import HTTPException, status

from app.config import settings
from app.modules.users.models import User, RefreshToken
from app.modules.users.services import get_user_by_email, get_user_by_phone, hash_password, verify_password
import hashlib
import secrets

from app.core.attempts import check_attempts, clear_attempts, record_failed_attempt
from app.core.email import send_email

RESET_TOKEN_MINUTES = 60


def create_access_token(user: User) -> str:
    expire = datetime.utcnow() + timedelta(minutes=settings.JWT_ACCESS_TOKEN_EXPIRE_MINUTES)
    payload = {
        "sub": str(user.id),
        "email": user.email,
        "role": user.role.value,
        "exp": expire,
    }
    return jwt.encode(payload, settings.JWT_SECRET_KEY, algorithm=settings.JWT_ALGORITHM)


def create_refresh_token(db: Session, user: User) -> str:
    token_str = secrets.token_urlsafe(64)
    expire = datetime.utcnow() + timedelta(days=settings.JWT_REFRESH_TOKEN_EXPIRE_DAYS)
    rt = RefreshToken(user_id=user.id, token=token_str, expires_at=expire)
    db.add(rt)
    db.commit()
    return token_str


def authenticate_user(db: Session, password: str, email: str | None = None, phone: str | None = None) -> User:
    attempt_key = f"login:{(email or phone or '').strip().lower()}"
    check_attempts(attempt_key)
    user = None
    if email:
        user = get_user_by_email(db, email)
    elif phone:
        user = get_user_by_phone(db, phone)
    # Apple / Google accounts have no password until the user sets one
    if not user or not user.hashed_password or not verify_password(password, user.hashed_password):
        record_failed_attempt(attempt_key)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid credentials",
        )
    clear_attempts(attempt_key)
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is disabled",
        )
    return user


def refresh_access_token(db: Session, refresh_token_str: str) -> tuple[str, str]:
    rt = (
        db.query(RefreshToken)
        .filter(
            RefreshToken.token == refresh_token_str,
            RefreshToken.revoked == False,  # noqa: E712
            RefreshToken.expires_at > datetime.utcnow(),
        )
        .first()
    )
    if not rt:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired refresh token",
        )
    # Rotate token
    rt.revoked = True
    db.commit()

    user = rt.user
    new_access = create_access_token(user)
    new_refresh = create_refresh_token(db, user)
    return new_access, new_refresh


def revoke_all_tokens(db: Session, user_id: int) -> None:
    db.query(RefreshToken).filter(
        RefreshToken.user_id == user_id, RefreshToken.revoked == False  # noqa: E712
    ).update({"revoked": True})
    db.commit()


def _password_fingerprint(user: User) -> str:
    """Changes with the password, which makes a reset link single-use."""
    return hashlib.sha256((user.hashed_password or "").encode()).hexdigest()[:16]


def create_password_reset_token(user: User) -> str:
    return jwt.encode(
        {
            "reset": str(user.id),
            "fp": _password_fingerprint(user),
            "exp": datetime.utcnow() + timedelta(minutes=RESET_TOKEN_MINUTES),
        },
        settings.JWT_SECRET_KEY,
        algorithm=settings.JWT_ALGORITHM,
    )


def send_password_reset(user: User) -> bool:
    link = f"{settings.PUBLIC_APP_URL}/reset-password?token={create_password_reset_token(user)}"
    return send_email(
        user.email,
        "Reset your ProBook password",
        f"<p>Someone asked to reset the password of your ProBook account.</p>"
        f'<p><a href="{link}">Choose a new password</a></p>'
        f"<p>The link works once and expires in {RESET_TOKEN_MINUTES} minutes. "
        f"If this wasn't you, ignore this email.</p>",
    )


def reset_password(db: Session, token: str, password: str) -> User:
    invalid = HTTPException(status_code=400, detail="This reset link is invalid or has expired")
    try:
        payload = jwt.decode(token, settings.JWT_SECRET_KEY, algorithms=[settings.JWT_ALGORITHM])
        user_id = int(payload["reset"])
    except (JWTError, KeyError, ValueError):
        raise invalid
    user = db.query(User).filter(User.id == user_id, User.is_active == True).first()  # noqa: E712
    if not user or payload.get("fp") != _password_fingerprint(user):
        raise invalid
    user.hashed_password = hash_password(password)
    db.commit()
    revoke_all_tokens(db, user.id)
    clear_attempts(f"login:{user.email}")
    return user
