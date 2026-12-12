# Soccer Performance Lab: Agent Instructions

## Project boundaries
- Work only in this repository: `poacherowen9/soccer-analyst-pro`.
- This project is independent. Do not associate it with Mission University or any other organization.
- Keep the product free to operate: no paid APIs, subscriptions, hosting, datasets, or hidden recurring costs. Do not enable paid services or spend money.
- Preserve the current GitHub Pages deployment and existing user data formats unless a migration is explicitly designed and tested.

## Development rules
- Read the relevant code, docs, and tests before changing anything.
- Prefer small, testable improvements over broad rewrites.
- Do not claim a feature works unless it has been tested.
- Add or update automated tests for every behavior change.
- Run JavaScript syntax validation and the browser smoke tests before opening a PR.
- Never commit directly to `main`. Work on the task branch assigned to you and open a pull request.
- Do not edit files outside your assigned area without coordinating first.
- Do not commit credentials, private footage, personal player data, or large datasets.
- Use public/open data only when its license permits the intended use; document attribution and restrictions.
- Keep analysis transparent: distinguish measured facts, inferred patterns, and coach-entered labels. Include confidence and limitations where appropriate.
- Do not imply that generic person detection can identify players or infer tactical roles without appropriate tracking/label evidence.

## Parallel-work protocol
- Each agent works in its own branch/worktree.
- Avoid overlapping files. The coordinator owns `index.html`, shared state, global UI wiring, and cross-module integration unless a task explicitly delegates it.
- Agents should make focused commits and open draft PRs with: summary, files changed, tests run, limitations, and screenshots if UI changed.
- The independent reviewer checks correctness, tests, accessibility, data integrity, licensing, and regressions. Reviewer must not silently rewrite the feature branch.
- Merge only after tests pass and conflicts are resolved. Never auto-merge an unreviewed change.
