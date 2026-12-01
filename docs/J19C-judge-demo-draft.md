# J19C — Judge narrative (draft, English)
Target category: Apps for Software Teams. Draft only; no installation link, video or submission yet. Record the actual approved Forge release, not local preview.

## Pitch
ScopeProof — Evidence-aware delivery in Jira.
A requirement changes after release approval. Which tests are still applicable, which need new evidence, and which decision is no longer valid? ScopeProof links versioned requirements, recorded test evidence and explicit human decisions in one Jira review. It identifies the exact mandatory blockers, retains unaffected passing evidence and explains the shortest recovery plan under a defined unit-operation model.

## Demonstration storyboard (target 4:20)
0:00–0:25 — Problem and target audience: QA leads, engineering managers and release teams. Show Jira issue panel and project page.
0:25–1:05 — Open a synthetic issue with three mandatory requirements and passing evidence. Show an explicit approval and the stored history. Use an actual installation.
1:05–1:55 — Publish a changed version of RQ-01 only. Show revalidation, stale evidence and retained evidence for RQ-02 and RQ-03.
1:55–2:35 — Explain model: N=3 mandatory, B=1 blocked. Under fixed scope, one successful evidence operation per blocker plus explicit authorized approval, minimum B+1=2; hypothetical full repetition N+1=4. 50% theoretical operation reduction, not observed labor savings. ScopeProof does not run tests or approve by itself.
2:35–3:15 — Add current passing evidence. Show 100% coverage but approval still invalid until explicit human approval. Reapprove.
3:15–3:55 — Show historical evidence, prior and current approvals, PDF/JSON and project view. Explain named actor attribution and operation history; only show synthetic content and authorized test identities. Do not display account IDs or personal contact information in the recording. Do not claim anonymous data or a compliance certification.
3:55–4:20 — Explain Forge integration, acting-user Jira access, conditional storage and transparent evidence limits. Close with “Change the requirement, not every test.”
Use a clean synthetic scenario, no private data or third-party copyrighted media. English narration or accurate English subtitles. Test on a second issue so the demo is not a hardcoded path.

## Judge setup draft (final link pending)
Install via provided Forge installation link as a Jira site admin, open ScopeProof on a Jira project or issue panel, choose/create a synthetic issue accessible to the acting user, enter three mandatory requirements, record passing evidence, approve, publish a new version, record replacement evidence and explicitly reapprove. EDIT_ISSUES is required for writes. Review data is app-installation scoped. No external backend configuration for the Forge flow. Confirm exact instructions on final build and independent installation.
Do not publish until actual release, privacy notice, tested setup, owner rights and installation link are confirmed. No claim of prize eligibility guarantee.
