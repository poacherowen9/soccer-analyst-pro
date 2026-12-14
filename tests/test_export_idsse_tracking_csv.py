import csv
import sys
import tempfile
import unittest
from datetime import timedelta
from pathlib import Path
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from export_idsse_tracking_csv import (
    frame_to_rows, pitch_to_app_coordinates, export_dataset,
    kloppy_sampling_ratio,
)


class FakePlayer:
    def __init__(self, player_id, team, jersey_no):
        self.player_id = player_id
        self.team = team
        self.jersey_no = jersey_no

    def __hash__(self):
        return hash(self.player_id)


class FakeTime:
    def __init__(self, seconds):
        self.seconds = seconds

    def __sub__(self, other):
        return timedelta(seconds=self.seconds - other.seconds)


class IdsseTrackingExportTests(unittest.TestCase):
    def setUp(self):
        self.dimensions = SimpleNamespace(
            x_dim=SimpleNamespace(min=-52.5, max=52.5),
            y_dim=SimpleNamespace(min=-34.0, max=34.0),
        )
        self.start = FakeTime(0)

    def test_converts_target_fps_to_kloppy_fraction_of_source_rate(self):
        self.assertEqual(kloppy_sampling_ratio(5), 0.2)
        self.assertEqual(kloppy_sampling_ratio(25), 1.0)
        self.assertEqual(kloppy_sampling_ratio(1), 0.04)
        with self.assertRaisesRegex(ValueError, "cannot exceed"):
            kloppy_sampling_ratio(30)
        with self.assertRaisesRegex(ValueError, "positive"):
            kloppy_sampling_ratio(0)

    def test_maps_metric_pitch_axes_to_portrait_normalized_coordinates(self):
        self.assertEqual(pitch_to_app_coordinates(-52.5, -34, self.dimensions), (0.0, 0.0))
        self.assertEqual(pitch_to_app_coordinates(52.5, 34, self.dimensions), (1.0, 1.0))
        self.assertEqual(pitch_to_app_coordinates(0, 0, self.dimensions), (0.5, 0.5))

    def test_rejects_nonfinite_or_out_of_pitch_coordinates(self):
        self.assertIsNone(pitch_to_app_coordinates(float("nan"), 2, self.dimensions))
        self.assertIsNone(pitch_to_app_coordinates(53, 2, self.dimensions))
        with self.assertRaisesRegex(ValueError, "positive"):
            pitch_to_app_coordinates(1, 1, SimpleNamespace(
                x_dim=SimpleNamespace(min=1, max=1),
                y_dim=SimpleNamespace(min=0, max=68),
            ))

    def test_exports_both_teams_and_ball_without_unverified_possession(self):
        home = SimpleNamespace(ground=SimpleNamespace(value="home"))
        away = SimpleNamespace(ground=SimpleNamespace(value="away"))
        p1 = FakePlayer("home-9", home, 9)
        p2 = FakePlayer("away-4", away, 4)
        frame = SimpleNamespace(
            time=FakeTime(12.5),
            ball_state=SimpleNamespace(value="alive"),
            ball_owning_team=home,
            players_data={
                p1: SimpleNamespace(coordinates=SimpleNamespace(x=0, y=-17)),
                p2: SimpleNamespace(coordinates=SimpleNamespace(x=0, y=17)),
            },
            ball_coordinates=SimpleNamespace(x=0, y=0),
        )
        rows = frame_to_rows(frame, self.dimensions, self.start)
        self.assertEqual(len(rows), 3)
        self.assertEqual(rows[0]["team"], "home")
        self.assertEqual(rows[0]["player_id"], "home-9")
        self.assertEqual(rows[0]["jersey"], "9")
        self.assertEqual(rows[0]["possession_team"], "")
        self.assertEqual((rows[0]["x"], rows[0]["y"]), (0.25, 0.5))
        self.assertEqual(rows[1]["team"], "away")
        self.assertEqual(rows[1]["possession_team"], "")
        self.assertEqual(rows[2]["player_id"], "ball")
        self.assertEqual(rows[2]["team"], "ball")
        self.assertEqual(rows[2]["role"], "ball")
        self.assertEqual(rows[2]["possession_team"], "")

    def test_does_not_invent_possession_when_ball_is_dead(self):
        home = SimpleNamespace(ground="home")
        player = FakePlayer("p1", home, 1)
        frame = SimpleNamespace(
            time=FakeTime(1),
            ball_state=SimpleNamespace(value="dead"),
            ball_owning_team=home,
            players_data={player: SimpleNamespace(coordinates=SimpleNamespace(x=0, y=0))},
            ball_coordinates=SimpleNamespace(x=0, y=0),
        )
        rows = frame_to_rows(frame, self.dimensions, self.start)
        self.assertTrue(rows)
        self.assertTrue(all(row["possession_team"] == "" for row in rows))

    def test_exports_csv_and_provenance_sidecar_with_time_filter(self):
        home = SimpleNamespace(name="Home FC", ground="home", players=[])
        away = SimpleNamespace(name="Away FC", ground="away", players=[])
        player = FakePlayer("p1", home, 7)
        def make_frame(seconds):
            return SimpleNamespace(
                time=FakeTime(seconds),
                ball_state=SimpleNamespace(value="alive"),
                ball_owning_team=home,
                players_data={player: SimpleNamespace(
                    coordinates=SimpleNamespace(x=-10, y=-10)
                )},
                ball_coordinates=SimpleNamespace(x=-9, y=-9),
            )
        period = SimpleNamespace(start_time=self.start)
        dataset = SimpleNamespace(
            frames=[make_frame(0), make_frame(1), make_frame(2)],
            metadata=SimpleNamespace(
                periods=[period],
                pitch_dimensions=self.dimensions,
                frame_rate=25,
                teams=[home, away],
                game_id="TEST-MATCH",
            ),
        )
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory) / "tracking.csv"
            sidecar = export_dataset(
                dataset, output, start_seconds=1, end_seconds=2,
                match_id="IDSSE-TEST", target_fps=5
            )
            with output.open(newline="", encoding="utf-8") as source:
                rows = list(csv.DictReader(source))
            self.assertEqual(len(rows), 2)
            self.assertEqual(rows[0]["timestamp"], "1.000")
            self.assertEqual(sidecar["match_id"], "IDSSE-TEST")
            self.assertEqual(sidecar["provider_game_id"], "TEST-MATCH")
            self.assertEqual(sidecar["sample_rate_hz"], 5)
            self.assertEqual(sidecar["license"], "CC BY 4.0")
            self.assertIn("Not exported", sidecar["possession"])
            self.assertTrue(output.with_suffix(".csv.metadata.json").is_file())

    def test_requires_at_least_one_player_row(self):
        dataset = SimpleNamespace(
            frames=[],
            metadata=SimpleNamespace(
                periods=[SimpleNamespace(start_time=self.start)],
                pitch_dimensions=self.dimensions,
                frame_rate=25,
                teams=[],
                game_id="EMPTY",
            ),
        )
        with tempfile.TemporaryDirectory() as directory:
            with self.assertRaisesRegex(RuntimeError, "No player rows"):
                export_dataset(dataset, Path(directory) / "empty.csv")


if __name__ == "__main__":
    unittest.main()
