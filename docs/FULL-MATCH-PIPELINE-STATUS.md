# Full-match video pipeline implementation status

Status: **experimental engineering implementation; not a validated football-analysis product**.

## What the browser app now does

- Accepts a local video file for the full-match workflow. Direct provider URLs and embedded players remain available for other workflows but are not used by this resumable runner.
- Offers declared processing cadences of 1, 2 or 5 samples per second and bounded 15, 30 or 60 second chunks.
- Computes a content-bound SHA-256 manifest fingerprint by hashing ordered 4 MiB file slices. The whole video is never loaded into one JavaScript ArrayBuffer for fingerprinting. This is not the conventional SHA-256 digest of the raw complete file.
- Seeks through the video in timestamp order. After a seek, where supported, it uses requestVideoFrameCallback mediaTime as the presented-frame timestamp. The already-decoded initial frame and browsers without that API use a video.currentTime source label. The result records counts by timestamp source so fallback timestamps are not mistaken for browser-presented mediaTime.
- Rejects backwards presented timestamps and callback timestamps outside one source-frame interval plus 5 ms from the requested seek target. The source frame rate is taken from an explicit runner option or `video.frameRate`; when neither is available, the runner uses a documented 24 fps fallback. This tolerance is included in the processing signature so resumes cannot mix results created under different timing assumptions. It is not proof that the captured canvas matches the callback frame; sparse or unusual variable-frame-rate videos may be rejected and need device-specific validation.
- Skips repeated presented-frame timestamps rather than inferring the same presented frame multiple times.
- Runs the existing RF-DETR Nano COCO detector in the browser. The model returns generic person and sports-ball detections, not verified football players.
- Loads `onnx-community/rfdetr_nano-ONNX` revision `eae21cee0687a91bcf9fa071605c48d7705d2d91` with Transformers.js 3.8.1 (WebGPU q4f16 or WASM q4). The runtime and model are downloaded on first use; video frames are passed to the local detector. Frames are resized to at most 640 pixels wide, JPEG encoded at quality 0.78, and inference requests a 0.1 threshold and percentage coordinates. The adapter retains valid person and sports-ball boxes in 0–100 image percentages; the tracker uses 0.35 to start tracklets and 0.1 for low-confidence recovery.
- Associates person detections into provisional anonymous tracklets using high-confidence matching followed by low-confidence recovery. When a detection has an ambiguous assignment between candidate tracks, the tracker abstains: it preserves the detection as ambiguous without assigning a tracklet ID or mutating either candidate trajectory. The current browser integration does not supply appearance embeddings, so clear matching is based on box geometry and motion.
- Persists each completed chunk's detections and tracking checkpoint in IndexedDB. The checkpoint is bound to the content fingerprint, cadence/chunk settings, exact pinned detector model revision, Transformers.js runtime, inference settings, tracker version and tracker options. A change in any of these creates a separate checkpoint namespace rather than mixing incompatible detections.
- Offers pause, resume and cancel controls. A completed chunk is committed before the checkpoint marks it complete. An interrupted chunk is safely reprocessed on resume.
- Reports scheduled timestamps, unique timestamp samples, duplicate samples skipped, timestamp-source counts, generic person/ball detections and provisional tracklet count.
- Displays per-tracklet observation coverage, confidence, normalized screen-space path/displacement and screen-space speed in the app. Ambiguous detections are counted at match level but are deliberately not attributed to either candidate track; therefore a per-track ambiguity rate is unavailable (`n/a`), not zero. Coaches can manually link anonymous tracklets to roster entries after reviewing them; these links are explicitly coach-confirmed and do not merge tracklet IDs.
- Exports a JSON tracklet summary with per-tracklet metrics and any coach-reviewed roster links. The report explicitly marks physical distance/speed unavailable and states the validation limitations.

## What it does not yet do

- It does not guarantee every player is visible. Camera framing, zoom, cuts, occlusion and the source video itself determine what can be observed.
- It does not establish roster identity, jersey number, team or playing position automatically. Any roster link shown is a manual coach decision, not model recognition.
- It does not yet detect and compensate robustly for camera cuts, zoom, pan, tilt, rotation or perspective changes.
- It does not yet produce validated pass, reception, carry, shot, tackle, interception, duel, pressure or goalkeeper event totals.
- It does not report pitch metres, distance covered, calibrated speed, acceleration or sprint counts. The current tracklet motion summaries are uncalibrated screen-space image percentages only. Physical metrics require valid pitch calibration and suitable temporal coverage.
- It does not calculate a validated player performance rating. Tracklet IDs are not player IDs, and incomplete coverage must not be treated as poor performance.
- It has not been benchmarked on a held-out set of independently annotated, authorized real matches. Synthetic tests are not real-match validation.

## Resume and local data

The browser stores chunk detection output and checkpoint metadata in IndexedDB under the application origin, in separate transactions. A chunk written without its checkpoint is reprocessed and overwritten on resume. Noncontiguous or incomplete checkpoints are rejected. Coach-reviewed tracklet-to-roster links are stored separately in localStorage and are included in the exported tracklet report. Resuming requires reselecting the same video content and settings and starting again; there is no stored-run browser. Reports are rebuilt only after the run is resumed/completed, and the JSON summary does not export individual frame detections. The effective plan key includes a processing signature; if any settings differ, the old checkpoint is not reused. Browser storage quotas vary by device; a quota error stops the job rather than silently discarding data. Clearing site data may delete local analysis records.

On resume, chunk observations, normalized person/ball detection boxes, counts and tracker checkpoint totals are checked for consistency. Missing legacy aggregate fields are rebuilt from observations; inconsistent or malformed records require recovery or a restart. Null and error-shaped inference results remain distinct from detections. Custom adapters must return supported labels, finite scores and normalized boxes or the current chunk is not committed.

## Automated test coverage

The CI workflow checks browser script syntax and runs deterministic tests for:
- 90-minute processing-plan chunk/sample counts and checkpoint validation.
- Sequential decode order, timestamp provenance, detection persistence, model-version checkpoint isolation and resume behavior.
- Cancellation during bounded source hashing, pause/resume and cancellation while paused.
- Presented-frame duplicate suppression using a simulated lower-frame-rate source.
- Two-stage high/low confidence tracklet association, low-confidence recovery, ball exclusion from person tracks, and fragmentation after long observation gaps.
- Multi-chunk interruption and resume, persisted sample order and tracker state, cancellation during seek/inference, and simulated chunk/checkpoint write failures.
- Decoder errors, source-frame-cadence callback/seek timestamp boundaries, backwards timestamps, short occlusion, large movement and ambiguous-association abstention with candidate-track immutability.
- Browser smoke coverage of IndexedDB close/reopen and resume with synthetic video and detector adapters; it does not exercise real media decoding or model inference.

These tests do not validate model accuracy on real match footage. A release claim requires the separate held-out match benchmark described in VIDEO-VALIDATION-PROTOCOL.md.
