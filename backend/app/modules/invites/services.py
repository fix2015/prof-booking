import secrets
from html import escape
from datetime import datetime, timedelta
from sqlalchemy.orm import Session
from fastapi import HTTPException

from app.config import settings
from app.core.email import send_email
from app.modules.invites.models import Invite, InviteStatus
from app.modules.invites.schemas import InviteCreate
from app.modules.users.models import User


def create_invite(
    db: Session, provider_id: int, data: InviteCreate, created_by: User
) -> Invite:
    # Check for existing pending invite
    existing = (
        db.query(Invite)
        .filter(
            Invite.provider_id == provider_id,
            Invite.invited_email == data.invited_email.lower(),
            Invite.status == InviteStatus.PENDING,
        )
        .first()
    )
    if existing and existing.expires_at > datetime.utcnow():
        return existing  # Return existing valid invite

    token = secrets.token_urlsafe(48)
    invite = Invite(
        provider_id=provider_id,
        invited_email=data.invited_email.lower(),
        token=token,
        created_by_user_id=created_by.id,
        expires_at=datetime.utcnow() + timedelta(days=7),
    )
    db.add(invite)
    db.commit()
    db.refresh(invite)

    # Queue invite email
    try:
        _send_invite_email(invite)
    except Exception:
        pass

    return invite


def validate_invite_token(db: Session, token: str) -> Invite:
    invite = db.query(Invite).filter(Invite.token == token).first()
    if not invite:
        raise HTTPException(status_code=404, detail="Invalid invite token")
    if invite.status != InviteStatus.PENDING:
        raise HTTPException(status_code=400, detail=f"Invite is {invite.status.value}")
    if invite.expires_at < datetime.utcnow():
        invite.status = InviteStatus.EXPIRED
        db.commit()
        raise HTTPException(status_code=400, detail="Invite has expired")
    return invite


def consume_invite(invite: Invite, user: User) -> int:
    """Called during professional registration to link them to a provider. The caller commits."""
    invite.status = InviteStatus.ACCEPTED
    invite.accepted_by_user_id = user.id
    invite.accepted_at = datetime.utcnow()
    return invite.provider_id


def list_provider_invites(db: Session, provider_id: int):
    return (
        db.query(Invite)
        .filter(Invite.provider_id == provider_id)
        .order_by(Invite.created_at.desc())
        .all()
    )


# Backward-compat alias
list_salon_invites = list_provider_invites


def revoke_invite(db: Session, invite_id: int, provider_id: int) -> Invite:
    invite = db.query(Invite).filter(Invite.id == invite_id, Invite.provider_id == provider_id).first()
    if not invite:
        raise HTTPException(status_code=404, detail="Invite not found")
    invite.status = InviteStatus.REVOKED
    db.commit()
    db.refresh(invite)
    return invite


def _send_invite_email(invite: Invite) -> None:
    link = f"{settings.PUBLIC_APP_URL}/register/professional?invite={invite.token}"
    send_email(
        invite.invited_email,
        f"{invite.provider.name} invited you to ProBook",
        f"<h2>You've been invited!</h2>"
        f"<p>{escape(invite.provider.name)} invited you to join their team on ProBook.</p>"
        f'<p><a href="{link}">Accept the invitation</a></p>'
        f"<p>This invitation expires in 7 days.</p>",
    )
