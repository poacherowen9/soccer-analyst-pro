import sys
import unittest
from pathlib import Path
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from download_soccertrack_drive_match import belongs_to_match, select_match_files


class SoccerTrackDriveSelectionTests(unittest.TestCase):
    def test_selects_only_requested_match_and_assets(self):
        files = [
            SimpleNamespace(path="videos/117093.mp4"),
            SimpleNamespace(path="mot/117093/gt/gt.txt"),
            SimpleNamespace(path="mot/117093/seqinfo.ini"),
            SimpleNamespace(path="gsr/117093/117093_1st.json"),
            SimpleNamespace(path="videos/117092.mp4"),
            SimpleNamespace(path="mot/117092/gt/gt.txt"),
            SimpleNamespace(path="gsr/117092/117092_1st.json"),
        ]
        selected = select_match_files(files, "117093", ("video", "mot"))
        self.assertEqual(
            [item.path for item in selected],
            ["videos/117093.mp4", "mot/117093/gt/gt.txt", "mot/117093/seqinfo.ini"],
        )

    def test_supports_nested_half_videos_and_prefixed_roots(self):
        self.assertTrue(belongs_to_match(
            "SoccerTrack-v2/videos/117092/117092_panorama_1st_half.mp4",
            "117092", ("video",),
        ))
        self.assertTrue(belongs_to_match(
            "production/mot/117093/gt/gt.txt", "117093", ("mot",),
        ))
        self.assertFalse(belongs_to_match(
            "production/mot/117093/gt/gt.txt", "117092", ("mot",),
        ))

    def test_selects_raw_calibration_inputs_for_requested_match(self):
        self.assertTrue(belongs_to_match(
            "production/raw/128057/128057_keypoints.json", "128057", ("raw",),
        ))
        self.assertTrue(belongs_to_match(
            "production/raw/128057/128057_padding_info.csv", "128057", ("raw",),
        ))
        self.assertFalse(belongs_to_match(
            "production/raw/128058/128058_keypoints.json", "128057", ("raw",),
        ))

    def test_selects_per_half_mot_test_sequences(self):
        self.assertTrue(belongs_to_match(
            "production/mot/128057_1st/gt/gt.txt", "128057", ("mot",),
        ))
        self.assertTrue(belongs_to_match(
            "production/mot/128057_2nd/gt/gt.txt", "128057", ("mot",),
        ))
        self.assertFalse(belongs_to_match(
            "production/mot/128058_1st/gt/gt.txt", "128057", ("mot",),
        ))

    def test_selects_only_requested_half_for_mot_and_gsr_but_keeps_raw(self):
        files = [
            SimpleNamespace(path="raw/128057/128057_panorama.mp4"),
            SimpleNamespace(path="raw/128057/128057_keypoints.json"),
            SimpleNamespace(path="mot/128057_1st/gt/gt.txt"),
            SimpleNamespace(path="mot/128057_2nd/gt/gt.txt"),
            SimpleNamespace(path="gsr/128057/128057_1st.json"),
            SimpleNamespace(path="gsr/128057/128057_2nd.json"),
        ]
        selected = select_match_files(files, "128057", ("raw", "mot", "gsr"), half="first")
        self.assertEqual(
            [item.path for item in selected],
            ["raw/128057/128057_panorama.mp4", "raw/128057/128057_keypoints.json",
             "mot/128057_1st/gt/gt.txt", "gsr/128057/128057_1st.json"],
        )

    def test_matches_asset_directories_case_insensitively(self):
        self.assertTrue(belongs_to_match(
            "Production/MOT/117093/gt/gt.txt", "117093", ("mot",),
        ))
        self.assertTrue(belongs_to_match(
            "VIDEOS/117093.MP4", "117093", ("video",),
        ))

    def test_does_not_match_another_match_with_similar_prefix(self):
        self.assertFalse(belongs_to_match(
            "videos/1170930.mp4", "117093", ("video",),
        ))


if __name__ == "__main__":
    unittest.main()
