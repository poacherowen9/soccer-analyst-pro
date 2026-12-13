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

## Stage 1B: local source-content fingerprint

`video-fingerprint.js` separately exports the asynchronous `fingerprintSource(blob, {signal})` helper for a local Blob or File. It uses built-in Web Crypto SHA-256, with fixed 1 MiB slices and a 64 GiB source-size limit. It does not read names, modification times, URLs or file metadata other than the actual Blob size. It does not access storage or the network. A browser needs `Blob.prototype.slice`, `Blob.prototype.arrayBuffer`, and Web Crypto in a secure context; the caller must handle unavailable APIs, read errors and cancellation. Older browsers without these APIs are not supported.

The lowercase 64-hex result is **not the SHA-256 of the entire file**. Version 1 hashes a domain prefix `soccer-performance-lab:source-fingerprint:v1:` followed by a one-byte record type (0 initial, 1 chunk, 2 final), two big-endian unsigned 64-bit integers (source byte length and zero-based chunk index, or total chunk count in the final record), the preceding 32-byte digest where applicable, and the chunk bytes for type 1. The initial record has no preceding digest or content. Ordered chaining and the final record bind the bytes, total length and boundaries without retaining all chunk digests. The fixed format and slice size are part of the algorithm; a different version requires a distinct namespace.

Cancellation is cooperative: it is checked before and after each asynchronous read and digest, not while a browser operation is running. The helper is not wired to the checkpoint validator or app. A fingerprint is not authentication, proof that data was processed, or proof that a subsequently supplied video element uses the same content. No real footage, inference, model, persistence, end-to-end video workflow or match accuracy is tested here.


## Stage 1B follow-up: canonical manifest acceptance requirements

The current v1 chained-digest helper is a useful bounded-read prototype, but the release integration requires an independently reviewable canonical root manifest. The next revision must retain bounded sequential reads and must never concatenate the source file or retain all source bytes. Each chunk digest must be domain-separated and bind the algorithm/version, zero-based chunk index, chunk byte length, and chunk bytes. The root digest must be computed over a deterministic UTF-8 serialization of a closed manifest containing the algorithm identifier, version, total source byte length, fixed chunk size, chunk count, ordered chunk digests, and final-chunk length. Empty input must have zero chunks and a final-chunk length of zero. The root serialization must have one canonical key order and no optional/ambiguous fields.

The implementation must use the browser Web Crypto API only, not a Node-specific crypto fallback. Cancellation must be checked before and after every asynchronous slice read and digest; an in-flight browser read or digest may not be interruptible. Tests must cover 0, 1, exactly one chunk, one byte over a chunk, multiple chunks, identical content with changed file metadata, changed content with identical metadata, malformed sources/options/signals, cancellation at read and digest boundaries, maximum slice size, and absence of network/storage access. This follow-up remains standalone: no UI, runner, persistence, inference, or accuracy claims are included.


## Stage 1B implementation: source fingerprint v2

The implementation now uses a v2 format and supersedes the earlier v1 chained-digest description above. Each 1 MiB-or-smaller chunk is hashed independently with SHA-256 over a domain separator plus a canonical JSON header (algorithm, chunkIndex, chunkLength, version) followed by that chunk's bytes. Only the lowercase hexadecimal chunk digests are retained. The final root digest is SHA-256 over a separate manifest domain separator plus canonical UTF-8 JSON with this exact key order: algorithm, chunkCount, chunkSize, chunks, finalChunkLength, totalBytes, version. The manifest uses SHA-256, version 2, a fixed 1 MiB chunk size, ordered chunk digests, and the exact source length. Empty input has zero chunks, an empty digest list, and final chunk length zero. The returned 64-character lowercase hexadecimal value is a manifest-root digest, not the SHA-256 digest of the entire file. V1 fingerprints are not compatible with v2.

The implementation reads one Blob slice at a time and retains only the current chunk buffer, its bounded hash input, and the small list of chunk digests. Maximum source size remains 64 GiB. It uses browser Web Crypto and TextEncoder, does not access filenames, modification times, storage, or network APIs, and requires Web Crypto in a secure context. Cancellation is checked before and after each slice read and each digest; an in-flight browser operation cannot be interrupted. The helper remains standalone and is not yet connected to checkpoint validation, the video runner, UI, or persistence. Passing these synthetic tests is not evidence of real-match analysis accuracy.
