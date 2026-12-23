from pydantic import BaseModel, Field
from typing import Optional, List, Literal
from datetime import datetime


class ReviewCreate(BaseModel):
    """A review of a completed booking. Who and where it is about comes from the booking. The author is the
    signed-in client the booking belongs to, or a guest who knows its phone number and confirmation code."""
    client_name: Optional[str] = Field(default=None, max_length=255)  # shown publicly; default: name on the booking
    client_phone: Optional[str] = Field(default=None, max_length=30)
    confirmation_code: Optional[str] = Field(default=None, max_length=20)
    rating: int = Field(..., ge=1, le=5)
    comment: Optional[str] = None
    images: Optional[List[str]] = None  # up to 3 image URLs
    session_id: Optional[int] = None  # required; optional here so older apps get a readable error


class ReviewResponse(BaseModel):
    id: int
    session_id: Optional[int]
    professional_id: int
    provider_id: int
    client_name: str
    rating: int
    comment: Optional[str]
    images: Optional[List[str]] = None
    is_published: bool
    is_demo: bool = False
    author_key: str = ""
    created_at: datetime

    model_config = {"from_attributes": True}


class ReviewReportCreate(BaseModel):
    reason: Literal["spam", "inappropriate", "harassment", "other"]
    note: Optional[str] = Field(None, max_length=1000)


class ReviewReportResponse(BaseModel):
    id: int
    review_id: int
    reporter_user_id: Optional[int]
    reason: str
    note: Optional[str]
    status: str
    created_at: datetime

    model_config = {"from_attributes": True}


class ReviewReportUpdate(BaseModel):
    """Admin decision on a report. Resolving also resolves the other open reports of the same review;
    review_published optionally keeps (true) or hides (false) the review itself."""
    status: Literal["open", "resolved"]
    review_published: Optional[bool] = None


class ReviewStats(BaseModel):
    professional_id: int
    total_reviews: int
    average_rating: float
    rating_distribution: dict  # {1: count, 2: count, ...}
