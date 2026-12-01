# I05B.5E.2D — Transport decision and release gates

Date: 2026-12-01. Base: `1880e184cb3ac4f2d396e68b1e9bf71ed5912d91`.

Status: evidence review complete; operational activation HELD. This record does not authorize reporting, remediation, deletion, configuration changes, deployment or distribution.

## Evidence

- The Forge privacy guide specifies a seven-day default per account, possible Cycle-Period overrides and Retry-After in seconds. Its example uses scheduled polling and a separate processing queue. https://developer.atlassian.com/platform/forge/user-privacy-guidelines/
- The documented Forge helper returns account actions, not successful HTTP response timing metadata. https://developer.atlassian.com/platform/forge/runtime-reference/privacy-api/
- The historical clarification gives Cycle-Period units as days; its old 15-day default is superseded by the current guide. https://community.developer.atlassian.com/t/cycle-period-header-example/26940/2
- The 2026-02-02 engineering response supports backend SDK access to Jira response headers, but does not explicitly guarantee forwarding for the privacy endpoint. https://community.developer.atlassian.com/t/action-required-update-your-apps-to-comply-with-jira-cloud-burst-api-rate-limits/97202/13
- Forge storage is scoped per installation. The local journal cannot establish cross-installation account-level exclusion. https://developer.atlassian.com/platform/forge/shared-responsibility-model/
- Existing recorded development probe: canonical public route returned HTTP 200 and the expected closed synthetic action; header getters returned no cycle or retry value. This supports reachability and action parsing, not visibility of optional upstream headers. Preserve prior receipts; do not issue duplicate synthetic reports just to seek optional metadata.
- E2C source has independent, default-false `trustAbsentCycle` and `trustPresentCycleDays` options. The operational cycle is not invoked from the live audit handler. Local operator log records 570 passing tests, successful build and Forge lint; those are not operational activation evidence.

## Decision

Keep both trust options false in unverified live contexts. The visible-days parser is retained as a candidate. Never infer the default from an unreadable response, treat an uncertain external request as unsent, or discard valid actions because the timing is unknown. An operational integration may rely on a documented, explicitly adopted platform response contract only after its scope and limitations have been evaluated. A generic HTTP interface or a missing optional header alone is not evidence of upstream absence. Do not replace this with a personal API token, a private SDK method or a guessed schedule.

Keep the local transaction fence. Do not represent per-installation locks as a global reporting lock. Before multi-installation release, establish whether the reporting identity and deadlines are installation-specific or app-wide; if app-wide, provide a durable authorized cross-installation coordination design that respects tenant isolation. A remote service is an architectural alternative, not an approved change, and may affect Runs on Atlassian eligibility.

## Parallel work and exit criteria

| Gate | Evidence required | Status |
| --- | --- | --- |
| Timing implementation | E2C regression, build, lint | PASS local |
| HTTP transport | Route and synthetic action response | PASS bounded |
| Timing transport | Supported contract for header absence/override and 429; unknowns held | HELD |
| Reporting identity | Scope and safe cross-installation cadence | HELD |
| Inventory | Account age and all relevant copies, including history and journal | HELD |
| Authority | Explicit permission for reporting and required remediation, retention and recovery | HELD |
| Operational cycle | Durable claim, action receipt, remediation and safe recovery on Forge | HELD |
| Product acceptance | Independent manual synthetic preview/Jira QA; mark each actual result and environment | OPEN |
| Distribution | Policies, exact candidate, production installation and external judge access | HELD |

Continue product acceptance using synthetic data in local preview; distinguish preview from hosted Jira. Preserve existing named records and frozen environments. The independent QA PR #20 is draft and its manual cases were not run at review. Do not merge or publish as a substitute for release evidence.

Internal targets: December 1 transport decision and parallel acceptance start; December 2 operational design and authorized integration if prerequisites are met; December 3 safe writes target; December 4–6 hosted acceptance; December 7–9 submission preparation. Replan if a hard gate remains. No release or compliance assertion is implied by these dates.
