import test from 'node:test';
import assert from 'node:assert/strict';
import { runE2eFixture,E2E_REVIEW_KEY } from '../src/privacy/e2e-fixture.js';
import { JOB_ENTITY,E2E_JOB_KEY,E2E_SCHEDULE_KEY } from '../src/privacy/forge-journal.js';
import { ENTITY } from '../src/ces-adapter.js';
const id='00000000-0000-0000-0000-000000000001';
const context={environmentType:'DEVELOPMENT',installationAri:{installationId:id,toString:()=> 'ari:cloud:ecosystem::installation/'+id}};
const env={SCOPEPROOF_PRIVACY_MODE:'fixture-e2e',SCOPEPROOF_PRIVACY_FIXTURE_INSTALLATION:id};
function mock({failReviewCas=false}={}){
 const stores={[ENTITY]:new Map(),[JOB_ENTITY]:new Map()},legacy=new Map(),writes=[];
 class Filter{constructor(){this.values=[]}and(k,v){this.values.push([k,v]);return this}}
 const guard=k=>assert.ok(k.startsWith('privacy-e2e:v1:'));
 const kvs={entity(n){const s=stores[n];assert.ok(s);return {
  async get(k){guard(k);return structuredClone(s.get(k));},
  async set(k,v,o){guard(k);if(o?.keyPolicy==='FAIL_IF_EXISTS'&&s.has(k))throw Error('exists');s.set(k,structuredClone(v));writes.push([n,k]);},
  async delete(k){guard(k);s.delete(k);}
 };},
 async get(k){guard(k);return structuredClone(legacy.get(k));},
 async set(k,v){guard(k);legacy.set(k,structuredClone(v));writes.push(['legacy',k]);},
 async delete(k){guard(k);legacy.delete(k);},
 transact(){return {set(k,v,o){guard(k);return {async execute(){
  const s=stores[o.entityName],cur=s.get(k);if(!o.conditions.values.every(([x,y])=>cur?.[x]===y))throw Error('conflict');
  if(failReviewCas&&o.entityName===ENTITY)throw Error('synthetic write failure');
  s.set(k,structuredClone(v));writes.push([o.entityName,k]);
 }}}}}};
 return {stores,legacy,writes,deps:{kvs,Filter,FilterConditions:{equalTo:x=>x},privacy:{reportPersonalData(){throw Error('no network allowed');}}}};
}
test('E2E: real candidate modules migrate, report simulated actions, redact and clean one isolated fixture',async()=>{
 const m=mock(),x=await runE2eFixture(m.deps,context,env);
 assert.deepEqual(x,{status:'complete',reported:3,closed:1,updated:1,remediated:2,retained:1,approved:true,cleaned:true});
 assert.equal(m.legacy.size,0);assert.equal(m.stores[ENTITY].size,0);
 assert.deepEqual([...m.stores[JOB_ENTITY].keys()],[E2E_JOB_KEY]);
 assert.ok(m.writes.some(([s,k])=>s===ENTITY&&k===E2E_REVIEW_KEY));
 const n=m.writes.length;assert.deepEqual(await runE2eFixture(m.deps,context,env),x);assert.equal(m.writes.length,n);
});
test('E2E: disabled, wrong installation and production are read/write-free',async()=>{
 const m=mock();for(const [c,e] of [[context,{...env,SCOPEPROOF_PRIVACY_MODE:'disabled'}],[context,{...env,SCOPEPROOF_PRIVACY_FIXTURE_INSTALLATION:'wrong'}],[{...context,environmentType:'PRODUCTION'},env]]){
  assert.equal((await runE2eFixture(m.deps,c,e)).status,'disabled');
 }assert.equal(m.writes.length,0);
});
test('E2E: occupied fixture key is preserved and held',async()=>{
 const m=mock();m.legacy.set(E2E_REVIEW_KEY,{sentinel:true});
 await assert.rejects(runE2eFixture(m.deps,context,env),/E2E_ASSERTION/);
 assert.deepEqual(m.legacy.get(E2E_REVIEW_KEY),{sentinel:true});
 assert.equal((await runE2eFixture(m.deps,context,env)).status,'held');
});
test('E2E: failed review CAS cannot claim completion or delete evidence',async()=>{
 const m=mock({failReviewCas:true});await assert.rejects(runE2eFixture(m.deps,context,env),/E2E_ASSERTION/);
 assert.ok(m.stores[ENTITY].has(E2E_REVIEW_KEY));assert.ok(m.stores[JOB_ENTITY].has(E2E_SCHEDULE_KEY));
 assert.equal((await runE2eFixture(m.deps,context,env)).status,'held');
});
test('E2E: overlapping workers never seed twice',async()=>{
 const m=mock();const r=await Promise.all([runE2eFixture(m.deps,context,env),runE2eFixture(m.deps,context,env)]);
 assert.equal(r.filter(x=>x.status==='complete').length,1);
 assert.equal(m.writes.filter(([s])=>s==='legacy').length,1);
});
