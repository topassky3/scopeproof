# ScopeProof — Data retention and disposal (proposal)

> DRAFT — NOT EFFECTIVE — owner approval and operational readiness pending. Candidate source: `dd1ba777425d350d3afdb31987a44fc1b11021ca` (2026-11-30). Do not publish as an effective notice until the release checklist is satisfied.

## Owner-selected evaluation rule (not effective)
Review need at evaluation end and target removal of unnecessary evaluation records and authorized evaluation downloads within 30 calendar days after that end, subject to verified rights, lawful retention, active incidents and documented exceptions. The owner selected this target on 2026-11-30. It remains a proposal for the effective policy, not a deployed automatic deletion policy or a waiting period for rights requests. Existing development history is to be preserved provisionally; this does not override valid rights requests or mandatory duties. No deletion is authorized by this decision. Confirm evaluation end date, accountable owner, permitted purposes and actual deletion capability before approving. Retain no personal data solely because business history is valuable; assess whether de-identification or removal is required and possible.

| Surface | Current behavior | Required disposition evidence |
|---|---|---|
| CES reviews and actor slots | Named history retained; conditional writes | Exact authorized scope, maintenance and readback; verified treatment of content and identifiers |
| Legacy KVS review and project indexes | Read compatibility, possible historical copies | Inventory, equality/containment or documented divergence resolution; exclusive maintenance before deletion |
| Free text, URLs, issue metadata | May contain personal data | Human review of necessary text and residual data; targeted treatment without false attribution |
| Privacy registry, journals and receipts | Candidate state may retain account IDs | Assess pending actions, retention need, safe disposal and recovery; do not delete evidence of unresolved actions blindly |
| Browser state, exported JSON/PDF | Current installed selection transient; preview separate; exports remain on recipient devices | Recipient instructions, deletion confirmation where feasible, review historic storage |
| Forge logs and backups | Platform-managed aspects; exact retention not verified for all surfaces | Confirm actual platform lifecycle and limits; minimize identifiers, document limitations |
| Support records | No approved intake channel yet | Confirm minimal retention and secured handling before release |

## Uninstall and recovery
Atlassian's current Forge hosted storage reference describes 28 days of post-uninstall retention; recovery requests require customer consent and submission within 21 days. Reinstallation does not automatically restore prior data. This platform lifecycle is independent of the proposed 30-day evaluation cleanup target; no promise of immediate or universal deletion of backups or exported copies. Verify current rules at time of action.

## Disposal procedure
Identify installation and scope using private evidence. Verify authority, establish quiescence of all writers, inspect CES/KVS and other copies, decide lawful disposition, carry out approved actions and independently verify results. Record minimal sanitized counts, times, decision and unresolved exceptions. Failed or partial operations remain held; never infer absence from an eventually consistent index. Do not run real deletion or migration through local documentation scripts. No automatic deletion is enabled in this candidate.

References: https://developer.atlassian.com/platform/forge/storage-reference/ ; https://developer.atlassian.com/platform/forge/storage-reference/hosted-storage-data-lifecycle/ ; [I05B.4C](J19D4C6I05B4C-activation-retention.md).
