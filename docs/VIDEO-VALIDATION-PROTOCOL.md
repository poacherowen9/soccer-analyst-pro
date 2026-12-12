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

## 8. Privacy and rights

Only analyze footage the uploader is authorized to process. Keep processing local, do not bypass provider controls, and do not upload video or annotations to external inference/storage services. Treat identifiable player video and roster mappings as sensitive personal data; apply appropriate notices, access restrictions, retention and deletion controls, especially where minors may appear. This engineering protocol is not legal advice or a legal compliance certification.


## 9. Experimental sequential runner status

The browser app now offers a local-file full-match processing mode. It seeks through the source at a declared cadence, waits for the browser's presented-frame callback where available, records requested and presented timestamps, skips duplicate presented timestamps, runs the existing local detector, and writes each completed chunk before marking that chunk complete in its checkpoint. The source fingerprint is a SHA-256 digest of an ordered manifest of SHA-256 digests over 4 MiB file slices. This avoids loading the entire video into memory; it is not the raw file's conventional SHA-256 digest.

The streaming tracker uses a two-stage high/low confidence association pass with motion/box geometry and optional appearance vectors. It creates anonymous tracklet IDs only. It intentionally does not bridge long gaps or assert that a reappearing player is the same person. Tracklets remain unassigned to roster identities. The browser report distinguishes scheduled timestamps from unique presented frames and duplicate samples skipped.

Automated tests cover planner boundaries, local runner provenance, checkpoint resume, detection persistence, duplicate-frame suppression at a simulated low source frame rate, and synthetic tracking fixtures for high/low confidence matching and long-gap fragmentation. These tests verify software behavior on controlled fixtures only. They do not establish real-world detection recall, identity accuracy, HOTA/IDF1, pitch-coordinate accuracy, tactical accuracy or player-stat accuracy.
