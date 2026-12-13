#!/usr/bin/env python3
"""Convert SoccerTrack v2 MOTChallenge ground truth into evaluator reference JSON.

The output timestamps are relative to --start-frame, so they line up with a video
clip trimmed from the same source frame. By default, sample every second when
the source sequence runs at 25 fps; pass --stride to match another sampling rate.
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


def convert(gt_path, seqinfo_path, start_frame=1, end_frame=None, stride=25):
    fps, width, height, sequence_length = load_sequence_info(seqinfo_path)
    end_frame = sequence_length - 1 if end_frame is None else end_frame
    if type(start_frame) is not int or type(end_frame) is not int or type(stride) is not int:
        raise ValueError("frame bounds and stride must be integers")
    if start_frame < 0 or end_frame < start_frame or end_frame >= sequence_length or stride < 1:
        raise ValueError("require 0 <= start-frame <= end-frame < seqLength and stride >= 1")

    sampled = set(range(start_frame, end_frame + 1, stride))
    objects_by_frame = {frame: [] for frame in sampled}
    with Path(gt_path).open(newline="", encoding="utf-8") as source:
        for line_number, row in enumerate(csv.reader(source), start=1):
            if not row or (row[0].lstrip().startswith("#")):
                continue
            if len(row) < 9:
                raise ValueError(f"ground-truth row {line_number} has fewer than 9 MOT columns")
            try:
                frame = int(float(row[0]))
                identity = int(float(row[1]))
                x, y, box_width, box_height = (float(value) for value in row[2:6])
                # SoccerTrack v2 uses -1 placeholders in columns 8-10, not a class label.
                has_class_column = not (len(row) >= 10 and all(float(value) == -1 for value in row[7:10]))
                class_id = int(float(row[7])) if has_class_column else None
            except ValueError as error:
                raise ValueError(f"invalid numeric value in ground-truth row {line_number}") from error
            if frame not in sampled or (class_id is not None and class_id != 1):
                continue
            if not all(math.isfinite(value) for value in (x, y, box_width, box_height)):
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
                "boxPercent": {
                    "xmin": x1 / width * 100,
                    "ymin": y1 / height * 100,
                    "xmax": x2 / width * 100,
                    "ymax": y2 / height * 100,
                },
            })

    frames = [
        {"timestampSeconds": (frame - start_frame) / fps,
         "sourceFrame": frame, "objects": objects_by_frame[frame]}
        for frame in sorted(sampled)
    ]
    return {
        "format": "soccer-performance-lab-ground-truth",
        "version": 1,
        "source": "SoccerTrack v2 MOTChallenge annotations",
        "license": "CC BY 4.0",
        "fps": fps,
        "width": width,
        "height": height,
        "startFrame": start_frame,
        "endFrame": end_frame,
        "stride": stride,
        "frames": frames,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--gt", type=Path, required=True, help="MOT gt.txt")
    parser.add_argument("--seqinfo", type=Path, required=True, help="MOT seqinfo.ini")
    parser.add_argument("--start-frame", type=int, default=1)
    parser.add_argument("--end-frame", type=int, default=None)
    parser.add_argument("--stride", type=int, default=25, help="Sample every N source frames (default: 25)")
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    try:
        result = convert(args.gt, args.seqinfo, args.start_frame, args.end_frame, args.stride)
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(json.dumps(result, indent=2, allow_nan=False) + "\n", encoding="utf-8")
        print(f"Wrote {len(result['frames'])} reference frames to {args.out}")
    except (OSError, ValueError, KeyError, configparser.Error) as error:
        parser.error(str(error))


if __name__ == "__main__":
    main()
