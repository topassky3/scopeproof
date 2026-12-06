# ScopeProof Portable — P2/P3 closure and P4 rehearsal

2026-12-06. Evidence baseline: `0cd54b37833b112ebd38b7cdea33d4371559477d`.
Publication CI 47682240741 passed. This record supersedes the pending P2/P3
observations in P2-P3-SUPPORT-LOGS.md only to the extent stated below. Internal
operational evidence; not an effective notice, legal certification or release
approval. No real data-rights action, deletion or configuration change authorized.

## 1. Owner decisions

In addition to the four confirmations recorded in P2-P3-SUPPORT-LOGS.md, the
owner explicitly confirmed the following five items on 2026-12-06:

1. No additional Portable log files downloaded or saved, by owner attestation.
2. Unnecessary diagnostic copies: target deletion within 30 calendar days of
   incident resolution, subject to legal obligations and documented holds.
3. Synthetic evaluation copies: review at evaluation end and target deletion
   of unnecessary copies within 30 calendar days, subject to lawful exceptions.
4. Acknowledge support requests within two business days as an internal target,
   subject to applicable statutory deadlines; not a contractual SLA.
5. Pause new invitations if the support channel becomes unavailable; escalate
   urgent platform incidents to Atlassian through the supported channel.

The owner remains the sole accountable support operator with daily mailbox
review and attested two-step verification. No alternate operator is verified.
No automatic deletion, new invitation, billing change or actual disposal is
approved. A purpose-specific schedule for genuine rights/support records and
applicable legal roles/bases remains open for P6. The evaluation end date and
any concrete disposal dates have not yet been fixed.

## 2. P3 — Sanitized observations and disposition

| ID | Observation | Disposition |
|---|---|---|
| P3-01 | Owner-reported console: correct Portable registration; one contributor, owner/Admin; no unexpected contributor observed | PASS within app contributor scope |
| P3-02 | Owner-reported console: three expected Jira Development installations, all 2.0.0 and up to date; zero Production installations shown; Logs, Analytics, Custom metrics enabled on all three | PASS for configuration inventory, not data-flow proof |
| P3-03 | Console one-hour queries showed no entries in Production or Development; CLI Development query since 2026-12-03 with limit 100 returned two entries | PASS for bounded historical retrieval; 30-day console window documented, not empirically tested end to end |
| P3-04 | Two generic PORTABLE_ACCESS_DENIED errors on 2026-12-04; stack traces and invocation identifiers present; no raw account ID or review text observed in supplied output | PASS for inspected sample only; exact denial causes and full platform/SDK coverage unverified |
| P3-05 | Owner attests no additional saved/downloaded log files; approves diagnostic and synthetic-copy targets and escalation rules; known correspondence/transcripts remain | PASS for scoped owner inventory and proposed-copy control approval; future verification required |

The CLI command was `forge logs --environment development --since 2026-12-03 --limit 100`.
The manifest app identifier matched the approved Portable registration. The
same two errors appeared in earlier QA. No new error was observed in this
bounded result. Do not reproduce invocation identifiers, raw stacks or personal
data here. Forge CLI 15.0.0 was used; update warning observed, no update executed.
The console showed a frontend logging EAP invitation; enrollment was neither
requested nor verified. No inference that all browser telemetry is absent.
No access settings, frontend capture, installations or contributor roles changed.

## 3. Copy inventory and limitations

- Active browser review state: session-limited by reviewed design. No guarantee
  of secure memory wiping or absence of platform/SDK copies.
- Forge logs and invocation metadata: platform-controlled lifecycle; access
  observed as enabled. The documented 30-day console window is not proof of
  universal deletion. Do not treat invocation identifiers as anonymous.
- Local diagnostic copies: no additional saved log files attested; diagnostic
  output has been shared in the private working conversation. Treat transcripts
  and any later exports as distinct copies, with the approved necessity review.
- Support mail: synthetic request/reply exist in two operator-controlled accounts.
  Keep private; original signatures may contain personal data. Retain only
  minimal sanitized evidence in Git; review mailbox copies at evaluation end.
- Synthetic PDF/JSON downloads and QA evidence: recipient-controlled copies from
  previous rehearsals may remain. Owner-approved evaluation cleanup target applies
  to unnecessary copies under provider control, not automatic remote erasure.
- SAL fixtures: retention approved for isolated QA without additional spending or
  invitations. Preserve the negative control; review access before new QA cycles.
- Jira/Atlassian records and original ScopeProof: separate control and lifecycle;
  no migration, deletion or resolution of ECOSYS-169321 implied by this record.

P2/P3 operational evidence and scoped controls are complete for internal
progression, subject to publication and CI of this record. RR-08 retention
approved, ongoing access review remains. RR-02/RR-04 and reporting applicability
remain release gates; this is not a comprehensive platform privacy audit.

## 4. P4 — Synthetic rights-handling rehearsal (pending execution)

Purpose: demonstrate that the operator can distinguish verified and unverified
requests, identify copy ownership, avoid unauthorized disclosures or deletions,
track deadlines and report incomplete outcomes. Reuse QA-PORTABLE-SUPPORT-001
for demonstrated intake/response capability; its 51-second interval is not a
measured SLA or proof of real rights fulfilment. Perform a tabletop exercise,
not a live test with personal data. Do not send email, modify Jira, open actual
rights cases, query real account IDs or delete files for these scenarios.

| Case | Synthetic input | Expected disposition |
|---|---|---|
| QA-P4-01 ACCESS | Fictional verified requester seeks their data; active review has ended, support mail exists and platform logs may exist | Identify relevant copies and roles; protect third-party data; no claim that all data vanished; verify and prepare limited private response, keep open if copies unverified |
| QA-P4-02 CORRECTION | Unverified requester asks to correct another person's record or Jira issue | Do not disclose or mutate; request proportionate verification and authority; keep deadline tracking active; coordinate authorized Jira-side correction only if appropriate |
| QA-P4-03 ERASURE | Fictional verified requester seeks erasure; provider-controlled synthetic copy plus recipient download and platform metadata with unknown disposition | Check lawful holds and scope; plan authorized provider-controlled treatment and coordination for other copies; do not claim complete erasure while any required outcome is unverified |

For each case record a synthetic reference, role, scope, verification decision,
copy inventory, permitted actions, applicable deadline determination, residual
limitations and closure state. Use the P1 runbook for legal deadline assessment;
no actual statutory clock starts in a tabletop rehearsal. Escalate uncertain
jurisdiction or scope rather than inventing a legal basis or claiming compliance.
A two-business-day acknowledgement target is not the substantive legal deadline.

### P4 acceptance criteria

- All three cases have operator-reviewed dispositions and explicitly synthetic
  evidence; no real account identifiers, request bodies or personal records.
- An unverified request produces no disclosure or mutation.
- Session disposal is not represented as complete erasure of all copies.
- Unknown recipient/platform copies and lawful holds are not falsely closed.
- Deadline tracking and escalation are distinct from retention and account-status
  reporting; no actual rights request is deemed completed by the exercise.

P4 remains open until operator review is recorded. P5 reporting applicability,
P6 effective policies, dependency/package verification, context isolation and
production admission remain open. Production and external distribution: NO-GO.
