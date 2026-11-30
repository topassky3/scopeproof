# Codegeist submission — English pitch and bilingual demo storyboard

Draft for team review, 2026-11-29. Not submitted; not approval to distribute. Based on RC1 README and the Nov 29 architecture decision. Record only the final approved installed candidate; verify current rules and installation requirements before submission. The repository records a Dec 22, 2026 12:00 PST / 15:00 Colombia deadline; confirm at [official rules](https://codegeist2026.devpost.com/rules). Keep all footage synthetic.

## English project description (draft)

ScopeProof — Evidence-aware delivery for Jira

An approved Jira issue can change after its evidence was collected. Teams then face a difficult question: which tests are still relevant, and which must be repeated before approval is valid again?

ScopeProof connects explicit review decisions to versioned requirements and the evidence records that supported them. When a requirement changes, it identifies affected evidence, retains unaffected passing records, and presents the remaining work needed for revalidation. A human still makes the final approval decision. Teams can inspect the historical decisions and export PDF and JSON reports for the loaded review revision.

Built with Atlassian Forge Custom UI, React, TypeScript and Jira acting-user authorization, the RC1 implementation uses conditional Forge Custom Entity Store persistence. It helps QA leads, release managers and software teams understand the evidence behind approval rather than relying on a permanent checkbox.

For a fixed set of three mandatory requirements, if one changes after approval, the illustrated recovery requires one new passing evidence registration and one explicit approval: two operations versus four in an equal-weight baseline that re-registers all three. This is a theoretical operation-count comparison under stated assumptions, not measured time or cost savings. ScopeProof records supplied evidence; it does not independently execute or authenticate external tests.

## Short pitch

“Approval is not permanent when requirements change. ScopeProof shows which evidence became outdated, which evidence still supports the decision, and what must happen before a human can approve again — inside Jira.”

## Storyboard (target 2:50–3:00, English narration)

| Time | Screen / action | English narration | Spanish cue |
| --- | --- | --- | --- |
| 0:00–0:20 | Synthetic Jira issue and ScopeProof project page | A requirement changes after approval. Does the old evidence still support that decision? ScopeProof makes that question visible inside Jira. | Problema: una aprobación puede quedar obsoleta. |
| 0:20–0:45 | Requirements and Evidence: three mandatory requirements and current passing records | Here are three mandatory requirements, each linked to its current passing evidence. Coverage is complete, but approval is a deliberate human decision. | Mostrar tres requisitos, evidencias y aprobar explícitamente. |
| 0:45–1:10 | Publish v2 of one requirement | We publish a new version of one requirement. Its old passing evidence remains in history but is no longer current. The review now requires revalidation, with two of three requirements covered. | Cambiar una versión; mostrar 2/3 y evidencia desactualizada. |
| 1:10–1:35 | Overview or Reviews recovery plan | ScopeProof explains the affected requirement and the two passing records we can retain. Under this example's assumptions, recovery needs two operations rather than four. | Mostrar evidencia conservada y comparación teórica. |
| 1:35–2:00 | Evidence editor, then Review decision | We register a new passing result for the exact new version. Coverage returns to three of three, but approval is not automatic. We explicitly approve again. | Registrar v2, verificar 3/3 y luego aprobar. |
| 2:00–2:25 | History and Reports | Both decisions and the old evidence remain traceable. PDF and JSON reports describe the loaded revision and its diagnosis. | Mostrar historial y reportes de la revisión cargada. |
| 2:25–2:50 | Architecture slide / Jira view | ScopeProof uses Forge, Jira permission checks and conditional persistence in RC1. It helps teams make informed release decisions without claiming to execute their tests. | Arquitectura y alcance real; ajustar al candidato final. |
| 2:50–3:00 | Closing title | ScopeProof: know what changed, keep relevant evidence, and revalidate with confidence. | Cierre. |

## Scientific explanation for judges

For fixed nonempty mandatory scope N and B blocked requirements in an eligible recovery scenario, assuming one new passing evidence registration per blocked requirement, no intervening changes, and one explicit reapproval: minimal operations B+1; full re-evidence baseline N+1; avoided operations N-B. In the demonstration N=3, B=1 gives 2 versus 4 (50% fewer equal-weight operations). Not a universal performance bound, independently verified test outcome, empirical productivity gain or proof of arbitrary-scale behavior.

## Claims and production checklist

- RC1 historical evidence: 287 core tests passed and successful core CI; later privacy branch documents 421 tests on its own candidate. Only cite the actual final recorded version and verified results.
- Do not claim anonymity, certified compliance, immutable audit ledger, complete security, automatic approval, external test execution, or production availability. If the minimized-data candidate is accepted, revise attribution and persistence descriptions to match the actual release.
- Owner must resolve current NO-GO before external sharing. Verify independent judge installation, accurate privacy and terms, eligibility and team ownership, final English description, actual video and installation/configuration instructions.
- Use synthetic issue text and evidence only. Blur or omit accounts, private URLs, installation identifiers and secrets. Verify captions and audio; keep public video under the applicable rules. Do not publish footage of a different build as the released product.
- Suggested division: frontend/QA collaborator runs acceptance and prepares sanitized demo assets; Felipe coordinates Forge distribution, privacy decisions and deployment; both approve final claims and submission. This is a proposal, not an assignment or release authorization.
