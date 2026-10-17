import enum
from datetime import datetime
from sqlalchemy import (
    Column, Integer, String, Boolean, DateTime, Enum as SAEnum, Text,
    ForeignKey, Index, UniqueConstraint,
)
from sqlalchemy.orm import relationship
from app.database import Base


class UserRole(str, enum.Enum):
    PLATFORM_ADMIN = "platform_admin"
    PROVIDER_OWNER = "provider_owner"
    PROFESSIONAL = "professional"
    CLIENT = "client"


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    email = Column(String(255), unique=True, index=True, nullable=False)
    phone = Column(String(30), nullable=True, index=True)
    name = Column(String(255), nullable=True)
    avatar_url = Column(String(512), nullable=True)
    hashed_password = Column(String(255), nullable=True)  # NULL for Apple / Google sign-ups until a password is set
    role = Column(SAEnum(UserRole), nullable=False, default=UserRole.PROFESSIONAL)
    is_active = Column(Boolean, default=True, nullable=False)
    is_verified = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    # Relations
    provider_owner = relationship("ProviderOwner", back_populates="user", uselist=False)
    professional_profile = relationship("Professional", back_populates="user", uselist=False)
    refresh_tokens = relationship("RefreshToken", back_populates="user", cascade="all, delete-orphan")
    identities = relationship("AuthIdentity", back_populates="user", cascade="all, delete-orphan")

    __table_args__ = (
        Index("ix_users_email_active", "email", "is_active"),
    )

    def __repr__(self) -> str:
        return f"<User id={self.id} email={self.email} role={self.role}>"

    @property
    def has_password(self) -> bool:
        return bool(self.hashed_password)

    @property
    def auth_providers(self) -> list[str]:
        return sorted({identity.provider.value for identity in self.identities})


class RefreshToken(Base):
    __tablename__ = "refresh_tokens"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    token = Column(String(512), unique=True, nullable=False, index=True)
    expires_at = Column(DateTime, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    revoked = Column(Boolean, default=False, nullable=False)

    user = relationship("User", back_populates="refresh_tokens")


class AuthProvider(str, enum.Enum):
    APPLE = "apple"
    GOOGLE = "google"


class AuthIdentity(Base):
    """A Sign in with Apple / Google identity linked to a user (``provider_user_id`` is the token ``sub``)."""
    __tablename__ = "auth_identities"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    provider = Column(
        SAEnum(AuthProvider, name="authprovider", values_callable=lambda e: [m.value for m in e]),
        nullable=False,
    )
    provider_user_id = Column(String(255), nullable=False)
    email = Column(String(255), nullable=True)
    # Apple only: refresh token (AES-GCM encrypted) + the client id it was issued to, for revocation on deletion
    apple_refresh_token = Column(Text, nullable=True)
    apple_client_id = Column(String(255), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    user = relationship("User", back_populates="identities")

    __table_args__ = (
        UniqueConstraint("provider", "provider_user_id", name="uq_auth_identities_provider_user"),
    )
