#!/usr/bin/env python3
"""Report per-player detection and tracklet consistency from labeled frame exports.

This is an offline diagnostic. It does not assign real-world player identities:
reference IDs are annotation labels supplied with the ground truth.
"""
import argparse
import json
import sys
from pathlib import Path

from evaluate_video_tracking import match_boxes, validate_frames


def diagnose(reference, prediction, iou_threshold=0.5):
    if isinstance(iou_threshold, bool) or not isinstance(iou_threshold, (int, float)) or not 0 < iou_threshold <= 1:
        raise ValueError("IoU threshold must be greater than 0 and at most 1")
    if not isinstance(reference, dict) or not isinstance(prediction, dict):
        raise ValueError("reference and prediction must be JSON objects")
    if prediction.get("format") != "soccer-performance-lab-frame-detections" or prediction.get("version") != 1:
        raise ValueError("expected a version 1 Soccer Performance Lab detection JSON export")

    truth = validate_frames(reference.get("frames"), True)
    frames = validate_frames(prediction.get("frames"), False)
    if [frame["time"] for frame in truth] != [frame["time"] for frame in frames]:
        raise ValueError("reference and export must have exactly the same ordered sampled timestamps")

    stats = {}
    for expected_frame, observed_frame in zip(truth, frames):
        expected = [obj for obj in expected_frame["objects"] if obj["label"] == "person"]
        observed = [obj for obj in observed_frame["objects"] if obj["label"] == "person"]
        expected_ids = {obj["id"] for obj in expected}
        for obj in expected:
            stats.setdefault(obj["id"], {
                "reference_observations": 0, "evaluated_reference_observations": 0, "matched_detections": 0,
                "matched_with_tracklet_id": 0, "tracklet_ids": {},
                "identity_switches": 0, "fragmentations": 0,
                "_previous_tracklet": None, "_seen": False, "_interrupted": False,
            })
            stats[obj["id"]]["reference_observations"] += 1

        # A failed inference frame breaks continuity, matching the main evaluator.
        if observed_frame["failed"]:
            for item in stats.values():
                item["_previous_tracklet"] = None
                item["_seen"] = False
                item["_interrupted"] = False
            continue

        for obj in expected:
            stats[obj["id"]]["evaluated_reference_observations"] += 1

        matches = match_boxes(expected, observed, iou_threshold)
        matched_tracklets = {}
        for expected_index, observed_index in matches:
            player_id = expected[expected_index]["id"]
            detection = observed[observed_index]
            item = stats[player_id]
            item["matched_detections"] += 1
            tracklet = detection["id"]
            if tracklet is None:
                continue
            item["matched_with_tracklet_id"] += 1
            item["tracklet_ids"][tracklet] = item["tracklet_ids"].get(tracklet, 0) + 1
            if item["_previous_tracklet"] is not None and item["_previous_tracklet"] != tracklet:
                item["identity_switches"] += 1
            if item["_interrupted"]:
                item["fragmentations"] += 1
            matched_tracklets[player_id] = tracklet

        # Switches require matches in adjacent successful frames. A missed visible
        # observation can create a fragmentation, but not an identity switch.
        for player_id, item in stats.items():
            if player_id not in expected_ids:
                item["_previous_tracklet"] = None
                item["_seen"] = False
                item["_interrupted"] = False
            elif player_id in matched_tracklets:
                item["_previous_tracklet"] = matched_tracklets[player_id]
                item["_seen"] = True
                item["_interrupted"] = False
            else:
                if item["_seen"]:
                    item["_interrupted"] = True
                item["_previous_tracklet"] = None

    players = []
    for player_id, item in sorted(stats.items()):
        tracked = item["matched_with_tracklet_id"]
        total = item["evaluated_reference_observations"]
        tracklets = item["tracklet_ids"]
        clean = {key: value for key, value in item.items() if not key.startswith("_")}
        clean.update({
            "detection_recall": item["matched_detections"] / total if total else None,
            "tracklet_id_coverage": tracked / item["matched_detections"] if item["matched_detections"] else None,
            "unique_tracklet_ids": len(tracklets),
            "dominant_tracklet": max(tracklets, key=tracklets.get) if tracklets else None,
            "dominant_tracklet_purity": max(tracklets.values()) / tracked if tracked else None,
        })
        players.append({"reference_player_id": player_id, **clean})

    return {
        "iou_threshold": iou_threshold,
        "player_count": len(players),
        "players": players,
        "interpretation": "Reference player IDs come from annotations. Metrics diagnose tracker consistency; they do not prove real-world identity.",
    }

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("reference", type=Path, help="Manually reviewed ground-truth JSON")
    parser.add_argument("predictions", type=Path, help="Saved detector prediction JSON")
    parser.add_argument("--iou", type=float, default=0.5, help="Minimum box IoU (default: 0.5)")
    parser.add_argument("--out", type=Path, help="Optional JSON output path")
    args = parser.parse_args()
    try:
        result = diagnose(json.loads(args.reference.read_text(encoding="utf-8")),
                          json.loads(args.predictions.read_text(encoding="utf-8")), args.iou)
        rendered = json.dumps(result, indent=2, allow_nan=False) + "\n"
        if args.out:
            args.out.write_text(rendered, encoding="utf-8")
        print(rendered, end="")
    except (OSError, ValueError, TypeError, json.JSONDecodeError) as error:
        print(f"Player tracking diagnosis failed: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
