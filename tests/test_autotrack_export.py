import csv
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import autotrack_export as ex  # noqa: E402


class StitchTests(unittest.TestCase):
    def test_joins_nearby_same_team_track_after_short_gap(self):
        tracks = {1: [(0, 10, 10), (5, 20, 10)], 2: [(6, 21, 10), (9, 25, 10)], 3: [(6, 60, 30), (8, 61, 30)]}
        root = ex.stitch_tracks(tracks, {1: "home", 2: "home", 3: "home"})
        self.assertEqual(root[2], root[1])
        self.assertNotEqual(root[3], root[1])

    def test_never_joins_different_teams_or_referees(self):
        tracks = {1: [(0, 10, 10), (5, 20, 10)], 2: [(5.5, 20.5, 10), (7, 22, 10)], 3: [(5.5, 20.5, 10)]}
        root = ex.stitch_tracks(tracks, {1: "home", 2: "away", 3: "ref"})
        self.assertEqual(len(set(root.values())), 3)

    def test_rejects_impossible_jump(self):
        tracks = {1: [(0, 10, 10), (5, 20, 10)], 2: [(5.5, 60, 10)]}
        root = ex.stitch_tracks(tracks, {1: "home", 2: "home"})
        self.assertNotEqual(root[1], root[2])


class BallTests(unittest.TestCase):
    def test_fills_only_short_gaps(self):
        ball = {0.0: (0, 0), 0.6: (6, 6), 5.0: (50, 50)}
        out = ex.fill_ball_gaps(ball, [0.0, 0.2, 0.4, 0.6, 2.0, 5.0])
        self.assertAlmostEqual(out[0.2][0], 2.0)
        self.assertAlmostEqual(out[0.4][1], 4.0)
        self.assertNotIn(2.0, out)


class CoordinateTests(unittest.TestCase):
    def test_home_always_attacks_toward_top(self):
        # right goal mouth when home attacks right -> top centre
        x, y = ex.to_app_coordinates(105, 34, True)
        self.assertAlmostEqual(x, 0.5)
        self.assertAlmostEqual(y, 0.0)
        # left goal mouth when home attacks left -> top centre
        x, y = ex.to_app_coordinates(0, 34, False)
        self.assertAlmostEqual(x, 0.5)
        self.assertAlmostEqual(y, 0.0)

    def test_rotation_preserves_handedness(self):
        # near touchline (bottom of screen) is on the attacking team's right when attacking right
        x, _ = ex.to_app_coordinates(52.5, 68, True)
        self.assertAlmostEqual(x, 1.0)
        x, _ = ex.to_app_coordinates(52.5, 0, False)
        self.assertAlmostEqual(x, 1.0)

    def test_infers_direction_from_goalkeeper_and_swaps_at_half_time(self):
        meta = {"g": {"team": "home", "role": "goalkeeper"}, "a": {"team": "away", "role": ""}}
        positions = [(1, "g", 5, 34), (1, "a", 60, 30), (3000, "g", 100, 34), (3000, "a", 40, 30)]
        self.assertEqual(ex.infer_home_attacks_right(positions, meta, half2_start=2800), {1: True, 2: False})

    def test_infers_direction_from_centroids_without_keepers(self):
        meta = {"h": {"team": "home"}, "a": {"team": "away"}}
        positions = [(1, "h", 70, 34), (1, "a", 30, 34)]
        self.assertEqual(ex.infer_home_attacks_right(positions, meta), {1: False, 2: True})


class RowTests(unittest.TestCase):
    def setUp(self):
        self.meta = {1: {"team": "home", "label": "H1", "role": "goalkeeper"}, 2: {"team": "away", "label": "A1", "role": ""},
                     3: {"team": "ref", "label": "Ref 1", "role": ""}}
        self.positions = [(t / 5, tid, 10 + tid * 20, 34) for t in range(0, 50) for tid in (1, 2, 3)]
        self.ball = {t / 5: (52.5, 34) for t in range(0, 50)}

    def test_matches_website_importer_contract(self):
        rows, stats = ex.build_tracking_rows(self.positions, self.ball, self.meta, interval=2.0,
                                             home_attacks_right={1: True, 2: False})
        self.assertEqual(rows[0][:5], ["timestamp", "player_id", "team", "x", "y"])
        body = rows[1:]
        self.assertTrue(all(r[2] in ("home", "away", "ball") for r in body))
        self.assertTrue(all(0 <= float(r[3]) <= 1 and 0 <= float(r[4]) <= 1 for r in body))
        self.assertEqual(sorted({r[0] for r in body}), [0.0, 2.0, 4.0, 6.0, 8.0])
        self.assertEqual(stats["player_rows"], 10)
        self.assertEqual(stats["ball_rows"], 5)
        self.assertEqual(stats["skipped_non_team"], 5)
        self.assertTrue(any(r[6] == "goalkeeper" for r in body))

    def test_one_position_per_player_label_per_timestamp(self):
        meta = dict(self.meta)
        meta[4] = {"team": "home", "label": "H1", "role": ""}
        positions = self.positions + [(0.0, 4, 50, 50)]
        rows, _ = ex.build_tracking_rows(positions, {}, meta, interval=0, home_attacks_right={1: True, 2: False})
        at0 = [r for r in rows[1:] if r[0] == 0.0 and r[1] == "H1"]
        self.assertEqual(len(at0), 1)

    def test_csv_round_trip(self):
        rows, _ = ex.build_tracking_rows(self.positions, self.ball, self.meta, interval=2.0,
                                         home_attacks_right={1: True, 2: False})
        with tempfile.TemporaryDirectory() as d:
            path = Path(d) / "t.csv"
            ex.write_csv(rows, path)
            with open(path, newline="", encoding="utf-8") as fh:
                back = list(csv.reader(fh))
        self.assertEqual(len(back), len(rows))
        self.assertEqual(back[0], ex.CSV_HEADER)


class LabelTests(unittest.TestCase):
    def test_labels_by_time_seen_and_drops_short_tracks(self):
        pts = {7: [0] * 50, 8: [0] * 20, 9: [0] * 2, 10: [0] * 30}
        meta = ex.label_tracks(pts, {7: "home", 8: "home", 9: "home", 10: "ref"}, {8: "goalkeeper"}, min_points=5)
        self.assertEqual(meta[7]["label"], "H1")
        self.assertEqual(meta[8]["label"], "H2")
        self.assertEqual(meta[8]["role"], "goalkeeper")
        self.assertEqual(meta[10]["label"], "Ref 1")
        self.assertNotIn(9, meta)


if __name__ == "__main__":
    unittest.main()
