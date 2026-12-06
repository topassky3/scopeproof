# RR-05 — Issue Navigation and Session Isolation

Date: 2026-12-06

## 1. Baseline

- Source commit: `bcf26c31b5e9f1b6fd331a36ac36840061c37213`
- Branch: `feat/scopeproof-portable-review-candidate`
- Latest verified CI: `47698325081`
- Environment: Forge development.
- Test project: ScopeProof Authorization Lab.
- Test issues: SAL-1 and SAL-2.
- Operator: application owner.
- Test data: synthetic requirements only.

The hosted development installation predates the latest dependency correction. The observations do not establish deployment of the corrected local candidate.

## 2. RR-05A — Same-tab issue navigation

The operator navigated between SAL-1 and SAL-2 using the Jira interface.

SAL-1 contained:

- Revision: 1/100.
- Requirement: QA-RR05-ALPHA.
- Mandatory coverage: 0/1.
- Minimum operations: 2.

SAL-2 contained:

- Revision: 1/100.
- Requirement: QA-RR05-BETA.
- Mandatory coverage: 0/1.
- Minimum operations: 2.

Returning to each issue preserved its respective local session.

No cross-issue requirement contamination was observed.

Result: PASS within the observed navigation sequence.

## 3. RR-05B — Independent discard

The operator confirmed completion of all six experimental steps.

The SAL-2 session was discarded using Discard and check access.

SAL-2 returned to revision zero without BETA.

Returning to SAL-1 preserved ALPHA at revision one.

Result: PASS based on operator confirmation.

## 4. RR-05C — Full browser reload

Following a full browser reload, SAL-1 displayed:

- Revision: 0/100.
- Mandatory coverage: 0/0.
- Local decision: Pending.
- Minimum operations: N/A.
- Retained evidence: 0.
- Requirements: empty.

The previously recorded ALPHA requirement was not restored.

Result: PASS within the observed reload scenario.

## 5. Technical interpretation

The observed behavior is consistent with isolated volatile sessions whose lifetime is influenced by the Jira host.

Navigation between issues does not necessarily destroy the previous session.

Explicit discard removed the selected session without affecting the other observed session.

A full browser reload reset the observed SAL-1 session.

No application defect requiring an immediate review-engine correction was demonstrated by these tests.

## 6. Residual risks and limitations

- The exact iframe lifecycle was not independently instrumented.
- Rebinding a surviving iframe to a different issue was not demonstrated or excluded.
- Access is checked on admission, not continuously.
- Session disappearance is not proof of secure memory erasure.
- Browser navigation does not guarantee session disposal.
- The tests were conducted by the application owner, not an independent evaluator.
- Production authorization and isolation remain unverified.

Before production authorization, evaluate stale-context handling and clarify session lifetime disclosures.

Repeat the relevant isolation tests against the final release candidate.

## 7. Disposition

RR-05 experimental assessment: PASS within the observed scope.

Residual context-lifecycle uncertainty remains a release consideration.

Internal engineering: GO.

Production and external distribution: NO-GO pending remaining release gates.

Next engineering package: RR-01 — Production admission and authorization.