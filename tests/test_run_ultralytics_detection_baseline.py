import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from run_ultralytics_detection_baseline import normalized_label, yolo_result_detections


class TensorLike:
    def __init__(self, values):
        self.values = values

    def cpu(self):
        return self

    def tolist(self):
        return self.values


class FakeBoxes:
    def __init__(self, xyxy, classes, scores, ids=None):
        self.xyxy = TensorLike(xyxy)
        self.cls = TensorLike(classes)
        self.conf = TensorLike(scores)
        self.id = TensorLike(ids) if ids is not None else None


class FakeResult:
    def __init__(self, boxes):
        self.boxes = boxes


class UltralyticsAdapterTests(unittest.TestCase):
    def test_normalizes_common_soccer_class_names(self):
        self.assertEqual(normalized_label("player"), "person")
        self.assertEqual(normalized_label("goalkeeper"), "person")
        self.assertEqual(normalized_label("sports_ball"), "sports ball")
        self.assertEqual(normalized_label("soccer ball"), "sports ball")
        self.assertIsNone(normalized_label("grass"))

    def test_converts_yolo_boxes_to_percent_and_separates_ball(self):
        result = FakeResult(FakeBoxes(
            [[10, 5, 30, 45], [50, 10, 60, 20], [0, 0, 5, 5]],
            [0, 1, 2],
            [0.9, 0.8, 0.99],
        ))
        people, other = yolo_result_detections(
            result, {0: "player", 1: "sports ball", 2: "grass"},
            width=100, height=50, confidence_threshold=0.25,
        )
        self.assertEqual(len(people), 1)
        self.assertEqual(people[0]["box"], [0.1, 0.1, 0.3, 0.9])
        self.assertEqual(people[0]["boxPercent"], {
            "xmin": 10, "ymin": 10, "xmax": 30, "ymax": 90,
        })
        self.assertEqual(len(other), 1)
        self.assertEqual(other[0]["label"], "sports ball")

    def test_preserves_bytetrack_ids_for_person_detections_only(self):
        result = FakeResult(FakeBoxes(
            [[10, 5, 30, 45], [50, 10, 60, 20]],
            [0, 1], [0.9, 0.8], [17, 17],
        ))
        people, other = yolo_result_detections(
            result, {0: "player", 1: "sports ball"}, 100, 50, 0.25,
        )
        self.assertEqual(people[0]["trackletId"], "bytetrack-17")
        self.assertNotIn("trackletId", other[0])

    def test_skips_low_confidence_and_unmapped_classes(self):
        result = FakeResult(FakeBoxes(
            [[10, 10, 20, 20], [30, 10, 40, 20]],
            [0, 1], [0.1, 0.9],
        ))
        people, other = yolo_result_detections(
            result, ["player", "grass"], 100, 100, 0.25,
        )
        self.assertEqual(people, [])
        self.assertEqual(other, [])


if __name__ == "__main__":
    unittest.main()
