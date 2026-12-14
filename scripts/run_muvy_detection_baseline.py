#!/usr/bin/env python3
"""Run the local COCO person/ball detector on extracted MUVY soccer frames.

This produces detection-only predictions for evaluate_muvy_detections.py.
It does not claim persistent player identity or tactical tracking accuracy.
"""

import argparse
import json
import sys
from pathlib import Path

from evaluate_muvy_detections import load_muvy_reference


def sampled_image_paths(images_dir, reference):
    root = Path(images_dir)
    paths = [root / f"{frame['source_frame'] + 1:06d}.jpg" for frame in reference["frames"]]
    missing = [path for path in paths if not path.is_file()]
    if missing:
        sample = ", ".join(str(path) for path in missing[:3])
        raise FileNotFoundError(
            f"{len(missing)} sampled MUVY frame images are missing (e.g. {sample}); "
            "check the img/ directory and --stride"
        )
    return paths


def run(info_path, annotations_path, images_dir, output_path, stride=5,
        confidence=0.35, max_side=1280):
    import cv2
    import numpy as np
    import torch
    from torchvision.models.detection import (
        FasterRCNN_MobileNet_V3_Large_320_FPN_Weights,
        fasterrcnn_mobilenet_v3_large_320_fpn,
    )

    reference = load_muvy_reference(info_path, annotations_path, stride)
    image_paths = sampled_image_paths(images_dir, reference)
    device = "cuda" if torch.cuda.is_available() else "cpu"
    weights = FasterRCNN_MobileNet_V3_Large_320_FPN_Weights.DEFAULT
    model = fasterrcnn_mobilenet_v3_large_320_fpn(weights=weights).to(device).eval()
    predictions = []

    for frame_info, image_path in zip(reference["frames"], image_paths):
        bgr = cv2.imread(str(image_path))
        if bgr is None:
            raise RuntimeError(f"Could not read MUVY image: {image_path}")
        height, width = bgr.shape[:2]
        scale = min(1.0, max_side / max(height, width))
        if scale < 1:
            bgr = cv2.resize(
                bgr, (round(width * scale), round(height * scale)),
                interpolation=cv2.INTER_AREA,
            )
        rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
        tensor = torch.from_numpy(np.ascontiguousarray(rgb)).permute(2, 0, 1).float() / 255.0
        with torch.inference_mode():
            result = model([tensor.to(device)])[0]

        detections = []
        for box, label, score in zip(
            result["boxes"].cpu(), result["labels"].cpu(), result["scores"].cpu()
        ):
            score, label = float(score), int(label)
            if score < confidence or label not in (1, 37):
                continue
            x1, y1, x2, y2 = [float(value) / scale for value in box.tolist()]
            x1, x2 = max(0.0, min(width, x1)), max(0.0, min(width, x2))
            y1, y2 = max(0.0, min(height, y1)), max(0.0, min(height, y2))
            if x2 <= x1 or y2 <= y1:
                continue
            detections.append({
                "label": "person" if label == 1 else "sports ball",
                "boxPercent": {
                    "xmin": x1 / width * 100, "ymin": y1 / height * 100,
                    "xmax": x2 / width * 100, "ymax": y2 / height * 100,
                },
                "confidence": score,
            })

        predictions.append({
            "timestampSeconds": frame_info["time"],
            "detections": detections,
        })
        print(
            f"Frame {frame_info['source_frame'] + 1}: "
            f"{sum(item['label'] == 'person' for item in detections)} people, "
            f"{sum(item['label'] == 'sports ball' for item in detections)} balls"
        )

    output = {
        "format": "soccer-performance-lab-frame-detections",
        "version": 1,
        "model": "torchvision Faster R-CNN MobileNetV3 Large 320 FPN (COCO)",
        "modelScope": "generic COCO person/sports-ball baseline; not soccer-specialist",
        "dataset": "MUVY supplementary detection stress test",
        "device": device,
        "confidenceThreshold": confidence,
        "sampleStride": stride,
        "frames": predictions,
    }
    Path(output_path).write_text(
        json.dumps(output, indent=2, allow_nan=False) + "\n", encoding="utf-8"
    )
    print(f"Wrote {len(predictions)} MUVY frame predictions to {output_path} using {device}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--video-info", required=True, type=Path)
    parser.add_argument("--annotations", required=True, type=Path)
    parser.add_argument("--images", required=True, type=Path, help="MUVY camera img/ directory")
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--stride", type=int, default=5)
    parser.add_argument("--confidence", type=float, default=0.35)
    parser.add_argument("--max-side", type=int, default=1280)
    args = parser.parse_args()
    if args.stride < 1 or not 0 < args.confidence < 1 or args.max_side < 320:
        parser.error("stride must be positive, confidence between 0 and 1, and max-side at least 320")
    try:
        run(args.video_info, args.annotations, args.images, args.out,
            args.stride, args.confidence, args.max_side)
    except (OSError, ValueError, RuntimeError) as error:
        print(f"MUVY inference failed: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
