import { assertCatalogReview } from '../../privacy/catalog-candidate.js';
import { SESSION_MAX_REVISIONS } from '../../privacy/evaluation-session.js';
import { summarize } from '../../domain.js';
import { buildReviewIntelligence } from '../../shared/review-intelligence.js';
import { buildJsonReport, buildReportDiagnostic } from '../reports/report-intelligence.js';
import { buildPdfDefinition } from '../reports/pdf-report.mjs';

export const EVALUATION_NOTICE = 'SYNTHETIC EVALUATION - NOT A REAL JIRA APPROVAL';
function checked(snapshot) {
  const review = structuredClone(snapshot);
  assertCatalogReview(review);
  if (review.issueId !== '1' || review.issueKey !== 'DEMO-1' || review.projectId !== '1' || review.projectKey !== 'DEMO' || review.revision > SESSION_MAX_REVISIONS) {
    throw Error('EVALUATION_SYNTHETIC_ONLY');
  }
  const summary = summarize(review);
  const diagnostic = buildReportDiagnostic(buildReviewIntelligence(review));
  return { review, summary, diagnostic };
}
export function buildEvaluationJson(snapshot, generatedAt = new Date().toISOString()) {
  const { review, summary, diagnostic } = checked(snapshot);
  return {
    schemaVersion: 1, reportType: 'synthetic-evaluation', synthetic: true,
    notRealJiraApproval: true, notice: EVALUATION_NOTICE,
    data: buildJsonReport(review, summary, diagnostic, generatedAt, 'minimized')
  };
}
export function buildEvaluationPdf(snapshot, generatedAt = new Date().toISOString()) {
  const { review, summary, diagnostic } = checked(snapshot);
  const definition = buildPdfDefinition(review, summary, generatedAt, diagnostic);
  // Repeated on every page, including detached pages. Never use the ordinary download path.
  return {
    ...definition,
    info: { ...definition.info, title: `SYNTHETIC EVALUATION - DEMO-1 - revision ${review.revision}` },
    header: { text: EVALUATION_NOTICE, alignment: 'center', color: '#9a3412', bold: true, fontSize: 9, margin: [24, 14, 24, 0] },
    footer: (page, total) => ({ text: `SYNTHETIC ONLY | DEMO-1 | Revision ${review.revision} | ${page} / ${total}`, alignment: 'center', fontSize: 9, margin: [0, 15, 0, 0] })
  };
}
export async function downloadEvaluationPdf(snapshot) {
  const definition = buildEvaluationPdf(snapshot);
  const [engine, fonts] = await Promise.all([import('pdfmake/build/pdfmake.js'), import('pdfmake/build/vfs_fonts.js')]);
  const pdfMake = engine.default;
  pdfMake.addVirtualFileSystem(fonts.default);
  await pdfMake.createPdf(definition).download(`scopeproof-synthetic-DEMO-1-r${snapshot.revision}.pdf`);
}
