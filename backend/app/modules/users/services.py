from sqlalchemy import delete
from sqlalchemy.orm import Session
from fastapi import HTTPException, status
from passlib.context import CryptContext
from typing import Optional
import logging

from app.modules.users.models import AuthIdentity, AuthProvider, User, UserRole, RefreshToken
from app.modules.users.schemas import UserCreate, UserUpdate

logger = logging.getLogger(__name__)

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")


def hash_password(password: str) -> str:
    return pwd_context.hash(password)


def verify_password(plain: str, hashed: str) -> bool:
    return pwd_context.verify(plain, hashed)


def get_user_by_email(db: Session, email: str) -> Optional[User]:
    return db.query(User).filter(User.email == email.strip().lower()).first()


def get_user_by_phone(db: Session, phone: str) -> Optional[User]:
    return db.query(User).filter(User.phone == phone).first()


def get_user_by_id(db: Session, user_id: int) -> Optional[User]:
    return db.query(User).filter(User.id == user_id).first()


def create_user(db: Session, data: UserCreate, commit: bool = True) -> User:
    """commit=False only flushes, so the caller can create the user and its profile in one transaction."""
    if get_user_by_email(db, data.email):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Email already registered",
        )
    user = User(
        email=data.email.lower(),
        phone=data.phone,
        name=(data.name or "").strip()[:255] or None,
        hashed_password=hash_password(data.password),
        role=data.role,
    )
    db.add(user)
    if not commit:
        db.flush()
        return user
    db.commit()
    db.refresh(user)
    return user


def update_user(db: Session, user: User, data: UserUpdate) -> User:
    for field, value in data.model_dump(exclude_none=True).items():
        setattr(user, field, value)
    db.commit()
    db.refresh(user)
    return user


def list_users(db: Session, role: Optional[UserRole] = None, skip: int = 0, limit: int = 50):
    query = db.query(User)
    if role:
        query = query.filter(User.role == role)
    return query.offset(skip).limit(limit).all()


def delete_user(db: Session, user: User) -> None:
    """Permanently delete the account (App Store / Play Store account-deletion requirement).

    Child rows (professional profile, provider owner, refresh tokens, notifications,
    calendar connection) are removed by the database's ON DELETE CASCADE; invites keep
    their rows with the user reference set to NULL.
    """
    # Sign in with Apple: revoke the user's token (guideline 5.1.1(v)); deletion goes ahead even if it fails
    from app.modules.auth.social import decrypt_secret, revoke_apple_token
    for identity in user.identities:
        if identity.provider == AuthProvider.APPLE and identity.apple_refresh_token:
            try:
                revoke_apple_token(decrypt_secret(identity.apple_refresh_token), identity.apple_client_id)
            except Exception as exc:  # noqa: BLE001
                logger.error("Apple revoke on delete failed for user %s: %s", user.id, exc)

    db.execute(delete(RefreshToken).where(RefreshToken.user_id == user.id))
    db.execute(delete(AuthIdentity).where(AuthIdentity.user_id == user.id))
    db.execute(delete(User).where(User.id == user.id))
    db.commit()
