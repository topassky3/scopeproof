import test from 'node:test';
import assert from 'node:assert/strict';
import {runManagedFixture,MANAGED_FIXTURE_PREFIX} from '../src/privacy/managed-fixture.js';
import {MANAGED_FIXTURE_JOB} from '../src/privacy/forge-journal.js';
import {runOperationalCycle} from '../src/privacy/operational-cycle.js';
import {recoverVerifiedRemediation} from '../src/privacy/verified-recovery.js';
import {createCesRemediationAdapter,remediateCesRecord} from '../src/privacy/ces-remediation.js';
import {createPublicReportTransport} from '../src/privacy/public-report-transport.js';
import {SCHEDULE_JOB_KEY} from '../src/privacy/forge-journal.js';
import {createManagedWrites,CONTROL_KEY} from '../src/privacy/managed-writes.js';
import {createCesAdapter} from '../src/ces-adapter.js';
import {createReviewStore} from '../src/review-store.js';
import {runHistoricalRights,createHistoricalRightsAdapter} from '../src/privacy/historical-rights.js';
import {summarize} from '../src/domain.js';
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

const OPERATIONAL_TEST_TIME=Date.parse('2030-01-01T00:00:00.000Z');
const operationalClock=()=>OPERATIONAL_TEST_TIME;
const operationalOpts=report=>({authorize:async()=>true,verifyOtherCopies:async()=>true,report,clock:operationalClock});
const cycleMs=7*24*60*60*1000;
test('Operational: missing or rejected authority makes no writes or reports',async()=>{
 const m=await setup();const old=await m.control.read();let calls=0;
 const opts=operationalOpts(async()=>{calls++;});
 assert.equal((await runOperationalCycle(m.deps)).status,'blocked');
 assert.equal((await runOperationalCycle(m.deps,{...opts,authorize:async()=>false})).status,'blocked');
 assert.deepEqual(await m.control.read(),old);assert.equal(calls,0);assert.equal(m.stores[JOB].has(SCHEDULE_JOB_KEY),false);
});
test('Operational: managed registry, one report, fenced erasure and verified reopen',async()=>{
 const m=await setup();await m.store.command(issue(1),cmd(0),'synthetic:a');await m.store.command(issue(2),cmd(0),'synthetic:b');
 let calls=0;
 const opts=operationalOpts(async batch=>{calls++;assert.deepEqual(batch.map(a=>a.accountId),['synthetic:a','synthetic:b']);assert.equal((await m.control.read()).payload.phase,'maintenance');return {kind:'success',cycleMs,actions:[{accountId:'synthetic:a',status:'closed'}]};});
 assert.deepEqual(await runOperationalCycle(m.deps,opts),{status:'complete',accounts:2,reported:2,remediated:1});
 assert.equal((await m.control.read()).payload.phase,'open');
 assert.ok(!JSON.stringify(m.stores[REVIEW].get('review:1')).includes('synthetic:a'));
 assert.ok(JSON.stringify(m.stores[REVIEW].get('review:2')).includes('synthetic:b'));
 assert.ok(!JSON.stringify(m.stores[JOB].get(SCHEDULE_JOB_KEY)).includes('synthetic:a'));
 assert.deepEqual(await runOperationalCycle(m.deps,opts),{status:'complete',accounts:1,reported:0,remediated:0});assert.equal(calls,1);
});
test('Operational: missing transport cycle metadata holds maintenance and never retries',async()=>{
 const m=await setup();await m.store.command(issue(1),cmd(0),'synthetic:a');let calls=0;
 const opts=operationalOpts(async()=>{calls++;return {kind:'success',actions:[]};});
 assert.equal((await runOperationalCycle(m.deps,opts)).status,'held');
 assert.equal((await m.control.read()).payload.phase,'maintenance');
 assert.equal((await runOperationalCycle(m.deps,opts)).status,'held');assert.equal(calls,1);
 assert.equal(m.stores[JOB].get(SCHEDULE_JOB_KEY).payload.phase,'cycle-held');
 assert.equal(m.stores[JOB].get(SCHEDULE_JOB_KEY).payload.reportHold,'cycle-unverified');
});
test('Operational: other-copy proof failure retains action and forbids reopening',async()=>{
 const m=await setup();await m.store.command(issue(1),cmd(0),'synthetic:a');
 const opts=operationalOpts(async()=>({kind:'success',cycleMs,actions:[{accountId:'synthetic:a',status:'updated'}]}));
 assert.equal((await runOperationalCycle(m.deps,{...opts,verifyOtherCopies:async()=>false})).status,'held');
 assert.equal((await m.control.read()).payload.phase,'maintenance');
 assert.ok(JSON.stringify(m.stores[REVIEW].get('review:1')).includes('synthetic:a'));
 assert.equal(m.stores[JOB].get(SCHEDULE_JOB_KEY).payload.phase,'remediating');
});
test('Operational: lost maintenance epoch at actual remediation transaction blocks stale write',async()=>{
 const m=await setup();await m.store.command(issue(1),cmd(0),'synthetic:a');let intercepted=false;
 const opts=operationalOpts(async()=>({kind:'success',cycleMs,actions:[{accountId:'synthetic:a',status:'closed'}]}));
 const result=await runOperationalCycle(m.deps,{...opts,authorize:async stage=>{
  if(stage==='remediate-record'&&!intercepted){intercepted=true;m.intercept(async()=>{
   const r=m.stores[JOB].get(CONTROL_KEY);r.token='different-maintenance-owner';
  });}return true;
 }});
 assert.equal(result.status,'held');assert.equal(intercepted,true);
 assert.ok(JSON.stringify(m.stores[REVIEW].get('review:1')).includes('synthetic:a'));
 assert.equal(m.stores[JOB].get(SCHEDULE_JOB_KEY).payload.phase,'remediating');
});

test('Operational: real candidate transport with unknown cycle persists action, erases synthetic actor and holds maintenance',async()=>{
 const m=await setup();await m.store.command(issue(1),cmd(0),'synthetic:a');await m.store.command(issue(2),cmd(0),'synthetic:b');
 let calls=0;
 const report=createPublicReportTransport({request:async batch=>{
  calls++;assert.deepEqual(batch.map(a=>a.accountId),['synthetic:a','synthetic:b']);
  return {status:200,headers:{get:()=>null},json:async()=>({accounts:[{accountId:'synthetic:a',status:'closed'}]})};
 }});
 const opts=operationalOpts(report);
 assert.equal((await runOperationalCycle(m.deps,opts)).status,'held');
 const state=m.stores[JOB].get(SCHEDULE_JOB_KEY).payload;
 assert.equal(state.phase,'cycle-held');assert.equal(state.reportHold,'cycle-unverified');assert.deepEqual(state.actions,[]);
 assert.ok(!JSON.stringify(state).includes('synthetic:a'));
 assert.ok(!JSON.stringify(m.stores[REVIEW].get('review:1')).includes('synthetic:a'));
 assert.ok(JSON.stringify(m.stores[REVIEW].get('review:2')).includes('synthetic:b'));
 assert.equal((await m.control.read()).payload.phase,'maintenance');
 assert.equal((await runOperationalCycle(m.deps,opts)).status,'held');assert.equal(calls,1);
});

async function interruptedRecovery({unknownCycle=false,second=false}={}){
 const m=await setup();await m.store.command(issue(1),cmd(0),'synthetic:a');await m.store.command(issue(2),cmd(0),'synthetic:b');
 const actions=[{accountId:'synthetic:a',status:'closed'},...(second?[{accountId:'synthetic:b',status:'updated'}]:[])];
 const opts=operationalOpts(async()=>({kind:'success',cycleMs:unknownCycle?null:cycleMs,actions}));
 assert.equal((await runOperationalCycle(m.deps,{...opts,verifyOtherCopies:async()=>false})).status,'held');
 assert.equal(m.stores[JOB].get(SCHEDULE_JOB_KEY).payload.phase,'remediating');
 return m;
}
const recoveryOpts={authorize:async()=>true,verifyOtherCopies:async()=>true,clock:operationalClock};
async function finishInterrupted(m){
 const owner=await m.control.read();
 const adapter=createCesRemediationAdapter(m.deps,owner);
 assert.equal((await remediateCesRecord(adapter,'review:1',{accountId:'synthetic:a',status:'closed'})).status,'structured-reference-removed');
}
test('Verified recovery: acknowledges only already erased action without changing review or reopening maintenance',async()=>{
 const m=await interruptedRecovery();await finishInterrupted(m);
 const before=structuredClone([...m.stores[REVIEW]]);
 assert.deepEqual(await recoverVerifiedRemediation(m.deps,recoveryOpts),{status:'acknowledged',phase:'idle'});
 assert.deepEqual([...m.stores[REVIEW]],before);assert.equal((await m.control.read()).payload.phase,'maintenance');
 assert.ok(!JSON.stringify(m.stores[JOB].get(SCHEDULE_JOB_KEY)).includes('synthetic:a'));
 assert.equal((await recoverVerifiedRemediation(m.deps,recoveryOpts)).status,'held');
});
test('Verified recovery: missing authority, denied quiescence or remaining actor cannot acknowledge',async()=>{
 const m=await interruptedRecovery();const before=structuredClone(m.stores[JOB].get(SCHEDULE_JOB_KEY));
 assert.equal((await recoverVerifiedRemediation(m.deps)).status,'blocked');
 const deniedStages=[];
 assert.equal((await recoverVerifiedRemediation(m.deps,{...recoveryOpts,authorize:async stage=>{deniedStages.push(stage);return false;}})).status,'held');
 assert.deepEqual(deniedStages,['recovery-quiescence-and-authority']);
 const presentStages=[];let otherCopyChecks=0;
 assert.equal((await recoverVerifiedRemediation(m.deps,{...recoveryOpts,authorize:async stage=>{presentStages.push(stage);return true;},verifyOtherCopies:async()=>{otherCopyChecks++;return true;}})).status,'held');
 assert.deepEqual(presentStages,['recovery-quiescence-and-authority','recovery-inventory-complete']);
 assert.equal(otherCopyChecks,0);
 assert.deepEqual(m.stores[JOB].get(SCHEDULE_JOB_KEY),before);
});
test('Verified recovery: other-copy proof failure keeps durable action after structured erase',async()=>{
 const m=await interruptedRecovery();await finishInterrupted(m);
 const before=structuredClone(m.stores[JOB].get(SCHEDULE_JOB_KEY));
 let checked=0;
 assert.equal((await recoverVerifiedRemediation(m.deps,{...recoveryOpts,verifyOtherCopies:async action=>{checked++;assert.deepEqual(action,{accountId:'synthetic:a',status:'closed'});return false;}})).status,'held');
 assert.equal(checked,1);
 assert.deepEqual(m.stores[JOB].get(SCHEDULE_JOB_KEY),before);
});
test('Verified recovery: known action acknowledgement retains remaining actions and unknown cycle hold',async()=>{
 const m=await interruptedRecovery({unknownCycle:true,second:true});await finishInterrupted(m);
 assert.deepEqual(await recoverVerifiedRemediation(m.deps,recoveryOpts),{status:'acknowledged',phase:'pending'});
 const state=m.stores[JOB].get(SCHEDULE_JOB_KEY).payload;
 assert.equal(state.reportHold,'cycle-unverified');assert.deepEqual(state.actions,[{accountId:'synthetic:b',status:'updated'}]);
 assert.equal((await m.control.read()).payload.phase,'maintenance');
});
test('Verified recovery: final unknown-cycle action leaves cycle-held not idle',async()=>{
 const m=await interruptedRecovery({unknownCycle:true});await finishInterrupted(m);
 assert.deepEqual(await recoverVerifiedRemediation(m.deps,recoveryOpts),{status:'acknowledged',phase:'cycle-held'});
 assert.equal(m.stores[JOB].get(SCHEDULE_JOB_KEY).payload.reportHold,'cycle-unverified');
});
test('Verified recovery: changed maintenance owner at actual journal transaction blocks acknowledgement',async()=>{
 const m=await interruptedRecovery();await finishInterrupted(m);
 const before=structuredClone(m.stores[JOB].get(SCHEDULE_JOB_KEY));
 let intercepted=false;
 const opts={...recoveryOpts,authorize:async stage=>{
  if(stage==='recovery-acknowledge')m.intercept(async()=>{intercepted=true;m.stores[JOB].get(CONTROL_KEY).token='other-owner';});
  return true;
 }};
 assert.equal((await recoverVerifiedRemediation(m.deps,opts)).status,'held');
 assert.equal(intercepted,true);
 assert.equal((await m.control.read()).token,'other-owner');
 assert.deepEqual(m.stores[JOB].get(SCHEDULE_JOB_KEY),before);
});
test('Verified recovery: concurrent confirmations admit only one acknowledgement',async()=>{
 const m=await interruptedRecovery();await finishInterrupted(m);
 const results=await Promise.all([recoverVerifiedRemediation(m.deps,recoveryOpts),recoverVerifiedRemediation(m.deps,recoveryOpts)]);
 assert.equal(results.filter(r=>r.status==='acknowledged').length,1);
 assert.equal(results.filter(r=>r.status==='held').length,1);
 assert.equal(m.stores[JOB].get(SCHEDULE_JOB_KEY).payload.phase,'idle');
});
test('Verified recovery: uncertain HTTP sending state never acknowledged',async()=>{
 const m=await setup();await m.store.command(issue(1),cmd(0),'synthetic:a');
 assert.equal((await runOperationalCycle(m.deps,operationalOpts(async()=>{throw Error('network');}))).status,'held');
 const before=structuredClone(m.stores[JOB].get(SCHEDULE_JOB_KEY));
 assert.equal(before.payload.phase,'sending');
 let checks=0;
 assert.equal((await recoverVerifiedRemediation(m.deps,{...recoveryOpts,authorize:async()=>{checks++;return true;}})).status,'held');
 assert.equal(checks,0);
 assert.deepEqual(m.stores[JOB].get(SCHEDULE_JOB_KEY),before);
});

test('Verified recovery: backward clock before or after absence verification cannot acknowledge',async()=>{
 const m=await interruptedRecovery();await finishInterrupted(m);
 const before=structuredClone(m.stores[JOB].get(SCHEDULE_JOB_KEY)),reviews=structuredClone([...m.stores[REVIEW]]);
 let checks=0;
 assert.equal((await recoverVerifiedRemediation(m.deps,{...recoveryOpts,clock:()=>OPERATIONAL_TEST_TIME-1,verifyOtherCopies:async()=>{checks++;return true;}})).status,'held');
 assert.equal(checks,0);assert.deepEqual(m.stores[JOB].get(SCHEDULE_JOB_KEY),before);
 let now=OPERATIONAL_TEST_TIME;
 assert.equal((await recoverVerifiedRemediation(m.deps,{...recoveryOpts,clock:()=>now,verifyOtherCopies:async()=>{checks++;now=OPERATIONAL_TEST_TIME-1;return true;}})).status,'held');
 assert.equal(checks,1);assert.deepEqual(m.stores[JOB].get(SCHEDULE_JOB_KEY),before);
 assert.deepEqual([...m.stores[REVIEW]],reviews);
 assert.deepEqual(await recoverVerifiedRemediation(m.deps,recoveryOpts),{status:'acknowledged',phase:'idle'});
 assert.equal((await m.control.read()).payload.phase,'maintenance');
});


// D3.4B: offline composition only. Each mock owns isolated installation
// storage. These tests document the current boundary; they do not grant
// reporting authority or establish the platform's actual reporting scope.
test('D3.4B: separate installation journals do not provide app-wide exclusion',async()=>{
 const a=await setup(),b=await setup();
 await a.store.command(issue(1),cmd(0),'synthetic:shared');
 await b.store.command(issue(1),cmd(0),'synthetic:shared');
 const sends=[];
 const options=label=>operationalOpts(createPublicReportTransport({
  trustAbsentCycle:true, // synthetic response contract, never a live default
  request:async batch=>{
   sends.push({label,ids:batch.map(x=>x.accountId)});
   return {status:204,headers:{get:()=>null}};
  }
 }));
 const results=await Promise.all([runOperationalCycle(a.deps,options('a')),runOperationalCycle(b.deps,options('b'))]);
 assert.deepEqual(results.map(r=>r.status),['complete','complete']);
 assert.deepEqual(sends.sort((x,y)=>x.label.localeCompare(y.label)),[
  {label:'a',ids:['synthetic:shared']},{label:'b',ids:['synthetic:shared']}
 ]);
 // Each installation prevents its own early repeat, not a peer's first send.
 await runOperationalCycle(a.deps,options('a'));
 await runOperationalCycle(b.deps,options('b'));
 assert.equal(sends.length,2);
});
test('D3.4B: verified synthetic 429 deadline survives a full cycle and prevents early repeat',async()=>{
 const m=await setup();
 await m.store.command(issue(1),cmd(0),'synthetic:a');
 let now=OPERATIONAL_TEST_TIME,calls=0;
 const report=createPublicReportTransport({trustAbsentCycle:true,request:async()=>{
  calls++;
  if(calls===1){now+=2000;return {status:429,headers:{get:name=>name==='Retry-After'?'60':null}};}
  return {status:204,headers:{get:()=>null}};
 }});
 const opts={...operationalOpts(report),clock:()=>now};
 assert.equal((await runOperationalCycle(m.deps,opts)).status,'complete');
 assert.equal((await m.control.read()).payload.phase,'open');
 const deadline=OPERATIONAL_TEST_TIME+62000;
 assert.equal(m.stores[JOB].get(SCHEDULE_JOB_KEY).payload.notBefore,deadline);
 now=deadline-1;
 assert.equal((await runOperationalCycle(m.deps,opts)).status,'complete');
 assert.equal(calls,1);
 now=deadline;
 const result=await runOperationalCycle(m.deps,opts);
 assert.equal(result.status,'complete');assert.equal(result.reported,1);assert.equal(calls,2);
 assert.equal((await m.control.read()).payload.phase,'open');
});
test('D3.4B: denied installation completeness never creates a reporting journal or sends',async()=>{
 const m=await setup();
 await m.store.command(issue(1),cmd(0),'synthetic:a');
 const before=structuredClone([...m.stores[REVIEW]]);
 let calls=0,seen=[];
 const opts={...operationalOpts(async()=>{calls++;throw Error('unexpected send');}),
  authorize:async stage=>{seen.push(stage);return stage!=='inventory-complete';}};
 assert.equal((await runOperationalCycle(m.deps,opts)).status,'held');
 assert.ok(seen.includes('inventory-complete'));
 assert.equal(calls,0);
 assert.equal(m.stores[JOB].has(SCHEDULE_JOB_KEY),false);
 assert.deepEqual([...m.stores[REVIEW]],before);
 assert.equal((await m.control.read()).payload.phase,'maintenance');
});
test('D3.4B: withdrawn reporting authority after inventory holds the durable claim without network',async()=>{
 const m=await setup();
 await m.store.command(issue(1),cmd(0),'synthetic:a');
 let calls=0;
 const before=structuredClone([...m.stores[REVIEW]]);
 const opts={...operationalOpts(async()=>{calls++;throw Error('unexpected send');}),authorize:async stage=>stage!=='report'};
 assert.equal((await runOperationalCycle(m.deps,opts)).status,'held');
 assert.equal(calls,0);
 assert.equal(m.stores[JOB].get(SCHEDULE_JOB_KEY).payload.phase,'sending');
 assert.deepEqual([...m.stores[REVIEW]],before);
 assert.equal((await m.control.read()).payload.phase,'maintenance');
 assert.equal((await runOperationalCycle(m.deps,operationalOpts(async()=>{calls++;}))).status,'held');
 assert.equal(calls,0);
});


// D3.4C: exercise the actual historical-rights adapter and its transaction
// fence with isolated in-memory Forge substitutes. All authority and identity
// inputs are synthetic; no live intake, network or storage is authorized.
const rightsTarget='synthetic:rights-a';
const rightsOther='synthetic:rights-b';
async function rightsFixture(){
 const m=await setup();
 for(const id of [1,2]){
  const i=issue(id);
  await m.store.command(i,cmd(0),rightsTarget);
  await m.store.command(i,{type:'addEvidence',expectedRevision:1,requirementId:'RQ-01',title:'Synthetic evidence',result:'passed'},rightsOther);
  await m.store.command(i,{type:'approve',expectedRevision:2,note:'Synthetic approval'},rightsTarget);
 }
 const owner=await m.control.beginMaintenance();
 return {...m,owner};
}
const rightsSnapshot=m=>structuredClone({reviews:[...m.stores[REVIEW]],jobs:[...m.stores[JOB]],legacy:[...m.legacy]});
function rightsAdapter(m,kind,overrides={}){
 return createHistoricalRightsAdapter(m.deps,{
  authorize:async(t,stage,o)=>t.accountId===rightsTarget&&t.kind===kind&&o.token===m.owner.token,
  verifyOtherCopies:async(t,stage,o)=>t.accountId===rightsTarget&&t.kind===kind&&o.token===m.owner.token,
  ...overrides
 });
}
test('D3.4C: composed historical access returns only a limited draft without storage mutations',async()=>{
 const m=await rightsFixture(),before=rightsSnapshot(m);
 const out=await runHistoricalRights(rightsAdapter(m,'access'),{kind:'access',accountId:rightsTarget});
 assert.equal(out.status,'structured-access-ready');
 assert.equal(out.records.length,2);
 assert.ok(out.records.every(r=>r.observations.length===4));
 assert.equal(out.verifiedWrites,0);assert.equal(out.rightsComplete,false);assert.equal(out.releaseReady,false);
 for(const value of [rightsTarget,rightsOther,'Synthetic','QA-1','QA-2'])assert.ok(!JSON.stringify(out).includes(value));
 assert.deepEqual(rightsSnapshot(m),before);
 const denied=await runHistoricalRights(rightsAdapter(m,'access'),{kind:'access',accountId:rightsOther});
 assert.equal(denied.status,'blocked');assert.deepEqual(rightsSnapshot(m),before);
});
test('D3.4C: composed erasure retains approval semantics, other actor and isolated peer; never closes rights',async()=>{
 const a=await rightsFixture(),b=await rightsFixture(),peer=rightsSnapshot(b);
 const before=rightsSnapshot(a);
 const out=await runHistoricalRights(rightsAdapter(a,'erase'),{kind:'erase',accountId:rightsTarget});
 assert.equal(out.status,'structured-remediation-verified');assert.equal(out.verifiedWrites,2);
 assert.equal(out.rightsComplete,false);assert.equal(out.releaseReady,false);
 for(const [key,old] of before.reviews){
  const row=a.stores[REVIEW].get(key);
  assert.ok(!JSON.stringify(row).includes(rightsTarget));
  assert.ok(JSON.stringify(row).includes(rightsOther));
  assert.deepEqual(row.review.approvals[0].snapshot,old.review.approvals[0].snapshot);
  assert.deepEqual(row.review.evidence,old.review.evidence);
  assert.equal(summarize(row.review).status,'approved');
 }
 assert.deepEqual([...a.stores[JOB]],before.jobs);
 assert.equal((await a.control.read()).payload.phase,'maintenance');
 assert.deepEqual(rightsSnapshot(b),peer);
});
test('D3.4C: actual transaction fence denies historical remediation after maintenance ownership changes',async()=>{
 const m=await rightsFixture(),before=rightsSnapshot(m);
 let intercepted=false;
 const io=rightsAdapter(m,'erase',{authorize:async(t,stage,o)=>{
  if(t.accountId!==rightsTarget||t.kind!=='erase'||o.token!==m.owner.token)return false;
  if(stage==='remediate-record'&&!intercepted){
   intercepted=true;
   m.intercept(async()=>{m.stores[JOB].get(CONTROL_KEY).token='replacement-maintenance-token';});
  }
  return true;
 }});
 const out=await runHistoricalRights(io,{kind:'erase',accountId:rightsTarget});
 assert.equal(intercepted,true);assert.equal(out.status,'held');assert.equal(out.verifiedWrites,0);
 assert.equal(out.rightsComplete,false);
 assert.deepEqual([...m.stores[REVIEW]],before.reviews);
 assert.equal((await m.control.read()).payload.phase,'maintenance');
 assert.equal((await m.control.read()).token,'replacement-maintenance-token');
});
test('D3.4C: composed update cannot begin when another copy is unverified',async()=>{
 const m=await rightsFixture(),before=rightsSnapshot(m);
 const out=await runHistoricalRights(rightsAdapter(m,'update',{verifyOtherCopies:async()=>false}),{kind:'update',accountId:rightsTarget});
 assert.equal(out.status,'held');assert.equal(out.reason,'other-copies-unverified');
 assert.equal(out.verifiedWrites,0);assert.equal(out.rightsComplete,false);
 assert.deepEqual(rightsSnapshot(m),before);
});
