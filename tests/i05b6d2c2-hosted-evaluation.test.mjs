import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validEvaluationCapability, requestEvaluationAdmission } from '../src/features/evaluation/hosted-admission.js';
const allowed = () => ({schema:1,mode:'synthetic-evaluation',admitted:true,writesEnabled:false,releaseReady:false,rightsComplete:false,reportEligible:false});
const read = p => readFileSync(new URL('../'+p, import.meta.url),'utf8');

test('D2C2 exact synthetic capability admits through one empty-payload invocation',async()=>{
  const calls=[];
  assert.equal(await requestEvaluationAdmission(async (...args)=>{calls.push(args);return allowed();}),true);
  assert.deepEqual(calls,[['evaluationAdmission',{}]]);
});
test('D2C2 refuses absent malformed and incomplete capabilities',async()=>{
  for(const value of [null,undefined,true,[],{},'true',{...allowed(),schema:'1'},{...allowed(),mode:'ordinary'},{...allowed(),admitted:'true'}]) {
    assert.equal(await requestEvaluationAdmission(async()=>value),false);
  }
  const missing=allowed();delete missing.reportEligible;assert.equal(validEvaluationCapability(missing),false);
});
test('D2C2 refuses positive write release rights and report flags',()=>{
  for(const key of ['writesEnabled','releaseReady','rightsComplete','reportEligible'])assert.equal(validEvaluationCapability({...allowed(),[key]:true}),false);
});
test('D2C2 refuses extra data and inherited capability objects',()=>{
  for(const key of ['accountId','issueKey','installationId','review'])assert.equal(validEvaluationCapability({...allowed(),[key]:'unexpected'}),false);
  assert.equal(validEvaluationCapability(Object.create(allowed())),false);
  assert.equal(validEvaluationCapability({...allowed(),[Symbol('extra')]:true}),false);
});
test('D2C2 bridge rejection is sanitized and never retried',async()=>{
  let count=0;assert.equal(await requestEvaluationAdmission(async()=>{count++;throw Error('raw Jira response');}),false);assert.equal(count,1);
});
test('D2C2 hosted build is opt-in, normal Entry and exact local preview remain separate',()=>{
  const main=read('src/main.tsx');
  assert.match(main,/!import\.meta\.env\.DEV && import\.meta\.env\.VITE_SCOPEPROOF_HOSTED_EVALUATION === 'true'/);
  assert.match(main,/hostedEvaluation \? <HostedEvaluationGate\/> : evaluationPreview \? <EvaluationWorkspace\/> : <Entry\/>/);
  assert.match(main,/import\.meta\.env\.DEV && import\.meta\.env\.VITE_SCOPEPROOF_EVALUATION_PREVIEW === 'true' && window\.location\.pathname === '\/evaluation-preview'/);
});
test('D2C2 gate starts checking, ignores late results, denies without normal-app fallback',()=>{
  const gate=read('src/features/evaluation/HostedEvaluationGate.tsx');
  assert.match(gate,/useState<Admission>\('checking'\)/);
  assert.match(gate,/if \(active\) setAdmission\(allowed \? 'admitted' : 'denied'\)/);
  assert.match(gate,/return \(\) => \{ active = false; \}/);
  assert.match(gate,/if \(admission === 'admitted'\) return <EvaluationWorkspace hosted\/>/);
  assert.match(gate,/setAdmission\('checking'\); setAttempt/);
  assert.doesNotMatch(gate,/<App\b|<Entry\b|localStorage|sessionStorage|indexedDB|requestJira|view\.getContext/);
});
test('D2C2 workspace differentiates hosted authorization and preserves synthetic exports',()=>{
  const ui=read('src/features/evaluation/EvaluationWorkspace.tsx');
  assert.match(ui,/Jira issue metadata and permissions were checked for entry only/);
  assert.match(ui,/DEMO-1 is fictional, not linked to that issue/);
  assert.match(ui,/No Jira issue is modified/);
  assert.match(ui,/EVALUATION_NOTICE/);assert.match(ui,/buildEvaluationJson\(session\.read\(\)\)/);assert.match(ui,/downloadEvaluationPdf\(session\.read\(\)\)/);
  assert.doesNotMatch(ui,/@forge\/bridge|\binvoke\s*\(|localStorage|sessionStorage|indexedDB/);
});
