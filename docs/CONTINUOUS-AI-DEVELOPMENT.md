# Continuous AI Development

## Operating goal

Improve Soccer Performance Lab through a recurring inspect → prioritize → implement → test → review → release cycle while keeping operating spend at or below the owner's approved $10/month ceiling.

This project is independent of Mission University.

## What is active now

- Pull requests to `main` run JavaScript validation and the Playwright browser smoke suite.
- Changes merged to `main` trigger the existing GitHub Pages deployment after the tests pass.
- A weekly GitHub Actions quality audit runs every Monday and can also be started manually.
- If that audit fails, the workflow opens one consolidated issue or adds a comment to the existing open failure issue. It does not deploy or change application code.

## AI agent operating policy

The intended AI development engine is GitHub Agentic Workflows (`gh-aw`) with GitHub Copilot. Its workflow source and generated `.lock.yml` must both be reviewed and committed. Do not hand-author or bypass the generated lock file.

Before enabling an AI engine:
1. The owner must explicitly approve any subscription purchase. No subscription, API key, paid runner, or usage overage may be activated without that approval.
2. Keep total recurring spend at or below $10/month. Set provider usage limits so there can be no unapproved overage. If a hard spend cap cannot be configured, do not enable recurring AI runs.
3. Configure the required GitHub Copilot authentication secret or supported GitHub token path. Never put credentials in repository files, issues, logs, or prompts.
4. Start with read-only agent permissions. Permit only safe-output creation of draft pull requests and issues.
5. Restrict generated pull requests to explicitly allowed source, test, and documentation paths. Do not permit the agent to change deployment workflows, permissions, secrets, billing, or this policy.
6. Run agents on a low-frequency schedule and cap per-run AI credits. Do not create an unbounded self-triggering loop.
7. Require successful syntax validation, browser smoke tests, and independent review before any low-risk auto-merge. Require owner approval for major features, data migrations, security-sensitive changes, workflow/permission changes, and any change that affects video analysis claims or user data.
8. Keep a human-readable record of what changed, why, which tests ran, and known limitations.

## Low-risk versus major changes

Low-risk candidates: typo fixes, isolated documentation corrections, additional non-breaking tests, and small internal refactors with no data or UI behavior changes.

Major changes requiring owner approval: video detection/tracking algorithms, formation inference, tactical conclusions, data schema or import/export changes, user-data handling, dependencies with security impact, authentication, deployment configuration, repository permissions, and any paid service.

## Development priorities

1. Keep the build and browser tests green.
2. Improve video tracking reliability and clearly expose confidence/uncertainty.
3. Improve possession-phase and formation inference without overstating automation.
4. Improve coach-ready match and player reporting.
5. Improve data import/export validation, accessibility, and performance.

AI agents must inspect current code and tests before proposing work. Every code change must include regression coverage. Never describe an inferred formation, player identity, team assignment, or tactical pattern as observed fact unless the input data supports that claim.

## Current activation blocker

The repository is public and the deterministic quality pipeline can run without a paid AI service. Actual scheduled AI coding requires a configured AI engine and authentication. The owner has not approved or purchased a Copilot plan or supplied an AI credential, so no AI agent is enabled and no spend has occurred. Once the owner approves the $10/month Copilot Pro option, compile and validate the Agentic Workflow using the official `gh-aw` CLI, configure the approved authentication and hard usage caps, and test it on a manual run before scheduling it.
