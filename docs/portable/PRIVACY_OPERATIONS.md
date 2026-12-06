# ScopeProof Portable — P1 privacy inventory and operational gates

2026-12-06. **DRAFT — NOT EFFECTIVE.** Source/evidence baseline:
`ea91d864ec352e2145ad3459e407dfc2332cc5f4`; CI 47680242873 passed.
Read with B4.2 and B5.3C.4–5. This is a separate Portable record, not a legal
certification, owner risk acceptance or authorization to change app settings.

## 1. Data and copy inventory

| Surface | Purpose / data | Observed or reviewed behavior | Open treatment |
|---|---|---|---|
| Resolver context | Account and installation identity, issue/project binding | Transient authorization, account not in capability; generic denial | Confirm SDK/platform logging and access |
| Jira REST GETs | Issue/project and Browse/Edit permissions | Acting user; only four identity fields returned to UI | Review production binding and scope |
| Browser review | Issue identity, titles, results, versions, notes, markers and dates | In-memory state, local commands; reload loss observed | RR-04 dependency/egress review and RR-05 same-tab navigation |
| Browser storage and transport | Platform data, possible metadata | Selected Local/Session Storage empty; IndexedDB/Cache and network attribution incomplete | Do not mark incomplete checks PASS; assess packaged dependencies |
| PDF/JSON | User-selected report snapshot | Local download; PDF includes text, JSON minimized but linkable | Recipient guidance and release-candidate export QA |
| Forge logs | Diagnostic metadata and generic denial | Two generic errors in bounded development capture; no raw IDs published | Check actual contributors, log access, retention and exported copies |
| Support mailbox | Sender, correspondence, rights case | Existing channel proposed; earlier self-send only | Verify ownership, monitoring and controlled external delivery |
| QA Jira fixtures | Synthetic issue data and authorized accounts | Isolated SAL lab; owner disposition pending | RR-08 approval and access review |
| Original ScopeProof | Separate historical CES/KVS, reports and journals | Outside Portable package | Continue separate obligations including ECOSYS-169321; no deletion/migration |

Source basis: `src/portable/admission.js`, `resolver.js`, `client-admission.js`,
`PortableWorkspace.tsx`, `review-session.js`, `portable-report.js`,
`portable-host/manifest.template.yml` and `scripts/build-portable.mjs`.
The previous preflight verified package continuity, not all dependency bytes.

## 2. Reporting decision (provisional, not an exemption)

Atlassian's user privacy guidance distinguishes retrieving personal data at use
from storing it and requires recurring reports of stored Atlassian user data.
Portable's reviewed source has no implemented persistent review store, profile
lookup or account-ID return to the UI. This is evidence for a minimized design,
not conclusive proof that reportable copies do not exist. Determine whether
SDK/platform log access, support records or other app-controlled copies contain
stored reportable Atlassian personal data, and resolve uncertainty with supported
platform guidance if needed. Do not equate the absence of `storage:app` or
`report:personal-data` with exemption. Do not enable reporting, send real account
reports, or change Developer Console privacy declarations in this package.
If reportable data is found, hold release until a supported reporting and
update/erasure workflow is verified. Direct rights duties are separate.

## 3. Retention proposals and ownership

- Active local review: session lifetime; discard/reload loses active state,
  without a secure-memory-wiping guarantee. No automatic persistence claimed.
- Recipient downloads: recipient-controlled; review necessity and remove copies
  when no longer required, subject to lawful exceptions. No remote deletion claim.
- QA and unnecessary evaluation copies: propose reviewing at evaluation end and
  targeting cleanup within 30 calendar days thereafter. This adapts the prior
  original-app target; Portable owner approval and evaluation end date pending.
- Platform logs: developer console documentation states availability for the
  preceding 30 days. Verify actual settings and access; not a universal physical
  deletion guarantee. Avoid downloads unless necessary; document and protect
  any exported logs, review necessity and dispose of authorized copies securely.
- Support and rights records: retain only necessary information for handling,
  accountability and applicable duties. Owner must approve a purpose-specific
  retention schedule and exceptions before effectiveness; no indefinite default.
- Original app and historical evidence: separate inventory and lawful retention;
  no automatic disposal, uninstall, migration or permission changes authorized.

## 4. Private support and data-rights procedure

Proposed operator: Juan Felipe Orozco Cortés. Proposed mailbox: existing project
contact orozjuanfelipe@gmail.com. Verify actual ownership, access protection,
monitoring cadence, backup/escalation and secure case storage before release.
A synthetic external sender/recipient test needs an authorized account and
explicit consent; do not send mail or invite anyone in this package.

1. Receive privately; record minimal case reference, receipt date, category,
   accountable operator and deadline. Do not post identities or requests in Git.
2. Verify identity/authority proportionately, requested scope, installation and
   applicable role and law. Do not disclose or alter data until authorized.
3. Inventory relevant app, browser, downloaded, support and platform copies;
   distinguish original ScopeProof and Jira-controlled records. Identify other
   persons' data, retention obligations and unavailable copies.
4. Plan and execute only authorized access, correction, deletion or other action.
   Where a copy is controlled by a recipient or platform, coordinate via an
   authorized channel; never promise deletion outside verified control.
5. Verify the outcome and outstanding copies. Keep incomplete actions open;
   respond privately with actual results, limitations, exceptions and recourse.
6. Close only when required handling is verified; retain minimal case evidence
   under the approved schedule. Track platform account-status actions separately.

Where Colombian Law 1581 applies, Article 14 consultations generally require
response within 10 business days from receipt (extension up to 5 additional
business days with required notice). Article 15 claims generally require
response within 15 business days from the day following receipt (extension up
to 8 additional business days with required notice); follow completeness,
transfer and other statutory rules. Confirm jurisdiction and role for each case,
including other applicable laws. Do not treat the evaluation cleanup target as
any rights deadline. For Colombia, complaint routes include SIC subject to the
applicable prior consultation/claim procedure. Obtain qualified review where
necessary; this is not a final legal determination.

## 5. Release evidence checklist

| Gate | State / required evidence |
|---|---|
| P1 inventory and drafts | Prepared; review, publication in Git and CI pending |
| Provider/roles/law/contact | Owner confirmation and qualified review as applicable; address and lawful basis pending |
| Support rehearsal | External authorized synthetic receipt/reply, access controls, owner and escalation pending |
| Platform logs and retention | Confirm actual access, console window, copies and schedule; bounded QA is not full audit |
| Personal-data reporting | Provisional minimized-design assessment; resolve applicability and obtain disposition |
| Package and context | RR-03/RR-04/RR-05 open; release-candidate exports RR-07 pending |
| Lab and residual risks | RR-08 owner decision and other risk dispositions pending |
| Effective notices | Approve and publish accessible versioned notice and terms before external use |
| Production/distribution | Separate reviewed admission change, approved deploy and independent QA; NO-GO |

Do not overwrite existing original-app documents. No mail, deployment,
installation, reporting, billing, access or distribution change is authorized.

## References checked 2026-12-06

- https://developer.atlassian.com/platform/forge/user-privacy-guidelines/
- https://developer.atlassian.com/platform/forge/view-app-logs/
- https://developer.atlassian.com/platform/forge/logging-guidelines/
- https://developer.atlassian.com/platform/forge/distribute-your-apps/
- https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=49981
