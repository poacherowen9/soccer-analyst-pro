#!/usr/bin/env python3
"""Export open IDSSE/Sportec tracking data to Soccer Performance Lab CSV.

This is a pitch-space tactical-data import, not a video detector benchmark.
The upstream IDSSE dataset is CC BY 4.0 and contains no match video.
"""
import argparse
import csv
import json
import math
from pathlib import Path


MATCH_IDS = {
    "J03WMX", "J03WN1", "J03WPY", "J03WOH",
    "J03WQQ", "J03WOY", "J03WR9",
}


def _side(team):
    if team is None:
        return None
    ground = getattr(team, "ground", None)
    value = getattr(ground, "value", ground)
    value = str(value).strip().lower()
    return value if value in {"home", "away"} else None


def pitch_to_app_coordinates(x, y, pitch_dimensions):
    """Map Kloppy's metric x=length/y=width axes to the app's portrait pitch."""
    x, y = float(x), float(y)
    if not math.isfinite(x) or not math.isfinite(y):
        return None
    x_dim, y_dim = pitch_dimensions.x_dim, pitch_dimensions.y_dim
    bounds = (x_dim.min, x_dim.max, y_dim.min, y_dim.max)
    if any(value is None or not math.isfinite(float(value)) for value in bounds):
        raise ValueError("pitch dimensions must define finite x/y min and max")
    x_min, x_max, y_min, y_max = map(float, bounds)
    if x_max <= x_min or y_max <= y_min:
        raise ValueError("pitch dimension ranges must be positive")
    if x < x_min or x > x_max or y < y_min or y > y_max:
        return None
    # Kloppy x follows pitch length, y follows pitch width. The website's
    # portrait board uses width horizontally and length vertically.
    app_x = (y - y_min) / (y_max - y_min)
    app_y = (x - x_min) / (x_max - x_min)
    return round(app_x, 6), round(app_y, 6)


def frame_to_rows(frame, pitch_dimensions, match_start):
    """Convert one Kloppy Frame into long-form website tracking rows."""
    elapsed = frame.time - match_start
    timestamp = elapsed.total_seconds()
    if not math.isfinite(timestamp) or timestamp < 0:
        raise ValueError("frame time must be finite and not precede match start")
    timestamp_text = f"{timestamp:.3f}"
    state = getattr(frame.ball_state, "value", frame.ball_state)
    ball_alive = str(state or "").strip().lower() == "alive"
    # Kloppy currently maps every Sportec BallPossession value other than 1 to
    # the away team, including missing/unknown values. Do not treat that lossy
    # fallback as ground-truth possession. Keep the field blank so the website
    # can apply its separately labelled proximity estimate when appropriate.
    possession_team = ""
    rows = []

    for player, player_data in frame.players_data.items():
        side = _side(getattr(player, "team", None))
        point = getattr(player_data, "coordinates", None)
        if side is None or point is None:
            continue
        coordinates = pitch_to_app_coordinates(point.x, point.y, pitch_dimensions)
        if coordinates is None:
            continue
        player_id = str(getattr(player, "player_id", "")).strip()
        if not player_id:
            continue
        jersey = getattr(player, "jersey_no", "")
        rows.append({
            "timestamp": timestamp_text,
            "player_id": player_id,
            "team": side,
            "x": coordinates[0],
            "y": coordinates[1],
            "jersey": "" if jersey is None else str(jersey),
            "role": "",
            "possession_team": possession_team,
        })

    ball = getattr(frame, "ball_coordinates", None)
    if ball is not None:
        coordinates = pitch_to_app_coordinates(ball.x, ball.y, pitch_dimensions)
        if coordinates is not None:
            rows.append({
                "timestamp": timestamp_text,
                "player_id": "ball",
                "team": "ball",
                "x": coordinates[0],
                "y": coordinates[1],
                "jersey": "",
                "role": "ball",
                "possession_team": possession_team,
            })
    return rows


def export_dataset(dataset, output_path, start_seconds=None, end_seconds=None,
                   match_id=None, target_fps=None):
    if start_seconds is not None and (not math.isfinite(start_seconds) or start_seconds < 0):
        raise ValueError("start_seconds must be a non-negative finite number")
    if end_seconds is not None and (not math.isfinite(end_seconds) or end_seconds <= 0):
        raise ValueError("end_seconds must be a positive finite number")
    if start_seconds is not None and end_seconds is not None and end_seconds <= start_seconds:
        raise ValueError("end_seconds must be greater than start_seconds")

    metadata = dataset.metadata
    if not metadata.periods:
        raise ValueError("tracking dataset has no match periods")
    match_start = metadata.periods[0].start_time
    pitch_dimensions = metadata.pitch_dimensions
    output_path = Path(output_path)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    fields = [
        "timestamp", "player_id", "team", "x", "y", "jersey", "role",
        "possession_team",
    ]
    counts = {"frames": 0, "player_rows": 0, "ball_rows": 0}
    with output_path.open("w", newline="", encoding="utf-8") as target:
        writer = csv.DictWriter(target, fieldnames=fields)
        writer.writeheader()
        for frame in dataset.frames:
            elapsed = (frame.time - match_start).total_seconds()
            if start_seconds is not None and elapsed < start_seconds:
                continue
            if end_seconds is not None and elapsed >= end_seconds:
                continue
            counts["frames"] += 1
            for row in frame_to_rows(frame, pitch_dimensions, match_start):
                writer.writerow(row)
                if row["player_id"] == "ball":
                    counts["ball_rows"] += 1
                else:
                    counts["player_rows"] += 1

    if counts["player_rows"] == 0:
        raise RuntimeError("No player rows exported. Check the selected match and Kloppy coordinate data.")

    teams = [
        {"name": team.name, "side": _side(team)}
        for team in metadata.teams
    ]
    sidecar = {
        "source": "IDSSE Sportec Open Tracking & Event Data",
        "match_id": match_id or metadata.game_id,
        "provider_game_id": metadata.game_id,
        "license": "CC BY 4.0",
        "citation": "Bassek et al. (2025), Scientific Data 12:195, DOI 10.1038/s41597-025-04505-y",
        "coordinates": "Kloppy Sportec centre-origin metric coordinates (x=length, y=width) mapped to normalized portrait pitch coordinates",
        "possession": "Not exported: Kloppy currently maps non-home Sportec possession values, including potentially unknown values, to away; website proximity estimates remain separately labelled",
        "source_frame_rate_hz": metadata.frame_rate,
        "sample_rate_hz": target_fps,
        "teams": teams,
        **counts,
    }
    output_path.with_suffix(output_path.suffix + ".metadata.json").write_text(
        json.dumps(sidecar, indent=2) + "\n", encoding="utf-8"
    )
    return sidecar


def kloppy_sampling_ratio(target_fps, source_fps=25.0):
    """Kloppy's sample_rate is a fraction of source FPS, not a Hz value."""
    if not math.isfinite(target_fps) or target_fps <= 0:
        raise ValueError("target_fps must be positive and finite")
    if not math.isfinite(source_fps) or source_fps <= 0:
        raise ValueError("source_fps must be positive and finite")
    if target_fps > source_fps:
        raise ValueError("target_fps cannot exceed source_fps")
    return target_fps / source_fps


def load_open_dataset(match_id, target_fps):
    try:
        from kloppy import sportec
    except ImportError as error:
        raise RuntimeError("Install the free Kloppy package first: pip install kloppy") from error
    return sportec.load_open_tracking_data(
        match_id=match_id,
        # Kloppy treats sample_rate as a fraction of source FPS, not Hz.
        sample_rate=kloppy_sampling_ratio(target_fps),
        coordinates="sportec",
        only_alive=False,
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--match-id", choices=sorted(MATCH_IDS), default="J03WMX")
    parser.add_argument("--target-fps", type=float, default=5.0,
                        help="Output sampling frequency in Hz (default: 5; source data is 25 Hz)")
    parser.add_argument("--start-seconds", type=float, default=None)
    parser.add_argument("--end-seconds", type=float, default=None,
                        help="Exclusive end time; omit to export the complete match")
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    if not math.isfinite(args.target_fps) or not 0 < args.target_fps <= 25:
        parser.error("--target-fps must be greater than 0 and no more than the 25 Hz source rate")
    try:
        dataset = load_open_dataset(args.match_id, args.target_fps)
        result = export_dataset(
            dataset, args.out, args.start_seconds, args.end_seconds,
            match_id=args.match_id, target_fps=args.target_fps
        )
        print(json.dumps({"output": str(args.out), **result}, indent=2))
    except (OSError, ValueError, RuntimeError) as error:
        parser.error(str(error))


if __name__ == "__main__":
    main()
