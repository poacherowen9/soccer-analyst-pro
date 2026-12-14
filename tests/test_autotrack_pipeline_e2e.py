"""End-to-end run of scripts/autotrack_video.py on a short synthetic panning clip.

The detector and ByteTrack are replaced by small stand-ins (the real ones need a GPU and extra
downloads); everything else (automatic calibration, camera following, team split, stitching,
CSV export, debug video) runs for real. Skipped without numpy/OpenCV/scipy/scikit-learn.
"""

import csv
import json
import sys
import tempfile
import types
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
sys.path.insert(0, str(Path(__file__).resolve().parent))

try:
    import cv2
    import numpy as np
    import scipy  # noqa: F401
    import sklearn  # noqa: F401
    DEPS = True
except ImportError:
    DEPS = False


class _Detections:
    def __init__(self, xyxy, confidence, class_id, tracker_id=None):
        self.xyxy, self.confidence, self.class_id, self.tracker_id = xyxy, confidence, class_id, tracker_id

    def __len__(self):
        return len(self.xyxy)


class _NearestTracker:
    def __init__(self, **_):
        self.prev, self.n = {}, 0

    def update_with_detections(self, d):
        ids, new = [], {}
        for b in d.xyxy:
            c = np.array([(b[0] + b[2]) / 2, b[3]])
            best, bd = None, 40
            for tid, pc in self.prev.items():
                dist = np.linalg.norm(pc - c)
                if dist < bd and tid not in new:
                    best, bd = tid, dist
            if best is None:
                self.n += 1
                best = self.n
            new[best] = c
            ids.append(best)
        self.prev = new
        return _Detections(d.xyxy, d.confidence, d.class_id, np.array(ids))


@unittest.skipUnless(DEPS, "numpy, opencv, scipy and scikit-learn are required")
class AutotrackPipelineEndToEndTests(unittest.TestCase):
    def test_synthetic_clip_produces_accurate_importable_csv(self):
        import auto_pitch_calibration as A
        from test_auto_pitch_calibration import FH, FW
        rng = np.random.default_rng(0)
        truth = [(rng.uniform(10, 95), rng.uniform(5, 63), "h" if i < 11 else "a") for i in range(22)] + [(52, 30, "r")]
        kit = {"h": (40, 40, 210), "a": (230, 230, 230), "r": (20, 20, 20)}
        boxes = []
        with tempfile.TemporaryDirectory() as d:
            video = str(Path(d) / "clip.mp4")
            vw = cv2.VideoWriter(video, cv2.VideoWriter_fourcc(*"mp4v"), 10, (FW, FH))
            for fi in range(36):  # tracks shorter than 3 s are dropped by design
                Hw = A.camera_h(52.5, 30, 18, -10 + fi * 0.4, 17, 45, FW, FH)
                Hi = np.linalg.inv(Hw)
                ys, xs = np.mgrid[0:FH, 0:FW]
                P = np.stack([xs, ys, np.ones_like(xs)], -1).reshape(-1, 3).astype(float) @ Hi.T
                z = P[:, 2]
                X, Y = P[:, 0] / z, P[:, 1] / z
                ground = (z > 0) & (X > -10) & (X < 115) & (Y > -10) & (Y < 78)
                img = np.full((FH * FW, 3), 90, np.uint8)
                stripe = (np.floor(np.where(ground, X, 0) / 5.25) % 2) == 0
                g = np.where(stripe[:, None], (48, 140, 62), (40, 120, 52)).astype(np.uint8)
                img[ground] = g[ground]
                img = img.reshape(FH, FW, 3)
                img[A.render(Hw, FW, FH, thick=3) > 0] = (235, 240, 240)
                bx = []
                for x, y, k in truth:
                    p = Hw @ np.array([x, y, 1.0])
                    u, v = p[:2] / p[2]
                    q = Hw @ np.array([x + 1, y, 1.0])
                    h = 2.2 * np.linalg.norm(q[:2] / q[2] - [u, v])
                    if 0 < u < FW and 0 < v < FH:
                        cv2.rectangle(img, (int(u - .2 * h), int(v - h)), (int(u + .2 * h), int(v)), kit[k], -1)
                        bx.append([u - .2 * h, v - h, u + .2 * h, v])
                vw.write(img)
                boxes.append(np.array(bx, np.float32))
            vw.release()

            sys.modules["supervision"] = types.SimpleNamespace(ByteTrack=_NearestTracker, Detections=_Detections)
            import autotrack_video as V
            counter = iter(range(10 ** 6))

            def fake_detect(frames, *_):
                out = []
                for _f in frames:
                    b = boxes[next(counter)]
                    out.append((b, np.full(len(b), .9, np.float32), np.zeros(len(b), int)))
                return out

            orig_detect, orig_load = V.detect_frames, V.load_detector
            V.detect_frames = fake_detect
            V.load_detector = lambda *a: types.SimpleNamespace(name="stub")
            try:
                out = str(Path(d) / "out")
                truth_csv = Path(d) / "truth.csv"
                with open(truth_csv, "w", newline="") as fh:
                    w = csv.writer(fh)
                    w.writerow(["timestamp", "player_id", "team", "x", "y"])
                    for fi in range(36):
                        for i, (x, y, k) in enumerate(truth):
                            w.writerow([round(fi / 10, 2), f"P{i}", {"h": "red", "a": "white", "r": "ref"}[k], x, y])
                report = V.run(V.parse_args(["--video", video, "--out-dir", out, "--fps", "10",
                                             "--debug-seconds", "1", "--export-interval", "1",
                                             "--truth", str(truth_csv)]))
            finally:
                V.detect_frames, V.load_detector = orig_detect, orig_load
                sys.modules.pop("supervision", None)

            self.assertGreaterEqual(report["pitch_mapped_percent"], 90)
            acc = report["accuracy"]
            self.assertEqual(acc["coverage"], 1.0)
            self.assertGreater(acc["recall@2m_in_mapped_frames"], 0.3)   # only part of the pitch is in view
            self.assertGreater(acc["precision@2m"], 0.95)
            self.assertLess(acc["position_error_m"]["median"], 1.0)
            self.assertEqual(acc["team_accuracy"], 1.0)
            self.assertTrue((Path(out) / "accuracy.json").exists())
            raw = json.loads((Path(out) / "tracking_raw.json").read_text())
            gt = np.array([(x, y) for x, y, _ in truth])
            errs = [np.min(np.linalg.norm(gt - np.array(p[2:4]), axis=1)) for p in raw["positions"]]
            self.assertLess(float(np.median(errs)), 1.0)
            with open(Path(out) / "tracking.csv", newline="") as fh:
                rows = list(csv.reader(fh))
            self.assertEqual(rows[0][:5], ["timestamp", "player_id", "team", "x", "y"])
            self.assertTrue(all(r[2] in ("home", "away", "ball") for r in rows[1:]))
            self.assertTrue({"home", "away"} <= {r[2] for r in rows[1:]})
            self.assertTrue((Path(out) / "debug.mp4").exists())


if __name__ == "__main__":
    unittest.main()
