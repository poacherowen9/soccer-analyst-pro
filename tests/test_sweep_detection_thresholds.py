import copy
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import sweep_detection_thresholds as sweep_module


def person(identity, x=10):
    return {"label": "person", "id": identity,
            "boxPercent": {"xmin": x, "ymin": 10, "xmax": x + 10, "ymax": 30}}


def detection(track, x=10, confidence=0.9):
    return {"label": "person", "trackletId": track,
            "boxPercent": {"xmin": x, "ymin": 10, "xmax": x + 10, "ymax": 30},
            "confidence": confidence}


def fixture():
    reference = {"frames": [
        {"timestampSeconds": 0, "objects": [person("a")]},
        {"timestampSeconds": 1, "objects": [person("a")]},
    ]}
    prediction = {"format": "soccer-performance-lab-frame-detections", "version": 1,
                  "frames": [
                      {"timestampSeconds": 0, "detections": [detection("T1"), detection("FP", 60, .2)]},
                      {"timestampSeconds": 1, "detections": [detection("T1", confidence=.8)]},
                  ]}
    return reference, prediction


class DetectionThresholdSweepTests(unittest.TestCase):
    def test_threshold_removes_low_confidence_false_positive(self):
        reference, prediction = fixture()
        result = sweep_module.sweep(reference, prediction, [.1, .5])
        low, high = result["thresholds"]
        self.assertEqual(low["person"]["fp"], 1)
        self.assertEqual(low["person"]["precision"], 2 / 3)
        self.assertEqual(high["person"]["fp"], 0)
        self.assertEqual(high["person"]["precision"], 1)
        self.assertEqual(high["person"]["recall"], 1)

    def test_threshold_can_remove_true_positive_and_change_recall(self):
        reference, prediction = fixture()
        result = sweep_module.sweep(reference, prediction, [.85])
        row = result["thresholds"][0]
        self.assertEqual(row["person"]["tp"], 1)
        self.assertEqual(row["person"]["fn"], 1)
        self.assertEqual(row["person"]["recall"], .5)

    def test_input_confidence_must_be_valid(self):
        reference, prediction = fixture()
        bad = copy.deepcopy(prediction)
        bad["frames"][0]["detections"][0]["confidence"] = 1.5
        with self.assertRaisesRegex(ValueError, "between 0 and 1"):
            sweep_module.sweep(reference, bad, [.5])
        bad["frames"][0]["detections"][0]["confidence"] = float("nan")
        with self.assertRaisesRegex(ValueError, "finite numeric"):
            sweep_module.sweep(reference, bad, [.5])

    def test_thresholds_must_be_unique_and_in_range(self):
        reference, prediction = fixture()
        with self.assertRaisesRegex(ValueError, "unique"):
            sweep_module.sweep(reference, prediction, [.5, .5])
        with self.assertRaisesRegex(ValueError, "from 0 to 1"):
            sweep_module.sweep(reference, prediction, [1.1])

    def test_f1_handles_missing_and_zero_metrics(self):
        self.assertIsNone(sweep_module.f1(None, 1))
        self.assertIsNone(sweep_module.f1(0, 0))
        self.assertEqual(sweep_module.f1(.5, 1), 2 / 3)


if __name__ == "__main__":
    unittest.main()
