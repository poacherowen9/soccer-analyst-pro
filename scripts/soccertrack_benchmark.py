"""Strict, offline validation for normalized SoccerTrack benchmark inputs."""

import datetime
import hashlib
import json
import math
import re
from fractions import Fraction
from types import MappingProxyType


OFFICIAL_SPLIT = MappingProxyType({
    "M1": ("117092", "train"), "M3": ("118575", "train"),
    "M4": ("118576", "train"), "M5": ("118577", "train"),
    "M6": ("118578", "train"), "M8": ("128058", "train"),
    "M2": ("117093", "validation"), "M10": ("132877", "validation"),
    "M7": ("128057", "test"), "M9": ("132831", "test"),
})
LICENSE = "https://creativecommons.org/licenses/by/4.0/"
DATASET = "SoccerTrack-v2"
REVISION = "v1.2"


def fields(value, expected, name):
    if not isinstance(value, dict) or set(value) != set(expected):
        raise ValueError(f"{name} must contain exactly: {', '.join(expected)}")


def text(value, name):
    if not isinstance(value, str) or not value.strip() or value != value.strip():
        raise ValueError(f"{name} must be a non-empty trimmed string")
    return value


def identifier(value, name):
    if not isinstance(value, str) or not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._/-]*", value):
        raise ValueError(f"{name} must be an identifier, not a URL or credential")
    if ".." in value.split("/"):
        raise ValueError(f"{name} cannot contain parent path components")
    return value


def digest(value, name):
    if not isinstance(value, str) or not re.fullmatch(r"[0-9a-f]{64}", value):
        raise ValueError(f"{name} must be a lowercase SHA-256 digest")
    return value


def integer(value, name, minimum=0):
    if type(value) is not int or value < minimum:
        raise ValueError(f"{name} must be an integer >= {minimum}")
    return value


def canonical_hash(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(",", ":"),
                                     ensure_ascii=True, allow_nan=False).encode()).hexdigest()


def validate_manifest(manifest):
    fields(manifest, ("format", "version", "dataset_id", "dataset_revision", "annotation_revision",
                      "attribution", "purpose", "split_override", "model_config", "model_config_sha256",
                      "code_commit", "evaluation_date", "matches"), "manifest")
    if type(manifest["version"]) is not int or (manifest["format"], manifest["version"], manifest["dataset_id"], manifest["dataset_revision"]) != (
            "soccertrack-benchmark", 1, DATASET, REVISION):
        raise ValueError("unsupported benchmark format, dataset or revision")
    identifier(manifest["annotation_revision"], "annotation_revision")
    attr = manifest["attribution"]
    fields(attr, ("citation", "source_url", "license_url", "changes"), "attribution")
    text(attr["citation"], "attribution citation")
    text(attr["changes"], "attribution changes disclosure")
    if attr["source_url"] != "https://atomscott.github.io/SoccerTrack-v2/" or attr["license_url"] != LICENSE:
        raise ValueError("attribution must include the dataset source and CC BY 4.0 license URLs")
    if manifest["purpose"] not in ("tuning", "evaluation"):
        raise ValueError("purpose must be tuning or evaluation")
    override = manifest["split_override"]
    if override is not None:
        text(override, "split_override reason")
    config = manifest["model_config"]
    fields(config, ("model_id", "model_revision", "settings_sha256"), "model_config")
    identifier(config["model_id"], "model_id")
    identifier(config["model_revision"], "model_revision")
    digest(config["settings_sha256"], "settings_sha256")
    if canonical_hash(config) != digest(manifest["model_config_sha256"], "model_config_sha256"):
        raise ValueError("model configuration hash mismatch")
    if not isinstance(manifest["code_commit"], str) or not re.fullmatch(r"[0-9a-f]{40}", manifest["code_commit"]):
        raise ValueError("code_commit must be a full lowercase Git SHA")
    try:
        if datetime.date.fromisoformat(manifest["evaluation_date"]).isoformat() != manifest["evaluation_date"]:
            raise ValueError
    except (ValueError, TypeError):
        raise ValueError("evaluation_date must be an ISO calendar date") from None
    matches = manifest["matches"]
    if not isinstance(matches, list) or not matches:
        raise ValueError("matches must be a non-empty array")
    seen, videos, annotations, fingerprints = set(), set(), set(), set()
    fingerprint_algorithm = None
    for match in matches:
        fields(match, ("match_id", "source_match_id", "split", "video_id", "video_fingerprint", "annotation_id",
                       "annotations", "annotations_sha256", "predictions", "predictions_sha256",
                       "fps", "dimensions", "video_frame_count", "annotation_schema", "sampling"), "match")
        mid = match["match_id"]
        if mid not in OFFICIAL_SPLIT or mid in seen:
            raise ValueError("match_id must be a unique official match ID; split leakage is forbidden")
        seen.add(mid)
        source, official = OFFICIAL_SPLIT[mid]
        if match["source_match_id"] != source:
            raise ValueError("source_match_id does not match official match")
        if match["split"] not in ("train", "validation", "test"):
            raise ValueError("invalid match split")
        if match["split"] != official and override is None:
            raise ValueError("split differs from official policy; explicit split_override required")
        if manifest["purpose"] == "tuning" and (official == "test" or match["split"] == "test"):
            raise ValueError("held-out test matches cannot be used for tuning or config selection")
        for key in ("video_id", "annotation_id", "annotations", "predictions", "annotation_schema"):
            identifier(match[key], key)
        if match["video_id"] in videos or match["annotation_id"] in annotations:
            raise ValueError("video_id and annotation_id must be unique across matches")
        videos.add(match["video_id"])
        annotations.add(match["annotation_id"])
        fingerprint = match["video_fingerprint"]
        fields(fingerprint, ("algorithm", "digest"), "video_fingerprint")
        if fingerprint["algorithm"] not in ("sha256", "sha256-chunk-manifest-v1"):
            raise ValueError("unsupported video fingerprint algorithm")
        if fingerprint_algorithm is not None and fingerprint["algorithm"] != fingerprint_algorithm:
            raise ValueError("all videos must use the same fingerprint algorithm to detect leakage")
        fingerprint_algorithm = fingerprint["algorithm"]
        video_digest = digest(fingerprint["digest"], "video fingerprint")
        if video_digest in fingerprints:
            raise ValueError("duplicate video fingerprint; split leakage is forbidden")
        fingerprints.add(video_digest)
        for key in ("annotations_sha256", "predictions_sha256"):
            digest(match[key], key)
        fields(match["fps"], ("numerator", "denominator"), "fps")
        integer(match["fps"]["numerator"], "fps numerator", 1)
        integer(match["fps"]["denominator"], "fps denominator", 1)
        fields(match["dimensions"], ("width", "height"), "dimensions")
        integer(match["dimensions"]["width"], "width", 1)
        integer(match["dimensions"]["height"], "height", 1)
        integer(match["video_frame_count"], "video_frame_count", 1)
        fields(match["sampling"], ("first_frame", "frame_count", "frame_step", "frame_index_origin"), "sampling")
        sample = match["sampling"]
        integer(sample["first_frame"], "first_frame")
        integer(sample["frame_count"], "frame_count", 1)
        integer(sample["frame_step"], "frame_step", 1)
        if type(sample["frame_index_origin"]) is not int or sample["frame_index_origin"] not in (0, 1):
            raise ValueError("frame_index_origin must be 0 or 1")
        if sample["first_frame"] < sample["frame_index_origin"]:
            raise ValueError("first_frame precedes frame_index_origin")
        if (sample["first_frame"] + (sample["frame_count"] - 1) * sample["frame_step"]
                >= sample["frame_index_origin"] + match["video_frame_count"]):
            raise ValueError("sampled frames exceed video_frame_count")
    return override is None


def validate_reference(reference, manifest, match):
    fields(reference, ("format", "version", "dataset_revision", "annotation_revision", "annotation_id",
                       "annotation_schema", "frames", "events"), "normalized annotation")
    if type(reference["version"]) is not int or (reference["format"], reference["version"]) != ("soccertrack-normalized", 1):
        raise ValueError("unsupported normalized annotation format")
    for key in ("dataset_revision", "annotation_revision"):
        if reference[key] != manifest[key]:
            raise ValueError(f"{key} mismatch")
    for key in ("annotation_id", "annotation_schema"):
        if reference[key] != match[key]:
            raise ValueError(f"{key} mismatch")
    fps = Fraction(match["fps"]["numerator"], match["fps"]["denominator"])
    sample = match["sampling"]
    frames = reference["frames"]
    if not isinstance(frames, list) or len(frames) != sample["frame_count"]:
        raise ValueError("missing or extra sampled frames")
    for offset, frame in enumerate(frames):
        fields(frame, ("frameIndex", "timestampSeconds", "coverage", "objects"), "GSR frame")
        if frame["coverage"] != "complete":
            raise ValueError("each evaluated frame must have declared complete annotation coverage")
        index = sample["first_frame"] + offset * sample["frame_step"]
        if type(frame["frameIndex"]) is not int or frame["frameIndex"] != index:
            raise ValueError("missing, duplicate or out-of-order GSR frame index")
        timestamp = frame["timestampSeconds"]
        expected = float(Fraction(index - sample["frame_index_origin"], 1) / fps)
        if (isinstance(timestamp, bool) or not isinstance(timestamp, (int, float))
                or not math.isfinite(timestamp) or abs(timestamp - expected) > 1e-9):
            raise ValueError("GSR timestamp does not match frame index and declared timebase")
        if not isinstance(frame["objects"], list):
            raise ValueError("objects must be an array")
        ids = set()
        for obj in frame["objects"]:
            fields(obj, ("id", "label", "boxPercent", "evidence"), "metric input")
            if obj["evidence"] != "observed":
                raise ValueError("detection ground truth requires observed evidence; derived/interpolated inputs are not independent")
            if not isinstance(obj["id"], str) or not obj["id"].strip() or obj["id"] in ids:
                raise ValueError("object IDs must be unique non-empty strings within each frame")
            ids.add(obj["id"])
    events = reference["events"]
    if not isinstance(events, list):
        raise ValueError("BAS events must be an array")
    last = -1
    for event in events:
        fields(event, ("position_ms", "frameIndex", "evidence"), "BAS event")
        ms = integer(event["position_ms"], "BAS position_ms")
        if ms < last:
            raise ValueError("BAS timestamps must be nondecreasing")
        last = ms
        # Associate with the frame containing the event; never round to nearest.
        index = (Fraction(ms, 1000) * fps).__floor__() + sample["frame_index_origin"]
        if index >= sample["frame_index_origin"] + match["video_frame_count"]:
            raise ValueError("BAS position exceeds the video frame range")
        if type(event["frameIndex"]) is not int or event["frameIndex"] != index:
            raise ValueError("BAS frameIndex does not match millisecond position and timebase")
        if event["evidence"] not in ("observed", "derived", "interpolated"):
            raise ValueError("BAS event evidence must be observed, derived or interpolated")


def run(manifest, path, threshold, evaluator):
    comparable = validate_manifest(manifest)
    results = []
    for match in manifest["matches"]:
        loaded = []
        for key in ("annotations", "predictions"):
            content = evaluator.resolve_input_path(path.parent, match[key]).read_bytes()
            if hashlib.sha256(content).hexdigest() != match[key + "_sha256"]:
                raise ValueError(f"{key} hash mismatch; verify the declared input revision")
            loaded.append(json.loads(content))
        reference, prediction = loaded
        validate_reference(reference, manifest, match)
        expected = {"dataset_revision": manifest["dataset_revision"], "video_id": match["video_id"],
                    "model_config_sha256": manifest["model_config_sha256"], "code_commit": manifest["code_commit"]}
        if not isinstance(prediction, dict) or prediction.get("benchmark") != expected:
            raise ValueError("prediction benchmark provenance mismatch")
        results.append({"match_id": match["match_id"], "source_match_id": match["source_match_id"],
                        "split": match["split"], "video_id": match["video_id"],
                        "video_fingerprint": match["video_fingerprint"],
                        "annotation_id": match["annotation_id"], "fps": match["fps"],
                        "dimensions": match["dimensions"], "video_frame_count": match["video_frame_count"],
                        "annotation_schema": match["annotation_schema"], "sampling": match["sampling"],
                        "annotations_sha256": match["annotations_sha256"],
                        "predictions_sha256": match["predictions_sha256"],
                        "metrics": evaluator.evaluate(reference, prediction, threshold)})
    return {"format": "soccertrack-benchmark-report", "version": 1,
            "dataset_id": manifest["dataset_id"], "dataset_revision": manifest["dataset_revision"],
            "annotation_revision": manifest["annotation_revision"], "attribution": manifest["attribution"],
            "purpose": manifest["purpose"], "official_split_comparable": comparable,
            "split_override": manifest["split_override"], "model_config": manifest["model_config"],
            "model_config_sha256": manifest["model_config_sha256"], "code_commit": manifest["code_commit"],
            "evaluation_date": manifest["evaluation_date"], "iou_threshold": threshold, "matches": results}
