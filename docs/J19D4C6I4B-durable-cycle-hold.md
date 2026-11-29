# I04B — Durable privacy actions independent of scheduling metadata

## Accepted baseline
a117c9885b62fb1e889bd1473e7eab07d5892a74: local 12/12 transport tests, full 401/401, 2.956 s test duration, 8.99 s build, audit zero reported vulnerabilities, authenticated Forge lint clean, clean tree. CI main 46303833268 success. Privacy CI 46303833243 npm checks 401/401 and audit zero, lint failed unauthenticated. Development 4.12.0 remains disabled.

## Design
The previous scheduler validated a positive cycle before recording actions. Now validates successful response actions first, then atomically persists the actions and either verified deadlines or reportHold=cycle-unverified. With pending actions, existing CAS claims and verified-absence remediation are used. After the final action (or a successful zero-action response with unknown timing), phase cycle-held prevents any subsequent inventory/report regardless of elapsed time. No implicit recovery or hold clearing. Prior schema-1 records without reportHold remain valid. Invalid hold/phase combinations fail closed. Post-response clock regression preserves validated actions at last verified clock with a hold. Retry requires verified clock and delay. Operational candidate stays in maintenance when cycle-held and does not claim completion. Existing test expecting sending on successful response without interval now expects cycle-held, with explicit persistent marker.

## Validation
Ten integration tests using actual adapter and scheduler with simulated transport/storage, plus one operational test using existing mock transaction/store, actual adapter and remediation. Expected 412 total. No new network calls, handler wiring, permissions, dependencies, production changes or real-account writes.

## Limits / NO-GO
Durability means confirmed CAS persistence, not guaranteed external-response capture across crash or failed write. Unknown outcome remains sending and requires authorized reconciliation. Crash during remediation remains remediating. Post-remediation clock failure can likewise retain claim. No recovery implemented. No report from cycle-held; no ability to clear hold without a future verified procedure. Per-installation only; reintroduced accounts, cross-installation coordination, proof of complete inventory/copies, and verified header propagation/override semantics remain release blockers. Do not enable trustAbsentCycle or managed writes in real runtime. I04C must validate integration/failure boundaries without repeating the already accepted real HTTP probe.
