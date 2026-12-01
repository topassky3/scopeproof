import test from 'node:test';
import assert from 'node:assert/strict';
import {blankReview,applyCommand,summarize} from '../src/domain.js';
import {applyMinimalCommand,assertMinimalOperationActors} from '../src/privacy/minimal-operation.js';
import {isOperationMarker} from '../src/shared/actors/operation-marker.mjs';
import {actorLabel,collectActorIds,userBulkPath} from '../src/shared/actors/actor-names.mjs';
import {eventDetail,buildHistoryEntries} from '../src/features/history/history-model.mjs';
import {planRevalidation} from '../src/revalidation-planner.js';
import {buildReport} from '../src/features/reports/report-model.mjs';
const fresh=()=>blankReview({id:'123',key:'QA-123',summary:'Synthetic review',projectId:'42',projectKey:'QA'});
const cmd=(r,type,props={})=>applyMinimalCommand(r,{type,expectedRevision:r.revision,...props});
const slots=r=>[...r.events,...r.evidence,...r.approvals,...r.requirements.flatMap(x=>x.versions)];
function approved(){
 let r=fresh();
 for(let i=1;i<=3;i++)r=cmd(r,'addRequirement',{title:'Requirement '+i});
 for(let i=1;i<=3;i++)r=cmd(r,'addEvidence',{requirementId:'RQ-0'+i,title:'Test '+i,result:'passed'});
 return cmd(r,'approve',{note:'Original approval'});
}
test('Minimal operation: blank review and one fresh marker per command, no supplied actor stored',()=>{
 let r=fresh();assert.equal(assertMinimalOperationActors(r),0);
 r=cmd(r,'addRequirement',{title:'Requirement one',actor:'synthetic:person',accountId:'synthetic:person'});
 const first=r.events[0].actor;assert.ok(isOperationMarker(first));assert.equal(r.requirements[0].versions[0].actor,first);
 r=cmd(r,'addEvidence',{requirementId:'RQ-01',title:'Test one',result:'passed',actor:first,accountId:'synthetic:person'});
 assert.notEqual(r.events[1].actor,first);assert.equal(r.events[1].actor,r.evidence[0].actor);
 assert.equal(assertMinimalOperationActors(r),2);assert.ok(!JSON.stringify(r).includes('synthetic:person'));
});
test('Minimal operation: exact revalidation plan and retained evidence survive changed version and explicit approval',()=>{
 const old=approved();let r=cmd(old,'publishVersion',{requirementId:'RQ-01',title:'Changed requirement one'});
 assert.equal(summarize(r).status,'revalidation');const p=planRevalidation(r);
 assert.equal(p.minimumActions,2);assert.equal(p.retainedEvidence.length,2);
 assert.equal(r.events.at(-1).type,'approval-revalidation');assert.equal(r.events.at(-1).actor,r.events.at(-2).actor);
 assert.deepEqual(r.approvals,old.approvals);assert.deepEqual(r.evidence,old.evidence);
 r=cmd(r,'addEvidence',{requirementId:'RQ-01',title:'New test',result:'passed'});
 assert.equal(summarize(r).status,'revalidation');assert.equal(planRevalidation(r).minimumActions,1);
 r=cmd(r,'approve',{note:'New approval'});assert.equal(summarize(r).status,'approved');assert.equal(planRevalidation(r).minimumActions,0);
 assert.equal(assertMinimalOperationActors(r),10);assert.ok(slots(r).every(x=>isOperationMarker(x.actor)));
});
test('Minimal operation: exact decision links even at identical timestamps, including rejection notes',()=>{
 let r=approved();r=cmd(r,'reject',{note:'First rejection reason'});r=cmd(r,'reject',{note:'Second rejection reason'});
 for(const x of slots(r))x.createdAt='2026-11-29T00:00:00.000Z';
 assert.equal(assertMinimalOperationActors(r),9);
 const events=r.events.filter(e=>e.type==='review-rejected');
 assert.notEqual(events[0].actor,events[1].actor);
 assert.equal(eventDetail(r,events[0]).note,'First rejection reason');assert.equal(eventDetail(r,events[1]).note,'Second rejection reason');
 assert.equal(buildHistoryEntries(r)[0].rejectionReason,'Second rejection reason');
 assert.equal(buildReport(r,summarize(r)).decisions[0].detail.note,'Second rejection reason');
});
test('Minimal operation: labels do not imply known identity and markers never enter Jira user lookups',()=>{
 const r=approved();const marker=r.events[0].actor;
 assert.deepEqual(collectActorIds(r),[]);assert.equal(userBulkPath([marker]),null);
 assert.equal(actorLabel(marker,{[marker]:'Invented name'}),'Authorized operation · identity not recorded');
 assert.equal(actorLabel('privacy-erased'),'Actor erased');
});
test('Minimal operation: existing attributed history is refused without mutation',()=>{
 const old=applyCommand(fresh(),{type:'addRequirement',expectedRevision:0,title:'Legacy title'},'synthetic:person');
 const snapshot=structuredClone(old);
 assert.throws(()=>cmd(old,'addEvidence',{requirementId:'RQ-01',title:'Test',result:'passed'}),/MINIMAL_ACTOR_BASELINE_REQUIRED/);
 assert.deepEqual(old,snapshot);
});
test('Minimal operation: missing, generic and malformed markers are refused',()=>{
 for(const value of [undefined,'privacy-erased','operation/not-a-uuid','synthetic:person']){
 const r=approved();r.events[0].actor=value;assert.throws(()=>assertMinimalOperationActors(r),/MINIMAL_ACTOR_BASELINE_REQUIRED/);
 }
});
test('Minimal operation: collision, orphan link or changed timestamp fails closed',()=>{
 let r=approved();r.events[1].actor=r.events[0].actor;assert.throws(()=>assertMinimalOperationActors(r),/MINIMAL_OPERATION_LINK_INVALID/);
 r=approved();r.events.pop();assert.throws(()=>assertMinimalOperationActors(r),/MINIMAL_OPERATION_LINK_INVALID/);
 r=approved();r.events[0].createdAt='2020-01-01T00:00:00.000Z';assert.throws(()=>assertMinimalOperationActors(r),/MINIMAL_OPERATION_LINK_INVALID/);
});
test('Minimal operation: domain authorization semantics still require current evidence and revision',()=>{
 const r=cmd(fresh(),'addRequirement',{title:'Requirement one'}),before=structuredClone(r);
 assert.throws(()=>cmd(r,'approve'),/APPROVAL_BLOCKED/);
 assert.throws(()=>applyMinimalCommand(r,{type:'approve',expectedRevision:0}),/CONFLICT/);
 assert.deepEqual(r,before);
});

test('Minimal schema: unknown fields at every stored record level are held without mutation',()=>{
 const targets=[r=>r,r=>r.requirements[0],r=>r.requirements[0].versions[0],r=>r.evidence[0],r=>r.approvals[0],r=>r.approvals[0].snapshot[0],r=>r.events[0]];
 for(const target of targets){
  const r=approved();target(r).hiddenPersonalData='synthetic:unexpected';
  const before=structuredClone(r);
  assert.throws(()=>assertMinimalOperationActors(r),/MINIMAL_SCHEMA_INVALID/);
  assert.throws(()=>cmd(r,'reject',{note:'Reason here'}),/MINIMAL_SCHEMA_INVALID/);
  assert.deepEqual(r,before);
 }
});
test('Minimal schema: permitted text is retained, not claimed anonymous or silently redacted',()=>{
 let r=cmd(fresh(),'addRequirement',{title:'Synthetic text user@example.invalid'});
 r=cmd(r,'addEvidence',{requirementId:'RQ-01',title:'Synthetic evidence',result:'passed',url:'https://example.invalid/test?ref=synthetic'});
 r=cmd(r,'approve',{note:'Synthetic note'});
 assert.equal(assertMinimalOperationActors(r),3);
 assert.equal(r.requirements[0].title,'Synthetic text user@example.invalid');
 assert.equal(r.evidence[0].url,'https://example.invalid/test?ref=synthetic');
});
