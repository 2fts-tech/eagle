"""Store each launch's remarks and repairs as JSON lists. Existing remarks are deleted.

Revision ID: c3f1a86d5b27
Revises: b7e4c2a91f3d
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "c3f1a86d5b27"
down_revision: Union[str, None] = "b7e4c2a91f3d"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.drop_column("launches", "remarks")
    for name in ("remarks", "repairs"):
        # Without the default, MySQL would fill existing rows with JSON null instead of an empty list.
        op.add_column("launches", sa.Column(name, sa.JSON(), server_default=sa.text("(JSON_ARRAY())"), nullable=False))


def downgrade() -> None:
    op.drop_column("launches", "repairs")
    op.drop_column("launches", "remarks")
    op.add_column("launches", sa.Column("remarks", sa.Text(), nullable=True))
