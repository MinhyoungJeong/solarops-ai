"""Temporary SQLite database for tests. backend/data/solarops.db is not touched."""

from __future__ import annotations

import shutil
import tempfile
from pathlib import Path
from typing import Optional

from app import db


class TempDatabase:
    """Points the backend at a fresh database file until ``close()``."""

    def __init__(self) -> None:
        self.dir = Path(tempfile.mkdtemp(prefix="solarops_test_"))
        self.path = self.dir / "test.db"
        self._previous = db.set_db_path(self.path)

    def close(self) -> None:
        db.set_db_path(self._previous)
        shutil.rmtree(self.dir, ignore_errors=True)

    def rows(self, table: str) -> list:
        """Every row of a table, for before/after comparisons."""

        with db.connect() as conn:
            return [tuple(row) for row in conn.execute(f"SELECT * FROM {table} ORDER BY 1, 2")]

    def row(self, table: str, **where) -> Optional[dict]:
        clause = " AND ".join(f"{name} = ?" for name in where)
        with db.connect() as conn:
            found = conn.execute(f"SELECT * FROM {table} WHERE {clause}", tuple(where.values())).fetchone()
        return None if found is None else dict(found)

    def seed_global_records(self) -> None:
        """One work status row and one field confirmation, so 'unchanged' checks compare real data."""

        with db.transaction() as conn:
            conn.execute(
                "INSERT INTO work_status (scenario_id, work_status, updated_at) VALUES ('S4', 'in_progress', '2026-12-09T00:00:00+00:00')"
            )
            conn.execute(
                "INSERT INTO field_confirmations (scenario_id, user_class, confirmed_at, updated_at) "
                "VALUES ('S4', 'Hot-Spot', '2026-12-09T00:00:00+00:00', '2026-12-09T00:00:00+00:00')"
            )
