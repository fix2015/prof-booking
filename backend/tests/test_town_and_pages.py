"""Town directory (/luton), personal booking pages (/@slug) and the OpenStreetMap town import."""
from app.modules.reviews.models import Review
from app.modules.salons.claims import resolve_claim
from app.modules.salons.models import Provider
from scripts.scraper.import_town import load_rows
from tests.test_growth_audit import API, _owner, _pro_id

ROW = {
    "osm_id": "node/1", "name": "Happy Nails", "category": "Nails", "address": "George Street, Luton, LU1 2AF",
    "phone": None, "latitude": 51.879, "longitude": -0.417,
}


def _names(client, **params):
    return [p["name"] for p in client.get(f"{API}/providers/search", params={"town": "luton", **params}).json()]


def test_town_lists_local_businesses_bookable_first(client, db):
    load_rows(db, [ROW, {**ROW, "osm_id": "node/2", "name": "Sharp Cuts", "category": "Hair"}])
    db.add_all([
        Provider(name="Far Nails", category="Nails", address="Luton Road, Dunstable", latitude=51.886, longitude=-0.521),
        Provider(name="Sample", address="Luton", is_demo=True),
        Provider(name="Hidden", address="Luton", is_active=False),
    ])
    db.commit()
    _owner(client, provider_name="Mia Nails", provider_address="1 High Street, Luton")
    assert _names(client) == ["Mia Nails", "Happy Nails", "Sharp Cuts"]
    assert _names(client, business_type="Hair") == ["Sharp Cuts"]
    town = client.get(f"{API}/providers/towns/luton").json()
    assert (town["name"], town["total"], town["types"]) == ("Luton", 3, {"Nails": 1, "Hair": 1})
    assert client.get(f"{API}/providers/towns/atlantis").status_code == 404
    assert client.get(f"{API}/providers/search", params={"town": "atlantis"}).status_code == 404


def test_reimport_updates_open_listings_and_leaves_claimed_ones(client, db):
    assert load_rows(db, [ROW]) == {"added": 1, "updated": 0, "claimed": 0}
    provider = db.query(Provider).filter(Provider.name == "Happy Nails").one()
    provider.is_active = False  # removed at the owner's request
    db.commit()
    assert load_rows(db, [{**ROW, "phone": "01582 000000"}]) == {"added": 0, "updated": 1, "claimed": 0}
    assert provider.phone == "01582 000000" and provider.is_active is False
    provider.is_active = True
    db.commit()

    headers = _owner(client, claim_provider_id=provider.id)
    claims = client.get(f"{API}/providers/my/claim", headers=headers).json()
    resolve_claim(db, claims["id"], approve=True)
    assert provider.slug == "happy-nails"
    assert load_rows(db, [{**ROW, "name": "Renamed on the map"}]) == {"added": 0, "updated": 0, "claimed": 1}
    assert provider.name == "Happy Nails"


def test_personal_page_link(client, owner_headers):
    first = client.get(f"{API}/providers/my", headers=_owner(client, provider_name="Mía & Co", provider_address="x")).json()
    second = client.get(f"{API}/providers/my", headers=_owner(client, "third@test.com", provider_name="Mia Co", provider_address="y")).json()
    assert (first["slug"], second["slug"]) == ("mia-co", "mia-co-2")
    assert client.get(f"{API}/providers/by-slug/MIA-co").json()["id"] == first["id"]
    assert client.get(f"{API}/providers/by-slug/nobody").status_code == 404

    mine = client.get(f"{API}/providers/my", headers=owner_headers).json()
    url = f"{API}/providers/{mine['id']}"
    assert client.patch(url, headers=owner_headers, json={"slug": "mia-co"}).status_code == 409
    for bad in ("Has Space", "-dash", "ab", "x" * 41):
        assert client.patch(url, headers=owner_headers, json={"slug": bad}).status_code == 422
    assert client.patch(url, headers=owner_headers, json={"slug": "gel-queen"}).json()["slug"] == "gel-queen"
    assert client.patch(url, headers=owner_headers, json={"slug": "gel-queen", "name": "Gel"}).status_code == 200


def test_sample_reviews_are_never_shown_or_counted(client, db, owner_headers, professional_headers):
    pid = client.get(f"{API}/providers/my", headers=owner_headers).json()["id"]
    db.add(Review(professional_id=_pro_id(client, professional_headers), provider_id=pid, client_name="S", rating=5, is_demo=True))
    db.commit()
    assert client.get(f"{API}/reviews/", params={"provider_id": pid}).json() == []
    assert client.get(f"{API}/providers/public/{pid}").json()["review_count"] == 0
