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
