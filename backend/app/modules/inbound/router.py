"""Mail to hello@probooking.app: Resend receives it and calls this webhook, which forwards it to the owner's inbox."""
import base64
import hashlib
import hmac
import html
import json
import logging
import time

import httpx
from fastapi import APIRouter, HTTPException, Request

from app.config import settings

router = APIRouter()
logger = logging.getLogger(__name__)

RESEND_API = "https://api.resend.com"
MAX_AGE_SECONDS = 5 * 60


def signature_is_valid(secret: str, headers, body: bytes, now: float) -> bool:
    """Svix scheme: base64(HMAC-SHA256("id.timestamp.body")); the header may list several signatures."""
    msg_id, timestamp = headers.get("svix-id", ""), headers.get("svix-timestamp", "")
    if not msg_id or not timestamp.isdigit() or abs(now - int(timestamp)) > MAX_AGE_SECONDS:
        return False
    key = base64.b64decode(secret.removeprefix("whsec_"))
    expected = base64.b64encode(hmac.new(key, f"{msg_id}.{timestamp}.".encode() + body, hashlib.sha256).digest()).decode()
    return any(
        hmac.compare_digest(expected.encode(), candidate.removeprefix("v1,").encode())
        for candidate in headers.get("svix-signature", "").split()
    )


def build_forward(email: dict, attachments: list) -> dict:
    """The message for the owner. It is sent from our own address (else it fails SPF/DMARC); Reply goes to the writer."""
    sender = (email.get("headers") or {}).get("from") or email["from"]
    message = {
        "from": f"ProBook contact <{settings.CONTACT_EMAIL}>",
        "to": [settings.CONTACT_FORWARD_TO],
        "reply_to": email.get("reply_to") or [email["from"]],
        "subject": email.get("subject") or "(no subject)",
        "text": f"From: {sender}\n\n{email.get('text') or ''}",
    }
    if email.get("html"):
        message["html"] = f"<p>From: {html.escape(sender)}</p><hr>{email['html']}"
    if attachments:
        message["attachments"] = [
            {"filename": a.get("filename") or "attachment", "path": a["download_url"]} for a in attachments
        ]
    return message


@router.post("/inbound")
async def receive_email(request: Request):
    if not (settings.RESEND_API_KEY and settings.RESEND_WEBHOOK_SECRET and settings.CONTACT_FORWARD_TO):
        raise HTTPException(status_code=404, detail="Not found")
    body = await request.body()
    if not signature_is_valid(settings.RESEND_WEBHOOK_SECRET, request.headers, body, time.time()):
        raise HTTPException(status_code=401, detail="Invalid signature")
    event = json.loads(body)
    data = event.get("data") or {}
    contact = settings.CONTACT_EMAIL.lower()
    recipients = {a.lower() for key in ("to", "cc", "received_for") for a in data.get(key) or []}
    # Resend accepts any address at the domain; mail from ourselves would loop
    if event.get("type") != "email.received" or contact not in recipients or data.get("from", "").lower() == contact:
        return {"forwarded": False}

    email_id = data["email_id"]
    try:
        async with httpx.AsyncClient(
            base_url=RESEND_API, headers={"Authorization": f"Bearer {settings.RESEND_API_KEY}"}, timeout=20,
        ) as api:
            email = (await api.get(f"/emails/receiving/{email_id}")).raise_for_status().json()
            attachments = []
            if email.get("attachments"):
                listed = await api.get(f"/emails/receiving/{email_id}/attachments", params={"limit": 100})
                attachments = listed.raise_for_status().json()["data"]
            sent = await api.post(
                "/emails", json=build_forward(email, attachments), headers={"Idempotency-Key": f"forward-{email_id}"},
            )
            sent.raise_for_status()
    except httpx.HTTPError as exc:
        # An error answer makes Resend call again; the message also stays in its dashboard
        logger.error("Forwarding email %s failed: %s", email_id, exc)
        raise HTTPException(status_code=502, detail="Could not forward the email")
    return {"forwarded": True}
