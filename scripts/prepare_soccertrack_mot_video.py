#!/usr/bin/env python3
"""Prepare a calibrated first-half SoccerTrack v2 MOT video without a full re-encode.

The official MOT baseline evaluates on the calibrated (undistorted) panorama.
This helper trims the raw match using the released padding_info.csv, then
reproduces SoccerTrack v2's fisheye remap from its pitch keypoints. The inference
runners apply mapx/mapy to sampled frames in memory, avoiding a second large MP4.
"""
import argparse
import csv
import json
import math
import subprocess
from pathlib import Path


def load_padding_info(path):
    with Path(path).open(newline="", encoding="utf-8-sig") as source:
        rows = list(csv.DictReader(source))
    if len(rows) != 2:
        raise ValueError("padding_info.csv must contain exactly two half rows")
    required = {"Event Period", "Padding", "Start Match Time", "End Match Time"}
    for row in rows:
        missing = required.difference(row)
        if missing:
            raise ValueError(f"padding_info.csv is missing columns: {sorted(missing)}")
    first = [row for row in rows if row["Event Period"].strip().upper() == "FIRST_HALF"]
    if len(first) != 1:
        raise ValueError("padding_info.csv must contain exactly one FIRST_HALF row")
    return first[0]


def compute_trim_window(row):
    """Return the official SoccerTrack v2 first-half trim start and duration in seconds."""
    try:
        padding = float(row["Padding"]) / 1000.0
        start_match = float(row["Start Match Time"]) / 1000.0
        end_match = float(row["End Match Time"]) / 1000.0
    except (TypeError, ValueError, KeyError) as error:
        raise ValueError("padding row contains invalid millisecond values") from error
    if not all(math.isfinite(v) for v in (padding, start_match, end_match)):
        raise ValueError("padding row values must be finite")
    duration = end_match - start_match
    if padding < 0 or start_match < 0 or duration <= 0:
        raise ValueError("padding/start must be non-negative and end time must exceed start time")
    return padding, duration


def trim_first_half(raw_video, padding_info, output_video):
    """Use the same ffmpeg stream-copy trim window as the official dataset pipeline."""
    raw_video = Path(raw_video)
    output_video = Path(output_video)
    if not raw_video.is_file():
        raise FileNotFoundError(f"raw match video not found: {raw_video}")
    row = load_padding_info(padding_info)
    start_seconds, duration_seconds = compute_trim_window(row)
    output_video.parent.mkdir(parents=True, exist_ok=True)
    command = [
        "ffmpeg", "-i", str(raw_video), "-ss", f"{start_seconds:.6f}",
        "-t", f"{duration_seconds:.6f}", "-c", "copy", str(output_video), "-y",
    ]
    subprocess.run(command, check=True, capture_output=True, text=True)
    if not output_video.is_file() or output_video.stat().st_size == 0:
        raise RuntimeError("ffmpeg did not create the first-half video")
    return output_video


def validate_undistorted_keypoints(points, width, height,
                                   min_width_fraction=0.35,
                                   min_inside_fraction=0.95):
    """Reject collapsed or mostly off-canvas calibration maps."""
    points = [(float(point[0]), float(point[1])) for point in points]
    if not points or width <= 0 or height <= 0:
        raise ValueError("calibration keypoints and positive canvas dimensions are required")
    spread_x = max(point[0] for point in points) - min(point[0] for point in points)
    inside = sum(0 <= x < width and 0 <= y < height for x, y in points) / len(points)
    spread_fraction = spread_x / width
    if spread_fraction < min_width_fraction:
        raise ValueError(
            f"undistorted pitch spans only {spread_fraction:.1%} of frame width; "
            f"minimum is {min_width_fraction:.1%} (possible collapsed calibration)"
        )
    if inside < min_inside_fraction:
        raise ValueError(
            f"only {inside:.1%} of calibration keypoints are inside the output canvas; "
            f"minimum is {min_inside_fraction:.1%}"
        )
    return {"pitch_width_fraction": spread_fraction, "keypoints_inside": inside}


def generate_undistortion_maps(match_id, keypoints_path, video_path, output_dir,
                               max_rms=50.0):
    """Reproduce the released SoccerTrack v2 fisheye remap for valid MOT matches."""
    import cv2
    import numpy as np

    keypoints_path = Path(keypoints_path)
    video_path = Path(video_path)
    output_dir = Path(output_dir)
    if not keypoints_path.is_file():
        raise FileNotFoundError(f"keypoints JSON not found: {keypoints_path}")
    if not video_path.is_file():
        raise FileNotFoundError(f"video not found: {video_path}")

    data = json.loads(keypoints_path.read_text(encoding="utf-8"))
    if not isinstance(data, dict) or len(data) < 10:
        raise ValueError("keypoints JSON must contain a non-empty pitch-to-image mapping")
    keys = list(data)
    try:
        pitch_points = np.array(
            [[*map(float, key.strip("()").split(","))] for key in keys],
            dtype=np.float32,
        )
        image_points = np.array(list(data.values()), dtype=np.float32)
    except (TypeError, ValueError) as error:
        raise ValueError("invalid numeric pitch keypoints") from error
    if image_points.shape != (len(keys), 2) or not np.isfinite(image_points).all():
        raise ValueError("keypoints must be finite 2D image coordinates")

    cap = cv2.VideoCapture(str(video_path))
    if not cap.isOpened():
        raise RuntimeError(f"could not open video for calibration: {video_path}")
    ok, frame = cap.read()
    cap.release()
    if not ok:
        raise RuntimeError("could not read first frame for calibration dimensions")
    height, width = frame.shape[:2]

    object_points = np.concatenate(
        [pitch_points, np.zeros((len(pitch_points), 1), dtype=np.float32)], axis=1
    ).reshape(-1, 1, 3)
    image_points = image_points.reshape(-1, 1, 2)
    camera = np.zeros((3, 3), dtype=np.float64)
    distortion = np.zeros((4, 1), dtype=np.float64)
    flags = (
        cv2.fisheye.CALIB_RECOMPUTE_EXTRINSIC
        + cv2.fisheye.CALIB_FIX_SKEW
        + cv2.fisheye.CALIB_CHECK_COND
        + cv2.fisheye.CALIB_FIX_K3
        + cv2.fisheye.CALIB_FIX_K4
    )
    criteria = (cv2.TermCriteria_COUNT + cv2.TermCriteria_EPS, 100, 1e-6)
    try:
        rms, camera, distortion, rvecs, tvecs = cv2.fisheye.calibrate(
            [object_points], [image_points], (width, height),
            camera, distortion, None, None, flags=flags, criteria=criteria,
        )
    except cv2.error as error:
        raise ValueError(f"fisheye calibration rejected keypoints: {error}") from error
    if not math.isfinite(float(rms)) or rms > max_rms:
        raise ValueError(
            f"calibration RMS {rms:.2f}px exceeds safety limit {max_rms:.2f}px"
        )

    new_camera = cv2.fisheye.estimateNewCameraMatrixForUndistortRectify(
        camera, distortion, (width, height), np.eye(3), balance=1,
    )
    undistorted_keypoints = cv2.fisheye.undistortPoints(
        image_points, camera, distortion, P=new_camera,
    ).reshape(-1, 2)
    geometry = validate_undistorted_keypoints(undistorted_keypoints, width, height)
    mapx, mapy = cv2.fisheye.initUndistortRectifyMap(
        camera, distortion, np.eye(3), new_camera, (width, height), cv2.CV_16SC2,
    )
    output_dir.mkdir(parents=True, exist_ok=True)
    mapx_path = output_dir / f"{match_id}_mapx.npy"
    mapy_path = output_dir / f"{match_id}_mapy.npy"
    np.save(mapx_path, mapx)
    np.save(mapy_path, mapy)
    np.savez(
        output_dir / f"{match_id}_camera_intrinsics.npz",
        K=camera, D=distortion, Knew=new_camera,
        rvecs=np.array(rvecs, dtype=object),
        tvecs=np.array(tvecs, dtype=object), rms=rms,
    )
    return {
        "mapx": mapx_path, "mapy": mapy_path,
        "width": width, "height": height, "rms": float(rms), **geometry,
    }


def prepare_first_half(match_id, raw_video, padding_info, keypoints_path, output_dir):
    output_dir = Path(output_dir)
    half_video = trim_first_half(
        raw_video, padding_info, output_dir / f"{match_id}_panorama_1st_half.mp4"
    )
    calibration = generate_undistortion_maps(
        match_id, keypoints_path, half_video, output_dir / "calibration",
    )
    return {"video": half_video, **calibration}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--match", required=True)
    parser.add_argument("--raw-video", required=True, type=Path)
    parser.add_argument("--padding-info", required=True, type=Path)
    parser.add_argument("--keypoints", required=True, type=Path)
    parser.add_argument("--out-dir", required=True, type=Path)
    args = parser.parse_args()
    try:
        result = prepare_first_half(
            args.match, args.raw_video, args.padding_info, args.keypoints, args.out_dir
        )
        print(json.dumps({k: str(v) if isinstance(v, Path) else v for k, v in result.items()}, indent=2))
    except (OSError, ValueError, RuntimeError, subprocess.CalledProcessError) as error:
        parser.error(str(error))


if __name__ == "__main__":
    main()
