# ScopeProof Portable — Evaluation privacy notice

**DRAFT — NOT EFFECTIVE.** Prepared 2026-12-06 for owner and legal review.
Evidence baseline: `ea91d864ec352e2145ad3459e407dfc2332cc5f4`.
This draft does not authorize installation, external sharing or production.

## Scope and provider

This notice concerns the separately registered ScopeProof Portable Jira Cloud
issue panel for limited synthetic evaluation. It does not replace the original
ScopeProof policy, nor cover the original CES/KVS application, Django/Next.js
components or Atlassian's own services. The proposed individual provider and
contact are Juan Felipe Orozco Cortés and orozjuanfelipe@gmail.com, as recorded
in the existing project policy. Confirm monitoring, provider address, role,
jurisdiction, lawful basis and applicable complaint routes before publication.
Roles must be assessed for each processing purpose; installation alone is not
consent to all processing.

## Information and purposes

On entry, the Forge resolver checks authenticated account context, installation,
app and environment bindings, issue/project identity and Jira Browse Projects
and Edit Issues permissions using acting-user GET requests. The UI sends an
empty admission payload and receives the minimal issue/project identity. The
account ID is not included in the returned capability. No profile lookup or
custom identity logging is implemented in the reviewed portable resolver.

The browser holds issue identity, requirement and evidence titles, versions,
results, notes, timestamps and local operation markers in session memory to
calculate coverage, revalidation actions and local decisions. Use fictional
content only; do not enter personal or confidential information, credentials,
customer evidence or secrets. Free text and metadata may nevertheless be
personal data. The reviewed components do not implement review uploads or
app-owned persistent review storage. The application declares `read:jira-work`;
this scope is broader than the two implemented requests.

## Access and data copies

Access is checked on entry, not continuously. Discarding or reloading loses the
active session; this is not a secure memory-erasure guarantee. Local decisions
are unattributed and do not change Jira workflow. Evidence is user-recorded,
not independently tested. Same-tab navigation isolation remains a release gate.

PDF reports can contain issue keys, titles, notes and dates. Minimized JSON
omits selected identity and free-text fields but retains linkable references
and metrics; it is not anonymous. Reports are user-initiated local downloads,
not uploaded by the reviewed application. Recipients control downloaded copies
and must protect them and share them only with authorized persons.

Atlassian, its SDK and browser/platform infrastructure may process identities,
operational metadata and logs. No external analytics, AI service or remote
storage is declared by the reviewed Portable manifest. This is not a guarantee
of zero telemetry or zero persistence by dependencies or platform services.
The IndexedDB, Cache Storage and network attribution checks were incomplete.
Support correspondence may contain personal information. Restrict access to
necessary authorized personnel; do not publish identifiers or raw logs.
Do not claim any specific data residency without verified evidence.

## Retention, rights and support

See [the operational privacy runbook](PRIVACY_OPERATIONS.md). Active review
state is session-limited. Local downloads, support records and platform logs
have distinct retention rules. The proposed 30-calendar-day post-evaluation
review/cleanup target is not an automatic deletion promise, a universal
retention limit or a deadline for responding to rights requests.

Users may request information, access, correction, erasure or other applicable
rights via the approved private contact once effective. Verify identity and
scope proportionately; do not send personal identifiers through public issues.
Respond within applicable law, including Colombian Law 1581 where applicable.
Explain limitations, third-party copies and lawful exceptions accurately.
Atlassian's own services are covered by its separate privacy notice.

## Effective date and remaining approvals

No effective date has been assigned. Before external release, confirm roles,
legal basis, contact and address, applicable jurisdictions, support readiness,
retention rules, reporting applicability, dependency review, release-candidate
behavior and accessible publication of approved notice and terms. No compliance
certification or final exemption from personal-data reporting is asserted.

References (reviewed 2026-12-06):
- https://developer.atlassian.com/platform/forge/user-privacy-guidelines/
- https://developer.atlassian.com/platform/forge/view-app-logs/
- https://developer.atlassian.com/platform/forge/logging-guidelines/
- https://www.atlassian.com/legal/privacy-policy
- https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=49981
