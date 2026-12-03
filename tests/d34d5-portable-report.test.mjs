import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createPortableReviewSession} from '../src/portable/review-session.js';
import {buildPortableJson,buildPortablePdf,PORTABLE_NOTICE} from '../src/portable/portable-report.js';
const date='2026-12-03T20:00:00.000Z';
const issue={id:'42',key:'PREVIEW-1',projectId:'3',projectKey:'PREVIEW'};
function scenario(){
 const s=createPortableReviewSession(issue);
 const cmd=(type,fields={})=>s.command({type,expectedRevision:s.read().revision,...fields});
 for(const title of ['Verify checksum','Enforce retry budget','Check frame length'])cmd('addRequirement',{title});
 for(const requirementId of ['RQ-01','RQ-02','RQ-03'])cmd('addEvidence',{requirementId,title:'Recorded observation',result:'passed'});
 cmd('approve');cmd('publishVersion',{requirementId:'RQ-03',title:'Check frame length and padding'});
 const r8=s.read();cmd('addEvidence',{requirementId:'RQ-03',title:'New observation',result:'passed'});
 const r9=s.read();cmd('approve');
 return {r8,r9,r10:s.read()};
}
test('Portable B3.5: minimized JSON preserves exact revision and recovery semantics',()=>{
 const {r8,r9,r10}=scenario();
 for(const [r,covered,status,min] of [[r8,2,'revalidation',2],[r9,3,'revalidation',1],[r10,3,'approved',0]]){
  const before=structuredClone(r),report=buildPortableJson(r,true,date),d=report.data;
  assert.equal(report.source,'fictional-local-preview');assert.equal(report.notJiraApproval,true);
  assert.equal(report.notAnonymization,true);assert.equal(d.review.revision,r.revision);
  assert.equal(d.coverage.covered,covered);assert.equal(d.coverage.status,status);
  assert.equal(d.reportIntelligence.diagnostic.plan.minimumActions,min);
  assert.deepEqual(r,before);
 }
 const report=buildPortableJson(r10,true,date);
 assert.equal(report.data.review.evidence.length,4);
 assert.equal(report.data.review.decisions.length,2);
 assert.equal(report.data.review.history.length,11);
 const json=JSON.stringify(report);
 for(const term of ['PREVIEW-1','Verify checksum','Recorded observation','operation/','Check frame length'])assert.equal(json.includes(term),false);
});
test('Portable B3.5: PDF definition labels every page as local and fictional; retains review traceability',()=>{
 const {r10}=scenario(),definition=buildPortablePdf(r10,true,date);
 const body=JSON.stringify(definition.content);
 assert.match(JSON.stringify(definition.header),/LOCAL REVIEW ONLY - NOT A JIRA APPROVAL/);
 assert.match(JSON.stringify(definition.header),/FICTIONAL PREVIEW/);
 assert.match(definition.footer(2,3).text,/LOCAL SNAPSHOT.*Revision 10.*2 \/ 3/);
 assert.match(body,/Mandatory coverage: 100% \(3\/3\)/);
 assert.match(body,/Records: 4 \| Current: 3 \| Outdated: 1/);
 assert.match(body,/Minimum operations: 0/);
 assert.match(body,/unattributed local decision/);
 assert.doesNotMatch(body,/operation\//);
 assert.equal(PORTABLE_NOTICE,'LOCAL REVIEW ONLY - NOT A JIRA APPROVAL');
});
test('Portable B3.5: rejects malformed snapshot, nominal actors, extra fields and invalid date',()=>{
 const {r10}=scenario();
 for(const bad of [{...r10,revision:11},{...r10,extra:'x'},{...r10,summary:'Other summary'},{...r10,issueKey:'QA-7'},{...r10,revision:101}]){
  assert.throws(()=>buildPortableJson(bad,true,date));
  assert.throws(()=>buildPortablePdf(bad,true,date));
 }
 const bad=structuredClone(r10);bad.requirements[0].versions[0].actor='account-id';
 assert.throws(()=>buildPortableJson(bad,true,date));
 assert.throws(()=>buildPortablePdf(r10,true,'invalid'));
 assert.throws(()=>buildPortableJson(r10,'true',date));
});
test('Portable B3.5: genuine empty local snapshot retains N/A without invented coverage',()=>{
 const r=createPortableReviewSession(issue).read(),out=buildPortableJson(r,true,date);
 assert.equal(out.data.reportIntelligence.diagnostic.impact.coveragePercent,null);
 assert.equal(out.data.reportIntelligence.diagnostic.plan.minimumActions,null);
 assert.equal(out.data.review.revision,0);
});
test('Portable B3.5: downloads isolated from original manifest and use local snapshot',()=>{
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
 const ui=read('src/portable/PortableWorkspace.tsx'),report=read('src/portable/portable-report.js');
 assert.match(ui,/Export minimized JSON/);assert.match(ui,/Export local PDF/);
 assert.match(ui,/snapshot\.revision!==review\.revision/);
 assert.match(report,/buildJsonReport\(review,summary,diagnostic,generatedAt,'minimized'\)/);
 assert.doesNotMatch(report,/requestJira|localStorage|sessionStorage|indexedDB|fetch\(/);
 assert.doesNotMatch(read('manifest.yml')+read('src/main.tsx'),/portable-report|PortableGate/);
});
