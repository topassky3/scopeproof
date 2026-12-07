import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createOfflineMinimalIO,createOfflineMinimalReviewStore,OFFLINE_MINIMAL_SCHEMA } from '../src/privacy/minimal-managed-writes.js';
import { CONTROL_KEY,createManagedWrites } from '../src/privacy/managed-writes.js';
import { createAuthorizedCommand } from '../src/privacy/authorized-command.js';
import { blankReview,applyCommand } from '../src/domain.js';
import { applyMinimalCommand } from '../src/privacy/minimal-operation.js';
const JOB='scopeproof-privacy-job',REVIEW='scopeproof-review';
const issue=(i=1)=>({id:String(i),key:'QA-'+i,projectId:'42',projectKey:'QA',summary:'Synthetic review'});
const cmd=(n,title='Synthetic requirement')=>({type:'addRequirement',expectedRevision:n,title});
const wrap=r=>({projectId:r.projectId,issueKey:r.issueKey,revision:String(r.revision),token:randomUUID(),review:r});
const fresh=(i=1,title='Synthetic requirement')=>wrap(applyMinimalCommand(blankReview(issue(i)),cmd(0,title)));
function fixture(installation='synthetic:a'){
 const scope={installation,projectId:'42',projectKey:'QA'};
 const stores={[JOB]:new Map(),[REVIEW]:new Map()},legacy=new Map();
 const control=()=>stores[JOB].get(CONTROL_KEY);
 stores[JOB].set(CONTROL_KEY,{revision:'0',token:randomUUID(),payload:{schema:OFFLINE_MINIMAL_SCHEMA,phase:'open',scope:structuredClone(scope),keys:[]}});
 let before,mode='normal',transactions=0,reads=0,allowed=true;
 class Filter{constructor(){this.conditions=[];}and(k,v){this.conditions.push([k,v]);return this;}}
 const FilterConditions={equalTo:v=>({eq:v}),notExists:()=>({missing:true})};
 const kvs={entity(n){return {async get(k){reads++;return structuredClone(stores[n].get(k));}};},
   async get(k){reads++;return structuredClone(legacy.get(k));},
   transact(){const ops=[];const tx={set(k,v,o){ops.push({k,v,o});return tx;},check(k,o){ops.push({k,o});return tx;},async execute(){
     transactions++;if(before){const f=before;before=undefined;await f();}
     if(mode==='before')throw Error('synthetic network detail');
     for(const {k,o} of ops){const old=stores[o.entityName].get(k);if(!o.conditions.conditions.every(([field,p])=>p.missing?old?.[field]===undefined:old?.[field]===p.eq))throw Error('condition');}
     for(const {k,v,o} of ops)if(v!==undefined)stores[o.entityName].set(k,structuredClone(v));
     if(mode==='after')throw Error('synthetic network detail');
   }};return tx;}
 };
 const deps={kvs,Filter,FilterConditions,scope,offline:true,authorize:async()=>allowed};
 const io=createOfflineMinimalIO(deps),store=createOfflineMinimalReviewStore(deps);
 return {deps,io,store,stores,legacy,control,reads:()=>reads,transactions:()=>transactions,
   intercept:f=>{before=f;},mode:v=>{mode=v;},allow:v=>{allowed=v;}};
}
const snapshot=f=>structuredClone({reviews:[...f.stores[REVIEW]],jobs:[...f.stores[JOB]],legacy:[...f.legacy]});
test('D35 C1C: explicit offline scope and gate, denied before reads',async()=>{
 const f=fixture();
 assert.throws(()=>createOfflineMinimalIO({...f.deps,offline:false}),/OFFLINE_REQUIRED/);
 assert.throws(()=>createOfflineMinimalIO({...f.deps,scope:{...f.deps.scope,installation:'real'}}),/OFFLINE_REQUIRED/);
 f.allow(false);await assert.rejects(()=>f.store.getReview(issue()),/AUTHORITY/);assert.equal(f.reads(),0);
});
test('D35 C1C: original store roundtrip and actual registry membership',async()=>{
 const f=fixture();await f.store.command(issue(),cmd(0),'synthetic:user-a');
 await f.store.command(issue(),cmd(1,'Second requirement'),'synthetic:user-b');
 const reopened=createOfflineMinimalReviewStore(f.deps);
 const out=await reopened.getReview(issue());assert.equal(out.review.revision,2);
 assert.deepEqual(f.control().payload.keys,['review:1']);assert.equal(f.control().revision,'1');
 assert.equal(f.transactions(),2);assert.ok(!JSON.stringify(snapshot(f)).includes('synthetic:user-'));
});
test('D35 C1C: upstream authorization precedes all storage',async()=>{
 const f=fixture();let edit=false;
 const handler=createAuthorizedCommand({jiraIssue:async()=>issue(),hasEditPermission:async()=>edit,store:f.store});
 const call=context=>handler({payload:{issueKey:'QA-1',command:cmd(0)},context});
 await assert.rejects(()=>call({}),/AUTH_REQUIRED/);
 await assert.rejects(()=>call({accountId:'synthetic:user'}),/EDIT_PERMISSION_REQUIRED/);
 assert.equal(f.reads(),0);edit=true;await call({accountId:'synthetic:user'});assert.equal(f.transactions(),1);
});
test('D35 C1C: named registry and missing registry remain incompatible',async()=>{
 const f=fixture();f.control().payload={schema:1,phase:'open',keys:[]};
 await assert.rejects(()=>f.store.command(issue(),cmd(0),'synthetic:user'),/CONTROL_INVALID/);
 f.stores[JOB].delete(CONTROL_KEY);await assert.rejects(()=>f.store.getReview(issue()),/CONTROL_INVALID/);
 assert.equal(f.transactions(),0);
 const g=fixture();await assert.rejects(()=>createManagedWrites(g.deps).read(),/PRIVACY_CONTROL_INVALID/);
});
test('D35 C1C: legacy, shadow, unregistered and missing listed review held',async()=>{
 const f=fixture();f.legacy.set('review:1',{});let before=snapshot(f);
 await assert.rejects(()=>f.store.getReview(issue()),/LEGACY_PRESENT/);assert.deepEqual(snapshot(f),before);
 f.legacy.clear();f.stores[REVIEW].set('review:1',fresh());before=snapshot(f);
 await assert.rejects(()=>f.store.getReview(issue()),/MEMBERSHIP/);assert.deepEqual(snapshot(f),before);
 f.control().payload.keys=['review:1'];f.legacy.set('review:1',{});before=snapshot(f);
 await assert.rejects(()=>f.store.getReview(issue()),/LEGACY_PRESENT/);assert.deepEqual(snapshot(f),before);
 f.legacy.clear();f.stores[REVIEW].clear();await assert.rejects(()=>f.store.getReview(issue()),/MEMBERSHIP/);
 assert.equal(f.transactions(),0);
});
test('D35 C1C: registered named history is never admitted',async()=>{
 const f=fixture();f.control().payload.keys=['review:1'];
 f.stores[REVIEW].set('review:1',wrap(applyCommand(blankReview(issue()),cmd(0),'synthetic:person')));
 const before=snapshot(f);await assert.rejects(()=>f.store.getReview(issue()),/MINIMAL_ADMISSION_RECORD_INVALID/);
 assert.deepEqual(snapshot(f),before);assert.equal(f.transactions(),0);
});
test('D35 C1C: scope is bound to registry and isolated store',async()=>{
 const a=fixture('synthetic:a'),b=fixture('synthetic:b');const before=snapshot(b);
 await a.store.command(issue(),cmd(0),'synthetic:user');assert.deepEqual(snapshot(b),before);
 const wrong=createOfflineMinimalIO({...a.deps,scope:b.deps.scope});
 await assert.rejects(()=>wrong.get('review:1'),/CONTROL_INVALID/);
 assert.throws(()=>a.store.getReview({...issue(),projectId:'43'}),/SCOPE/);
 assert.equal(a.stores[REVIEW].size,1);
});
test('D35 C1C: one winner on concurrent creation and update',async()=>{
 const f=fixture();
 for(const rev of [0,1]){
  const results=await Promise.allSettled([f.store.command(issue(),cmd(rev,'First requirement'),'synthetic:a'),f.store.command(issue(),cmd(rev,'Second requirement'),'synthetic:b')]);
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
 }
 assert.deepEqual(f.control().payload.keys,['review:1']);assert.equal(f.stores[REVIEW].get('review:1').revision,'2');
});
test('D35 C1C: actual registry count limits new creation',async()=>{
 const f=fixture();for(let i=1;i<=20;i++)await f.store.command(issue(i),cmd(0),'synthetic:user');
 const before=snapshot(f);await assert.rejects(()=>f.io.createIfAbsent('review:21',fresh(21)),/MINIMAL_ADMISSION_BUDGET/);
 assert.deepEqual(snapshot(f),before);assert.equal(f.transactions(),20);
});
test('D35 C1C: valid but rewritten history refused',async()=>{
 const f=fixture();await f.store.command(issue(),cmd(0),'synthetic:user');
 const old=f.stores[REVIEW].get('review:1'),other=fresh(1,'Rewritten requirement');
 const replacement=wrap(applyMinimalCommand(other.review,cmd(1)));
 const before=snapshot(f);await assert.rejects(()=>f.io.replaceIfRevision('review:1','1',replacement,old.token),/HISTORY_CONFLICT/);
 assert.deepEqual(snapshot(f),before);assert.equal(f.transactions(),1);
});
test('D35 C1C: maintenance epoch change fences prepared create and update',async()=>{
 for(const rev of [0,1]){
  const f=fixture();if(rev)await f.store.command(issue(),cmd(0),'synthetic:user');
  const before=structuredClone([...f.stores[REVIEW]]);
  f.intercept(()=>{f.control().revision=String(Number(f.control().revision)+1);f.control().token=randomUUID();f.control().payload.phase='maintenance';});
  await assert.rejects(()=>f.store.command(issue(),cmd(rev),'synthetic:user'),/COMMIT_OUTCOME_UNKNOWN/);
  assert.deepEqual([...f.stores[REVIEW]],before);assert.equal(f.control().payload.phase,'maintenance');
 }
});
test('D35 C1C: same-revision token change fences update',async()=>{
 const f=fixture();await f.store.command(issue(),cmd(0),'synthetic:user');
 f.intercept(()=>{f.stores[REVIEW].get('review:1').token=randomUUID();});
 await assert.rejects(()=>f.store.command(issue(),cmd(1),'synthetic:user'),/COMMIT_OUTCOME_UNKNOWN/);
 assert.equal(f.stores[REVIEW].get('review:1').revision,'1');
});
test('D35 C1C: response loss verifies exact receipt and no blind retry',async()=>{
 const f=fixture();f.mode('after');const out=await f.store.command(issue(),cmd(0),'synthetic:user');
 assert.equal(out.review.revision,1);assert.equal(f.transactions(),1);
 assert.deepEqual(f.control().payload.keys,['review:1']);f.mode('before');
 await assert.rejects(()=>f.store.command(issue(),cmd(1),'synthetic:user'),/COMMIT_OUTCOME_UNKNOWN/);
 assert.equal(f.transactions(),2);assert.equal(f.stores[REVIEW].get('review:1').revision,'1');
});
test('D35 C1C: withdrawn authority before commit prevents transaction',async()=>{
 const f=fixture();const io=createOfflineMinimalIO({...f.deps,authorize:async stage=>stage!=='commit'});
 const before=snapshot(f);await assert.rejects(()=>io.createIfAbsent('review:1',fresh()),/AUTHORITY/);
 assert.equal(f.transactions(),0);assert.deepEqual(snapshot(f),before);
});
