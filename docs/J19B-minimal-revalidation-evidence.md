# ScopeProof — Minimum revalidation: model and reproducible evidence

Draft for Codegeist 2026; documentation only, based on frozen RC1 82c55e60fdfe1d762f0cff3ae7acd9ab2fc1c203 (scopeproof-codegeist-rc1). Not a peer-reviewed paper or evidence of measured business savings.

## Problem
When a Jira review loses a valid approval after a requirement or evidence change, repeating every test is unnecessary if unaffected current passing evidence remains valid. ScopeProof identifies the mandatory requirements that lack current passing evidence and retains the rest. A human must still approve the current snapshot.

## Formal model
Let M be a fixed nonempty set of mandatory requirements, N=|M|. Each has a current version and its latest inserted evidence for that version, if present. Passing evidence for an older version does not count. Let B be the number of requirements not satisfied. Assume valid unambiguous records, sufficient identifier and revision capacity, a previously approved review requiring a new approval, no intervening changes, one successful evidence operation per blocked requirement, and one explicit authorized approval. No operation satisfies multiple requirements. All counted operations have unit cost.

The minimum action count is B+1. Lower bound: each blocked requirement needs at least one distinct successful evidence operation, and a new explicit approval is necessary. Upper bound: acquire current passing evidence for each blocked requirement, retain valid evidence for the others, then request explicit approval. The resulting snapshot satisfies the policy. Therefore the lower bound is attained.

A full revalidation baseline that repeats evidence for all mandatory requirements and requests approval has N+1 operations. Difference N-B, relative reduction (N-B)/(N+1). These are model operation counts, not measured time, money, or human effort. The baseline is a deliberately defined comparator, not a claim that all competing products repeat everything.
Already valid approval requires zero operations; a revalidation state with B=0 requires one explicit decision. Rejected, malformed, ambiguous or empty mandatory scope is not covered by the theorem. Initial approval is a separate disposition. Failed evidence collection and changes during recovery are outside the unit-cost assumptions.

## Worked example
Three mandatory requirements, all previously passed and approved. Publish a new version of RQ-01 only. RQ-02 and RQ-03 retain their current passing evidence; RQ-01 needs new passing evidence. Full baseline: four operations. ScopeProof: two operations, a theoretical 50% reduction. At 100 mandatory requirements with 10 blockers, the counts are 101 vs 11, 90 fewer (approximately 89.1%). This larger example is illustrative arithmetic, not a production storage or load claim.

## Reproducible existing experiments
Source: src/revalidation-planner.js. It validates records, distinguishes rejection and empty scope, checks evidence ID/revision capacity, retains satisfied mandatory evidence and returns an advisory action for each blocker followed by an approval request. It does not execute tests or approve automatically.

tests/j17-revalidation-planner.test.mjs: 15 named tests, including exhaustive 3^3=27 state combinations (unchanged/stale/failed) on three initially approved mandatory requirements. The test checks deterministic nonmutating planning, exact count (zero if already approved, otherwise B+1), retained evidence count, successful synthetic replay, preservation of old approvals/evidence, and failure of recovery if any single necessary action is omitted. Replay assumes passing evidence and authorized approval; it does not simulate actual QA execution.

tests/j17-performance-parity.test.mjs: six named tests. 81 scenarios compare indexed summary with a frozen scan-based reference and check shared intelligence parity; 1,000-requirement in-memory case checks summary equivalence, not deployability or speed. Other tests cover insertion order, invalid records and legacy behavior.
tests/j17-approval-invariants.test.mjs: additional approval invariants. The candidate local run b911edd shows all 374 tests passed, including these suites, but 374 is the overall suite count, not independent experimental cases of the theorem.

Reproduce in an isolated checkout of the RC1 tag, without changing current branch or Forge storage:
```sh
npm ci
node --test tests/j17-revalidation-planner.test.mjs tests/j17-performance-parity.test.mjs tests/j17-approval-invariants.test.mjs
```
Record exact commit, Node/npm versions and actual test output before publishing new benchmark claims. No new experiment was run by this documentation change. Do not cite historical speedup numbers without recovering the raw measurement artifacts and protocol.

## Judge narrative
Show an approved review in Jira, change one mandatory requirement, display the precise stale evidence and preserved passing evidence, obtain new evidence and explicitly reapprove, show history/report. Explain why the action count is minimal under the model. Use only synthetic demonstration data; record from a verified installation. Distinguish the algorithm's guarantee from the platform privacy acceptance. No claims of autonomous approval, universal optimality, or guaranteed contest outcome.
