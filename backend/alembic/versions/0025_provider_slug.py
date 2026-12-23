"""Personal booking page address: providers.slug (/@mia-nails)

Revision ID: 0025
Revises: 0024
"""
import re
import unicodedata

import sqlalchemy as sa
from alembic import op

revision = "0025"
down_revision = "0024"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("providers", sa.Column("slug", sa.String(40), nullable=True))
    op.create_index("ix_providers_slug", "providers", ["slug"], unique=True)
    # Businesses with an owner get one now; the rest when they are claimed
    conn = op.get_bind()
    taken = set()
    for pid, name in conn.execute(sa.text(
        "SELECT p.id, p.name FROM providers p WHERE EXISTS (SELECT 1 FROM provider_owners o WHERE o.provider_id = p.id) ORDER BY p.id"
    )).fetchall():
        text = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode().lower()
        base = re.sub(r"[^a-z0-9]+", "-", text).strip("-")[:34].strip("-")
        base = base if len(base) >= 3 else "salon"
        slug = base if base not in taken else f"{base}-{pid}"
        taken.add(slug)
        conn.execute(sa.text("UPDATE providers SET slug = :s WHERE id = :i"), {"s": slug, "i": pid})


def downgrade() -> None:
    op.drop_index("ix_providers_slug", table_name="providers")
    op.drop_column("providers", "slug")
