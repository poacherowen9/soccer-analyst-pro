#!/usr/bin/env python3
"""Stream SoccerTrack v2 GSR annotations into Soccer Performance Lab tracking CSV.

The released GSR files are multi-gigabyte COCO-style JSON objects. This tool
uses ijson so it never loads the full file into memory. It samples one frame
every N seconds and writes only player/goalkeeper pitch coordinates.

Install: python -m pip install ijson
"""
from __future__ import annotations

import argparse
import csv
import json
import sys
from pathlib import Path
from typing import Any, TextIO

FPS = 25
PITCH_LENGTH_M = 105.0
PITCH_WIDTH_M = 68.0


def frame_number(image_id: Any) -> int | None:
    """Return the one-based frame number from SoccerTrack's prefixed image ID."""
    raw = str(image_id or "")
    suffix = raw[-6:] if len(raw) >= 6 else raw
    try:
        value = int(suffix)
    except (TypeError, ValueError):
        return None
    return value if value > 0 else None


def convert_annotation(record: dict[str, Any], left_team: str) -> dict[str, Any] | None:
    """Convert one shipped SoccerTrack object annotation to app CSV coordinates."""
    if record.get("supercategory") != "object":
        return None
    attrs = record.get("attributes") or {}
    role = str(attrs.get("role") or "").lower()
    if role not in {"player", "goalkeeper"}:
        return None
    side = str(attrs.get("team") or "").lower()
    if side not in {"left", "right"}:
        return None
    pitch = record.get("bbox_pitch") or {}
    try:
        x_m = float(pitch["x_bottom_middle"])
        y_m = float(pitch["y_bottom_middle"])
    except (KeyError, TypeError, ValueError):
        return None
    if not (-60 <= x_m <= 60 and -40 <= y_m <= 40):
        return None
    frame = frame_number(record.get("image_id"))
    if frame is None:
        return None
    mapped_side = left_team if side == "left" else ("opp" if left_team == "ours" else "ours")
    player_id = attrs.get("player_id")
    track_id = record.get("track_id")
    identity = player_id if player_id not in (None, "") else track_id
    if identity in (None, ""):
        return None
    return {
        "timestamp": (frame - 1) / FPS,
        "player_id": str(identity),
        "team": mapped_side,
        "x": (x_m + PITCH_LENGTH_M / 2) / PITCH_LENGTH_M,
        "y": (PITCH_WIDTH_M / 2 - y_m) / PITCH_WIDTH_M,
        "jersey": attrs.get("jersey") or "",
        "role": role,
        "source_track_id": track_id if track_id is not None else "",
        "source_team_side": side,
    }


def stream_convert(source: Path, destination: Path, sample_seconds: float, left_team: str) -> int:
    try:
        import ijson  # type: ignore
    except ImportError as exc:
        raise RuntimeError("Missing dependency. Install it with: python -m pip install ijson") from exc
    if sample_seconds <= 0:
        raise ValueError("sample_seconds must be greater than zero")
    interval = max(1, round(sample_seconds * FPS))
    destination.parent.mkdir(parents=True, exist_ok=True)
    count = 0
    with source.open("rb") as input_file, destination.open("w", newline="", encoding="utf-8") as output_file:
        writer = csv.DictWriter(output_file, fieldnames=[
            "timestamp", "player_id", "team", "x", "y", "jersey", "role",
            "source_track_id", "source_team_side",
        ])
        writer.writeheader()
        for record in ijson.items(input_file, "annotations.item"):
            if not isinstance(record, dict):
                continue
            frame = frame_number(record.get("image_id"))
            if frame is None or (frame - 1) % interval != 0:
                continue
            row = convert_annotation(record, left_team)
            if row is not None:
                writer.writerow(row)
                count += 1
    return count


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="SoccerTrack v2 GSR half JSON file")
    parser.add_argument("destination", type=Path, help="Output CSV for Soccer Performance Lab")
    parser.add_argument("--sample-seconds", type=float, default=5.0, help="Sampling interval (default: 5 seconds)")
    parser.add_argument("--left-team", choices=("ours", "opp"), default="ours",
                        help="Which team the dataset's left side represents in this half (default: ours)")
    args = parser.parse_args()
    try:
        count = stream_convert(args.source, args.destination, args.sample_seconds, args.left_team)
    except (OSError, ValueError, RuntimeError) as exc:
        print(f"Conversion failed: {exc}", file=sys.stderr)
        return 1
    print(f"Wrote {count:,} player observations to {args.destination}")
    print("Important: left/right are pitch sides, not permanent team identities. Set --left-team separately for each half.")
    print("Attribution required: SoccerTrack v2 by Atom Scott et al., CC BY 4.0.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
