import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from experimental_motion_tracker import MotionTracker


def person(x, track=None):
    item = {"box": [x, 0.3, x + 0.04, 0.4]}
    if track is not None:
        item["trackletId"] = track
    return item


class MotionTrackerTests(unittest.TestCase):
    def test_preserves_ids_when_two_players_cross(self):
        tracker = MotionTracker(max_center_distance=0.08)
        first = tracker.update([person(.20), person(.76)])
        ids = {round((d["box"][0] + d["box"][2]) / 2, 2): d["trackletId"] for d in first}
        left_id, right_id = first[0]["trackletId"], first[1]["trackletId"]
        tracker.update([person(.30), person(.66)])
        tracker.update([person(.40), person(.56)])
        crossed = tracker.update([person(.50), person(.46)])
        by_x = sorted(crossed, key=lambda d: d["box"][0])
        self.assertEqual(by_x[0]["trackletId"], right_id)
        self.assertEqual(by_x[1]["trackletId"], left_id)

    def test_recovers_after_short_occlusion_using_motion(self):
        tracker = MotionTracker(max_age=2, max_center_distance=.06)
        first = tracker.update([person(.20)])[0]["trackletId"]
        tracker.update([person(.30)])
        tracker.update([])
        recovered = tracker.update([person(.50)])[0]
        self.assertEqual(recovered["trackletId"], first)

    def test_expires_stale_tracks_and_starts_new_identity(self):
        tracker = MotionTracker(max_age=1)
        first = tracker.update([person(.2)])[0]["trackletId"]
        tracker.update([])
        tracker.update([])
        later = tracker.update([person(.2)])[0]["trackletId"]
        self.assertNotEqual(first, later)

    def test_does_not_assign_one_track_to_two_detections(self):
        tracker = MotionTracker()
        tracker.update([person(.2)])
        results = tracker.update([person(.21), person(.22)])
        self.assertEqual(len({d["trackletId"] for d in results}), 2)

    def test_rejects_invalid_boxes_and_options(self):
        with self.assertRaisesRegex(ValueError, "normalized"):
            MotionTracker().update([{"box": [-.1, .1, .2, .3]}])
        with self.assertRaises(ValueError):
            MotionTracker(max_age=-1)


if __name__ == "__main__":
    unittest.main()
