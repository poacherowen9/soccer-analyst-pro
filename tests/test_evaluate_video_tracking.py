import copy
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import evaluate_video_tracking as evaluator


def person(identity, x=10):
    return {"label": "person", "id": identity,
            "boxPercent": {"xmin": x, "ymin": 10, "xmax": x + 10, "ymax": 30}}


def detection(track, x=10):
    return {"label": "person", "trackletId": track,
            "boxPercent": {"xmin": x, "ymin": 10, "xmax": x + 10, "ymax": 30}}


def sample():
    reference = {"frames": [
        {"timestampSeconds": 0, "objects": [person("a"), person("b", 50)]},
        {"timestampSeconds": 1, "objects": [person("a"), person("b", 50)]},
        {"timestampSeconds": 2, "objects": [person("a"), person("b", 50)]},
        {"timestampSeconds": 3, "objects": [person("a"), person("b", 50)]},
    ], "cameraMotion": [
        {"frameIndex": 1, "dxPercent": 1, "dyPercent": 2},
        {"frameIndex": 2, "dxPercent": 0, "dyPercent": 0},
    ]}
    prediction = {"format": "soccer-performance-lab-frame-detections", "version": 1,
                  "frames": [
                      {"timestampSeconds": 0, "detections": [detection("T1"), detection("T2", 50)]},
                      {"timestampSeconds": 1, "detections": [detection("T3"), detection("T2", 50)]},
                      {"timestampSeconds": 2, "detections": [detection("T2", 50), detection(None, 75)]},
                      {"timestampSeconds": 3, "detections": [detection("T4"), detection("T2", 50)]},
                  ], "cameraMotionShifts": [
                      {"frameIndex": 1, "accepted": True, "dxPercent": 4, "dyPercent": 6},
                      {"frameIndex": 2, "accepted": False, "dxPercent": 100, "dyPercent": 100},
                  ]}
    return reference, prediction


class VideoEvaluationTests(unittest.TestCase):
    def test_metrics_and_camera_rejections(self):
        reference, prediction = sample()
        result = evaluator.evaluate(reference, prediction, 0.5)
        people = result["detection"]["person"]
        self.assertEqual((people["tp"], people["fp"], people["fn"]), (7, 1, 1))
        self.assertEqual((people["precision"], people["recall"]), (7 / 8, 7 / 8))
        self.assertEqual(result["person_tracking"]["identity_switches"], 1)
        self.assertEqual(result["person_tracking"]["fragmentations"], 1)
        self.assertEqual(result["person_tracking"]["tracklet_id_coverage"], 1)
        self.assertEqual(result["camera_motion"]["reference_coverage"], .5)
        self.assertEqual(result["camera_motion"]["mean_translation_error_percent"], 5)
        self.assertIsNone(result["detection"]["sports ball"]["precision"])

    def test_inference_failure_breaks_identity_comparison(self):
        reference, prediction = sample()
        prediction["frames"][1]["detectionError"] = "mock failure"
        prediction["frames"][1]["detections"] = []
        result = evaluator.evaluate(reference, prediction, .5)
        self.assertEqual(result["failed_inference_frames_excluded"], 1)
        self.assertEqual(result["person_tracking"]["identity_switches"], 0)
        self.assertEqual(result["person_tracking"]["fragmentations"], 0)
        self.assertEqual(result["detection"]["person"]["fn"], 1)

    def test_reacquisition_changes_only_with_continuously_annotated_person(self):
        cases = [
            ("same tracklet", ["T1", None, "T1"], None, 1, 0),
            ("changed tracklet", ["T1", None, "T2"], None, 1, 1),
            ("multiple missed frames", ["T1", None, None, "T2"], None, 1, 1),
            ("person leaves view", ["T1", None, "T2"], "absent", 0, 0),
            ("inference failure", ["T1", None, "T2"], "failed", 0, 0),
        ]
        for name, tracks, boundary, fragments, changes in cases:
            with self.subTest(name=name):
                reference = {"frames": [
                    {"timestampSeconds": i, "objects": [] if boundary == "absent" and i == 1
                     else [person("a")]} for i in range(len(tracks))
                ]}
                prediction = {"format": "soccer-performance-lab-frame-detections", "version": 1,
                              "frames": [
                                  {"timestampSeconds": i,
                                   "detections": [] if track is None else [detection(track)]}
                                  for i, track in enumerate(tracks)
                              ]}
                if boundary == "failed":
                    prediction["frames"][1]["detectionError"] = "mock failure"
                result = evaluator.evaluate(reference, prediction, .5)["person_tracking"]
                self.assertEqual(result["fragmentations"], fragments)
                self.assertEqual(result["reacquisition_id_changes"], changes)
                self.assertEqual(result["identity_switches"], 0)

    def test_reacquisition_after_detection_without_tracklet_id(self):
        reference, prediction = sample()
        prediction["frames"][1]["detections"][0]["trackletId"] = None
        prediction["frames"][2]["detections"].insert(0, detection("T3"))
        result = evaluator.evaluate(reference, prediction, .5)["person_tracking"]
        self.assertEqual(result["fragmentations"], 1)
        self.assertEqual(result["reacquisition_id_changes"], 1)
        self.assertEqual(result["identity_switches"], 1)

    def test_departure_reentry_and_substitution_do_not_prove_identity(self):
        reference = {"frames": [
            {"timestampSeconds": 0, "objects": [person("outgoing")]},
            {"timestampSeconds": 1, "objects": []},
            {"timestampSeconds": 2, "objects": [person("outgoing")]},
            {"timestampSeconds": 3, "objects": [person("incoming")]},
            {"timestampSeconds": 4, "objects": [person("incoming")]},
        ]}
        prediction = {"format": "soccer-performance-lab-frame-detections", "version": 1,
                      "frames": [
                          {"timestampSeconds": 0, "detections": [detection("T1")]},
                          {"timestampSeconds": 1, "detections": []},
                          {"timestampSeconds": 2, "detections": [detection("T2")]},
                          {"timestampSeconds": 3, "detections": [detection("T2")]},
                          {"timestampSeconds": 4, "detections": [detection("T3")]},
                      ]}
        result = evaluator.evaluate(reference, prediction, .5)["person_tracking"]
        self.assertEqual(result["fragmentations"], 0)
        self.assertEqual(result["reacquisition_id_changes"], 0)
        self.assertEqual(result["identity_switches"], 1)

    def test_overlapping_detections_cannot_share_a_tracklet_id(self):
        reference, prediction = sample()
        prediction["frames"][0]["detections"][1]["trackletId"] = "T1"
        with self.assertRaisesRegex(ValueError, "unique"):
            evaluator.evaluate(reference, prediction, .5)

    def test_no_track_or_camera_evidence_is_not_perfect(self):
        reference, prediction = sample()
        for frame in prediction["frames"]:
            for item in frame["detections"]:
                item["trackletId"] = None
        prediction["cameraMotionShifts"] = []
        result = evaluator.evaluate(reference, prediction, .5)
        self.assertEqual(result["person_tracking"]["tracklet_id_coverage"], 0)
        self.assertIsNone(result["person_tracking"]["identity_switches"])
        self.assertIsNone(result["person_tracking"]["reacquisition_id_changes"])
        self.assertIsNone(result["camera_motion"]["mean_translation_error_percent"])
        self.assertEqual(result["camera_motion"]["reference_coverage"], 0)

    def test_invalid_inputs_are_rejected(self):
        reference, prediction = sample()
        bad = copy.deepcopy(prediction)
        bad["frames"][0]["timestampSeconds"] = .1
        with self.assertRaisesRegex(ValueError, "same ordered"):
            evaluator.evaluate(reference, bad, .5)
        bad = copy.deepcopy(reference)
        bad["frames"][0]["objects"].append(person("a"))
        with self.assertRaisesRegex(ValueError, "unique"):
            evaluator.evaluate(bad, prediction, .5)
        bad = copy.deepcopy(prediction)
        bad["frames"][0]["detections"][0]["boxPercent"]["xmin"] = -1
        with self.assertRaisesRegex(ValueError, "boxPercent"):
            evaluator.evaluate(reference, bad, .5)
        bad = copy.deepcopy(reference)
        bad["cameraMotion"].append(bad["cameraMotion"][0])
        with self.assertRaisesRegex(ValueError, "duplicate"):
            evaluator.evaluate(bad, prediction, .5)

    def test_matching_maximizes_cardinality_before_iou(self):
        truth = [{"box": (0, 0, 10, 10)}, {"box": (3, 0, 13, 10)}]
        predicted = [{"box": (1, 0, 11, 10)}, {"box": (0, 0, 7, 10)}]
        matches = evaluator.match_boxes(truth, predicted, .5)
        self.assertEqual(set(matches), {(0, 1), (1, 0)})

    def test_manifest_cli_and_match_split_guard(self):
        reference, prediction = sample()
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory)
            (path / "reference.json").write_text(json.dumps(reference), encoding="utf-8")
            (path / "export.json").write_text(json.dumps(prediction), encoding="utf-8")
            entry = {"match_id": "match-1", "split": "test",
                     "annotations": "reference.json", "predictions": "export.json",
                     "dataset": "synthetic", "dataset_revision": "1", "rights": "synthetic",
                     "annotation_revision": "1", "app_revision": "example", "video_sha256": "a" * 64}
            manifest = path / "manifest.json"
            manifest.write_text(json.dumps({"matches": [entry]}), encoding="utf-8")
            script = Path(evaluator.__file__)
            command = [sys.executable, str(script), str(manifest)]
            result = subprocess.run(command, capture_output=True, text=True, check=True)
            output = json.loads(result.stdout)["matches"][0]
            self.assertEqual(output["split"], "test")
            self.assertEqual(output["provenance"]["video_sha256"], "a" * 64)
            self.assertEqual(len(output["input_hashes"]["annotations_sha256"]), 64)
            self.assertEqual(output["person_tracking"]["identity_switches"], 1)
            self.assertEqual(output["person_tracking"]["fragmentations"], 1)
            self.assertEqual(output["person_tracking"]["reacquisition_id_changes"], 1)
            manifest.write_text(json.dumps({"matches": [entry, {**entry, "split": "train"}]}), encoding="utf-8")
            result = subprocess.run(command, capture_output=True, text=True)
            self.assertNotEqual(result.returncode, 0)
            self.assertIn("unique", result.stderr)
            manifest.write_text(json.dumps({"matches": [entry, {**entry, "match_id": "match-2",
                                                               "video_sha256": "A" * 64, "split": "train"}]}),
                                encoding="utf-8")
            result = subprocess.run(command, capture_output=True, text=True)
            self.assertNotEqual(result.returncode, 0)
            self.assertIn("video_sha256", result.stderr)

    def test_manifest_paths_cannot_escape_manifest_directory(self):
        reference, prediction = sample()
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            manifest_dir = root / "manifest"
            manifest_dir.mkdir()
            outside = root / "outside.json"
            outside.write_text(json.dumps(reference), encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "relative"):
                evaluator.resolve_input_path(manifest_dir, str(outside.resolve()))
            with self.assertRaisesRegex(ValueError, "outside"):
                evaluator.resolve_input_path(manifest_dir, "../outside.json")
            link = manifest_dir / "escape.json"
            link.symlink_to(outside)
            with self.assertRaisesRegex(ValueError, "outside"):
                evaluator.resolve_input_path(manifest_dir, "escape.json")
            (manifest_dir / "inside.json").write_text(json.dumps(prediction), encoding="utf-8")
            self.assertEqual(evaluator.resolve_input_path(manifest_dir, "inside.json"),
                             (manifest_dir / "inside.json").resolve())


if __name__ == "__main__":
    unittest.main()
