#!/usr/bin/env python3
"""Preflight a video + MOTChallenge annotation pair before benchmarking it.

This checks that the video metadata matches seqinfo.ini, that the video decodes
at both ends, and that the annotation file is internally consistent. It does
not establish dataset licensing or prove that annotations are semantically
correct; those require separate provenance and visual review.
"""

import argparse
import csv
import json
import math
from pathlib import Path

from prepare_soccertrack_benchmark import load_sequence_info


def _integer(value, label, line_number):
    number = float(value)
    if not math.isfinite(number) or not number.is_integer():
        raise ValueError(f"{label} must be a finite integer in GT row {line_number}")
    return int(number)


def inspect_mot_annotations(gt_path, sequence_length, width, height, frame_index_base=None):
    if frame_index_base not in (None, 0, 1):
        raise ValueError("frame_index_base must be 0, 1, or None")
    row_count = 0
    frames = set()
    identities = set()
    frame_identity_pairs = set()
    column_counts = set()
    first_frame = None
    last_frame = None
    out_of_frame_boxes = 0
    duplicate_pairs = 0
    trailing_signatures = set()

    with Path(gt_path).open(newline="", encoding="utf-8") as source:
        for line_number, row in enumerate(csv.reader(source), start=1):
            if not row or row[0].lstrip().startswith("#"):
                continue
            if len(row) < 9:
                raise ValueError(f"GT row {line_number} has fewer than 9 MOT columns")
            column_counts.add(len(row))
            if len(column_counts) > 1:
                raise ValueError("GT rows have inconsistent column counts")
            frame = _integer(row[0], "frame", line_number)
            identity = _integer(row[1], "identity", line_number)
            try:
                x, y, box_width, box_height, confidence = (
                    float(value) for value in row[2:7]
                )
                tail = tuple(float(value) for value in row[7:])
            except ValueError as error:
                raise ValueError(f"invalid numeric value in GT row {line_number}") from error
            if not all(math.isfinite(value) for value in (x, y, box_width, box_height, confidence, *tail)):
                raise ValueError(f"non-finite numeric value in GT row {line_number}")
            if box_width <= 0 or box_height <= 0:
                raise ValueError(f"non-positive box dimensions in GT row {line_number}")
            if identity < 0:
                raise ValueError(f"negative identity in GT row {line_number}")
            row_count += 1
            frames.add(frame)
            identities.add(identity)
            first_frame = frame if first_frame is None else min(first_frame, frame)
            last_frame = frame if last_frame is None else max(last_frame, frame)
            if x < 0 or y < 0 or x + box_width > width or y + box_height > height:
                out_of_frame_boxes += 1
            pair = (frame, identity)
            if pair in frame_identity_pairs:
                duplicate_pairs += 1
            frame_identity_pairs.add(pair)
            trailing_signatures.add(tuple(-1 if value == -1 else 0 for value in tail))

    if row_count == 0:
        raise ValueError("GT file contains no annotation rows")
    if duplicate_pairs:
        raise ValueError(f"GT contains {duplicate_pairs} duplicate frame/identity pairs")

    detected_base = frame_index_base
    if detected_base is None:
        detected_base = 0 if first_frame == 0 else 1
    max_frame = sequence_length - 1 + detected_base
    if first_frame < detected_base or last_frame > max_frame:
        raise ValueError(
            f"GT frame range {first_frame}..{last_frame} is outside "
            f"{detected_base}..{max_frame} for seqLength={sequence_length}"
        )

    return {
        "rows": row_count,
        "unique_id_count": len(identities),
        "annotated_frame_count": len(frames),
        "first_frame": first_frame,
        "last_frame": last_frame,
        "frame_index_base": detected_base,
        "column_count": next(iter(column_counts)),
        "out_of_frame_boxes": out_of_frame_boxes,
        "trailing_column_signatures": sorted({str(item) for item in trailing_signatures}),
    }


def validate_sequence(video_path, gt_path, seqinfo_path, frame_index_base=None):
    video_path, gt_path, seqinfo_path = map(Path, (video_path, gt_path, seqinfo_path))
    for path, label in ((video_path, "video"), (gt_path, "GT"), (seqinfo_path, "seqinfo")):
        if not path.is_file() or path.stat().st_size <= 0:
            raise ValueError(f"{label} file is missing or empty: {path}")

    fps, width, height, sequence_length = load_sequence_info(seqinfo_path)
    try:
        import cv2
    except ImportError as error:
        raise RuntimeError("OpenCV is required for video-pair validation") from error

    capture = cv2.VideoCapture(str(video_path))
    if not capture.isOpened():
        raise ValueError(f"OpenCV could not open video: {video_path}")
    try:
        actual_fps = float(capture.get(cv2.CAP_PROP_FPS))
        actual_frames = int(round(capture.get(cv2.CAP_PROP_FRAME_COUNT)))
        actual_width = int(round(capture.get(cv2.CAP_PROP_FRAME_WIDTH)))
        actual_height = int(round(capture.get(cv2.CAP_PROP_FRAME_HEIGHT)))
        if not math.isfinite(actual_fps) or actual_fps <= 0:
            raise ValueError("video reports an invalid frame rate")
        if (actual_width, actual_height, actual_frames) != (width, height, sequence_length):
            raise ValueError(
                "video/seqinfo mismatch: video reports "
                f"{actual_width}x{actual_height}, {actual_fps:g} fps, {actual_frames} frames; "
                f"seqinfo reports {width}x{height}, {fps:g} fps, {sequence_length} frames"
            )
        if abs(actual_fps - fps) > max(0.05, fps * 0.001):
            raise ValueError(
                f"video/seqinfo FPS mismatch: video={actual_fps:g}, seqinfo={fps:g}"
            )
        for frame_index in (0, sequence_length - 1):
            capture.set(cv2.CAP_PROP_POS_FRAMES, frame_index)
            ok, frame = capture.read()
            if not ok or frame is None:
                raise ValueError(f"video cannot decode frame {frame_index}")
            if frame.shape[1] != width or frame.shape[0] != height:
                raise ValueError(f"decoded frame {frame_index} dimensions do not match seqinfo")
    finally:
        capture.release()

    annotations = inspect_mot_annotations(
        gt_path, sequence_length, width, height, frame_index_base
    )
    return {
        "video": str(video_path),
        "ground_truth": str(gt_path),
        "seqinfo": str(seqinfo_path),
        "fps": fps,
        "width": width,
        "height": height,
        "sequence_length": sequence_length,
        "video_bytes": video_path.stat().st_size,
        "ground_truth_bytes": gt_path.stat().st_size,
        "annotations": annotations,
        "status": "structurally_valid",
        "warning": (
            "Structural checks do not establish licensing, annotation semantics, "
            "or match-level independence between train/validation/test splits."
        ),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--video", type=Path, required=True)
    parser.add_argument("--gt", type=Path, required=True)
    parser.add_argument("--seqinfo", type=Path, required=True)
    parser.add_argument("--frame-index-base", type=int, choices=(0, 1), default=None)
    parser.add_argument("--out", type=Path, help="Optional JSON report path")
    args = parser.parse_args()
    try:
        report = validate_sequence(
            args.video, args.gt, args.seqinfo, args.frame_index_base
        )
        encoded = json.dumps(report, indent=2, allow_nan=False)
        if args.out:
            args.out.parent.mkdir(parents=True, exist_ok=True)
            args.out.write_text(encoded + "\\n", encoding="utf-8")
        print(encoded)
    except (OSError, ValueError, RuntimeError, KeyError) as error:
        parser.error(str(error))


if __name__ == "__main__":
    main()
