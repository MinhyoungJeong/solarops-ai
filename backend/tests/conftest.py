"""Run the whole suite against a temporary SQLite file, never backend/data/solarops.db."""

from __future__ import annotations

import pytest

from db_helpers import TempDatabase


@pytest.fixture(autouse=True, scope="session")
def _session_database():
    temp = TempDatabase()
    yield temp
    temp.close()
