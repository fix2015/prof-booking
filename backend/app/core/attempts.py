"""In-memory limit on failed guesses. Keyed by the guessed account, not the client IP: behind the nginx
proxies every request comes from the same address."""
import threading
import time

from fastapi import HTTPException

WINDOW_SECONDS = 15 * 60
MAX_FAILURES = 10
_failures: dict[str, list[float]] = {}
_lock = threading.Lock()


def check_attempts(key: str) -> None:
    now = time.time()
    with _lock:
        recent = [t for t in _failures.get(key, []) if now - t < WINDOW_SECONDS]
        if recent:
            _failures[key] = recent
        else:
            _failures.pop(key, None)
    if len(recent) >= MAX_FAILURES:
        raise HTTPException(status_code=429, detail="Too many attempts, try again in 15 minutes")


def record_failed_attempt(key: str) -> None:
    with _lock:
        _failures.setdefault(key, []).append(time.time())


def clear_attempts(key: str) -> None:
    with _lock:
        _failures.pop(key, None)
