# I05B.5C.1 — Fresh installation bootstrap candidate

Baseline: `45849d5c853f05f21b7e90497946e626633d001e`. Historical development remains frozen; no public deployment, real account reports or deletion authorized.

The new installation lifecycle handler is inert unless explicit `capture` mode, named actors, frozen writes and disabled privacy audit are configured in STAGING. It checks platform app and installation identity, captures only installation metadata at `privacy-bootstrap:v1:installation` in `scopeproof-privacy-job`, and never stores the installer's account ID. A conditional create and direct readback prevent overwrite of an existing receipt. The receipt is additional auxiliary metadata subject to privacy/retention review.

The initialization candidate is deliberately not called by a live handler. It requires a matching receipt, explicitly selected installation, independent authorization for actual fresh provisioning and exclusion of restored data and bypass writers, empty storage observations and repeated gate verification. Its injected initialize callback must be the existing `createManagedWrites(...).initialize`, not an unconditional writer. Even a successful registry initialization does not authorize enabling writes or reports. Empty queries and installation events do not prove completeness; restored storage or an interrupted transition must hold.

## Next acceptance gate

First validate the local suite and Forge lint. Before any staging installation, verify the staging environment has no preexisting installation to be upgraded, that the site is authorized for synthetic QA, and that historical development is unchanged. Configure only staging with named actors, frozen writes, disabled privacy audit and capture mode; deploy only to staging. Install without sharing or uninstalling the historical instance. Observe `PRIVACY_INSTALL_CAPTURE` with status `captured`, without logging raw event/context/receipt. If no event or a held status, investigate rather than reinstall automatically. No registry initialization is performed by this version. The next integration must bind the independent operator evidence, real storage adapter and lifecycle receipt before invoking the initializer; prove its actual readback and keep writes frozen until privacy operations are ready.

References: https://developer.atlassian.com/platform/forge/events-reference/life-cycle/ ; https://developer.atlassian.com/platform/forge/runtime-reference/app-context-api/ ; https://developer.atlassian.com/platform/forge/storage-reference/hosted-storage-data-lifecycle/ .
