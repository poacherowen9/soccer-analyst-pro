import json
import unittest
from pathlib import Path


class PublicHeldoutNotebookTests(unittest.TestCase):
    def test_notebook_is_valid_and_uses_public_no_login_download(self):
        path = Path(__file__).resolve().parents[1] / "notebooks" / "soccertrack_v2_heldout_117093_colab.ipynb"
        notebook = json.loads(path.read_text(encoding="utf-8"))
        self.assertEqual(notebook["nbformat"], 4)
        self.assertGreaterEqual(len(notebook["cells"]), 6)
        source = "\n".join(
            "".join(cell.get("source", [])) for cell in notebook["cells"]
        )
        self.assertIn("spec_from_file_location('download_soccertrack_drive_match', DOWNLOADER_PATH)", source)
        self.assertIn("128057", source)
        self.assertIn("assets=('raw', 'mot')", source)
        self.assertIn("half='first'", source)
        self.assertIn("importlib.util.spec_from_file_location", source)
        self.assertIn("inspect.signature(download_match)", source)
        self.assertIn("DOWNLOADER_PATH = REPO / 'scripts' / 'download_soccertrack_drive_match.py'", source)
        self.assertIn("prepare_first_half", source)
        self.assertIn("--mapx", source)
        self.assertIn("--mapy", source)
        self.assertEqual(source.count("--mapx"), 2)
        self.assertEqual(source.count("--mapy"), 2)
        self.assertIn("track_buffer: 6", source)
        self.assertIn("--tracker-config", source)
        self.assertIn("132831", source)
        self.assertIn("MATCH_ID = '128057'", source)
        self.assertIn("round(30 * fps)", source)
        self.assertNotIn("MATCH_ID = '117093'", source)
        self.assertIn("117093 is not in the MOT test split", source)
        self.assertIn("run_local_detection_baseline.py", source)
        self.assertIn("pitch_width_fraction", source)
        self.assertIn("seqinfo", source)
        self.assertIn("run_ultralytics_detection_baseline.py", source)
        self.assertIn("drive.mount", source)
        self.assertIn("player_detector_v1/weights/best.pt", source)
        self.assertIn("evaluate_video_tracking", source)
        self.assertNotIn("HF_TOKEN", source)
        self.assertNotIn("huggingface_hub", source)
        self.assertNotIn("getpass(", source)


if __name__ == "__main__":
    unittest.main()
