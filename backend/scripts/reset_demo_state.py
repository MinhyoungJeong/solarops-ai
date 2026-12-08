#!/usr/bin/env python3
"""Clear demonstration work status and field confirmations.

The target is only scenario ids listed in app.safety.scenarios.DEMO_SITE_SCENARIOS.
Model weights, conformal settings, scenario snapshots, inference files, and
experiment outputs are not opened for writing.

Dry-run is the default. Deletion requires --confirm RESET_DEMO_STATE.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from app.safety.confirmations import STORE_PATH as CONFIRMATION_PATH  # noqa: E402
from app.safety.scenarios import DEMO_SITE_SCENARIOS  # noqa: E402
from app.safety.work_status import STORE_PATH as STATUS_PATH  # noqa: E402

CONFIRM_PHRASE = "RESET_DEMO_STATE"


def demo_ids() -> list[str]:
    seen = []
    for group in DEMO_SITE_SCENARIOS.values():
        for scenario_id in group:
            if scenario_id not in seen:
                seen.append(scenario_id)
    return seen


def _load(path: Path) -> dict:
    if not path.exists():
        return {}
    payload = json.loads(path.read_text(encoding="utf-8"))
    records = payload.get("records", {})
    if not isinstance(records, dict):
        raise SystemExit(f"{path} does not contain a records object")
    return records


def _save(path: Path, records: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        json.dumps({"records": records}, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )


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
    print(f"work status file: {STATUS_PATH}")
    print(f"field confirmation file: {CONFIRMATION_PATH}")
    print("not touched: model weights, conformal config, splits, scenario snapshots, inference JSON")

    status = _load(STATUS_PATH)
    confirmations = _load(CONFIRMATION_PATH)
    status_hits = [scenario_id for scenario_id in ids if scenario_id in status]
    confirmation_hits = [scenario_id for scenario_id in ids if scenario_id in confirmations]
    print("work status records that would be removed: " + (", ".join(status_hits) or "(none)"))
    print(
        "field confirmation records that would be removed: "
        + (", ".join(confirmation_hits) or "(none)")
    )
    if args.confirm != CONFIRM_PHRASE:
        print(f"Dry run only. Re-run with --confirm {CONFIRM_PHRASE} to delete these records.")
        return 0

    for scenario_id in status_hits:
        status.pop(scenario_id, None)
    for scenario_id in confirmation_hits:
        confirmations.pop(scenario_id, None)
    _save(STATUS_PATH, status)
    if CONFIRMATION_PATH.exists() or confirmation_hits:
        _save(CONFIRMATION_PATH, confirmations)
    print(f"Removed {len(status_hits)} work status record(s) and {len(confirmation_hits)} confirmation record(s).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
