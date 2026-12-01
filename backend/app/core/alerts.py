"""Telegram alerts to the platform owner (sign-ups, payments, server errors).

Uses its own bot/chat (ALERT_TELEGRAM_BOT_TOKEN / ALERT_TELEGRAM_CHAT_ID). When either is
empty every call is a silent no-op, so local dev and tests send nothing.

notify_admin() never raises and never blocks the caller: the HTTP request runs in a
background daemon thread with a short timeout, and failures are only logged.
"""
import logging
import threading
import time

import httpx

from app.config import settings

logger = logging.getLogger(__name__)

APP_NAME = "[ProBook]"
MAX_LENGTH = 3500
DEDUPE_SECONDS = 600
TIMEOUT_SECONDS = 5.0

_last_sent: dict[str, float] = {}
_lock = threading.Lock()


def _send(token: str, chat_id: str, text: str) -> None:
    try:
        response = httpx.post(
            f"https://api.telegram.org/bot{token}/sendMessage",
            json={"chat_id": chat_id, "text": text, "disable_web_page_preview": True},
            timeout=TIMEOUT_SECONDS,
        )
        if response.status_code != 200:
            logger.warning("Admin alert rejected by Telegram (%s): %s", response.status_code, response.text[:200])
    except Exception as exc:  # noqa: BLE001
        logger.warning("Admin alert failed: %s", exc)


def _spawn(target, *args) -> None:
    threading.Thread(target=target, args=args, daemon=True, name="admin-alert").start()


def _should_send(key: str) -> bool:
    now = time.monotonic()
    with _lock:
        last = _last_sent.get(key)
        if last is not None and now - last < DEDUPE_SECONDS:
            return False
        if len(_last_sent) > 1000:
            for k, ts in list(_last_sent.items()):
                if now - ts >= DEDUPE_SECONDS:
                    del _last_sent[k]
        _last_sent[key] = now
        return True


def notify_admin(text: str, *, key: str | None = None) -> None:
    """Send `text` to the admin Telegram chat in the background.

    With `key`, the same key is sent at most once per DEDUPE_SECONDS (in-process), so a
    broken endpoint can't flood the phone.
    """
    try:
        token = settings.ALERT_TELEGRAM_BOT_TOKEN
        chat_id = settings.ALERT_TELEGRAM_CHAT_ID
        if not token or not chat_id:
            return
        if key is not None and not _should_send(key):
            return
        message = f"{APP_NAME} {text}"[:MAX_LENGTH]
        _spawn(_send, token, chat_id, message)
    except Exception as exc:  # noqa: BLE001
        logger.warning("Admin alert could not be queued: %s", exc)
