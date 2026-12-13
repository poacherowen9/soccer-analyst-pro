# Full-Match Video Analysis: Clean Release Integration

## Purpose
Prepare a narrowly scoped, reviewable integration of the existing experimental full-match video workflow into the current `main` application. This branch starts from `main`; do not import unrelated commits from `feature/full-match-video-analysis` or any other feature branch.

## Release constraints
- Browser-local processing only. Do not upload footage, annotations, checkpoints, or derived player data.
- No paid APIs, subscriptions, hosted inference, telemetry, or hidden costs. Do not add dependencies that require payment.
- No credentials, cookies, access tokens, signed URLs, or gated dataset downloads.
- Do not claim verified player identity, continuous ball trajectories, possession recognition, event recognition, frame-complete tracking, or objective accuracy without independently annotated held-out match validation.
- Label all detector/tracklet outputs as experimental and sampled. Preserve observed detections, predictions/interpolations, and missing gaps as distinct states.
- Preserve all current `main` application functionality and data formats. Avoid replacing the main `index.html` wholesale with a feature-branch copy.

## Scope
1. Port only the minimum full-match planner, local sequential runner, checkpoint/resume, person tracklet state, and related UI needed to expose the workflow from the existing Video Analysis area.
2. Port only compatible tests and workflow checks. Add tests that prove local-file-only operation, checkpoint source/settings binding, cancellation/resume behavior, malformed detector output rejection, and browser persistence where applicable.
3. Keep the SoccerTrack normalized image-box benchmark explicitly separate from native GSR pitch-space scoring and BAS event mAP. Native GSR/GS-HOTA and BAS mAP remain unsupported until dedicated typed evaluators exist.
4. Add explicit runtime/inference estimates, sample cadence, frame-rate provenance, detection coverage, gaps, and memory/resource bounds to the coach-facing report.
5. Assess high-resolution panoramic/tiled inference and an independent ball-candidate state machine as a separate implementation milestone within this release branch only if it can be tested rigorously. Otherwise leave them clearly marked as not yet supported and do not imply ball detections are ball tracking.
6. Keep the interface usable on desktop and mobile, with clear progress, cancellation, resume, and export states.

## Acceptance gates
- The branch must be based on current `main` and contain no unrelated feature-branch history.
- Exact-head CI must pass for the final commit.
- Browser tests must run in CI; local absence of Playwright is not a substitute for CI evidence.
- No real-match accuracy claims. Independent authorized annotated footage remains a separate validation requirement.
- Keep this PR draft until a human review confirms the integration and release notes.

## Non-goals
- No changes to `main`.
- No PR merges or deployment from this branch.
- No access to or download of gated SoccerTrack footage/annotations.

## Stage 1A: standalone checkpoint validation

`video-checkpoint.js` is an experimental, synchronous, dependency-free module. It is not connected to the app, a runner, or storage. A plan specifies `totalFrames`, `frameDurationUs` and `framesPerChunk` as positive safe integers; frames and chunks are zero-based, with half-open frame and microsecond intervals. The plan describes fixed-cadence sample indices, not decoded source frame indices or measured source frame rate. Its signature is the exact canonical JSON of those three fields, not a cryptographic digest. It does not cover detector, model, runtime or other settings; a future runner must bind all processing-affecting settings before resuming.

The caller supplies a 64-character lowercase hexadecimal opaque source fingerprint. This module does not compute or verify it: callers must derive it from the actual source content using a suitable content fingerprint, not a filename, size, or modification time, and must not encode private data into it. No video, URLs, credentials, annotations or personal data belong in the schema. `serializeCheckpoint(plan, fingerprint, completedCount)` produces a canonical JSON checkpoint for a contiguous completed prefix. `validateCheckpoint(json, plan, fingerprint)` validates untrusted JSON against an independently supplied plan and fingerprint and returns the claimed next chunk index, chunk count and `allChunksClaimedComplete` flag. Callers must independently establish that those chunks actually completed before using the result to resume; the module cannot establish that fact.

The schema is closed and versioned; only exact canonical JSON is accepted, including key order and no whitespace or duplicate keys. Limits are 10,000,000 planned samples, 1,024 chunks, safe-integer microsecond duration, and 262,144 UTF-8 bytes per checkpoint. Boundaries, order, timestamps and progress are checked against the plan. These checks detect inconsistency, not malicious forgery: neither the checkpoint nor the caller-supplied fingerprint is authenticated, and a consistent forged prefix can pass validation.

No storage adapter, atomic writes, crash safety, decoder, cancellation, detector, tracker, or browser persistence is implemented or tested here. A validated prefix is not proof of successful inference. Observed, predicted/interpolated and missing data are not represented in this schema; a future runner must keep them separate. Player identity, ball tracking, possession, formation recognition and real-match accuracy remain unsupported. Synthetic Node tests do not validate actual video or browser behavior.

The checkpoint module requires `TextEncoder` and `Object.hasOwn`; older browsers without them are unsupported. Its plan objects must come from the same JavaScript realm as the module.

## Stage 1B: source-content fingerprint

`video-source-fingerprint.js` is a standalone, asynchronous browser/Node helper, not wired to the app, runner or storage. `fingerprintSource(blob, signal)` accepts a local `Blob`/`File` (including an empty one) and optional `AbortSignal`, and returns a lowercase 64-character hexadecimal fingerprint compatible with the checkpoint module. It reads all content, never metadata, in fixed 1 MiB slices, up to 8 GiB. Work is sequential and memory per slice is bounded; hashing a large file can still take substantial time and cannot be resumed. Cancellation is checked before and after each asynchronous read or digest; an in-flight browser operation cannot itself be interrupted. Aborts reject with an `AbortError`.

The fingerprint is a domain-separated SHA-256 hash chain, **not** the ordinary SHA-256 of the file. All integers below are unsigned 64-bit big-endian and domains are UTF-8 strings ending in a zero byte, prefixed with `soccer-performance-lab/source-fingerprint/v1/`: initialize with SHA-256(`init`, byte length); for each fixed-size slice use SHA-256(`chunk`, previous digest, zero-based index, slice length, slice bytes); finish with SHA-256(`final`, previous digest, slice count). Built-in Web Crypto is required (in browsers, normally a secure context). It is designed to bind the full content, but is not an authenticated identity or proof of processing, and no collision-resistance guarantee extends beyond SHA-256's assumptions. A future adapter must fingerprint the same immutable source used for processing. The helper does not upload, persist or log source data and does not provide atomic writes or crash-safe resume.

This stage does not make full-match analysis usable: the experimental runner still requires an injected `inferFrame` adapter. No UI, storage or runner integration, model download, player identification, ball tracking, possession or accuracy claims are included.
