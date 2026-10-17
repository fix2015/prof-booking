from pydantic import BaseModel, EmailStr, Field
from typing import Literal, Optional, List
from app.modules.users.models import UserRole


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
    phone: str
    password: str
    provider_name: str
    provider_address: str
    worker_payment_amount: float = 0.0


class ProfessionalRegisterRequest(BaseModel):
    email: EmailStr
    name: str
    phone: str
    password: str
    social_links: Optional[dict] = {}
    invite_token: Optional[str] = None
    provider_ids: Optional[List[int]] = []


class ClientRegisterRequest(BaseModel):
    email: EmailStr
    phone: str
    password: str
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


class SetPasswordRequest(BaseModel):
    password: str = Field(min_length=8)
    current_password: Optional[str] = None
