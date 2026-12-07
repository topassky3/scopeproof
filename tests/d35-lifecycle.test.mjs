import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {runD35Lifecycle,D35_CONTROL_SCHEMA} from '../src/privacy/d35-lifecycle.js';
import {STAGING_AUTHORITY as K,STAGING_CLOSE_AUTHORITY as C} from '../src/privacy/d35-staging-authority.js';
import {APP_ID,BOOTSTRAP_KEY as B} from '../src/privacy/fresh-installation.js';
import {CONTROL_KEY as R} from '../src/privacy/managed-writes.js';
const I='11111111-1111-4111-8111-111111111111',E='22222222-2222-4222-8222-222222222222',J='scopeproof-privacy-job',V='scopeproof-review';
const other='33333333-3333-4333-8333-333333333333';
function fixture(installationId=I){
 const maps={kvs:new Map(),[J]:new Map(),[V]:new Map()};let reads=0,transactions=0,hook,after,allowed=true,fresh=true;
 class Filter{constructor(){this.c=[];}and(k,v){this.c.push([k,v]);return this;}}
 const FilterConditions={equalTo:v=>({eq:v}),notExists:()=>({missing:true})};
 const entity=n=>({async get(k){reads++;return structuredClone(maps[n].get(k));},query(){let size=40;const q={index(){return q;},limit(v){size=v;return q;},async getMany(){reads++;const keys=[...maps[n].keys()].sort();return {results:keys.slice(0,size).map(key=>({key})),nextCursor:keys.length>size?'more':undefined};}};return q;}});
 const kvs={...entity('kvs'),entity,transact(){const ops=[];const t={set(k,v,o){ops.push({k,v,o});return t;},check(k,o){ops.push({k,o});return t;},async execute(){transactions++;assert.ok(ops.length<=25);assert.equal(new Set(ops.map(x=>x.k)).size,ops.length);if(hook){const f=hook;hook=undefined;await f();}for(const {k,o} of ops){const old=maps[o.entityName].get(k);if(!o.conditions.c.every(([key,p])=>p.missing?old?.[key]===undefined:old?.[key]===p.eq))throw Error('condition');}for(const {k,v,o} of ops)if(v!==undefined)maps[o.entityName].set(k,structuredClone(v));if(after){const f=after;after=undefined;await f();}}};return t;}};
 const entry={installationId,environmentId:E,projectId:'42',projectKey:'QA',issues:[{id:'1',key:'QA-1'}],commit:'a'.repeat(40),buildDigest:'b'.repeat(64),version:'1.2.3',approvalRef:'D35-SYNTHETIC-001'};
 const deps={kvs,Filter,FilterConditions};
 function request(operation,overrides={}){
  const e={...entry,phase:operation,...overrides};
  const env={SCOPEPROOF_ACTOR_MODE:'named',SCOPEPROOF_BOOTSTRAP_MODE:'disabled',SCOPEPROOF_PRIVACY_MODE:'disabled',SCOPEPROOF_PRIVACY_WRITE_MODE:'frozen',[operation==='close'?C:K]:JSON.stringify({schema:1,entries:[e]})};
  const context={environmentType:'STAGING',appVersion:e.version,moduleKey:operation==='capture'?'scopeproof-install-capture':'scopeproof-privacy-audit',appAri:{appId:APP_ID,toString:()=>`ari:cloud:ecosystem::app/${APP_ID}`},installationAri:{installationId,toString:()=>`ari:cloud:ecosystem::installation/${installationId}`},environmentAri:{environmentId:E,toString:()=>`ari:cloud:ecosystem::environment/${APP_ID}/${E}`}};
  return {context,env,operation,event:{id:installationId,app:{id:APP_ID},environment:{id:E},installerAccountId:'PRIVATE-SENTINEL'},verifyDeployment:async()=>allowed,verifyFresh:async()=>fresh};
 }
 return {maps,deps,request,run:(op,override)=>runD35Lifecycle(deps,request(op,override)),reads:()=>reads,tx:()=>transactions,hook:f=>{hook=f;},after:f=>{after=f;},allow:v=>{allowed=v;},fresh:v=>{fresh=v;}};
}
const state=f=>structuredClone([...f.maps[J]]);
const setup=async f=>{assert.equal((await f.run('capture')).status,'captured');assert.equal((await f.run('prepare')).status,'prepared');};
test('D35 E3A: exact trusted version and full environment ARI required before storage',async()=>{
 const f=fixture();for(const field of ['version','ari','event','authority','fresh']){
  const r=f.request('capture');if(field==='version')r.context.appVersion='9.9.9';if(field==='ari')r.context.environmentAri.toString=()=>other;if(field==='event')r.event.id=other;if(field==='authority')r.verifyDeployment=undefined;if(field==='fresh')r.verifyFresh=undefined;
  assert.equal((await runD35Lifecycle(f.deps,r)).status,'held');
 }assert.equal(f.reads(),0);assert.equal(f.tx(),0);
});
test('D35 E3A: capture receipt only, no installer identity, exact repeat',async()=>{
 const f=fixture();assert.equal((await f.run('capture')).status,'captured');
 const before=state(f);assert.equal((await f.run('capture')).status,'captured');assert.deepEqual(state(f),before);assert.equal(f.tx(),1);assert.equal(f.maps[V].size,0);assert.ok(!JSON.stringify(before).includes('PRIVATE-SENTINEL'));
});
test('D35 E3A: prepare frozen, separate open, observe and terminal close after new invocation',async()=>{
 const f=fixture();await setup(f);
 assert.equal(f.maps[J].get(R).payload.schema,D35_CONTROL_SCHEMA);assert.equal(f.maps[J].get(R).payload.phase,'frozen');
 assert.equal((await f.run('prepare')).status,'held');assert.equal((await f.run('open',{version:'1.2.4'})).phase,'open');
 assert.equal((await f.run('observe')).phase,'open');f.fresh(false);
 const result=await f.run('close',{version:'1.2.5',approvalRef:'D35-CLOSE-001'});assert.equal(result.phase,'closed');assert.equal(result.writesEnabled,false);
 const before=state(f);assert.equal((await f.run('close')).phase,'closed');assert.deepEqual(state(f),before);
 f.fresh(true);for(const op of ['capture','prepare','open'])assert.equal((await f.run(op)).status,'held');
 assert.deepEqual(state(f),before);assert.equal(f.maps[V].size,0);
});
test('D35 E3A: old nominal control, unknown job, KVS and review refuse capture without mutation',async()=>{
 for(const [s,k] of [[J,R],[J,'unknown-key'],['kvs','review:1'],[V,'review:1']]){
  const f=fixture();f.maps[s].set(k,{historic:true});assert.equal((await f.run('capture')).status,'held');assert.equal(f.tx(),0);assert.deepEqual(f.maps[s].get(k),{historic:true});
 }
});
test('D35 E3A: exact immutable target and artifact cannot be retargeted across phases',async()=>{
 const f=fixture();await setup(f);const before=state(f);for(const v of [{projectId:'43'},{commit:'c'.repeat(40)},{buildDigest:'d'.repeat(64)},{issues:[{id:'2',key:'QA-2'}]}])assert.equal((await f.run('open',v)).status,'held');
 assert.deepEqual(state(f),before);
});
test('D35 E3A: competing prepare attempts one exact winner',async()=>{
 const f=fixture();await f.run('capture');const rs=await Promise.all([f.run('prepare'),f.run('prepare')]);assert.equal(rs.filter(r=>r.status==='prepared').length,1);assert.equal(f.maps[J].size,2);assert.equal(f.maps[J].get(R).revision,'0');
});
test('D35 E3A: receipt token change and competing historical control fence prepare',async()=>{
 for(const k of [B,'catalog-qa:v1:control']){
  const f=fixture();await f.run('capture');f.hook(()=>{if(k===B)f.maps[J].get(B).token=randomUUID();else f.maps[J].set(k,{revision:'0',token:randomUUID(),payload:{historic:true}});});
  assert.equal((await f.run('prepare')).status,'held');assert.equal(f.maps[J].has(R),false);
 }
});
test('D35 E3A: close fences an already prepared open transaction',async()=>{
 const f=fixture();await setup(f);f.hook(async()=>{assert.equal((await f.run('close')).status,'closed');});
 assert.equal((await f.run('open')).status,'held');assert.equal(f.maps[J].get(R).payload.phase,'closed');
});
test('D35 E3A: lost response exact readback and post-commit authority withdrawal held',async()=>{
 const f=fixture();f.after(()=>{throw Error('PRIVATE-SENTINEL');});assert.equal((await f.run('capture')).status,'captured');
 f.after(()=>{f.allow(false);});assert.equal((await f.run('prepare')).status,'held');assert.equal(f.maps[J].get(R).payload.phase,'frozen');
 f.allow(true);assert.equal((await f.run('observe')).phase,'frozen');
});
test('D35 E3A: independent close preserves review and historical bytes despite missing receipt',async()=>{
 const f=fixture();await setup(f);await f.run('open');const review={revision:'1',token:randomUUID(),review:{synthetic:true}};
 f.maps[V].set('review:1',review);f.maps[J].get(R).payload.keys=['review:1'];f.maps[J].delete(B);f.maps[J].set('historic',{original:true});
 f.fresh(false);assert.equal((await f.run('close')).status,'closed');assert.deepEqual(f.maps[V].get('review:1'),review);assert.deepEqual(f.maps[J].get('historic'),{original:true});assert.equal(f.maps[J].get(R).payload.keys.length,1);
});
test('D35 E3A: two isolated stores and foreign receipt not interchangeable',async()=>{
 const a=fixture(),b=fixture(other);await setup(a);b.maps[J].set(B,structuredClone(a.maps[J].get(B)));
 assert.equal((await b.run('prepare')).status,'held');assert.equal(b.tx(),0);assert.equal((await a.run('open')).status,'opened');
});
test('D35 E3A: all entrypoints retain unconditional hold; no live import of lifecycle',()=>{
 for(const p of ['src/index.js','src/privacy/forge-audit.js','src/privacy/forge-installation.js'])assert.doesNotMatch(readFileSync(new URL('../'+p,import.meta.url),'utf8'),/d35-lifecycle/);
 assert.match(readFileSync(new URL('../src/privacy/d35-entry-barrier.js',import.meta.url),'utf8'),/D35_STAGING_ACTIVATION_HELD/);
});
