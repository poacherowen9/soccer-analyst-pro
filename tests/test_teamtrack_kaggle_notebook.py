import json
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
NOTEBOOK = ROOT / "notebooks" / "teamtrack_kaggle_v6_soccer_side_test_colab.ipynb"


class TeamTrackKaggleNotebookTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.notebook = json.loads(NOTEBOOK.read_text(encoding="utf-8"))
        cls.cells = cls.notebook.get("cells", [])
        cls.sources = [
            "".join(cell.get("source", []))
            for cell in cls.cells
        ]
        cls.code = [
            source for cell, source in zip(cls.cells, cls.sources)
            if cell.get("cell_type") == "code"
        ]
        cls.all_source = "\n".join(cls.sources)

    def test_notebook_is_valid_and_uses_fixed_kaggle_v6_test_sequence(self):
        self.assertEqual(self.notebook.get("nbformat"), 4)
        self.assertGreaterEqual(len(self.cells), 8)
        self.assertIn("atomscott/teamtrack/versions/6", self.all_source)
        self.assertIn("teamtrack-mot/teamtrack-mot/soccer_side/test/F_20220220_1_1680_1710", self.all_source)
        self.assertNotIn("soccer_side/train", self.all_source)
        self.assertNotIn("soccer_side/val", self.all_source)

    def test_all_code_cells_compile(self):
        for index, source in enumerate(self.code):
            compile(source, f"{NOTEBOOK}:cell-{index}", "exec")

    def test_public_download_does_not_request_credentials_or_gated_access(self):
        self.assertIn("kagglehub==1.0.3", self.all_source)
        self.assertIn("dataset_download", self.all_source)
        for forbidden in (
            "KAGGLE_API_TOKEN", "KAGGLE_USERNAME", "KAGGLE_KEY",
            "kaggle.json", "notebook_login(", "HF_TOKEN",
            "huggingface_hub", "getpass(",
        ):
            self.assertNotIn(forbidden, self.all_source)

    def test_notebook_preflights_pair_and_preserves_no_fallback_rule(self):
        self.assertIn("validate_sequence(VIDEO, GT, SEQINFO)", self.all_source)
        self.assertIn("do not substitute", self.all_source.lower())
        self.assertIn("do not redistribute", self.all_source.lower())
        self.assertIn("match-level generalisation", self.all_source.lower())

    def test_notebook_requires_visual_video_annotation_alignment_review(self):
        self.assertIn("Visually audit the annotation alignment", self.all_source)
        self.assertIn("cv2.rectangle", self.all_source)
        self.assertIn("do not score this sequence", self.all_source.lower())
        self.assertIn("semantic_review = input(", self.all_source)
        self.assertIn("ANNOTATION_SEMANTICS_REVIEWED = True", self.all_source)
        self.assertIn("annotation_semantics_reviewed", self.all_source)

    def test_notebook_does_not_assume_checkpoint_is_held_out(self):
        self.assertIn("MODEL_TRAINING_DATA_EXCLUDES_SEQUENCE_AND_PARENT_MATCH = False", self.all_source)
        self.assertIn("checkpoint training-data exclusion (sequence and parent match) is unverified", self.all_source)
        self.assertIn("model_training_data_excludes_sequence_and_parent_match_confirmed", self.all_source)

    def test_compares_three_trackers_with_same_runner(self):
        self.assertIn("('greedy', 'motion', 'bytetrack')", self.all_source)
        self.assertIn("track_buffer: 2", self.all_source)
        self.assertIn("checkpoint_sha256_by_tracker", self.all_source)
        self.assertIn("run_ultralytics_detection_baseline.py", self.all_source)
        self.assertIn("evaluate_video_tracking.py", self.all_source)


if __name__ == "__main__":
    unittest.main()
