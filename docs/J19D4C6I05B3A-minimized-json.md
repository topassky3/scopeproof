# I05B.3A — Minimized scientific JSON export
Base: 329dbecf20085364f230b63903cc68a0179a30cd. Branch: feat/i05b3-private-history-exports.

The Forge/preview UI exports an explicitly versioned minimized JSON (schema 2). The existing internal raw builder remains available to code and tests, not offered by this UI. This deliberately changes the downloaded JSON schema; QA14/15 and documentation must distinguish the new export from the earlier raw JSON. No issue key in its filename. It retains loaded revision, coverage, version history, evidence results/applicability, decisions/snapshots, event order and uniquely resolved links, diagnostic and theoretical comparison. References are report-local R/E positions, not cross-report identifiers. Text, account IDs, operation UUIDs, stored timestamps, Jira keys/IDs, raw record identifiers and evidence URLs are not copied into this format. Export generation time is canonical ISO UTC. The exact live provenance check still runs against the unmodified source before projection. Legacy ambiguous event detail stays unavailable. No mutation or data deletion.

This is not anonymization: counts, sequence, revision and export time can still correlate to a person or issue. PDF still contains issue key, dates and text; its warning makes that explicit. Authorized views and named historical lookup behavior are unchanged. Browser session storage and other copies remain I05B.3B/I05B.4 gates. No changes to resolver, manifest, data stores, deployment, operational inventory or live activation. No exemption or compliance claim. Public distribution remains NO-GO.

## Validation
Run targeted tests, npm run check, forge lint, npm audit if desired, staged diff check; record actual results. No deployment. The proposed QA changes require real Jira acceptance on the final build.

## Local validation - 2026-11-30
Targeted tests: 9/9 PASS.
Full suite: 459/459 PASS.
Failed: 0. Skipped: 0.
Test duration: 3.185 s.
TypeScript and Vite build: PASS, 8.08 s.
Forge lint: PASS.
Minimized JSON export accepted locally.
Browser and real Jira validation pending.
No deployment. Public distribution remains NO-GO.

## Local validation - 2026-11-30
Targeted tests: 9/9 PASS.
Full suite: 459/459 PASS.
Failed: 0. Skipped: 0.
Test duration: 3.185 s.
TypeScript and Vite build: PASS, 8.08 s.
Forge lint: PASS.
Minimized JSON export accepted locally.
Browser and real Jira validation pending.
No deployment. Public distribution remains NO-GO.
