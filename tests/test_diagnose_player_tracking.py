import copy
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import diagnose_player_tracking as diagnostic


def person(identity, x=10):
    return {"label": "person", "id": identity,
            "boxPercent": {"xmin": x, "ymin": 10, "xmax": x + 10, "ymax": 30}}


def detection(track, x=10):
    return {"label": "person", "trackletId": track,
            "boxPercent": {"xmin": x, "ymin": 10, "xmax": x + 10, "ymax": 30}}


def fixture():
    reference = {"frames": [
        {"timestampSeconds": 0, "objects": [person("A")]},
        {"timestampSeconds": 1, "objects": [person("A")]},
        {"timestampSeconds": 2, "objects": [person("A")]},
        {"timestampSeconds": 3, "objects": [person("B", 60)]},
    ]}
    prediction = {"format": "soccer-performance-lab-frame-detections", "version": 1,
                  "frames": [
                      {"timestampSeconds": 0, "detections": [detection("T1")]},
                      {"timestampSeconds": 1, "detections": []},
                      {"timestampSeconds": 2, "detections": [detection("T2")]},
                      {"timestampSeconds": 3, "detections": [detection("TB", 60)]},
                  ]}
    return reference, prediction


class PlayerTrackingDiagnosticTests(unittest.TestCase):
    def test_per_player_recall_switches_and_fragmentation(self):
        reference, prediction = fixture()
        result = diagnostic.diagnose(reference, prediction)
        self.assertEqual(result["player_count"], 2)
        player = result["players"][0]
        self.assertEqual(player["reference_player_id"], "A")
        self.assertAlmostEqual(player["detection_recall"], 2 / 3)
        self.assertEqual(player["identity_switches"], 0)
        self.assertEqual(player["fragmentations"], 1)
        self.assertEqual(player["unique_tracklet_ids"], 2)
        self.assertEqual(player["dominant_tracklet_purity"], .5)

    def test_missing_tracklet_id_reduces_coverage(self):
        reference, prediction = fixture()
        prediction["frames"][0]["detections"][0]["trackletId"] = None
        player = diagnostic.diagnose(reference, prediction)["players"][0]
        self.assertEqual(player["tracklet_id_coverage"], .5)
        self.assertEqual(player["unique_tracklet_ids"], 1)

    def test_failed_inference_frame_resets_tracking_continuity(self):
        reference, prediction = fixture()
        prediction["frames"][1]["detectionError"] = "test failure"
        result = diagnostic.diagnose(reference, prediction)
        player = result["players"][0]
        self.assertEqual(player["reference_observations"], 3)
        self.assertEqual(player["evaluated_reference_observations"], 2)
        self.assertEqual(player["detection_recall"], 1)
        self.assertEqual(player["fragmentations"], 0)

    def test_adjacent_tracklet_change_counts_as_identity_switch(self):
        reference, prediction = fixture()
        prediction["frames"][1]["detections"] = [detection("T2")]
        prediction["frames"][2]["detections"] = [detection("T2")]
        player = diagnostic.diagnose(reference, prediction)["players"][0]
        self.assertEqual(player["identity_switches"], 1)
        self.assertEqual(player["fragmentations"], 0)

    def test_player_absent_from_reference_is_not_counted_as_tracking_gap(self):
        reference = {"frames": [
            {"timestampSeconds": 0, "objects": [person("A")]},
            {"timestampSeconds": 1, "objects": []},
            {"timestampSeconds": 2, "objects": [person("A")]},
        ]}
        prediction = {"format": "soccer-performance-lab-frame-detections", "version": 1,
                      "frames": [
                          {"timestampSeconds": 0, "detections": [detection("T1")]},
                          {"timestampSeconds": 1, "detections": []},
                          {"timestampSeconds": 2, "detections": [detection("T1")]},
                      ]}
        player = diagnostic.diagnose(reference, prediction)["players"][0]
        self.assertEqual(player["detection_recall"], 1)
        self.assertEqual(player["fragmentations"], 0)
        self.assertEqual(player["identity_switches"], 0)

    def test_rejects_mismatched_timestamps_and_invalid_iou(self):
        reference, prediction = fixture()
        bad = copy.deepcopy(prediction)
        bad["frames"][0]["timestampSeconds"] = .25
        with self.assertRaisesRegex(ValueError, "same ordered"):
            diagnostic.diagnose(reference, bad)
        with self.assertRaisesRegex(ValueError, "IoU"):
            diagnostic.diagnose(reference, prediction, 0)


if __name__ == "__main__":
    unittest.main()
