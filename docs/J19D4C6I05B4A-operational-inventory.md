# I05B.4A — Operation-aware operational inventory diagnostic
Base: 759aa82b14f1c6c21fec33f1c5ff78d438c160c0. Branch: feat/i05b4a-operational-privacy.

## Contract
Use the existing Forge inventory adapter to discover bounded review keys from CES and legacy KVS, deduplicate the union, then directly inspect both copies using I05B.2. Named, operation-shaped, erased, unknown and invalid histories are classified without returning raw records, keys, IDs or content. Counts sum per copy, not per distinct account or operation. Discovery is eventually consistent; direct reads are not an atomic snapshot. Repeated cursors, invalid keys, failed reads, budgets and listing/direct-read disagreement remain holds.

`inspectOperationalInventory` never produces `accounts` or `records` suitable for reporting. Its `status` is always `held`, `reportEligible`, `completeInstallation` and `releaseReady` always false. `scanFinished` only means traversal ended; `observationsComplete` only concerns the observed keys. Neither means complete installation inventory. The existing strict `actorInventory`, report lifecycle, managed writes and remediation are unchanged; no exemption for operation markers is created.

A separate `inventory-candidate` diagnostic mode is wired behind the existing exact development installation gate. It is inert unless explicitly enabled. It only reads and emits aggregate counters/hold codes. Do not deploy, set variables, run a real scan, or send reports in this phase. Existing modes and their guards remain unchanged. No migration, erasure, new scopes or modification of historical records.

## Next decision gates
Before any real activation, establish provenance of operation-only records through trusted writer/cutover evidence; resolve named historical data and both copies under verified maintenance; establish handling of residual text, metadata, journals, logs, downloads and retention; confirm owner acceptance of loss of named attribution. A privacy-reporting adapter that excludes operation markers is not approved by this phase. No production or public distribution.

## Validation
Run targeted tests, full npm check, Forge lint and staged diff checks on the exact repository. Record actual outcomes before committing. Runtime verification of the development trigger and Forge adapter is pending.

## Local validation - 2026-11-30
Targeted tests: 11/11 PASS.
Full suite: 476/476 PASS.
Failed: 0. Skipped: 0.
Test duration: 3.081 s.
TypeScript and Vite build: PASS, 8.16 s.
Forge lint: PASS.
Diagnostic inventory accepted locally.
No live scan, reporting, remediation or deployment.
Public distribution remains NO-GO.
