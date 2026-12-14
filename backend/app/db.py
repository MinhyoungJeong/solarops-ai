"""SQLite connection management for operational records.

One local file, ``backend/data/solarops.db`` (see ``backend/database-schema.md``).
The directory and tables are created on first use. Every connection turns on
``foreign_keys`` and ``WAL``. Each API write runs inside ``transaction()``.
"""

from __future__ import annotations

import logging
import os
import sqlite3
import threading
from contextlib import contextmanager
from pathlib import Path
from typing import Iterator, Optional, Union

logger = logging.getLogger(__name__)

DATA_DIR = Path(__file__).resolve().parents[1] / "data"
DEFAULT_DB_PATH = DATA_DIR / "solarops.db"
ENV_DB_PATH = "SOLAROPS_DB_PATH"

# 1 = tables created and the one-time JSON import has run.
SCHEMA_VERSION = 1

TABLES = (
    "inspection_sessions",
    "session_scenarios",
    "session_selected_assets",
    "session_instructions",
    "session_urgent_responses",
    "session_drafts",
    "work_status",
    "field_confirmations",
    "field_executions",
    "field_execution_events",
    "follow_up_tasks",
)

# Section 10 of database-schema.md, with IF NOT EXISTS so start-up can rerun it.
SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS inspection_sessions (
  session_id TEXT PRIMARY KEY,
  site_id TEXT NOT NULL,
  started_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  submitted_at TEXT,
  status TEXT NOT NULL,
  step INTEGER NOT NULL,
  asset_index INTEGER NOT NULL,
  review_index INTEGER NOT NULL,
  focus TEXT NOT NULL,
  return_to_review INTEGER NOT NULL,
  planning_mode TEXT NOT NULL,
  plan_assignee TEXT NOT NULL,
  weather_condition TEXT,
  weather_period TEXT,
  weather_temperature_c REAL,
  weather_humidity REAL,
  weather_wind_ms REAL,
  weather_rainfall_mm REAL,
  CHECK (status IN ('active', 'planned', 'submitted')),
  CHECK (planning_mode IN ('manual', 'ai')),
  CHECK (step IN (1, 2, 3, 4)),
  CHECK (focus IN ('all', 'urgent', 'panels', 'inspection', 'review')),
  CHECK (return_to_review IN (0, 1)),
  CHECK (asset_index >= 0),
  CHECK (review_index >= 0)
);

CREATE INDEX IF NOT EXISTS idx_sessions_site_updated
  ON inspection_sessions (site_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS session_scenarios (
  session_id TEXT NOT NULL REFERENCES inspection_sessions (session_id) ON DELETE CASCADE,
  scenario_id TEXT NOT NULL,
  position INTEGER NOT NULL,
  PRIMARY KEY (session_id, scenario_id)
);

CREATE TABLE IF NOT EXISTS session_selected_assets (
  session_id TEXT NOT NULL REFERENCES inspection_sessions (session_id) ON DELETE CASCADE,
  scenario_id TEXT NOT NULL,
  selected_position INTEGER NOT NULL,
  execution_position INTEGER NOT NULL,
  PRIMARY KEY (session_id, scenario_id)
);

CREATE TABLE IF NOT EXISTS session_instructions (
  session_id TEXT NOT NULL REFERENCES inspection_sessions (session_id) ON DELETE CASCADE,
  scenario_id TEXT NOT NULL,
  request_note TEXT NOT NULL,
  extra_check INTEGER NOT NULL,
  manager_note TEXT NOT NULL,
  assignee TEXT NOT NULL,
  task_type TEXT NOT NULL,
  selection_reason TEXT NOT NULL,
  PRIMARY KEY (session_id, scenario_id),
  CHECK (extra_check IN (0, 1)),
  CHECK (task_type IN ('', 'safety_response', 'panel_inspection', 'diagnostic_review'))
);

CREATE TABLE IF NOT EXISTS session_urgent_responses (
  session_id TEXT NOT NULL REFERENCES inspection_sessions (session_id) ON DELETE CASCADE,
  scenario_id TEXT NOT NULL,
  response TEXT NOT NULL,
  PRIMARY KEY (session_id, scenario_id),
  CHECK (response IN ('needed', 'handed_off', 'recorded'))
);

CREATE TABLE IF NOT EXISTS session_drafts (
  session_id TEXT NOT NULL REFERENCES inspection_sessions (session_id) ON DELETE CASCADE,
  scenario_id TEXT NOT NULL,
  user_class TEXT NOT NULL,
  needs_follow_up INTEGER NOT NULL,
  note TEXT NOT NULL,
  follow_up_needed INTEGER NOT NULL,
  class_saved INTEGER NOT NULL,
  status_saved INTEGER NOT NULL,
  PRIMARY KEY (session_id, scenario_id),
  CHECK (needs_follow_up IN (0, 1)),
  CHECK (follow_up_needed IN (0, 1)),
  CHECK (class_saved IN (0, 1)),
  CHECK (status_saved IN (0, 1))
);

CREATE TABLE IF NOT EXISTS work_status (
  scenario_id TEXT PRIMARY KEY,
  work_status TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (work_status IN ('todo', 'in_progress', 'done', 'cancelled'))
);

CREATE TABLE IF NOT EXISTS field_confirmations (
  scenario_id TEXT PRIMARY KEY,
  user_class TEXT NOT NULL,
  confirmed_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS field_executions (
  session_id TEXT NOT NULL REFERENCES inspection_sessions (session_id) ON DELETE CASCADE,
  scenario_id TEXT NOT NULL,
  stage TEXT NOT NULL,
  started_at TEXT,
  completed_at TEXT,
  updated_at TEXT NOT NULL,
  delay_minutes INTEGER,
  delay_reason TEXT NOT NULL,
  findings_note TEXT NOT NULL,
  action_taken TEXT NOT NULL,
  field_follow_up INTEGER NOT NULL,
  report_registered_at TEXT,
  PRIMARY KEY (session_id, scenario_id),
  CHECK (stage IN ('accepted', 'safety', 'panel', 'recording', 'completed')),
  CHECK (field_follow_up IN (0, 1)),
  CHECK (delay_minutes IS NULL OR delay_minutes >= 0)
);

CREATE TABLE IF NOT EXISTS field_execution_events (
  event_id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT NOT NULL,
  scenario_id TEXT NOT NULL,
  position INTEGER NOT NULL,
  at TEXT NOT NULL,
  kind TEXT NOT NULL,
  message TEXT NOT NULL,
  FOREIGN KEY (session_id, scenario_id)
    REFERENCES field_executions (session_id, scenario_id) ON DELETE CASCADE,
  CHECK (kind IN ('accepted', 'safety', 'panel', 'recording', 'completed', 'delay', 'report'))
);

CREATE INDEX IF NOT EXISTS idx_execution_events
  ON field_execution_events (session_id, scenario_id, position);

CREATE TABLE IF NOT EXISTS follow_up_tasks (
  task_id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES inspection_sessions (session_id) ON DELETE CASCADE,
  scenario_id TEXT NOT NULL,
  report_id TEXT NOT NULL,
  title TEXT NOT NULL,
  title_key TEXT NOT NULL,
  detail TEXT NOT NULL,
  assignee TEXT NOT NULL,
  due_at TEXT,
  status TEXT NOT NULL,
  result_note TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (status IN ('todo', 'in_progress', 'done', 'cancelled'))
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_follow_up_title
  ON follow_up_tasks (session_id, scenario_id, title_key);

CREATE INDEX IF NOT EXISTS idx_follow_up_session
  ON follow_up_tasks (session_id, updated_at DESC);
"""

_INIT_LOCK = threading.Lock()
_initialized: set = set()
_override: Optional[Path] = None


def get_db_path() -> Path:
    """Override set by ``set_db_path``, then ``SOLAROPS_DB_PATH``, then the default file."""

    if _override is not None:
        return _override
    env = os.environ.get(ENV_DB_PATH)
    if env:
        return Path(env)
    return DEFAULT_DB_PATH


def set_db_path(path: Optional[Union[str, Path]]) -> Optional[Path]:
    """Point the backend at another database file. Returns the previous override.

    Used by tests and scripts. ``None`` restores the default resolution.
    """

    global _override
    previous = _override
    _override = None if path is None else Path(path)
    return previous


def _open(path: Path) -> sqlite3.Connection:
    # isolation_level=None: transactions are explicit (BEGIN IMMEDIATE ... COMMIT).
    conn = sqlite3.connect(str(path), timeout=30, isolation_level=None)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute("PRAGMA journal_mode = WAL")
    conn.execute("PRAGMA busy_timeout = 30000")
    return conn


def init_db(path: Optional[Union[str, Path]] = None) -> Path:
    """Create the directory and the 11 tables, then run the one-time JSON import.

    Safe to call repeatedly. Returns the database path.
    """

    target = Path(path) if path is not None else get_db_path()
    key = str(target.resolve())
    with _INIT_LOCK:
        if key in _initialized and target.exists():
            return target
        target.parent.mkdir(parents=True, exist_ok=True)
        conn = _open(target)
        try:
            conn.executescript(SCHEMA_SQL)
            version = conn.execute("PRAGMA user_version").fetchone()[0]
            if version < SCHEMA_VERSION:
                # Import legacy JSON once, from the folder that holds the database.
                from app.json_migration import import_all

                conn.execute("BEGIN IMMEDIATE")
                try:
                    report = import_all(conn, target.parent)
                    conn.execute(f"PRAGMA user_version = {SCHEMA_VERSION}")
                    conn.execute("COMMIT")
                except BaseException:
                    conn.execute("ROLLBACK")
                    raise
                report.log(logger)
        finally:
            conn.close()
        _initialized.add(key)
    return target


@contextmanager
def connect() -> Iterator[sqlite3.Connection]:
    """A connection for reads. Closed on exit."""

    path = init_db()
    conn = _open(path)
    try:
        yield conn
    finally:
        conn.close()


@contextmanager
def transaction() -> Iterator[sqlite3.Connection]:
    """One write transaction. Commits on success, rolls back on any exception.

    BEGIN IMMEDIATE takes the write lock up front, so a read-modify-write
    inside the block is not interleaved with another writer.
    """

    path = init_db()
    conn = _open(path)
    try:
        conn.execute("BEGIN IMMEDIATE")
        try:
            yield conn
        except BaseException:
            conn.execute("ROLLBACK")
            raise
        conn.execute("COMMIT")
    finally:
        conn.close()


def table_names(conn: sqlite3.Connection) -> list:
    rows = conn.execute(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
    ).fetchall()
    return [row[0] for row in rows]
