"""Booking times are stored as naive salon-local (UK) datetimes."""
from datetime import datetime
from zoneinfo import ZoneInfo

SALON_TZ = ZoneInfo("Europe/London")


def salon_now() -> datetime:
    return datetime.now(SALON_TZ).replace(tzinfo=None)


def to_salon_time(value: datetime) -> datetime:
    """Convert an aware datetime to naive salon time; naive values already are salon time."""
    return value.astimezone(SALON_TZ).replace(tzinfo=None) if value.tzinfo else value
