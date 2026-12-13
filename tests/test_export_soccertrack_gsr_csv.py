import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from export_soccertrack_gsr_csv import (
    image_id_to_frame_index, pitch_to_app_coordinates, annotation_to_tracking_row,
)


class SoccerTrackGsrCsvTests(unittest.TestCase):
    def test_detects_legacy_array_after_leading_whitespace(self):
        from export_soccertrack_gsr_csv import _is_legacy_array
        import tempfile
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "legacy.json"
            path.write_text("  \n [\n]", encoding="utf-8")
            self.assertTrue(_is_legacy_array(path))

    def test_actual_string_image_ids_use_trailing_one_based_frame(self):
        self.assertEqual(image_id_to_frame_index("3000001"), 0)
        self.assertEqual(image_id_to_frame_index("3000006"), 5)

    def test_legacy_numeric_image_ids_are_zero_based(self):
        self.assertEqual(image_id_to_frame_index(0), 0)
        self.assertEqual(image_id_to_frame_index(5), 5)

    def test_pitch_coordinates_map_to_portrait_website_pitch(self):
        self.assertEqual(pitch_to_app_coordinates(0, 0), (50.0, 50.0))
        self.assertEqual(pitch_to_app_coordinates(-52.5, -34), (0.0, 0.0))
        self.assertEqual(pitch_to_app_coordinates(52.5, 34), (100.0, 100.0))

    def test_exports_player_with_team_and_jersey(self):
        annotation = {
            "image_id": "3000001", "track_id": 9, "category_id": 1,
            "attributes": {"role": "player", "player_id": "player-9",
                           "team_side": "left", "jersey": "9"},
            "bbox_pitch": {"x_bottom_middle": 0, "y_bottom_middle": 0},
        }
        row = annotation_to_tracking_row(annotation, {1: "person"})
        self.assertEqual(row["team"], "home")
        self.assertEqual(row["player_id"], "player-9")
        self.assertEqual(row["jersey"], "9")
        self.assertEqual((row["x"], row["y"]), (50.0, 50.0))

    def test_can_swap_left_and_right_team_labels(self):
        annotation = {
            "image_id": "3000001", "track_id": 9, "category_id": 1,
            "attributes": {"role": "player", "player_id": "player-9",
                           "team_side": "left", "jersey": "9"},
            "bbox_pitch": {"x_bottom_middle": 0, "y_bottom_middle": 0},
        }
        row = annotation_to_tracking_row(annotation, {1: "person"}, left_team="away")
        self.assertEqual(row["team"], "away")

    def test_supports_legacy_flat_annotation_records(self):
        annotation = {
            "image_id": 0, "track_id": 2, "player_id": "legacy-2",
            "role": "goalkeeper", "jersey_number": 1, "team_side": "right",
            "bbox_pitch": {"x_bottom_middle": 0, "y_bottom_middle": 0},
        }
        row = annotation_to_tracking_row(annotation, {})
        self.assertEqual(row["team"], "away")
        self.assertEqual(row["role"], "goalkeeper")
        self.assertEqual(row["jersey"], "1")

    def test_excludes_exact_max_seconds_boundary(self):
        annotation = {
            "image_id": "3000751", "track_id": 2, "category_id": 1,
            "attributes": {"role": "player", "team_side": "left"},
            "bbox_pitch": {"x_bottom_middle": 0, "y_bottom_middle": 0},
        }
        self.assertIsNone(annotation_to_tracking_row(
            annotation, {1: "person"}, max_seconds=30.0
        ))

    def test_missing_player_id_uses_stable_jersey_or_track_fallback_not_annotation_id(self):
        base = {
            "image_id": "3000001", "id": 991, "category_id": 1,
            "attributes": {"role": "player", "team_side": "left", "jersey": "8"},
            "bbox_pitch": {"x_bottom_middle": 0, "y_bottom_middle": 0},
        }
        jersey_row = annotation_to_tracking_row(base, {1: "person"})
        self.assertEqual(jersey_row["player_id"], "left-jersey-8")
        without_identity = {**base, "attributes": {"role": "player", "team_side": "left"}}
        self.assertIsNone(annotation_to_tracking_row(without_identity, {1: "person"}))
        with_track_id = {**without_identity, "track_id": 44}
        self.assertEqual(
            annotation_to_tracking_row(with_track_id, {1: "person"})["player_id"],
            "track-44",
        )

    def test_actual_released_coco_schema_uses_attributes_team(self):
        annotation = {
            "id": "300000001", "image_id": "3000001", "track_id": 1,
            "supercategory": "object", "category_id": 1,
            "attributes": {"role": "player", "jersey": "12",
                           "team": "left", "player_id": 170959},
            "bbox_pitch": {"x_bottom_middle": -23.0999,
                           "y_bottom_middle": -21.76},
        }
        row = annotation_to_tracking_row(annotation, {1: "person"})
        self.assertIsNotNone(row)
        self.assertEqual(row["team"], "home")
        self.assertEqual(row["player_id"], "170959")
        self.assertEqual(row["jersey"], "12")

    def test_legacy_flat_schema_uses_top_level_pitch_foot_point(self):
        annotation = {
            "image_id": 0, "track_id": 2, "player_id": "legacy-2",
            "role": "player", "jersey_number": 8, "team_side": "left",
            "x": 10.0, "y": -5.0, "bbox_pitch": [9.0, -6.0, 2.0, 2.0],
        }
        row = annotation_to_tracking_row(annotation, {})
        self.assertEqual(row["team"], "home")
        self.assertEqual(row["player_id"], "legacy-2")
        self.assertEqual(row["x"], round((-5.0 + 34.0) / 68.0 * 100, 4))
        self.assertEqual(row["y"], round((10.0 + 52.5) / 105.0 * 100, 4))

    def test_exports_ball_as_special_tracking_row(self):
        annotation = {
            "image_id": "3000001", "category_id": 3,
            "attributes": {}, "bbox_pitch": {
                "x_bottom_middle": 10, "y_bottom_middle": 5,
            },
        }
        row = annotation_to_tracking_row(annotation, {3: "ball"})
        self.assertEqual(row["player_id"], "ball")
        self.assertEqual(row["team"], "ball")

    def test_skips_referee_unknown_team_out_of_bounds_and_unsampled_frames(self):
        base = {
            "image_id": "3000001", "track_id": 1, "category_id": 1,
            "attributes": {"role": "player", "team_side": "left"},
            "bbox_pitch": {"x_bottom_middle": 0, "y_bottom_middle": 0},
        }
        referee = {**base, "attributes": {"role": "referee", "team_side": None}}
        unknown = {**base, "attributes": {"role": "player", "team_side": "unknown"}}
        outside = {**base, "bbox_pitch": {"x_bottom_middle": 60, "y_bottom_middle": 0}}
        unsampled = {**base, "image_id": "3000002"}
        for annotation in (referee, unknown, outside, unsampled):
            self.assertIsNone(annotation_to_tracking_row(annotation, {1: "person"}))


if __name__ == "__main__":
    unittest.main()
