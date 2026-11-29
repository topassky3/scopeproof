# J19D.4C.6B — Legacy KVS migration candidate

Status: candidate / NO-GO external distribution. Parent ff8f824 accepted locally by user Nov 29: 325/325 tests, build 10.03 s, npm audit zero reported vulnerabilities, authenticated Forge lint no issues, clean worktree. Prior cloud fixture remains accepted and disabled in Development 4.3.0.

## Algorithm and safety boundary
1. Read exact KVS and CES review keys directly. Validate identity and integrity. Classify absent, copy-required, contained or divergent without writes.
2. Prove containment by exact equality or a conservative append-only prefix check across evidence, events, approvals and requirement version histories, reconstructing only known domain fields. Divergence, changed historical attribution, notes or unknown fields is held; never merge conflicting records.
3. Under externally verified exclusive maintenance only, copy a legacy-only review with incremented revision and unique token using conditional create. Exact direct readback is necessary before any cleanup. Copy-only is default.
4. Cleanup is a separate explicit option, requires continued exclusive maintenance, exact reread of both snapshots and a verified CES history prefix. KVS delete is unconditional; verify absence and unchanged CES after it. Any ambiguous outcome is held; no automatic blind retry.
5. The adapter exposes SDK methods but is not instantiated by any production or QA handler. A callback alone does NOT establish maintenance. Before wiring, a real installation-wide gate must exclude old versions and in-flight writers and persist migration/retirement state so fallback cannot resurrect stale data. No guarantee of safe concurrent cross-store deletion is claimed.
6. After CES redaction, old unredacted copies can no longer prove exact containment. Migrate/retire verified legacy copies BEFORE redaction or require manual authorized reconciliation. No actual review data was changed by this commit.

## Verification and open gates
Twelve new tests exercise copy-only, exact history prefix, verified cleanup, replay, lost responses, conflicts, malformed identity, maintenance refusal and divergent history. Mocks do not establish Forge consistency or exclusive maintenance.
Official documented CES condition support: https://developer.atlassian.com/platform/forge/storage-reference/entities-transactions/
Official KVS transaction delete has no conditional filter: https://developer.atlassian.com/platform/forge/storage-reference/kvs-transactions/
Open: enforce maintenance and prevent legacy resurrection on real resolver path; complete inventory and transport/report cycle; real-data and text rights workflow; live isolated integration of migration and conditional CES redaction; finalized policies and external distribution. No production deploy.
