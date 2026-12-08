#!/usr/bin/env python3
"""Select the five most frequent validation CP size-2 pairs.

Uses the deployed E0 checkpoint and the stored temperature and qhat.
Does not retrain, recompute calibration, or edit conformal_config.json.
Writes a new result file and does not overwrite earlier experiment outputs.
"""

from __future__ import annotations

import hashlib
import json
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
MODEL_DIR = ROOT / "ml" / "solarops_model"
sys.path.insert(0, str(MODEL_DIR))

from solarops_infer import SolarOpsPredictor  # noqa: E402

ISM_ROOT = Path(
    "/Users/jeongminhyeong/Desktop/학교/4학년 2학기/컴퓨터비전/기말프로젝트/데이터/InfraredSolarModules"
)
OUT_PATH = ROOT / "ml" / "scenarios" / "m3_pair_selection.json"
BATCH = 64


def pair_key(classes):
    if len(classes) != 2:
        return None
    return " | ".join(sorted(classes))


def predict_split(predictor: SolarOpsPredictor, rows: list[dict]) -> list[dict]:
    stored = []
    for start in range(0, len(rows), BATCH):
        chunk = rows[start : start + BATCH]
        paths = [str(ISM_ROOT / row["file"]) for row in chunk]
        missing = [path for path in paths if not Path(path).is_file()]
        if missing:
            raise SystemExit(f"missing images, first: {missing[0]}")
        predictions = predictor.predict(paths)
        for row, prediction in zip(chunk, predictions):
            stored.append(
                {
                    "id": row["id"],
                    "label": row["label"],
                    "top1": prediction["top1"],
                    "top1_prob": prediction["top1_prob"],
                    "candidate_set": prediction["candidate_set"],
                    "set_size": prediction["set_size"],
                    "display": prediction["display"],
                }
            )
        print(f"predicted {min(start + BATCH, len(rows))}/{len(rows)}", flush=True)
    return stored


def main() -> int:
    if not ISM_ROOT.is_dir():
        raise SystemExit(f"ISM images are not available at {ISM_ROOT}")
    splits = json.loads((MODEL_DIR / "splits.json").read_text(encoding="utf-8"))
    config = json.loads((MODEL_DIR / "conformal_config.json").read_text(encoding="utf-8"))
    checkpoint = MODEL_DIR / config["model"]["checkpoint"]
    digest = hashlib.sha256(checkpoint.read_bytes()).hexdigest()
    predictor = SolarOpsPredictor(str(MODEL_DIR))
    print(
        "checkpoint",
        checkpoint.name,
        "sha256",
        digest,
        "T",
        predictor.T,
        "qhat",
        predictor.qhat,
        "device",
        predictor.device,
        flush=True,
    )
    validation = predict_split(predictor, splits["splits"]["val"])
    size2 = [row for row in validation if row["set_size"] == 2]
    counts = Counter(pair_key(row["candidate_set"]) for row in size2)
    ranked = sorted(counts.items(), key=lambda item: (-item[1], item[0]))
    top = ranked[:5]
    total = len(size2)
    cumulative = 0
    selected = []
    for name, count in top:
        cumulative += count
        selected.append(
            {
                "pair": name,
                "count": count,
                "ratio": count / total if total else None,
                "cumulative_ratio": cumulative / total if total else None,
            }
        )
    selected_names = {item["pair"] for item in selected}

    test_rows = predict_split(predictor, splits["splits"]["test"])
    coverage = []
    for item in selected:
        matched = [row for row in test_rows if pair_key(row["candidate_set"]) == item["pair"]]
        truth_in_set = sum(1 for row in matched if row["label"] in item["pair"].split(" | "))
        label_rows = [
            row
            for row in test_rows
            if row["label"] in item["pair"].split(" | ")
        ]
        fired = sum(1 for row in label_rows if pair_key(row["candidate_set"]) == item["pair"])
        examples = sorted(
            (row for row in matched if row["label"] in item["pair"].split(" | ")),
            key=lambda row: int(row["id"]),
        )
        coverage.append(
            {
                "pair": item["pair"],
                "test_predicted_set_count": len(matched),
                "test_truth_in_set": truth_in_set,
                "test_set_coverage": (truth_in_set / len(matched)) if matched else None,
                "test_label_in_pair_count": len(label_rows),
                "test_rule_fired_count": fired,
                "example_ids": [row["id"] for row in examples[:3]],
            }
        )

    payload = {
        "model_checkpoint": config["model"]["checkpoint"],
        "checkpoint_sha256": digest,
        "temperature": predictor.T,
        "qhat": predictor.qhat,
        "alpha": config["conformal"]["alpha"],
        "split_fingerprint": splits["fingerprint"],
        "split_ratio": splits["ratio"],
        "validation_count": len(validation),
        "validation_size2_count": total,
        "top5": selected,
        "top5_tie_note": (
            "Pairs are ordered by count, then by pair name. "
            f"The next pair is {ranked[5][0]} with {ranked[5][1]}."
            if len(ranked) > 5
            else "Fewer than six distinct size-2 pairs."
        ),
        "test_coverage": coverage,
        "test_coverage_definition": (
            "test_set_coverage is the fraction of TEST images whose predicted "
            "set is exactly that pair and whose true label is inside the set. "
            "test_rule_fired_count is supplementary and was not used to choose pairs."
        ),
    }
    OUT_PATH.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"top5": selected, "coverage": coverage}, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
