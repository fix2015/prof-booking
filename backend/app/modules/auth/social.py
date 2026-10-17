"""Sign in with Apple / Google: server-side ID-token verification, the Apple client-secret JWT,
authorization-code exchange and token revocation (App Store guideline 5.1.1(v)).

Settings (all optional, see app/config.py): GOOGLE_CLIENT_IDS, APPLE_AUDIENCES, APPLE_TEAM_ID,
APPLE_SIWA_KEY_ID, APPLE_SIWA_PRIVATE_KEY, APPLE_REDIRECT_URI, SOCIAL_TOKEN_ENCRYPTION_KEY.
"""
import base64
import hashlib
import logging
import os
import threading
import time
from dataclasses import dataclass
from typing import Optional

import httpx
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from google.auth import exceptions as google_exceptions
from google.auth import jwt as google_jwt
from jose import jwk, jwt
from jose.exceptions import JOSEError

from app.config import settings

logger = logging.getLogger(__name__)

APPLE_ISSUER = "https://appleid.apple.com"
APPLE_KEYS_URL = "https://appleid.apple.com/auth/keys"
APPLE_TOKEN_URL = "https://appleid.apple.com/auth/token"
APPLE_REVOKE_URL = "https://appleid.apple.com/auth/revoke"
GOOGLE_CERTS_URL = "https://www.googleapis.com/oauth2/v1/certs"
GOOGLE_ISSUERS = ("accounts.google.com", "https://accounts.google.com")
JWKS_TTL_SECONDS = 24 * 60 * 60


class SocialAuthError(Exception):
    def __init__(self, message: str, status_code: int = 401):
        super().__init__(message)
        self.status_code = status_code


@dataclass
class VerifiedIdentity:
    provider: str  # "apple" | "google"
    sub: str
    email: Optional[str]
    email_verified: bool
    name: Optional[str]
    audience: str


def _list(value: str) -> list[str]:
    return [v.strip() for v in (value or "").split(",") if v.strip()]


def _apple_private_key() -> str:
    return (settings.APPLE_SIWA_PRIVATE_KEY or "").replace("\\n", "\n")


def provider_status() -> dict[str, bool]:
    """Which providers are fully configured. Apple also needs the signing key so tokens can be revoked."""
    return {
        "apple": bool(_list(settings.APPLE_AUDIENCES) and settings.APPLE_TEAM_ID
                      and settings.APPLE_SIWA_KEY_ID and _apple_private_key()),
        "google": bool(_list(settings.GOOGLE_CLIENT_IDS)),
    }


# Network access goes through these two functions so tests can stub Apple and Google
def _http_get(url: str) -> httpx.Response:
    return httpx.get(url, timeout=10)


def _http_post(url: str, data: dict) -> httpx.Response:
    return httpx.post(url, data=data, timeout=10)


_cache_lock = threading.Lock()
_apple_keys: dict = {"keys": None, "fetched_at": 0.0}
_google_certs: dict = {"certs": None, "fetched_at": 0.0}


def _is_true(value) -> bool:
    return value is True or value == "true"


# ─── Apple ───

def _get_apple_keys(force: bool = False) -> list[dict]:
    with _cache_lock:
        if not force and _apple_keys["keys"] and time.time() - _apple_keys["fetched_at"] < JWKS_TTL_SECONDS:
            return _apple_keys["keys"]
    res = _http_get(APPLE_KEYS_URL)
    if res.status_code != 200:
        raise SocialAuthError("Could not fetch Apple signing keys", 502)
    keys = res.json()["keys"]
    with _cache_lock:
        _apple_keys.update(keys=keys, fetched_at=time.time())
    return keys


def _verify_apple(token: str) -> VerifiedIdentity:
    try:
        kid = jwt.get_unverified_header(token).get("kid")
    except JOSEError:
        raise SocialAuthError("Invalid Apple token")
    key = next((k for k in _get_apple_keys() if k.get("kid") == kid), None)
    if key is None:  # key rotation
        key = next((k for k in _get_apple_keys(force=True) if k.get("kid") == kid), None)
    if key is None:
        raise SocialAuthError("Invalid Apple token")

    payload = None
    for audience in _list(settings.APPLE_AUDIENCES):
        try:
            payload = jwt.decode(token, jwk.construct(key, "RS256"), algorithms=["RS256"],
                                 audience=audience, issuer=APPLE_ISSUER, options={"verify_at_hash": False})
            break
        except JOSEError:
            continue
    if not payload or not payload.get("sub"):
        raise SocialAuthError("Invalid Apple token")

    return VerifiedIdentity(
        provider="apple",
        sub=payload["sub"],
        email=(payload.get("email") or "").lower() or None,
        email_verified=_is_true(payload.get("email_verified")),  # private-relay addresses are verified too
        name=None,  # Apple never puts the name in the token
        audience=payload["aud"],
    )


def apple_client_secret(client_id: str) -> str:
    """ES256 client secret for Apple's token / revoke endpoints (short-lived; Apple allows up to 6 months)."""
    now = int(time.time())
    return jwt.encode(
        {"iss": settings.APPLE_TEAM_ID, "iat": now, "exp": now + 600, "aud": APPLE_ISSUER, "sub": client_id},
        _apple_private_key(),
        algorithm="ES256",
        headers={"kid": settings.APPLE_SIWA_KEY_ID},
    )


def exchange_apple_code(code: str, client_id: str) -> dict:
    """Redeems a Sign in with Apple authorization code. Codes from the web / Android flow were issued for
    the Services ID and need the same redirect_uri; native iOS codes (bundle id, first audience) need none."""
    data = {
        "client_id": client_id,
        "client_secret": apple_client_secret(client_id),
        "code": code,
        "grant_type": "authorization_code",
    }
    audiences = _list(settings.APPLE_AUDIENCES)
    if settings.APPLE_REDIRECT_URI and audiences and client_id != audiences[0]:
        data["redirect_uri"] = settings.APPLE_REDIRECT_URI
    res = _http_post(APPLE_TOKEN_URL, data)
    if res.status_code != 200:
        error = res.json().get("error") if res.content else res.status_code
        raise SocialAuthError(f"Apple code exchange failed: {error}", 502)
    return res.json()


def revoke_apple_token(refresh_token: str, client_id: str) -> bool:
    """Revokes an Apple refresh token. Returns True on success; never raises."""
    try:
        res = _http_post(APPLE_REVOKE_URL, {
            "client_id": client_id,
            "client_secret": apple_client_secret(client_id),
            "token": refresh_token,
            "token_type_hint": "refresh_token",
        })
        if res.status_code != 200:
            logger.error("Apple revoke failed: HTTP %s", res.status_code)
        return res.status_code == 200
    except Exception as exc:  # noqa: BLE001 — deletion must go ahead regardless
        logger.error("Apple revoke failed: %s", exc)
        return False


# ─── Google ───

def _get_google_certs() -> dict:
    with _cache_lock:
        if _google_certs["certs"] and time.time() - _google_certs["fetched_at"] < 3600:
            return _google_certs["certs"]
    res = _http_get(GOOGLE_CERTS_URL)
    if res.status_code != 200:
        raise SocialAuthError("Could not fetch Google certificates", 502)
    certs = res.json()
    with _cache_lock:
        _google_certs.update(certs=certs, fetched_at=time.time())
    return certs


def _verify_google(token: str) -> VerifiedIdentity:
    try:
        payload = google_jwt.decode(token, certs=_get_google_certs(), audience=_list(settings.GOOGLE_CLIENT_IDS),
                                    clock_skew_in_seconds=10)
    except (ValueError, google_exceptions.GoogleAuthError):
        raise SocialAuthError("Invalid Google token")
    if payload.get("iss") not in GOOGLE_ISSUERS or not payload.get("sub"):
        raise SocialAuthError("Invalid Google token")
    return VerifiedIdentity(
        provider="google",
        sub=payload["sub"],
        email=(payload.get("email") or "").lower() or None,
        email_verified=_is_true(payload.get("email_verified")),
        name=payload.get("name"),
        audience=payload["aud"],
    )


def verify_id_token(provider: str, token: str) -> VerifiedIdentity:
    if provider == "apple":
        return _verify_apple(token)
    if provider == "google":
        return _verify_google(token)
    raise SocialAuthError("Unknown provider", 400)


# ─── Refresh tokens at rest (AES-256-GCM) ───

def _encryption_key() -> bytes:
    secret = settings.SOCIAL_TOKEN_ENCRYPTION_KEY or f"{settings.APP_SECRET_KEY}:social-token"
    return hashlib.sha256(secret.encode()).digest()


def encrypt_secret(plain: str) -> str:
    nonce = os.urandom(12)
    data = AESGCM(_encryption_key()).encrypt(nonce, plain.encode(), None)
    return "v1:" + base64.b64encode(nonce + data).decode()


def decrypt_secret(stored: str) -> str:
    raw = base64.b64decode(stored.removeprefix("v1:"))
    return AESGCM(_encryption_key()).decrypt(raw[:12], raw[12:], None).decode()


# ─── Android Apple hand-off ───
# On Android Apple form-posts to /auth/apple/callback; the code is redeemed there and only the id_token goes
# back to the app. The refresh token and first-sign-in name wait here (10 min) for the /auth/social call.

_STASH_TTL_SECONDS = 600
_apple_stash: dict[str, dict] = {}


def _token_key(id_token: str) -> str:
    return hashlib.sha256(id_token.encode()).hexdigest()


def stash_apple_sign_in(id_token: str, **data) -> None:
    now = time.time()
    with _cache_lock:
        for key in [k for k, v in _apple_stash.items() if v["expires_at"] < now]:
            del _apple_stash[key]
        _apple_stash[_token_key(id_token)] = {**data, "expires_at": now + _STASH_TTL_SECONDS}


def take_apple_sign_in(id_token: str) -> Optional[dict]:
    with _cache_lock:
        entry = _apple_stash.pop(_token_key(id_token), None)
    return entry if entry and entry["expires_at"] >= time.time() else None


# ─── Rate limiting (per client IP, failed attempts only) ───

_RATE_WINDOW_SECONDS = 15 * 60
_RATE_MAX_FAILURES = 15
_failures: dict[str, list[float]] = {}


def check_rate_limit(ip: str) -> None:
    now = time.time()
    with _cache_lock:
        recent = [t for t in _failures.get(ip, []) if now - t < _RATE_WINDOW_SECONDS]
        _failures[ip] = recent
    if len(recent) >= _RATE_MAX_FAILURES:
        raise SocialAuthError("Too many attempts, try again in 15 minutes", 429)


def record_failure(ip: str) -> None:
    with _cache_lock:
        _failures.setdefault(ip, []).append(time.time())
