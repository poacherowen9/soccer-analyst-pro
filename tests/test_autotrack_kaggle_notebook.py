import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
NOTEBOOK = ROOT / "notebooks" / "autotrack_kaggle.ipynb"


class AutotrackKaggleNotebookTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.nb = json.loads(NOTEBOOK.read_text(encoding="utf-8"))
        cls.code = "\n".join("".join(c["source"]) for c in cls.nb["cells"] if c["cell_type"] == "code")
        cls.text = "\n".join("".join(c["source"]) for c in cls.nb["cells"] if c["cell_type"] == "markdown")

    def test_valid_notebook(self):
        self.assertEqual(self.nb["nbformat"], 4)
        self.assertGreaterEqual(len(self.nb["cells"]), 5)

    def test_runs_repository_script_with_user_settings(self):
        self.assertIn("scripts/autotrack_video.py", self.code)
        for setting in ("VIDEO_PATH", "MAX_SECONDS", "HALF2_START", "CAMERA", "SWAP_TEAMS", "EXPORT_INTERVAL"):
            self.assertIn(setting, self.code)
        self.assertIn("MAX_SECONDS = 180", self.code)
        self.assertTrue((ROOT / "scripts" / "autotrack_video.py").exists())

    def test_uses_only_approved_permissive_detectors(self):
        self.assertTrue('DETECTOR = "rtdetr"' in self.code or 'DETECTOR = "rfdetr"' in self.code)
        self.assertNotIn("ultralytics", self.code.lower())
        self.assertNotIn("yolo", self.code.lower())

    def test_no_credentials_or_uploads(self):
        lowered = self.code.lower()
        for forbidden in ("token", "password", "git push", "api_key"):
            self.assertNotIn(forbidden, lowered)

    def test_explains_website_import_and_limits(self):
        self.assertIn("Provider tracking-data import", self.text)
        self.assertIn("Toward top of coordinate map", self.text)
        self.assertIn("anonymous", self.text)
        self.assertIn("debug", self.text)


if __name__ == "__main__":
    unittest.main()
