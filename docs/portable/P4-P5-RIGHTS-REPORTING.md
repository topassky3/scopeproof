# ScopeProof Portable — P4 rights rehearsal and P5 reporting assessment

2026-12-06. Evidence baseline: `dd27e76ad1cbaf61dad23abb0d9ad828283228bd`.
CI 47689530792, job 146208589933, completed successfully. P2/P3 scoped
closure is recorded in P2-P3-CLOSURE-P4-REHEARSAL.md. Internal evidence only;
not an effective notice, legal determination or release authorization.

## P4 — Operator-reviewed tabletop results

On 2026-12-06 the owner explicitly approved QA-P4-01, QA-P4-02, QA-P4-03
and deadline controls, and authorized documenting the rehearsal. The
assistant proposed dispositions and the owner reviewed and accepted them.
No independent participant, live rights request or actual deletion was tested.
QA-PORTABLE-SUPPORT-001 supplies separate observed intake/reply evidence.

| Case | Verification and scope | Approved simulated disposition | Closure state |
|---|---|---|---|
| QA-P4-01 ACCESS | Fictional verified requester; own information; ended session | Inventory relevant support, diagnostic and download copies; protect third parties; prepare limited private response | Exercise PASS; hypothetical case open while relevant copies unverified |
| QA-P4-02 CORRECTION | Unverified authority for another person's record or Jira issue | No disclosure or mutation; request proportionate verification, track deadlines, coordinate authorized Jira correction if appropriate | Exercise PASS; hypothetical case held for verification |
| QA-P4-03 ERASURE | Fictional verified requester; provider copy, recipient download and platform metadata | Check purpose, scope and lawful holds; plan authorized provider-controlled treatment and coordinate other copies; verify outcomes | Exercise PASS; hypothetical case open until required dispositions verified |

For each case the provider must establish the actual controller/processor
role and authorized scope before action. Jira administration and platform
operations are distinct from provider-controlled support records; no ability
to erase recipient files or platform records remotely is assumed. Do not
infer complete erasure from ending a session. In a real case keep minimal
private records of receipt, authority, due date, copy dispositions and response.

Deadline control approved: acknowledge within two business days as an internal
target, not an SLA or statutory deadline. Determine applicable law and role.
Where Colombian Law 1581 applies, use the Article 14 consultation and Article
15 claim procedures in PRIVACY_OPERATIONS.md, including statutory completeness,
transfer, extension and notice requirements. No statutory clock starts here.
No real account identifiers, request bodies, mutations or disclosures are needed.

P4 tabletop acceptance: 3/3 scenarios and deadline control approved by owner.
Publication and CI of this record remain pending. This does not establish
real-world fulfillment capability or close P6 retention/legal requirements.

## P5 — Evidence and provisional reporting decision

Official Forge user privacy guidance recommends obtaining current user data
when needed rather than storing it. Where apps store user personal data,
periodic reporting and reconciliation of returned account-status actions are
required by that guidance. The Privacy API is a mechanism for those duties;
the existence or absence of its scope is not the applicability test.
The guidance does not resolve every support, SDK or platform-log edge case
for this specific app. Do not assert a universal exemption or zero processing.

Targeted GitHub source re-review at the evidence baseline:

| File | Git blob prefix | Evidence |
|---|---|---|
| portable-host/manifest.template.yml | c5604d6 | One issue panel and resolver, read:jira-work only; no declared storage, remote or scheduled reporting |
| src/portable/admission.js | 087bb7e | Exact registered development admission; acting-user GETs, transient account check; capability excludes account ID |
| src/portable/resolver.js | 641720a | Single portableAdmission resolver |
| src/portable/client-admission.js | 633b483 | Empty admission request; exact issue capability shape |
| src/portable/PortableWorkspace.tsx | 7675234 | Session operations and local report downloads; Forge bridge admission |
| src/portable/review-session.js | 449bcbd | Volatile review closure and dispose; no secure wipe claim |
| src/portable/portable-report.js | 7969a93 | Local PDF and minimized but not anonymous JSON |
| scripts/build-portable.mjs | 3d4eb6a | Restricted local module paths, two backend files; dependency behavior not completely audited |
| tests/d34d5-portable-package.test.mjs | 023ff27 | Structural manifest/package assertions; not a complete runtime privacy test |

P3 evidence: three development installations, logs/analytics/custom metrics
access enabled, one app contributor. A bounded historical log query produced
two generic errors with invocation metadata but no observed raw account IDs
or review text. This is not a comprehensive SDK or platform audit. Support
mail and private transcripts exist; do not treat these as anonymous or erased.
No reportable stored Atlassian-user data has been identified in the reviewed
app-owned review store (none implemented). Other copy surfaces remain relevant.

### P5 completion conditions

| ID | Required evidence | Disposition |
|---|---|---|
| P5-01 | Official reporting rule and targeted source review | Complete within reviewed source scope |
| P5-02 | Read-only Storage console observation for correct registration and development installations; inspect available KVS/CES/SQL indicators | Pending; unavailable controls are unknown, not empty stores |
| P5-03 | Read-only distribution/privacy configuration and exact declaration wording, if exposed | Pending; do not change sharing or submit a declaration |
| P5-04 | Review support/copy categories and whether they contain stored reportable Atlassian-user personal data; resolve uncertain applicability with supported guidance | Open; do not expose real identifiers or request bodies |
| P5-05 | RR-03/RR-04 dependency and packaged persistence/egress review and final candidate comparison | Open; source review alone insufficient |
| P5-06 | Record final applicability decision with evidence, owner approval and any platform clarification required | Held pending prior gates |

Provisional engineering decision: do not add report:personal-data, create a
registry or send account reports merely to resolve uncertainty. If reportable
storage is identified, hold external release until a supported reporting and
refresh/erasure workflow is verified or storage is legitimately eliminated.
If applicability remains unclear, seek specific platform clarification before
making a definitive declaration. Do not conflate this with the separate
original ScopeProof reporting-contract issue ECOSYS-169321; no resolution,
report, data migration or deletion for that app is authorized here.

The P5 decision must be revisited after changes to production admission,
packaged dependencies, browser context isolation or diagnostic/support flows.
P6 effective notices, legal roles/basis and genuine-case retention remain open.
Production and external sharing remain NO-GO. Internal engineering may continue.

## Official references reviewed 2026-12-06

- https://developer.atlassian.com/platform/forge/user-privacy-guidelines/
- https://developer.atlassian.com/platform/forge/runtime-reference/privacy-api/
- https://developer.atlassian.com/platform/forge/logging-guidelines/
- https://developer.atlassian.com/platform/forge/faq-privacy-security/
- https://developer.atlassian.com/platform/forge/view-app-storage/
- https://developer.atlassian.com/platform/forge/distribute-your-apps/
