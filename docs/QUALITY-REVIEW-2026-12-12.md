# Independent Quality Review: 2026-12-12

## Scope

Read-only review of the current `main` branch's browser smoke suite, GitHub Actions quality workflow, and deployment workflow. This report deliberately does not modify application behavior or deployment configuration.

## Finding 1: The smoke suite claims reload persistence without reloading the page

**Severity:** Medium  
**Area:** Persistence regression coverage  
**File:** `tests/smoke.cjs`, lines 1864-1868

### Evidence

At the end of the smoke suite, the test reads the current page's local storage and checks that players, prospects, matches, events, and training records exist:

```js
const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('spl-workspace-v1')));
if (!saved.players.length || !saved.prospects.length || !saved.matches.length || !saved.events.length || !saved.training.length) {
  throw new Error('One or more records did not survive a page reload');
}
```

A full-file scan of the current `tests/smoke.cjs` found no `page.reload()` call and no second page/context used to reopen the application after the records are created. The assertion therefore proves that the records are present in the current page's local storage, but it does not prove that the application can reload and restore them.

### Impact

A regression in startup hydration, schema normalization, or rendering after a reload could pass this part of the smoke suite even though a coach reopening the app loses access to their workspace. The wording of the assertion currently overstates what the test verifies.

### Recommended correction

After creating representative records, explicitly reload the app and wait for the application to finish restoring its workspace. Then assert that the same records and key fields are present in the rendered UI and in the restored storage state. Prefer checking stable identifiers and representative values rather than only array lengths. Keep the test isolated from the player self-assessment page, which is intentionally opened in a separate page.

### Reproduction / verification

1. Run the existing browser smoke suite.
2. Observe that the final persistence assertion reads local storage without first navigating or reloading the main page.
3. Add a reload immediately before the final persistence assertion and verify that the existing smoke suite still passes with the restored records visible.

### Status

- Finding verified by inspection of the complete current smoke test file (1,872 lines).
- No application code changed in this review.
- No runtime test was run as part of this documentation-only review.
- The finding is a test-coverage gap, not evidence that local-storage persistence itself is broken.

## Other review notes

- The deployment workflow separates the build job from the deploy job and skips deployment on pull requests.
- The scheduled quality audit is deterministic: it runs JavaScript syntax validation and the same Playwright smoke suite, then opens or updates a single failure issue. It is not an autonomous coding agent.
- The smoke suite contains extensive synthetic checks for tracking, possession estimates, formation confidence, and tracklet review. Those checks do not replace validation on permitted real-match footage; the README already discloses that limitation.
- No paid services, APIs, datasets, or hosting are required by the reviewed workflows.

## Priority

Address Finding 1 in the next isolated test-maintenance change. Keep this report separate from feature work on video tracking and tactical inference.
