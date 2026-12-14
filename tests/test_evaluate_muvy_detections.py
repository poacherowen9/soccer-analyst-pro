import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from evaluate_muvy_detections import evaluate_muvy, load_muvy_reference


def detection(label, x1, y1, x2, y2, track="T1"):
    item = {"label": label, "boxPercent": {
        "xmin": x1, "ymin": y1, "xmax": x2, "ymax": y2}}
    if label == "person":
        item["trackletId"] = track
    return item


class MuvyDetectionEvaluationTests(unittest.TestCase):
    def test_loads_sampled_frames_and_normalizes_soccer_classes(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            info = root / "video_info.txt"
            info.write_text(
                "FPS=25\nimWidth=1000\nimHeight=500\nnumFrames=5\n",
                encoding="utf-8",
            )
            annotations = root / "detections_info.txt"
            annotations.write_text(
                "frame_id detec_id object_class_name confidence x1 y1 x2 y2\n"
                "1 d0 person playing 0.9 100 50 300 250\n"
                "3 d0 goalkeeper 0.8 200 100 400 300\n"
                "3 d1 referee 0.7 500 100 600 300\n"
                "5 d0 sports ball 0.6 10 10 30 30\n"
                "2 d0 player 0.9 0 0 10 10\n",
                encoding="utf-8",
            )
            reference = load_muvy_reference(info, annotations, stride=2)
            self.assertEqual([frame["source_frame"] for frame in reference["frames"]], [0, 2, 4])
            self.assertEqual([frame["time"] for frame in reference["frames"]], [0, 0.08, 0.16])
            self.assertEqual([len(frame["objects"]["person"]) for frame in reference["frames"]], [1, 2, 0])
            self.assertEqual(len(reference["frames"][2]["objects"]["sports ball"]), 1)
            self.assertEqual(reference["frames"][0]["objects"]["person"][0]["box"],
                             (10, 10, 30, 50))

    def test_evaluates_person_and_ball_detection_without_identity_claims(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            info = root / "video_info.txt"
            info.write_text(
                "FPS=25\nimWidth=100\nimHeight=100\nnumFrames=2\n",
                encoding="utf-8",
            )
            annotations = root / "detections_info.txt"
            annotations.write_text(
                "1 d0 person playing 0.9 10 10 30 30\n"
                "1 d1 sports ball 0.8 50 50 60 60\n"
                "2 d0 referee 0.9 10 10 30 30\n",
                encoding="utf-8",
            )
            reference = load_muvy_reference(info, annotations)
            prediction = {
                "format": "soccer-performance-lab-frame-detections",
                "version": 1,
                "frames": [
                    {"timestampSeconds": 0, "detections": [
                        detection("person", 10, 10, 30, 30),
                        detection("sports ball", 50, 50, 60, 60),
                        detection("person", 70, 70, 80, 80, "FP"),
                    ]},
                    {"timestampSeconds": 0.04, "detections": [
                        detection("person", 10, 10, 30, 30),
                    ]},
                ],
            }
            result = evaluate_muvy(reference, prediction, 0.5)
            self.assertEqual(result["detection"]["person"]["tp"], 2)
            self.assertEqual(result["detection"]["person"]["fp"], 1)
            self.assertEqual(result["detection"]["person"]["fn"], 0)
            self.assertEqual(result["detection"]["sports ball"]["tp"], 1)
            self.assertEqual(result["detection"]["sports ball"]["precision"], 1)
            self.assertIn("not independent human-drawn", result["annotation_caveat"])

    def test_rejects_timestamp_mismatch_and_bad_annotation_rows(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            info = root / "video_info.txt"
            info.write_text(
                "FPS=25\nimWidth=100\nimHeight=100\nnumFrames=2\n",
                encoding="utf-8",
            )
            annotations = root / "detections_info.txt"
            annotations.write_text("1 d0 player 0.9 10 10 30 30\n", encoding="utf-8")
            reference = load_muvy_reference(info, annotations)
            prediction = {
                "format": "soccer-performance-lab-frame-detections",
                "version": 1,
                "frames": [{"timestampSeconds": 1, "detections": []},
                           {"timestampSeconds": 1.04, "detections": []}],
            }
            with self.assertRaisesRegex(ValueError, "same ordered sampled timestamps"):
                evaluate_muvy(reference, prediction)
            annotations.write_text("1 d0 player 0.9 10 10\n", encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "unsupported field layout"):
                load_muvy_reference(info, annotations)


    def test_muvy_image_paths_follow_one_based_six_digit_frame_names(self):
        from run_muvy_detection_baseline import sampled_image_paths
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "000001.jpg").write_bytes(b"frame1")
            (root / "000006.jpg").write_bytes(b"frame6")
            reference = {"frames": [{"source_frame": 0}, {"source_frame": 5}]}
            paths = sampled_image_paths(root, reference)
            self.assertEqual([path.name for path in paths], ["000001.jpg", "000006.jpg"])

    def test_muvy_image_path_failure_lists_missing_sample(self):
        from run_muvy_detection_baseline import sampled_image_paths
        with tempfile.TemporaryDirectory() as directory:
            reference = {"frames": [{"source_frame": 12}]}
            with self.assertRaisesRegex(FileNotFoundError, "000013.jpg"):
                sampled_image_paths(directory, reference)


if __name__ == "__main__":
    unittest.main()
