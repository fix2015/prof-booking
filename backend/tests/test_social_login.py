"""Sign in with Apple / Google: token verification against stubbed Apple JWKS and Google certs, account
resolution (new client, duplicate identity, link by verified email), set-password and Apple token
revocation on account deletion."""
import json
import time
from urllib.parse import parse_qs, urlparse

import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec, rsa
from jose import jwk, jwt

from app.config import settings
from app.modules.auth import social
from app.modules.users.models import AuthIdentity, User

BUNDLE_ID = "app.test.mobile"
SERVICES_ID = "app.test.mobile.web"
GOOGLE_WEB_ID = "web-client.apps.googleusercontent.com"
GOOGLE_IOS_ID = "ios-client.apps.googleusercontent.com"
REDIRECT_URI = "https://probook.example/api/v1/auth/apple/callback"


def _pem_private(key) -> str:
    return key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8,
                             serialization.NoEncryption()).decode()


def _pem_public(key) -> str:
    return key.public_key().public_bytes(serialization.Encoding.PEM,
                                         serialization.PublicFormat.SubjectPublicKeyInfo).decode()


APPLE_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)
GOOGLE_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)
SIWA_KEY = ec.generate_private_key(ec.SECP256R1())


class _Res:
    def __init__(self, status_code, data):
        self.status_code = status_code
        self._data = data
        self.content = json.dumps(data).encode()

    def json(self):
        return self._data


@pytest.fixture
def apple_google(monkeypatch):
    """Configure both providers and stub Apple / Google network calls. Yields the list of POSTs made."""
    monkeypatch.setattr(settings, "APPLE_AUDIENCES", f"{BUNDLE_ID},{SERVICES_ID}")
    monkeypatch.setattr(settings, "APPLE_TEAM_ID", "TEAMID1234")
    monkeypatch.setattr(settings, "APPLE_SIWA_KEY_ID", "KEYID12345")
    monkeypatch.setattr(settings, "APPLE_SIWA_PRIVATE_KEY", _pem_private(SIWA_KEY).replace("\n", "\\n"))
    monkeypatch.setattr(settings, "APPLE_REDIRECT_URI", REDIRECT_URI)
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_IDS", f"{GOOGLE_WEB_ID},{GOOGLE_IOS_ID}")

    apple_jwk = {**jwk.construct(_pem_public(APPLE_KEY), "RS256").to_dict(), "kid": "apple-kid", "use": "sig"}
    posts = []

    def fake_get(url):
        if url == social.APPLE_KEYS_URL:
            return _Res(200, {"keys": [apple_jwk]})
        if url == social.GOOGLE_CERTS_URL:
            return _Res(200, {"google-kid": _pem_public(GOOGLE_KEY)})
        return _Res(404, {})

    def fake_post(url, data):
        posts.append((url, data))
        if url == social.APPLE_TOKEN_URL:
            return _Res(200, {"access_token": "apple-access", "refresh_token": "apple-refresh-1"})
        return _Res(200, {})

    monkeypatch.setattr(social, "_http_get", fake_get)
    monkeypatch.setattr(social, "_http_post", fake_post)
    social._apple_keys.update(keys=None, fetched_at=0)
    social._google_certs.update(certs=None, fetched_at=0)
    social._failures.clear()
    yield posts


def apple_token(aud=BUNDLE_ID, exp_in=600, **claims):
    now = int(time.time())
    payload = {"iss": "https://appleid.apple.com", "aud": aud, "iat": now, "exp": now + exp_in,
               "sub": "apple-sub-1", "email": "abc123@privaterelay.appleid.com", "email_verified": "true", **claims}
    return jwt.encode(payload, _pem_private(APPLE_KEY), algorithm="RS256", headers={"kid": "apple-kid"})


def google_token(aud=GOOGLE_WEB_ID, exp_in=600, **claims):
    now = int(time.time())
    payload = {"iss": "https://accounts.google.com", "aud": aud, "iat": now - 10, "exp": now + exp_in,
               "sub": "google-sub-1", "email": "person@example.com", "email_verified": True,
               "name": "Google Person", **claims}
    return jwt.encode(payload, _pem_private(GOOGLE_KEY), algorithm="RS256", headers={"kid": "google-kid"})


def social_login(client, **body):
    return client.post("/api/v1/auth/social", json=body)


def test_providers_reports_configuration(client, apple_google):
    assert client.get("/api/v1/auth/providers").json() == {"apple": True, "google": True, "password_reset": False}


def test_providers_and_social_unconfigured_return_503(client, monkeypatch):
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_IDS", "")
    monkeypatch.setattr(settings, "APPLE_AUDIENCES", "")
    assert client.get("/api/v1/auth/providers").json() == {"apple": False, "google": False, "password_reset": False}
    assert social_login(client, provider="google", token="x").status_code == 503


def test_apple_first_sign_in_creates_client_and_stores_encrypted_refresh_token(client, db, apple_google):
    resp = social_login(client, provider="apple", token=apple_token(), name="Ada Apple", authorization_code="code-1")
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["is_new_user"] is True
    assert body["role"] == "client"

    token_call = next(data for url, data in apple_google if url == social.APPLE_TOKEN_URL)
    assert token_call["client_id"] == BUNDLE_ID
    assert "redirect_uri" not in token_call  # native iOS code
    secret = jwt.decode(token_call["client_secret"], _pem_public(SIWA_KEY), algorithms=["ES256"],
                        audience="https://appleid.apple.com")
    assert secret["iss"] == "TEAMID1234" and secret["sub"] == BUNDLE_ID
    assert jwt.get_unverified_header(token_call["client_secret"])["kid"] == "KEYID12345"

    identity = db.query(AuthIdentity).one()
    assert identity.apple_refresh_token.startswith("v1:")
    assert "apple-refresh-1" not in identity.apple_refresh_token
    assert social.decrypt_secret(identity.apple_refresh_token) == "apple-refresh-1"

    me = client.get("/api/v1/users/me", headers={"Authorization": f"Bearer {body['access_token']}"}).json()
    assert me["name"] == "Ada Apple"
    assert me["email"] == "abc123@privaterelay.appleid.com"
    assert me["has_password"] is False
    assert me["auth_providers"] == ["apple"]


def test_same_apple_identity_returns_same_user(client, db, apple_google):
    first = social_login(client, provider="apple", token=apple_token()).json()
    second = social_login(client, provider="apple", token=apple_token()).json()
    assert second["user_id"] == first["user_id"]
    assert second["is_new_user"] is False
    assert db.query(AuthIdentity).count() == 1


@pytest.mark.parametrize("token_kwargs", [{"aud": "com.someone.else"}, {"exp_in": -120}])
def test_apple_rejects_wrong_audience_and_expired(client, apple_google, token_kwargs):
    assert social_login(client, provider="apple", token=apple_token(**token_kwargs)).status_code == 401


def test_google_links_existing_account_by_verified_email(client, db, apple_google):
    reg = client.post("/api/v1/auth/register/client", json={
        "email": "person@example.com", "phone": "+447700900000", "password": "testpass123",
    })
    assert reg.status_code == 201
    resp = social_login(client, provider="google", token=google_token())
    assert resp.status_code == 200, resp.text
    assert resp.json()["user_id"] == reg.json()["user_id"]
    assert resp.json()["is_new_user"] is False
    # iOS client id is an accepted audience too
    ios = social_login(client, provider="google", token=google_token(aud=GOOGLE_IOS_ID))
    assert ios.json()["user_id"] == reg.json()["user_id"]
    # password login keeps working for the linked account
    login = client.post("/api/v1/auth/login", json={"email": "person@example.com", "password": "testpass123"})
    assert login.status_code == 200


@pytest.mark.parametrize("token_kwargs", [{"aud": "other.apps.googleusercontent.com"}, {"exp_in": -3600}])
def test_google_rejects_wrong_audience_and_expired(client, apple_google, token_kwargs):
    assert social_login(client, provider="google", token=google_token(**token_kwargs)).status_code == 401


def test_unverified_google_email_does_not_take_over_account(client, apple_google):
    client.post("/api/v1/auth/register/client", json={
        "email": "victim@example.com", "phone": "+447700900001", "password": "testpass123",
    })
    resp = social_login(client, provider="google",
                        token=google_token(sub="google-sub-2", email="victim@example.com", email_verified=False))
    assert resp.status_code == 409


def test_social_account_can_add_password(client, apple_google):
    body = social_login(client, provider="google", token=google_token(email="new@example.com")).json()
    headers = {"Authorization": f"Bearer {body['access_token']}"}
    assert client.post("/api/v1/auth/login", json={"email": "new@example.com", "password": "whatever123"}).status_code == 401
    assert client.post("/api/v1/auth/password", json={"password": "NewPass123!"}, headers=headers).status_code == 204
    assert client.post("/api/v1/auth/login", json={"email": "new@example.com", "password": "NewPass123!"}).status_code == 200
    assert client.get("/api/v1/users/me", headers=headers).json()["has_password"] is True


def test_delete_account_revokes_apple_token(client, db, apple_google):
    body = social_login(client, provider="apple", token=apple_token(), authorization_code="code-1").json()
    apple_google.clear()
    resp = client.delete("/api/v1/users/me", headers={"Authorization": f"Bearer {body['access_token']}"})
    assert resp.status_code == 204
    url, data = next((u, d) for u, d in apple_google if u == social.APPLE_REVOKE_URL)
    assert data["token"] == "apple-refresh-1"
    assert data["client_id"] == BUNDLE_ID
    assert data["token_type_hint"] == "refresh_token"
    assert db.query(User).filter(User.id == body["user_id"]).first() is None
    assert db.query(AuthIdentity).count() == 0


def test_delete_proceeds_when_apple_revoke_fails(client, db, apple_google, monkeypatch):
    body = social_login(client, provider="apple", token=apple_token(), authorization_code="code-1").json()
    monkeypatch.setattr(social, "_http_post", lambda url, data: (_ for _ in ()).throw(RuntimeError("down")))
    resp = client.delete("/api/v1/users/me", headers={"Authorization": f"Bearer {body['access_token']}"})
    assert resp.status_code == 204
    assert db.query(User).filter(User.id == body["user_id"]).first() is None


def test_android_apple_callback_hands_off_to_social_login(client, db, apple_google):
    id_token = apple_token(aud=SERVICES_ID, sub="apple-android", email="droid@example.com")
    resp = client.post("/api/v1/auth/apple/callback", data={
        "code": "android-code", "id_token": id_token,
        "user": json.dumps({"name": {"firstName": "Andy", "lastName": "Droid"}}),
    }, follow_redirects=False)
    assert resp.status_code == 303
    location = urlparse(resp.headers["location"])
    assert location.scheme == settings.APPLE_ANDROID_APP_SCHEME
    params = parse_qs(location.query)
    assert params["success"] == ["true"]
    token_call = next(data for url, data in apple_google if url == social.APPLE_TOKEN_URL)
    assert token_call["client_id"] == SERVICES_ID
    assert token_call["redirect_uri"] == REDIRECT_URI

    body = social_login(client, provider="apple", token=params["id_token"][0]).json()
    assert body["is_new_user"] is True
    user = db.query(User).filter(User.id == body["user_id"]).one()
    assert user.name == "Andy Droid"
    identity = db.query(AuthIdentity).one()
    assert identity.apple_client_id == SERVICES_ID
    assert social.decrypt_secret(identity.apple_refresh_token) == "apple-refresh-1"
