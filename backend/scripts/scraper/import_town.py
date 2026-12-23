"""Fill one town's directory with real businesses from OpenStreetMap (free, ODbL: the town page credits it).

    cd backend
    python scripts/scraper/import_town.py fetch luton          # OSM -> output/town_luton.json
    python scripts/scraper/import_town.py load luton           # shows what would change
    python scripts/scraper/import_town.py load luton --apply   # writes to DATABASE_URL

Only facts are stored: no invented services, prices or photos. Loading again updates unclaimed rows and never
touches a claimed one. If a business asks to be removed, Freeze it in the admin panel: a frozen row stays frozen,
a deleted one would be imported again.
"""
import argparse
import json
import re
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from app.modules.salons.towns import TOWNS  # noqa: E402

OUTPUT = Path(__file__).parent / "output"
AGENT = {"User-Agent": "town-directory-import/1.0"}
IMPORT_SOURCE = "osm-town"  # not the weekly importer's marker, so that job leaves these rows alone


def category(tags: dict) -> str:
    name = tags["name"].lower()
    if tags.get("beauty") == "nails" or re.search(r"\bnail", name):
        return "Nails"
    if re.search(r"\b(lash|brow)", name):
        return "Lashes & Brows"
    if "massage" in name or tags["shop"] == "massage":
        return "Massage"
    if re.search(r"\btan(ning)?\b", name) or tags.get("beauty") == "tanning":
        return "Tanning"
    if tags["shop"] == "hairdresser":
        return "Barber" if "barber" in name or tags.get("hairdresser") == "barber" else "Hair"
    return "Beauty"


def fetch(slug: str) -> None:
    import requests

    town = TOWNS[slug]
    around = f"(around:{int(town.radius_km * 1000)},{town.lat},{town.lng})"
    query = f'[out:json][timeout:50];nwr["shop"~"^(beauty|hairdresser|massage)$"]["name"]{around};out center tags;'
    for attempt in range(4):  # the free server is often briefly overloaded
        resp = requests.post("https://overpass-api.de/api/interpreter", data={"data": query}, headers=AGENT, timeout=60)
        if resp.status_code < 429:
            break
        time.sleep(5 * (attempt + 1))
    resp.raise_for_status()
    rows, seen = [], set()
    for el in resp.json()["elements"]:
        tags = el["tags"]
        point = el.get("center", el)
        key = (tags["name"].lower(), round(point["lat"], 3), round(point["lon"], 3))
        if key in seen:  # the same shop mapped both as a point and as a building
            continue
        seen.add(key)
        street = " ".join(filter(None, [tags.get("addr:housenumber"), tags.get("addr:street")]))
        postcode = tags.get("addr:postcode")
        if not tags.get("addr:street"):
            time.sleep(1.1)  # Nominatim allows one request a second
            found = requests.get("https://nominatim.openstreetmap.org/reverse", headers=AGENT, timeout=30, params={
                "lat": point["lat"], "lon": point["lon"], "format": "json", "zoom": 17,
            })
            found.raise_for_status()
            address = found.json().get("address", {})
            street = address.get("road", "")
            postcode = postcode or address.get("postcode")
        phone = (tags.get("phone") or tags.get("contact:phone") or "").split(";")[0].strip()[:30]
        rows.append({
            "osm_id": f"{el['type']}/{el['id']}", "name": tags["name"], "category": category(tags),
            "address": ", ".join(filter(None, [street, town.name, postcode])), "phone": phone or None,
            "latitude": point["lat"], "longitude": point["lon"],
        })
    rows.sort(key=lambda r: r["osm_id"])
    path = OUTPUT / f"town_{slug}.json"
    path.write_text(json.dumps(rows, ensure_ascii=False, indent=1) + "\n")
    print(f"{len(rows)} businesses -> {path}")


def load_rows(db, rows: list) -> dict:
    """Adds or refreshes the listings in the current transaction; the caller commits."""
    from app.modules.salons.models import Provider

    known = {(p.settings or {}).get("osm_id"): p for p in db.query(Provider).all()}
    counts = {"added": 0, "updated": 0, "claimed": 0}
    for row in rows:
        facts = {k: row[k] for k in ("name", "category", "address", "phone", "latitude", "longitude")}
        provider = known.get(row["osm_id"])
        if provider is None:
            db.add(Provider(**facts, settings={"osm_id": row["osm_id"], "import_source": IMPORT_SOURCE}))
            counts["added"] += 1
        elif provider.is_claimed:
            counts["claimed"] += 1
        else:
            for field, value in facts.items():
                setattr(provider, field, value)
            provider.settings = {**(provider.settings or {}), "import_source": IMPORT_SOURCE}
            counts["updated"] += 1
    db.flush()
    return counts


def load(slug: str, apply: bool) -> None:
    import app.main  # noqa: F401  registers every model
    from app.database import SessionLocal

    db = SessionLocal()
    try:
        counts = load_rows(db, json.loads((OUTPUT / f"town_{slug}.json").read_text()))
        db.commit() if apply else db.rollback()
        print(counts, "saved" if apply else "nothing saved: add --apply")
    finally:
        db.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("action", choices=["fetch", "load"])
    parser.add_argument("town", choices=sorted(TOWNS))
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    fetch(args.town) if args.action == "fetch" else load(args.town, args.apply)
