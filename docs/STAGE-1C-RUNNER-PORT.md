# Stage 1C: browser-local sequential runner port

## Branch and dependency
This work is stacked on Stage 1B branch `work/stage1b-canonical-fingerprint` at the reviewed candidate head. It must remain a clean, narrow continuation of `release/full-match-video-analysis`, not a merge or retarget of `feature/full-match-video-analysis`.

## Objective
Port the smallest independently testable browser-local full-match processing runner from the older experimental feature branch, then integrate it into the current application in a later, additive step. The runner must process a user-selected local video sequentially at a declared sample cadence, with bounded chunks, pause/resume/cancel, deterministic checkpointing, and explicit evidence/provenance reporting.

## Required reuse and contracts
- Use `video-fingerprint.js` v2 `fingerprintSource` for source identity. Do not retain the older runner's separate 4 MiB hash implementation or introduce another fingerprint format.
- Bind resumable state to the exact source fingerprint, canonical plan, sample cadence, pinned model revision, runtime version, inference settings, tracker version/options, and timestamp tolerance/provenance.
- Reuse `video-checkpoint.js` where its schema is applicable. If runner-specific checkpoint fields are required, define a closed, versioned extension and document why; do not silently create a competing incompatible schema.
- Read and decode the source locally. Never upload video, frames, detections, annotations, checkpoints, roster data, or reports.
- Keep the current detector adapter injectable and browser-local. Any model/runtime download must be pinned, free, and must not receive user footage or derived data.
- Keep player tracks anonymous until a coach explicitly reviews and assigns an identity. Never infer jersey, team, position, or roster identity from generic COCO detections.
- Preserve observed detections, ambiguous associations, missing samples, and any interpolation as separate states. Do not turn missing observations into facts.
- Screen-space movement is not pitch distance, physical speed, or a performance rating.

## Engineering gates
1. Port planner, runner, and anonymous tracklet engine as isolated modules, with no wholesale copy of `index.html`.
2. Prove exact content/settings/model/runtime binding and rejection of changed or malformed checkpoints.
3. Prove interrupted-chunk recovery, cancellation boundaries, strictly increasing presented timestamps, duplicate-frame handling, and deterministic resume.
4. Bound source reads, per-frame image dimensions, per-chunk records, storage writes, and memory growth. Fail visibly on quota/resource limits.
5. Add tests for malformed detector output, ambiguous assignments, gaps, duplicate detections, missing frames, stale checkpoints, and browser storage failure.
6. Run syntax checks, all relevant Node tests, offline Python tests, and browser tests in CI on the exact final head. Do not claim CI passed while a run is approval-gated.
7. Keep the PR draft and unmerged. Do not deploy or change `main`.

## Current implementation snapshot (draft)
The branch now contains:
- `video-sample-planner.js`: deterministic microsecond sample plan, 0.1–10 fps cadence, 5–120 second chunks, 10-million-frame ceiling and 1,024-chunk ceiling. It emits the exact closed plan shape consumed by Stage 1A checkpoint validation.
- `video-analysis-runner.js`: sequential local Blob-URL video runner with content fingerprint v2, settings/model/runtime/full-plan binding, chunked local persistence, abort/pause hooks, detector-output validation, a 16 MiB serialized chunk ceiling, and replayable chunk integrity digests.
- `video-anonymous-tracklets.js`: normalized screen-space person tracklets with a 0.3 default minimum confidence, conservative ambiguity abstention, gap resets, and no roster identity or physical-distance claims.
- Focused Node tests and `.github/workflows/stage1c-runner.yml` for syntax, planner, tracker, runner, browser IndexedDB/local-Blob checks, and a generated local WebM decoder test using Chromium's MediaRecorder and actual HTMLVideoElement seeking. The decoder test also asserts that processing emits no external network requests.

The runner currently accepts a caller-supplied local detector adapter and local store. It requires the video element to use a `blob:` URL, but the caller remains responsible for creating that URL from the same selected File/Blob that is fingerprinted. IndexedDB is available through the supplied adapter; transaction completion and browser quota failures are surfaced. Detector output is limited to 100 detections per frame, each box must lie within the source-frame pixel bounds, each frame is capped at 8,192 pixels per side and 12,000,000 total pixels, and each serialized chunk is capped at 16 MiB. The runner does not upload the source file or its derived data. The inference adapter itself must remain local and must not send frames or detections to a network service.

Checkpoint semantics: Stage 1A stores a contiguous completed-chunk prefix bound to the source fingerprint and canonical sampling plan. The runner separately binds that checkpoint wrapper and each stored chunk to a canonical settings digest covering the full plan, model revision, runtime revision, runner version, inference settings and timestamp tolerance. Chunk integrity digests detect accidental/local record corruption; they are not cryptographic authentication against a user who can rewrite IndexedDB and recompute hashes. A chunk is persisted before its checkpoint prefix is advanced, so an interrupted write leaves an unclaimed chunk that is safely reprocessed. A checkpoint that claims a missing or mismatched chunk is rejected.

Timestamp semantics: the initial runner uses the browser's `seeked` event and `currentTime` as timestamp provenance. It skips duplicate/non-increasing decoded timestamps and abstains from inference when absolute drift exceeds the configured tolerance (default 250 ms). This is not frame-exact presentation timestamp validation. The default absolute timestamp tolerance is 250 ms; out-of-tolerance samples and duplicate/non-increasing timestamps are explicitly excluded from inference. Browser media seeking can land on nearby decodable frames; a later browser integration must test `requestVideoFrameCallback()` on supported browsers and retain explicit fallback provenance. No frame is silently relabeled as the requested timestamp.

The browser suite includes both a synthetic video-element fixture for deterministic IndexedDB/resume tests and a generated local WebM file decoded by a real Chromium HTMLVideoElement. This exercises real browser decoding and presented-frame timestamp callbacks, but it is not full website UI integration and is not an independent real-match accuracy benchmark. This branch is not integrated into the live site.

## Explicit non-goals
No validated player identity, jersey recognition, continuous ball trajectory, possession, passes, shots, tackles, event totals, formations from video, calibrated physical metrics, or objective player ratings. Those require separate validated components and independently annotated authorized real-match footage.

## Reference implementation
The older `feature/full-match-video-analysis` branch contains an experimental planner/runner/tracker and tests. Inspect it as reference only. Selectively port and adversarially review; do not import its unrelated history or assume its existing tests prove real-match accuracy.
