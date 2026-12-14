#!/usr/bin/env python3
"""Experimental motion-predictive tracker for normalized soccer-player boxes.

This is an offline, dependency-light alternative to the greedy one-frame
baseline. It is deliberately opt-in until it is evaluated on held-out matches.
"""
import math

from evaluate_video_tracking import maximum_weight_assignment


def box_iou(a, b):
    ax1, ay1, ax2, ay2 = a
    bx1, by1, bx2, by2 = b
    width = max(0.0, min(ax2, bx2) - max(ax1, bx1))
    height = max(0.0, min(ay2, by2) - max(ay1, by1))
    intersection = width * height
    area_a = max(0.0, ax2 - ax1) * max(0.0, ay2 - ay1)
    area_b = max(0.0, bx2 - bx1) * max(0.0, by2 - by1)
    union = area_a + area_b - intersection
    return intersection / union if union else 0.0


def center(box):
    return ((box[0] + box[2]) / 2, (box[1] + box[3]) / 2)


def assign_eligible_matches(weights, min_match_score):
    """Assign only edges that already meet the acceptance threshold.

    Thresholding before global optimization prevents several individually
    unacceptable low-score edges from collectively displacing one valid edge.
    Zero-weight edges always mean unmatched, including when the configured
    minimum score is zero.
    """
    if isinstance(min_match_score, bool) or not isinstance(min_match_score, (int, float)):
        raise ValueError("min_match_score must be a finite number")
    if not math.isfinite(min_match_score) or not 0 <= min_match_score <= 1:
        raise ValueError("min_match_score must be between 0 and 1")
    eligible = []
    for row in weights:
        if not isinstance(row, (list, tuple)):
            raise ValueError("weights must be a rectangular matrix")
        converted = []
        for score in row:
            if isinstance(score, bool) or not isinstance(score, (int, float)) or not math.isfinite(score):
                raise ValueError("association scores must be finite numbers")
            if not 0 <= score <= 1:
                raise ValueError("association scores must be between 0 and 1")
            converted.append(float(score) if score > 0 and score >= min_match_score else 0.0)
        eligible.append(converted)
    assignments = maximum_weight_assignment(eligible)
    return [(detection_index, track_index)
            for detection_index, track_index in assignments
            if eligible[detection_index][track_index] > 0]


class MotionTracker:
    """Global one-to-one association with constant-velocity box prediction."""

    def __init__(self, max_age=2, max_center_distance=0.06, min_iou=0.01,
                 min_match_score=0.05):
        if isinstance(max_age, bool) or not isinstance(max_age, int) or max_age < 0:
            raise ValueError("max_age must be a non-negative integer")
        for name, value in (("max_center_distance", max_center_distance),
                            ("min_iou", min_iou), ("min_match_score", min_match_score)):
            if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
                raise ValueError(f"{name} must be a finite number")
        if max_center_distance <= 0 or not 0 <= min_iou <= 1 or not 0 <= min_match_score <= 1:
            raise ValueError("invalid motion tracker thresholds")
        self.max_age = max_age
        self.max_center_distance = float(max_center_distance)
        self.min_iou = float(min_iou)
        self.min_match_score = float(min_match_score)
        self.tracks = {}
        self.next_id = 1

    @staticmethod
    def _validate_box(value):
        if not isinstance(value, (list, tuple)) or len(value) != 4:
            raise ValueError("each detection needs a four-value normalized box")
        if any(isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v) for v in value):
            raise ValueError("box coordinates must be finite numbers")
        x1, y1, x2, y2 = value
        if not (0 <= x1 < x2 <= 1 and 0 <= y1 < y2 <= 1):
            raise ValueError("boxes must be non-empty and normalized to 0..1")
        return [float(v) for v in value]

    def _predict(self, track):
        steps = track["missed"] + 1
        dx, dy = track["velocity"]
        box = track["box"]
        return [box[0] + dx * steps, box[1] + dy * steps,
                box[2] + dx * steps, box[3] + dy * steps]

    def update(self, detections):
        """Assign trackletId values in place and return the same detections list."""
        if not isinstance(detections, list):
            raise ValueError("detections must be a list")
        for detection in detections:
            if not isinstance(detection, dict):
                raise ValueError("each detection must be an object")
            detection["box"] = self._validate_box(detection.get("box"))

        track_ids = sorted(self.tracks)
        predicted = [self._predict(self.tracks[track_id]) for track_id in track_ids]
        weights = []
        for detection in detections:
            row = []
            det_center = center(detection["box"])
            for track_id, predicted_box in zip(track_ids, predicted):
                track = self.tracks[track_id]
                pred_center = center(predicted_box)
                distance = math.hypot(det_center[0] - pred_center[0],
                                      det_center[1] - pred_center[1])
                gate = self.max_center_distance * (track["missed"] + 1)
                overlap = box_iou(detection["box"], predicted_box)
                if distance > gate and overlap < self.min_iou:
                    row.append(0.0)
                    continue
                proximity = max(0.0, 1.0 - distance / gate)
                row.append(0.65 * overlap + 0.35 * proximity)
            weights.append(row)

        matched_detections, matched_tracks = set(), set()
        for detection_index, track_index in assign_eligible_matches(weights, self.min_match_score):
            track_id = track_ids[track_index]
            detection = detections[detection_index]
            track = self.tracks[track_id]
            old_center = center(track["box"])
            new_center = center(detection["box"])
            elapsed = track["missed"] + 1
            measured_velocity = ((new_center[0] - old_center[0]) / elapsed,
                                 (new_center[1] - old_center[1]) / elapsed)
            if track["observations"] > 1:
                velocity = (0.7 * track["velocity"][0] + 0.3 * measured_velocity[0],
                            0.7 * track["velocity"][1] + 0.3 * measured_velocity[1])
            else:
                velocity = measured_velocity
            track.update({"box": detection["box"], "velocity": velocity,
                          "missed": 0, "observations": track["observations"] + 1})
            detection["trackletId"] = track_id
            matched_detections.add(detection_index)
            matched_tracks.add(track_id)

        for track_id in list(self.tracks):
            if track_id not in matched_tracks:
                self.tracks[track_id]["missed"] += 1
                if self.tracks[track_id]["missed"] > self.max_age:
                    del self.tracks[track_id]

        for index, detection in enumerate(detections):
            if index in matched_detections:
                continue
            track_id = f"motion-{self.next_id:04d}"
            self.next_id += 1
            detection["trackletId"] = track_id
            self.tracks[track_id] = {
                "box": detection["box"], "velocity": (0.0, 0.0),
                "missed": 0, "observations": 1,
            }
        return detections
