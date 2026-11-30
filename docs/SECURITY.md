# ScopeProof — Security and responsible disclosure (draft)

> DRAFT — NOT EFFECTIVE — owner approval and operational readiness pending. Candidate source: `dd1ba777425d350d3afdb31987a44fc1b11021ca` (2026-11-30). Do not publish as an effective notice until the release checklist is satisfied.

## Reporting
Designated support/privacy contact: **orozjuanfelipe@gmail.com**. Monitoring, security incident intake suitability and backup contact remain to be confirmed. Do not post vulnerabilities, tokens, account IDs, real Jira issue data or installation identifiers in public issues. Submit a minimal reproducible description, affected version, impact and safe synthetic evidence via the approved private channel. Do not test on installations without authorization. We will triage, restrict access, preserve minimal evidence, investigate and coordinate remediation and required notifications under applicable obligations. Response commitments must be approved before publication; this draft promises no SLA.

## Current controls and limits
- Acting-user Jira issue authorization and EDIT_ISSUES checks; no separate approver role.
- Forge-hosted storage scoped by installation; CES conditional creation and revision-plus-token replacement. Reload after uncertain write outcomes.
- Integrity guards for malformed records and stale diagnostic projections. Exports reflect loaded data, not a live certificate.
- Named attribution remains active; operation-marker mode is experimental and not live-enabled. Minimized exports are not anonymous.
- Frozen configuration rejects new commands and restricts scheduled diagnostic modes. It does not establish quiescence of older versions or bypass writers.
- Historical rights and reporting candidates are not live workflows. Residual data, legacy copies and complete installation inventory remain open.

Do not claim comprehensive penetration testing, independent audit, encryption beyond verified platform guarantees, or legal certification. Local suite: 496 passing on the original documentation baseline; 510 passing on the later residual-inspection candidate a03ca24; cloud QA and current dependency/CI checks pending. Report data handling incidents privately and escalate to Atlassian where platform support is needed.

Reference: https://developer.atlassian.com/platform/forge/shared-responsibility-model/ .
