from __future__ import annotations

import ast
import json
import unittest
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[1]
SAFETY_DIR = BACKEND / "app" / "safety"
FORBIDDEN_MODULES = {
    "torch",
    "timm",
    "solarops_infer",
    "app.services.inference",
    "app.services.detection",
    "app.mock_data",
    "app.services.optimizer",
    "app.services.energy",
}


def _imported_names(path: Path) -> set[str]:
    tree = ast.parse(path.read_text(encoding="utf-8"))
    names: set[str] = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                names.add(alias.name.split(".")[0])
                names.add(alias.name)
        elif isinstance(node, ast.ImportFrom) and node.module:
            names.add(node.module.split(".")[0])
            names.add(node.module)
    return names


class IsolationTests(unittest.TestCase):
    def test_safety_package_does_not_import_model_stack(self) -> None:
        py_files = list(SAFETY_DIR.glob("*.py"))
        self.assertTrue(py_files)
        for path in py_files:
            imported = _imported_names(path)
            overlap = imported & FORBIDDEN_MODULES
            self.assertFalse(overlap, msg=f"{path.name} imports {overlap}")
            self.assertNotIn("torch", imported)
            self.assertNotIn("timm", imported)

    def test_swin_predictor_and_cp_config_unchanged(self) -> None:
        infer = (BACKEND / "ml" / "solarops_model" / "solarops_infer.py").read_text(
            encoding="utf-8"
        )
        self.assertIn("class SolarOpsPredictor", infer)
        cfg = json.loads(
            (BACKEND / "ml" / "solarops_model" / "conformal_config.json").read_text(
                encoding="utf-8"
            )
        )
        self.assertAlmostEqual(cfg["conformal"]["temperature"], 1.3897867437354354)
        self.assertAlmostEqual(cfg["conformal"]["qhat"], 0.7617816191778459)
        wrapper = (BACKEND / "app" / "services" / "inference.py").read_text(encoding="utf-8")
        self.assertIn("from solarops_infer import SolarOpsPredictor", wrapper)
        self.assertIn("def infer_image", wrapper)


if __name__ == "__main__":
    unittest.main()
