# ScopeProof — release checklist (I05B.4D / D3.3D)

> DRAFT — NOT EFFECTIVE — owner approval and operational readiness pending. Validated runtime candidate: `d52c9a6b261f096c3aaeffea74d3619812f54620` (2026-12-03). Prior draft baseline: `dd1ba777425d350d3afdb31987a44fc1b11021ca` (2026-11-30). This documentation-only update is not a new deployed runtime. Do not publish as an effective notice until the release checklist is satisfied.

**Decision: NO-GO for external distribution.** Documentation readiness is not operational compliance. Record date, reviewer and evidence for each gate; no checkbox is an authorization by itself.

| Gate | Required evidence | State |
|---|---|---|
| Source baseline | Runtime d52c9a6; test/documentation baseline cf0d4de: 689/689 local tests, build/lint, CI 47182768609; prior dependency audit 0 vulnerabilities; final changed runtime must be revalidated | PARTIAL — current baseline verified |
| Provider and contacts | Designated mailbox internal receipt/reply verified; external delivery, ongoing monitoring, backup/escalation, roles, basis, contact details and complaint routes still open | PARTIAL — internal rehearsal passed |
| Policy approval | Finalize terms, notices and retention rule, publish accessible URLs, verify console links | OPEN |
| Attribution | Owner selected named attribution on 2026-11-30; no exemption inferred; live reporting and rights remain open | DECISION RECORDED |
| Inventory | Authorized dev installation, exact installed version, complete scope proof, residual and historic copies | OPEN |
| Maintenance | Verified quiescence and no bypass writers, registry and conditional writes tested in cloud | OPEN |
| Rights | Internal intake acknowledgment and offline adapter composition verified; external channel and authorized treatment across CES/KVS, text, journals, exports and other copies remain open | PARTIAL — not live rights completion |
| Reporting | Supported cycle/retry semantics and recurring operational path, remediation and recovery proven; support case ECOSYS-169321 submitted | OPEN — technical clarification pending at last confirmation |
| Retention | Owner selected 30-day post-evaluation target and provisional history preservation; actual disposal workflow, exceptions and authorization pending | PARTIAL |
| Jira QA | Ordinary read-only candidate validated in development; frozen create rejection and post-attempt snapshot observed. Two authorized test accounts, denied access, concurrent writes, real revalidation, mobile/keyboard and stale exports still require final-candidate acceptance | PARTIAL — see D3.3D record |
| Production | Explicit owner approval, exact version, scopes, safe configuration, rollback plan | OPEN |
| Independent install | External site administrator, Jira-only sharing, exact version and workflow validated | OPEN |
| Submission | Official rules reviewed 2026-12-03; working judge installation, English materials or translation, public YouTube video, instructions, category and submission receipt pending | PARTIAL — requirements identified |

## Platform clarification — historical ticket preparation
The private Developer and Marketplace Support request was submitted on 2026-12-03 (ECOSYS-169321). Receipt was confirmed; technical guidance was not yet available at last confirmation. No duplicate request is needed. The original preparation text is retained below for traceability:

Subject: Forge Privacy API — supported report cycle and rate-limit handling

We are validating a Forge-hosted Jira evaluation app that stores Atlassian account IDs for historical attribution. The documented privacy SDK returns account actions, while a controlled development probe of the public report endpoint did not expose verified Cycle-Period or Retry-After metadata. Please confirm the supported Forge interface for obtaining these values, how to distinguish an absent header from an inaccessible header, and how to safely schedule recurring reports and handle 429 responses and closed/updated actions. Is the SDK helper sufficient for this case, and what documented scheduling/retry behavior should a Forge app use? We can provide sanitized version/status evidence privately on request. No real identifiers are included here.

A response must be verified against actual platform behavior; it does not establish installation completeness or authorize real data mutation. Do not repeat transport probes merely to increase test counts.

## Deployment boundary
Do not deploy production, enable `Sharing`, or activate real reporting/minimal mode through this phase. Development QA may use only separately authorized installations and synthetic content. Disabling sharing does not remove data or reliably disable existing installations. Verify current rules: https://codegeist2026.devpost.com/rules ; https://developer.atlassian.com/platform/forge/distribute-your-apps/ ; https://developer.atlassian.com/platform/forge/user-privacy-guidelines/ .

## Local validation record
Pending: exact six document paths, no runtime/manifest changes, link and draft checks, git staged diff, full tests/build/lint and owner review. Do not mark GO on the basis of tests alone.

## Local validation - 2026-11-30
Documentation: 6/6 drafts created.
Full suite: 496/496 PASS.
Failed: 0. Skipped: 0.
Test duration: 3.937 s.
TypeScript and Vite build: PASS, 8.62 s.
Forge lint: PASS.
No functional changes or deployment.
Policies pending approval.
Public distribution remains NO-GO.


## D3.3D — candidate evidence record (2026-12-03)

**Decision remains NO-GO for external distribution.** This record consolidates developer-executed QA and reviewed outputs, not an independent security certification or a production authorization.

| Evidence | Observed result | Boundary |
|---|---|---|
| Runtime source | `d52c9a6b261f096c3aaeffea74d3619812f54620`, branch `feat/scopeproof-v1-release-candidate` | One-file Forge Bridge loading fix relative to `d49ccf6bec237f14859dd708fbcadb3914ce98f4`; no change to authorization semantics |
| Local validation | 681/681 tests, 0 failures, ordinary build 8.54 s, Forge lint clean | Test output precedes the commit; diff verified at commit |
| Remote CI | [47154628827](https://github.com/topassky3/scopeproof/actions/runs/47154628827), success | npm run check; not a fresh dependency audit |
| Development deployment | 4.23.0, ordinary build 8.11 s, lint clean | Forge reported Runs on Atlassian eligibility, not certification |
| Development configuration | named attribution, privacy disabled, write mode frozen; fixture installation variable removed before deployment | Controlled QA only; operational reporting not enabled |
| Staging | Last known deployment 2.33.0; synthetic evaluation admission withdrawn, frozen/disabled settings observed | Not reopened during D3.3C; exact close authority not reverified in this phase |
| SPS-1 ordinary read | Seven views coherent; revision 1, one mandatory requirement RQ-01 v1, coverage 0/1, two required operations, one historical event, no evidence or decisions | Developer observed same revision after reload; development issue panel identified in screenshot |
| SPS-2 negative write | Initial revision 0; create attempt rejected with PRIVACY_RUNTIME_WRITE_BLOCKED | One attempted create, mandatory checkbox selected; not exhaustive mutation-path or storage-side proof |
| SPS-2 post-attempt exports | PDF and minimized JSON at revision 0, pending; zero requirements, evidence, decisions and audit events; coverage N/A | Developer supplied exported snapshots; not an independent storage scan or proof of absence of auxiliary writes |
| Earlier synthetic evaluation | D2C workflow reached revision 10, 3/3 satisfied, explicit reapproval, PDF/JSON exports; admission subsequently closed | Separate synthetic evaluation, not ordinary production persistence or real approval |

Export evidence retained by developer (not committed here):
- `scopeproof-SPS-2-r0.pdf`, generated 2026-12-03T17:24:44.428Z, one page, issue/revision present.
- `scopeproof-minimized-r0.json`, generated 2026-12-03T17:24:47.645Z, schemaVersion 2, report-local references, empty review arrays, null coverage percentage and minimum actions.
- The PDF diagnostic schema label v1 and JSON report-intelligence schema v2 are a documentation/schema clarification item; no discrepancy in the observed empty-state indicators.
- Minimized export is not anonymization. PDF free text and identifiers in permitted fields may contain sensitive material. Do not attach raw exports or personal details to public release evidence.

### Remaining release gates

- Platform support case: verify actual technical response against supported behavior; do not infer clearance from acknowledgment.
- Privacy: complete inventory and historical/residual copy coverage, verified maintenance and authorized rights workflows, operational reporting and recovery, retention and policy approval.
- Runtime: no production writes authorized by this candidate. Define and validate an explicitly authorized release path; ordinary frozen QA is not a writable product acceptance test.
- QA: final-candidate acceptance with authorized accounts, persistence/concurrency, denied access, exports and accessibility; specific earlier SPS-2 staging issue-panel isolation observation remains incomplete. Do not reopen closed authority solely to recreate that observation.
- Distribution and submission: explicit owner GO, final policies/contacts, independent install, current rules, video and submission receipt.

Next: evaluate the supported privacy and release architecture while preserving the frozen development configuration and closed staging. No new deployment, data deletion, reporting activation, or sharing is authorized by this record.


## D3.4D — acceptance evidence (2026-12-03)

- D3.4B: 4/4 targeted; 685/685 full tests; build 8.93 s; lint clean; CI 47181695530 success.
- D3.4C: 4/4 targeted; 689/689 full tests, zero failures/skips; tests 4.18 s, build 9.85 s; lint clean; CI [47182768609](https://github.com/topassky3/scopeproof/actions/runs/47182768609) success at `cf0d4de4e0ece95c1cffeee331941cd602f5a6f4`. Existing PDF chunk-size and CLI update warnings remain nonblocking for this observed build.
- D3.4D.1/.2: synthetic case QA-RIGHTS-001 received and acknowledged in the same mailbox and thread. Message timestamps 14:21:12 and 14:22:04 Colombia time, 52 seconds apart. Both observed in Inbox and Sent. This is a self-mail rehearsal, not an externally measured service-level guarantee. No real data-subject request or data processing was authorized. Do not commit message bodies, mailbox identifiers or private links.
- D3.4D.3: operator responsibilities: owner confirms monitored channel, private verification and case handling, deadline/escalation review, authorized scope and retention disposition. External delivery and response, ongoing monitoring, availability/backup and applicable legal assessment remain unverified. No effective policy approved.
- D3.4D.4: see D3.4D-RELEASE-ACCEPTANCE.md for the proposed final gate matrix. No live reporting or writable production route is authorized.

Latest mailbox check for ECOSYS-169321 found acknowledgment only; portal may contain updates not delivered by email. Preserve development freeze and closed staging. No new release authorization.
