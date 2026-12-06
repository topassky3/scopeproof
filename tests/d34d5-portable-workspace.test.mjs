import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parsePortableCapability,requestPortableIssue,parsePortableHostIssue,portableHostMatches,requestContextBoundPortableIssue} from '../src/portable/client-admission.js';
import {createPortableReviewSession} from '../src/portable/review-session.js';
import {buildReviewIntelligence} from '../src/shared/review-intelligence.js';
const cap=()=>({schema:1,mode:'portable-review',issue:{id:'42',key:'QA-7',projectId:'3',projectKey:'QA'},jiraWrites:false,persistence:false});
test('Portable B3: client accepts only exact detached minimal issue capability',()=>{
 const c=cap(),issue=parsePortableCapability(c);
 assert.deepEqual(issue,c.issue);c.issue.key='QA-8';assert.equal(issue.key,'QA-7');
 for(const x of [null,{...cap(),accountId:'x'},{...cap(),jiraWrites:true},{...cap(),persistence:true},{...cap(),schema:2},{...cap(),mode:'synthetic-evaluation'},{...cap(),issue:{...cap().issue,key:'OTHER-7'}},{...cap(),issue:{...cap().issue,summary:'private'}},Object.create(cap())])assert.equal(parsePortableCapability(x),null);
});
test('Portable B3: client sends empty payload once and fails closed',async()=>{
 const calls=[];assert.deepEqual(await requestPortableIssue(async(...a)=>{calls.push(a);return cap()}),cap().issue);
 assert.deepEqual(calls,[['portableAdmission',{}]]);
 assert.equal(await requestPortableIssue(async()=>{throw Error('private')}),null);
 assert.equal(await requestPortableIssue(async()=>({})),null);
});
test('Portable B3: admitted session drives existing minimum-action planner without catalog',()=>{
 const s=createPortableReviewSession(parsePortableCapability(cap()));
 const cmd=(type,fields={})=>s.command({type,expectedRevision:s.read().revision,...fields});
 assert.equal(buildReviewIntelligence(s.read()).plan.disposition,'define-mandatory-scope');
 for(const title of ['Check CRC integrity','Check retry interval','Check payload length'])cmd('addRequirement',{title});
 for(const requirementId of ['RQ-01','RQ-02','RQ-03'])cmd('addEvidence',{requirementId,title:'Test observation',result:'passed'});
 cmd('approve');cmd('publishVersion',{requirementId:'RQ-02',title:'Check new retry interval'});
 let p=buildReviewIntelligence(s.read()).plan;assert.equal(p.minimumActions,2);assert.equal(p.retainedEvidence.length,2);
 assert.equal(p.actions[0].requirementId,'RQ-02');
 cmd('addEvidence',{requirementId:'RQ-02',title:'New observation',result:'passed'});
 p=buildReviewIntelligence(s.read()).plan;assert.equal(p.minimumActions,1);
 cmd('approve');assert.equal(buildReviewIntelligence(s.read()).plan.minimumActions,0);
});
test('Portable B3: preview remains separate from original entry and manifest',()=>{
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
 const workspace=read('src/portable/PortableWorkspace.tsx'),preview=read('src/portable/preview.tsx');
 assert.match(preview,/import\.meta\.env\.DEV/);assert.match(preview,/portable-preview\.html/);
 assert.match(workspace,/requestContextBoundPortableIssue/);assert.match(workspace,/Local review only/);
 assert.doesNotMatch(workspace,/localStorage|sessionStorage|indexedDB|CATALOG_REQUIREMENTS|fetch\(/);
 assert.doesNotMatch(read('src/main.tsx')+read('manifest.yml'),/PortableGate|portable-preview|portable\/resolver/);
});

const rr01Host = () => ({
 moduleKey: 'portable-issue',
 extension: {
  type: 'jira:issuePanel',
  issue: { id: '42', key: 'QA-7' },
  project: { id: '3', key: 'QA' }
 }
});
test('RR-01: matching host context and server capability permit session', async () => {
 const calls = [];
 let reads = 0;
 const result = await requestContextBoundPortableIssue(
  async (...args) => { calls.push(args); return cap(); },
  async () => { reads++; return rr01Host(); }
 );
 assert.deepEqual(result, cap().issue);
 assert.deepEqual(calls, [['portableAdmission', {}]]);
 assert.equal(reads, 2);
});
test('RR-01: malformed or changed host context denies session', async () => {
 let calls = 0;
 const invoke = async () => { calls++; return cap(); };
 assert.equal(await requestContextBoundPortableIssue(invoke, async () => null), null);
 assert.equal(calls, 0);
 const wrong = rr01Host();
 wrong.extension.issue.id = '43';
 wrong.extension.issue.key = 'QA-8';
 assert.equal(await requestContextBoundPortableIssue(invoke, async () => wrong), null);
 let reads = 0;
 assert.equal(await requestContextBoundPortableIssue(invoke, async () => ++reads === 1 ? rr01Host() : wrong), null);
 assert.equal(calls, 2);
});
test('RR-01: host recheck rejects changed or unavailable context', async () => {
 assert.deepEqual(parsePortableHostIssue(rr01Host()), cap().issue);
 assert.equal(await portableHostMatches(async () => rr01Host(), cap().issue), true);
 const mutations = [
  c => c.extension.issue.id = '99',
  c => c.extension.issue.key = 'QA-99',
  c => c.extension.project.id = '99',
  c => c.extension.project.key = 'OTHER',
  c => c.extension.type = 'jira:projectPage',
  c => c.moduleKey = 'foreign-module'
 ];
 for (const mutate of mutations) {
  const context = rr01Host();
  mutate(context);
  assert.equal(await portableHostMatches(async () => context, cap().issue), false);
 }
 assert.equal(await portableHostMatches(async () => { throw Error('unavailable'); }, cap().issue), false);
});
