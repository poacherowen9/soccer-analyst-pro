"""Synthetic-frame tests for automatic pitch calibration and the camera follower.

Skipped when numpy, OpenCV, scipy or scikit-learn are not installed (e.g. the default CI
runner), because the website itself does not need them. Run locally with:
    pip install numpy opencv-python-headless scipy scikit-learn
    python3 -m unittest tests.test_auto_pitch_calibration
"""

import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))

try:
    import cv2
    import numpy as np
    import scipy  # noqa: F401
    import sklearn  # noqa: F401
    DEPS = True
except ImportError:
    DEPS = False

FW, FH = 1280, 720


def synthetic_frame(A, pose, seed=5, players=18):
    """Broadcast-like frame: noisy stands, striped grass, white lines, players, a scoreboard."""
    rng = np.random.default_rng(seed)
    Hw = A.camera_h(*pose, FW, FH)
    Hi = np.linalg.inv(Hw)
    ys, xs = np.mgrid[0:FH, 0:FW]
    P = np.stack([xs, ys, np.ones_like(xs)], -1).reshape(-1, 3).astype(float) @ Hi.T
    z = P[:, 2]
    X, Y = P[:, 0] / z, P[:, 1] / z
    ground = (z > 0) & (X > -10) & (X < 115) & (Y > -10) & (Y < 78)
    # stands texture moves with the camera pan (as in real footage), not fixed to the screen
    f = (FW / 2) / np.tan(np.radians(pose[5]) / 2)
    shift = int(f * np.tan(np.radians(pose[3]))) + 3 * FW
    strip = np.clip(np.random.default_rng(99).normal(100, 30, (FH, 8 * FW)), 0, 255).astype(np.uint8)
    strip = cv2.resize(cv2.resize(strip, (8 * FW // 4, FH // 4)), (8 * FW, FH), interpolation=cv2.INTER_NEAREST)
    img = strip[:, shift:shift + FW].reshape(-1, 1).repeat(3, 1).copy()
    stripe = (np.floor(np.where(ground, X, 0) / 5.25) % 2) == 0
    g = np.where(stripe[:, None], (48, 140, 62), (40, 120, 52)).astype(np.uint8)
    img[ground] = g[ground]
    img = img.reshape(FH, FW, 3)
    img[A.render(Hw, FW, FH, thick=3) > 0] = (235, 240, 240)
    boxes = []
    for _ in range(players):
        x, y = rng.uniform(5, 100), rng.uniform(3, 65)
        p = Hw @ np.array([x, y, 1.0])
        if p[2] <= 0:
            continue
        u, v = p[:2] / p[2]
        if not (0 < u < FW and 0 < v < FH):
            continue
        q = Hw @ np.array([x + 1, y, 1.0])
        s = np.linalg.norm(q[:2] / q[2] - np.array([u, v]))
        h = 2.2 * s
        w = h * 0.35
        col = (250, 250, 250) if rng.random() < .5 else (40, 40, 200)
        cv2.rectangle(img, (int(u - w / 2), int(v - h)), (int(u + w / 2), int(v)), col, -1)
        boxes.append((u - w / 2, v - h, u + w / 2, v))
    cv2.rectangle(img, (30, 25), (420, 80), (20, 20, 20), -1)
    cv2.putText(img, "HOME 1-0 AWAY 23:41", (40, 65), cv2.FONT_HERSHEY_SIMPLEX, 1, (255, 255, 255), 2)
    img = cv2.GaussianBlur(img, (3, 3), 0)
    img = np.clip(img.astype(int) + rng.normal(0, 6, img.shape), 0, 255).astype(np.uint8)
    return img, boxes, Hi


def median_error(Hi_true, H_est):
    ys, xs = np.mgrid[FH * 0.35:FH:40, 0:FW:40]
    P = np.stack([xs.ravel(), ys.ravel()], 1).astype(np.float32).reshape(-1, 1, 2)
    tr = cv2.perspectiveTransform(P, Hi_true).reshape(-1, 2)
    es = cv2.perspectiveTransform(P, H_est).reshape(-1, 2)
    ok = (tr[:, 0] > 0) & (tr[:, 0] < 105) & (tr[:, 1] > 0) & (tr[:, 1] < 68)
    return float(np.median(np.linalg.norm(tr[ok] - es[ok], axis=1)))


@unittest.skipUnless(DEPS, "numpy, opencv, scipy and scikit-learn are required")
class AutoCalibrationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        import auto_pitch_calibration as A
        cls.A = A
        cls.tmp = tempfile.TemporaryDirectory()
        cls.cal = A.AutoCalibrator(str(Path(cls.tmp.name) / "views.npz"))

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def test_recovers_off_grid_broadcast_views_within_one_metre(self):
        for pose in [(52.5, 18, 14, -41, 15.5, 38), (47, 35, 25, 5, 19, 55), (60, 20, 16, -20, 18, 45)]:
            img, boxes, Hi = synthetic_frame(self.A, pose)
            H, q, _ = self.cal.calibrate(img, boxes)
            self.assertIsNotNone(H, f"no calibration for {pose}")
            self.assertLess(median_error(Hi, H), 1.0, f"pose {pose}")

    def test_quality_rejects_zoomed_in_fit_that_explains_one_line(self):
        """A fit that zooms in until only one model line is visible used to score highly (metre
        tolerances). Image-space scoring must prefer the true wide view."""
        pose = (52.5, 30, 20, 0, 18, 60)
        img, boxes, Hi = synthetic_frame(self.A, pose)
        mr, _, fm = self.A.line_mask(img, boxes, return_field=True)
        dtq = np.minimum(cv2.distanceTransform(255 - mr, cv2.DIST_L2, 3), 15).astype(np.float32)
        ys, xs = np.nonzero(mr)
        q = np.column_stack([xs, ys]).astype(np.float32)
        true_f, true_c, _ = self.cal._quality(np.array(list(pose) + [0.0]), q, dtq, fm)
        zoom_f, zoom_c, _ = self.cal._quality(np.array([52.5, 13, 16, 2, 45, 22, 0.0]), q, dtq, fm)
        self.assertGreater(true_f * true_c, 2 * zoom_f * zoom_c)

    def test_refuses_single_line_view(self):
        img, boxes, _ = synthetic_frame(self.A, (52.5, 40, 18, -55, 12, 20))
        H, _, _ = self.cal.calibrate(img, boxes)
        self.assertIsNone(H)

    def test_refuses_frame_without_pitch(self):
        H, _, _ = self.cal.calibrate(np.full((FH, FW, 3), 90, np.uint8))
        self.assertIsNone(H)


@unittest.skipUnless(DEPS, "numpy, opencv, scipy and scikit-learn are required")
class CameraModelAndTeamTests(unittest.TestCase):
    def test_camera_model_maps_pan_and_survives_cut(self):
        import auto_pitch_calibration as A
        import autotrack_video as V
        with tempfile.TemporaryDirectory() as d:
            cam = V.CameraModel([], A.AutoCalibrator(str(Path(d) / "v.npz")), "broadcast", fps=5,
                                overlays=[(0.0, 0.0, 0.4, 0.14)])
            errs = []
            seq = [(52.5, 30, 18, p, 17, 40) for p in np.linspace(-20, 20, 8)] + [None] * 2 + \
                  [(52.5, 30, 18, p, 17, 32) for p in np.linspace(15, -5, 6)]
            for pose in seq:
                if pose is None:
                    img, boxes, Hi = np.full((FH, FW, 3), 90, np.uint8), [], None
                else:
                    img, boxes, Hi = synthetic_frame(A, pose)
                H = cam.update(img, cv2.cvtColor(img, cv2.COLOR_BGR2GRAY), np.array(boxes).reshape(-1, 4))
                if pose is None:
                    self.assertIsNone(H)
                elif H is not None:
                    errs.append(median_error(Hi, H))
            self.assertGreaterEqual(len(errs), 7)
            self.assertLess(float(np.median(errs)), 1.5)

    def test_follower_does_not_drift_with_static_screen_content(self):
        """Static pixels (borders, frozen graphics) make feature matching report 'no movement';
        the line check must catch that and re-find the pitch."""
        import auto_pitch_calibration as A
        import autotrack_video as V
        g = np.clip(np.random.default_rng(3).normal(100, 40, (FH // 4, FW, 1)), 0, 255).astype(np.uint8)
        static = np.repeat(g, 3, 2)
        with tempfile.TemporaryDirectory() as d:
            cam = V.CameraModel([], A.AutoCalibrator(str(Path(d) / "v.npz")), "broadcast", fps=5,
                                overlays=[(0.0, 0.0, 0.4, 0.14)])
            errs = []
            for pose in [(52.5, 30, 18, p, 17, 40) for p in np.linspace(-20, 20, 8)]:
                img, boxes, Hi = synthetic_frame(A, pose)
                img[:FH // 4] = static
                H = cam.update(img, cv2.cvtColor(img, cv2.COLOR_BGR2GRAY), np.array(boxes).reshape(-1, 4))
                if H is not None:
                    errs.append(median_error(Hi, H))
            # Safety first: static pixels can also defeat confirmation of weak fits, so a few frames may
            # stay unmapped, but every mapped frame must be right.
            self.assertGreaterEqual(len(errs), 3)
            self.assertLess(max(errs), 2.5)

    def test_backs_off_when_pitch_cannot_be_found(self):
        """Replays and close-ups must not trigger a full search on every frame (that made long videos crawl)."""
        import autotrack_video as V

        class CountingAuto:
            calls = 0

            def calibrate(self, *a, **k):
                CountingAuto.calls += 1
                return None, 0.0, None

        cam = V.CameraModel([], CountingAuto(), "broadcast", fps=5)
        blank = np.full((FH, FW, 3), 90, np.uint8)
        gray = cv2.cvtColor(blank, cv2.COLOR_BGR2GRAY)
        for _ in range(5 * 60):                       # one minute of video at 5 fps
            self.assertIsNone(cam.update(blank, gray, np.zeros((0, 4))))
        self.assertLessEqual(CountingAuto.calls, 20)   # roughly every 5 s once backed off
        self.assertGreaterEqual(CountingAuto.calls, 8)

    def test_recovers_from_keyframe_after_a_cut_and_reports_the_gap(self):
        import auto_pitch_calibration as A
        import autotrack_video as V

        class NoAuto:                                  # only keyframes may bring the pitch back
            def __init__(self, real):
                self.real, self.allow = real, True

            def calibrate(self, *a, **k):
                return self.real.calibrate(*a, **k) if self.allow else (None, 0.0, None)

            def check(self, *a, **k):
                return self.real.check(*a, **k)

        with tempfile.TemporaryDirectory() as d:
            auto = NoAuto(A.AutoCalibrator(str(Path(d) / "v.npz")))
            cam = V.CameraModel([], auto, "broadcast", fps=5)
            pose = (52.5, 30, 18, -10, 17, 40)
            img, boxes, Hi = synthetic_frame(A, pose)
            gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
            for k in range(20):                        # 4 s on the same view: becomes a keyframe
                cam.update(img, gray, np.array(boxes).reshape(-1, 4), t=k * 0.2)
            self.assertIsNotNone(cam.H)
            auto.allow = False                         # from now on the full search finds nothing
            blank = np.full((FH, FW, 3), 90, np.uint8)
            for k in range(20, 26):                    # a replay / close-up
                self.assertIsNone(cam.update(blank, cv2.cvtColor(blank, cv2.COLOR_BGR2GRAY), np.zeros((0, 4)), t=k * 0.2))
            mapped = 0
            for k in range(26, 40):
                mapped += cam.update(img, gray, np.array(boxes).reshape(-1, 4), t=k * 0.2) is not None
            self.assertGreaterEqual(mapped, 10)
            self.assertGreaterEqual(cam.stats["recovered-from-keyframe"], 1)
            self.assertLess(median_error(Hi, cam.H), 1.0)
            seg = cam.segments[0]
            self.assertAlmostEqual(seg["start"], 4.0, places=1)
            self.assertLess(seg["end"] - seg["start"], 2.5)

    def test_mild_colour_outlier_stays_with_nearest_team(self):
        import autotrack_video as V
        rng = np.random.default_rng(1)
        cols, xs = {}, {}
        for t in range(20):
            base = [150, 170, 150] if t < 10 else [60, 130, 120]
            cols[t] = [np.array(base) + rng.normal(0, 3, 3) for _ in range(10)]
            xs[t] = [30 + (t % 10) * 5] * 10
        cols[20] = [np.array([150, 170, 150]) + [0, -14, 0] + rng.normal(0, 3, 3) for _ in range(10)]   # in shadow
        xs[20] = [50] * 10
        team, _, _ = V.assign_teams(cols, xs, list(range(21)))
        self.assertEqual(team[20], team[0])

    def test_team_assignment_flags_referee_and_keeper(self):
        import autotrack_video as V
        rng = np.random.default_rng(0)
        cols, xs = {}, {}
        for t in range(22):
            base = [150, 170, 150] if t < 10 else [60, 130, 120]
            if t >= 20:
                base = [20, 128, 128]
            cols[t] = [np.array(base) + rng.normal(0, 3, 3) for _ in range(10)]
            xs[t] = [52 if t == 21 else (5 if t == 20 else 30 + (t % 10) * 5)] * 10
        team, roles, _ = V.assign_teams(cols, xs, list(range(22)))
        self.assertEqual(team[21], "ref")
        self.assertEqual(roles.get(20), "goalkeeper")
        self.assertEqual(len({team[t] for t in range(10)}), 1)
        self.assertNotEqual(team[0], team[10])


if __name__ == "__main__":
    unittest.main()
