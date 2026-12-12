# Parallel Development Plan

## Goal
Accelerate Soccer Performance Lab development with isolated, reviewable workstreams while protecting the live app.

## Workstreams
1. **Video intelligence** — branch `agent/video-intelligence`
   - Review the existing video detection, tracklet association, pitch calibration, and tracking export pipeline.
   - Improve measurable reliability of player/ball tracklets, camera movement handling, and review tooling.
   - Add tests for confidence, missing frames, occlusion, and invalid calibration.
   - Do not claim autonomous player identity or tactical-role recognition unless evidence supports it.

2. **Tactical analysis** — branch `agent/tactical-analysis`
   - Review formation inference, in/out-of-possession phases, event analysis, and opposition insights.
   - Improve formation stability/confidence and support variable-sided formats where evidence permits.
   - Add tests using synthetic, documented tracking fixtures.
   - Separate observed data from inferred tactical interpretation.

3. **Reporting and data** — branch `agent/reporting-data`
   - Review match reports, player reports, CSV import/export, open-data adapters, and data validation.
   - Improve report completeness, data provenance, provider CSV compatibility, and import error handling.
   - Add tests for malformed rows, units, missing fields, and safe exports.

4. **Independent review** — branch `agent/quality-review`
   - Review proposed pull requests; do not edit the same feature files concurrently.
   - Check tests, data integrity, licensing, accessibility, browser compatibility, and unsupported claims.
   - Report blocking issues with exact reproduction steps.

## Coordination rules
- All branches start from the latest `main` after this coordination setup is merged.
- Each worker uses a separate Codex task/session and its own Git worktree or branch.
- Avoid simultaneous edits to `index.html` and shared app state. The coordinator integrates cross-cutting changes.
- Every feature change must include tests and a draft PR. No direct pushes to `main`.
- Merge one PR at a time after review and CI success. Rebase/update other branches after each merge.
- If a task is blocked, record the blocker in its PR or issue and move to an independent task.

## Priority order
1. Restore a fully green browser smoke-test/deployment pipeline.
2. Improve video tracking and formation inference reliability.
3. Improve tactical analysis and coach-ready reporting.
4. Improve free/open data integrations and import/export quality.
5. Improve usability, accessibility, and performance.

## Cost and privacy guardrails
- $0 operating-cost target. No paid APIs, paid hosting, subscriptions, or paid datasets.
- Do not upload match footage or personal player data to third-party services without explicit authorization.
- Public datasets must have their license and attribution documented before integration.
