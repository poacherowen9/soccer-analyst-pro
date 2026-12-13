import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from prepare_soccertrack_mot_video import (
    load_padding_info, compute_trim_window, validate_undistorted_keypoints,
)


class SoccerTrackCalibrationPreparationTests(unittest.TestCase):
    def test_computes_official_first_half_trim_window(self):
        row = {
            "Padding": "12000",
            "Start Match Time": "30000",
            "End Match Time": "2730000",
        }
        self.assertEqual(compute_trim_window(row), (12.0, 2700.0))

    def test_loads_first_half_row_regardless_of_csv_order(self):
        csv_text = (
            "Event Period,Padding,Start Match Time,End Match Time\n"
            "SECOND_HALF,15000,2700000,5400000\n"
            "FIRST_HALF,12000,30000,2730000\n"
        )
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "padding.csv"
            path.write_text(csv_text, encoding="utf-8")
            self.assertEqual(
                compute_trim_window(load_padding_info(path)),
                (12.0, 2700.0),
            )

    def test_rejects_missing_or_duplicate_first_half(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "padding.csv"
            path.write_text(
                "Event Period,Padding,Start Match Time,End Match Time\n"
                "SECOND_HALF,15000,2700000,5400000\n",
                encoding="utf-8",
            )
            with self.assertRaisesRegex(ValueError, "FIRST_HALF"):
                load_padding_info(path)
            path.write_text(
                "Event Period,Padding,Start Match Time,End Match Time\\n"
                "FIRST_HALF,12000,30000,2730000\\n"
                "FIRST_HALF,15000,2700000,5400000\\n",
                encoding="utf-8",
            )
            with self.assertRaisesRegex(ValueError, "FIRST_HALF"):
                load_padding_info(path)

    def test_rejects_collapsed_or_off_canvas_calibration(self):
        healthy = [[100, 100], [800, 200], [1500, 300], [2900, 400]]
        metrics = validate_undistorted_keypoints(healthy, 4096, 2160)
        self.assertGreater(metrics["pitch_width_fraction"], 0.35)
        self.assertEqual(metrics["keypoints_inside"], 1.0)
        collapsed = [[1000, 100], [1100, 200], [1200, 300]]
        with self.assertRaisesRegex(ValueError, "collapsed calibration"):
            validate_undistorted_keypoints(collapsed, 4096, 2160)
        outside = [[100, 100], [800, 200], [1500, 300], [5000, 400]]
        with self.assertRaisesRegex(ValueError, "inside the output canvas"):
            validate_undistorted_keypoints(outside, 4096, 2160)

    def test_rejects_invalid_time_values(self):
        with self.assertRaisesRegex(ValueError, "finite"):
            compute_trim_window({
                "Padding": "nan", "Start Match Time": "0", "End Match Time": "1000"
            })
        with self.assertRaisesRegex(ValueError, "end time"):
            compute_trim_window({
                "Padding": "0", "Start Match Time": "1000", "End Match Time": "1000"
            })


if __name__ == "__main__":
    unittest.main()
