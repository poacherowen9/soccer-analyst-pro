#!/usr/bin/env python3
"""Stream SoccerTrack v2 GSR annotations into Soccer Performance Lab tracking CSV.

The exporter uses pitch-space positions, not bbox_image. This is a tactical-data
adapter for the website's local tracking analyzer, not an image-space detector
or MOT benchmark. It supports the actual released SoccerNet-COCO JSON object
and the older documented flat-record array.
"""
import argparse
import csv
import json
import math
import sys
from pathlib import Path


def image_id_to_frame_index(image_id):
    """Return zero-based frame index for actual COCO string IDs or legacy integers."""
    if isinstance(image_id, str) and len(image_id) >= 6 and image_id[-6:].isdigit():
        return int(image_id[-6:]) - 1
    try:
        value = int(image_id)
    except (TypeError, ValueError) as error:
        raise ValueError(f"invalid GSR image_id: {image_id!r}") from error
    if value < 0:
        raise ValueError("GSR image_id must be non-negative")
    return value


def pitch_to_app_coordinates(x_pitch, y_pitch):
    """Map centre-origin GSR metres (105m x 68m) to normalized portrait pitch x/y in 0..1."""
    x_pitch, y_pitch = float(x_pitch), float(y_pitch)
    if not math.isfinite(x_pitch) or not math.isfinite(y_pitch):
        raise ValueError("pitch coordinates must be finite")
    # The website's tactical board uses the 68m width horizontally and 105m
    # length vertically. Attack direction can be selected in the UI.
    app_x = (y_pitch + 34.0) / 68.0
    app_y = (x_pitch + 52.5) / 105.0
    if not (0 <= app_x <= 1 and 0 <= app_y <= 1):
        return None
    # Emit 0..1 values: the website importer reliably expands these to 0..100,
    # including players very close to the pitch origin/boundaries.
    return round(app_x, 6), round(app_y, 6)


def annotation_to_tracking_row(annotation, categories, fps=25.0, stride_frames=5,
                               max_seconds=30.0, left_team="home"):
    if left_team not in {"home", "away"}:
        raise ValueError("left_team must be home or away")
    image_id = annotation.get("image_id")
    frame_index = image_id_to_frame_index(image_id)
    if frame_index % stride_frames:
        return None
    timestamp = frame_index / fps
    if timestamp >= max_seconds:
        return None

    bbox = annotation.get("bbox_pitch") or {}
    if isinstance(bbox, dict):
        x_pitch = bbox.get("x_bottom_middle", annotation.get("x"))
        y_pitch = bbox.get("y_bottom_middle", annotation.get("y"))
    else:
        # The older documented flat schema stores the foot point at top-level x/y
        # and bbox_pitch as [left, top, width, height].
        x_pitch = annotation.get("x")
        y_pitch = annotation.get("y")
        if (x_pitch is None or y_pitch is None) and isinstance(bbox, (list, tuple)) and len(bbox) >= 4:
            x_pitch = float(bbox[0]) + float(bbox[2]) / 2
            y_pitch = float(bbox[1]) + float(bbox[3])
    if x_pitch is None or y_pitch is None:
        return None
    try:
        coordinates = pitch_to_app_coordinates(x_pitch, y_pitch)
    except (TypeError, ValueError):
        return None
    if coordinates is None:
        return None

    category = str(categories.get(annotation.get("category_id"), "")).strip().lower()
    attrs = annotation.get("attributes") or {}
    if not isinstance(attrs, dict):
        attrs = {}
    role = str(attrs.get("role") or annotation.get("role") or category).strip().lower()
    is_ball = category in {"ball", "sports ball", "football"} or role in {"ball", "sports ball"}
    if is_ball:
        return {
            "timestamp": f"{timestamp:.3f}", "player_id": "ball", "team": "ball",
            "x": coordinates[0], "y": coordinates[1], "jersey": "",
            "role": "ball", "possession_team": "",
        }

    if role not in {"player", "goalkeeper"}:
        return None
    # The actual released COCO-style files use attributes.team; the older
    # documented schema calls the same left/right value team_side.
    team_side = str(
        attrs.get("team") or attrs.get("team_side")
        or annotation.get("team") or annotation.get("team_side") or ""
    ).strip().lower()
    right_team = "away" if left_team == "home" else "home"
    team = {"left": left_team, "right": right_team}.get(team_side)
    if not team:
        return None
    jersey = attrs.get("jersey", attrs.get("jersey_number",
                         annotation.get("jersey_number", "")))
    player_id = attrs.get("player_id", annotation.get("player_id"))
    if player_id is None or str(player_id).strip() == "":
        track_id = annotation.get("track_id")
        if track_id is not None:
            player_id = f"track-{track_id}"
        elif jersey is not None and str(jersey).strip() != "":
            player_id = f"{team_side}-jersey-{jersey}"
        else:
            # COCO annotation id is unique per frame, not a persistent player ID.
            return None
    return {
        "timestamp": f"{timestamp:.3f}", "player_id": str(player_id),
        "team": team, "x": coordinates[0], "y": coordinates[1],
        "jersey": "" if jersey is None else str(jersey),
        "role": role, "possession_team": "",
    }


def _is_legacy_array(path):
    with Path(path).open("rb") as source:
        first = source.read(1)
        while first and first in b" \t\r\n":
            first = source.read(1)
    return first == b"["


def load_category_map(path):
    """Read categories without loading the multi-GB annotations."""
    if _is_legacy_array(path):
        return {}
    try:
        import ijson
    except ImportError as error:
        raise RuntimeError("Install the free 'ijson' package first: pip install ijson") from error
    categories = {}
    with Path(path).open("rb") as source:
        for category in ijson.items(source, "categories.item"):
            categories[category.get("id")] = category.get("name", "")
    return categories


def iter_annotations(path):
    try:
        import ijson
    except ImportError as error:
        raise RuntimeError("Install the free 'ijson' package first: pip install ijson") from error
    prefix = "item" if _is_legacy_array(path) else "annotations.item"
    with Path(path).open("rb") as source:
        yield from ijson.items(source, prefix)


def export_gsr_csv(input_path, output_path, fps=25.0, stride_frames=5,
                   max_seconds=30.0, left_team="home"):
    if left_team not in {"home", "away"}:
        raise ValueError("left_team must be home or away")
    if fps <= 0 or not math.isfinite(fps):
        raise ValueError("fps must be a positive finite number")
    if stride_frames <= 0:
        raise ValueError("stride_frames must be a positive integer")
    if max_seconds < 0 or not math.isfinite(max_seconds):
        raise ValueError("max_seconds must be a non-negative finite number")

    categories = load_category_map(input_path)
    output_path = Path(output_path)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    fields = ["timestamp", "player_id", "team", "x", "y", "jersey", "role", "possession_team"]
    seen = set()
    counts = {"player_rows": 0, "ball_rows": 0, "skipped_duplicates": 0}
    with output_path.open("w", newline="", encoding="utf-8") as target:
        writer = csv.DictWriter(target, fieldnames=fields)
        writer.writeheader()
        for annotation in iter_annotations(input_path):
            row = annotation_to_tracking_row(
                annotation, categories, fps, stride_frames, max_seconds, left_team
            )
            if row is None:
                continue
            key = (row["timestamp"], row["player_id"])
            if key in seen:
                counts["skipped_duplicates"] += 1
                continue
            seen.add(key)
            writer.writerow(row)
            counts["ball_rows" if row["player_id"] == "ball" else "player_rows"] += 1
    if counts["player_rows"] == 0:
        raise RuntimeError("No usable player rows found. Check GSR schema, match half, and time window.")
    return counts


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", required=True, type=Path, help="GSR JSON for one match half")
    parser.add_argument("--out", required=True, type=Path, help="Website-compatible tracking CSV")
    parser.add_argument("--fps", type=float, default=25.0)
    parser.add_argument("--stride-frames", type=int, default=5, help="5 means 5 fps from 25 fps footage")
    parser.add_argument("--max-seconds", type=float, default=30.0)
    parser.add_argument("--left-team", choices=("home", "away"), default="home",
                        help="Which website team label should receive GSR team_side=left")
    args = parser.parse_args()
    try:
        counts = export_gsr_csv(
            args.input, args.out, args.fps, args.stride_frames, args.max_seconds,
            args.left_team
        )
        print(json.dumps({"output": str(args.out), **counts}, indent=2))
    except (OSError, ValueError, RuntimeError) as error:
        parser.error(str(error))


if __name__ == "__main__":
    main()
