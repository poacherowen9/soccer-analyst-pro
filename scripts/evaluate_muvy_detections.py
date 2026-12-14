#!/usr/bin/env python3
"""Evaluate browser detections against MUVY's frame-level soccer annotations.

MUVY annotations are manually reviewed YOLO-World proposals, not independent
human-drawn ground truth. Treat these results as a cross-view stress test, not
as a definitive accuracy benchmark or a player-identity/tracking score.
"""

import argparse
import json
import math
import sys
from pathlib import Path

from evaluate_video_tracking import match_boxes, validate_frames

PERSON_CLASSES = {"player", "goalkeeper", "referee", "person playing"}
BALL_CLASSES = {"sports ball", "sports_ball"}


def read_video_info(path):
    values = {}
    for line in Path(path).read_text(encoding="utf-8").splitlines():
        if "=" in line:
            key, value = line.split("=", 1)
            values[key.strip()] = value.strip()
    try:
        fps = float(values["FPS"])
        width = int(values["imWidth"])
        height = int(values["imHeight"])
        frame_count = int(values["numFrames"])
    except (KeyError, ValueError) as error:
        raise ValueError("video_info.txt must contain numeric FPS, imWidth, imHeight and numFrames") from error
    if not all(math.isfinite(v) and v > 0 for v in (fps, width, height, frame_count)):
        raise ValueError("MUVY video dimensions, FPS and frame count must be positive")
    return fps, width, height, frame_count


def load_muvy_reference(info_path, detections_path, stride=1):
    if type(stride) is not int or stride < 1:
        raise ValueError("stride must be a positive integer")
    fps, width, height, frame_count = read_video_info(info_path)
    sampled_ids = list(range(1, frame_count + 1, stride))
    sampled = set(sampled_ids)
    by_frame = {frame_id: {"person": [], "sports ball": []} for frame_id in sampled_ids}

    with Path(detections_path).open(encoding="utf-8") as source:
        for line_number, line in enumerate(source, start=1):
            stripped = line.strip()
            if not stripped or stripped.lower().startswith("frame_id"):
                continue
            parts = stripped.split()
            # MUVY uses both one-token labels (e.g. goalkeeper) and
            # two-token labels (e.g. "person playing", "sports ball").
            if len(parts) == 9:
                class_name = " ".join(parts[2:4])
                confidence_index, box_start = 4, 5
            elif len(parts) == 8:
                class_name = parts[2]
                confidence_index, box_start = 3, 4
            else:
                raise ValueError(f"detections_info row {line_number} has an unsupported field layout")
            try:
                frame_id = int(parts[0])
                confidence = float(parts[confidence_index])
                x1, y1, x2, y2 = (float(value) for value in parts[box_start:box_start + 4])
            except ValueError as error:
                raise ValueError(f"invalid numeric value in detections_info row {line_number}") from error
            if not all(math.isfinite(value) for value in (confidence, x1, y1, x2, y2)):
                raise ValueError(f"non-finite value in detections_info row {line_number}")
            if frame_id < 1 or frame_id > frame_count:
                raise ValueError(f"frame_id out of range in detections_info row {line_number}")
            if frame_id not in sampled:
                continue
            class_name = class_name.strip().lower()
            if class_name in PERSON_CLASSES:
                label = "person"
            elif class_name in BALL_CLASSES:
                label = "sports ball"
            else:
                continue
            x1, x2 = max(0.0, min(width, x1)), max(0.0, min(width, x2))
            y1, y2 = max(0.0, min(height, y1)), max(0.0, min(height, y2))
            if x2 <= x1 or y2 <= y1:
                continue
            by_frame[frame_id][label].append({
                "box": (x1 / width * 100, y1 / height * 100,
                        x2 / width * 100, y2 / height * 100)
            })

    frames = []
    for frame_id in sampled_ids:
        frames.append({
            "time": (frame_id - 1) / fps,
            "source_frame": frame_id - 1,
            "objects": by_frame[frame_id],
        })
    return {"fps": fps, "width": width, "height": height, "frame_count": frame_count,
            "stride": stride, "frames": frames}


def evaluate_muvy(reference, prediction, iou_threshold=0.5):
    if not isinstance(prediction, dict) or prediction.get("format") != "soccer-performance-lab-frame-detections" or prediction.get("version") != 1:
        raise ValueError("expected a version 1 Soccer Performance Lab detection export")
    if not math.isfinite(iou_threshold) or not 0 < iou_threshold <= 1:
        raise ValueError("IoU threshold must be greater than 0 and at most 1")
    predicted = validate_frames(prediction.get("frames"), False)
    truth_frames = reference["frames"]
    if [frame["time"] for frame in truth_frames] != [frame["time"] for frame in predicted]:
        raise ValueError("MUVY reference and prediction must have exactly the same ordered sampled timestamps")

    counts = {label: {"tp": 0, "fp": 0, "fn": 0} for label in ("person", "sports ball")}
    for truth_frame, predicted_frame in zip(truth_frames, predicted):
        if predicted_frame["failed"]:
            continue
        for label in counts:
            expected = truth_frame["objects"][label]
            observed = [item for item in predicted_frame["objects"] if item["label"] == label]
            matches = match_boxes(expected, observed, iou_threshold)
            counts[label]["tp"] += len(matches)
            counts[label]["fn"] += len(expected) - len(matches)
            counts[label]["fp"] += len(observed) - len(matches)

    for metrics in counts.values():
        tp, fp, fn = metrics["tp"], metrics["fp"], metrics["fn"]
        metrics["precision"] = tp / (tp + fp) if tp + fp else None
        metrics["recall"] = tp / (tp + fn) if tp + fn else None
        p, r = metrics["precision"], metrics["recall"]
        metrics["f1"] = 2 * p * r / (p + r) if p is not None and r is not None and p + r else None

    return {
        "benchmark": "MUVY supplementary detection stress test",
        "annotation_caveat": "MUVY labels are manually reviewed YOLO-World detections, not independent human-drawn ground truth.",
        "sampled_frames": len(truth_frames),
        "iou_threshold": iou_threshold,
        "detection": counts,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--video-info", type=Path, required=True)
    parser.add_argument("--annotations", type=Path, required=True, help="MUVY detections_info.txt")
    parser.add_argument("--predictions", type=Path, required=True, help="App frame-detection JSON export")
    parser.add_argument("--stride", type=int, default=1, help="Evaluate every Nth source frame, starting at frame 1")
    parser.add_argument("--iou", type=float, default=0.5)
    args = parser.parse_args()
    try:
        reference = load_muvy_reference(args.video_info, args.annotations, args.stride)
        prediction = json.loads(args.predictions.read_text(encoding="utf-8"))
        print(json.dumps(evaluate_muvy(reference, prediction, args.iou), indent=2, allow_nan=False))
    except (OSError, ValueError, TypeError, json.JSONDecodeError) as error:
        print(f"MUVY evaluation failed: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
