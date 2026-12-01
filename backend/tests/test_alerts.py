import httpx
import pytest

from app.config import settings
from app.core import alerts


class _Resp:
    status_code = 200
    text = "ok"


@pytest.fixture
def sync_alerts(monkeypatch):
    """Run the send inline and record the HTTP calls instead of hitting Telegram."""
    calls = []

    def fake_post(url, json=None, timeout=None):
        calls.append({"url": url, "json": json, "timeout": timeout})
        return _Resp()

    monkeypatch.setattr(alerts, "_spawn", lambda target, *args: target(*args))
    monkeypatch.setattr(alerts.httpx, "post", fake_post)
    monkeypatch.setattr(alerts, "_last_sent", {})
    return calls


def _configure(monkeypatch):
    monkeypatch.setattr(settings, "ALERT_TELEGRAM_BOT_TOKEN", "123:abc")
    monkeypatch.setattr(settings, "ALERT_TELEGRAM_CHAT_ID", "42")


def test_noop_without_env(monkeypatch, sync_alerts):
    monkeypatch.setattr(settings, "ALERT_TELEGRAM_BOT_TOKEN", "")
    monkeypatch.setattr(settings, "ALERT_TELEGRAM_CHAT_ID", "")
    alerts.notify_admin("hello")
    monkeypatch.setattr(settings, "ALERT_TELEGRAM_BOT_TOKEN", "123:abc")
    alerts.notify_admin("token but no chat")
    assert sync_alerts == []


def test_sends_with_env(monkeypatch, sync_alerts):
    _configure(monkeypatch)
    alerts.notify_admin("x" * 5000)
    assert len(sync_alerts) == 1
    call = sync_alerts[0]
    assert call["url"] == "https://api.telegram.org/bot123:abc/sendMessage"
    assert call["json"]["chat_id"] == "42"
    assert call["json"]["disable_web_page_preview"] is True
    assert "parse_mode" not in call["json"]
    assert call["json"]["text"].startswith(alerts.APP_NAME + " x")
    assert len(call["json"]["text"]) == alerts.MAX_LENGTH
    assert call["timeout"] == 5.0


def test_dedupes_by_key(monkeypatch, sync_alerts):
    _configure(monkeypatch)
    alerts.notify_admin("boom", key="/api/x:ValueError")
    alerts.notify_admin("boom again", key="/api/x:ValueError")
    alerts.notify_admin("other", key="/api/y:ValueError")
    alerts.notify_admin("no key")
    alerts.notify_admin("no key")
    assert [c["json"]["text"] for c in sync_alerts] == [
        f"{alerts.APP_NAME} boom",
        f"{alerts.APP_NAME} other",
        f"{alerts.APP_NAME} no key",
        f"{alerts.APP_NAME} no key",
    ]


def test_never_raises_when_http_fails(monkeypatch, sync_alerts):
    _configure(monkeypatch)

    def broken_post(*args, **kwargs):
        raise httpx.ConnectError("telegram down")

    monkeypatch.setattr(alerts.httpx, "post", broken_post)
    alerts.notify_admin("still fine")  # must not raise


def test_never_raises_from_background_thread(monkeypatch):
    """Default path: real daemon thread; a failing HTTP call is swallowed and logged."""
    _configure(monkeypatch)
    monkeypatch.setattr(alerts, "_last_sent", {})
    done = []

    def broken_post(*args, **kwargs):
        done.append(True)
        raise httpx.ConnectError("telegram down")

    monkeypatch.setattr(alerts.httpx, "post", broken_post)
    spawned = []

    def tracking_spawn(target, *args):
        import threading
        t = threading.Thread(target=target, args=args, daemon=True)
        spawned.append(t)
        t.start()

    monkeypatch.setattr(alerts, "_spawn", tracking_spawn)
    alerts.notify_admin("async")
    for t in spawned:
        t.join(timeout=2)
    assert done == [True]


def test_unhandled_error_returns_500_and_alerts(monkeypatch):
    from fastapi.testclient import TestClient

    from app import main

    sent = []
    monkeypatch.setattr(main, "notify_admin", lambda text, key=None: sent.append((text, key)))

    def boom():
        raise RuntimeError("kaboom")

    main.app.add_api_route("/__test_boom", boom)
    try:
        client = TestClient(main.app, raise_server_exceptions=False)
        response = client.get("/__test_boom")
        missing = client.get("/__definitely_missing")
    finally:
        main.app.router.routes = [r for r in main.app.router.routes if getattr(r, "path", "") != "/__test_boom"]
    assert response.status_code == 500
    assert response.json() == {"detail": "Internal Server Error"}
    assert sent == [("🔥 GET /__test_boom: RuntimeError: kaboom", "/__test_boom:RuntimeError")]
    assert missing.status_code == 404  # HTTPException path untouched, no alert
    assert len(sent) == 1
