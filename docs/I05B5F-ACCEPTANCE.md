# I05B.5F — Acceptance while operational release is held
2026-12-01. Exact consolidated base 44d69647014949d2d7084e2d87371bc15b951bd8, 570/570 local and CI. All manual cases below NOT RUN on consolidated candidate. Adapted from independent draft QA PR #20, not merged. Keep original QA branch intact.

## Run now without a deploy
- Check existing private Jira Development and Staging installations (reported 4.21.0 and 2.11.0). Record environment and actual version; do not equate their contents with the consolidated source. Both reported frozen, named and privacy disabled; confirm actual read paths. Do not attempt a new write to these environments as a QA shortcut.
- Use an existing authorized synthetic review in Development, if available. Open issue panel and project page; navigate Overview, Reviews, Requirements, Evidence, History, Reports, Settings. Capture only safe synthetic content. Verify whether selected review, actual status, version and historical snapshot agree. Export only synthetic material to local private storage. Record the actual export mode, not the intended candidate mode. Do not post personal names or raw IDs. If no suitable review, mark BLOCKED.
- Independently rehearse the English storyboard with synthetic data in local preview (separate local Django login flow where applicable). Label all preview evidence as such. It cannot certify real Jira authorization, atomicity or hosted persistence.
- Record each result with date, exact commit or installed version, environment, expected/actual, PASS/FAIL/BLOCKED/NOT RUN. Do not manufacture a PASS. Keep the same candidate for final acceptance after approval.

## Final hosted acceptance, pending separate approved write window and exact build
| ID | Case | Expected | State |
|---|---|---|---|
| F01 | 3 mandatory v1 requirements + 3 passing records + explicit approve | 3/3, approved, revision 7 | NOT RUN |
| F02 | change RQ-01 only | 2/3, revalidation, 2 retained, 2 minimum actions | NOT RUN |
| F03 | add passing v2, then approve | 3/3 still requires decision; then approved at rev 10 | NOT RUN |
| F04 | history and PDF/minimized JSON | both decisions retained; minimized JSON remaps IDs and omits raw text/actor IDs/URLs, PDF omits structured IDs and URLs; same loaded revision and coverage | NOT RUN |
| F05 | editor, viewer, inaccessible issue | authorized editor only writes, viewer read-only, inaccessible issue no data | NOT RUN |
| F06 | concurrent same issue and separate issue writes | one CAS winner for same revision; separate writes retained; no blind retry | NOT RUN |
| F07 | stale editor and stale report | no overwrite or wrong target; export describes loaded revision, not live certificate | NOT RUN |
| F08 | project reload and issue panel | no automatic old preference restore; explicit Jira issue loads | NOT RUN |
| F09 | keyboard/mobile, empty/optional scope, failed evidence/rejection | usable, no false approval or coverage | NOT RUN |
| F10 | independent installation and run | only after all release gates and owner approval | BLOCKED |

Use actual authorized test accounts; private QA does not waive reporting obligations for real account IDs. No new fixture reports, deletions, unfreeze or deployment authorized. The candidate production gate remains blocked. Support and privacy release gates are separate from this QA work.
