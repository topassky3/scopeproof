# I05B.1 — Offline integration candidate (not approved for deployment)
Base c1cb99bc4f3107f017ac8b7410041632b71970aa. Independent branch feat/i05b1-minimal-persistence-integration.

## Boundary and safety
Forge still authorizes reads with acting-user Jira requests and edits with EDIT_ISSUES. The extracted command handler accepts actor only from server context. The review store default remains named. The explicit minimal-candidate strategy is exercised locally using injected dependencies; the runtime mode selector rejects live minimal activation, unknown modes, and incompatible privacy/managed combinations. Do not deploy this branch or change Forge variables. Owner acceptance of attribution loss is required before any live design is approved.

Minimal writes permit a new blank review or an existing validated operation-marker CES history. They refuse any legacy KVS record (including a shadow alongside CES), an already-stored empty CES review, and attributed/malformed histories. Named writes refuse marker histories to avoid mixed-mode rollback. Marker histories are checked on read. Existing records are not migrated or deleted. Revision conditions, exact commit receipts and 220 KiB cap remain in the original storage path. Mock adapter concurrency is not proof of real Forge transactions.

## Pending release conditions
Actor inventory and existing experimental privacy handlers are not made compatible by this phase; no blanket exemption or anonymity claim. Free text, Jira identifiers, browser session keys, legacy data, logs, exports, retention, support and data rights require further classification and resolution. Read-only access to named histories remains under existing authorization. Real authorization, browser, report, persistence and external installation acceptance are pending. Existing user-facing label distinguishes operation markers from known identities. No data rights mechanism, production deployment or sharing is authorized here.

## Validation record
Local installer performs exact base and worktree preflight; tests, build, dependency audit and authenticated Forge lint must be run on the actual repository and recorded before any acceptance or commit. No test result is asserted by this document. Maintain public distribution NO-GO.

## R1 validation - 2026-11-30
Targeted tests: 31/31 PASS.
Full suite: 439/439 PASS, 0 failed, 0 skipped.
Test duration: 3.104 s.
TypeScript and Vite build: PASS, 9.22 s.
Authenticated Forge lint: PASS.
Dependency audit before test-only R1: 0 vulnerabilities.
Previous two test failures corrected without runtime changes in R1.
Local isolated integration accepted. Live activation and public distribution remain NO-GO.
