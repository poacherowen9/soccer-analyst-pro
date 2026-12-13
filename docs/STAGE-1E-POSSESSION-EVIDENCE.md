# Stage 1E: possession evidence accounting

## Purpose

Keep possession-phase labels in the calibrated full-match formation report traceable to the strength and source of the underlying evidence. A detected ball alone is not proof of possession.

## Formation review readiness

The full-match coach-assisted workflow displays a preflight checklist before enabling formation analysis. It reports whether at least two sampled frames are available, whether at least one person tracklet has a coach-entered assignment to each team, whether each team has a coach-labelled goalkeeper, and whether a four-corner pitch calibration has been saved. The checklist updates when team labels or pitch calibration change. It is a workflow gate, not a tactical-quality score: passing it does not establish complete tracking, correct player identity, or reliable formation inference. The analyzer still requires exactly 11 calibrated player positions and an identifiable goalkeeper for each team in a frame before it can produce a valid 11-player shape.

## Evidence states

- **Explicit label:** a tracking row supplies a recognized possession team. This is reported separately and takes precedence over proximity inference for that frame.
- **Repeated proximity estimate:** the same team is nearest to the ball in at least two consecutive samples, with strictly increasing timestamps and no more than 10 seconds between samples. These samples may be used to separate estimated in-possession and out-of-possession formation phases, but remain estimates rather than ground truth.
- **Single-sample estimate:** a proximity estimate without a qualifying adjacent same-team sample. It is retained as evidence but does not assign a possession phase.
- **Contested:** the nearest players/teams are too close to distinguish confidently. The sample is not assigned a possession team and breaks a proximity run.
- **Unknown / unconfirmed:** no usable explicit label or accepted proximity phase exists.

A team change, explicit label, contested/unknown sample, non-numeric (including numeric strings), negative, or non-increasing timestamp, or gap over 10 seconds ends the current proximity run. An invalid-timestamp estimate is marked unknown and is not allowed to start a new run. Runs with fewer than two samples remain single-sample estimates.

The proximity estimator accepts only finite numeric pitch coordinates for the ball and players. Missing, null, or string-valued coordinates are not coerced to the pitch origin or treated as measured positions.

## Report accounting

The full-match formation report exposes explicit possession labels, repeated proximity-estimated phase samples, isolated proximity estimates not phase-confirmed, contested samples, and otherwise unconfirmed samples.

`confirmedFrames` is retained as a compatibility field but now means explicit possession labels only. `phaseEstimated` counts only repeated proximity estimates accepted for phase analysis. Do not describe either count as ground-truth possession.

## Validation

The browser integration test uses generated synthetic video and a stub detector. Deterministic classifier cases cover repeated same-team samples, a team change, a gap over 10 seconds, explicit labels, contested samples, invalid or out-of-order timestamps, strict numeric coordinate validation, and mutually exclusive evidence-bucket accounting. These tests verify evidence accounting and integration behavior only. They do not establish detector accuracy, ball tracking quality, possession accuracy, or tactical validity on real matches.

## Privacy and release constraints

All processing and derived data remain in the browser. No footage, annotations, credentials, or tracking exports are uploaded. No paid API, subscription, hosted inference, or gated dataset access is required. Keep the implementation experimental, reviewable, draft, and unmerged pending authorized real-match validation and human review.
## Formation temporal continuity

Consistent formation runs require at least three consecutive same-phase, same-shape samples with strictly increasing numeric timestamps and no gap over 30 seconds. Duplicate timestamps break continuity rather than inflating a run. Sustained runs span at least 30 seconds; three samples spanning only 20 seconds can be consistent but are not sustained. These thresholds describe sampled continuity, not continuous tracking between samples.

## Readable report output

The browser-local HTML report includes threshold-based processing warnings and, when the coach-assisted formation review has been completed, a shape-evidence table. Each row reports team label, possession phase, estimated formation, observed shape samples versus eligible samples, sample share, geometric confidence, and consistent/sustained run counts. These fields describe sampled geometric evidence only; they are not tactical certainty. All coach-entered labels and shape values are HTML-escaped before insertion into the report.

The report remains a summary export. Detailed detections and the coach-assisted formation report are separate local exports. A clean set of threshold checks does not establish complete tracking or tactical accuracy.
The readable HTML report also records decoder timestamp-source counts, unique decoded timestamps, duplicate frames skipped, and timestamp-rejected samples. Rejected timestamps and skipped duplicates are surfaced as data-quality notes. Its formation table includes sample share, geometry confidence and evidence-grade counts, consistent frames/runs, sustained runs, and the longest sustained run where available. The table is horizontally scrollable on narrow screens and uses accessible captions and header scopes.

Selecting a different local video invalidates the previous in-memory match results, coach assignments, pitch calibration, and formation analysis before another report can be downloaded. Existing checkpoints remain stored locally under their original source/settings binding; changing the selected source does not erase them.
The browser integration suite now interrupts a two-chunk local analysis after the first chunk is durably checkpointed, resumes it, and verifies that inference runs only for the remaining chunk. The UI suite also verifies that local-file and URL source controls stay disabled during an active run so the selected media cannot be changed underneath the decoder.
Formation reports now add a temporal-evidence caution when fewer than five sampled frames were reviewed. This explicitly separates spatial geometry confidence from evidence of tactical persistence; a high spatial fit does not establish a stable formation or tactical certainty.
The readable match report also summarizes the distribution of anonymous person tracklets across the existing evidence grades: consistent sampled detections, review recommended, limited evidence, and unclassified. These grades describe the quality of sampled association/continuity evidence only; they do not identify players.
The readable report also counts tracklets with review flags and lists up to five most common flag reasons, such as limited match evidence, long gaps, low continuity, ambiguous associations, or high match cost. Flag summaries are review prompts, not automatic player-identity decisions.

The readable report includes the SHA-256 source-content fingerprint and processing-settings signature when valid values are available. These identifiers support repeatability checks without exporting the local video bytes; missing or malformed identifiers are shown as unavailable.
