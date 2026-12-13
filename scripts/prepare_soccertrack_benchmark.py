#!/usr/bin/env python3
"""Convert MOTChallenge ground truth into evaluator reference JSON.

MOT frame IDs are normally 1-based, while OpenCV video frame indexes are 0-based.
The converter detects the base from a frame-0 annotation, or accepts an explicit
--frame-index-base override for sequences whose first annotated frame is later.
Timestamps are relative to --start-frame.
"""

import argparse
import configparser
import csv
import json
import math
from pathlib import Path


def load_sequence_info(path):
    config = configparser.ConfigParser()
    if not config.read(path):
        raise ValueError(f"could not read sequence info: {path}")
    section = config["Sequence"]
    fps = float(section["frameRate"])
    width = int(section["imWidth"])
    height = int(section["imHeight"])
    length = int(section["seqLength"])
    if not all(math.isfinite(value) and value > 0 for value in (fps, width, height, length)):
        raise ValueError("seqinfo frameRate, imWidth, imHeight and seqLength must be positive")
    return fps, width, height, length


def infer_frame_index_base(gt_path):
    with Path(gt_path).open(newline="", encoding="utf-8") as source:
        for row in csv.reader(source):
            if not row or row[0].lstrip().startswith("#"):
                continue
            if len(row) < 9:
                raise ValueError("ground-truth row has fewer than 9 MOT columns")
            try:
                first_frame = int(float(row[0]))
            except (ValueError, IndexError) as error:
                raise ValueError("could not infer frame-index base from first MOT row") from error
            return 0 if first_frame == 0 else 1
    raise ValueError("MOT ground truth contains no annotation rows; specify --frame-index-base")


def convert(gt_path, seqinfo_path, start_frame=None, end_frame=None, stride=25,
            frame_index_base=None, source_name="MOTChallenge annotations",
            license_name="Unspecified", class_id=1):
    fps, width, height, sequence_length = load_sequence_info(seqinfo_path)
    if frame_index_base is None:
        frame_index_base = infer_frame_index_base(gt_path)
    if type(frame_index_base) is not int or frame_index_base not in (0, 1):
        raise ValueError("frame_index_base must be 0 or 1")
    start_frame = frame_index_base if start_frame is None else start_frame
    end_frame = sequence_length - 1 + frame_index_base if end_frame is None else end_frame
    if type(start_frame) is not int or type(end_frame) is not int or type(stride) is not int:
        raise ValueError("frame bounds and stride must be integers")
    max_frame = sequence_length - 1 + frame_index_base
    if start_frame < frame_index_base or end_frame < start_frame or end_frame > max_frame or stride < 1:
        raise ValueError(
            f"require {frame_index_base} <= start-frame <= end-frame <= {max_frame} "
            "and stride >= 1"
        )

    sampled = set(range(start_frame, end_frame + 1, stride))
    objects_by_frame = {frame: [] for frame in sampled}
    with Path(gt_path).open(newline="", encoding="utf-8") as source:
        for line_number, row in enumerate(csv.reader(source), start=1):
            if not row or row[0].lstrip().startswith("#"):
                continue
            if len(row) < 9:
                raise ValueError(f"ground-truth row {line_number} has fewer than 9 MOT columns")
            try:
                frame = int(float(row[0]))
                identity = int(float(row[1]))
                x, y, box_width, box_height = (float(value) for value in row[2:6])
                confidence = float(row[6])
                # SoccerTrack v2 uses -1 placeholders in columns 8-10, not a class label.
                has_class_column = not (len(row) >= 10 and all(float(value) == -1 for value in row[7:10]))
                row_class_id = int(float(row[7])) if has_class_column else None
            except ValueError as error:
                raise ValueError(f"invalid numeric value in ground-truth row {line_number}") from error
            if frame not in sampled or (row_class_id is not None and class_id is not None and row_class_id != class_id):
                continue
            if not all(math.isfinite(value) for value in (confidence, x, y, box_width, box_height)):
                raise ValueError(f"non-finite box in ground-truth row {line_number}")
            x1 = min(max(x, 0.0), float(width))
            y1 = min(max(y, 0.0), float(height))
            x2 = min(max(x + box_width, 0.0), float(width))
            y2 = min(max(y + box_height, 0.0), float(height))
            if x2 <= x1 or y2 <= y1:
                continue
            objects_by_frame[frame].append({
                "label": "person",
                "id": str(identity),
                "ignore": confidence == 0 and has_class_column,
                "boxPercent": {
                    "xmin": x1 / width * 100,
                    "ymin": y1 / height * 100,
                    "xmax": x2 / width * 100,
                    "ymax": y2 / height * 100,
                },
            })

    frames = [
        {"timestampSeconds": (frame - start_frame) / fps,
         "sourceFrame": frame - frame_index_base, "objects": objects_by_frame[frame]}
        for frame in sorted(sampled)
    ]
    return {
        "format": "soccer-performance-lab-ground-truth",
        "version": 1,
        "source": str(source_name),
        "license": str(license_name),
        "fps": fps,
        "width": width,
        "height": height,
        "frameIndexBase": frame_index_base,
        "startFrame": start_frame,
        "endFrame": end_frame,
        "stride": stride,
        "frames": frames,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--gt", type=Path, required=True, help="MOT gt.txt")
    parser.add_argument("--seqinfo", type=Path, required=True, help="MOT seqinfo.ini")
    parser.add_argument("--start-frame", type=int, default=None)
    parser.add_argument("--end-frame", type=int, default=None)
    parser.add_argument("--stride", type=int, default=25, help="Sample every N source frames (default: 25)")
    parser.add_argument("--frame-index-base", type=int, choices=(0, 1), default=None,
                        help="Override auto-detection; MOTChallenge normally uses 1")
    parser.add_argument("--source-name", default="MOTChallenge annotations",
                        help="Reference source label stored in the output JSON")
    parser.add_argument("--license", dest="license_name", default="Unspecified",
                        help="Dataset license label stored in the output JSON; use an accurate value")
    parser.add_argument("--class-id", type=int, default=1,
                        help="MOT class column to retain (default: 1; use -1 to retain all classes)")
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    try:
        result = convert(args.gt, args.seqinfo, args.start_frame, args.end_frame,
                         args.stride, args.frame_index_base,
                         args.source_name, args.license_name,
                         None if args.class_id == -1 else args.class_id)
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(json.dumps(result, indent=2, allow_nan=False) + "\n", encoding="utf-8")
        print(f"Wrote {len(result['frames'])} reference frames to {args.out}")
        print(f"Detected MOT frame base {result['frameIndexBase']}; video indexes are zero-based.")
    except (OSError, ValueError, KeyError, configparser.Error) as error:
        parser.error(str(error))


if __name__ == "__main__":
    main()
