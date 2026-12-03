# B4.1 — Portable package candidate (2026-12-03)

DRAFT / NO-GO. Source branch feat/scopeproof-portable-review-candidate. Baseline a1b03a2: developer 711/711 tests, build 8.95 s, CI 47191784212 success. Manual preview R0/R8 PDF and JSON agreed: R8 three mandatory, two covered, one stale, two minimum operations, two retained; theoretical evidence-only reduction 2/3, total operation reduction 2/4. R10 UI previously observed; R9 intermediate automated only. Empty PDF spanned two pages; presentation adjusted, actual pagination requires retest.

## Preparation only

From the portable worktree with existing npm ci dependencies, run:
```
npm run check
node scripts/build-portable.mjs
git status -sb
```

The script creates a fresh local ignored .forge/portable-candidate-* directory. It builds an exclusive hosted frontend, audits bundled module paths, copies two server source files, writes an unregistered manifest and minimal direct backend dependency specification, and records BUILD-AUDIT.json. It does not change the original manifest, invoke Forge or overwrite an existing registered package. The generated backend dependencies still require installation and a lockfile before cloud lint. Inspect actual output; the bundle audit is not a complete supply-chain or privacy certification.

## Gates before any registration

- Confirm isolated build and audit, no original app ID or storage/reporting/remote scopes, no automatic historical routes, no preview fallback.
- Verify relevant current contest rules and separate app registration/ownership eligibility. Original app and historical privacy obligations remain separate. Do not represent the package as anonymous or exempt.
- Confirm owner approval for new registration and exact generated directory. Never register from either original repository root. Register is a real external action and must not be performed yet.
- Reconcile the actual app ID with approved candidate config before deploy; current resolver denies original app and all production. Confirm documented Jira context and GET permission behavior in authorized development, including denied user/issue and iframe downloads; no app writes.
- Verify operator contact, external email, retention/rights/privacy notice, transient platform logs and support; no real personal data in tests. Package has no app-owned review persistence; this is not proof of no personal-data processing.
- Production/independent installation requires separately approved release path and successful cloud evidence; no sharing now.

References: https://developer.atlassian.com/platform/forge/cli-reference/register/ ; https://developer.atlassian.com/platform/forge/manifest-reference/modules/jira-issue-panel/ ; https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-permissions/ .
