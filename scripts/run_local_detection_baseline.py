#!/usr/bin/env python3
"""Run a free local COCO-pretrained person/ball detector on benchmark frames.

Uses torchvision's pretrained Faster R-CNN MobileNetV3 model. Weights are
downloaded by torchvision at first run; inference is local. This is a baseline,
not a soccer-specialist detector. Person track IDs use a deliberately simple
IoU/centre-distance association and must be treated as provisional.
"""
import argparse
import json
import math
import sys
from pathlib import Path


def box_iou(a, b):
    ax1, ay1, ax2, ay2 = a
    bx1, by1, bx2, by2 = b
    iw = max(0.0, min(ax2, bx2) - max(ax1, bx1))
    ih = max(0.0, min(ay2, by2) - max(ay1, by1))
    inter = iw * ih
    area_a = max(0.0, ax2 - ax1) * max(0.0, ay2 - ay1)
    area_b = max(0.0, bx2 - bx1) * max(0.0, by2 - by1)
    union = area_a + area_b - inter
    return inter / union if union else 0.0


def associate_tracks(detections, tracks, next_id, max_center_distance=0.035):
    """Greedy one-to-one person association; return detections, tracks, next ID."""
    candidates = []
    for di, det in enumerate(detections):
        x1, y1, x2, y2 = det["box"]
        dcx, dcy = (x1 + x2) / 2, (y1 + y2) / 2
        for tid, track in tracks.items():
            tx1, ty1, tx2, ty2 = track["box"]
            tcx, tcy = (tx1 + tx2) / 2, (ty1 + ty2) / 2
            distance = math.hypot(dcx - tcx, dcy - tcy)
            overlap = box_iou(det["box"], track["box"])
            if overlap >= 0.05 or distance <= max_center_distance:
                candidates.append((overlap + max(0.0, 1 - distance / max_center_distance) * 0.15, di, tid))
    used_dets, used_tracks = set(), set()
    for _, di, tid in sorted(candidates, reverse=True):
        if di not in used_dets and tid not in used_tracks:
            detections[di]["trackletId"] = tid
            used_dets.add(di)
            used_tracks.add(tid)
    for di, det in enumerate(detections):
        if di not in used_dets:
            det["trackletId"] = f"person-{next_id:04d}"
            next_id += 1
    new_tracks = {d["trackletId"]: {"box": d["box"]} for d in detections}
    return detections, new_tracks, next_id


def run(video_path, reference_path, output_path, confidence=0.35, max_side=1600, tracker="greedy", max_age=2, mapx_path=None, mapy_path=None):
    import cv2
    import numpy as np
    import torch
    from torchvision.models.detection import (
        FasterRCNN_MobileNet_V3_Large_320_FPN_Weights,
        fasterrcnn_mobilenet_v3_large_320_fpn,
    )

    reference = json.loads(Path(reference_path).read_text(encoding="utf-8"))
    if reference.get("format") != "soccer-performance-lab-ground-truth":
        raise ValueError("Reference file is not a Soccer Performance Lab ground-truth export")
    frames = reference.get("frames", [])
    if not frames:
        raise ValueError("Reference contains no sampled frames")
    device = "cuda" if torch.cuda.is_available() else "cpu"
    weights = FasterRCNN_MobileNet_V3_Large_320_FPN_Weights.DEFAULT
    model = fasterrcnn_mobilenet_v3_large_320_fpn(weights=weights).to(device).eval()
    cap = cv2.VideoCapture(str(video_path))
    if not cap.isOpened():
        raise RuntimeError(f"Could not open video: {video_path}")
    fps = cap.get(cv2.CAP_PROP_FPS)
    if fps <= 0:
        raise RuntimeError("Video has invalid FPS")
    if (mapx_path is None) != (mapy_path is None):
        raise ValueError("mapx and mapy must be provided together")
    mapx = np.load(mapx_path) if mapx_path is not None else None
    mapy = np.load(mapy_path) if mapy_path is not None else None
    predictions, tracks, next_id = [], {}, 1
    next_frame_index = 0
    motion_tracker = None
    if tracker == "motion":
        sys.path.insert(0, str(Path(__file__).resolve().parent))
        from experimental_motion_tracker import MotionTracker
        motion_tracker = MotionTracker(max_age=max_age)
    for frame_info in frames:
        source_frame = int(frame_info["sourceFrame"])
        from video_frame_reader import read_frame_at
        ok, bgr, next_frame_index = read_frame_at(
            cap, source_frame, next_frame_index, cv2.CAP_PROP_POS_FRAMES
        )
        if not ok:
            cap.release()
            raise RuntimeError(f"Could not read source frame {source_frame}")
        if mapx is not None:
            if mapx.shape[:2] != bgr.shape[:2] or mapy.shape[:2] != bgr.shape[:2]:
                cap.release()
                raise ValueError("calibration map dimensions do not match the source video")
            bgr = cv2.remap(bgr, mapx, mapy, cv2.INTER_CUBIC, borderMode=cv2.BORDER_CONSTANT)
        height, width = bgr.shape[:2]
        scale = min(1.0, max_side / max(height, width))
        if scale < 1:
            bgr = cv2.resize(bgr, (round(width * scale), round(height * scale)), interpolation=cv2.INTER_AREA)
        rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
        tensor = torch.from_numpy(np.ascontiguousarray(rgb)).permute(2, 0, 1).float() / 255.0
        with torch.inference_mode():
            result = model([tensor.to(device)])[0]
        detected_people, objects = [], []
        for box, label, score in zip(result["boxes"].cpu(), result["labels"].cpu(), result["scores"].cpu()):
            score = float(score)
            label = int(label)
            if score < confidence or label not in (1, 37):
                continue
            x1, y1, x2, y2 = [float(v) / scale for v in box.tolist()]
            x1, x2 = max(0.0, min(width, x1)), max(0.0, min(width, x2))
            y1, y2 = max(0.0, min(height, y1)), max(0.0, min(height, y2))
            if x2 <= x1 or y2 <= y1:
                continue
            pct = {"xmin": x1 / width * 100, "ymin": y1 / height * 100,
                   "xmax": x2 / width * 100, "ymax": y2 / height * 100}
            if label == 1:
                detected_people.append({"label": "person", "box": [x1/width, y1/height, x2/width, y2/height],
                                        "boxPercent": pct, "confidence": score})
            else:
                objects.append({"label": "sports ball", "boxPercent": pct, "confidence": score})
        if motion_tracker is not None:
            motion_tracker.update(detected_people)
        else:
            detected_people, tracks, next_id = associate_tracks(detected_people, tracks, next_id)
        for person in detected_people:
            objects.append({"label": "person", "trackletId": person["trackletId"],
                            "boxPercent": person["boxPercent"], "confidence": person["confidence"]})
        predictions.append({"sourceFrame": source_frame,
                            "timestampSeconds": float(frame_info["timestampSeconds"]),
                            "detections": objects})
        print(f"Frame {source_frame}: {len(detected_people)} people, "
              f"{sum(o['label'] == 'sports ball' for o in objects)} balls")
    cap.release()
    output = {"format": "soccer-performance-lab-frame-detections", "version": 1,
              "model": "torchvision Faster R-CNN MobileNetV3 Large 320 FPN (COCO)",
              "modelScope": "generic COCO person/sports-ball baseline; not soccer-specialist",
              "tracker": ("motion-predictive global association; experimental provisional IDs" if tracker == "motion" else "greedy IoU/centre-distance association; provisional IDs"),
              "device": device, "confidenceThreshold": confidence,
              "calibration": "SoccerTrack v2 fisheye remap" if mapx is not None else None,
              "frames": predictions}
    Path(output_path).write_text(json.dumps(output, indent=2, allow_nan=False) + "\n", encoding="utf-8")
    print(f"Wrote {len(predictions)} prediction frames to {output_path} using {device}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--video", required=True, type=Path)
    parser.add_argument("--reference", required=True, type=Path)
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--confidence", type=float, default=0.35)
    parser.add_argument("--max-side", type=int, default=1600)
    parser.add_argument("--tracker", choices=("greedy", "motion"), default="greedy", help="motion is experimental; compare against the greedy baseline")
    parser.add_argument("--max-age", type=int, default=2, help="frames to retain unmatched motion tracks")
    parser.add_argument("--mapx", type=Path, help="Optional SoccerTrack v2 fisheye remap mapx.npy")
    parser.add_argument("--mapy", type=Path, help="Optional SoccerTrack v2 fisheye remap mapy.npy")
    args = parser.parse_args()
    if not 0 < args.confidence < 1 or args.max_side < 320:
        parser.error("confidence must be between 0 and 1 and max-side at least 320")
    if args.max_age < 0:
        parser.error("max-age must be non-negative")
    try:
        run(args.video, args.reference, args.out, args.confidence, args.max_side,
            args.tracker, args.max_age, args.mapx, args.mapy)
    except (OSError, ValueError, RuntimeError) as error:
        parser.error(str(error))


if __name__ == "__main__":
    main()
