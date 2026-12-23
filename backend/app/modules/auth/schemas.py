from pydantic import BaseModel, EmailStr, Field, StringConstraints, model_validator
from typing import Annotated, Literal, Optional, List
from app.modules.users.models import UserRole

MIN_PASSWORD_LENGTH = 8
# bcrypt only reads the first 72 bytes
Password = Annotated[str, StringConstraints(min_length=MIN_PASSWORD_LENGTH, max_length=72)]
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=255)]
Phone = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=30)]


class LoginRequest(BaseModel):
    email: Optional[str] = None
    phone: Optional[str] = None
    password: str


class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    user_id: int
    role: UserRole


class RefreshRequest(BaseModel):
    refresh_token: str


class OwnerRegisterRequest(BaseModel):
    email: EmailStr
    phone: Phone
    password: Password
    name: Optional[str] = None
    provider_name: Optional[str] = Field(default=None, max_length=255)
    provider_address: Optional[str] = Field(default=None, max_length=500)
    worker_payment_amount: float = Field(default=0.0, ge=0)
    works_there: bool = False  # the owner also takes clients: give them a professional profile and calendar
    # Claim an existing listing instead of creating a new one (an admin approves the claim)
    claim_provider_id: Optional[int] = None

    @model_validator(mode="after")
    def name_or_claim(self):
        if self.claim_provider_id is None and not (self.provider_name or "").strip():
            raise ValueError("Business name is required")
        return self


class ProfessionalRegisterRequest(BaseModel):
    email: EmailStr
    name: Name
    phone: Phone
    password: Password
    social_links: Optional[dict] = {}
    invite_token: Optional[str] = None
    provider_ids: Optional[List[int]] = []


class ClientRegisterRequest(BaseModel):
    email: EmailStr
    phone: Optional[str] = Field(default=None, max_length=30)
    password: Password
    name: Optional[str] = None


class SocialLoginRequest(BaseModel):
    provider: Literal["apple", "google"]
    token: str = Field(min_length=1, max_length=8192)
    name: Optional[str] = Field(default=None, max_length=255)  # Apple shares the name only on first sign-in
    authorization_code: Optional[str] = Field(default=None, max_length=2048)


class SocialTokenResponse(TokenResponse):
    is_new_user: bool = False


class ProvidersResponse(BaseModel):
    apple: bool
    google: bool
    password_reset: bool = False  # reset links can only be sent when SMTP is configured


class SetPasswordRequest(BaseModel):
    password: str = Field(min_length=8)
    current_password: Optional[str] = None


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    token: str = Field(min_length=1, max_length=2048)
    password: Password
