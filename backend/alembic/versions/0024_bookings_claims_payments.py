"""Bookings linked to client accounts, listing claims, several payments per booking (deposit + balance)

Revision ID: 0024
Revises: 0023
"""
import sqlalchemy as sa
from alembic import op

revision = "0024"
down_revision = "0023"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("sessions", sa.Column("client_user_id", sa.Integer(), nullable=True))
    op.create_foreign_key(
        "fk_sessions_client_user_id", "sessions", "users", ["client_user_id"], ["id"], ondelete="SET NULL"
    )
    op.create_index("ix_sessions_client_user_id", "sessions", ["client_user_id"])

    op.create_table(
        "provider_claims",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("provider_id", sa.Integer(), sa.ForeignKey("providers.id", ondelete="CASCADE"), nullable=False),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("status", sa.String(20), nullable=False, server_default="pending"),
        sa.Column("message", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
        sa.Column("resolved_at", sa.DateTime(), nullable=True),
    )
    for column in ("id", "provider_id", "user_id", "status"):
        op.create_index(f"ix_provider_claims_{column}", "provider_claims", [column])

    # One payment per booking was enforced by a unique constraint or a unique index, depending on the database's age
    inspector = sa.inspect(op.get_bind())
    for constraint in inspector.get_unique_constraints("payments"):
        if constraint["column_names"] == ["session_id"]:
            op.drop_constraint(constraint["name"], "payments", type_="unique")
    for index in sa.inspect(op.get_bind()).get_indexes("payments"):
        if index["column_names"] == ["session_id"]:
            op.drop_index(index["name"], table_name="payments")
    op.create_index("ix_payments_session_id", "payments", ["session_id"])


def downgrade() -> None:
    op.drop_index("ix_payments_session_id", table_name="payments")
    op.create_unique_constraint("payments_session_id_key", "payments", ["session_id"])
    op.drop_table("provider_claims")
    op.drop_index("ix_sessions_client_user_id", table_name="sessions")
    op.drop_constraint("fk_sessions_client_user_id", "sessions", type_="foreignkey")
    op.drop_column("sessions", "client_user_id")
