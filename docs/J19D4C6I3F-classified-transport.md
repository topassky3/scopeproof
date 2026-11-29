# I03F — Final classified transport regression

## Evidence
Commit 77932afaaf78e99492d3ffd851e436008eeac569 pinned SDK 8.4.0; 381 tests passed locally and CI main. Privacy CI npm steps passed; lint failed because CLI was unauthenticated, whereas local lint passed. Development 4.9.0 emitted six identical transport-error receipts on 2026-11-29 18:27–18:52 UTC. These are scheduled observations, not proof of six HTTP requests. Development 4.10.0 deployed disabled; managed mode not enabled. Original error cannot be reconstructed.

User's installed SDK source shows both transports use __fetchProduct with app/stargate/fpp; public wrapper validates Route and forwards safeUrl.value. Helper uses /app/report-accounts; first probe had trailing slash. Proxy may throw before returning a response. Canonical route is a hypothesis, not verified cause.

Official references checked 2026-11-29:
- https://developer.atlassian.com/platform/forge/user-privacy-guidelines/ (testing, regression of specified closed account, default seven-day cycle and overrides, retry seconds)
- https://developer.atlassian.com/platform/forge/runtime-reference/privacy-api/ (official helper)
- https://developer.atlassian.com/platform/forge/apis-reference/dynamic-modules-api/ (public Route usage)
- https://developer.atlassian.com/platform/forge/apis-reference/installation-details-api/ (public requestAtlassian)

## Scope
One separate closed-test-account regression, no active account, no actual review reads/writes, no private SDK interfaces, no new dependency/scope/egress. Only explicit development installation and mode fixture-transport-classified. Original v1 receipt must be exactly terminal transport-error and remains unchanged. New v2 receipt uses same atomic journal. Allowlisted exception class and numeric HTTP status, distinguish request/header/body failure; never log raw exception, body, URL, IDs or reason. No automatic retry or receipt reset. The guide expressly identifies the closed test account for repeated/regression testing but does not state a general exemption from cycle or rate limits. Do not treat this as authorization for recurring production calls. Activation separate from local validation; no network during tests.

## Acceptance
Expected 389 tests. npm ci/check/audit, authenticated local forge lint, exact commit and clean tree. No activation before separate review. A 200 plus expected closed action and readable headers is endpoint-compatibility evidence only, not operational compliance; absent/unrecognized cycle metadata remains unresolved. If final experiment fails, stop transport exploration and evaluate minimal-data design; no third speculative POST. NO-GO external distribution remains.
