import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {APP_ID,captureInstallation,initializeFresh} from '../src/privacy/fresh-installation.js';
const id='11111111-1111-4111-8111-111111111111',eid='22222222-2222-4222-8222-222222222222';
const ctx={environmentType:'STAGING',moduleKey:'scopeproof-install-capture',appAri:{appId:APP_ID,toString:()=>`ari:cloud:ecosystem::app/${APP_ID}`},environmentAri:{environmentId:eid},installationAri:{installationId:id,toString:()=>`ari:cloud:ecosystem::installation/${id}`}};
const event={id,app:{id:APP_ID},environment:{id:eid},installerAccountId:'synthetic-private-id'};
const env={SCOPEPROOF_BOOTSTRAP_MODE:'capture',SCOPEPROOF_PRIVACY_WRITE_MODE:'frozen',SCOPEPROOF_PRIVACY_MODE:'disabled',SCOPEPROOF_ACTOR_MODE:'named'};
const initEnv={...env,SCOPEPROOF_BOOTSTRAP_MODE:'initialize',SCOPEPROOF_BOOTSTRAP_INSTALLATION:id};
function fixture(){let receipt=null,control=null,writes=0,reads=0;const io={readReceipt:async()=>{reads++;return structuredClone(receipt)},readControl:async()=>{reads++;return structuredClone(control)},createReceipt:async r=>{if(receipt)throw Error('occupied');receipt=structuredClone(r);writes++},observeEmpty:async()=>true,initialize:async(keys,gate)=>{assert.deepEqual(keys,[]);if(!await gate()||!await gate())throw Error('gate');control={revision:'0',token:randomUUID(),payload:{schema:1,phase:'open',keys:[]}};writes++;return structuredClone(control)}};return {io,get receipt(){return receipt},get control(){return control},get writes(){return writes},get reads(){return reads},setControl:x=>control=x,setReceipt:x=>receipt=x};}
const cap=f=>captureInstallation(f.io,event,ctx,env);
test('capture rejects conflicting ScopeProof configuration before any storage access',async()=>{
 const f=fixture();
 for(const [key,value] of Object.entries({SCOPEPROOF_CATALOG_RELEASE_MODE:'close-qa',SCOPEPROOF_CATALOG_RELEASE_INSTALLATION:id,SCOPEPROOF_CATALOG_RELEASE_APPROVAL:'test',SCOPEPROOF_CATALOG_QA_MODE:'isolated-qa',SCOPEPROOF_CATALOG_QA_TARGET:'test',SCOPEPROOF_J5_INSPECT:'test',SCOPEPROOF_MANAGED_QA_APPROVAL:'test',SCOPEPROOF_BOOTSTRAP_INSTALLATION:id,SCOPEPROOF_UNKNOWN_MODE:'test'})){
  const r=await captureInstallation(f.io,event,ctx,{...env,[key]:value});
  assert.equal(r.status,'blocked');assert.equal(r.reason,'configuration-conflict');
  assert.equal(r.writesEnabled,false);assert.equal(r.releaseReady,false);
  assert.equal(f.reads,0);assert.equal(f.writes,0);
 }
 assert.equal((await captureInstallation(f.io,event,ctx,{...env,PATH:'test'})).status,'captured');
 assert.equal(f.writes,1);
});
test('captures only installation metadata; never installer ID or registry',async()=>{const f=fixture();const r=await cap(f);assert.equal(r.status,'captured');assert.equal(f.writes,1);assert.equal(f.control,null);assert.ok(!JSON.stringify(f.receipt).includes(event.installerAccountId));assert.equal(r.releaseReady,false)});
test('duplicate and concurrent capture never overwrite receipt',async()=>{const f=fixture();const rs=await Promise.all([cap(f),cap(f)]);assert.ok(rs.every(r=>r.status==='captured'));assert.equal(f.writes,1);assert.equal((await cap(f)).status,'captured');assert.equal(f.writes,1)});
test('wrong environment, mismatched identity and unfrozen mode inert',async()=>{const f=fixture();for(const [e,c,v] of [[event,{...ctx,environmentType:'PRODUCTION'},env],[{...event,id:eid},ctx,env],[event,ctx,{...env,SCOPEPROOF_PRIVACY_WRITE_MODE:'managed'}]])assert.notEqual((await captureInstallation(f.io,e,c,v)).status,'captured');assert.equal(f.reads,0);assert.equal(f.writes,0)});
test('existing control and conflicting receipt hold without write',async()=>{const f=fixture();f.setControl({});assert.equal((await cap(f)).status,'held');f.setControl(null);f.setReceipt({});assert.equal((await cap(f)).status,'held');assert.equal(f.writes,0)});
test('lost response accepts exact captured receipt; errors sanitized',async()=>{const f=fixture();const create=f.io.createReceipt;f.io.createReceipt=async r=>{await create(r);throw Error('private')};assert.equal((await cap(f)).status,'captured');f.io.readReceipt=async()=>{throw Error('private')};assert.ok(!JSON.stringify(await cap(f)).includes('private'))});
test('empty storage and event cannot authorize initialization alone',async()=>{const f=fixture();await cap(f);assert.equal((await initializeFresh(f.io,ctx,initEnv)).status,'blocked');assert.equal((await initializeFresh(f.io,ctx,initEnv,{authorizeFresh:async()=>false})).status,'held');assert.equal(f.writes,1)});
test('explicit cutover, repeated gate and exact registry receipt',async()=>{const f=fixture();await cap(f);let calls=0;const r=await initializeFresh(f.io,ctx,initEnv,{authorizeFresh:async()=>{calls++;return true}});assert.equal(r.status,'initialized');assert.equal(calls,3);assert.equal(f.writes,2);assert.equal(r.writesEnabled,false);assert.equal(r.reportEligible,false);assert.equal((await initializeFresh(f.io,ctx,initEnv,{authorizeFresh:async()=>true})).status,'held');assert.equal(f.writes,2)});
test('nonempty observations and withdrawn authority prevent registry writes',async()=>{const f=fixture();await cap(f);f.io.observeEmpty=async()=>false;assert.equal((await initializeFresh(f.io,ctx,initEnv,{authorizeFresh:async()=>true})).status,'held');f.io.observeEmpty=async()=>true;let n=0;assert.equal((await initializeFresh(f.io,ctx,initEnv,{authorizeFresh:async()=>++n===1})).status,'held');assert.equal(f.writes,1)});
test('missing or mismatched installation receipt is never accepted',async()=>{const f=fixture();assert.equal((await initializeFresh(f.io,ctx,initEnv,{authorizeFresh:async()=>true})).status,'held');await cap(f);f.receipt.payload.installationId=eid;assert.equal((await initializeFresh(f.io,ctx,initEnv,{authorizeFresh:async()=>true})).status,'held');assert.equal(f.writes,1)});
