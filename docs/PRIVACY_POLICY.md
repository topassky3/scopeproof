# ScopeProof — Privacy Policy (evaluation draft)

> DRAFT — NOT EFFECTIVE — owner approval and operational readiness pending. Candidate source: `dd1ba777425d350d3afdb31987a44fc1b11021ca` (2026-11-30). Do not publish as an effective notice until the release checklist is satisfied.

## Scope and responsibility
This notice covers the Forge Jira project page and issue panel of ScopeProof, an evidence-aware review tool intended for a controlled Codegeist evaluation. The separate Django/Next.js development components and browser-only preview are not covered by this notice. Atlassian's own services have separate terms and privacy notices.

Provider/controller or processor role: **Juan Felipe Orozco Cortés** (individual provider); privacy contact: **orozjuanfelipe@gmail.com**. Applicable jurisdiction(s), controller/processor allocation, legal basis, service address and other required contact details remain subject to confirmation. The site administrator and provider must confirm their respective responsibilities and applicable lawful basis before distribution. Installing an app does not by itself establish a lawful basis for all personal data processing.

## Data and purposes
| Data | Use |
|---|---|
| Jira account ID in authenticated context | Authorize actions; currently record named attribution in requirement versions, evidence, events and decisions |
| Jira issue/project identifiers, issue key and summary | Locate and display authorized reviews |
| Requirement titles, versions, evidence titles, outcomes and optional URLs; decision notes and audit events | Version-specific coverage, explicit approval, revalidation and historical traceability |
| Timestamps, record revisions and tokens | Ordering, consistency and conditional writes |
| Jira profile display names | Resolve historical actors as the acting user; transient view state |
| Privacy control records, journals and diagnostic logs | Maintenance, verification and incident investigation; may contain personal data or operational metadata |
| Support correspondence | Verify, respond to and document support or rights requests (designated email; monitoring and handling procedure pending verification) |

Use synthetic project content for evaluation. Do not enter credentials, sensitive personal information, or confidential customer evidence. Free text and URLs may contain identifiers even when actor fields are minimized. The experimental operation-marker mode is not enabled for live use; markers are not proof of anonymization. ScopeProof does not use stored review data for advertising or AI model training in this candidate's Forge code. No external analytics, model calls or remote storage are declared in its manifest. This is a code-scope statement, not a claim about every Atlassian platform service or user-controlled export.

## Access, storage and disclosures
Jira reads and permission checks run as the acting user. Issue access is checked before review reads; EDIT_ISSUES is required for normal review commands, including approvals. There is no separate approver role. Reviews are held in Forge Custom Entity Store with legacy KVS read compatibility, scoped by installation. Atlassian provides the hosting platform; its processing, support access, storage lifecycle and residency are subject to applicable platform terms. Authorized maintainers may need limited access for support and privacy handling; access and disclosure must be justified, restricted and recorded. Do not promise a particular data location without verifying the installation's configuration.

Declared scopes: `read:jira-work`, `read:jira-user`, `storage:app`, `report:personal-data`. The last enables the platform privacy API; it does not establish that periodic reporting is operational. Candidate reporting, historical rights and retention workflows are not approved for live operation. Any real report must be authorized and use the supported Atlassian mechanism. Reports and downloads are user-controlled: minimized JSON omits selected raw fields and uses local references, but is not anonymous; PDF may contain sensitive text, issue keys and dates. Review before sharing. The installed selection is not persisted by current app code; earlier local artifacts or downloaded copies may remain.

## Retention and rights
See [Data retention](DATA_RETENTION.md) and [Data subject rights](DATA_SUBJECT_RIGHTS.md). The owner has selected a 30-calendar-day post-evaluation cleanup target; the effective policy, lawful exceptions and actual disposal workflow remain pending. Do not infer deletion from uninstall or from absent search results. We must support verified requests and applicable rights, including access, correction, erasure and other rights where applicable. The provider must confirm a monitored private channel and legally applicable response deadlines before release. Do not submit identifiers or requests to public GitHub issues. Contact details and complaint routes must be completed by the owner after jurisdiction/role review.

## Changes and effective date
This draft is not an effective notice. Final owner, contact, applicable roles/basis, approved retention and actual operational controls must be verified; publish versioned notices before use. No certification of GDPR or other legal compliance is asserted.

References: https://developer.atlassian.com/platform/forge/user-privacy-guidelines/ ; https://developer.atlassian.com/platform/forge/shared-responsibility-model/ ; https://developer.atlassian.com/platform/forge/storage-reference/ ; https://www.atlassian.com/legal/privacy-policy .
