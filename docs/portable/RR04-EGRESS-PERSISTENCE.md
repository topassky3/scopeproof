# RR-04 — Egress and Persistence Assessment

Date: 2026-12-06

## 1. Baseline

- Source commit: `72c509662e12737c500983be0874b61f3e2717d7`
- Branch: `feat/scopeproof-portable-review-candidate`
- Local candidate: `portable-candidate-7RlG1Y`
- Latest verified CI: `47695353516`
- Local automated tests: 719 passed, 0 failed.
- Latest root and Portable npm audit findings: zero.

## 2. Evidence integrity

SHA-256 digests reported by the local operator:

| Artifact | SHA-256 |
|---|---|
| RR04B-AUDIT.json | b66f7c87fffcb13bf2a4093acc0bb137c7f5d4524553e2c23e72fa45fa43eb22 |
| rr04-runtime.mjs | a55e7aaa1c767f7207c80d5ebad13c82923bb0b587313f7e1a9101b2d95fa45d |
| Portable package-lock.json | 87a56f04d99319b5dedd9082559d90df9b859322a6b7a9922f6b215a9ebcb70c |

The local evidence artifacts remain outside version control. Their reported digests identify the observed files but do not establish independent reproduction.

## 3. Static assessment

Six JavaScript bundles were inspected. The diagnostic Vite build reproduced eight of eight emitted file hashes.

Relevant dependency versions:

- @forge/bridge: 7.2.1
- @forge/egress: 3.0.1
- @forge/i18n: 1.0.1
- iframe-resizer: 4.4.5
- pdfmake: 0.3.15
- scheduler: 0.23.2

Network-related references were attributed to framework scheduling, module preloading, iframe messaging, Forge SDK capabilities and PDF generation.

The reviewed application code invokes portableAdmission with an empty payload. The resolver performs two acting-user Jira GET requests. Review operations use local session state.

No direct application calls to Object Store, remote fetch, feature flag initialization or custom metric emission were identified.

The targeted storage API search returned no matches in the examined physical modules. This does not establish exhaustive absence of persistence.

## 4. Dynamic assessment

The compiled frontend was exercised in a localhost laboratory with a simulated Forge bridge and restricted network policy.

Observed results:

- One portableAdmission invocation with an empty payload.
- No additional operations recorded by the installed instrumentation.
- Zero localStorage and sessionStorage keys.
- Zero IndexedDB databases.
- Zero Cache Storage entries by cache name.
- Zero registered service workers.

The laboratory initially experienced a Windows path normalization error. The instrument was corrected before collecting the successful observations.

## 5. Functional scenario

Revision 3:

- Mandatory coverage: 1/1.
- Local decision: approved.
- Minimum operations: 0.
- Retained evidence: 1.
- PDF and minimized JSON exports were inspected and found consistent.

Revision 4:

- A second mandatory requirement was introduced.
- Mandatory coverage: 1/2.
- Local decision: revalidation required.
- Minimum operations: 2.
- Retained evidence: 1.
- No additional instrumented communications or storage operations were reported.

The mandatory scope addition was accepted as an alternative scenario to the originally planned requirement version change.

Revision 4 exports were not independently inspected.

The theoretical recovery comparison is three full revalidation operations versus two selective operations, assuming equal unit costs. This is not a measured time or financial saving.

## 6. Limitations

- The Forge bridge was simulated.
- The local network policy restricted external connections.
- Instrumentation covered selected browser APIs only.
- Browser-managed caching, downloads, platform telemetry and indirect persistence were not exhaustively assessed.
- Earlier hosted browser observations did not establish complete iframe-specific IndexedDB or Cache Storage coverage.
- No production deployment or production authorization was exercised.
- No independent third-party evaluation was conducted.
- No privacy certification or absolute absence of data transmission is claimed.

## 7. Disposition

RR-04 technical assessment: PASS within the reviewed scope.

Residual platform-level uncertainty remains and must be considered during the final privacy and release decision.

Repeat targeted checks if the production admission implementation, dependencies, manifest, platform permissions or review data flows change materially.

Internal engineering: GO.

Production and external distribution: NO-GO pending the remaining release gates and explicit owner authorization.

Next engineering package: RR-05 — Same-tab issue navigation and session isolation.