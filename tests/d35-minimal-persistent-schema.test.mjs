import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {blankReview,summarize} from '../src/domain.js';
import {applyMinimalCommand} from '../src/privacy/minimal-operation.js';
import {inspectMinimalAdmission} from '../src/privacy/minimal-admission.js';
const fresh=()=>blankReview({id:'123',key:'QA-123',summary:'Synthetic summary',projectId:'42',projectKey:'QA'});
const cmd=(r,type,props={})=>applyMinimalCommand(r,{type,expectedRevision:r.revision,...props});
const wrap=r=>JSON.parse(JSON.stringify({projectId:r.projectId,issueKey:r.issueKey,revision:String(r.revision),token:randomUUID(),review:r}));
const check=r=>inspectMinimalAdmission({key:'review:123',value:r,reviewCount:1});
const invalid=/MINIMAL_ADMISSION_RECORD_INVALID/;
const slots=r=>[...r.events,...r.approvals,...r.evidence,...r.requirements.flatMap(x=>x.versions)];
function ready(){
 let r=cmd(fresh(),'addRequirement',{title:'Synthetic requirement'});
 r=cmd(r,'addEvidence',{requirementId:'RQ-01',title:'First test',result:'passed'});
 return cmd(r,'approve',{note:'Synthetic approval'});
}
function changed(){return cmd(ready(),'publishVersion',{requirementId:'RQ-01',title:'Updated requirement'});}
test('D35 C1B: full replay preserves selective revalidation and explicit decisions',()=>{
 let r=changed();
 r=cmd(r,'addEvidence',{requirementId:'RQ-01',title:'Second test',result:'passed'});
 r=cmd(r,'approve');r=cmd(r,'reject',{note:'Synthetic rejection'});
 r=cmd(r,'approve');const value=wrap(r),before=structuredClone(value);
 assert.equal(check(value).operationCount,8);
 assert.equal(summarize(r).status,'approved');assert.deepEqual(value,before);
});
test('D35 C1B: equal timestamps and nonmonotonic clock preserve insertion order',()=>{
 const r=changed();
 for(const s of slots(r))s.createdAt='2026-12-07T00:00:00.000Z';
 assert.equal(check(wrap(r)).operationCount,4);
 const marker=r.events[2].actor;
 for(const s of slots(r))if(s.actor===marker)s.createdAt='2026-12-06T00:00:00.000Z';
 assert.equal(check(wrap(r)).operationCount,4);
});
test('D35 C1B: missing secondary invalidation event refused',()=>{
 const r=changed();r.events.pop();assert.throws(()=>check(wrap(r)),invalid);
});
test('D35 C1B: forged or displaced secondary event refused',()=>{
 let r=changed();r.events.at(-1).description='Synthetic false cause';
 assert.throws(()=>check(wrap(r)),invalid);
 r=changed();const e=r.events.pop();r.events.splice(1,0,e);
 assert.throws(()=>check(wrap(r)),invalid);
});
test('D35 C1B: operation order is authoritative',()=>{
 const r=ready();[r.events[0],r.events[1]]=[r.events[1],r.events[0]];
 assert.throws(()=>check(wrap(r)),invalid);
});
test('D35 C1B: approval snapshot cannot point at older passing evidence',()=>{
 let r=cmd(fresh(),'addRequirement',{title:'Synthetic requirement'});
 for(const title of ['First test','Second test'])r=cmd(r,'addEvidence',{requirementId:'RQ-01',title,result:'passed'});
 r=cmd(r,'approve');r.approvals[0].snapshot[0].evidenceId='EV-101';
 assert.throws(()=>check(wrap(r)),invalid);
});
test('D35 C1B: missing version and invalid transition refused',()=>{
 const r=changed();r.requirements[0].versions[0].version=3;
 assert.throws(()=>check(wrap(r)),invalid);
 const s=cmd(ready(),'publishVersion',{requirementId:'RQ-01',title:'Updated requirement'});
 s.requirements[0].versions[1].title=s.requirements[0].versions[0].title;
 s.requirements[0].title=s.requirements[0].versions[0].title;
 assert.throws(()=>check(wrap(s)),invalid);
});
test('D35 C1B: event/decision identifiers must be unique UUIDv4',()=>{
 let r=ready();r.events[0].id=r.events[1].id;assert.throws(()=>check(wrap(r)),invalid);
 r=ready();r.approvals[0].id='arbitrary id';assert.throws(()=>check(wrap(r)),invalid);
});
test('D35 C1B: noncanonical timestamp and project mismatch refused',()=>{
 let r=ready();for(const s of slots(r))s.createdAt='2026-12-07';
 assert.throws(()=>check(wrap(r)),invalid);
 r=ready();r.projectKey='OTHER';assert.throws(()=>check(wrap(r)),invalid);
});
test('D35 C1B: unsafe coercion and hidden fields refused without calling getters',()=>{
 let value=wrap(ready()),calls=0;
 Object.defineProperty(value.review,'summary',{enumerable:true,get(){calls++;return 'Synthetic';}});
 assert.throws(()=>check(value),invalid);assert.equal(calls,0);
 value=wrap(ready());Object.defineProperty(value.review,'hidden',{value:'Synthetic'});
 assert.throws(()=>check(value),invalid);
 value=wrap(ready());value.review.toJSON=()=>{calls++;return {};};
 assert.throws(()=>check(value),invalid);assert.equal(calls,0);
});
test('D35 C1B: cycles, sparse arrays, symbols and aliases rejected',()=>{
 let v=wrap(ready());v.review.extra=v;assert.throws(()=>check(v),invalid);
 v=wrap(ready());delete v.review.events[1];assert.throws(()=>check(v),invalid);
 v=wrap(ready());v.review[Symbol('extra')]='Synthetic';assert.throws(()=>check(v),invalid);
 v=wrap(ready());v.review.approvals[0].snapshot.push(v.review.approvals[0].snapshot[0]);
 assert.throws(()=>check(v),invalid);
});
test('D35 C1B: original user-controlled text retained, no silent redaction',()=>{
 let r=cmd(fresh(),'addRequirement',{title:'Synthetic custom requirement'});
 r=cmd(r,'addEvidence',{requirementId:'RQ-01',title:'Custom evidence',result:'passed',url:'https://example.com/test'});
 r=cmd(r,'approve',{note:'Custom approval note'});
 assert.equal(check(wrap(r)).operationCount,3);
});
