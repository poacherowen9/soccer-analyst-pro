import csv
import json
import random
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import evaluate_autotrack_positions as ev  # noqa: E402


class HungarianTests(unittest.TestCase):
    def test_finds_optimal_assignment(self):
        cost = [[4, 1, 3], [2, 0, 5], [3, 2, 2]]
        pairs = dict(ev.hungarian(cost))
        self.assertEqual(sum(cost[i][j] for i, j in pairs.items()), 5)

    def test_rectangular(self):
        self.assertEqual(sorted(ev.hungarian([[1, 9], [9, 1], [5, 5]]))[:2], [(0, 0), (1, 1)])
        self.assertEqual(len(ev.hungarian([[1, 2, 3]])), 1)


def synthetic(n_frames=50, noise=0.5, drop_every=0, swap_team=False, seed=1):
    rnd = random.Random(seed)
    ref, pred, ref_ball, pred_ball = {}, {}, {}, {}
    starts = [(rnd.uniform(5, 100), rnd.uniform(5, 63)) for _ in range(22)]
    for k in range(n_frames):
        t = round(k * 0.2, 2)
        ref[t] = [(f"P{i}", "red" if i < 11 else "blue", x + k * .1, y) for i, (x, y) in enumerate(starts)]
        ref_ball[t] = (50 + k * .2, 30)
        if drop_every and k % drop_every == 0:
            continue
        pred[t] = [(f"T{i}", ("away" if i < 11 else "home") if swap_team else ("home" if i < 11 else "away"),
                    x + k * .1 + rnd.gauss(0, noise), y + rnd.gauss(0, noise)) for i, (x, y) in enumerate(starts)]
        pred_ball[t] = (50 + k * .2 + 1, 30)
    return ref, ref_ball, pred, pred_ball


class EvaluateTests(unittest.TestCase):
    def test_perfect_alignment_scores(self):
        r, rb, p, pb = synthetic(noise=0.3)
        rep = ev.evaluate(r, rb, p, pb)
        self.assertEqual(rep["coverage"], 1.0)
        self.assertGreater(rep["recall@2m"], 0.99)
        self.assertLess(rep["position_error_m"]["median"], 0.6)
        self.assertEqual(rep["team_accuracy"], 1.0)
        self.assertEqual(rep["identity"]["id_switches"], 0)
        self.assertAlmostEqual(rep["ball"]["median_error_m"], 1.0, places=3)

    def test_team_label_mapping_is_learned_not_assumed(self):
        r, rb, p, pb = synthetic(swap_team=True)
        rep = ev.evaluate(r, rb, p, pb)
        self.assertEqual(rep["team_accuracy"], 1.0)
        self.assertEqual(rep["team_mapping"], {"home": "blue", "away": "red"})

    def test_missing_frames_reduce_coverage_and_recall(self):
        r, rb, p, pb = synthetic(drop_every=2)
        rep = ev.evaluate(r, rb, p, pb)
        self.assertAlmostEqual(rep["coverage"], 0.5, places=2)
        self.assertAlmostEqual(rep["recall@2m"], 0.5, delta=0.02)
        self.assertGreater(rep["recall@2m_in_mapped_frames"], 0.98)

    def test_large_errors_are_not_counted_as_correct(self):
        r, rb, p, pb = synthetic(noise=6.0)
        rep = ev.evaluate(r, rb, p, pb)
        self.assertLess(rep["recall@2m"], 0.3)

    def test_id_switch_detected(self):
        ref = {0.0: [("A", "r", 10, 10), ("B", "r", 30, 10)], 0.2: [("A", "r", 10, 10), ("B", "r", 30, 10)]}
        pred = {0.0: [("1", "home", 10, 10), ("2", "home", 30, 10)], 0.2: [("2", "home", 10, 10), ("1", "home", 30, 10)]}
        rep = ev.evaluate(ref, {}, pred, {})
        self.assertEqual(rep["identity"]["id_switches"], 2)
        self.assertEqual(rep["identity"]["mean_purity"], 0.5)

    def test_centre_origin_and_auto_orientation(self):
        r, rb, p, pb = synthetic(noise=0.3)
        mirrored = {t: [(pid, tm, 52.5 - x, y - 34.0) for pid, tm, x, y in rows] for t, rows in r.items()}
        mball = {t: (52.5 - x, y - 34.0) for t, (x, y) in rb.items()}
        rep = ev.best_orientation(mirrored, mball, p, pb, centre_origin=True)
        self.assertEqual(rep["reference_orientation"]["flip_x"], True)
        self.assertEqual(rep["reference_orientation"]["flip_y"], False)
        self.assertGreater(rep["recall@2m"], 0.99)

    def test_cli_round_trip(self):
        r, rb, p, pb = synthetic(n_frames=10)
        with tempfile.TemporaryDirectory() as d:
            truth = Path(d) / "truth.csv"
            with open(truth, "w", newline="") as fh:
                w = csv.writer(fh)
                w.writerow(["timestamp", "player_id", "team", "x", "y"])
                for t, rows in r.items():
                    for pid, team, x, y in rows:
                        w.writerow([t, pid, team, x, y])
                for t, (x, y) in rb.items():
                    w.writerow([t, "ball", "ball", x, y])
            raw = {"tracks": {f"T{i}": {"team": "home" if i < 11 else "away"} for i in range(22)},
                   "positions": [[t, pid, x, y] for t, rows in p.items() for pid, _, x, y in rows],
                   "ball": [[t, x, y] for t, (x, y) in pb.items()]}
            pred = Path(d) / "pred.json"
            pred.write_text(json.dumps(raw))
            out = Path(d) / "rep.json"
            rep = ev.main(["--pred", str(pred), "--truth", str(truth), "--out", str(out)])
            self.assertTrue(out.exists())
            self.assertEqual(rep["coverage"], 1.0)


if __name__ == "__main__":
    unittest.main()
