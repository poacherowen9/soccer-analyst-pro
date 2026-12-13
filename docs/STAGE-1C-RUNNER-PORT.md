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

## Explicit non-goals
No validated player identity, jersey recognition, continuous ball trajectory, possession, passes, shots, tackles, event totals, formations from video, calibrated physical metrics, or objective player ratings. Those require separate validated components and independently annotated authorized real-match footage.

## Reference implementation
The older `feature/full-match-video-analysis` branch contains an experimental planner/runner/tracker and tests. Inspect it as reference only. Selectively port and adversarially review; do not import its unrelated history or assume its existing tests prove real-match accuracy.
