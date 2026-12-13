#!/usr/bin/env python3
"""Evaluate frame-detection exports against local, manually reviewed annotations."""

import argparse
import hashlib
import json
import math
import re
import sys
from pathlib import Path


def number(value, name):
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
        raise ValueError(f"{name} must be a finite number")
    return value


def box(value):
    if not isinstance(value, dict):
        raise ValueError("boxPercent must be an object")
    x1, y1, x2, y2 = (number(value.get(k), k) for k in ("xmin", "ymin", "xmax", "ymax"))
    if not (0 <= x1 < x2 <= 100 and 0 <= y1 < y2 <= 100):
        raise ValueError("boxPercent must be an in-frame, non-empty percentage box")
    return x1, y1, x2, y2


def iou(a, b):
    ax1, ay1, ax2, ay2 = a
    bx1, by1, bx2, by2 = b
    intersection = max(0, min(ax2, bx2) - max(ax1, bx1)) * max(0, min(ay2, by2) - max(ay1, by1))
    return intersection / ((ax2 - ax1) * (ay2 - ay1) + (bx2 - bx1) * (by2 - by1) - intersection)

def prediction_coverage(predicted_box, ignore_box):
    """Fraction of a predicted box covered by an annotated ignore region."""
    px1, py1, px2, py2 = predicted_box
    ix1, iy1, ix2, iy2 = ignore_box
    intersection = max(0, min(px2, ix2) - max(px1, ix1)) * max(0, min(py2, iy2) - max(py1, iy1))
    area = (px2 - px1) * (py2 - py1)
    return intersection / area if area > 0 else 0.0


def match_boxes(truth, predicted, threshold):
    """Maximize valid match count first, then total IoU, with optional unmatched rows."""
    rows, cols = len(truth), len(predicted)
    if not rows or not cols:
        return []
    n = rows + cols
    overlaps = [[iou(a["box"], b["box"]) for b in predicted] for a in truth]
    weights = [[(n + 1 + overlaps[i][j]) if i < rows and j < cols
                and overlaps[i][j] >= threshold else 0 for j in range(n)] for i in range(n)]
    u, v, p, way = [0.0] * (n + 1), [0.0] * (n + 1), [0] * (n + 1), [0] * (n + 1)
    for i in range(1, n + 1):
        p[0] = i
        j0, minv, used = 0, [float("inf")] * (n + 1), [False] * (n + 1)
        while True:
            used[j0] = True
            i0, delta, j1 = p[j0], float("inf"), 0
            for j in range(1, n + 1):
                if not used[j]:
                    cur = -weights[i0 - 1][j - 1] - u[i0] - v[j]
                    if cur < minv[j]:
                        minv[j], way[j] = cur, j0
                    if minv[j] < delta:
                        delta, j1 = minv[j], j
            for j in range(n + 1):
                if used[j]:
                    u[p[j]] += delta
                    v[j] -= delta
                else:
                    minv[j] -= delta
            j0 = j1
            if not p[j0]:
                break
        while j0:
            j1 = way[j0]
            p[j0] = p[j1]
            j0 = j1
    return [(p[j] - 1, j - 1) for j in range(1, cols + 1)
            if 0 < p[j] <= rows and overlaps[p[j] - 1][j - 1] >= threshold]


def read_json(path):
    with path.open(encoding="utf-8") as file:
        return json.load(file)


def validate_frames(frames, reference):
    if not isinstance(frames, list) or not frames:
        raise ValueError("frames must be a non-empty array")
    result = []
    previous = -1
    for frame in frames:
        if not isinstance(frame, dict):
            raise ValueError("frame must be an object")
        time = number(frame.get("timestampSeconds"), "timestampSeconds")
        if time < 0 or time <= previous:
            raise ValueError("frame timestamps must be non-negative and strictly increasing")
        previous = time
        objects = frame.get("objects" if reference else "detections")
        if not isinstance(objects, list):
            raise ValueError("frame objects/detections must be an array")
        converted, ids = [], set()
        for item in objects:
            if not isinstance(item, dict) or item.get("label") not in ("person", "sports ball"):
                raise ValueError("object label must be person or sports ball")
            label = item["label"]
            identity = item.get("id" if reference else "trackletId") if label == "person" else None
            if reference and label == "person" and (not isinstance(identity, str) or not identity.strip()):
                raise ValueError("each reference person needs a non-empty string id")
            if identity is not None and (not isinstance(identity, str) or not identity.strip() or identity in ids):
                raise ValueError("person IDs must be non-empty strings and unique within a frame")
            if identity is not None:
                ids.add(identity)
            converted.append({
                "label": label, "box": box(item.get("boxPercent")), "id": identity,
                "ignore": bool(item.get("ignore", False)) if reference else False,
            })
        if not reference and frame.get("detectionError") and converted:
            raise ValueError("failed inference frame cannot contain detections")
        result.append({"time": time, "objects": converted, "failed": bool(frame.get("detectionError"))})
    return result


def ratio(numerator, denominator):
    return numerator / denominator if denominator else None


def maximum_weight_assignment(weights):
    """Return a maximum-weight one-to-one assignment for a rectangular matrix."""
    rows = len(weights)
    cols = max((len(row) for row in weights), default=0)
    if not rows or not cols:
        return []
    if any(len(row) != cols for row in weights):
        raise ValueError("assignment weight matrix must be rectangular")
    size = max(rows, cols)
    maximum = max((max(row, default=0) for row in weights), default=0)
    costs = [[maximum - weights[i][j] if i < rows and j < cols else maximum
              for j in range(size)] for i in range(size)]
    u, v, p, way = [0.0] * (size + 1), [0.0] * (size + 1), [0] * (size + 1), [0] * (size + 1)
    for i in range(1, size + 1):
        p[0] = i
        j0, minv, used = 0, [float("inf")] * (size + 1), [False] * (size + 1)
        while True:
            used[j0] = True
            i0, delta, j1 = p[j0], float("inf"), 0
            for j in range(1, size + 1):
                if not used[j]:
                    current = costs[i0 - 1][j - 1] - u[i0] - v[j]
                    if current < minv[j]:
                        minv[j], way[j] = current, j0
                    if minv[j] < delta:
                        delta, j1 = minv[j], j
            for j in range(size + 1):
                if used[j]:
                    u[p[j]] += delta
                    v[j] -= delta
                else:
                    minv[j] -= delta
            j0 = j1
            if not p[j0]:
                break
        while j0:
            j1 = way[j0]
            p[j0] = p[j1]
            j0 = j1
    return [(p[j] - 1, j - 1) for j in range(1, size + 1)
            if 0 < p[j] <= rows and j <= cols]


def evaluate(reference, prediction, threshold):
    if not isinstance(reference, dict) or not isinstance(prediction, dict):
        raise ValueError("reference and prediction must be JSON objects")
    if prediction.get("format") != "soccer-performance-lab-frame-detections" or prediction.get("version") != 1:
        raise ValueError("expected a version 1 Soccer Performance Lab detection JSON export")
    truth = validate_frames(reference.get("frames"), True)
    frames = validate_frames(prediction.get("frames"), False)
    if [f["time"] for f in truth] != [f["time"] for f in frames]:
        raise ValueError("reference and export must have exactly the same ordered sampled timestamps")
    counts = {label: {"tp": 0, "fp": 0, "fn": 0,
                       "ignored_ground_truth_boxes": 0, "ignored_predictions": 0}
              for label in ("person", "sports ball")}
    previous, seen, interrupted = {}, set(), set()
    switches, fragments, tracked, matched_people, failed = 0, 0, 0, 0, 0
    ground_truth_people, predicted_people = 0, 0
    identity_pair_counts = {}
    for ref, frame in zip(truth, frames):
        if frame["failed"]:
            failed += 1
            previous, seen, interrupted = {}, set(), set()
            continue
        current, present = {}, set()
        expected_people = [o for o in ref["objects"] if o["label"] == "person" and not o["ignore"]]
        observed_people = [o for o in frame["objects"] if o["label"] == "person"]
        for label in counts:
            all_expected = [o for o in ref["objects"] if o["label"] == label]
            ignored = [o for o in all_expected if o["ignore"]]
            expected = [o for o in all_expected if not o["ignore"]]
            observed = [o for o in frame["objects"] if o["label"] == label]
            matches = match_boxes(expected, observed, threshold)
            matched_predictions = {j for _, j in matches}
            ignored_predictions = {
                j for j, item in enumerate(observed)
                if j not in matched_predictions and any(
                    prediction_coverage(item["box"], ignore_box["box"]) >= threshold
                    for ignore_box in ignored
                )
            }
            counts[label]["tp"] += len(matches)
            counts[label]["fn"] += len(expected) - len(matches)
            counts[label]["fp"] += len(observed) - len(matches) - len(ignored_predictions)
            counts[label]["ignored_ground_truth_boxes"] += len(ignored)
            counts[label]["ignored_predictions"] += len(ignored_predictions)
            if label == "person":
                ground_truth_people += len(expected_people)
                predicted_people += len(observed_people) - len(ignored_predictions)
                present = {o["id"] for o in expected}
                matched_people += len(matches)
                for i, j in matches:
                    gt, pred = expected[i]["id"], observed[j]["id"]
                    if pred is None:
                        continue
                    tracked += 1
                    current[gt] = pred
                    identity_pair_counts[(gt, pred)] = identity_pair_counts.get((gt, pred), 0) + 1
                    if gt in previous and previous[gt] != pred:
                        switches += 1
                    if gt in interrupted:
                        fragments += 1
        interrupted = (interrupted | (seen - current.keys())) & present - current.keys()
        seen = (seen | current.keys()) & present
        previous = current
    for entry in counts.values():
        entry["precision"] = ratio(entry["tp"], entry["tp"] + entry["fp"])
        entry["recall"] = ratio(entry["tp"], entry["tp"] + entry["fn"])

    gt_ids = sorted({gt for gt, _ in identity_pair_counts})
    predicted_ids = sorted({pred for _, pred in identity_pair_counts})
    identity_weights = [[identity_pair_counts.get((gt, pred), 0) for pred in predicted_ids]
                        for gt in gt_ids]
    id_true_positives = sum(identity_weights[i][j] for i, j in maximum_weight_assignment(identity_weights))
    id_false_positives = predicted_people - id_true_positives
    id_false_negatives = ground_truth_people - id_true_positives
    id_precision = ratio(id_true_positives, id_true_positives + id_false_positives)
    id_recall = ratio(id_true_positives, id_true_positives + id_false_negatives)
    id_f1 = ratio(2 * id_true_positives, 2 * id_true_positives + id_false_positives + id_false_negatives)

    shifts = prediction.get("cameraMotionShifts", [])
    if not isinstance(shifts, list):
        raise ValueError("cameraMotionShifts must be an array")
    indexed = {}
    for shift in shifts:
        if not isinstance(shift, dict) or type(shift.get("frameIndex")) is not int:
            raise ValueError("camera shift needs an integer frameIndex")
        index = shift["frameIndex"]
        if index < 0 or index >= len(frames) or index in indexed:
            raise ValueError("camera shift frameIndex is duplicate or out of range")
        indexed[index] = shift
    camera_refs = reference.get("cameraMotion", [])
    if not isinstance(camera_refs, list):
        raise ValueError("cameraMotion must be an array")
    errors, referenced = [], set()
    for shift in camera_refs:
        if not isinstance(shift, dict) or type(shift.get("frameIndex")) is not int:
            raise ValueError("camera reference needs an integer frameIndex")
        index = shift["frameIndex"]
        if index < 1 or index >= len(frames) or index in referenced:
            raise ValueError("camera reference frameIndex is duplicate or out of range")
        referenced.add(index)
        dx, dy = number(shift.get("dxPercent"), "dxPercent"), number(shift.get("dyPercent"), "dyPercent")
        estimate = indexed.get(index)
        if estimate and estimate.get("accepted") is True:
            ex, ey = number(estimate.get("dxPercent"), "dxPercent"), number(estimate.get("dyPercent"), "dyPercent")
            errors.append(math.hypot(ex - dx, ey - dy))
    return {
        "sampled_frames": len(frames), "failed_inference_frames_excluded": failed,
        "detection": counts,
        "person_tracking": {"matched_person_detections": matched_people, "matched_with_tracklet_id": tracked,
                            "tracklet_id_coverage": ratio(tracked, matched_people),
                            "identity_switches": switches if tracked else None,
                            "fragmentations": fragments if tracked else None,
                            "id_true_positives": id_true_positives,
                            "id_false_positives": id_false_positives,
                            "id_false_negatives": id_false_negatives,
                            "id_precision": id_precision,
                            "id_recall": id_recall,
                            "idf1": id_f1},
        "camera_motion": {"reference_transitions": len(referenced), "accepted_with_reference": len(errors),
                          "reference_coverage": ratio(len(errors), len(referenced)),
                          "mean_translation_error_percent": ratio(sum(errors), len(errors)),
                          "max_translation_error_percent": max(errors) if errors else None},
    }


def resolve_input_path(base_dir, value):
    """Resolve an evaluation input strictly inside the manifest directory."""
    if not isinstance(value, str) or not value.strip():
        raise ValueError("evaluation input path must be a non-empty relative path")
    candidate = Path(value)
    if candidate.is_absolute():
        raise ValueError("evaluation input paths must be relative to the manifest directory")
    base = Path(base_dir).resolve()
    try:
        resolved = (base / candidate).resolve(strict=True)
    except (OSError, RuntimeError) as error:
        raise ValueError(f"evaluation input path is unavailable: {value}") from error
    if not resolved.is_relative_to(base):
        raise ValueError("evaluation input path resolves outside the manifest directory")
    if not resolved.is_file():
        raise ValueError("evaluation input path must refer to a regular file")
    return resolved


def run_manifest(path, threshold):
    manifest = read_json(path)
    if not isinstance(manifest, dict):
        raise ValueError("manifest must be a JSON object")
    entries = manifest.get("matches")
    if not isinstance(entries, list) or not entries:
        raise ValueError("manifest matches must be a non-empty array")
    results, match_ids, video_hashes = [], set(), set()
    for entry in entries:
        if not isinstance(entry, dict):
            raise ValueError("match entry must be an object")
        match_id, split = entry.get("match_id"), entry.get("split")
        if not isinstance(match_id, str) or not match_id.strip() or match_id in match_ids:
            raise ValueError("match_id must be a unique, non-empty string")
        if split not in ("train", "validation", "test"):
            raise ValueError("split must be train, validation, or test")
        match_ids.add(match_id)
        provenance = {}
        for key in ("dataset", "dataset_revision", "rights", "annotation_revision", "app_revision", "video_sha256"):
            value = entry.get(key)
            if not isinstance(value, str) or not value.strip():
                raise ValueError(f"{key} must be a non-empty string")
            provenance[key] = value
        if not re.fullmatch(r"[a-fA-F0-9]{64}", provenance["video_sha256"]):
            raise ValueError("video_sha256 must be a SHA-256 hex digest")
        video_hash = provenance["video_sha256"].lower()
        if video_hash in video_hashes:
            raise ValueError("video_sha256 must be unique across match entries")
        video_hashes.add(video_hash)
        files, digests = [], {}
        for key in ("annotations", "predictions"):
            value = entry.get(key)
            if not isinstance(value, str) or not value.strip():
                raise ValueError(f"{key} must be a file path")
            content = resolve_input_path(path.parent, value).read_bytes()
            files.append(json.loads(content))
            digests[key + "_sha256"] = hashlib.sha256(content).hexdigest()
        metrics = evaluate(*files, threshold)
        export = files[1]
        metadata = {key: export.get(key) for key in
                    ("model", "modelRevision", "runtime", "device", "confidenceThreshold")}
        results.append({"match_id": match_id, "split": split, "provenance": provenance,
                        "input_hashes": digests, "export_metadata": metadata, **metrics})
    return {"iou_threshold": threshold, "matches": results}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest", type=Path, help="Local evaluation manifest JSON")
    parser.add_argument("--iou", type=float, default=0.5, help="Minimum bounding-box IoU (default: 0.5)")
    args = parser.parse_args()
    try:
        if not math.isfinite(args.iou) or not 0 < args.iou <= 1:
            raise ValueError("IoU threshold must be greater than 0 and at most 1")
        print(json.dumps(run_manifest(args.manifest, args.iou), indent=2, allow_nan=False))
    except (OSError, ValueError, TypeError, json.JSONDecodeError) as error:
        print(f"Evaluation failed: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
