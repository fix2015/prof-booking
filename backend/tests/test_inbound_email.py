"""hello@probooking.app: signed webhook in, forwarded message out."""
import base64
import hashlib
import hmac
import json
import time

import httpx
import pytest

from app.config import Settings, settings
from app.modules.inbound import router as inbound

URL = "/api/v1/email/inbound"
SECRET = "whsec_" + base64.b64encode(b"test-signing-key").decode()
EMAIL = {
    "from": "ann@example.com", "headers": {"from": "Ann <ann@example.com>"}, "reply_to": [], "subject": "Remove me",
    "text": "Please", "html": "<b>Please</b>", "attachments": [{"id": "a1"}],
}


@pytest.fixture
def resend(monkeypatch):
    """Fake Resend API; returns the requests it got."""
    for name, value in (("RESEND_API_KEY", "key"), ("RESEND_WEBHOOK_SECRET", SECRET), ("CONTACT_FORWARD_TO", "me@example.com")):
        monkeypatch.setattr(settings, name, value)
    calls = []

    def answer(request):
        calls.append(request)
        if request.method == "POST":
            return httpx.Response(200, json={"id": "sent"})
        if request.url.path.endswith("/attachments"):
            return httpx.Response(200, json={"data": [{"filename": "x.png", "download_url": "https://files.example/x"}]})
        return httpx.Response(500 if "broken" in request.url.path else 200, json=EMAIL)

    real = httpx.AsyncClient
    monkeypatch.setattr(inbound.httpx, "AsyncClient", lambda **kw: real(transport=httpx.MockTransport(answer), **kw))
    return calls


def _post(client, secret=SECRET, age=0, **data):
    body = json.dumps({"type": "email.received", "data": {
        "email_id": "e1", "from": "ann@example.com", "to": ["Hello@probooking.app"], **data,
    }})
    ts = str(int(time.time()) - age)
    key = base64.b64decode(secret.removeprefix("whsec_"))
    sig = base64.b64encode(hmac.new(key, f"m1.{ts}.{body}".encode(), hashlib.sha256).digest()).decode()
    return client.post(URL, content=body, headers={"svix-id": "m1", "svix-timestamp": ts, "svix-signature": f"v1,old v1,{sig}"})


def test_forwards_with_reply_to_the_writer(client, resend):
    assert _post(client).json() == {"forwarded": True}
    sent = resend[-1]
    message = json.loads(sent.content)
    assert sent.headers["Idempotency-Key"] == "forward-e1"
    assert message["to"] == ["me@example.com"] and message["reply_to"] == ["ann@example.com"]
    assert message["from"] == "ProBook contact <hello@probooking.app>"
    assert "Ann &lt;ann@example.com&gt;" in message["html"] and "Ann <ann@example.com>" in message["text"]
    assert message["attachments"] == [{"filename": "x.png", "path": "https://files.example/x"}]


def test_rejects_forged_and_old_calls(client, resend):
    assert _post(client, secret="whsec_" + base64.b64encode(b"other").decode()).status_code == 401
    assert _post(client, age=3600).status_code == 401
    assert client.post(URL, json={}).status_code == 401
    assert resend == []


def test_ignores_other_addresses_and_our_own_mail(client, resend):
    assert _post(client, to=["sales@probooking.app"]).json() == {"forwarded": False}
    assert _post(client, **{"from": "hello@probooking.app"}).json() == {"forwarded": False}
    assert resend == []


def test_failure_asks_resend_to_retry_and_unconfigured_is_hidden(client, resend, monkeypatch):
    assert _post(client, email_id="broken").status_code == 502
    monkeypatch.setattr(settings, "RESEND_API_KEY", "")
    assert _post(client).status_code == 404


def test_resend_key_alone_turns_on_sending():
    base = {"APP_SECRET_KEY": "x", "JWT_SECRET_KEY": "y", "SMTP_USER": "", "SMTP_HOST": "localhost"}
    on = Settings(**base, RESEND_API_KEY="k")
    assert (on.SMTP_HOST, on.SMTP_USER, on.SMTP_PASSWORD, on.EMAIL_CONFIGURED) == ("smtp.resend.com", "resend", "k", True)
    assert not Settings(**base, RESEND_API_KEY="").EMAIL_CONFIGURED
