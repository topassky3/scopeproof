# J19D.4C.6A — Authoritative CES record remediation candidate

Status: candidate; NO-GO external distribution. Based on e9578e2. No real-user report, deletion, deployment, or external sharing enabled.

## Accepted predecessor (user-supplied evidence)
- Exact commit e9578e20e473c178234ea4620c0da8a223202eed: 316/316 local tests, build, npm audit zero reported vulnerabilities, authenticated lint with scope-upgrade approval.
- Development 4.0.0 deployed with report:personal-data, installation upgraded to major 4, all three indexes ACTIVE; 4.1.0 fixture enabled. First report pending at 2026-11-27T21:22:34.244Z.
- On Nov 29 the supplied limited log sample contained 100 complete invocations, 07:47:31.841Z–16:02:31.861Z, all closed=1, updated=0, remediated=1. These are repeat reads of one completed synthetic journal, not 100 deletions. First completion time and total invocation count not established.
- User then set development mode disabled and deployed 4.3.0 successfully, major 4 up-to-date, eligibility Runs on Atlassian reported. This is not a privacy certification. Production RC1 remains unchanged by this work.

## Candidate
- One-record authoritative CES remediation using existing Forge conditional transactions, both revision and token conditions, exact unique receipt on response loss, bounded serialized size, strict identity and integrity validation.
- Erase structured account references for either closed or updated status (Atlassian permits erasing invalidated personal data instead of refreshing it). Preserve approval snapshots and unrelated evidence. An exact target in free text or URL-encoded text blocks automatic processing rather than modifying business history silently. This literal check cannot identify all PII.
- Validate any legacy copy; hold when target is present or no authoritative CES exists. No legacy writes or deletes. Never create a record in remediation. A single-record outcome is NOT proof of installation-wide absence, nor a completed data-subject request.
- No runtime wiring, no external reporting, no resolver exposure. Mocked SDK tests cover conflicts, response loss, valid/invalid targets, legacy holds, residual text, and idempotent replay. The actual CES transaction of the candidate needs a dedicated development acceptance test.
- Official guides: https://developer.atlassian.com/platform/forge/user-privacy-guidelines/ ; https://developer.atlassian.com/platform/forge/runtime-reference/privacy-api/ ; https://developer.atlassian.com/platform/forge/storage-reference/entities-transactions/ ; https://developer.atlassian.com/platform/forge/storage-reference/kvs-transactions/ .
- The documented Forge helper exposes only action array (not Cycle-Period or Retry-After). Do not invent private authenticated HTTP transport or treat default cycle as guaranteed. KVS documented transaction delete does not offer a conditional filter.

## Remaining release gates
1. Durable complete inventory and recurring reporting transport with cycle override and cross-installation semantics clarified with Atlassian.
2. Safe legacy migration and cleanup including old/in-flight writers; prevent reintroduction of erased identities; authorize and reconcile held operations.
3. Manual access/correction/erasure and retention workflow for free text, browser state and other personal data; private support and final notice/terms.
4. Test integrated real candidate on isolated synthetic installation, final review and production acceptance. No distribution until gates are closed.
