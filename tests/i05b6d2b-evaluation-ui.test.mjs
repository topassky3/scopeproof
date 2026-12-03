import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createEvaluationSession } from '../src/privacy/evaluation-session.js';
import { createCatalogReview, CATALOG_REQUIREMENTS, CATALOG_EVIDENCE } from '../src/privacy/catalog-candidate.js';
import { buildEvaluationJson, buildEvaluationPdf, EVALUATION_NOTICE } from '../src/features/evaluation/evaluation-report.js';
const source = p => readFileSync(new URL('../'+p, import.meta.url), 'utf8');
const date = '2026-12-02T00:00:00.000Z';
function approved() {
  const s = createEvaluationSession();
  const cmd = (type, fields={}) => s.command({type, expectedRevision:s.read().revision, ...fields});
  cmd('addRequirement',{title:CATALOG_REQUIREMENTS[0]});
  cmd('addEvidence',{requirementId:'RQ-01', title:CATALOG_EVIDENCE[0],result:'passed'});
  return cmd('approve');
}
test('D2B preview has an explicit development-only exact route and preserves Entry',()=>{
  const main=source('src/main.tsx');
  assert.match(main,/import\.meta\.env\.DEV && import\.meta\.env\.VITE_SCOPEPROOF_EVALUATION_PREVIEW === 'true' && window\.location\.pathname === '\/evaluation-preview'/);
  assert.match(main,/evaluationPreview \? <EvaluationWorkspace\/> : <Entry\/>/);
});
test('D2B workspace source uses only session state, fixed catalog, explicit reset and no direct bridge or storage',()=>{
  const ui=source('src/features/evaluation/EvaluationWorkspace.tsx');
  assert.match(ui,/createEvaluationSession\(\)/);assert.match(ui,/session\.dispose\(\)/);
  assert.match(ui,/editor\.revision !== review\.revision/);assert.match(ui,/EVALUATION_NOTICE/);
  assert.match(ui,/CATALOG_REQUIREMENTS/);assert.match(ui,/CATALOG_EVIDENCE/);
  assert.doesNotMatch(ui,/@forge\/bridge|localStorage|sessionStorage|indexedDB|\bfetch\s*\(|\binvoke\s*\(/);
  assert.doesNotMatch(ui,/downloadReportPdf|<ReportsPage/);
});
test('D2B synthetic JSON marks simulated approval and retains minimized projection',()=>{
  const r=approved(), before=structuredClone(r);const report=buildEvaluationJson(r,date);
  assert.equal(report.reportType,'synthetic-evaluation');assert.equal(report.synthetic,true);assert.equal(report.notRealJiraApproval,true);
  assert.equal(report.notice,EVALUATION_NOTICE);assert.equal(report.data.review.revision,3);assert.equal(report.data.coverage.status,'approved');
  assert.equal(report.data.coverage.covered,1);assert.ok(!JSON.stringify(report).includes('operation/'));assert.deepEqual(r,before);
});
test('D2B synthetic PDF marks document metadata and every page header and footer',()=>{
  const r=approved(), before=structuredClone(r);const pdf=buildEvaluationPdf(r,date);
  assert.match(pdf.info.title,/SYNTHETIC EVALUATION/);assert.equal(pdf.header.text,EVALUATION_NOTICE);
  for(const page of [1,2]) assert.match(pdf.footer(page,2).text,/SYNTHETIC ONLY/);
  assert.match(JSON.stringify(pdf.content),/Revision 3/);assert.deepEqual(r,before);
});
test('D2B both export builders reject non-demo and invalid snapshots',()=>{
  const other=createCatalogReview({id:'123',key:'QA-123',projectId:'42',projectKey:'QA'});
  for(const build of [buildEvaluationJson,buildEvaluationPdf]) {
    assert.throws(()=>build(other,date),/EVALUATION_SYNTHETIC_ONLY/);
    const tampered=approved();tampered.summary='Live customer record';assert.throws(()=>build(tampered,date));
    const exceeded=approved();exceeded.revision=65;assert.throws(()=>build(exceeded,date));
  }
});
