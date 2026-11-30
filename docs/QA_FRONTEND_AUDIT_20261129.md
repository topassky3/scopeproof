# Independent frontend QA review — Codegeist RC1

Date: 2026-11-29 (Colombia). Reviewer workstream: Cerati1987. Baseline: [main cd6d4d4](https://github.com/topassky3/scopeproof/commit/cd6d4d42d64af7e7b0370d3f08680a1631ee95cb); runtime candidate: [82c55e6](https://github.com/topassky3/scopeproof/commit/82c55e60fdfe1d762f0cff3ae7acd9ab2fc1c203). This is a read-only source/CI review, not a new executed test report. No runtime, infrastructure, secrets, release tag, deployment or privacy branch changes.

## Confirmed in the inspected source

| Area | Source / existing test | Observation |
| --- | --- | --- |
| Approval | src/app/App.tsx; tests/evidence.test.mjs | Zero mandatory requirements, blockers, already approved, or unavailable decision disable approval. |
| Requirements | src/features/requirements/RequirementsPage.tsx; tests/evidence.test.mjs | Detail is derived from the filtered results; no matching records means no selected detail. |
| Evidence | src/features/evidence/EvidencePage.tsx; tests/evidence.test.mjs; tests/j179g-quality.test.mjs | History selection is independent of the explicit new-evidence target; target resets on issue/revision change; historical description differs from current wording. |
| Editor | src/app/App.tsx; src/app/editor-context.mjs; tests/j179g-quality.test.mjs | Captures issue, project, revision, requirement ID, title and version; stale or mismatched form is refused. |
| History | src/features/history/HistoryPage.tsx | Details follow visible events; search/filter resets pagination to 20; historical events are not current status. |
| Reports | src/features/reports/ReportsPage.tsx; src/features/reports/report-intelligence.js; tests/j17-cross-view-consistency.test.mjs; tests/j179g-quality.test.mjs | Loaded revision displayed; provenance and summary checks before export; shared diagnostic and grouped PDF content tested. |
| Preview | src/app/App.tsx; tests/evidence.test.mjs | Storage events and sequential stale-write guard exist; preview storage is not equivalent to conditional Forge transactions. |
| Navigation | src/shared/layout/AppShell.tsx | Mobile menu exposes aria-expanded; current page exposes aria-current. Layout and interaction still need browser validation. |

The existing suites cover domain behavior, source-wiring assertions, cross-view consistency, report provenance and PDF grouping. Source-regex checks are not mounted React/browser tests. Do not duplicate tests solely to increase the count.

## Evidence checked

- [RC1 core CI](https://github.com/topassky3/scopeproof/actions/runs/46057838515): verify job successful including npm run check.
- [Privacy branch core CI](https://github.com/topassky3/scopeproof/actions/runs/46305756105): verify job successful including npm run check.
- [Privacy validation](https://github.com/topassky3/scopeproof/actions/runs/46305756119): npm ci, npm run check, npm audit and CLI install succeeded; Forge lint failed. The architecture decision records missing authentication as the reason. Keep the failure visible.
- RC1 README records 287 passing tests and development acceptance. Later privacy decision records 421 passing tests on its own candidate. These are historical results on different revisions, not new executions or proof that the next branch passes. No independent browser/Jira session, build or new test run was performed in this review.

## Findings / follow-up

**QA-F01 — Modal keyboard accessibility (medium, source finding; browser impact unverified).** App.tsx uses a presentation overlay and a named form with autofocus. It does not implement dialog/aria-modal semantics, an explicit Escape handler, focus containment or restoration in the inspected modal. Verify with keyboard and screen reader in local preview and Jira iframe. Acceptance: modal name announced, focus enters, Tab/Shift+Tab remain inside, Escape closes without saving when safe, focus returns to invoker; saving/error state remains accessible. Use a scoped fix only after team agreement; no runtime change in this PR.

**QA-F02 — Stale view clarity (high-priority acceptance risk; known RC1 limitation).** Reports explicitly describe the loaded revision. A second session can advance a review before another user refreshes. Verify no silent overwrite or auto-approval, exact revision exported, clear conflict and reload path. Do not describe a snapshot report as current live Jira certification. Source: App.tsx fetchReview/change and ReportsPage.tsx; README limitations. No new reproduction claimed.

**QA-F03 — Local preview issue lookup (low, source finding; browser impact unverified).** In App.tsx fetchReview preview path, the typed key is accepted by setIssueKey(clean), but projectDemo returns the existing sample review regardless of key. Verify opening an invented issue key does not mislead a demonstrator into thinking live Jira lookup succeeded. The preview banner is present. Prefer a clear sample-only lookup message or explicitly constrain the demo; no Forge bug inferred.

**QA-F04 — Visual/interaction regression coverage (medium, validation gap).** Source assertions do not exercise actual focus, iframe sizing, filter selection, PDF download or user interaction after conflict. Execute the accompanying acceptance matrix; do not mark passed from source inspection. Add browser automation only after agreeing on tooling and baseline; avoid adding new dependencies to frozen RC1 without a concrete blocker.

## Contribution branch reconciliation

PR #7 is merged. PRs #5, #8, #11, #12 and #13 remain open/draft at review time. The key behavior of #11–#13 is already present in main; #12 reports non-mergeable. #5 has two commits ahead / 93 behind main and its comparison lists only design-system.css; #13 branch is eight ahead / 79 behind. Inspect any residual changes before deciding whether to close or supersede these PRs. Do not merge or close automatically. This QA branch is independent of all of them.

## Recommendation

Prioritize actual browser/Jira acceptance and judge-facing materials rather than rewriting stable screens. Keep the current privacy NO-GO and owner approval gates intact. Treat any proposed fixes as separate, targeted follow-ups with a reproduction and regression test. See [acceptance checklist](./QA_ACCEPTANCE_20261129.md) and [submission draft](./CODEGEIST_PITCH_DRAFT_20261129.md).
