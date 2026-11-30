# I05B.3B — Browser minimization (local candidate)
Base: ce53c309ee36ee670a8c093c06d2ae2133b98e08. Branch: feat/i05b3b-browser-privacy.

## Deliberate UX tradeoff
Forge project view no longer remembers an issue across reloads. Current selection remains component state. Explicit issue panels still open their Jira issue; all lookups use existing acting-user authorization. Do not replace raw account identifiers with persistent hashes or a shared project key. On Forge initialization, best-effort removal is restricted to the obsolete `scopeproof:selected-review:v1:` sessionStorage namespace in the accessible tab/origin, including old preferences from other accounts in that namespace. No values are read or migrated, no broad clear, no logging. Blocked storage and inaccessible tabs/origins cannot be certified clean. Local development preview/Django are intentionally unchanged.

## Profile names
No raw account suffix in unresolved display labels. Historical names may still be requested as acting user and displayed in memory; no change to persisted audit identity or permission scopes. Results are bound to the exact loaded review reference and disabled states; cancellation prevents additional batches after a switch, not cancellation of requests already sent. This can cause more lookups after a new revision; measure in Jira. No claim of anonymity or deletion from other copies. PDF remains confidential and JSON v2 remains minimized.

## Release conditions
Run targeted tests and full check. The six prior selection tests are replaced by ten tests of the new behavior, and two actor lookup boundary tests are added. Actual browser/iframe, switching accounts, explicit issue panel, old-key cleanup and permission checks require real validation. No storage/API migration, no new scopes, no deployment. Named actor rights, operational privacy lifecycle, residual data, owner approval and distribution remain unresolved. Public distribution NO-GO.

## Local validation - 2026-11-30
Targeted tests: 17/17 PASS.
Full suite: 465/465 PASS.
Failed: 0. Skipped: 0.
Test duration: 3.454 s.
TypeScript and Vite build: PASS, 8.55 s.
Forge lint: PASS.
Browser privacy candidate accepted locally.
Real Jira and browser validation pending.
No deployment. Public distribution remains NO-GO.
