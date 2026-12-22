#!/usr/bin/env python3
"""One-click auto-tracking: football video -> tracking CSV for the Soccer Performance Lab website.

Pipeline (all local, free, permissive licences):
  detection   RF-DETR (Apache-2.0, the project's approved detector family) on overlapping tiles,
              or RT-DETR via Hugging Face Transformers (Apache-2.0) as a fallback
  tracking    ByteTrack from `supervision` (MIT)
  pitch       automatic calibration from pitch markings (auto_pitch_calibration.py), followed
              between checks with ORB feature matching; optional manual landmarks
  teams       k-means on shirt colour per track (scikit-learn, BSD); keepers and referees flagged
  export      website tracking CSV + raw JSON + JSON report (autotrack_export.py)

Results are provisional: identities are anonymous tracks (H1, A3 …), team split is a colour
estimate, positions are only measured while the pitch is mapped. Review before relying on them.

Example:
  python scripts/autotrack_video.py --video match.mp4 --out-dir out --max-seconds 180
"""

import argparse
import json
import math
import os
import sys
import time
from collections import Counter, defaultdict

import cv2
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import autotrack_export as ex  # noqa: E402
from auto_pitch_calibration import AutoCalibrator, POLYS, STRONG_SCORE  # noqa: E402

L, W = 105.0, 68.0
LANDMARKS = {
    "corner_top_left": (0, 0), "corner_top_right": (105, 0), "corner_bottom_left": (0, 68), "corner_bottom_right": (105, 68),
    "halfway_top": (52.5, 0), "halfway_bottom": (52.5, 68), "centre_spot": (52.5, 34),
    "centre_circle_top": (52.5, 24.85), "centre_circle_bottom": (52.5, 43.15),
    "centre_circle_left": (43.35, 34), "centre_circle_right": (61.65, 34),
    "left_box_top_goalline": (0, 13.84), "left_box_bottom_goalline": (0, 54.16),
    "left_box_top_corner": (16.5, 13.84), "left_box_bottom_corner": (16.5, 54.16),
    "left_6yd_top_corner": (5.5, 24.84), "left_6yd_bottom_corner": (5.5, 43.16), "left_penalty_spot": (11, 34),
    "right_box_top_goalline": (105, 13.84), "right_box_bottom_goalline": (105, 54.16),
    "right_box_top_corner": (88.5, 13.84), "right_box_bottom_corner": (88.5, 54.16),
    "right_6yd_top_corner": (99.5, 24.84), "right_6yd_bottom_corner": (99.5, 43.16), "right_penalty_spot": (94, 34),
}


# ---------------------------------------------------------------- geometry helpers
def homography_from(points):
    src, dst = [], []
    for name, (px, py) in points.items():
        if name not in LANDMARKS:
            raise ValueError(f"Unknown landmark '{name}'. Use one of: {', '.join(LANDMARKS)}")
        src.append((px, py))
        dst.append(LANDMARKS[name])
    if len(src) < 4:
        raise ValueError("Each manual calibration needs at least 4 landmarks.")
    H, _ = cv2.findHomography(np.float32(src), np.float32(dst), cv2.RANSAC if len(src) > 4 else 0, 3.0)
    return H


def to_pitch(H, pts):
    if len(pts) == 0:
        return np.zeros((0, 2))
    return cv2.perspectiveTransform(np.float32(pts).reshape(-1, 1, 2), H).reshape(-1, 2)


def static_mask(shape, overlays):
    h, w = shape[:2]
    m = np.full((h, w), 255, np.uint8)
    for x0, y0, x1, y1 in overlays:
        m[int(y0 * h):int(y1 * h), int(x0 * w):int(x1 * w)] = 0
    return m


def ctr_grid(w, h):
    return [(w * fx, h * fy) for fx in (0.25, 0.5, 0.75) for fy in (0.55, 0.8)]


class CameraModel:
    """Keeps a pixel->pitch homography for each analysed frame.

    Automatic mode finds the pitch from its markings; between checks it follows pan and zoom
    with ORB features + RANSAC. When lost (replay, close-up) it looks again twice a second.
    A new automatic fit replaces the followed one only if they agree or the fit is clearly good.
    """

    def __init__(self, keyframes, auto, camera="broadcast", fps=5, recalibrate_seconds=10, overlays=()):
        self.orb = cv2.ORB_create(2500)
        self.bf = cv2.BFMatcher(cv2.NORM_HAMMING)
        self.auto, self.camera, self.fps, self.recal, self.overlays = auto, camera, fps, recalibrate_seconds, list(overlays)
        self.keys = []
        for gray, H in keyframes:
            kp, des = self.orb.detectAndCompute(gray, static_mask(gray.shape, self.overlays))
            self.keys.append((kp, des, H))
        self.H = keyframes[0][1] if (camera == "fixed" and keyframes) else None
        self.fixed_tries, self.prev, self.params = [], None, None
        self.pending = None                         # weak automatic fit waiting for confirmation by a later frame
        self.since_check = 10 ** 9
        self.retry_wait = max(1, fps // 2)        # frames between attempts while lost; doubles after each miss
        self.stats = Counter()
        self.auto_keys = []                         # recent mapped frames (kp, des, H): fast re-acquisition after cuts
        self.frames_since_key = 10 ** 9
        self.frames_since_mapped = 10 ** 9
        self.low_checks = 0                         # consecutive failed line checks; two in a row = drift
        self.segments, self.lost = [], None         # lost-pitch segments for the report

    def _match(self, kp1, des1, kp2, des2, min_inliers):
        if des1 is None or des2 is None or len(kp1) < 20 or len(kp2) < 20:
            return None, 0
        pairs = self.bf.knnMatch(des1, des2, k=2)
        good = [m for m, n in (p for p in pairs if len(p) == 2) if m.distance < 0.75 * n.distance]
        if len(good) < min_inliers:
            return None, 0
        a = np.float32([kp1[m.queryIdx].pt for m in good])
        b = np.float32([kp2[m.trainIdx].pt for m in good])
        M, inl = cv2.findHomography(a, b, cv2.RANSAC, 3.0)
        n = int(inl.sum()) if inl is not None else 0
        return (M, n) if M is not None and n >= min_inliers else (None, n)

    def _auto(self, frame, boxes):
        if self.auto is None:
            return None, 0.0
        H, q, p = self.auto.calibrate(frame, boxes, guesses=[self.params] if self.params is not None else None,
                                      overlays=self.overlays)
        if H is not None:
            self.params = p
        return H, q

    def _confirm(self, Ha, kp, des, grid):
        """Accept a weak fit only when an independent fit from an earlier frame, carried to this frame
        by feature matching, lands within 3 m of it (wrong fits do not repeat consistently)."""
        prev, self.pending = self.pending, (Ha, kp, des)
        if prev is None:
            self.stats["awaiting-confirmation"] += 1
            return None
        Hp, kpp, desp = prev
        gaps = [float(np.mean(np.linalg.norm(to_pitch(Hp, grid) - to_pitch(Ha, grid), axis=1)))]  # camera barely moved
        M, _ = self._match(kp, des, kpp, desp, 40)
        if M is not None:                                                                       # camera moved: carry it over
            gaps.append(float(np.mean(np.linalg.norm(to_pitch(Hp @ M, grid) - to_pitch(Ha, grid), axis=1))))
        gap = min(gaps)
        if gap < 3.0:
            self.pending = None
            self.stats["confirmed"] += 1
            return Ha
        self.stats["unconfirmed"] += 1
        return None

    def _remember(self, kp, des, H, w, h):
        """Keep up to 8 recent, spatially different mapped frames as automatic keyframes."""
        self.frames_since_key += 1
        if self.frames_since_key < 3 * self.fps or des is None or len(kp) < 60:
            return
        c = to_pitch(H, [(w / 2, h * 0.65)])[0]
        for i, (_, _, KH, kc) in enumerate(self.auto_keys):
            if np.linalg.norm(c - kc) < 6:
                self.auto_keys[i] = (kp, des, H.copy(), c)          # refresh the key for this camera view
                self.frames_since_key = 0
                return
        self.auto_keys = (self.auto_keys + [(kp, des, H.copy(), c)])[-8:]
        self.frames_since_key = 0

    def finish(self, t):
        if self.lost is not None:
            self.segments.append({**self.lost, "end": t})
            self.lost = None
        return self.segments

    def update(self, frame, gray, boxes, t=None):
        h, w = gray.shape
        ctr = [(w / 2, h * 0.65)]
        if self.camera == "fixed":
            if self.H is None and len(self.fixed_tries) < 12:
                H, q = self._auto(frame, boxes)
                if H is not None:
                    self.fixed_tries.append((q, H))
                if len(self.fixed_tries) >= 3 or (self.fixed_tries and q > 0.85):
                    self.H = max(self.fixed_tries, key=lambda t: t[0])[1]
            if self.H is None:
                self.stats["unmapped"] += 1
            return self.H
        mask = static_mask(gray.shape, self.overlays)
        for x1, y1, x2, y2 in boxes:
            mask[max(0, int(y1) - 5):int(y2) + 5, max(0, int(x1) - 5):int(x2) + 5] = 0
        kp, des = self.orb.detectAndCompute(gray, mask)
        H = None
        if self.H is not None and self.prev is not None:
            M, _ = self._match(kp, des, self.prev[0], self.prev[1], 60)
            if M is not None:
                H = self.H @ M
                self.stats["followed"] += 1
                # guard against following static screen content (graphics, borders): the followed
                # pitch must still line up with the visible markings
                if self.auto is not None and (self.low_checks or self.since_check % max(1, self.fps // 2) == 0):
                    score = self.auto.check(frame, H, boxes, self.overlays)
                    self.low_checks = self.low_checks + 1 if (score is not None and score < 0.12) else 0
                    if self.low_checks >= 2:                # two failed checks in a row, not one crowded frame
                        H = None
                        self.low_checks = 0
                        self.stats["drift-detected"] += 1
                        self.since_check = 10 ** 9          # look for the pitch again in this frame
                    elif self.low_checks == 1:
                        # doubtful frame: keep following, but record no positions until the next check agrees
                        self.H, self.prev = H, (kp, des)
                        self.since_check += 1
                        self.stats["unmapped"] += 1
                        self.stats["doubtful"] += 1
                        self.frames_since_mapped += 1
                        return None
        self.since_check += 1
        lost_retry = H is None and self.since_check >= self.retry_wait
        if lost_retry or self.since_check >= self.recal * self.fps:
            self.since_check = 0
            best = (None, 0)
            for kkp, kdes, KH in [k[:3] for k in self.keys] + ([k[:3] for k in self.auto_keys] if H is None else []):
                M, n = self._match(kp, des, kkp, kdes, 50)
                if M is not None and n > best[1]:
                    best = (KH @ M, n)
            Hk = best[0]
            if Hk is not None and H is None and self.auto is not None:
                sc = self.auto.check(frame, Hk, boxes, self.overlays)   # a keyframe match must still fit the lines
                if sc is not None and sc < 0.12:
                    Hk = None
                else:
                    self.stats["recovered-from-keyframe"] += 1
            Ha, q = (None, 0.0) if Hk is not None else self._auto(frame, boxes)
            if self.lost is not None:
                self.lost["searches"] += 1
                self.lost["best_score"] = max(self.lost["best_score"], round(float(q), 3))
            if Ha is not None and H is None and q < STRONG_SCORE:
                Ha = self._confirm(Ha, kp, des, ctr_grid(w, h))
            Hn = Hk if Hk is not None else Ha
            if Hn is None and H is None and self.pending is not None and self.stats["awaiting-confirmation"]:
                self.retry_wait = max(1, self.fps // 2)                     # confirm a promising fit quickly
            elif Hn is None and H is None:
                cap = self.fps if self.frames_since_mapped < 10 * self.fps else 5 * self.fps
                self.retry_wait = min(self.retry_wait * 2, cap)   # back off (1 s just after losing it, up to 5 s on long replays)
                self.stats["search-failed"] += 1
            if Hn is not None:
                self.retry_wait = max(1, self.fps // 2)
                if H is None:
                    H = Hn
                    self.stats["found"] += 1
                else:
                    gap = np.linalg.norm(to_pitch(H, ctr)[0] - to_pitch(Hn, ctr)[0])
                    if gap < 4 or Hk is not None or q >= 0.8:
                        H = Hn
                        self.stats["re-anchored"] += 1
                    else:
                        self.stats["kept"] += 1
        if H is not None:
            c = to_pitch(H, ctr)[0]
            if not (-30 < c[0] < L + 30 and -30 < c[1] < W + 30):
                H = None
        if H is None:
            self.stats["unmapped"] += 1
            self.frames_since_mapped += 1
            if self.lost is None and t is not None:
                self.lost = {"start": t, "searches": 0, "best_score": 0.0, "new": True}
        else:
            self.frames_since_mapped = 0
            self._remember(kp, des, H, w, h)
            if self.lost is not None and t is not None:
                self.segments.append({k: v for k, v in self.lost.items() if k != "new"} | {"end": t})
                self.lost = None
        self.H = H
        self.prev = (kp, des) if H is not None else None
        return H


# ---------------------------------------------------------------- teams
def torso_colour(frame, box):
    x1, y1, x2, y2 = [int(v) for v in box]
    h, w = y2 - y1, x2 - x1
    if h < 12 or w < 5:
        return None
    crop = frame[max(0, y1 + int(.15 * h)):y1 + int(.5 * h), max(0, x1 + int(.2 * w)):x2 - int(.2 * w)]
    if crop.size == 0:
        return None
    hsv = cv2.cvtColor(crop, cv2.COLOR_BGR2HSV)
    grass = (hsv[..., 0] > 30) & (hsv[..., 0] < 90) & (hsv[..., 1] > 50)
    lab = cv2.cvtColor(crop, cv2.COLOR_BGR2LAB).reshape(-1, 3)[~grass.reshape(-1)]
    if len(lab) < 10:
        return None
    return np.median(lab, axis=0)


def assign_teams(track_cols, track_x, half1_tracks, swap=False):
    """k-means (k=2) on each track's median shirt colour. Colour outliers become goalkeepers when
    they stay near a goal, otherwise referees. Returns (team, roles, cluster_centres)."""
    from sklearn.cluster import KMeans
    ids = [t for t, c in track_cols.items() if len(c) >= 5]
    team, roles = {t: "unknown" for t in track_cols}, {}
    if len(ids) < 4:
        return team, roles, {}
    feats = np.array([np.median(np.array(track_cols[t]), axis=0) for t in ids])
    km = KMeans(n_clusters=2, n_init=10, random_state=0).fit(feats)
    d = np.linalg.norm(feats - km.cluster_centers_[km.labels_], axis=1)
    cut = np.median(d) * 2.5 + 4
    names = ["away", "home"] if swap else ["home", "away"]
    # distance to the nearest team colour; only clearly different kits become keeper/referee candidates,
    # mild outliers (shadow, motion blur, small crops) stay with the nearest team
    dn = np.min(np.linalg.norm(feats[:, None, :] - km.cluster_centers_[None, :, :], axis=2), axis=1)
    for t, lab, dist, dnear in zip(ids, km.labels_, d, dn):
        team[t] = names[lab] if (dist <= cut or dnear <= 1.6 * cut) else "other"
    mean_x = {}
    for nm in ("home", "away"):
        xs = [x for t in half1_tracks if team.get(t) == nm for x in track_x.get(t, [])]
        mean_x[nm] = float(np.mean(xs)) if xs else L / 2
    left_team = "home" if mean_x["home"] < mean_x["away"] else "away"
    for t in ids:
        if team[t] == "other" and track_x.get(t):
            mx = float(np.mean(track_x[t]))
            if mx < 22:
                team[t], roles[t] = left_team, "goalkeeper"
            elif mx > L - 22:
                team[t], roles[t] = ("away" if left_team == "home" else "home"), "goalkeeper"
            else:
                team[t] = "ref"
    return team, roles, {names[i]: km.cluster_centers_[i].round(1).tolist() for i in range(2)}


# ---------------------------------------------------------------- detectors
class RFDetrDetector:
    """RF-DETR (Apache-2.0 for Nano..Large). Sizes outside Nano..Large are refused (different licence)."""

    ALLOWED = {"nano": "RFDETRNano", "small": "RFDETRSmall", "medium": "RFDETRMedium", "base": "RFDETRBase", "large": "RFDETRLarge"}

    def __init__(self, size="medium", threshold=0.3):
        import rfdetr
        if size not in self.ALLOWED:
            raise ValueError(f"RF-DETR size must be one of {sorted(self.ALLOWED)} (Apache-2.0 family).")
        cls = getattr(rfdetr, self.ALLOWED[size], None) or getattr(rfdetr, "RFDETRBase")
        self.model = cls()
        self.threshold = threshold
        try:
            from rfdetr.util.coco_classes import COCO_CLASSES
            byname = {str(v).lower(): int(k) for k, v in COCO_CLASSES.items()}
        except Exception:
            byname = {}
        self.person, self.ball = byname.get("person", 1), byname.get("sports ball", 37)
        self.name = f"rfdetr-{size}"

    def __call__(self, rgb_crops):
        from PIL import Image
        out = self.model.predict([Image.fromarray(c) for c in rgb_crops], threshold=self.threshold)
        if not isinstance(out, list):
            out = [out]
        res = []
        for det in out:
            keep = np.isin(det.class_id, [self.person, self.ball])
            cls = np.where(det.class_id[keep] == self.person, 0, 1)
            res.append((det.xyxy[keep], det.confidence[keep], cls))
        return res


class RTDetrDetector:
    """RT-DETR via Hugging Face Transformers (Apache-2.0); fallback when rfdetr cannot be installed."""

    def __init__(self, model_id="PekingU/rtdetr_r50vd_coco_o365", threshold=0.3):
        import torch
        from transformers import RTDetrForObjectDetection, RTDetrImageProcessor
        self.torch = torch
        self.dev = "cuda" if torch.cuda.is_available() else "cpu"
        self.proc = RTDetrImageProcessor.from_pretrained(model_id)
        self.model = RTDetrForObjectDetection.from_pretrained(model_id).to(self.dev).eval()
        labels = {v.lower(): int(k) for k, v in self.model.config.id2label.items()}
        self.person, self.ball = labels["person"], labels["sports ball"]
        self.threshold = threshold
        self.name = "rtdetr-r50"

    def __call__(self, rgb_crops):
        torch = self.torch
        with torch.no_grad():
            inp = self.proc(images=list(rgb_crops), return_tensors="pt").to(self.dev)
            with torch.autocast(device_type="cuda", enabled=self.dev == "cuda"):
                outputs = self.model(**inp)
            sizes = torch.tensor([c.shape[:2] for c in rgb_crops], device=self.dev)
            posts = self.proc.post_process_object_detection(outputs, target_sizes=sizes, threshold=self.threshold)
        res = []
        for p in posts:
            lab = p["labels"].cpu().numpy()
            keep = np.isin(lab, [self.person, self.ball])
            res.append((p["boxes"].float().cpu().numpy()[keep], p["scores"].float().cpu().numpy()[keep],
                        np.where(lab[keep] == self.person, 0, 1)))
        return res


def nms(boxes, scores, iou=0.5):
    if len(boxes) == 0:
        return np.zeros(0, int)
    idx = cv2.dnn.NMSBoxes([[float(b[0]), float(b[1]), float(b[2] - b[0]), float(b[3] - b[1])] for b in boxes],
                           [float(s) for s in scores], 0.0, iou)
    return np.array(idx).reshape(-1).astype(int)


def tile_spans(width, tiles):
    if tiles <= 1:
        return [(0, width)]
    tw = int(width / tiles * 1.2)
    return [(int(i * (width - tw) / (tiles - 1)), int(i * (width - tw) / (tiles - 1)) + tw) for i in range(tiles)]


def detect_frames(frames, detector, tiles):
    crops, meta = [], []
    for fi, f in enumerate(frames):
        for x0, x1 in tile_spans(f.shape[1], tiles):
            crops.append(cv2.cvtColor(f[:, x0:x1], cv2.COLOR_BGR2RGB))
            meta.append((fi, x0))
    per = [[[], [], []] for _ in frames]
    for (fi, x0), (b, s, c) in zip(meta, detector(crops)):
        b = np.array(b, dtype=np.float32).reshape(-1, 4).copy()
        b[:, [0, 2]] += x0
        per[fi][0].append(b); per[fi][1].append(np.asarray(s)); per[fi][2].append(np.asarray(c))
    out = []
    for b, s, c in per:
        b = np.concatenate(b) if b else np.zeros((0, 4)); s = np.concatenate(s) if s else np.zeros(0); c = np.concatenate(c) if c else np.zeros(0, int)
        keep = np.concatenate([np.where(c == k)[0][nms(b[c == k], s[c == k])] for k in (0, 1)]) if len(b) else np.zeros(0, int)
        out.append((b[keep], s[keep], c[keep].astype(int)))
    return out


def load_detector(name, size, threshold):
    if name == "rfdetr":
        try:
            det = RFDetrDetector(size, threshold)
            det([np.zeros((64, 64, 3), np.uint8)])          # smoke-test the API before a long run
            return det
        except Exception as err:                          # missing package or a changed API
            print(f"RF-DETR unavailable ({type(err).__name__}: {err}); falling back to RT-DETR (also Apache-2.0).")
    return RTDetrDetector(threshold=threshold)


# ---------------------------------------------------------------- main pipeline
def run(cfg):
    import supervision as sv
    os.makedirs(cfg.out_dir, exist_ok=True)
    cap = cv2.VideoCapture(cfg.video)
    if not cap.isOpened():
        raise FileNotFoundError(f"Cannot open {cfg.video}")
    vfps = cap.get(cv2.CAP_PROP_FPS) or 25
    total = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    step = max(1, round(vfps / cfg.fps))
    keyframes = []
    for t, pts in cfg.calibration:
        cap.set(cv2.CAP_PROP_POS_MSEC, t * 1000)
        ok, f = cap.read()
        if not ok:
            raise ValueError(f"Cannot read calibration frame at {t}s")
        keyframes.append((cv2.cvtColor(f, cv2.COLOR_BGR2GRAY), homography_from(pts)))
    auto = AutoCalibrator(os.path.join(cfg.out_dir, "pitch_views.npz")) if not cfg.no_auto else None
    if auto is None and not keyframes:
        raise ValueError("Automatic calibration is off and no manual calibration was given.")
    cam = CameraModel(keyframes, auto, cfg.camera, cfg.fps, cfg.recalibrate_seconds, cfg.overlay)
    detector = load_detector(cfg.detector, cfg.size, cfg.threshold)
    # supervision counts lost_track_buffer in 30 fps frames: 90 = 3 seconds
    tracker = sv.ByteTrack(frame_rate=cfg.fps, lost_track_buffer=90)

    first = int(cfg.start_seconds * vfps)
    last = total if cfg.max_seconds is None else min(total, first + int(cfg.max_seconds * vfps))
    cap.set(cv2.CAP_PROP_POS_FRAMES, first)
    tracks, cols, ball, debug = defaultdict(list), defaultdict(list), {}, {}
    diag = []
    print(f"Analysing {(last - first) / vfps / 60:.1f} min of video at {cfg.fps} frames per second…", flush=True)
    k, fidx, t0 = 0, first, time.time()
    batch = []

    def flush():
        nonlocal k
        for (f, t, fi), (boxes, scores, classes) in zip(batch, detect_frames([b[0] for b in batch], detector, cfg.tiles)):
            gray = cv2.cvtColor(f, cv2.COLOR_BGR2GRAY)
            pm = classes == 0
            H = cam.update(f, gray, boxes[pm], t)
            if cam.lost is not None and cam.lost.pop("new", False) and len(diag) < 6:
                diag.append(t)
                save_diagnostic(f, boxes[pm], t, os.path.join(cfg.out_dir, "diagnostics"), cfg.overlay)
            dets = sv.Detections(xyxy=boxes[pm].astype(np.float32), confidence=scores[pm].astype(np.float32),
                                 class_id=np.zeros(int(pm.sum()), int))
            trk = tracker.update_with_detections(dets)
            if H is not None and len(trk):
                feet = np.stack([(trk.xyxy[:, 0] + trk.xyxy[:, 2]) / 2, trk.xyxy[:, 3]], 1)
                for tid, box, (x, y) in zip(trk.tracker_id, trk.xyxy, to_pitch(H, feet)):
                    if -3 < x < L + 3 and -3 < y < W + 3:
                        tracks[int(tid)].append((t, float(x), float(y)))
                        if len(cols[int(tid)]) < 40 and k % 2 == 0:
                            c = torso_colour(f, box)
                            if c is not None:
                                cols[int(tid)].append(c)
            bm = classes == 1
            if H is not None and bm.any():
                b = boxes[bm][np.argmax(scores[bm])]
                bx, by = to_pitch(H, [((b[0] + b[2]) / 2, (b[1] + b[3]) / 2)])[0]
                if -2 < bx < L + 2 and -2 < by < W + 2:
                    ball[t] = (float(bx), float(by))
            if t - cfg.start_seconds <= cfg.debug_seconds:
                debug[k] = (fi, [(int(i), b.tolist()) for i, b in zip(trk.tracker_id, trk.xyxy)] if len(trk) else [], H)
            k += 1
        batch.clear()

    while fidx < last:
        if not cap.grab():
            break
        if (fidx - first) % step == 0:
            ok, f = cap.retrieve()
            if ok:
                batch.append((f, round(fidx / vfps, 2), fidx))
                if len(batch) == 8:
                    flush()
                    if k % (cfg.fps * 15) < 8:
                        el, done = time.time() - t0, (fidx - first) / max(1, last - first)
                        left = el / done - el if done > 0 else 0
                        print(f"{done * 100:5.1f}%  video {fidx / vfps / 60:5.1f} min  elapsed {el / 60:4.1f} min  ~{left / 60:4.1f} min left"
                              f"  pitch mapped {100 * (1 - cam.stats['unmapped'] / max(1, k)):.0f}%", flush=True)
        fidx += 1
    if batch:
        flush()
    cap.release()

    half1 = [t for t, p in tracks.items() if p and (cfg.half2_start is None or p[0][0] < cfg.half2_start)]
    team, roles, centres = assign_teams(cols, {t: [p[1] for p in v] for t, v in tracks.items()}, half1, cfg.swap_teams)
    root = ex.stitch_tracks({t: v for t, v in tracks.items()}, team)
    merged = defaultdict(list)
    for t, pts in tracks.items():
        merged[root.get(t, t)].extend(pts)
    for r in merged:
        merged[r].sort()
    meta = ex.label_tracks(merged, {r: team.get(r, "unknown") for r in merged}, {r: roles.get(r, "") for r in merged},
                           min_points=cfg.fps * 3)
    positions = [(t, r, x, y) for r, pts in merged.items() if r in meta for (t, x, y) in pts]
    times = sorted({p[0] for p in positions})
    ball = ex.fill_ball_gaps(ball, times)
    har = None
    if cfg.home_attacks_right_first_half is not None:
        har = {1: cfg.home_attacks_right_first_half, 2: not cfg.home_attacks_right_first_half}
    rows, stats = ex.build_tracking_rows(positions, ball, meta, cfg.half2_start, cfg.export_interval, har)
    csv_path = os.path.join(cfg.out_dir, "tracking.csv")
    ex.write_csv(rows, csv_path)
    raw = {"version": 1, "source": "soccer-analyst-pro autotrack", "units": "metres", "pitch": [L, W],
           "tracks": {str(r): m for r, m in meta.items()},
           "positions": [[round(t, 2), str(r), round(x, 2), round(y, 2)] for t, r, x, y in positions],
           "ball": [[round(t, 2), round(b[0], 2), round(b[1], 2)] for t, b in sorted(ball.items())]}
    with open(os.path.join(cfg.out_dir, "tracking_raw.json"), "w") as fh:
        json.dump(raw, fh, separators=(",", ":"))
    mapped = 100 * (1 - cam.stats["unmapped"] / max(1, k))
    segments = cam.finish(round(last / vfps, 2))
    report = {"video": os.path.basename(cfg.video), "frames_analysed": k, "analysis_fps": cfg.fps,
              "detector": detector.name, "pitch_mapped_percent": round(mapped, 1), "camera": dict(cam.stats),
              "raw_tracks": len(tracks), "exported_tracks": Counter(m["team"] for m in meta.values()),
              "goalkeepers": [m["label"] for m in meta.values() if m["role"] == "goalkeeper"],
              "shirt_colour_clusters_lab": centres, "ball_frames": len(ball), "csv": stats,
              "pitch_lost_segments": [{k: v for k, v in sgm.items() if k != "new"} for sgm in segments],
              "diagnostic_images": [f"diagnostics/lost_{x:.1f}s.jpg" for x in diag],
              "limitations": ["Track labels (H1, A2 …) are anonymous; players who leave the frame can reappear under a new label.",
                              "Team split is a shirt-colour estimate; check the debug video.",
                              "Positions are only measured while the pitch is mapped; replays and close-ups are skipped.",
                              "The detector is a general COCO model, not football-specific; distant players and the ball can be missed."]}
    with open(os.path.join(cfg.out_dir, "report.json"), "w") as fh:
        json.dump(report, fh, indent=2)
    print(f"Saved {csv_path}: {stats['player_rows']} player rows, {stats['ball_rows']} ball rows, {stats['timestamps']} timestamps")
    print(f"Pitch mapped in {mapped:.0f}% of analysed frames · camera {dict(cam.stats)}")
    print("Exported tracks:", dict(report["exported_tracks"]))
    for sgm in report["pitch_lost_segments"]:
        print(f"Pitch not found {sgm['start']:.1f}s to {sgm['end']:.1f}s · {sgm['searches']} searches · best fit score {sgm['best_score']:.2f}"
              " (0 = no usable lines: replay, close-up or graphic; 0.2-0.3 = nearly found)")
    if diag:
        print(f"Saved {len(diag)} diagnostic picture(s) in {os.path.join(cfg.out_dir, 'diagnostics')}")
    if cfg.truth:
        import evaluate_autotrack_positions as evp
        argv = ["--pred", os.path.join(cfg.out_dir, "tracking_raw.json"), "--truth", cfg.truth,
                "--out", os.path.join(cfg.out_dir, "accuracy.json"), "--time-offset", str(cfg.truth_time_offset)]
        argv += ["--centre-origin"] if cfg.truth_centre_origin else []
        argv += ["--auto-orient"] if cfg.truth_auto_orient else []
        print("Accuracy against the reference positions:")
        report["accuracy"] = evp.main(argv)
        with open(os.path.join(cfg.out_dir, "report.json"), "w") as fh:
            json.dump(report, fh, indent=2)
    if cfg.debug_seconds > 0:
        render_debug(cfg, debug, team, root, os.path.join(cfg.out_dir, "debug.mp4"))
    return report


def save_diagnostic(frame, boxes, t, folder, overlays):
    """When the pitch is lost, keep a picture of that moment with the detected line pixels in red."""
    from auto_pitch_calibration import line_mask
    os.makedirs(folder, exist_ok=True)
    h, w = frame.shape[:2]
    m, field_frac = line_mask(frame, boxes, (w, h), overlays=overlays)
    img = frame.copy()
    img[m > 0] = (0, 0, 255)
    cv2.putText(img, f"pitch lost at {t:.1f}s · line pixels {int((m > 0).sum())} · grass {field_frac:.0%}", (20, 40),
                cv2.FONT_HERSHEY_SIMPLEX, 1.0, (255, 255, 255), 3)
    scale = 960 / w
    cv2.imwrite(os.path.join(folder, f"lost_{t:.1f}s.jpg"), cv2.resize(img, (960, int(h * scale))), [cv2.IMWRITE_JPEG_QUALITY, 85])


def render_debug(cfg, debug, team, root, path):
    cap = cv2.VideoCapture(cfg.video)
    colours = {"home": (60, 60, 230), "away": (230, 120, 40), "ref": (0, 0, 0)}
    writer = None
    for kk in sorted(debug):
        fi, boxes, H = debug[kk]
        cap.set(cv2.CAP_PROP_POS_FRAMES, fi)
        ok, f = cap.read()
        if not ok:
            continue
        h, w = f.shape[:2]
        if writer is None:
            writer = cv2.VideoWriter(path, cv2.VideoWriter_fourcc(*"mp4v"), cfg.fps, (w, h))
        mm = np.full((int(W * 4) + 20, int(L * 4) + 20, 3), (60, 130, 70), np.uint8)
        cv2.rectangle(mm, (10, 10), (10 + int(L * 4), 10 + int(W * 4)), (255, 255, 255), 1)
        cv2.line(mm, (10 + int(L * 2), 10), (10 + int(L * 2), 10 + int(W * 4)), (255, 255, 255), 1)
        if H is not None:
            try:
                Hp = np.linalg.inv(H)
                for poly in POLYS:
                    pp = cv2.perspectiveTransform(np.float32(poly).reshape(-1, 1, 2), Hp).reshape(-1, 2)
                    if np.all(np.isfinite(pp)) and np.abs(pp).max() < 1e5:
                        cv2.polylines(f, [pp.astype(np.int32)], False, (0, 255, 255), 2)
            except np.linalg.LinAlgError:
                pass
        for tid, b in boxes:
            r = root.get(tid, tid)
            c = colours.get(team.get(r, team.get(tid)), (200, 200, 200))
            cv2.rectangle(f, (int(b[0]), int(b[1])), (int(b[2]), int(b[3])), c, 2)
            if H is not None:
                x, y = to_pitch(H, [((b[0] + b[2]) / 2, b[3])])[0]
                cv2.circle(mm, (10 + int(x * 4), 10 + int(y * 4)), 5, c, -1)
        if H is None:
            cv2.putText(f, "pitch not mapped (replay / close-up / lost)", (20, h - 20), cv2.FONT_HERSHEY_SIMPLEX, .8, (0, 0, 255), 2)
        if mm.shape[0] < h and mm.shape[1] < w:
            f[h - mm.shape[0]:h, w - mm.shape[1]:w] = mm
        writer.write(f)
    cap.release()
    if writer:
        writer.release()
        print("Saved", path)


def parse_args(argv=None):
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--video", required=True)
    p.add_argument("--out-dir", default="autotrack_output")
    p.add_argument("--fps", type=int, default=5, help="frames analysed per second of video")
    p.add_argument("--start-seconds", type=float, default=0)
    p.add_argument("--max-seconds", type=float, default=None, help="analyse only this many seconds (test run)")
    p.add_argument("--half2-start", type=float, default=None, help="video second where the 2nd half kicks off")
    p.add_argument("--camera", choices=["broadcast", "fixed"], default="broadcast")
    p.add_argument("--detector", choices=["rfdetr", "rtdetr"], default="rfdetr")
    p.add_argument("--size", default="medium", help="RF-DETR size: nano, small, medium, base or large")
    p.add_argument("--threshold", type=float, default=0.3)
    p.add_argument("--tiles", type=int, default=2)
    p.add_argument("--recalibrate-seconds", type=float, default=10)
    p.add_argument("--no-auto", action="store_true", help="disable automatic calibration (manual only)")
    p.add_argument("--calibration", default=None, help="JSON file: [[seconds, {landmark: [px, py], ...}], ...]")
    p.add_argument("--overlay", default="0,0,0.40,0.14", help="TV-graphics areas to ignore, as x0,y0,x1,y1 fractions; ';' separated")
    p.add_argument("--swap-teams", action="store_true")
    p.add_argument("--home-attacks-right-first-half", choices=["auto", "yes", "no"], default="auto")
    p.add_argument("--export-interval", type=float, default=2.0, help="seconds between exported CSV frames (keeps browser storage small)")
    p.add_argument("--debug-seconds", type=float, default=30)
    p.add_argument("--truth", default=None, help="optional reference positions CSV in metres; writes accuracy.json")
    p.add_argument("--truth-time-offset", type=float, default=0.0)
    p.add_argument("--truth-centre-origin", action="store_true")
    p.add_argument("--truth-auto-orient", action="store_true")
    cfg = p.parse_args(argv)
    cfg.overlay = [tuple(float(v) for v in part.split(",")) for part in cfg.overlay.split(";") if part.strip()]
    cfg.calibration = json.load(open(cfg.calibration)) if cfg.calibration else []
    cfg.home_attacks_right_first_half = {"auto": None, "yes": True, "no": False}[cfg.home_attacks_right_first_half]
    return cfg


if __name__ == "__main__":
    run(parse_args())
