# I05B.4B — Bounded historical data rights candidate
Base: 095e4e03e9bdc2bca5ce36cb3964d7ba7d2beba6. Branch: feat/i05b4b-historical-data-rights.

## Scope and contract
`runHistoricalRights` is a server-side candidate, not a resolver or scheduled trigger. Access produces a private draft of the verified target's structured actor categories and recorded times only; references are local to the draft. It is not a complete access response, and must never be logged, placed in an ordinary export or sent to unverified recipients. For erase and update, the existing CES remediator prepares detached replacement records and preserves business snapshots; update elects erasure of invalidated stored attribution, not refresh. The complete bounded registered set (at most 20 reviews) is preflighted before any writes. The existing maintenance-fenced CES adapter uses revision and receipt token conditions. Each write is separately verified. Partial failure holds the operation with only verified write counts, not an atomic batch or automatic retry. Never unlock maintenance, acknowledge a scheduler journal or certify rights completion here.

The existing strict inventory still rejects operation-marker history. All legacy copies, malformed wrappers, unknown outcomes and detectable remaining literal identifiers require review. The additional literal check includes up to two URL decoding steps, not general PII detection. Text, dates, issue metadata, privacy jobs, browser storage, downloaded files, support, logs, backups and other copies remain within the rights assessment. No assumption that erased attribution is anonymization or that absence of a literal proves absence of personal data.

## Operator workflow (not authorized for live execution)
1. Verify requester's identity, subject, authority, installation and request purpose through a private channel. Record the request in a controlled rights process; do not include identifiers in application logs. Review applicable rights, legal basis and retention with the responsible organization.
2. Establish exclusive maintenance and verified cutover/completeness of all relevant stores; fence all writers, old versions and in-flight jobs. Ensure scheduler state and pending external actions are reconciled; do not run concurrently with operational reporting/remediation. A boolean flag is not proof. The trusted authority must bind the request, target, installation and exact owner at every stage.
3. If any KVS legacy copy exists, inspect with the existing `inspectLegacyMigration`. Divergent copies require authorized manual reconciliation. The existing migration adapter may retire a proven contained copy only after exclusive maintenance is independently established; no automatic KVS deletion in this candidate.
4. For access, review the private structured draft plus other surfaces and third-party confidentiality before delivering through a verified secure channel. For erase/update, inspect residual data and other copies before and after any structured remediation; preserve business evidence only where lawful. A failure leaves maintenance held and requires reconciliation; do not automatically retry or reopen.
5. Close a request only after a separate authorized process proves relevant rights fulfilled, including residual copies, journal/account metadata, reintroduction prevention and any required reporting. No complete rights or release decision is made by this module.

## Source references
- https://developer.atlassian.com/platform/forge/user-privacy-guidelines/
- https://developer.atlassian.com/platform/forge/runtime-reference/privacy-api/

## Validation and pending gates
Run the targeted tests and full repository check. No production authority implementation, live request intake, actual transport, deployment, new data access, migration or deletion is authorized by this phase. Continue I05B.4C with activation/retention and a verified operational path, I05B.4D with reviewed privacy policy and contact, then real Jira validation. Public distribution remains NO-GO.

## Local validation - 2026-11-30
Targeted tests: 12/12 PASS.
Full suite: 488/488 PASS.
Failed: 0. Skipped: 0.
Test duration: 3.680 s.
TypeScript and Vite build: PASS, 8.17 s.
Forge lint: PASS.
Historical rights candidate accepted locally.
No real personal data access, remediation or deployment.
Public distribution remains NO-GO.
