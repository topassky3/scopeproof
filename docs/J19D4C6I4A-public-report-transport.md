# I04A — Public privacy transport adapter

## Cloud evidence and closure
Candidate 22bc2e672d4eea46c9f19892cdf090e99a3c3e2e: local 389/389 tests, build 7.81s, audit 0, authenticated lint clean; CI main 46299468297 success, privacy 46299468292 npm steps pass but forge lint unauthenticated. Development 4.11.0 invocation f330232a-eab1-4faa-a9f7-d89da63c343a at 2026-11-29T19:37:33.623Z: complete, HTTP 200, headersReadable true, Cycle-Period absent, Retry-After absent, closed 1, updated 0. Closed test account only. Canonical route worked; cannot isolate trailing slash causality because batch changed too. Development 4.12.0 deployed disabled, installation major 4 current, no managed write variable. Preserve both receipts; do not repeat probe.

## Verified source contract (2026-11-29)
https://developer.atlassian.com/platform/forge/user-privacy-guidelines/
https://developer.atlassian.com/cloud/jira/platform/user-privacy-developer-guide/
https://developer.atlassian.com/platform/forge/runtime-reference/privacy-api/
Default seven days per account, honor override, at most 90 per POST, 200 actions, 204 no actions, 429 Retry-After seconds. No confirmed override unit in these sources. Guide's REST URL has trailing slash; public Forge SDK canonical no-slash path validated in Cloud. A readable headers accessor does not prove all headers propagate. Default opt-in requires independently justified header visibility. Unknown overrides or unreadable headers retain valid actions but no schedule interval; never infer units. No raw exception/header content returned. Numeric Retry-After strictly positive safe milliseconds; unknown response or thrown exception has no retry. No real reports or storage in tests; caller supplies durable claim.

## Scope and release gate
Standalone candidate module with injected public SDK, no imports from live handlers, no new scopes/dependencies, no production changes. I04B must durably preserve validated actions even if cycle is unresolved (existing scheduler checks cycle before saving actions), prevent further sends until authorized reconciliation, address reintroduced identities and cross-installation reporting, then test adapter plus scheduler. Do not use trustAbsentCycle=true as a blanket release switch. No real-account activation or external distribution before completeness, maintenance/recovery, privacy-copy and operational authority gates. Expected total 401 tests (12 added), pending execution.
