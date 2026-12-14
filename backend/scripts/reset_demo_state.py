#!/usr/bin/env python3
"""Clear demonstration work status and field confirmations.

The target is only scenario ids listed in app.safety.scenarios.DEMO_SITE_SCENARIOS.
Rows are removed from the SQLite tables ``work_status`` and
``field_confirmations``. Model weights, conformal settings, scenario snapshots,
inference files, and experiment outputs are not opened for writing.

Dry-run is the default. Deletion requires --confirm RESET_DEMO_STATE.
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from app import db  # noqa: E402
from app.safety.scenarios import DEMO_SITE_SCENARIOS  # noqa: E402

CONFIRM_PHRASE = "RESET_DEMO_STATE"


def demo_ids() -> list[str]:
    seen = []
    for group in DEMO_SITE_SCENARIOS.values():
        for scenario_id in group:
            if scenario_id not in seen:
                seen.append(scenario_id)
    return seen


def _hits(conn, table: str, ids: list[str]) -> list[str]:
    placeholders = ",".join("?" for _ in ids)
    found = {
        row[0]
        for row in conn.execute(f"SELECT scenario_id FROM {table} WHERE scenario_id IN ({placeholders})", ids)
    }
    return [scenario_id for scenario_id in ids if scenario_id in found]


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--confirm",
        default="",
        help=f"Pass {CONFIRM_PHRASE} to delete matching records. Any other value is a dry run.",
    )
    args = parser.parse_args()
    ids = demo_ids()
    print("Reset target: demo scenario ids only")
    print(f"count: {len(ids)}")
    print("ids: " + ", ".join(ids))
    print(f"database: {db.get_db_path()} (tables: work_status, field_confirmations)")
    print("not touched: model weights, conformal config, splits, scenario snapshots, inference JSON")

    with db.connect() as conn:
        status_hits = _hits(conn, "work_status", ids)
        confirmation_hits = _hits(conn, "field_confirmations", ids)
    print("work status records that would be removed: " + (", ".join(status_hits) or "(none)"))
    print(
        "field confirmation records that would be removed: "
        + (", ".join(confirmation_hits) or "(none)")
    )
    if args.confirm != CONFIRM_PHRASE:
        print(f"Dry run only. Re-run with --confirm {CONFIRM_PHRASE} to delete these records.")
        return 0

    with db.transaction() as conn:
        conn.executemany("DELETE FROM work_status WHERE scenario_id = ?", [(item,) for item in status_hits])
        conn.executemany("DELETE FROM field_confirmations WHERE scenario_id = ?", [(item,) for item in confirmation_hits])
    print(f"Removed {len(status_hits)} work status record(s) and {len(confirmation_hits)} confirmation record(s).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
