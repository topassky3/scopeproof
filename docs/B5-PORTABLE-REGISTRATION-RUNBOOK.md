# B5.1 — Independent registration procedure

DRAFT 2026-12-03. Registration completed in YarumalTech on 2026-12-03; earlier pre-registration steps are historical only. Do not register again. No deploy/install/sharing authority. Codegeist permits new projects and qualifying updated Forge projects during submission period; this is a contingency for the same entrant/project, not a second substantially identical submission. Verify contributors' rights and eligibility before submission. https://codegeist2026.devpost.com/rules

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
Review owner/developer space and terms interactively. Stop after successful registration; record new app ARI privately, preserve manifest and lock, verify not original app ID. No rerun on ambiguous output; inspect Developer Console first. The returned app ID was reviewed against the original app ID; exact development binding now tracked on this branch.

## Subsequent gates

B5.2: exact new app binding implemented; private QA still needs validated private development notice/synthetic scope, lockfile and lint. Only after separate authorization deploy to development, install on one explicitly chosen QA site, not production. Verify context against real runtime; don't loosen permissions on failed admission. B5.3: controlled cloud acceptance per B4.2, no real user data entered. B5.4: external distribution only after approved privacy/terms, truthful declarations, supported runtime production policy, independent installation and final test. Current production guard remains denied.

References: https://developer.atlassian.com/platform/forge/cli-reference/register/ ; https://developer.atlassian.com/platform/forge/distribute-your-apps/ .

## Registration receipt and lint correction

User CLI confirmed registration; registered app fd221aba-60e8-4fd4-adcb-60945734e765, development 24272123-a350-4a18-bf26-d80416888fa8. No explicit deployment demonstrated by the environment-list timestamp alone. Initial lint failed only for missing issuePanel icon. Template adds a bundled SVG under portable-host/public/icons; no extra scope. Keep the registered manifest identity, update icon and backend from reviewed source; preserve lock SHA256 4400995130f8be6a5ac981346b326694ebfb37b5614cbac71ee33392e21cfc1c. The old unregistered preflight intentionally rejects a registered manifest; never remove the app ID to rerun it. Staging and production denied by exact development guard. Actual lint and authorized QA remain pending. See https://developer.atlassian.com/platform/forge/extend-ui-with-custom-options/#icons .
