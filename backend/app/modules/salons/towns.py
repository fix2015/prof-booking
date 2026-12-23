"""Towns with their own page (`/luton`). Add one here and in frontend/src/lib/towns.ts, then run import_town.py."""
import math
from typing import NamedTuple

from fastapi import HTTPException
from sqlalchemy import and_, or_

from app.modules.salons.models import Provider


class Town(NamedTuple):
    name: str
    lat: float
    lng: float
    radius_km: float


TOWNS = {"luton": Town("Luton", 51.8787, -0.4200, 5.5)}


def get_town_or_404(slug: str) -> Town:
    town = TOWNS.get(slug.lower())
    if not town:
        raise HTTPException(status_code=404, detail="Town not found")
    return town


def distance_sq_km(lat: float, lng: float):
    """SQL: squared distance in km². Equirectangular, <1% off at city scale, works on SQLite and Postgres."""
    kx = 111.32 * math.cos(math.radians(lat))
    return (
        (Provider.latitude - lat) * 111.32 * (Provider.latitude - lat) * 111.32
        + (Provider.longitude - lng) * kx * (Provider.longitude - lng) * kx
    )


def in_town(town: Town):
    """By coordinates; by address only when there are none ("Luton Road, Dunstable" is not in Luton)."""
    return or_(
        distance_sq_km(town.lat, town.lng) <= town.radius_km ** 2,
        and_(Provider.latitude.is_(None), Provider.address.ilike(f"%{town.name}%")),
    )
