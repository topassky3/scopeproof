import test from 'node:test';
import assert from 'node:assert/strict';
import {runManagedFixture,MANAGED_FIXTURE_PREFIX} from '../src/privacy/managed-fixture.js';
import {MANAGED_FIXTURE_JOB} from '../src/privacy/forge-journal.js';
import {createManagedWrites,CONTROL_KEY} from '../src/privacy/managed-writes.js';
import {createCesAdapter} from '../src/ces-adapter.js';
import {createReviewStore} from '../src/review-store.js';
const REVIEW='scopeproof-review',JOB='scopeproof-privacy-job';
const issue=i=>({id:String(i),key:'QA-'+i,summary:'Synthetic',projectId:'42',projectKey:'QA'});
const cmd=r=>({type:'addRequirement',expectedRevision:r,title:'Synthetic'});
function mock(){
 const stores={[REVIEW]:new Map(),[JOB]:new Map()},legacy=new Map();
 let before,lose=false;
 class Filter{constructor(){this.conditions=[]}and(k,v){this.conditions.push([k,v]);return this}}
 const FilterConditions={equalTo:v=>({eq:v}),notExists:()=>({missing:true})};
 const kvs={entity(n){const s=stores[n];return {async get(k){return structuredClone(s.get(k));},async set(k,v,o){if(o?.keyPolicy==='FAIL_IF_EXISTS'&&s.has(k))throw Error('exists');s.set(k,structuredClone(v));},async delete(k){s.delete(k);}};},async get(k){return structuredClone(legacy.get(k));},
 transact(){const ops=[];const b={set(k,v,o){ops.push({k,v,o});return b;},check(k,o){ops.push({k,o});return b;},async execute(){
  if(before){const f=before;before=null;await f();}
  for(const {k,o} of ops){const cur=stores[o.entityName].get(k);if(!o.conditions.conditions.every(([key,p])=>p.missing?cur?.[key]===undefined:cur?.[key]===p.eq))throw Error('condition');}
  for(const {k,v,o} of ops)if(v!==undefined)stores[o.entityName].set(k,structuredClone(v));
  if(lose){lose=false;throw Error('response lost');}
 }};return b;}};
 const deps={kvs,Filter,FilterConditions};
 const control=createManagedWrites(deps),store=createReviewStore(createCesAdapter({...deps,managed:true}));
 return {stores,legacy,control,store,deps,intercept:f=>{before=f;},lose:()=>{lose=true;}};
}
const setup=async()=>{const m=mock();await m.control.initialize([],async()=>true);return m;};
test('Managed: missing registry and uncertified initialization fail closed',async()=>{
 const m=mock();await assert.rejects(m.control.initialize([],async()=>false),/CUTOVER_REQUIRED/);
 await assert.rejects(m.store.command(issue(1),cmd(0),'synthetic:a'),/COMMIT_OUTCOME_UNKNOWN/);
 assert.equal(m.stores[REVIEW].size,0);assert.equal(m.stores[JOB].size,0);
});
test('Managed: actual review store atomically registers new reviews and updates using token',async()=>{
 const m=await setup();await m.store.command(issue(1),cmd(0),'synthetic:a');await m.store.command(issue(1),cmd(1),'synthetic:b');
 assert.deepEqual((await m.control.read()).payload.keys,['review:1']);assert.equal(m.stores[REVIEW].get('review:1').revision,'2');
});
test('Managed: failed create condition cannot leave ghost registry entry',async()=>{
 const m=await setup();const oldStore=createReviewStore(createCesAdapter(m.deps));
 await oldStore.command(issue(2),cmd(0),'synthetic:a');
 const value=structuredClone(m.stores[REVIEW].get('review:2'));
 await assert.rejects(m.control.createIfAbsent('review:2',value),/condition/);
 assert.deepEqual((await m.control.read()).payload.keys,[]);
});
test('Managed: exact receipt after lost response retains both atomic writes',async()=>{
 const m=await setup();m.lose();await m.store.command(issue(1),cmd(0),'synthetic:a');
 assert.deepEqual((await m.control.read()).payload.keys,['review:1']);assert.equal(m.stores[REVIEW].size,1);
});
test('Managed: maintenance fences a writer whose transaction was already prepared',async()=>{
 const m=await setup();await m.store.command(issue(1),cmd(0),'synthetic:a');
 let owner;m.intercept(async()=>{owner=await m.control.beginMaintenance();});
 await assert.rejects(m.store.command(issue(1),cmd(1),'synthetic:b'),/COMMIT_OUTCOME_UNKNOWN/);
 assert.equal(m.stores[REVIEW].get('review:1').revision,'1');
 await assert.rejects(m.store.command(issue(2),cmd(0),'synthetic:b'),/COMMIT_OUTCOME_UNKNOWN/);
 const x=await m.control.inventory(owner);assert.deepEqual(x.accounts.map(a=>a.accountId),['synthetic:a']);assert.equal(x.complete,undefined);
 await assert.rejects(m.control.endMaintenance(owner,async()=>false),/UNVERIFIED/);
 await m.control.endMaintenance(owner,async()=>true);await m.store.command(issue(1),cmd(1),'synthetic:b');
 assert.equal(m.stores[REVIEW].get('review:1').revision,'2');assert.equal(await m.control.assertOwner(owner),false);
});
test('Managed: concurrent creations do not lose registry entries',async()=>{
 const m=await setup();const r=await Promise.allSettled([m.store.command(issue(1),cmd(0),'synthetic:a'),m.store.command(issue(2),cmd(0),'synthetic:b')]);
 assert.ok(r.some(x=>x.status==='fulfilled'));assert.deepEqual((await m.control.read()).payload.keys,[...m.stores[REVIEW].keys()].sort());
 for(let i=1;i<=2;i++)if(!m.stores[REVIEW].has('review:'+i))await m.store.command(issue(i),cmd(0),'synthetic:b');
 assert.deepEqual((await m.control.read()).payload.keys,['review:1','review:2']);
});
test('Managed: same revision changed token rejects stale write',async()=>{
 const m=await setup();await m.store.command(issue(1),cmd(0),'synthetic:a');
 m.intercept(async()=>{m.stores[REVIEW].get('review:1').token='different-token';});
 await assert.rejects(m.store.command(issue(1),cmd(1),'synthetic:b'),/COMMIT_OUTCOME_UNKNOWN/);
 assert.equal(m.stores[REVIEW].get('review:1').revision,'1');
});
test('Managed: legacy and unregistered existing reviews refuse mutations; no deletion',async()=>{
 const m=await setup(),oldStore=createReviewStore(createCesAdapter(m.deps));
 await oldStore.command(issue(2),cmd(0),'synthetic:a');
 await assert.rejects(m.store.command(issue(2),cmd(1),'synthetic:b'),/COMMIT_OUTCOME_UNKNOWN/);
 m.legacy.set('review:3',structuredClone(m.stores[REVIEW].get('review:2').review));
 m.legacy.get('review:3').issueId='3';m.legacy.get('review:3').issueKey='QA-3';
 await assert.rejects(m.store.command(issue(3),cmd(1),'synthetic:b'));
 assert.equal(m.legacy.size,1);assert.deepEqual((await m.control.read()).payload.keys,[]);
});
test('Managed: inventory refuses missing or legacy registered data and stale owner',async()=>{
 const m=await setup();await m.store.command(issue(1),cmd(0),'synthetic:a');const owner=await m.control.beginMaintenance();
 m.legacy.set('review:1',{});await assert.rejects(m.control.inventory(owner),/LEGACY_PRESENT/);m.legacy.clear();
 await m.control.endMaintenance(owner,async()=>true);await assert.rejects(m.control.inventory(owner),/MAINTENANCE_OWNER/);
 const current=await m.control.beginMaintenance();m.stores[REVIEW].clear();await assert.rejects(m.control.inventory(current),/REVIEW_INVALID/);
});
test('Managed: reinitialization cannot overwrite existing control',async()=>{
 const m=await setup();await m.store.command(issue(1),cmd(0),'synthetic:a');
 await assert.rejects(m.control.initialize([],async()=>true),/ALREADY_EXISTS/);
 assert.deepEqual((await m.control.read()).payload.keys,['review:1']);
});

const fixtureId='00000000-0000-0000-0000-000000000001';
const fixtureContext={environmentType:'DEVELOPMENT',installationAri:{installationId:fixtureId,toString:()=> 'ari:cloud:ecosystem::installation/'+fixtureId}};
const fixtureEnv={SCOPEPROOF_PRIVACY_MODE:'fixture-managed',SCOPEPROOF_PRIVACY_FIXTURE_INSTALLATION:fixtureId};
test('Managed Cloud fixture: executes production adapter through scoped keys and retains only receipt',async()=>{
 const m=mock(),stages=[];
 const realControl={sentinel:'real control'},realReview={sentinel:'real review'};
 m.stores[JOB].set(CONTROL_KEY,realControl);m.stores[REVIEW].set('review:900000003',realReview);
 const r=await runManagedFixture(m.deps,fixtureContext,fixtureEnv,s=>stages.push(s));
 assert.deepEqual(r,{status:'complete',registered:2,atomicCreate:true,rollback:true,maintenanceFence:true,tokenFence:true,reopened:true,cleaned:true});
 assert.deepEqual([...m.stores[REVIEW].entries()],[['review:900000003',realReview]]);
 assert.deepEqual([...m.stores[JOB].keys()],[CONTROL_KEY,MANAGED_FIXTURE_JOB]);
 assert.deepEqual(m.stores[JOB].get(CONTROL_KEY),realControl);
 assert.equal(stages.length,7);
 const second=[];assert.deepEqual(await runManagedFixture(m.deps,fixtureContext,fixtureEnv,s=>second.push(s)),r);assert.deepEqual(second,[]);
});
test('Managed Cloud fixture: guard prevents access when disabled or wrong installation',async()=>{
 const m=mock();for(const [c,e] of [[fixtureContext,{...fixtureEnv,SCOPEPROOF_PRIVACY_MODE:'disabled'}],[{...fixtureContext,environmentType:'PRODUCTION'},fixtureEnv],[fixtureContext,{...fixtureEnv,SCOPEPROOF_PRIVACY_FIXTURE_INSTALLATION:'wrong'}]]){
  assert.deepEqual(await runManagedFixture(m.deps,c,e),{status:'disabled'});
 }assert.equal(m.stores[JOB].size,0);assert.equal(m.stores[REVIEW].size,0);
});
test('Managed Cloud fixture: occupied synthetic key is retained, no reseed',async()=>{
 const m=mock(),k=MANAGED_FIXTURE_PREFIX+'review:900000004';
 m.stores[REVIEW].set(k,{sentinel:true});
 await assert.rejects(runManagedFixture(m.deps,fixtureContext,fixtureEnv),/OCCUPIED/);
 assert.deepEqual(m.stores[REVIEW].get(k),{sentinel:true});
 assert.deepEqual(await runManagedFixture(m.deps,fixtureContext,fixtureEnv),{status:'held'});
});
