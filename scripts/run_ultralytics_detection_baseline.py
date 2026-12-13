#!/usr/bin/env python3
"""Run a local Ultralytics YOLO checkpoint on a Soccer Performance Lab reference.

This is intended for evaluating a user-trained soccer detector on held-out
SoccerTrack v2 footage. All inference is local; no model or video is uploaded.
"""

import argparse
import hashlib
import json
import math
import sys
from pathlib import Path


def normalized_label(class_name):
    name = str(class_name).strip().lower().replace("_", " ").replace("-", " ")
    if name in {"player", "person", "goalkeeper", "goal keeper", "keeper",
                "goalie", "referee", "official"}:
        return "person"
    if name in {"ball", "sports ball", "football", "soccer ball"}:
        return "sports ball"
    return None


def yolo_result_detections(result, class_names, width, height, confidence_threshold):
    """Convert one Ultralytics Results object into normalized SPL detections."""
    boxes = getattr(result, "boxes", None)
    if boxes is None:
        return [], []
    people, other_objects = [], []
    coordinates = boxes.xyxy.cpu().tolist()
    class_ids = boxes.cls.cpu().tolist()
    scores = boxes.conf.cpu().tolist()
    raw_track_ids = getattr(boxes, "id", None)
    track_ids = raw_track_ids.cpu().tolist() if raw_track_ids is not None else [None] * len(coordinates)
    for coords, class_id, score, raw_track_id in zip(coordinates, class_ids, scores, track_ids):
        score = float(score)
        class_id = int(class_id)
        if not math.isfinite(score) or score < confidence_threshold:
            continue
        if isinstance(class_names, dict):
            class_name = class_names.get(class_id, str(class_id))
        else:
            class_name = class_names[class_id] if 0 <= class_id < len(class_names) else str(class_id)
        label = normalized_label(class_name)
        if label is None:
            continue
        if len(coords) != 4 or any(not math.isfinite(float(value)) for value in coords):
            continue
        x1, y1, x2, y2 = (float(value) for value in coords)
        x1, x2 = max(0.0, min(width, x1)), max(0.0, min(width, x2))
        y1, y2 = max(0.0, min(height, y1)), max(0.0, min(height, y2))
        if x2 <= x1 or y2 <= y1:
            continue
        percent = {
            "xmin": x1 / width * 100, "ymin": y1 / height * 100,
            "xmax": x2 / width * 100, "ymax": y2 / height * 100,
        }
        item = {
            "label": label,
            "box": [x1 / width, y1 / height, x2 / width, y2 / height],
            "boxPercent": percent,
            "confidence": score,
        }
        if label == "person" and raw_track_id is not None:
            item["trackletId"] = f"bytetrack-{int(raw_track_id)}"
        (people if label == "person" else other_objects).append(item)
    return people, other_objects


def sha256_file(path):
    digest = hashlib.sha256()
    with Path(path).open("rb") as source:
        for chunk in iter(lambda: source.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def run(weights_path, video_path, reference_path, output_path, confidence=0.25,
        imgsz=1280, tracker="greedy", max_age=2, mapx_path=None, mapy_path=None,
        tracker_config="bytetrack.yaml"):
    import cv2
    import numpy as np
    import torch
    from ultralytics import YOLO

    from run_local_detection_baseline import associate_tracks

    weights_path = Path(weights_path)
    reference = json.loads(Path(reference_path).read_text(encoding="utf-8"))
    if reference.get("format") != "soccer-performance-lab-ground-truth":
        raise ValueError("Reference file is not a Soccer Performance Lab ground-truth export")
    frames = reference.get("frames", [])
    if not frames:
        raise ValueError("Reference contains no sampled frames")
    device = "0" if torch.cuda.is_available() else "cpu"
    model = YOLO(str(weights_path))
    motion_tracker = None
    if tracker not in ("greedy", "motion", "bytetrack"):
        raise ValueError("tracker must be greedy, motion, or bytetrack")
    if tracker == "motion":
        from experimental_motion_tracker import MotionTracker
        motion_tracker = MotionTracker(max_age=max_age)

    cap = cv2.VideoCapture(str(video_path))
    if not cap.isOpened():
        raise RuntimeError(f"Could not open video: {video_path}")
    if (mapx_path is None) != (mapy_path is None):
        raise ValueError("mapx and mapy must be provided together")
    mapx = np.load(mapx_path) if mapx_path is not None else None
    mapy = np.load(mapy_path) if mapy_path is not None else None
    predictions, tracks, next_id = [], {}, 1
    next_frame_index = 0
    for frame_info in frames:
        source_frame = int(frame_info["sourceFrame"])
        from video_frame_reader import read_frame_at
        ok, image, next_frame_index = read_frame_at(
            cap, source_frame, next_frame_index, cv2.CAP_PROP_POS_FRAMES
        )
        if not ok:
            cap.release()
            raise RuntimeError(f"Could not read source frame {source_frame}")
        if mapx is not None:
            if mapx.shape[:2] != image.shape[:2] or mapy.shape[:2] != image.shape[:2]:
                cap.release()
                raise ValueError("calibration map dimensions do not match the source video")
            image = cv2.remap(image, mapx, mapy, cv2.INTER_CUBIC, borderMode=cv2.BORDER_CONSTANT)
        height, width = image.shape[:2]
        if tracker == "bytetrack":
            # Ultralytics keeps the tracker state across sampled frames when
            # persist=True. This is the football-specific benchmark's standard
            # baseline tracker; sampling cadence is identical to the reference.
            result = model.track(
                source=image, conf=confidence, imgsz=imgsz,
                device=device, verbose=False, persist=True,
                tracker=tracker_config,
            )[0]
        else:
            result = model.predict(
                source=image, conf=confidence, imgsz=imgsz,
                device=device, verbose=False,
            )[0]
        people, other_objects = yolo_result_detections(
            result, model.names, width, height, confidence
        )
        if motion_tracker is not None:
            motion_tracker.update(people)
        elif tracker == "greedy":
            people, tracks, next_id = associate_tracks(people, tracks, next_id)
        else:
            # Track IDs may be absent during ByteTrack warm-up / low-confidence
            # frames. Give those detections unique IDs rather than accidentally
            # reusing an unrelated player identity.
            for detection_index, person in enumerate(people):
                if "trackletId" not in person:
                    person["trackletId"] = (
                        f"bytetrack-untracked-{len(predictions)}-{detection_index}"
                    )
        detections = list(other_objects)
        for person in people:
            detections.append({
                "label": "person", "trackletId": person["trackletId"],
                "boxPercent": person["boxPercent"],
                "confidence": person["confidence"],
            })
        predictions.append({
            "sourceFrame": source_frame,
            "timestampSeconds": float(frame_info["timestampSeconds"]),
            "detections": detections,
        })
        print(
            f"Frame {source_frame}: {len(people)} players, "
            f"{sum(item['label'] == 'sports ball' for item in detections)} balls"
        )
    cap.release()

    output = {
        "format": "soccer-performance-lab-frame-detections",
        "version": 1,
        "model": "Ultralytics YOLO local checkpoint",
        "modelRevision": sha256_file(weights_path),
        "modelScope": "class names mapped to person/sports ball; unmapped classes omitted",
        "runtime": "ultralytics",
        "device": device,
        "confidenceThreshold": confidence,
        "imageSize": imgsz,
        "tracker": tracker,
        "trackerConfig": tracker_config if tracker == "bytetrack" else None,
        "calibration": "SoccerTrack v2 fisheye remap" if mapx is not None else None,
        "frames": predictions,
    }
    Path(output_path).write_text(
        json.dumps(output, indent=2, allow_nan=False) + "\n", encoding="utf-8"
    )
    print(f"Wrote {len(predictions)} YOLO predictions to {output_path} using {device}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--weights", required=True, type=Path, help="Local YOLO .pt checkpoint")
    parser.add_argument("--video", required=True, type=Path)
    parser.add_argument("--reference", required=True, type=Path)
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--confidence", type=float, default=0.25)
    parser.add_argument("--imgsz", type=int, default=1280)
    parser.add_argument("--tracker", choices=("greedy", "motion", "bytetrack"), default="greedy")
    parser.add_argument("--max-age", type=int, default=2)
    parser.add_argument("--mapx", type=Path, help="Optional SoccerTrack v2 fisheye remap mapx.npy")
    parser.add_argument("--mapy", type=Path, help="Optional SoccerTrack v2 fisheye remap mapy.npy")
    parser.add_argument("--tracker-config", default="bytetrack.yaml",
                        help="Ultralytics tracker YAML (used by bytetrack mode)")
    args = parser.parse_args()
    if not 0 < args.confidence < 1 or args.imgsz < 320 or args.max_age < 0:
        parser.error("confidence must be between 0 and 1, imgsz at least 320, and max-age non-negative")
    try:
        run(args.weights, args.video, args.reference, args.out,
            args.confidence, args.imgsz, args.tracker, args.max_age,
            args.mapx, args.mapy, args.tracker_config)
    except (OSError, ValueError, RuntimeError) as error:
        print(f"YOLO evaluation failed: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
