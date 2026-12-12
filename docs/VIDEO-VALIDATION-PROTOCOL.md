# Full-match video validation protocol

Status: **design and benchmark specification only**. This document does not certify the current detector or tracker.

## 1. What must be validated separately

A single aggregate score is not enough. The pipeline has distinct failure modes and each needs its own ground truth:

1. **Detection:** Did the model find each visible person and ball in the sampled frame?
2. **Track continuity:** Did detections belonging to the same visible person retain a stable track ID?
3. **Roster identity:** Is that track actually the named player? A tracklet ID is not a roster identity.
4. **Team/role:** Is the person a player on the home/away team, goalkeeper, or official?
5. **Pitch calibration:** Does the image location map to the correct pitch coordinate?
6. **Tactical interpretation:** Is the phase, formation, or event label correct?
7. **Player metrics:** Are derived quantities accurate enough for their stated units and intended use?

A result at one layer cannot be used as proof of another. For example, high person-detection recall does not establish player-ID accuracy.

## 2. Dataset unit and split policy

The independent unit is a **match**, not a frame. All frames and clips from one match must remain in exactly one split. Use separate train, validation and held-out test match sets. Do not tune thresholds on the held-out test set.

Every match entry must record:
- Stable match identifier and source-video content fingerprint. The current browser runner uses SHA-256 digests of ordered 4 MiB file slices and hashes the digest manifest; this is a content-bound manifest fingerprint, not the raw-file SHA-256.
- Footage rights/permission status and annotation permission reference (keep sensitive documents outside the repository).
- Video duration, frame rate, resolution, aspect ratio and camera setup.
- Model repository, immutable revision, exact model files and runtime versions.
- Application commit, processing cadence, confidence/NMS thresholds and calibration revision.
- Annotation revision, annotator/reviewer status and known limitations.

Do not commit match footage, personally identifying player information, consent forms, or private annotations to the public repository.

## 3. Annotation format

Annotations are timestamped observations. Each sampled timestamp may contain zero or more objects. Use stable **anonymous ground-truth IDs** within a match. Link a ground-truth ID to a roster identity only where an authorized reviewer can establish it; otherwise leave `roster_player_id` null.

Required annotation fields:
- `timestamp_seconds`: source-video time, finite and strictly increasing.
- `frame_index`: decoded source frame index where available.
- `objects[]`: `person` or `sports_ball`, normalized pixel box, stable anonymous `identity_id` for people, and visibility/occlusion state.
- Person metadata: team, role, roster identity (optional), jersey number (optional), and evidence/source for any identity assignment.
- Optional pitch coordinate only when a reviewed calibration supports it.
- Optional possession, phase, formation and event labels with reviewer/source and uncertainty.

Unknown is a valid annotation. Do not force a player identity, team, role, possession, event or formation when the annotator cannot determine it.

## 4. Sampling and coverage requirements

The report must include the original video duration and the exact set of processed timestamps. Distinguish:
- Source frames decoded.
- Frames submitted to inference.
- Frames skipped by policy.
- Frames unavailable due to decode/CORS/provider errors.
- Frames rejected by inference.
- Frames with no visible players.
- Frames with incomplete pitch/player visibility.

Never call a 1-second or 15-second sample stream continuous tracking. Report cadence, largest timestamp gap and processed-frame coverage. A full-match job is not complete if any segment was silently skipped.

For player-level match metrics, coverage must be reported per player and per match segment. Missing observations remain unknown; they are not zero movement or zero activity.

## 5. Metrics

### Detection
Report per-class TP, FP, FN, precision, recall and AP/mAP where the annotation density and evaluator support it. Include IoU thresholds, confidence thresholds and per-match breakdowns. Include failure counts and visibility strata (near/far, occluded, crowded, camera type).

### Tracking
Use a standard multi-object tracking evaluator where feasible:
- HOTA, DetA, AssA and LocA.
- IDF1, ID precision/recall and identity switches.
- Fragmentation and track coverage.
- Reacquisition after occlusion and camera cuts.
- Results stratified by track duration, occlusion and player density.

If a standard metric cannot be computed, label the alternative precisely and do not call it HOTA/IDF1.

### Roster identity
Evaluate only frames/track segments with reviewed roster identity ground truth. Report top-1 identity accuracy, unknown/rejected rate, false identity assignment rate and substitution handling. False confident identity assignments are a critical failure.

### Pitch calibration
Compare projected player/field points with manually annotated pitch coordinates. Report mean/median/95th percentile error in metres and coverage. Revalidate after zoom, pan, tilt, camera cuts or changes in field view. Screen-space movement is not pitch distance.

### Tactical phase and formation
Compare against independent coach annotations. Report per-class precision/recall/F1, confusion matrices, unknown/abstention rate and segment coverage. Keep in-possession and out-of-possession results separate. Synthetic coordinate fixtures are engineering tests, not real-match validation.

### Events and player metrics
Use event-level matching with declared temporal/spatial tolerances. Report precision/recall and false positives per 90 minutes for passes, receptions, shots, tackles, interceptions, duels and other supported event types. Only derive workload metrics from sufficiently dense, calibrated trajectories; document the cadence and uncertainty. Do not infer accelerations/sprints from sparse samples.

## 6. Minimum release gate

A release claim of **validated full-match player tracking** requires:
- Multiple independently annotated, authorized full matches in the held-out test split, spanning more than one camera setup and match conditions.
- No train/test match leakage.
- Per-match and aggregate metrics for detection, tracking and identity, with denominators and uncertainty.
- Explicit per-player and per-segment coverage, including long gaps and inference failures.
- Reviewed pitch calibration error before reporting metres, distance or speed.
- A documented failure analysis and an independent review of annotation quality.
- No critical privacy, licensing, security or data-rights blocker.

There is no arbitrary single accuracy percentage that makes every camera setup valid. Acceptance thresholds must be set before held-out evaluation for each intended camera class and use case. If a camera setup fails, the application must state that it is unsupported or return insufficient evidence.

## 7. Current known limitations

The selected RF-DETR Nano checkpoint is a generic COCO person/sports-ball detector, not a football-specific player identity model. The legacy review sampler remains capped at 40–120 frames. A separate experimental local runner now processes a complete local file at a declared 1, 2 or 5 processed frames/second, saves bounded chunks in IndexedDB, resumes completed chunks, and runs a two-stage provisional tracklet association pass. It suppresses duplicate presented-frame timestamps where requestVideoFrameCallback is supported. This is engineering functionality, not a real-match validation result. The tracker uses box geometry, motion and optional appearance descriptors; it does not identify named roster players, and it has no independently validated camera-cut, zoom, pan or perspective compensation. Current formation inference remains coordinate-derived and requires reviewed pitch calibration. These components are not a validated full-match player-identity or performance-rating system.

The project currently has no user-supplied, authorized, manually annotated real match benchmark available. Therefore no real-match validation result can be claimed yet.

## 7a. SoccerTrack v2 v1.2 offline benchmark input

`docs/templates/soccertrack-benchmark-manifest.json` is an intentionally incomplete,
data-free version 2 template for the existing `scripts/evaluate_video_tracking.py`
CLI. Fill every null, except `split_override` for the official split, and run
`python3 scripts/evaluate_video_tracking.py path/to/manifest.json`. Annotation and
prediction paths must be relative to and contained in the manifest directory.
Keep the completed manifest, predictions and annotations private when necessary;
do not include URLs with credentials, tokens, signed links, video or raw frames.
File identifiers are opaque identifiers, not access URLs.

The official match-level policy is train M1/117092, M3/118575, M4/118576,
M5/118577, M6/118578 and M8/128058; validation M2/117093 and M10/132877;
test M7/128057 and M9/132831. A changed assignment requires a nonempty
`split_override` reason and produces `official_split_comparable: false`.
Test matches cannot be included in a `tuning` run, even with an override.
These checks do not prove that earlier tuning did not use test data; freeze the
model and configuration before accessing the held-out results, and independently
audit that history. `official_split_comparable` concerns split assignment only,
not annotation quality or benchmark validity.
Video fingerprints must use one consistent algorithm throughout the manifest;
duplicates are rejected even if the declared IDs differ. `sha256` means the
conventional whole-file digest; `sha256-chunk-manifest-v1` is the browser
runner's different 4 MiB-slice manifest fingerprint. This check depends on
honest, correct fingerprints and cannot detect edited clips from the same match.

The model configuration hash is SHA-256 of UTF-8 JSON with sorted keys, compact
separators and ASCII escaping (`soccertrack_benchmark.canonical_hash`). The
settings hash must bind the actual complete settings and model artifact selection;
the tool checks the declared hash and prediction provenance, not the contents of
an external model or the truth of user-entered declarations. Record a full commit
SHA and the SHA-256 of each local annotation and prediction file. The prediction
export must include a `benchmark` object with exactly `dataset_revision`,
`video_id`, `annotation_revision`, `annotation_id`, `model_config_sha256`, and
`code_commit`, matching the manifest.

The annotation file is **not native GSR or BAS**. It is an optional,
separately prepared `soccertrack-independent-image-boxes` version 2 JSON object
with `dataset_revision`, `annotation_revision`, `annotation_id`, `annotation_schema`, `frames`, and
`events`. Each sampled frame contains `frameIndex`, `timestampSeconds`,
`coverage: "complete"`, and
`objects`; each object has `id`, evaluator-compatible `label` and `boxPercent`,
and `evidence`. Every detection-metric object must be `observed`. Derived and
interpolated objects, including auxiliary reconstructed ball tracks, are rejected
as independent detection ground truth. GSR pitch coordinates do not themselves
establish observed image bounding boxes; use separately annotated boxes or
do not run box metrics. Native GSR pitch-space scoring, GS-HOTA, IDF1 and BAS
mAP are **unsupported**. The scorer does not implement a native-file adapter.
The source identifier and review record (`reviewer_id`, `review_version`, status,
reviewed frame count and sampled-frame denominator) are required assertions;
even `independent_review_asserted` is not verified by this validator.
That assertion requires at least one reviewed sampled frame and does not imply
complete independent review; inspect its numerator and denominator.
`coverage: "complete"` and `observed` are likewise assertions, not proof.
The legacy generic evaluator format
does not enforce SoccerTrack policy; use this versioned format for that policy.
Sampling specifies the first index, count, step and explicit 0- or 1-based
origin; every declared sample must be present in order. With rational `fps`,
the timestamp must equal `(frameIndex - frame_index_origin) / fps` within one
nanosecond. This assumes a constant-rate, first-decoded-frame timebase; variable
frame rate and unverifiable timestamps are unsupported.

Each optional BAS metadata record preserves `raw_position_ms`, `raw_clock`,
`period`, `period_provenance`, `raw_label`, `canonical_label`, `evidence` and
`alignment`. For the declared video period, alignment requires `method:
"externally_verified_mapping_asserted"`, `version`, `provenance`, `half_local_ms`
and `frameIndex`. The validator checks only that the asserted half-local mapping
is internally consistent using `floor(half_local_ms * fps / 1000) +
frame_index_origin`; it cannot verify that the raw match clock actually maps to
that time. A nominal 45-minute subtraction is approximate and is not accepted
as frame-exact. Period 3 and events from a different video period are retained
with null alignment, never silently mapped to period 2. Verify frameStart and
release-specific conventions independently. BAS event metadata is preserved in
the local report but **no event matching, precision, recall or mAP is computed**.

The report names image-box source and declared review coverage, and reports
generic person/ball box results only over sampled frames. Custom sampled-frame
switch/fragmentation diagnostics are not HOTA, IDF1, continuous tracking or
player identity accuracy. Each normalized annotation and prediction JSON is
limited to 8 MiB before parsing; larger files are rejected. Multi-gigabyte native
GSR JSON is not supported by this path. The earlier version 1 SoccerTrack
profile is rejected; it lacked required timing and review provenance.

For CC BY 4.0, supply a suitable SoccerTrack v2 citation, the dataset source,
the [license](https://creativecommons.org/licenses/by/4.0/) link, and a
description of changes (or explicitly state none). The report includes these
fields, dataset/annotation revisions, source IDs, split, input hashes, settings,
commit, timebase and dimensions. Synthetic tests validate software only; they
do not validate a detector, identify footballers, or establish real-match accuracy.

## 8. Privacy and rights

Only analyze footage the uploader is authorized to process. Keep processing local, do not bypass provider controls, and do not upload video or annotations to external inference/storage services. Treat identifiable player video and roster mappings as sensitive personal data; apply appropriate notices, access restrictions, retention and deletion controls, especially where minors may appear. This engineering protocol is not legal advice or a legal compliance certification.


## 9. Experimental sequential runner status

The browser app now offers a local-file full-match processing mode. It seeks through the source at a declared cadence, waits for the browser's presented-frame callback where available, records requested and presented timestamps, skips duplicate presented timestamps, runs the existing local detector, and writes each completed chunk before marking that chunk complete in its checkpoint. The source fingerprint is a SHA-256 digest of an ordered manifest of SHA-256 digests over 4 MiB file slices. This avoids loading the entire video into memory; it is not the raw file's conventional SHA-256 digest.

The streaming tracker uses a two-stage high/low confidence association pass with motion/box geometry and optional appearance vectors. It creates anonymous tracklet IDs only. It intentionally does not bridge long gaps or assert that a reappearing player is the same person. Tracklets remain unassigned to roster identities. The browser report distinguishes scheduled timestamps from unique presented frames and duplicate samples skipped.

Automated tests cover planner boundaries, local runner provenance, checkpoint resume, detection persistence, duplicate-frame suppression at a simulated low source frame rate, and synthetic tracking fixtures for high/low confidence matching and long-gap fragmentation. These tests verify software behavior on controlled fixtures only. They do not establish real-world detection recall, identity accuracy, HOTA/IDF1, pitch-coordinate accuracy, tactical accuracy or player-stat accuracy.
