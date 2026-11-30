# ScopeProof — manual acceptance matrix (RC1 and release candidate)

Prepared 2026-11-29. All cases below are NOT RUN in this review. Execute on the exact intended candidate; results do not transfer automatically between RC1, privacy branches and future releases. Use synthetic data only, an authorized development Jira installation, and two approved test accounts where needed. No production deploy, real customer data, secret provisioning, or external sharing is authorized by this checklist.

## Setup and evidence

Record commit/tag, installed app version/environment, browser/version, viewport, test date, tester and pseudonymous account A/B roles. Use fresh synthetic issue A and issue B, plus a separate optional-only review. Confirm project page and issue panel. Preserve only sanitized screenshots, revision numbers, expected/actual results and issue references safe to share. Never put real account identifiers, tokens, customer records, or private URLs into GitHub or public video. Mark PASS, FAIL, BLOCKED or NOT RUN per case; file reproducible defects with severity and exact candidate. Local preview is sample data, not proof of live Jira access or persistence.

## Functional acceptance

| ID | Priority | Steps | Expected result | Status |
| --- | --- | --- | --- | --- |
| QA-01 | P0 | Open a fresh accessible issue; create three mandatory requirements and one optional requirement. | Mandatory denominator 3; optional does not block; IDs/version 1 visible; no approval yet. | NOT RUN |
| QA-02 | P0 | Record one passing result against each mandatory v1; leave optional uncovered; explicitly approve. | Coverage 3/3; approval enabled before click, Approved only after explicit action; snapshot preserved. | NOT RUN |
| QA-03 | P0 | Publish v2 for exactly one mandatory requirement. Inspect Overview, Reviews, Requirements and Evidence. | 2/3; Revalidation required; old passing record remains outdated; two unaffected records retained; recovery plan identifies one evidence action and one approval. | NOT RUN |
| QA-04 | P0 | Register passing v2 evidence for changed requirement; inspect all views; explicitly approve again. | 3/3 but still revalidation until explicit approval; then Approved; prior approvals and evidence preserved. | NOT RUN |
| QA-05 | P0 | On a current mandatory version record a failed result after a pass. | Latest failure blocks approval; prior pass superseded, not deleted; coverage decreases; new passing result alone does not restore prior approval. | NOT RUN |
| QA-06 | P0 | Open separate review with no mandatory requirements (empty then optional-only). | Approval disabled; no misleading 100% success or valid approval; meaningful empty state. | NOT RUN |
| QA-07 | P1 | Select requirement A, then filter/search to show only B, then no results. | Detail follows visible result or empty state; no hidden A actions; clear filters recover list. | NOT RUN |
| QA-08 | P0 | In Evidence select historical record for A, choose B explicitly as new target, open editor and save synthetic result. | Form names B, exact version/description, issue/revision; saved result attached only to B. No target preselected; no result on cancel. | NOT RUN |
| QA-09 | P0 | Open evidence/version form in session A; session B advances same issue revision; attempt old save in A. | Conflict or stale-form refusal; no mutation to wrong version, no silent overwrite; reload and reopen form. | NOT RUN |
| QA-10 | P0 | Two authorized sessions submit concurrently to same issue from same revision; inspect after reload. | At most one conflicting mutation committed; loser receives conflict or explicit uncertain outcome; no silent overwrite; don't blindly retry. | NOT RUN |
| QA-11 | P0 | Two authorized sessions write to different synthetic issues. | Both independent records persist; no cross-issue contamination. | NOT RUN |
| QA-12 | P0 | User without issue read access requests inaccessible issue; user with read but no edit attempts a mutation. | No inaccessible record disclosed; write denied; previous accessible review not shown as new issue; server authorization enforced. | NOT RUN |
| QA-13 | P1 | Reject with reason; filter History by decisions, evidence and revalidation; search nonexistent text; paginate if >20 events. | Exact reason retained; selection corresponds to visible event; no fake empty event; historical approval distinguished from current status. | NOT RUN |
| QA-14 | P0 | Export JSON and PDF at 2/3 and after fresh 3/3 approval. Compare issue, revision, coverage, status, records, history and diagnostics. | Same loaded snapshot across web and both exports; comparison shown only when applicable; no clipped or missing long historical content. | NOT RUN |
| QA-15 | P0 | Keep report open in A; B changes revision; export in A, then reload and export again. | Each export identifies its actual loaded revision; stale snapshot not presented as live certificate; refreshed export reflects new state. | NOT RUN |
| QA-16 | P1 | Switch between synthetic issues, refresh, open issue panel and project page, then return. | Current issue context and review match; remembered selection is reauthorized; no stale cross-issue detail or target. | NOT RUN |
| QA-17 | P1 | Open all seven screens at desktop 1440px, tablet 768px, mobile 390px and narrow 320px where supported by host; repeat in Jira iframe. | Main content reachable; no unintended horizontal page overflow, clipped actions or inaccessible dialogs; deliberate table scrolling acceptable if usable. | NOT RUN |
| QA-18 | P1 | Keyboard-only open/close modal, Tab/Shift+Tab, Escape, cancel and submit validation error; inspect accessible name/focus with screen reader if available. | Dialog semantics, contained focus, safe Escape, restored focus, accessible error; record failures, not just visual observations. | NOT RUN |
| QA-19 | P2 | In local sample preview enter nonexistent issue key; open another browser tab and advance sample review. | Preview is clearly labeled; no false live-Jira success; sequential stale save refused and later revision visible; do not claim atomicity. | NOT RUN |
| QA-20 | P1 | Open Settings; verify policy text against implemented behavior and candidate privacy documentation. | Read-only limitations accurately disclosed; no fake controls or unsupported claims. | NOT RUN |

P0 = release/demo critical; P1 = important; P2 = preview polish. A passing local sample does not replace a P0 Forge test.

## Release-specific gates (owner-controlled, currently blocked)

Before external installation: follow the current privacy architecture decision and release gate. Verify remaining data classification, lawful retention/deletion handling, permission boundaries, accurate privacy/terms and owner-approved design; repeat core and privacy checks on exact approved build including authenticated lint; independently test judge installation with an eligible external Jira administrator; verify public materials are synthetic and accurately describe tested capabilities. Do not enable external sharing or deploy based on this QA checklist. Do not suppress a failed CI job.

## Suggested order for the next computer session

1. Record exact available development candidate with Felipe; avoid deploying or changing app identity.
2. Run QA-01–08 and QA-13–14 on synthetic data, then QA-16–18. Capture revision and screenshots.
3. Coordinate QA-09–12 and QA-15 with Felipe and two authorized accounts; do not use production.
4. Record defects or blocked steps separately; repeat on the final approved release, then record the demo.

No terminal commands are necessary for the manual workflow if the authorized development installation is already available. If it is not accessible, mark Jira cases BLOCKED; do not assume an installation URL or substitute preview results.
