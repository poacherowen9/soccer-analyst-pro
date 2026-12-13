import importlib.util
from pathlib import Path


MODULE_PATH = Path(__file__).parents[1] / "scripts" / "run_local_detection_baseline.py"
SPEC = importlib.util.spec_from_file_location("local_detection", MODULE_PATH)
MODULE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MODULE)


def test_iou_identical_boxes_is_one():
    assert MODULE.box_iou([0, 0, 1, 1], [0, 0, 1, 1]) == 1.0


def test_iou_disjoint_boxes_is_zero():
    assert MODULE.box_iou([0, 0, 0.2, 0.2], [0.8, 0.8, 1, 1]) == 0.0


def test_tracker_keeps_identity_for_overlapping_detection():
    first, tracks, next_id = MODULE.associate_tracks(
        [{"box": [0.1, 0.1, 0.2, 0.4]}], {}, 1
    )
    original_id = first[0]["trackletId"]
    second, _, next_id = MODULE.associate_tracks(
        [{"box": [0.105, 0.1, 0.205, 0.4]}], tracks, next_id
    )
    assert second[0]["trackletId"] == original_id
    assert next_id == 2


def test_tracker_assigns_unique_ids_to_new_players():
    detections, tracks, next_id = MODULE.associate_tracks(
        [{"box": [0.1, 0.1, 0.2, 0.4]}, {"box": [0.7, 0.1, 0.8, 0.4]}],
        {}, 1
    )
    ids = [item["trackletId"] for item in detections]
    assert len(set(ids)) == 2
    assert len(tracks) == 2
    assert next_id == 3
