import copy
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from synthetic_tracker_stress_test import (
    build_synthetic_prediction, run_scenario, run_sweep,
)


def sample_reference():
    frames = []
    for index in range(4):
        x = 20 + index * 2
        frames.append({
            "timestampSeconds": index * 0.2,
            "objects": [
                {"label": "person", "id": "player-a",
                 "boxPercent": {"xmin": x, "ymin": 30, "xmax": x + 8, "ymax": 55}},
                {"label": "person", "id": "player-b",
                 "boxPercent": {"xmin": 70 - index * 2, "ymin": 30,
                                "xmax": 78 - index * 2, "ymax": 55}},
            ],
        })
    return {"format": "soccer-performance-lab-ground-truth", "version": 1,
            "frames": frames}


class SyntheticTrackerStressTests(unittest.TestCase):
    def test_clean_boxes_score_perfectly_for_both_association_methods(self):
        reference = sample_reference()
        for tracker in ("greedy", "motion"):
            result = run_scenario(reference, tracker, 1, 0, 0, 0)
            self.assertEqual(result["detection"]["person"]["precision"], 1)
            self.assertEqual(result["detection"]["person"]["recall"], 1)
            self.assertEqual(result["person_tracking"]["idf1"], 1)
            self.assertEqual(result["person_tracking"]["identity_switches"], 0)

    def test_same_seed_and_settings_are_reproducible(self):
        reference = sample_reference()
        first = build_synthetic_prediction(reference, "motion", 17, .25, .004, .1)
        second = build_synthetic_prediction(reference, "motion", 17, .25, .004, .1)
        self.assertEqual(first, second)

    def test_perturbation_does_not_mutate_reference(self):
        reference = sample_reference()
        original = copy.deepcopy(reference)
        build_synthetic_prediction(reference, "greedy", 2, .2, .01, .1)
        self.assertEqual(reference, original)

    def test_false_positives_reduce_precision(self):
        reference = sample_reference()
        clean = run_scenario(reference, "greedy", 0, 0, 0, 0)
        noisy = run_scenario(reference, "greedy", 0, 0, 0, .5)
        self.assertLess(noisy["detection"]["person"]["precision"],
                        clean["detection"]["person"]["precision"])

    def test_sweep_keeps_synthetic_warning_and_both_trackers(self):
        report = run_sweep(sample_reference(), [0, 1])
        self.assertIn("not real-footage accuracy", report["warning"])
        self.assertEqual(len(report["results"]), 6)
        self.assertEqual({row["tracker"] for row in report["results"]},
                         {"greedy", "motion"})

    def test_rejects_invalid_perturbations(self):
        with self.assertRaisesRegex(ValueError, "between 0 and 1"):
            build_synthetic_prediction(sample_reference(), "greedy", miss_rate=1.2)
        with self.assertRaisesRegex(ValueError, "tracker_name"):
            build_synthetic_prediction(sample_reference(), "magic")


if __name__ == "__main__":
    unittest.main()
