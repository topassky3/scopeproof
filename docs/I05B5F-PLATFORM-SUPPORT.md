# I05B.5F — Platform clarification request
2026-12-01. Consolidated baseline 44d69647014949d2d7084e2d87371bc15b951bd8: operator log confirms npm ci, glob 14.0.6, minimatch 11.0.8, 570/570 tests, 4.413 s, build 9.35 s, zero reported vulnerabilities, authenticated Forge lint clean, clean working tree; CI 46674509027 successful. Documentation only. No new network report or runtime change.

## Evidence and decision
The Forge guide explicitly describes reporting for stored personal data, seven-day default per account, Cycle-Period overrides, account age, erasure/refresh and Retry-After seconds. The SDK helper describes returned account actions; successful timing headers are not part of the documented return contract. Development probe previously returned HTTP 200 with expected synthetic closed action, no visible cycle/retry header value. This is not proof of upstream absence. Current live operational caller remains unwired. Keep both trust options false, preserve frozen environments. Current account ID-only discussions are not a current official determination for this app; review content can also contain personal information.
References (reviewed Dec 1):
- https://developer.atlassian.com/platform/forge/user-privacy-guidelines/
- https://developer.atlassian.com/platform/forge/runtime-reference/privacy-api/
- https://developer.atlassian.com/platform/forge/logging-guidelines/
- https://community.developer.atlassian.com/t/does-storing-only-accountid-in-forge-storage-count-as-storing-personal-data-for-distribution-controls/104379
- https://community.developer.atlassian.com/t/does-a-bare-accountid-require-personal-data-reporting-and-must-accountid-references-be-erased-after-account-closure/102147/2
- https://community.developer.atlassian.com/t/developer-and-marketplace-support-new-platform-experience-rescheduled/104135

## Submit privately (NOT SENT)
First check https://support.atlassian.com/requests for an existing matching request. If already open, add this clarification to that case; otherwise use https://support.atlassian.com/contact and select Developer and Marketplace Support. Since Nov 30 new ecosystem support tickets use ECOSYS. Existing ECOHELP investigations should not be duplicated.

Subject: Forge personal-data reporting contract for hosted Jira decision history — ScopeProof

Hello Atlassian Developer Support,

We are preparing ScopeProof, a Forge-hosted Jira app for Codegeist 2026. It stores Atlassian account IDs in decision/evidence history, timestamps, Jira issue references and user-supplied review text. Profile display names are retrieved on demand, not cached in our app storage. We use no external data store for the Forge app.

We would appreciate clarification on the following:
1. For persisted account IDs and the described review data in Forge-hosted storage, what is the correct distribution personal-data declaration, and which data requires Personal Data Reporting? Please distinguish bare account IDs from user-supplied content.
2. Which supported Forge API exposes Cycle-Period and Retry-After? Our controlled development probe of the public report endpoint returned HTTP 200 and the expected closed synthetic account action, but neither timing header was visible. How can we distinguish genuine absence from transport filtering? Is the SDK helper alone sufficient for complying with the cycle/retry requirements?
3. Are report cadence and duplicate reporting limits scoped to an app across installations/environments or to each installation? What is the supported Forge-only design for an account present in multiple installation stores?
4. For closed/updated accounts, can we remove stored attribution while retaining nonpersonal requirement/evidence/approval history where lawful, with no reidentification mapping? What is the required handling of legacy copies and retained Forge backups?
5. Is there specific documented guidance for distribution by installation link for a synthetic evaluation app? We want to satisfy the same applicable obligations, not bypass them.

Our test environments are frozen; we are not making recurring real-account reports yet. We can provide sanitized diagnostics privately. Please point us to the current supported contract or reference implementation. Thank you.

## Exit criteria
Record ticket ID and actual response, distinguish official support guidance from community opinion, reconcile applicable requirements, then test only the unresolved transport behavior if needed and authorized. No deadline-based override. No support response assumed, no reporting or mutation authorized by this document.
