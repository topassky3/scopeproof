# B5.1 — Independent registration procedure

DRAFT 2026-12-03. Registration not performed. No deploy/install/sharing authority. Codegeist permits new projects and qualifying updated Forge projects during submission period; this is a contingency for the same entrant/project, not a second substantially identical submission. Verify contributors' rights and eligibility before submission. https://codegeist2026.devpost.com/rules

## Pre-registration (local, read-only)

From portable source worktree:
```powershell
node scripts/preflight-portable.mjs ".forge/portable-candidate-TqUSqZ"
git status -sb
```
Expect PORTABLE_PREFLIGHT=PASS and PORTABLE_REGISTRATION=PENDING. This compares the local unregistered manifest/package/backend to tracked source, 26 observed local module paths, installed critical versions with lock, and fingerprints the observed dist. It does not regenerate or authenticate the build, nor validate all transitive dependency contents. Save sanitized output and preserve exact package-lock.json outside ignored temp paths. Obtain reviewed lockfile before claiming reproducibility.

## Registration gate

Only after explicit owner approval for this exact private development candidate and confirmation of operator/privacy test scope. Register ONCE from the generated candidate directory, never from original root or original manifest. Verify no app.id, expected read:jira-work scope, owner identity (forge whoami), and CLI register help. Official register command creates a new identity and changes manifest; repeated registration disconnects local project from the prior app context. Do not use --accept-terms or --non-interactive to bypass prompts.

Planned command (NOT authorized by this document):
```powershell
forge register "ScopeProof Portable"
```
Review owner/developer space and terms interactively. Stop after successful registration; record new app ARI privately, preserve manifest and lock, verify not original app ID. No rerun on ambiguous output; inspect Developer Console first. No actual app identity in repository until reviewed.

## Subsequent gates

B5.2: exact new app binding, validated private development notice/synthetic scope, lockfile and lint. Only after separate authorization deploy to development, install on one explicitly chosen QA site, not production. Verify context against real runtime; don't loosen permissions on failed admission. B5.3: controlled cloud acceptance per B4.2, no real user data entered. B5.4: external distribution only after approved privacy/terms, truthful declarations, supported runtime production policy, independent installation and final test. Current production guard remains denied.

References: https://developer.atlassian.com/platform/forge/cli-reference/register/ ; https://developer.atlassian.com/platform/forge/distribute-your-apps/ .
