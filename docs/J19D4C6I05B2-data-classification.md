# I05B.2 — Bounded offline data classification
Base: 957fc5be1969443aff164f6fae616a996e936ac6. Branch: feat/i05b2-data-classification.

## Scope and result contract
Add an offline classifier and direct CES/KVS copy observer. No runtime wiring, manifest, environment change, deployment, erasure, migration, network call or changes to the existing reporting inventory. Counts and fixed hold codes only; never return actor IDs, keys or user content. A syntactically valid operation history is not proof of provenance, anonymity or exemption. Classification is not a release decision. Existing operational inventory still rejects operation markers; keep this incompatibility visible until a complete reviewed policy exists. Empty structured history or missing copies do not prove empty installation. Direct reads are observations, not an atomic snapshot or completeness proof. Never infer that equal copies are safe to delete.

## Data coverage matrix
| Surface | Data | Treatment / unresolved gate |
|---|---|---|
| CES review and legacy KVS review | version/evidence/decision/event actor, times, text, issue and project ids | classify structured actors separately; preserve named, erased, ambiguous and unknown histories; legacy copies held |
| CES wrapper and project index | issue key, project id, revision, receipt token | validate wrapper; no identity or anonymity inference from metadata |
| operation markers | independent operation correlation | verify structural links; generation provenance remains unproven by stored shape |
| free text and URLs | summary, requirement title, evidence title/url, decision note | may contain personal data; cannot safely classify from actor counts; further review required |
| privacy jobs and fixture journals | control records, report actions, possible account ids and metadata | inventory separately; not covered by this observer |
| browser | account-scoped session key, profile names, local preview | classify and minimize in subsequent phase; preserve authorization |
| reports and downloads | loaded revision, snapshots, text, actors/metadata depending on format | inspect output and retention separately; copies outside app control require explicit policy |
| logs, support, backups | possible personal information and other copies | inspect retention, access and data rights; no claim of absence |

## Validation and next gates
Run targeted tests and full npm check; record actual results. No live activation, no new API probes, no modification of prior historical data. Owner acceptance of loss of named attribution remains pending. Next: resolve report and browser paths, retained data and rights, production architecture and real authorization/concurrency, independent installation. Distribution remains NO-GO.

## Local validation - 2026-11-30
Targeted tests: 11/11 PASS.
Full suite: 450/450 PASS.
Failed: 0. Skipped: 0.
Test duration: 3.414 s.
TypeScript and Vite build: PASS, 9.07 s.
Forge lint: PASS.
Read-only classification accepted locally.
No real data migration, deletion or deployment.
Live activation and public distribution remain NO-GO.
