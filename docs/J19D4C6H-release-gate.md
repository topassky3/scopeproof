# J19D.4C.6H — Release gate, 2026-11-29

Decision: NO-GO for external installation; GO for preparing the competition materials. Freeze additional synthetic privacy probes unless a concrete unresolved contract requires one.

## Accepted evidence
Candidate b911edddfc7b3864ac67c0cd696f33976482a363: 374/374 local tests, 0 failed/skipped/cancelled, 2.737 s test duration, 9.07 s build, npm audit reports zero vulnerabilities, authenticated Forge lint no issues, clean worktree. CI https://github.com/topassky3/scopeproof/actions/runs/46289724156 passed. Privacy validation https://github.com/topassky3/scopeproof/actions/runs/46289724163/job/141430341097 passed npm ci, check, audit and CLI installation but failed Forge lint with "Not logged in" (exit 1). No source lint failure was reported by that unauthenticated command. The remote job remains failed; do not suppress or relabel it. Local authenticated lint is separate evidence.
Development 4.6.0 managed transaction fixture passed; Development 4.8.0 deployed with fixture disabled. RC1 tag and production not changed by this phase.

## CI decision
Atlassian documents FORGE_EMAIL and FORGE_API_TOKEN for CI authentication. Keep the existing workflow and do not provision secrets without the owner. A future authenticated job must be restricted to trusted reviewed commits and use a dedicated scoped, expiring credential stored as a protected GitHub environment secret; no credentials on untrusted PR jobs, no plaintext, no debug dump. Configure the environment and review permissions before editing the workflow. If not configured, preserve the failed check and record authenticated local lint. This is not a release exception for any actual code failure.
Reference: https://developer.atlassian.com/platform/forge/set-up-cicd/

## Release gates
| Gate | Evidence needed | State |
| --- | --- | --- |
| G1 | Supported per-account cycle, retry and cross-installation report semantics | OPEN |
| G2 | Verified baseline; all writers fenced from first write or safe historical cutover | OPEN |
| G3 | Closed/updated lifecycle on real data; no uncontrolled reintroduction | OPEN |
| G4 | Authorized recovery for sending/remediating/maintenance holds; bounded progress | OPEN |
| G5 | Other copies, browser storage, user text, retention, private support and deletion requests | OPEN |
| G6 | Final policy/terms, accurate distribution declaration, approved release | OPEN |
| G7 | Installation link tested independently, full judge instructions | OPEN |
| G8 | Public demo under five minutes, description and submission | OPEN |

The current candidate does not implement the external authorization, verified other-copy contract or real reporter. No real inventory is certified. Do not enable managed mode or share publicly. A fresh installation is a possible route to baseline proof, not proof by itself; do not discard legacy data or register another app as a workaround. Reducing durable actor data is a separate design option requiring review of attribution loss, remaining personal data and existing records, not an exemption.

## Next owner action: send support question
Portal: https://developer.atlassian.com/support (see https://developer.atlassian.com/platform/forge/get-help/). Do not include customer data, credentials or account identifiers.

Subject: Forge Privacy API — Cycle-Period and Retry-After in the official helper

We are building a Forge-hosted Jira app for Codegeist. The official Forge privacy helper returns closed/updated actions, while the user privacy guide specifies Cycle-Period and Retry-After. Our synthetic tests pass. How should Forge apps honor a custom cycle and retry delay using this helper? Are the headers exposed through a supported API, or does Forge handle them internally? Is the documented weekly schedule appropriate, and how should the same account be handled across installations? Please point us to the supported contract for production use.

References: https://developer.atlassian.com/platform/forge/user-privacy-guidelines/ and https://developer.atlassian.com/platform/forge/runtime-reference/privacy-api/.
Not submitted; owner must obtain and retain actual response.

## Competition critical path
Official rules https://codegeist2026.devpost.com/rules require an installation link, configuration instructions, description, technology explanation and public YouTube demonstration (under five minutes recommended). Deadline December 22 2026 12:00 PST / 15:00 Colombia. Video alone is not a substitute.
Internal targets: send support question now; privacy closure and installation Dec 1–2 if gates pass; scientific package and narrative Dec 3–6; video Dec 7–8; first complete submission Dec 9. Targets are conditional, not guarantees. Start scientific documentation and storyboard immediately. No production deploy or merge authorized by this document.
