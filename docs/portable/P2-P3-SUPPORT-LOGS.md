# ScopeProof Portable — P2 support evidence and P3 log controls

2026-12-06. Evidence baseline: `3396d1938c33587f7e35f25e6ea3607fec777266`.
P1 publication CI 47680954571 passed. This is an internal operational
record, not an effective external privacy notice or a release authorization.

## P2 — Support communication and owner confirmations

Synthetic case: QA-PORTABLE-SUPPORT-001. Two distinct operator-controlled
mailboxes were used; no independent third-party evaluation is claimed.

- 2026-12-06 12:49:48 Colombia time (UTC-05:00): incoming request observed
  in the designated support mailbox through Gmail.
- 12:50:39: corresponding outgoing reply observed in the same thread.
- Elapsed observed receipt-to-send interval: 51 seconds. The owner confirmed
  receipt of the reply in the second mailbox and supplied the thread display.
- The response explained local session state, recipient-controlled downloads,
  platform records and verification of genuine rights requests. No actual
  access, correction or deletion action was requested or performed.
- No message bodies, raw message IDs, secondary address, signature, phone
  number or credentials are reproduced in this evidence record.

The owner explicitly confirmed on 2026-12-06:

- Two-step verification is enabled for the primary support mailbox. This is
  owner attestation, not an independent inspection of Google security settings.
- The owner accepts responsibility for Portable support.
- The owner accepts daily mailbox review during the evaluation.
- The owner approves retaining the isolated SAL laboratory without additional
  costs or invitations. Preserve the synthetic restricted issue and review
  access before new QA cycles. No permission or installation change approved.

The designated support address remains the one in the P1 draft. The channel
is reachable in both directions in the observed rehearsal. Daily monitoring
is an accepted commitment, not yet a measured service history. The 51-second
sample is not an SLA. No new infrastructure expense is reported for the test.

## Proposed support operating rules (approval pending)

- Single accountable operator; daily manual review during evaluation.
- Aim to acknowledge within two business days, subject to shorter applicable
  legal obligations. Track actual statutory deadlines independently.
- If the mailbox or operator becomes unavailable, pause new evaluation
  invitations; use the provider's approved account recovery process, protect
  existing case records and escalate urgent platform incidents through the
  supported Atlassian channel. No alternate human operator is verified.
- Keep case records private, minimal and accessible only to authorized staff.
  Review recovery readiness without collecting passwords or recovery codes.
- Synthetic support evidence: review necessity at evaluation end and target
  removal of unnecessary copies within 30 calendar days thereafter, subject
  to lawful exceptions. For genuine support/rights cases, approve a separate
  purpose-specific retention schedule before effective policy publication;
  do not delete unresolved cases or assume indefinite retention.

P2 communication rehearsal and owner confirmations: complete within scope.
P2 publication/CI and approval of remaining operating rules: pending.
P4 full rights handling rehearsal remains open; this test was not erasure.

## P3 — Platform log access and retention

Official Forge documentation reviewed 2026-12-06 describes a 30-day console
log availability window, role-dependent contributor permissions and controls
on sharing installation logs. This window is not evidence of universal
physical erasure, backup retention, or deletion of downloaded copies.
Frontend log capture is documented as an early access feature; do not assume
it is enabled or disabled for this app without actual configuration evidence.

Previously recorded development observations (B5.3C): two generic
PORTABLE_ACCESS_DENIED errors within the inspected CLI window; no review
content or raw account identifier reported in that bounded output. This is
not a complete log inventory or a fresh cloud test. Source review did not
identify custom review-content logging in the Portable resolver.

### Read-only checks for the registered Portable app

| ID | Required observation | Current disposition |
|---|---|---|
| P3-01 | Correct Portable app and owner/contributor roles; count authorized contributors and identify unexpected access privately | Pending console observation |
| P3-02 | Installation log-sharing visibility, where offered; distinguish development from production and record unknowns | Pending console observation |
| P3-03 | Available log time range, environment and visible sources; compare with documented platform window | Pending console observation |
| P3-04 | Inspect bounded diagnostic samples locally for unexpected personal data or review content; record only sanitized categories | Prior bounded CLI evidence; additional targeted review if needed |
| P3-05 | Inventory any downloaded logs, private support copies and case records; agree retention, exceptions and disposition | Owner confirmation pending |

Do not enable frontend capture, export logs, add contributors, change log
sharing or permissions, or send actual personal-data reports under this step.
If the console does not expose a control, record unavailable rather than
assuming a default. Never publish raw log entries, IDs or personal data.

### Proposed operational retention controls

Minimize logs at source; never deliberately record review text, credentials,
account identifiers or case bodies. Access only for necessary diagnosis and
rights/security handling. Prefer viewing over exporting. If an authorized
export is needed, inventory its purpose, custodian, access and expiry; review
necessity and target deletion of unnecessary diagnostic copies within 30 days
of resolution, subject to documented legal or incident holds. This proposal
is separate from the platform availability window and requires owner approval.
No deletion, export or automatic retention job is authorized here.

## Gate status

P3 platform documentation reviewed; actual access and copy controls open.
RR-08 laboratory retention decision approved; future access reviews remain.
RR-02, RR-04 and other unresolved release conditions remain open. P5 reporting
applicability and P6 effective notices require separate dispositions.
Original ScopeProof obligations, including ECOSYS-169321, remain separate.
Production deployment and external distribution: NO-GO.

## Official references

- https://developer.atlassian.com/platform/forge/view-app-logs/
- https://developer.atlassian.com/platform/forge/contributors/
- https://developer.atlassian.com/platform/forge/manage-app-contributors/
- https://developer.atlassian.com/platform/forge/access-app-logs/
- https://developer.atlassian.com/platform/forge/logging-guidelines/
