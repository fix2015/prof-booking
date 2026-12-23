from pydantic import BaseModel, EmailStr, Field
from typing import Dict, Optional
from datetime import datetime

SLUG_PATTERN = r"^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$"


class ProviderCreate(BaseModel):
    name: str
    address: Optional[str] = None
    phone: Optional[str] = None
    email: Optional[EmailStr] = None
    description: Optional[str] = None
    category: Optional[str] = None
    worker_payment_amount: float = 0.0
    deposit_percentage: float = 5.0
    latitude: Optional[float] = None
    longitude: Optional[float] = None


class ProviderUpdate(BaseModel):
    slug: Optional[str] = Field(default=None, pattern=SLUG_PATTERN)
    name: Optional[str] = None
    address: Optional[str] = None
    phone: Optional[str] = None
    email: Optional[EmailStr] = None
    description: Optional[str] = None
    logo_url: Optional[str] = None
    category: Optional[str] = None
    worker_payment_amount: Optional[float] = Field(default=None, ge=0)
    deposit_percentage: Optional[float] = Field(default=None, ge=0, le=100)
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    is_active: Optional[bool] = None
    settings: Optional[dict] = None


class ProviderResponse(BaseModel):
    id: int
    slug: Optional[str] = None
    name: str
    address: Optional[str]
    phone: Optional[str]
    email: Optional[str]
    description: Optional[str]
    logo_url: Optional[str]
    category: Optional[str]
    worker_payment_amount: float
    deposit_percentage: float
    latitude: Optional[float]
    longitude: Optional[float]
    is_active: bool
    is_demo: bool = False
    created_at: datetime
    settings: Optional[dict] = {}

    model_config = {"from_attributes": True}


class ProviderPublic(BaseModel):
    """Public-facing provider info for client discovery."""
    id: int
    slug: Optional[str] = None  # address of the business's own booking page (/@slug)
    name: str
    address: Optional[str]
    phone: Optional[str]
    description: Optional[str]
    logo_url: Optional[str]
    category: Optional[str]
    latitude: Optional[float]
    longitude: Optional[float]
    worker_payment_amount: float = 0.0
    is_demo: bool = False
    is_claimed: bool = True  # False: directory listing whose business has not joined, not bookable
    # Aggregates over publicly visible reviews (published, not hidden by open reports)
    avg_rating: Optional[float] = None
    review_count: int = 0
    distance_km: Optional[float] = None  # set by /providers/search when the caller's location is given

    model_config = {"from_attributes": True}


class TownResponse(BaseModel):
    slug: str
    name: str
    total: int
    types: Dict[str, int]  # business type -> number of listings, most common first


class ClaimCreate(BaseModel):
    message: Optional[str] = Field(default=None, max_length=1000)


class ClaimResponse(BaseModel):
    id: int
    provider_id: int
    provider_name: str
    status: str
    message: Optional[str]
    created_at: datetime


class AdminClaimResponse(ClaimResponse):
    provider_address: Optional[str]
    provider_phone: Optional[str]
    user_email: str
    user_phone: Optional[str]
    user_name: Optional[str]


# Backward-compat aliases
SalonCreate = ProviderCreate
SalonUpdate = ProviderUpdate
SalonResponse = ProviderResponse
SalonPublic = ProviderPublic
