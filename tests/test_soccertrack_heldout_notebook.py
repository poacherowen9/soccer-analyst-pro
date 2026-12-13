import json
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
NOTEBOOK = ROOT / "notebooks" / "soccertrack_v2_heldout_128057_colab.ipynb"


class HeldoutSoccerTrackNotebookTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.notebook = json.loads(NOTEBOOK.read_text(encoding="utf-8"))
        cls.cells = cls.notebook.get("cells", [])
        cls.sources = [
            "".join(cell.get("source", []))
            for cell in cls.cells
        ]
        cls.code_cells = [
            "".join(cell.get("source", []))
            for cell in cls.cells
            if cell.get("cell_type") == "code"
        ]

    def test_notebook_is_valid_and_targets_heldout_match(self):
        self.assertEqual(self.notebook.get("nbformat"), 4)
        self.assertIn("128057_1st", self.sources[0])
        self.assertIn("not a substitute for held-out 128057 ground truth", self.sources[0])

    def test_download_cell_is_valid_python(self):
        download_cell = next(cell for cell in self.code_cells if "download_match(" in cell)
        compile(download_cell, str(NOTEBOOK), "exec")

    def test_secondary_challenge_folder_is_inventory_only(self):
        code = "\n".join(self.code_cells)
        self.assertIn("1_o78gcL4j0xHxbRjSR1Evs4VLXCr2ncD", code)
        self.assertIn("skip_download=True", code)
        self.assertIn("training-set only", code)
        self.assertIn("No fallback labels or GSR image boxes were substituted.", code)

    def test_notebook_does_not_request_hugging_face_credentials(self):
        code = "\n".join(self.code_cells)
        self.assertNotIn("getpass(", code)
        self.assertNotIn("notebook_login(", code)
        self.assertNotIn("HUGGING_FACE_HUB_TOKEN", code)

    def test_notebook_uses_calibrated_mot_pipeline(self):
        code = "\n".join(self.code_cells)
        self.assertIn("prepare_first_half", code)
        self.assertIn("load_sequence_info", code)
        self.assertIn("evaluate(reference_data, prediction_data, 0.5)", code)
        self.assertIn("tracker_name", code)


if __name__ == "__main__":
    unittest.main()
