import json
import unittest
from pathlib import Path


NOTEBOOK_PATH = Path(__file__).resolve().parents[1] / "notebooks" / "soccertrack_v2_m1_colab.ipynb"


class SoccerTrackColabNotebookTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.notebook = json.loads(NOTEBOOK_PATH.read_text(encoding="utf-8"))
        cls.code = "\n".join(
            "".join(cell.get("source", []))
            for cell in cls.notebook.get("cells", [])
            if cell.get("cell_type") == "code"
        )

    def test_notebook_is_valid_colab_notebook(self):
        self.assertEqual(self.notebook.get("nbformat"), 4)
        self.assertGreaterEqual(len(self.notebook.get("cells", [])), 5)

    def test_authentication_uses_private_user_controlled_input(self):
        self.assertIn("from getpass import getpass", self.code)
        self.assertIn("getpass('Hugging Face read token (input is hidden): ')", self.code)
        self.assertIn("login(token=hf_token.strip(), add_to_git_credential=False)", self.code)
        self.assertIn("del hf_token", self.code)
        self.assertIn("if not hf_token.strip():", self.code)
        self.assertNotIn("notebook_login()", self.code)
        self.assertNotIn("print(hf_token", self.code)

    def test_download_is_limited_to_m1_and_paired_mot_clip(self):
        self.assertIn("MATCH_ID = '117092'", self.code)
        self.assertIn("hf_hub_download", self.code)
        self.assertIn("'/mot/clips/'", self.code)
        self.assertIn("and MATCH_ID in p", self.code)
        self.assertIn("if not video_candidates:", self.code)
        self.assertIn("Stopping rather than using an unpaired panorama video.", self.code)
        self.assertIn("Annotation/video mismatch", self.code)
        self.assertIn("Alignment check:", self.code)

    def test_notebook_does_not_upload_dataset_assets_to_repository(self):
        self.assertIn("nothing was uploaded to GitHub", self.code)
        self.assertNotIn("git push", self.code.lower())

    def test_notebook_runs_local_detector_and_evaluator(self):
        self.assertIn("STRIDE = max(1, round(fps / 5))", self.code)
        self.assertIn("run_local_detection_baseline.py", self.code)
        self.assertIn("evaluate_video_tracking.py", self.code)
        self.assertIn("m1_evaluation_report.json", self.code)
        detector_source = (Path(__file__).resolve().parents[1] / "scripts" / "run_local_detection_baseline.py").read_text(encoding="utf-8")
        self.assertIn("Faster R-CNN", detector_source)


if __name__ == "__main__":
    unittest.main()
