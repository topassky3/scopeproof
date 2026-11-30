# I05B.4C — Activation and retention: release decision
Base: adf51dcc4f650a29ea066b9996363ad09910babc. Branch: feat/i05b4c-activation-retention.

## Actual changes
- Explicit server write modes: unset/disabled = original unmanaged named behavior; managed = existing managed adapter; frozen = refuse review commands before storage access. Invalid configuration fails closed. `disabled` does NOT mean read-only.
- Frozen scheduled audit permits only the existing read-only inventory modes, still subject to exact development installation guard. It refuses all fixture-report, migration/remediation fixtures and transport probes. No new endpoint or live report caller.
- Normal CES replacement now requires revision AND previous receipt token. This prevents overwriting same-revision, different-token records; unknown write outcomes still require readback and no blind retry.
- Settings declares report:personal-data and discloses that operational reporting and automatic retention/deletion are not enabled. Existing named attribution remains unchanged. The experimental minimal mode remains blocked at runtime.

## Retention proposal (owner approval required; not yet enforced)
| Surface | Proposed limit / criterion | Current behavior / gap |
|---|---|---|
| CES review and business history | Evaluation only; review need at end of evaluation, propose removal within 30 days after it ends unless documented lawful purpose or required retention | No automated deletion. Do not delete active history without authorization and integrity/rights checks. |
| Named actor fields and free text | Retain only while needed; process verified rights and platform actions without undue delay | Historical-rights is an isolated candidate, not a live workflow. Free-text and other copies require review. |
| Legacy KVS | Retire verified contained copies under proven exclusive maintenance | Never delete based on an index or assumed equivalence. |
| Browser/profile lookup | Active view only for installed selection/profile cache | Local preview separate; downloads and earlier sessions outside current control. |
| Reports/downloads | Authorized recipients only; propose delete evaluation downloads within 30 days after evaluation ends unless justified | No remote deletion of downloaded copies. |
| Privacy journals, diagnostic logs, backups | Minimize content; review retention at evaluation end and handle verified rights | Inventory and platform-managed retention require separate evidence; do not promise instant deletion. |

## Operational evidence and activation gates
1. Owner chooses named attribution or prospective operation markers, acknowledges tradeoffs; do not treat marker shape as proof of anonymity or exemption from reporting. Existing history and data-subject rights must be resolved independently.
2. Verify exact development installation and deployed commit, configured scopes and modes (do not expose values of secrets or installation identifiers in reports). Obtain explicit authority before real inventory or synthetic fixture execution. Use only development for QA. Existing inventory-candidate is diagnostic, not proof of completeness.
3. Before cutover, prevent new writes with frozen mode on the relevant deployed version and verify old versions, in-flight invocations and bypass writers are quiescent. A config flag alone cannot prove this; no auto-unfreeze. Confirm exact registry and historical copies with direct reads under verified maintenance. Do not use this candidate to delete or migrate real data without separate authority.
4. Report cycle and retry semantics need platform-supported verification; do not guess missing Cycle-Period / Retry-After metadata. Privacy SDK helper returns actions only. A successful synthetic report is not proof of recurring live operation. Resolve residual data and rights, establish actual retention/deletion workflow and authorized channel; approve privacy policy and terms.
5. QA in a separate authorized evaluation installation with synthetic review content and approved test accounts, 2 distinct Jira users, denied-access control, versions/evidence/approval/revalidation, freeze read/write behavior, no cross-user leakage, exports, browser and history. Record exact version and sanitized evidence; no production promotion or external Sharing until GO gates pass.
6. Production promotion and external Sharing require explicit owner authorization, completed gates and independently verified install by a site admin. Current decision: NO-GO.

## References (checked 2026-11-30)
- https://developer.atlassian.com/platform/forge/user-privacy-guidelines/
- https://developer.atlassian.com/platform/forge/runtime-reference/privacy-api/
- https://developer.atlassian.com/platform/forge/shared-responsibility-model/
- https://developer.atlassian.com/platform/forge/distribute-your-apps/

No live activation, data scan, report, data mutation, migration, production deployment or sharing is performed by the local installer. No retention deadline above is an implemented deletion guarantee.

## Local validation - 2026-11-30
Targeted tests: 8/8 PASS.
Full suite: 496/496 PASS.
Failed: 0. Skipped: 0.
Test duration: 3.678 s.
TypeScript and Vite build: PASS, 8.51 s.
Forge lint: PASS.
No deployment or live activation.
Public distribution remains NO-GO.
