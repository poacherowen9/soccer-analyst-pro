#!/usr/bin/env python3
"""Run deterministic synthetic stress tests for Soccer Performance Lab trackers.

This perturbs annotated person boxes with controlled misses, coordinate noise and
false positives, then compares association strategies against the untouched
reference. Results are synthetic diagnostics, never real-footage accuracy claims.
"""
import argparse
import json
import math
import random
import statistics
import sys
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(SCRIPT_DIR))
from evaluate_video_tracking import evaluate
from run_local_detection_baseline import associate_tracks
from experimental_motion_tracker import MotionTracker


SCENARIOS = {
    "mild": {"miss_rate": 0.05, "jitter": 0.002, "false_positive_rate": 0.02},
    "moderate": {"miss_rate": 0.15, "jitter": 0.006, "false_positive_rate": 0.05},
    "severe": {"miss_rate": 0.30, "jitter": 0.012, "false_positive_rate": 0.10},
}


def _validate_rate(value, name, allow_zero=True):
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
        raise ValueError(f"{name} must be a finite number")
    if value < 0 or value > 1 or (not allow_zero and value == 0):
        raise ValueError(f"{name} must be between 0 and 1")


def _jitter_box(box, rng, jitter):
    x1, y1, x2, y2 = box
    cx, cy = (x1 + x2) / 2, (y1 + y2) / 2
    width, height = x2 - x1, y2 - y1
    cx += rng.uniform(-jitter, jitter)
    cy += rng.uniform(-jitter, jitter)
    width *= 1 + rng.uniform(-jitter * 4, jitter * 4)
    height *= 1 + rng.uniform(-jitter * 4, jitter * 4)
    width, height = max(0.002, width), max(0.002, height)
    cx = min(1 - width / 2, max(width / 2, cx))
    cy = min(1 - height / 2, max(height / 2, cy))
    return [cx - width / 2, cy - height / 2, cx + width / 2, cy + height / 2]


def build_synthetic_prediction(reference, tracker_name, seed=0, miss_rate=0.0,
                                jitter=0.0, false_positive_rate=0.0,
                                max_age=2):
    """Create one reproducible perturbed run; the reference is never modified."""
    if tracker_name not in ("greedy", "motion"):
        raise ValueError("tracker_name must be greedy or motion")
    _validate_rate(miss_rate, "miss_rate")
    _validate_rate(false_positive_rate, "false_positive_rate")
    _validate_rate(jitter, "jitter")
    if isinstance(max_age, bool) or not isinstance(max_age, int) or max_age < 0:
        raise ValueError("max_age must be a non-negative integer")
    frames = reference.get("frames")
    if not isinstance(frames, list) or not frames:
        raise ValueError("reference must contain a non-empty frames array")

    rng = random.Random(seed)
    motion = MotionTracker(max_age=max_age) if tracker_name == "motion" else None
    greedy_tracks, next_id = {}, 1
    output_frames = []

    for frame in frames:
        detections = []
        people = [obj for obj in frame.get("objects", [])
                  if obj.get("label") == "person" and not obj.get("ignore", False)]
        for obj in people:
            if rng.random() < miss_rate:
                continue
            p = obj["boxPercent"]
            box = [p["xmin"] / 100, p["ymin"] / 100,
                   p["xmax"] / 100, p["ymax"] / 100]
            detections.append({"label": "person",
                               "box": _jitter_box(box, rng, jitter),
                               "confidence": 1.0})

        # Add a reproducible number of false detections proportional to visible
        # annotated players. They have no ground-truth identity.
        expected_fp = len(people) * false_positive_rate
        fp_count = int(expected_fp)
        if rng.random() < expected_fp - fp_count:
            fp_count += 1
        for _ in range(fp_count):
            width = rng.uniform(0.012, 0.045)
            height = rng.uniform(0.035, 0.11)
            x1 = rng.uniform(0, 1 - width)
            y1 = rng.uniform(0, 1 - height)
            detections.append({"label": "person",
                               "box": [x1, y1, x1 + width, y1 + height],
                               "confidence": 1.0})

        if motion is not None:
            detections = motion.update(detections)
        else:
            detections, greedy_tracks, next_id = associate_tracks(
                detections, greedy_tracks, next_id
            )

        serialized = []
        for det in detections:
            x1, y1, x2, y2 = det["box"]
            serialized.append({
                "label": "person",
                "trackletId": det["trackletId"],
                "boxPercent": {"xmin": x1 * 100, "ymin": y1 * 100,
                               "xmax": x2 * 100, "ymax": y2 * 100},
                "confidence": det["confidence"],
            })
        output_frames.append({
            "timestampSeconds": frame["timestampSeconds"],
            "detections": serialized,
        })

    return {
        "format": "soccer-performance-lab-frame-detections",
        "version": 1,
        "model": "synthetic perturbed ground-truth boxes (not a detector)",
        "modelScope": "controlled association stress test only",
        "tracker": tracker_name,
        "synthetic": True,
        "seed": seed,
        "perturbations": {"miss_rate": miss_rate, "jitter": jitter,
                          "false_positive_rate": false_positive_rate},
        "frames": output_frames,
    }


def run_scenario(reference, tracker_name, seed, miss_rate, jitter,
                 false_positive_rate, iou_threshold=0.5, max_age=2):
    prediction = build_synthetic_prediction(
        reference, tracker_name, seed, miss_rate, jitter,
        false_positive_rate, max_age
    )
    return evaluate(reference, prediction, iou_threshold)


def _mean(values):
    usable = [v for v in values if isinstance(v, (int, float)) and math.isfinite(v)]
    return statistics.mean(usable) if usable else None


def run_sweep(reference, seeds, iou_threshold=0.5, max_age=2,
              scenarios=None):
    selected = scenarios or SCENARIOS
    results = []
    for scenario_name, settings in selected.items():
        for tracker_name in ("greedy", "motion"):
            runs = [run_scenario(reference, tracker_name, seed,
                                 settings["miss_rate"], settings["jitter"],
                                 settings["false_positive_rate"],
                                 iou_threshold, max_age)
                    for seed in seeds]
            metrics = {
                "person_precision": _mean([r["detection"]["person"]["precision"] for r in runs]),
                "person_recall": _mean([r["detection"]["person"]["recall"] for r in runs]),
                "idf1": _mean([r["person_tracking"]["idf1"] for r in runs]),
                "identity_switches": _mean([r["person_tracking"]["identity_switches"] for r in runs]),
                "fragmentations": _mean([r["person_tracking"]["fragmentations"] for r in runs]),
            }
            results.append({"scenario": scenario_name, "tracker": tracker_name,
                            "settings": settings, "seed_count": len(seeds),
                            "mean_metrics": metrics, "runs": runs})
    return {
        "format": "soccer-performance-lab-synthetic-tracker-stress-test",
        "version": 1,
        "warning": "Synthetic perturbation results are not real-footage accuracy and must not be used as a held-out match score.",
        "iou_threshold": iou_threshold,
        "seeds": seeds,
        "max_age": max_age,
        "results": results,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--reference", required=True, type=Path,
                        help="Version 1 manually reviewed ground-truth JSON")
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--seeds", default="0,1,2,3,4",
                        help="Comma-separated deterministic random seeds")
    parser.add_argument("--iou", type=float, default=0.5)
    parser.add_argument("--max-age", type=int, default=2)
    args = parser.parse_args()
    try:
        if not math.isfinite(args.iou) or not 0 < args.iou <= 1:
            raise ValueError("iou must be greater than 0 and at most 1")
        seeds = [int(value.strip()) for value in args.seeds.split(",") if value.strip()]
        if not seeds or len(seeds) != len(set(seeds)):
            raise ValueError("seeds must contain at least one unique integer")
        if args.max_age < 0:
            raise ValueError("max-age must be non-negative")
        reference = json.loads(args.reference.read_text(encoding="utf-8"))
        if reference.get("format") != "soccer-performance-lab-ground-truth":
            raise ValueError("reference is not a Soccer Performance Lab ground-truth export")
        report = run_sweep(reference, seeds, args.iou, args.max_age)
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(json.dumps(report, indent=2, allow_nan=False) + "\n",
                            encoding="utf-8")
        print(f"Wrote {len(report['results'])} synthetic tracker comparisons to {args.out}")
        print(report["warning"])
    except (OSError, ValueError, TypeError, KeyError, json.JSONDecodeError) as error:
        print(f"Synthetic stress test failed: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
