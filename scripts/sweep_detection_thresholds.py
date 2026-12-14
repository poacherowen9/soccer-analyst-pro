#!/usr/bin/env python3
"""Sweep detector confidence thresholds against a labeled tracking reference.

This reuses one saved prediction export, so threshold comparisons do not require
re-running the detector. It reports detection quality and identity metrics at
each threshold. It does not select a production threshold automatically.
"""
import argparse
import json
import math
import sys
from pathlib import Path

from evaluate_video_tracking import evaluate


def filtered_prediction(prediction, threshold):
    """Return a copy containing only detections with valid confidence >= threshold."""
    if not isinstance(prediction, dict) or not isinstance(prediction.get("frames"), list):
        raise ValueError("prediction must contain a frames array")
    result = dict(prediction)
    result["frames"] = []
    for frame in prediction["frames"]:
        if not isinstance(frame, dict) or not isinstance(frame.get("detections"), list):
            raise ValueError("each prediction frame must contain a detections array")
        filtered = []
        for detection in frame["detections"]:
            if not isinstance(detection, dict):
                raise ValueError("each detection must be an object")
            score = detection.get("confidence")
            if isinstance(score, bool) or not isinstance(score, (int, float)) or not math.isfinite(score):
                raise ValueError("every detection must have a finite numeric confidence")
            if not 0 <= score <= 1:
                raise ValueError("detection confidence must be between 0 and 1")
            if score >= threshold:
                filtered.append(detection)
        result["frames"].append({**frame, "detections": filtered})
    return result


def f1(precision, recall):
    if precision is None or recall is None or precision + recall == 0:
        return None
    return 2 * precision * recall / (precision + recall)


def sweep(reference, prediction, thresholds, iou_threshold=0.5):
    if not thresholds:
        raise ValueError("at least one confidence threshold is required")
    if len(set(thresholds)) != len(thresholds):
        raise ValueError("confidence thresholds must be unique")
    rows = []
    for threshold in thresholds:
        if isinstance(threshold, bool) or not isinstance(threshold, (int, float)) or not math.isfinite(threshold) or not 0 <= threshold <= 1:
            raise ValueError("confidence thresholds must be finite numbers from 0 to 1")
        metrics = evaluate(reference, filtered_prediction(prediction, threshold), iou_threshold)
        people = metrics["detection"]["person"]
        ball = metrics["detection"]["sports ball"]
        tracking = metrics["person_tracking"]
        rows.append({
            "confidence_threshold": threshold,
            "person": {**people, "f1": f1(people["precision"], people["recall"])},
            "sports_ball": {**ball, "f1": f1(ball["precision"], ball["recall"])},
            "person_tracking": {
                "idf1": tracking["idf1"],
                "identity_switches": tracking["identity_switches"],
                "fragmentations": tracking["fragmentations"],
                "tracklet_id_coverage": tracking["tracklet_id_coverage"],
            },
        })
    return {"iou_threshold": iou_threshold, "thresholds": rows}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("reference", type=Path, help="Manually reviewed ground-truth JSON")
    parser.add_argument("predictions", type=Path, help="Saved detector prediction JSON")
    parser.add_argument("--thresholds", default="0.10,0.20,0.30,0.35,0.40,0.50,0.60,0.70,0.80,0.90",
                        help="Comma-separated confidence thresholds (default: 0.10 through 0.90)")
    parser.add_argument("--iou", type=float, default=0.5, help="Box IoU match threshold")
    parser.add_argument("--out", type=Path, help="Optional JSON output path")
    args = parser.parse_args()
    try:
        thresholds = [float(value.strip()) for value in args.thresholds.split(",") if value.strip()]
        if not math.isfinite(args.iou) or not 0 < args.iou <= 1:
            raise ValueError("IoU threshold must be greater than 0 and at most 1")
        reference = json.loads(args.reference.read_text(encoding="utf-8"))
        prediction = json.loads(args.predictions.read_text(encoding="utf-8"))
        result = sweep(reference, prediction, thresholds, args.iou)
        rendered = json.dumps(result, indent=2, allow_nan=False) + "\n"
        if args.out:
            args.out.write_text(rendered, encoding="utf-8")
        print(rendered, end="")
    except (OSError, ValueError, TypeError, json.JSONDecodeError) as error:
        print(f"Threshold sweep failed: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
