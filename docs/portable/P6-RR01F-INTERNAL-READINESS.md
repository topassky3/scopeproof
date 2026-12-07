# ScopeProof Portable — P6 owner dispositions and RR-01F internal readiness

Date: 2026-12-06. **Internal preparation only — no deployment or publication authorization.**
Baseline: `04c316f1663f0977312ecc78c4662eefb4300772`, CI 47719919889 success.
Tested source: `53d3a745108aae9fd34ed9ec6c95779552c2a072`.
Registered release: `.forge/portable-release-53d3a74`; existing app `fd221aba-60e8-4fd4-adcb-60945734e765`.

## 1. Owner decisions and limits

On 2026-12-06 the owner confirmed P6.3: free, limited, nonexclusive Codegeist evaluation permission with no automatic commercial renewal; proposed Colombian governing law without prejudice to mandatory participant rights; all three existing development sites may be used for controlled testing with authorized accounts and synthetic content. The owner authorized preparation of privacy closure and development validation only, expressly excluding publication of personal contact details and deployment. Earlier P6.1 review approvals covered free evaluation, IP preservation subject to applicable rules/licenses and ordinary support retention up to six months after closure subject to necessity and legal obligations. This is not a final legal determination or permission to release.

The private bilingual policy, terms, authorization procedure and checklist are kept outside this repository. Contact details were supplied for private review, not public disclosure. No private policy files, personal addresses, telephone numbers, participant identities, consent correspondence or raw logs are added by this record. Review drafts are not effective notices. Final effective text, actual legal roles/bases, any applicable international transfer/transmission duties, purpose-specific rights-case retention, publication approval and accessible HTTPS URLs remain open. Do not equate installation with consent or claim anonymous processing. P5 remains a bounded engineering assessment, subject to real hosted observations.

## 2. Proposed separation of release gates

The previous release hold is not overridden by this record. Propose separating controlled internal development from production/external distribution, subject to owner acceptance of this revised gate and applicable privacy prerequisites below. Internal testing must not be used to bypass any duty already applicable to the processing of real account or platform metadata.

| Gate | Required before proceeding | Status |
|---|---|---|
| P6 internal owner review | Three decisions above and private contact inventory | Owner dispositions recorded; final legal review open |
| Development privacy prerequisites | Confirm each site's authorized operators and actual purposes/roles, provide applicable private notice and obtain any required demonstrable authorization before processing, confirm applicable terms/transfer conditions, keep synthetic content and minimal private evidence | Pending operator verification; no new participants |
| RR02/RR06/RR07 | Acknowledge scoped residuals below and stop criteria | Proposed; owner acceptance pending |
| RR01F development | Clean exact package, unchanged registration and scopes, current three-site inventory, separate explicit authorization | Prepared only; NOT EXECUTED |
| Production/external distribution | Hosted acceptance, P5 reassessment, effective P6 notices/terms and remaining privacy duties, owner approval | HOLD |

## 3. Residual risks and stop criteria

- RR02: transient authenticated account context is still personal data; platform logs/SDK metadata and support correspondence are not fully observable. No new logging of identity, raw HAR, real case data or external support records for testing. Stop and reassess if reportable stored user data or an unresolved material processing obligation is identified.
- RR06: access is checked on entry and supplemental host-context events; permission revocation is not continuously detected. Require explicit discard/re-entry after a permission or site/issue change. Do not certify continuing access, secure memory erasure or protection against all silent host changes. Stop if a mismatched issue is admitted or previously recorded review content crosses issues or users.
- RR07: PDF can retain free text and issue references; JSON is minimized but not anonymous. Exports are unsigned, recipient-controlled local snapshots, not Jira approvals. An already-started export may complete after context invalidation. Use synthetic data only; stop if exports include unexpected personal information or inconsistent state.
- RR08: preserve approved isolated QA fixtures; no additional sites, users, spending or access expansion. Diagnostic/QA copy cleanup targets remain 30 calendar days after resolution/evaluation end subject to justified exceptions. No claim of universal deletion.

## 4. Exact candidate and development scope

Existing development environment: `24272123-a350-4a18-bf26-d80416888fa8`. Prior read-only inventory: three installations (scopeproof-release-qa, one-atlas-eiyj, scopeproof-auth-dev-qa); all development major 2. Staging is intentionally denied by application code. Production and distribution remain held. Minor deployments may automatically reach all installations of that environment. Do not assume selecting a single test site isolates deployment. Before authorization confirm no unexpected participants, sites or active unrelated uses; stop if the inventory changed. No new registration or installation, CLI upgrade, billing change, scope change or automatic lint fix is proposed.

Use `scopeproof-auth-dev-qa.atlassian.net` / SAL as primary controlled test site; smoke-check the other existing sites only on authorized synthetic issues. Existing access schemes must be restored after any separately authorized temporary permission change. Keep prior candidate files unchanged for traceability; do not assume they constitute a verified rollback. If a gate fails, stop further use and sharing, capture sanitized evidence and decide a separately approved recovery plan. Do not uninstall or redeploy automatically.

The accompanying **verify-only** preflight derives from the RR01E tool and permits exactly this documentary change relative to the P5 baseline. It verifies the original 15 hashes, registered manifest digest, 14 unchanged files, source matches, declared scope and installed critical versions. It does not invoke Forge or deploy. It is for use before a deployment; Forge-generated files afterward may change the directory inventory. Current hosted candidate behavior and full dependency bytes remain unverified.

## 5. Minimal hosted acceptance plan (future, not authorized here)

After successful documentary CI, current inventory confirmation, private lab prerequisites and explicit development authorization, run ordinary Forge pre-deployment checks and deploy to development only. No `--no-verify`, `--fix` or major-version approval without review. Record environment, deployment result/version and installation observations; verify actual running version before counting any hosted test.

| ID | Scenario | Expected |
|---|---|---|
| F1 | Authorized SAL issue entry | Correct issue, new empty local session; no Jira mutation |
| F2 | Existing authorized account with Browse but without Edit (only separately approved permission change) | Denial on fresh admission; restore and verify permission; skip/hold if unsafe |
| F3 | Switch between authorized issues and discard/re-enter | No cross-issue review contamination; reset as disclosed |
| F4 | Two mandatory requirements, evidence, explicit local acceptance, version change | Coverage 1/2, revalidation required, two minimum actions, one retained evidence; PDF/JSON agree |
| F5 | Bounded hosted network/storage/log observation and unchanged Jira state | No unexpected app-owned review persistence, write or personal-data disclosure observed; record attribution/visibility limits; reassess P5 |
| F6 | Other two existing development installations | Authorized synthetic smoke checks or documented hold; no wider release |

A real host may behave differently from the loopback lab (particularly on offline context recheck). Do not assert full offline Forge operation. No production deployment or public link until hosted acceptance, effective privacy notices, residual-risk review and separate owner approval. The contest target remains internal delivery 2026-12-17; recorded deadline 2026-12-22.

## References
- https://developer.atlassian.com/platform/forge/cli-reference/deploy/
- https://developer.atlassian.com/platform/forge/versions/
- https://developer.atlassian.com/platform/forge/environments-and-versions/
- https://developer.atlassian.com/platform/forge/user-privacy-guidelines/
- https://developer.atlassian.com/platform/forge/about-the-forge-data-processing-addendum/
