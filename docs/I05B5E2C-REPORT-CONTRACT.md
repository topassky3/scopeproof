# I05B.5E.2C — timing contract candidate

Base: `088d2f24fa62fa876337028122dda54a1c2c3ae3`.

The current Forge privacy guide specifies a seven-day default, per-account cadence, overrides via Cycle-Period, and Retry-After in seconds. The October 8, 2020 Atlassian Developer Community clarification describes Cycle-Period units as days (the historical default of 15 days is superseded by the current seven-day guide). This older clarification is evidence for a candidate explicit days parser, not verification that the present Forge endpoint exposes all relevant headers. The documented Forge privacy helper returns actions, not timing metadata. A separate Atlassian engineering answer about backend Jira API header access is not a specific guarantee for the report-accounts route.

- https://developer.atlassian.com/platform/forge/user-privacy-guidelines/
- https://developer.atlassian.com/platform/forge/runtime-reference/privacy-api/
- https://community.developer.atlassian.com/t/cycle-period-header-example/26940/2
- https://community.developer.atlassian.com/t/action-required-update-your-apps-to-comply-with-jira-cloud-burst-api-rate-limits/97202

The transport accepts positive integral days with exact safe integer millisecond conversion only under `trustPresentCycleDays: true`. This explicit dependency-injected option defaults to false; it is not a live environment flag. `trustAbsentCycle` remains independent and defaults to false. Unreadable, ambiguous or malformed values hold; no inferred retry or automatic retry. Valid actions survive unknown cycle metadata. Existing scheduler validates the final deadline arithmetic. No runtime activation, external requests, deletions, data changes, new scopes, or manifest changes.

Remaining gates: trustworthy visibility/absence for this route, multi-installation per-account coordination (local journal is not a global journal), verified complete inventory and other copies, retention/rights, authorized reporting and remediation, recovery, acceptance and distribution. Existing development/staging data remains frozen. No claim of end-to-end operational reporting or compliance. Do not repeat real or synthetic reports merely to obtain an optional header.
