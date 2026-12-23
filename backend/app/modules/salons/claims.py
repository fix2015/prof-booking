"""Claiming a directory listing: request → admin approval → ownership."""
from datetime import datetime
from typing import Optional

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.core.alerts import notify_admin
from app.modules.salons.models import ClaimStatus, Provider, ProviderClaim, ProviderOwner
from app.modules.salons.services import get_provider_or_404, unique_slug
from app.modules.users.models import User

IMPORT_MARKER = "import_source"  # settings key the weekly importer uses to find (and delete) its own rows


def create_claim(db: Session, user: User, provider_id: int, message: Optional[str] = None) -> ProviderClaim:
    """Adds the claim to the current transaction; the caller commits."""
    provider = get_provider_or_404(db, provider_id)
    if provider.is_demo or not provider.is_active:
        raise HTTPException(status_code=400, detail="This listing cannot be claimed")
    if provider.is_claimed:
        raise HTTPException(status_code=409, detail="This business already has an owner")
    if db.query(ProviderOwner.id).filter(ProviderOwner.user_id == user.id).first():
        raise HTTPException(status_code=409, detail="Your account already has a business")
    if db.query(ProviderClaim.id).filter(
        ProviderClaim.user_id == user.id, ProviderClaim.status == ClaimStatus.PENDING.value
    ).first():
        raise HTTPException(status_code=409, detail="You already have a claim waiting for review")
    claim = ProviderClaim(provider_id=provider.id, user_id=user.id, message=(message or "").strip() or None)
    db.add(claim)
    db.flush()
    notify_admin(f"🏪 Claim request: {provider.name} (#{provider.id}) — {user.email}")
    return claim


def resolve_claim(db: Session, claim_id: int, approve: bool) -> ProviderClaim:
    claim = db.query(ProviderClaim).filter(ProviderClaim.id == claim_id).first()
    if not claim:
        raise HTTPException(status_code=404, detail="Claim not found")
    if claim.status != ClaimStatus.PENDING.value:
        raise HTTPException(status_code=409, detail=f"Claim is already {claim.status}")
    now = datetime.utcnow()
    if approve:
        provider = db.query(Provider).filter(Provider.id == claim.provider_id).with_for_update().one()
        if db.query(ProviderOwner.id).filter(
            (ProviderOwner.provider_id == provider.id) | (ProviderOwner.user_id == claim.user_id)
        ).first():
            raise HTTPException(status_code=409, detail="This business or this user already has an owner record")
        db.add(ProviderOwner(user_id=claim.user_id, provider_id=provider.id))
        provider.slug = provider.slug or unique_slug(db, provider.name)
        _drop_imported_content(provider)
        # Competing claims for the same listing can no longer succeed
        db.query(ProviderClaim).filter(
            ProviderClaim.provider_id == provider.id,
            ProviderClaim.id != claim.id,
            ProviderClaim.status == ClaimStatus.PENDING.value,
        ).update({"status": ClaimStatus.REJECTED.value, "resolved_at": now})
    claim.status = (ClaimStatus.APPROVED if approve else ClaimStatus.REJECTED).value
    claim.resolved_at = now
    db.commit()
    db.refresh(claim)
    return claim


def _drop_imported_content(provider: Provider) -> None:
    """The importer filled in placeholder services, prices and a stock logo: the real owner starts clean."""
    imported = dict(provider.settings or {})
    if not imported.pop(IMPORT_MARKER, None):
        return
    provider.settings = imported  # the importer no longer matches (and deletes) this row
    for service in list(provider.services):
        service.is_active = False
    if "picsum.photos" in (provider.logo_url or ""):
        provider.logo_url = None
