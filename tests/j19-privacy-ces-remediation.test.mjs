import test from 'node:test';
import assert from 'node:assert/strict';
import { blankReview,applyCommand,summarize } from '../src/domain.js';
import { actorInventory } from '../src/privacy/review-data.js';
import { createCesRemediationAdapter,remediateCesRecord } from '../src/privacy/ces-remediation.js';

const A='synthetic:alpha',B='synthetic:beta',key='review:1';
const action={accountId:A,status:'closed'};
function make(){
 let r=blankReview({id:'1',key:'QA-1',summary:'Synthetic',projectId:'1',projectKey:'QA'});
 r=applyCommand(r,{type:'addRequirement',title:'Mandatory requirement',expectedRevision:r.revision},A);
 r=applyCommand(r,{type:'addEvidence',title:'Passing evidence',requirementId:'RQ-01',result:'passed',expectedRevision:r.revision},B);
 return applyCommand(r,{type:'approve',expectedRevision:r.revision},A);
}
const wrap=r=>({projectId:r.projectId,issueKey:r.issueKey,revision:String(r.revision),token:'initial-token',review:r});
function mock({legacy,behavior='ok',review=make()}={}){
 let current=wrap(review),writes=0,attempts=0;
 class Filter{constructor(){this.conditions=[]}and(k,v){this.conditions.push([k,v]);return this;}}
 const kvs={entity(name){assert.equal(name,'scopeproof-review');return {async get(k){assert.equal(k,key);return structuredClone(current);}};},
 async get(k){assert.equal(k,key);return structuredClone(legacy);},
 transact(){return {set(k,v,o){assert.equal(k,key);assert.equal(o.entityName,'scopeproof-review');return {async execute(){
 attempts++;
 assert.deepEqual(o.conditions.conditions.map(x=>x[0]),['revision','token']);
 if(behavior==='conflict-revision'){const r=applyCommand(current.review,{type:'approve',expectedRevision:current.review.revision,note:'Concurrent decision'},B);current=wrap(r);current.token='concurrent';}
 if(behavior==='conflict-token')current.token='concurrent';
 if(!o.conditions.conditions.every(([field,value])=>current[field]===value))throw Error('condition');
 if(behavior==='lost-before')throw Error('connection');
 current=structuredClone(v);writes++;
 if(behavior==='lost-after')throw Error('connection');
 }};}};}};
 return {io:createCesRemediationAdapter({kvs,Filter,FilterConditions:{equalTo:x=>x}}),get current(){return current;},get writes(){return writes;},get attempts(){return attempts;}};
}
test('CES remediation: conditional erase keeps exact business snapshots and other actors',async()=>{
 const m=mock(),before=structuredClone(m.current),r=await remediateCesRecord(m.io,key,action);
 assert.equal(r.status,'structured-reference-removed');assert.ok(r.removed>0);assert.equal(m.writes,1);
 assert.equal(m.current.review.revision,before.review.revision+1);assert.notEqual(m.current.token,before.token);
 assert.deepEqual(m.current.review.approvals[0].snapshot,before.review.approvals[0].snapshot);
 assert.deepEqual(m.current.review.evidence,before.review.evidence);assert.equal(summarize(m.current.review).status,'approved');
 assert.equal(actorInventory(m.current.review).has(A),false);assert.equal(actorInventory(m.current.review).has(B),true);
 assert.deepEqual(await remediateCesRecord(m.io,key,action),{status:'structured-reference-absent'});assert.equal(m.writes,1);
});
test('CES remediation: updated personal data can be erased instead of refreshed',async()=>{
 const m=mock();assert.equal((await remediateCesRecord(m.io,key,{...action,status:'updated'})).status,'structured-reference-removed');
 assert.equal(actorInventory(m.current.review).has(A),false);
});
test('CES remediation: concurrent approval survives failed revision CAS',async()=>{
 const m=mock({behavior:'conflict-revision'});
 assert.deepEqual(await remediateCesRecord(m.io,key,action),{status:'write-unconfirmed'});
 assert.equal(m.writes,0);assert.equal(m.current.review.approvals.at(-1).note,'Concurrent decision');
 assert.equal(actorInventory(m.current.review).has(A),true);
});
test('CES remediation: same-revision changed token blocks stale replacement',async()=>{
 const m=mock({behavior:'conflict-token'});
 assert.deepEqual(await remediateCesRecord(m.io,key,action),{status:'write-unconfirmed'});
 assert.equal(m.writes,0);assert.equal(m.current.token,'concurrent');
});
test('CES remediation: lost response after exact commit verified, lost before never acknowledged',async()=>{
 const a=mock({behavior:'lost-after'}),b=mock({behavior:'lost-before'});
 assert.equal((await remediateCesRecord(a.io,key,action)).status,'structured-reference-removed');
 assert.equal(a.writes,1);assert.deepEqual(await remediateCesRecord(b.io,key,action),{status:'write-unconfirmed'});
 assert.equal(b.writes,0);assert.equal(b.attempts,1);
});
test('CES remediation: legacy copy containing account blocks acknowledgement and write',async()=>{
 const m=mock({legacy:make()});assert.deepEqual(await remediateCesRecord(m.io,key,action),{status:'legacy-review-required'});
 assert.equal(m.attempts,0);
});
test('CES remediation: raw or URL-encoded target in free text requires review',async()=>{
 for(const text of [A,encodeURIComponent(A)]){
   const r=make();r.summary='Synthetic reference '+text;const m=mock({review:r});
   assert.deepEqual(await remediateCesRecord(m.io,key,action),{status:'text-review-required'});assert.equal(m.attempts,0);
 }
});
test('CES remediation: wrong key, action, malformed wrapper fail closed',async()=>{
 const m=mock();await assert.rejects(remediateCesRecord(m.io,'foreign',action),/INVALID_TARGET/);
 await assert.rejects(remediateCesRecord(m.io,key,{...action,status:'active'}),/INVALID_TARGET/);
 m.current.revision='0';await assert.rejects(remediateCesRecord(m.io,key,action),/INVALID_WRAPPER/);
 assert.equal(m.attempts,0);
});
test('CES remediation: absent record or legacy-only record never creates data',async()=>{
 const io={readCes:async()=>null,readLegacy:async()=>null,replaceCes:async()=>{throw Error('unexpected')}};
 assert.deepEqual(await remediateCesRecord(io,key,action),{status:'record-absent'});
 const r=make();r.events.forEach(e=>e.actor=B);r.requirements.forEach(q=>q.versions.forEach(v=>v.actor=B));r.approvals.forEach(a=>a.actor=B);
 assert.deepEqual(await remediateCesRecord({...io,readLegacy:async()=>r},key,action),{status:'legacy-only-review-required'});
});
