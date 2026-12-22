#!/usr/bin/env python3
"""Automatic pitch calibration for broadcast and fixed-camera football video.

Finds the pixel -> pitch homography of a frame from its white pitch markings, with
no manual corner clicking:

1. Extract thin white line pixels inside the grass area (players and TV graphics removed).
2. Compare them against a dictionary of ~19k synthetic camera views of a standard
   105 x 68 m pitch (chamfer distance) to get candidate camera poses.
3. Refine each candidate's physical camera parameters (position, pan, tilt, zoom, roll)
   so model lines and image lines agree in both directions, then polish with a free
   homography and keep the result only if it fits better.
4. Reject weak or ambiguous fits (e.g. a single straight line) instead of guessing.

Requires numpy, opencv-python and scipy. Optional torch speeds up the dictionary search.
Coordinates: x runs 0..105 m left -> right as seen on screen, y runs 0..68 m from the
far touchline to the near touchline.
"""
import math, os
import numpy as np
import cv2

PL, PW = 105.0, 68.0
SW, SH = 320, 180          # search resolution
RW, RH = 640, 360          # refinement resolution
KPTS = 400                 # pixels kept per dictionary view
ACCEPT_SCORE = 0.30        # minimum frac * coverage (image space) to return a candidate fit
STRONG_SCORE = 0.65        # a fit this good is trusted alone; weaker fits must be confirmed by a second frame
# Measured on a real Bundesliga broadcast frame: a visually exact fit scores about 0.4 (faint far
# touchline, advertising boards and watermarks); on clean synthetic frames correct fits score 0.8-1.0
# and wrong fits 0.4-0.77. A single threshold cannot separate both, hence two-frame confirmation.


def pitch_polylines():
    segs = [[(0, 0), (PL, 0)], [(0, PW), (PL, PW)], [(0, 0), (0, PW)], [(PL, 0), (PL, PW)], [(PL / 2, 0), (PL / 2, PW)]]
    for x0, s in ((0, 1), (PL, -1)):
        segs.append([(x0, 13.84), (x0 + s * 16.5, 13.84), (x0 + s * 16.5, 54.16), (x0, 54.16)])
        segs.append([(x0, 24.84), (x0 + s * 5.5, 24.84), (x0 + s * 5.5, 43.16), (x0, 43.16)])
    a = np.linspace(0, 2 * np.pi, 73)
    segs.append(list(zip(PL / 2 + 9.15 * np.cos(a), PW / 2 + 9.15 * np.sin(a))))
    half = math.acos(5.5 / 9.15)
    for cx, base in ((11, 0.0), (PL - 11, math.pi)):
        b = np.linspace(base - half, base + half, 21)
        segs.append(list(zip(cx + 9.15 * np.cos(b), PW / 2 + 9.15 * np.sin(b))))
    dense = []
    for s in segs:
        s = np.array(s, float)
        for p, q in zip(s[:-1], s[1:]):
            n = max(2, int(np.linalg.norm(q - p) / 0.25))
            dense.append(np.linspace(p, q, n))
    return [np.array(s, float) for s in segs], np.concatenate(dense)


POLYS, MODEL_PTS = pitch_polylines()


def camera_h(cx, d, h, pan, tilt, fov, w, hgt, roll=0.0):
    """Homography pitch(m) → image(px) for a camera standing behind the near touchline."""
    th, ph = math.radians(pan), math.radians(tilt)
    fwd = np.array([math.sin(th) * math.cos(ph), -math.cos(th) * math.cos(ph), -math.sin(ph)])
    right = np.array([math.cos(th), math.sin(th), 0.0])
    down = np.cross(right, fwd)
    R = np.stack([right, down, fwd])
    C = np.array([cx, PW + d, h])
    f = (w / 2) / math.tan(math.radians(fov) / 2)
    K = np.array([[f, 0, w / 2], [0, f, hgt / 2], [0, 0, 1.0]])
    if roll:
        c, s_ = math.cos(math.radians(roll)), math.sin(math.radians(roll))
        K = np.array([[1, 0, w / 2], [0, 1, hgt / 2], [0, 0, 1]]) @ np.array([[c, -s_, 0], [s_, c, 0], [0, 0, 1]]) @ np.array([[1, 0, -w / 2], [0, 1, -hgt / 2], [0, 0, 1]]) @ K
    return K @ np.column_stack([R[:, 0], R[:, 1], -R @ C])


def render(Hw2i, w, hgt, thick=1):
    img = np.zeros((hgt, w), np.uint8)
    lim = 4 * max(w, hgt)
    for s in POLYS:
        p = np.column_stack([s, np.ones(len(s))]) @ Hw2i.T
        ok = p[:, 2] > 1e-6
        if ok.sum() < 2:
            continue
        uv = p[:, :2] / np.where(ok, p[:, 2], 1)[:, None]
        ok &= np.all(np.abs(uv - (w / 2, hgt / 2)) < lim, axis=1)
        if ok.all():
            cv2.polylines(img, [np.round(uv * 16).astype(np.int32)], False, 255, thick, cv2.LINE_8, 4)
        else:
            for a, b, oa, ob in zip(uv[:-1], uv[1:], ok[:-1], ok[1:]):
                if oa and ob:
                    cv2.line(img, (int(a[0] * 16), int(a[1] * 16)), (int(b[0] * 16), int(b[1] * 16)), 255, thick, cv2.LINE_8, 4)
    return img


def build_dictionary(cache=None, verbose=True):
    if cache and os.path.exists(cache):
        z = np.load(cache)
        return z["idx"], z["H"], z["P"]
    idx, Hs, Ps = [], [], []
    rng = np.random.default_rng(0)
    for cx in (52.5,):
        for d in (12, 25, 40, 55):
            for h in (10, 18, 30):
                for fov in (12, 17, 24, 33, 45, 60, 78):
                    for pan in np.arange(-66, 67, 3):
                        for tilt in np.arange(6, 47, 2.5):
                            H = camera_h(cx, d, h, pan, tilt, fov, SW, SH)
                            # quick reject: image centre must hit the pitch area
                            try:
                                c = np.linalg.inv(H) @ np.array([SW / 2, SH * 0.55, 1])
                            except np.linalg.LinAlgError:
                                continue
                            if c[2] == 0:
                                continue
                            c = c[:2] / c[2]
                            if not (-5 < c[0] < PL + 5 and -5 < c[1] < PW + 5):
                                continue
                            img = render(H, SW, SH)
                            ys, xs = np.nonzero(img)
                            if len(xs) < 120 or np.ptp(xs) < SW * 0.3:
                                continue
                            flat = ys * SW + xs
                            sel = rng.choice(len(flat), KPTS, replace=len(flat) < KPTS)
                            idx.append(flat[sel].astype(np.int32)); Hs.append(H); Ps.append((cx, d, h, pan, tilt, fov, 0.0))
    idx, Hs, Ps = np.array(idx), np.array(Hs), np.array(Ps, float)
    if cache:
        np.savez_compressed(cache, idx=idx, H=Hs, P=Ps)
    if verbose:
        print(f"Pitch view dictionary: {len(idx)} camera views")
    return idx, Hs, Ps


def line_mask(frame, boxes=(), size=(RW, RH), return_field=False, overlays=()):
    """White pitch-line pixels inside the grass area, with players removed."""
    fh, fw = frame.shape[:2]
    small = cv2.resize(frame, size, interpolation=cv2.INTER_AREA)
    hsv = cv2.cvtColor(small, cv2.COLOR_BGR2HSV)
    grass = cv2.inRange(hsv, (30, 35, 35), (95, 255, 255))
    grass = cv2.morphologyEx(grass, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (13, 13)))
    n, lab, st, _ = cv2.connectedComponentsWithStats(grass)
    if n < 2:
        z = np.zeros(size[::-1], np.uint8)
        return (z, 0.0, z) if return_field else (z, 0.0)
    big = 1 + np.argmax(st[1:, cv2.CC_STAT_AREA])
    field = (lab == big).astype(np.uint8) * 255      # big non-grass holes (TV graphics, ads) stay excluded
    v = hsv[..., 2]
    top = cv2.morphologyEx(v, cv2.MORPH_TOPHAT, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (11, 11)))
    m = ((top > 22) & (hsv[..., 1] < 110) & (field > 0)).astype(np.uint8) * 255
    sx, sy = size[0] / fw, size[1] / fh
    for x0, y0, x1, y1 in overlays:                       # TV graphics areas, as fractions of the frame
        m[int(y0 * size[1]):int(y1 * size[1]), int(x0 * size[0]):int(x1 * size[0])] = 0
    for x1, y1, x2, y2 in boxes:
        cv2.rectangle(m, (int(x1 * sx) - 2, int(y1 * sy) - 2), (int(x2 * sx) + 2, int(y2 * sy) + 2), 0, -1)
    n, lab, st, _ = cv2.connectedComponentsWithStats(m)
    keep = np.zeros(n, bool)
    for i in range(1, n):
        w_, h_, a = st[i, cv2.CC_STAT_WIDTH], st[i, cv2.CC_STAT_HEIGHT], st[i, cv2.CC_STAT_AREA]
        keep[i] = a >= 12 and max(w_, h_) >= 18 and a < 0.6 * w_ * h_ + 40   # thin, elongated shapes only (drops text, logos, player fragments)
    m = (keep[lab]).astype(np.uint8) * 255
    if return_field:
        return m, float((field > 0).mean()), field
    return m, float((field > 0).mean())


def has_two_directions(mask):
    b = cv2.GaussianBlur(mask.astype(np.float32), (7, 7), 0)
    gx, gy = cv2.Sobel(b, cv2.CV_32F, 1, 0), cv2.Sobel(b, cv2.CV_32F, 0, 1)
    mag = np.hypot(gx, gy); sel = mag > mag.max() * 0.2
    if sel.sum() < 50:
        return False
    a = 2 * np.arctan2(gy[sel], gx[sel])
    R = np.hypot(np.cos(a).mean(), np.sin(a).mean())
    return R < 0.93


class AutoCalibrator:
    def __init__(self, cache=None):
        self.idx, self.Hs, self.Ps = build_dictionary(cache)
        from scipy.spatial import cKDTree
        self.tree = cKDTree(MODEL_PTS)
        try:
            import torch
            self.torch = torch
            self.dev = "cuda" if torch.cuda.is_available() else "cpu"
            self.tidx = torch.as_tensor(self.idx, device=self.dev, dtype=torch.long)
        except Exception:
            self.torch = None

    def _coarse(self, qs):
        dt = cv2.distanceTransform(255 - qs, cv2.DIST_L2, 3)
        dt = np.minimum(dt, 10).astype(np.float32)
        if self.torch is not None:
            t = self.torch.as_tensor(dt.ravel(), device=self.dev)
            s1 = t[self.tidx].mean(1).cpu().numpy()
        else:
            s1 = dt.ravel()[self.idx].mean(1)
        top = np.argsort(s1)[:120]
        ys, xs = np.nonzero(qs)
        sc = []
        for i in top:
            c = render(self.Hs[i], SW, SH)
            dc = np.minimum(cv2.distanceTransform(255 - c, cv2.DIST_L2, 3), 10)
            sc.append(s1[i] + dc[ys, xs].mean())
        order = np.argsort(sc)
        return [self.Ps[top[k]] for k in order[:10]]

    def _fit(self, p0, q, dtq, fieldm, fclip=4.0, max_nfev=80):
        """Refines camera parameters so pitch lines and image lines agree in both directions (physically valid camera only)."""
        from scipy.optimize import least_squares
        mp = MODEL_PTS[::2]
        Hgt, Wd = dtq.shape
        def res(p):
            if p[1] < 3 or p[2] < 2 or not (5 < p[5] < 110):
                return np.full(len(mp) + len(q), 20.0)
            Hw = camera_h(*p[:6], Wd, Hgt, p[6])
            P = np.column_stack([mp, np.ones(len(mp))]) @ Hw.T
            z = P[:, 2]
            uv = P[:, :2] / np.where(z > 1e-6, z, 1)[:, None]
            vis = (z > 1e-6) & (uv[:, 0] >= 0) & (uv[:, 0] < Wd - 1) & (uv[:, 1] >= 0) & (uv[:, 1] < Hgt - 1)
            r1 = np.zeros(len(mp))
            if vis.sum() >= 30:
                u, v = uv[vis, 0].astype(np.float32), uv[vis, 1].astype(np.float32)
                d = cv2.remap(dtq, u.reshape(1, -1), v.reshape(1, -1), cv2.INTER_LINEAR).ravel()
                f = fieldm[v.astype(int), u.astype(int)] > 0
                r1[vis] = np.where(f, d, 0) / math.sqrt(max(1, f.sum()))
            else:
                r1[:] = 20 / math.sqrt(len(mp))
            try:
                pq = cv2.perspectiveTransform(q.reshape(-1, 1, 2), np.linalg.inv(Hw)).reshape(-1, 2)
                dd, _ = self.tree.query(pq, distance_upper_bound=fclip)
                r2 = np.minimum(np.nan_to_num(dd, posinf=fclip), fclip) * 3 / math.sqrt(len(q))
            except np.linalg.LinAlgError:
                r2 = np.full(len(q), 12 / math.sqrt(len(q)))
            return np.concatenate([r1, r2])
        lo = [p0[0] - 30, 3, 2, -90, 1, 5, -10]; hi = [p0[0] + 30, 90, 60, 90, 75, 110, 10]
        x0 = np.clip(np.array(p0, float), np.array(lo) + 1e-6, np.array(hi) - 1e-6)
        sol = least_squares(res, x0, bounds=(lo, hi), x_scale=[3, 3, 2, 2, 1.5, 3, 1], diff_step=1e-3, max_nfev=max_nfev, loss="soft_l1", f_scale=0.5)
        return sol.x, float(sol.cost)

    def _quality(self, p, q, dtq, fieldm):
        """Agreement measured in image pixels (scale-invariant): share of detected line pixels within
        3 px of the projected pitch model, and share of projected model pixels (inside the grass)
        within 3 px of a detected line. Metre tolerances let zoomed-in wrong fits score too well."""
        Hgt, Wd = dtq.shape
        Hw = camera_h(*p[:6], Wd, Hgt, p[6])
        r = render(Hw, Wd, Hgt)
        r[fieldm == 0] = 0
        ry, rx = np.nonzero(r)
        if len(rx) < 40:
            return 0.0, 0.0, Hw
        dtr = cv2.distanceTransform(255 - r, cv2.DIST_L2, 3)
        qi = np.clip(q.astype(int), 0, [Wd - 1, Hgt - 1])
        frac = float((dtr[qi[:, 1], qi[:, 0]] < 3).mean())
        cov = float((dtq[ry, rx] < 3).mean())
        return frac, cov, Hw

    def check(self, frame, H_full, boxes=(), overlays=()):
        """How well an existing homography (full-res pixel -> pitch) explains the visible lines, in the
        same image-space terms as fitting. Returns 0-1, or None when too few lines are visible to judge."""
        fh, fw = frame.shape[:2]
        mr, field_frac, fieldm = line_mask(frame, boxes, (RW, RH), return_field=True, overlays=overlays)
        if field_frac < 0.25 or (mr > 0).sum() < 150:
            return None
        Hr = H_full @ np.linalg.inv(np.diag([RW / fw, RH / fh, 1.0]))      # refine-res pixel -> pitch
        try:
            Hw = np.linalg.inv(Hr)
        except np.linalg.LinAlgError:
            return 0.0
        r = render(Hw, RW, RH)
        r[fieldm == 0] = 0
        ry, rx = np.nonzero(r)
        if len(rx) < 40:
            return 0.0
        dtq = cv2.distanceTransform(255 - mr, cv2.DIST_L2, 3)
        dtr = cv2.distanceTransform(255 - r, cv2.DIST_L2, 3)
        ys, xs = np.nonzero(mr)
        frac = float((dtr[ys, xs] < 3).mean())
        cov = float((dtq[ry, rx] < 3).mean())
        return frac * cov

    def calibrate(self, frame, boxes=(), guesses=None, overlays=(), time_budget=8.0):
        """Returns (homography full-res pixel → pitch metres, quality 0–1, camera params) or (None, q, None)."""
        fh, fw = frame.shape[:2]
        mr, field_frac, fieldm = line_mask(frame, boxes, (RW, RH), return_field=True, overlays=overlays)
        if field_frac < 0.25 or (mr > 0).sum() < 150:
            return None, 0.0, None
        if not has_two_directions(mr):
            return None, 0.0, None                       # one straight line only: position is ambiguous
        qs = (cv2.resize(mr, (SW, SH), interpolation=cv2.INTER_AREA) > 40).astype(np.uint8) * 255
        dtq = np.minimum(cv2.distanceTransform(255 - mr, cv2.DIST_L2, 3), 15).astype(np.float32)
        ys, xs = np.nonzero(mr)
        q = np.column_stack([xs, ys]).astype(np.float32)
        if len(q) > 1500:
            q = q[np.random.default_rng(1).choice(len(q), 1500, replace=False)]
        import time as _time
        t_start = _time.time()
        starts = list(guesses or []) + self._coarse(qs)[:8]
        best = (None, 0.0, None)
        dtw = np.minimum(cv2.distanceTransform(255 - mr, cv2.DIST_L2, 3), 60).astype(np.float32)
        for p0 in starts:
            if _time.time() - t_start > time_budget:        # keep long videos tractable on a CPU
                break
            p, _ = self._fit(p0, q, dtw, fieldm, 12.0, 80)  # wide basin first
            p, _ = self._fit(p, q, dtq, fieldm)             # then precise
            frac, cov, Hw = self._quality(p, q, dtq, fieldm)
            score = frac * cov
            if score > best[1]:
                best = (Hw, score, p)
            if frac > 0.95 and cov > 0.9:
                break
        Hw, score, p = best
        if Hw is None or score < ACCEPT_SCORE:
            return None, score, None
        # polish with a free homography (handles lens/stitching quirks), keep only if it fits better
        Hi = np.linalg.inv(Hw)
        for thr in (1.5, 1.0, 0.7, 0.5):
            pq = cv2.perspectiveTransform(q.reshape(-1, 1, 2), Hi).reshape(-1, 2)
            dd, j = self.tree.query(pq)
            sel = dd < thr
            if sel.sum() < 60:
                break
            Hn, _ = cv2.findHomography(q[sel], MODEL_PTS[j[sel]], cv2.RANSAC, thr / 2)
            if Hn is None:
                break
            Hi = Hn
        pq = cv2.perspectiveTransform(q.reshape(-1, 1, 2), Hi).reshape(-1, 2)
        if (self.tree.query(pq)[0] < 0.8).mean() < (self.tree.query(cv2.perspectiveTransform(q.reshape(-1, 1, 2), np.linalg.inv(Hw)).reshape(-1, 2))[0] < 0.8).mean():
            Hi = np.linalg.inv(Hw)
        Sf = np.diag([RW / fw, RH / fh, 1.0])           # full-res → refine-res
        return Hi @ Sf, score, p
