import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createOfflineMinimalIO,createOfflineMinimalReviewStore,OFFLINE_MINIMAL_SCHEMA } from '../src/privacy/minimal-managed-writes.js';
import { CONTROL_KEY,createManagedWrites } from '../src/privacy/managed-writes.js';
import { createAuthorizedCommand } from '../src/privacy/authorized-command.js';
import { blankReview,applyCommand,summarize } from '../src/domain.js';
import { planRevalidation } from '../src/revalidation-planner.js';
import { buildReviewIntelligence } from '../src/shared/review-intelligence.js';
import { buildReportDiagnostic,buildJsonReport } from '../src/features/reports/report-intelligence.js';
import { buildPdfDefinition } from '../src/features/reports/pdf-report.mjs';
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

const at='2026-12-07T00:00:00.000Z';
const listRequest={context:{accountId:'synthetic:reader'},projectKey:'QA'};
const listStore=(f,lookupIssue,authorizeProject=async()=>({id:'42',key:'QA'}))=>
 createOfflineMinimalReviewStore({...f.deps,lookupIssue,authorizeProject});
const report=r=>buildReportDiagnostic(buildReviewIntelligence(r));
const json=r=>buildJsonReport(r,summarize(r),report(r),at,'minimized');
const pdfText=r=>buildPdfDefinition(r,summarize(r),at,report(r)).content.flatMap(row=>(row.stack??[row]).map(node=>node.text)).join('\n');

test('D35 C1D: full nominal/minimal mathematical and minimized JSON parity after each transition',async()=>{
 const f=fixture();let named=blankReview(issue()),minimal=named;
 const steps=[...Array.from({length:3},(_,i)=>({type:'addRequirement',title:'Requirement '+(i+1)})),
  ...Array.from({length:3},(_,i)=>({type:'addEvidence',requirementId:'RQ-0'+(i+1),title:'Passing test '+(i+1),result:'passed'})),
  {type:'approve',note:'Initial approval'},{type:'publishVersion',requirementId:'RQ-01',title:'Updated first requirement'},
  {type:'addEvidence',requirementId:'RQ-01',title:'Replacement test',result:'passed'},{type:'approve',note:'Explicit reapproval'},
  {type:'reject',note:'Human review required'},{type:'approve',note:'Explicit final approval'}];
 for(const step of steps){
  const c={...step,expectedRevision:named.revision};
  // Use distinct simulated acting identities even when wall-clock times coincide.
  named=applyCommand(named,c,'synthetic:nominal:'+named.revision);
  const out=await createOfflineMinimalReviewStore(f.deps).command(issue(),c,'synthetic:minimal:'+c.expectedRevision);
  minimal=(await createOfflineMinimalReviewStore(f.deps).getReview(issue())).review;
  assert.deepEqual(out.review,minimal);assert.deepEqual(json(minimal),json(named));
  assert.deepEqual(planRevalidation(minimal),planRevalidation(named));
  if(minimal.revision===8){
    assert.equal(out.derived.covered,2);assert.equal(out.derived.mandatory,3);
    assert.equal(out.derived.status,'revalidation');
    assert.equal(planRevalidation(minimal).minimumActions,2);
    assert.equal(planRevalidation(minimal).retainedEvidence.length,2);
    for(const r of [minimal,named]){
      const text=pdfText(r);for(const s of ['Minimum operations: 2','Full revalidation: 4 | Minimal recovery: 2 | Avoided operations: 2','1. Obtain current passing evidence for RQ-01 v2','2. Request explicit approval'])assert.ok(text.includes(s),s);
    }
  }
  if(minimal.revision===9){assert.equal(out.derived.covered,3);assert.equal(out.derived.status,'revalidation');assert.equal(planRevalidation(minimal).minimumActions,1);}
  if([7,10,12].includes(minimal.revision))assert.equal(out.derived.status,'approved');
 }
 assert.equal(f.transactions(),12);
 assert.ok(!JSON.stringify(snapshot(f)).includes('synthetic:minimal:'));
 assert.ok(!JSON.stringify(json(minimal)).includes('operation/'));
});
test('D35 C1D: concurrent distinct creates preserve registry, explicit reload then retry only missing issue',async()=>{
 const f=fixture();
 const results=await Promise.allSettled([1,2].map(i=>f.store.command(issue(i),cmd(0),'synthetic:user')));
 assert.ok(results.some(r=>r.status==='fulfilled'));
 assert.deepEqual(f.control().payload.keys,[...f.stores[REVIEW].keys()].sort());
 for(const i of [1,2]){
   const current=await f.store.getReview(issue(i));
   if(current.review.revision===0)await f.store.command(issue(i),cmd(0),'synthetic:user');
 }
 assert.deepEqual(f.control().payload.keys,['review:1','review:2']);
 const updates=await Promise.all([1,2].map(i=>f.store.command(issue(i),cmd(1,'Second requirement'),'synthetic:user')));
 assert.ok(updates.every(r=>r.review.revision===2));
});
test('D35 C1D: project and per-issue authorization filter listing before stored read',async()=>{
 const f=fixture();for(const i of [1,2])await f.store.command(issue(i),cmd(0),'synthetic:user');
 // A deliberately unreadable denied row demonstrates no access to its contents.
 f.stores[REVIEW].set('review:2',{private:'sentinel'});
 const before=snapshot(f),store=listStore(f,async(_ctx,id)=>id==='1'?issue(1):null);
 const rows=await store.listReviews(listRequest);
 assert.equal(rows.length,1);assert.equal(rows[0].issueKey,'QA-1');assert.ok(!JSON.stringify(rows).includes('sentinel'));
 assert.deepEqual(snapshot(f),before);
});
test('D35 C1D: denied project and missing actor never access storage',async()=>{
 const f=fixture(),store=listStore(f,async()=>{throw Error('unexpected lookup');},async()=>null);
 await assert.rejects(()=>store.listReviews({...listRequest,context:{}}),/LIST_AUTHORITY/);
 await assert.rejects(()=>store.listReviews(listRequest),/LIST_AUTHORITY/);
 assert.equal(f.reads(),0);assert.equal(f.transactions(),0);
});
test('D35 C1D: foreign lookup and corrupt accessible record hold entire listing',async()=>{
 const f=fixture();await f.store.command(issue(),cmd(0),'synthetic:user');
 const wrong=listStore(f,async()=>issue(2));
 await assert.rejects(()=>wrong.listReviews(listRequest),/SCOPE/);
 f.stores[REVIEW].set('review:1',{private:'sentinel'});
 const store=listStore(f,async()=>issue());
 await assert.rejects(()=>store.listReviews(listRequest),/MINIMAL_ADMISSION_RECORD_INVALID/);
});
test('D35 C1D: issue revocation during listing suppresses row',async()=>{
 const f=fixture();await f.store.command(issue(),cmd(0),'synthetic:user');let calls=0;
 const store=listStore(f,async()=>++calls===1?issue():null);
 assert.deepEqual(await store.listReviews(listRequest),[]);assert.equal(calls,2);
});
test('D35 C1D: project revocation and registry epoch changes block list results',async()=>{
 const f=fixture();await f.store.command(issue(),cmd(0),'synthetic:user');
 let calls=0;
 const denied=listStore(f,async()=>issue(),async()=>++calls===1?{id:'42',key:'QA'}:null);
 await assert.rejects(()=>denied.listReviews(listRequest),/LIST_AUTHORITY/);
 const changed=listStore(f,async()=>{f.control().token=randomUUID();return issue();});
 await assert.rejects(()=>changed.listReviews(listRequest),/CONTROL_CHANGED/);
});
test('D35 C1D: lookup errors sanitized and no implicit write',async()=>{
 const f=fixture();await f.store.command(issue(),cmd(0),'synthetic:user');const before=snapshot(f);
 const store=listStore(f,async()=>{throw Error('private synthetic transport detail');});
 await assert.rejects(()=>store.listReviews(listRequest),{message:'MINIMAL_TX_READ_FAILED'});
 assert.deepEqual(snapshot(f),before);
});
