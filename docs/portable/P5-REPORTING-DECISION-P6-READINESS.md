# ScopeProof Portable — P5 reporting decision and P6 readiness

Date: 2026-12-06. Internal decision record; not an effective privacy notice, legal certification, Atlassian approval or deployment authorization.

## 1. Evidence baseline

- Branch: `feat/scopeproof-portable-review-candidate`.
- Documentary HEAD: `b49a6a45d1cf7db83134fb739049f1cdd75044c8`; CI 47714027064, verify job 146286007430, success.
- Tested application source: `53d3a745108aae9fd34ed9ec6c95779552c2a072`.
- Registered release package: `.forge/portable-release-53d3a74`; manifest SHA-256 `352b7985933b1daddc15028fd2e8d5aaef624156365b1d48a13f84acf9949858`.
- RR01D-LOCAL-VALIDATION.md and RR01E-RELEASE-CANDIDATE.md record local and read-only Forge acceptance, 14 unchanged inventoried files, existing app ID, lint success and sole declared scope `read:jira-work`.
- Reuse P4-P5-RIGHTS-REPORTING.md, P2-P3-CLOSURE-P4-REHEARSAL.md, RR04-EGRESS-PERSISTENCE.md and RR05-SESSION-ISOLATION.md. No new application code or permissions are introduced here.

## 2. Owner confirmation — P5-04

On 2026-12-06, the owner explicitly confirmed all three conditions and authorized documenting the reporting applicability assessment and continuing P6:

1. No new saved diagnostic records containing personal data of ScopeProof Portable users.
2. No actual support requests received from external ScopeProof Portable users.
3. Review and evidence content used in testing is exclusively synthetic.

These are owner attestations, not independent mailbox, device or platform audits. They do not mean that real login identities, support-test addresses, signatures, invocation metadata or private transcripts are anonymous or absent. Earlier operator-controlled synthetic support correspondence and diagnostic transcripts remain in the copy inventory. No deletion or new query of personal identifiers was authorized.

## 3. Reporting rule and bounded applicability

The Forge User Privacy Guide recommends retrieval at point of use rather than storage of user personal data. Its periodic reporting process addresses accounts for which apps store personal data and requires applicable refresh/erasure actions. The Privacy API is a mechanism for meeting that obligation, not a test of whether it applies. The absence of a scope or account ID is not in itself a legal exemption.

| Control | Evidence and disposition |
|---|---|
| P5-01 | Official guide and targeted source review; complete within reviewed scope. Admission uses transient account context, two acting-user GET requests, minimal issue capability, generic denial and no implemented review persistence or custom account logging. |
| P5-02 | Earlier operator-reported storage console controls unavailable for the three isolated installations, and zero reported KVS/object/SQL usage in the inspected window. Inventory step complete; unavailable controls and rounded or delayed usage are not proof of empty stores. |
| P5-03 | Earlier operator-reported distribution disabled; Stores personal data setting No; public contact/notice/terms not configured. Observation only, not certification or approval to change settings. |
| P5-04 | Owner attestation above and prior copy inventory. No known external support case or newly saved diagnostic containing user personal data. Existing self-test correspondence, private transcripts and platform metadata remain subject to ordinary privacy handling. |
| P5-05 | RR03/RR04/RR05 and RR01D/E provide scoped package continuity, dependency audit, local storage/transport observations and minimized report checks. Not full dependency-byte or real production telemetry verification. |
| P5-06 | Bounded engineering decision below; owner authorized documentation. Formal evidence closure requires publication and successful CI. |

### Engineering decision

No stored Atlassian-user personal data requiring periodic reporting has been identified in the reviewed Portable app implementation and known copy inventory as of this date. On that evidence, do not introduce `report:personal-data`, a reporting registry, a scheduled reporter, a new app or a new support ticket solely as a precaution. This is a scoped assessment, not a categorical legal exemption or a statement that no personal information is processed. Atlassian-managed logs and SDK/host behavior are not fully observable; ordinary support correspondence is subject to separate privacy obligations and must be assessed if it contains reportable user data. No individual Atlassian determination has been received for this architecture. The earlier original ScopeProof case remains separate and is not resolved by this decision.

Before external release, review actual hosted candidate observations and reevaluate applicability. If reportable copies are identified, halt external sharing until the obligation is addressed (including supported account reporting and refresh/erasure, or legitimate removal of unnecessary storage). If material uncertainty remains after reviewing actual evidence, obtain appropriate clarification or qualified advice before making a definitive declaration. Reassess upon new support cases, diagnostic exports, persistence, dependency, egress, permissions or data-flow changes. Do not rely on silence from support as permission.

## 4. P6 — proposed operational and policy decisions (not yet effective)

The earlier PRIVACY_POLICY.md, TERMS_OF_USE.md and PRIVACY_OPERATIONS.md remain drafts. Update them after the following decisions are approved; do not copy old claims that navigation or export validation remains entirely untested. Clearly distinguish local simulation, prior development observations and the not-yet-deployed release candidate.

| Topic | Proposed disposition / remaining input |
|---|---|
| Provider | Individual independent developer; confirm provider identity, lawful contact address and telephone for policy publication. Do not put unapproved personal contact information in Git. |
| Scope | Free, limited Codegeist evaluation on authorized Jira Cloud sites; fictional review content only. No paid plan or SLA. |
| Roles and lawful processing | Provider is proposed controller of its own support handling; roles for Jira-site processing and platform services depend on actual purpose and agreements. Determine applicable legal basis/authorization and provide notice before processing; installation alone is not blanket consent. Assess other applicable jurisdictions. |
| Support | Existing verified owner-operated project mailbox; daily monitoring; internal two-business-day acknowledgement target, not a statutory deadline or SLA. Pause invitations if unavailable. |
| Retention | Proposed ordinary support records: up to six months after case closure, delete earlier if unnecessary; documented legal/rights/security exceptions reviewed periodically. No indefinite default. Genuine rights cases require purpose-specific retention tied to applicable duties and documented necessity, not an automatic six-month deletion. Previously approved unnecessary diagnostic and evaluation-copy cleanup targets remain 30 calendar days after resolution/evaluation end, subject to lawful exceptions. |
| Rights | Private intake, proportionate authority verification, minimal case record, actual copy inventory and lawful disposition, private response, track deadlines. Colombian Law 1581 Articles 14–15 where applicable; do not promise deletion outside provider control. |
| Terms | Limited nonexclusive evaluation permission proposed; retain developer IP subject to third-party licenses and contest terms. No blanket waiver of mandatory rights; no claims of measured savings, authenticated approval, durable audit, continuous permissions, independent tests or full offline availability. |
| Notices | Final English documents for judges and Spanish privacy information as appropriate; approved effective date, valid contact, purposes, rights, retention and accessible URLs before external evaluation. Verify accessibility without requiring repository credentials. |

Colombian Decree 1074 of 2015, Article 2.2.2.25.3.1, specifies minimum policy content including responsible party identification and contact details. Confirm the lawful address and telephone, do not invent them, and arrange a suitable correspondence channel if residential details should not be exposed. This document does not authorize their public disclosure.

## 5. Next gate and release hold

P5 engineering assessment is documented; formal P5 close awaits this record's publication and successful CI. P6 remains open pending owner decisions, legal/contact details, effective notice/terms and publication verification. RR02 and RR06/RR07 residual risk dispositions must be recorded. RR01F requires separate authorization and controlled development validation of the exact registered release, followed by production acceptance. External sharing remains on HOLD. No deployment, installation, new registration, privacy declaration, billing, mail, support ticket or public policy publication is authorized by this record.

## References reviewed 2026-12-06

- https://developer.atlassian.com/platform/forge/user-privacy-guidelines/
- https://developer.atlassian.com/platform/forge/runtime-reference/privacy-api/
- https://developer.atlassian.com/platform/forge/faq-privacy-security/
- https://developer.atlassian.com/platform/forge/logging-guidelines/
- https://cancilleria.gov.co/sites/default/files/Normograma/docs/decreto_1074_2015_pr025.htm (Article 2.2.2.25.3.1)
