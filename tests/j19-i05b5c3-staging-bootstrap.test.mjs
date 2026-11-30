import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { APP_ID, BOOTSTRAP_KEY } from '../src/privacy/fresh-installation.js';
import { expectedApproval,runStagingBootstrap } from '../src/privacy/staging-bootstrap.js';
const id='11111111-1111-4111-8111-111111111111',eid='22222222-2222-4222-8222-222222222222',controlKey='privacy-control:v1:reviews';
const context={environmentType:'STAGING',moduleKey:'scopeproof-privacy-audit',appAri:{appId:APP_ID,toString:()=>`ari:cloud:ecosystem::app/${APP_ID}`},environmentAri:{environmentId:eid},installationAri:{installationId:id,toString:()=>`ari:cloud:ecosystem::installation/${id}`}};
const env={SCOPEPROOF_BOOTSTRAP_MODE:'initialize',SCOPEPROOF_BOOTSTRAP_INSTALLATION:id,SCOPEPROOF_BOOTSTRAP_APPROVAL:expectedApproval(id,eid),SCOPEPROOF_PRIVACY_MODE:'disabled',SCOPEPROOF_PRIVACY_WRITE_MODE:'frozen',SCOPEPROOF_ACTOR_MODE:'named'};
function fixture(){
 const maps={basic:new Map(), 'scopeproof-review':new Map(),'scopeproof-privacy-job':new Map([[BOOTSTRAP_KEY,{revision:'0',token:randomUUID(),payload:{schema:1,kind:'install-event',installationId:id,environmentId:eid,appId:APP_ID}}]])};
 let reads=0,writes=0;const pages={};const jobs=maps['scopeproof-privacy-job'];
 const query=name=>({index(i){assert.equal(i,'by-key');return this},limit(n){assert.equal(n,2);return this},async getMany(){reads++;return pages[name]??{results:[...maps[name]].map(([key,value])=>({key,value}))}}});
 const kvs={query:()=>query('basic'),entity:name=>({query:()=>query(name),async get(key){reads++;return structuredClone(maps[name].get(key))}})};
 const deps={kvs,makeManaged:()=>({async initialize(keys,gate){assert.deepEqual(keys,[]);if(!await gate()||!await gate())throw Error('gate');if(jobs.has(controlKey))throw Error('occupied');const row={revision:'0',token:randomUUID(),payload:{schema:1,phase:'open',keys:[]}};jobs.set(controlKey,row);writes++;return structuredClone(row)}})};
 return {maps,jobs,pages,deps,get reads(){return reads},get writes(){return writes}};
}
const run=(f,c=context,e=env)=>runStagingBootstrap(f.deps,c,e);
test('explicit independent approval and exact staging context required before access',async()=>{const f=fixture();for(const [c,e] of [[{...context,environmentType:'PRODUCTION'},env],[{...context,moduleKey:'main-resolver'},env],[context,{...env,SCOPEPROOF_BOOTSTRAP_APPROVAL:''}],[context,{...env,SCOPEPROOF_BOOTSTRAP_INSTALLATION:eid}],[context,{...env,SCOPEPROOF_PRIVACY_WRITE_MODE:'managed'}],[context,{...env,SCOPEPROOF_PRIVACY_MODE:'inventory'}]])assert.equal((await run(f,c,e)).status,'blocked');assert.equal(f.reads,0);assert.equal(f.writes,0)});
test('initializes registry only, preserves receipt and holds repeated invocation',async()=>{const f=fixture();const original=structuredClone(f.jobs.get(BOOTSTRAP_KEY));const r=await run(f);assert.equal(r.status,'initialized');assert.equal(r.writesEnabled,false);assert.equal(r.reportEligible,false);assert.equal(r.releaseReady,false);assert.equal(f.writes,1);assert.deepEqual(f.jobs.get(BOOTSTRAP_KEY),original);assert.deepEqual(f.jobs.get(controlKey).payload.keys,[]);assert.equal((await run(f)).reason,'control-already-present');assert.equal(f.writes,1)});
test('any unexpected ordinary KVS, review or auxiliary key blocks initialization',async()=>{for(const name of ['basic','scopeproof-review','scopeproof-privacy-job']){const f=fixture();f.maps[name].set('unknown:key',{});assert.equal((await run(f)).status,'held');assert.equal(f.writes,0)}});
test('missing receipt or different installation receipt blocks initialization',async()=>{const f=fixture();f.jobs.get(BOOTSTRAP_KEY).payload.installationId=eid;assert.equal((await run(f)).status,'held');f.jobs.delete(BOOTSTRAP_KEY);assert.equal((await run(f)).status,'held');assert.equal(f.writes,0)});
test('ambiguous pagination or malformed response holds',async()=>{for(const page of [{results:[],nextCursor:'next'},{results:[] ,nextCursor:null},{results:null}]){const f=fixture();f.pages.basic=page;assert.equal((await run(f)).status,'held');assert.equal(f.writes,0)}});
test('storage failure sanitized without creating control',async()=>{const f=fixture();f.deps.kvs.query=()=>{throw Error('PRIVATE_DATA')};const r=await run(f);assert.equal(r.status,'held');assert.ok(!JSON.stringify(r).includes('PRIVATE_DATA'));assert.equal(f.writes,0)});
test('concurrent workers cannot overwrite registry in conditional mock',async()=>{const f=fixture();const rs=await Promise.all([run(f),run(f)]);assert.equal(rs.filter(r=>r.status==='initialized').length,1);assert.equal(f.writes,1)});
