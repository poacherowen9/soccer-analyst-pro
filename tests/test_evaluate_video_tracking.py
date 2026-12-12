import copy
import hashlib
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import evaluate_video_tracking as evaluator
import soccertrack_benchmark as benchmark


def person(identity, x=10):
    return {"label": "person", "id": identity,
            "boxPercent": {"xmin": x, "ymin": 10, "xmax": x + 10, "ymax": 30}}


def detection(track, x=10):
    return {"label": "person", "trackletId": track,
            "boxPercent": {"xmin": x, "ymin": 10, "xmax": x + 10, "ymax": 30}}


def sample():
    reference = {"frames": [
        {"timestampSeconds": 0, "objects": [person("a"), person("b", 50)]},
        {"timestampSeconds": 1, "objects": [person("a"), person("b", 50)]},
        {"timestampSeconds": 2, "objects": [person("a"), person("b", 50)]},
        {"timestampSeconds": 3, "objects": [person("a"), person("b", 50)]},
    ], "cameraMotion": [
        {"frameIndex": 1, "dxPercent": 1, "dyPercent": 2},
        {"frameIndex": 2, "dxPercent": 0, "dyPercent": 0},
    ]}
    prediction = {"format": "soccer-performance-lab-frame-detections", "version": 1,
                  "frames": [
                      {"timestampSeconds": 0, "detections": [detection("T1"), detection("T2", 50)]},
                      {"timestampSeconds": 1, "detections": [detection("T3"), detection("T2", 50)]},
                      {"timestampSeconds": 2, "detections": [detection("T2", 50), detection(None, 75)]},
                      {"timestampSeconds": 3, "detections": [detection("T4"), detection("T2", 50)]},
                  ], "cameraMotionShifts": [
                      {"frameIndex": 1, "accepted": True, "dxPercent": 4, "dyPercent": 6},
                      {"frameIndex": 2, "accepted": False, "dxPercent": 100, "dyPercent": 100},
                  ]}
    return reference, prediction


class VideoEvaluationTests(unittest.TestCase):
    def test_metrics_and_camera_rejections(self):
        reference, prediction = sample()
        result = evaluator.evaluate(reference, prediction, 0.5)
        people = result["detection"]["person"]
        self.assertEqual((people["tp"], people["fp"], people["fn"]), (7, 1, 1))
        self.assertEqual((people["precision"], people["recall"]), (7 / 8, 7 / 8))
        self.assertEqual(result["person_tracking"]["identity_switches"], 1)
        self.assertEqual(result["person_tracking"]["fragmentations"], 1)
        self.assertEqual(result["person_tracking"]["tracklet_id_coverage"], 1)
        self.assertEqual(result["camera_motion"]["reference_coverage"], .5)
        self.assertEqual(result["camera_motion"]["mean_translation_error_percent"], 5)
        self.assertIsNone(result["detection"]["sports ball"]["precision"])

    def test_inference_failure_breaks_identity_comparison(self):
        reference, prediction = sample()
        prediction["frames"][1]["detectionError"] = "mock failure"
        prediction["frames"][1]["detections"] = []
        result = evaluator.evaluate(reference, prediction, .5)
        self.assertEqual(result["failed_inference_frames_excluded"], 1)
        self.assertEqual(result["person_tracking"]["identity_switches"], 0)
        self.assertEqual(result["person_tracking"]["fragmentations"], 0)
        self.assertEqual(result["detection"]["person"]["fn"], 1)

    def test_no_track_or_camera_evidence_is_not_perfect(self):
        reference, prediction = sample()
        for frame in prediction["frames"]:
            for item in frame["detections"]:
                item["trackletId"] = None
        prediction["cameraMotionShifts"] = []
        result = evaluator.evaluate(reference, prediction, .5)
        self.assertEqual(result["person_tracking"]["tracklet_id_coverage"], 0)
        self.assertIsNone(result["person_tracking"]["identity_switches"])
        self.assertIsNone(result["camera_motion"]["mean_translation_error_percent"])
        self.assertEqual(result["camera_motion"]["reference_coverage"], 0)

    def test_invalid_inputs_are_rejected(self):
        reference, prediction = sample()
        bad = copy.deepcopy(prediction)
        bad["frames"][0]["timestampSeconds"] = .1
        with self.assertRaisesRegex(ValueError, "same ordered"):
            evaluator.evaluate(reference, bad, .5)
        bad = copy.deepcopy(reference)
        bad["frames"][0]["objects"].append(person("a"))
        with self.assertRaisesRegex(ValueError, "unique"):
            evaluator.evaluate(bad, prediction, .5)
        bad = copy.deepcopy(prediction)
        bad["frames"][0]["detections"][0]["boxPercent"]["xmin"] = -1
        with self.assertRaisesRegex(ValueError, "boxPercent"):
            evaluator.evaluate(reference, bad, .5)
        bad = copy.deepcopy(reference)
        bad["cameraMotion"].append(bad["cameraMotion"][0])
        with self.assertRaisesRegex(ValueError, "duplicate"):
            evaluator.evaluate(bad, prediction, .5)

    def test_matching_maximizes_cardinality_before_iou(self):
        truth = [{"box": (0, 0, 10, 10)}, {"box": (3, 0, 13, 10)}]
        predicted = [{"box": (1, 0, 11, 10)}, {"box": (0, 0, 7, 10)}]
        matches = evaluator.match_boxes(truth, predicted, .5)
        self.assertEqual(set(matches), {(0, 1), (1, 0)})

    def test_manifest_cli_and_match_split_guard(self):
        reference, prediction = sample()
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory)
            (path / "reference.json").write_text(json.dumps(reference), encoding="utf-8")
            (path / "export.json").write_text(json.dumps(prediction), encoding="utf-8")
            entry = {"match_id": "match-1", "split": "test",
                     "annotations": "reference.json", "predictions": "export.json",
                     "dataset": "synthetic", "dataset_revision": "1", "rights": "synthetic",
                     "annotation_revision": "1", "app_revision": "example", "video_sha256": "a" * 64}
            manifest = path / "manifest.json"
            manifest.write_text(json.dumps({"matches": [entry]}), encoding="utf-8")
            script = Path(evaluator.__file__)
            command = [sys.executable, str(script), str(manifest)]
            result = subprocess.run(command, capture_output=True, text=True, check=True)
            output = json.loads(result.stdout)["matches"][0]
            self.assertEqual(output["split"], "test")
            self.assertEqual(output["provenance"]["video_sha256"], "a" * 64)
            self.assertEqual(len(output["input_hashes"]["annotations_sha256"]), 64)
            manifest.write_text(json.dumps({"matches": [entry, {**entry, "split": "train"}]}), encoding="utf-8")
            result = subprocess.run(command, capture_output=True, text=True)
            self.assertNotEqual(result.returncode, 0)
            self.assertIn("unique", result.stderr)
            manifest.write_text(json.dumps({"matches": [entry, {**entry, "match_id": "match-2",
                                                               "video_sha256": "A" * 64, "split": "train"}]}),
                                encoding="utf-8")
            result = subprocess.run(command, capture_output=True, text=True)
            self.assertNotEqual(result.returncode, 0)
            self.assertIn("video_sha256", result.stderr)

    def test_manifest_paths_cannot_escape_manifest_directory(self):
        reference, prediction = sample()
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            manifest_dir = root / "manifest"
            manifest_dir.mkdir()
            outside = root / "outside.json"
            outside.write_text(json.dumps(reference), encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "relative"):
                evaluator.resolve_input_path(manifest_dir, str(outside.resolve()))
            with self.assertRaisesRegex(ValueError, "outside"):
                evaluator.resolve_input_path(manifest_dir, "../outside.json")
            link = manifest_dir / "escape.json"
            link.symlink_to(outside)
            with self.assertRaisesRegex(ValueError, "outside"):
                evaluator.resolve_input_path(manifest_dir, "escape.json")
            (manifest_dir / "inside.json").write_text(json.dumps(prediction), encoding="utf-8")
            self.assertEqual(evaluator.resolve_input_path(manifest_dir, "inside.json"),
                             (manifest_dir / "inside.json").resolve())


def benchmark_sample():
    config = {"model_id": "synthetic-model", "model_revision": "rev1", "settings_sha256": "1" * 64}
    entry = {
        "match_id": "M7", "source_match_id": "128057", "split": "test",
        "video_id": "video-1", "video_fingerprint": {"algorithm": "sha256", "digest": "2" * 64},
        "annotation_id": "gsr-1",
        "annotations": "reference.json", "annotations_sha256": "0" * 64,
        "predictions": "predictions.json", "predictions_sha256": "0" * 64,
        "fps": {"numerator": 25, "denominator": 1},
        "dimensions": {"width": 1920, "height": 1080}, "video_frame_count": 100, "period": 1,
        "annotation_schema": "independent-image-boxes-v2", "annotation_source": "reviewed-boxes",
        "annotation_review": {"reviewer_id": "review-1", "review_version": "v1",
                              "status": "user_asserted", "reviewed_frames": 2, "total_sampled_frames": 2},
        "sampling": {
            "first_frame": 1, "frame_count": 2, "frame_step": 1, "frame_index_origin": 1},
    }
    manifest = {
        "format": "soccertrack-benchmark", "version": 2, "dataset_id": "SoccerTrack-v2",
        "dataset_revision": "v1.2", "annotation_revision": "rev1",
        "attribution": {"citation": "SoccerTrack v2", "source_url": "https://atomscott.github.io/SoccerTrack-v2/",
                        "license_url": benchmark.LICENSE, "changes": "normalized synthetic example"},
        "purpose": "evaluation", "split_override": None, "model_config": config,
        "model_config_sha256": benchmark.canonical_hash(config),
        "code_commit": "a" * 40, "evaluation_date": "2026-12-12", "matches": [entry],
    }
    obj = {**person("a"), "evidence": "observed"}
    reference = {
        "format": "soccertrack-independent-image-boxes", "version": 2,
        "dataset_revision": "v1.2", "annotation_revision": "rev1", "annotation_id": "gsr-1",
        "annotation_schema": "independent-image-boxes-v2", "frames": [
            {"frameIndex": 1, "timestampSeconds": 0, "coverage": "complete", "objects": [obj]},
            {"frameIndex": 2, "timestampSeconds": .04, "coverage": "complete", "objects": [copy.deepcopy(obj)]}],
        "events": [bas_event(40, 40, 2)],
    }
    prediction = {"format": "soccer-performance-lab-frame-detections", "version": 1,
                  "benchmark": {"dataset_revision": "v1.2", "video_id": "video-1",
                                "annotation_revision": "rev1", "annotation_id": "gsr-1",
                                "model_config_sha256": manifest["model_config_sha256"],
                                "code_commit": manifest["code_commit"]},
                  "frames": [{"timestampSeconds": 0, "detections": [detection("T1")]},
                             {"timestampSeconds": .04, "detections": [detection("T1")]}]}
    return manifest, reference, prediction


def bas_event(raw_ms, local_ms, frame):
    return {"raw_position_ms": raw_ms, "raw_clock": "1 - 00:00", "period": 1,
            "period_provenance": "explicit", "raw_label": "PASS", "canonical_label": "pass",
            "evidence": "observed", "alignment": {
                "method": "externally_verified_mapping_asserted", "version": "v1",
                "provenance": "reviewed frame mapping", "half_local_ms": local_ms, "frameIndex": frame}}


class SoccerTrackBenchmarkTests(unittest.TestCase):
    def test_synthetic_cli_and_hashes(self):
        manifest, reference, prediction = benchmark_sample()
        third = bas_event(5401000, 40, 2)
        third.update(period=3, raw_clock="90:01", period_provenance="inferred", alignment=None)
        reference["events"].append(third)
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory)
            for key, value in (("annotations", reference), ("predictions", prediction)):
                raw = json.dumps(value).encode()
                (path / manifest["matches"][0][key]).write_bytes(raw)
                manifest["matches"][0][key + "_sha256"] = hashlib.sha256(raw).hexdigest()
            manifest_path = path / "manifest.json"
            manifest_path.write_text(json.dumps(manifest), encoding="utf-8")
            output = json.loads(subprocess.run(
                [sys.executable, evaluator.__file__, str(manifest_path)],
                check=True, capture_output=True, text=True).stdout)
            self.assertTrue(output["official_split_comparable"])
            self.assertEqual(output["dataset_revision"], "v1.2")
            self.assertEqual(output["matches"][0]["metrics"]["detection"]["person"]["tp"], 2)
            self.assertEqual(output["metric_scope"]["native_gsr_pitch_space"], "unsupported")
            self.assertIn("unsupported", output["metric_scope"]["bas_event_map"])
            self.assertIn("Not HOTA or IDF1", output["metric_scope"]["association"])
            diagnostics = output["matches"][0]["metrics"]["sampled_person_box_association_diagnostics"]
            self.assertIn("sampled_frame_identity_switches", diagnostics)
            self.assertNotIn("identity_switches", diagnostics)
            self.assertEqual(output["matches"][0]["annotation_review_assertion"]["status"], "user_asserted")
            self.assertEqual(output["matches"][0]["bas_event_metadata_only"][1], third)
            manifest["matches"][0]["split"] = "train"
            manifest["split_override"] = "synthetic alternate split"
            manifest_path.write_text(json.dumps(manifest), encoding="utf-8")
            self.assertFalse(evaluator.run_manifest(manifest_path, .5)["official_split_comparable"])
            prediction["benchmark"]["annotation_revision"] = "other"
            raw = json.dumps(prediction).encode()
            (path / "predictions.json").write_bytes(raw)
            manifest["matches"][0]["predictions_sha256"] = hashlib.sha256(raw).hexdigest()
            manifest_path.write_text(json.dumps(manifest), encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "prediction benchmark provenance"):
                evaluator.run_manifest(manifest_path, .5)
            (path / "reference.json").write_text("{}", encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "hash mismatch"):
                evaluator.run_manifest(manifest_path, .5)

    def test_split_policy_and_overrides(self):
        manifest, _, _ = benchmark_sample()
        self.assertTrue(benchmark.validate_manifest(manifest))
        bad = copy.deepcopy(manifest)
        bad["matches"].append(copy.deepcopy(bad["matches"][0]))
        with self.assertRaisesRegex(ValueError, "leakage"):
            benchmark.validate_manifest(bad)
        bad = copy.deepcopy(manifest)
        other = copy.deepcopy(bad["matches"][0])
        other.update(match_id="M2", source_match_id="117093", split="validation",
                     video_id="another-video", annotation_id="another-annotation")
        bad["matches"].append(other)
        with self.assertRaisesRegex(ValueError, "duplicate video fingerprint"):
            benchmark.validate_manifest(bad)
        other["video_fingerprint"]["algorithm"] = "sha256-chunk-manifest-v1"
        with self.assertRaisesRegex(ValueError, "same fingerprint algorithm"):
            benchmark.validate_manifest(bad)
        bad = copy.deepcopy(manifest)
        bad["matches"][0]["split"] = "train"
        with self.assertRaisesRegex(ValueError, "override"):
            benchmark.validate_manifest(bad)
        bad["split_override"] = "explicit alternate split"
        self.assertFalse(benchmark.validate_manifest(bad))
        bad["purpose"] = "tuning"
        with self.assertRaisesRegex(ValueError, "held-out"):
            benchmark.validate_manifest(bad)
        for mid, (source, split) in benchmark.OFFICIAL_SPLIT.items():
            case, _, _ = benchmark_sample()
            case["matches"][0].update(match_id=mid, source_match_id=source, split=split)
            self.assertTrue(benchmark.validate_manifest(case))
            case["matches"][0]["split"] = "train" if split != "train" else "test"
            with self.subTest(match=mid), self.assertRaisesRegex(ValueError, "override"):
                benchmark.validate_manifest(case)

    def test_old_profile_is_rejected(self):
        manifest, reference, _ = benchmark_sample()
        manifest["version"] = 1
        with self.assertRaisesRegex(ValueError, "unsupported benchmark"):
            benchmark.validate_manifest(manifest)
        manifest["version"] = 2
        reference.update(format="soccertrack-normalized", version=1)
        with self.assertRaisesRegex(ValueError, "unsupported normalized"):
            benchmark.validate_reference(reference, manifest, manifest["matches"][0])

    def test_provenance_and_reproducibility(self):
        manifest, reference, _ = benchmark_sample()
        for mutate, error in (
            (lambda m: m["attribution"].update(citation=""), "citation"),
            (lambda m: m["attribution"].update(changes=""), "changes"),
            (lambda m: m["model_config"].update(model_revision="changed"), "hash mismatch"),
            (lambda m: m["matches"][0].update(video_id="https://example.test/?token=secret"), "identifier"),
            (lambda m: m["matches"][0].update(source_match_id="117092"), "source_match_id"),
            (lambda m: m["matches"][0].update(annotation_schema="gsr-v1"), "native GSR"),
            (lambda m: m["matches"][0]["annotation_review"].update(total_sampled_frames=3), "denominator"),
            (lambda m: m["matches"][0]["annotation_review"].update(reviewer_id=""), "reviewer_id"),
            (lambda m: m["matches"][0]["annotation_review"].update(status="independent_review_asserted",
                                                                    reviewed_frames=0), "at least one"),
        ):
            bad = copy.deepcopy(manifest)
            mutate(bad)
            with self.subTest(error=error), self.assertRaisesRegex(ValueError, error):
                benchmark.validate_manifest(bad)
        reference["annotation_revision"] = "changed"
        with self.assertRaisesRegex(ValueError, "annotation_revision"):
            benchmark.validate_reference(reference, manifest, manifest["matches"][0])

    def test_frame_and_evidence_validation(self):
        manifest, reference, _ = benchmark_sample()
        benchmark.validate_reference(reference, manifest, manifest["matches"][0])
        for mutate, error in (
            (lambda r: r["frames"].pop(), "missing"),
            (lambda r: r["frames"][1].update(frameIndex=1), "frame index"),
            (lambda r: r["frames"][1].update(timestampSeconds=.041), "timebase"),
            (lambda r: r["frames"][0].update(coverage="unknown"), "coverage"),
            (lambda r: r["frames"][0]["objects"].append(copy.deepcopy(r["frames"][0]["objects"][0])), "unique"),
            (lambda r: r["frames"][0]["objects"][0].update(label="sports ball", evidence="interpolated"), "interpolated"),
            (lambda r: r["frames"][0]["objects"][0].update(evidence="derived"), "derived"),
            (lambda r: r["events"][0].update(raw_position_ms=-1), "raw_position_ms"),
            (lambda r: r["events"][0]["alignment"].update(half_local_ms=39), "BAS frameIndex"),
            (lambda r: r["events"][0]["alignment"].update(half_local_ms=4000, frameIndex=101), "frame range"),
            (lambda r: r["events"][0]["alignment"].update(method="nominal-45-minutes"), "nominal offsets"),
            (lambda r: r["events"][0]["alignment"].update(provenance=""), "provenance"),
            (lambda r: r["events"][0].update(period=3), "period 3"),
        ):
            bad = copy.deepcopy(reference)
            mutate(bad)
            with self.subTest(error=error), self.assertRaisesRegex(ValueError, error):
                benchmark.validate_reference(bad, manifest, manifest["matches"][0])

    def test_rational_timebase_and_bas_boundaries(self):
        manifest, reference, _ = benchmark_sample()
        manifest["matches"][0]["fps"] = {"numerator": 30000, "denominator": 1001}
        reference["frames"][1]["timestampSeconds"] = 1001 / 30000
        reference["events"] = [bas_event(33, 33, 1), bas_event(34, 34, 2)]
        benchmark.validate_reference(reference, manifest, manifest["matches"][0])

    def test_bas_half_alignment_and_unsupported_period_retained(self):
        manifest, reference, _ = benchmark_sample()
        match = manifest["matches"][0]
        match["period"] = 2
        event = bas_event(2700760, 40, 2)
        event.update(period=2, raw_clock="2 - 45:00")
        third = bas_event(5401000, 40, 2)
        third.update(period=3, raw_clock="90:01", period_provenance="inferred", alignment=None)
        reference["events"] = [event, third]
        benchmark.validate_reference(reference, manifest, match)
        self.assertEqual(reference["events"][0]["raw_position_ms"], 2700760)
        self.assertEqual(reference["events"][1]["period"], 3)
        event["alignment"]["method"] = "nominal-45-minutes"
        with self.assertRaisesRegex(ValueError, "nominal offsets"):
            benchmark.validate_reference(reference, manifest, match)

    def test_oversized_input_rejected_before_read(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "large.json"
            with path.open("wb") as file:
                file.truncate(benchmark.MAX_INPUT_BYTES + 1)
            with path.open("rb") as source:
                wrapped = mock.MagicMock()
                wrapped.__enter__.return_value = wrapped
                wrapped.fileno.return_value = source.fileno()
                with mock.patch("pathlib.Path.open", return_value=wrapped):
                    with self.assertRaisesRegex(ValueError, "normalized JSON limit"):
                        benchmark.read_bounded(path, "annotations")
                    wrapped.read.assert_not_called()


if __name__ == "__main__":
    unittest.main()
