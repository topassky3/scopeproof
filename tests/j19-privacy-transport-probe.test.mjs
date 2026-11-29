import test from 'node:test';
import assert from 'node:assert/strict';
import {runTransportProbe} from '../src/privacy/transport-probe.js';
import {ACTIVE,CLOSED} from '../src/privacy/fixture.js';
const id='00000000-0000-0000-0000-000000000001';
const context={environmentType:'DEVELOPMENT',installationAri:{installationId:id,toString:()=> 'ari:cloud:ecosystem::installation/'+id}};
const env={SCOPEPROOF_PRIVACY_MODE:'fixture-transport',SCOPEPROOF_PRIVACY_FIXTURE_INSTALLATION:id};
function memory(){
 let value=null;
 return {read:async()=>structuredClone(value),create:async payload=>{if(value)return false;value={revision:'0',token:'a',payload:structuredClone(payload)};return true;},compareAndSet:async(old,payload)=>{if(old.token!==value?.token)return false;value={revision:'1',token:'b',payload:structuredClone(payload)};return true;}};
}
const response=(status=200,headers={},actions=[{accountId:CLOSED,status:'closed'}])=>({status,headers:{get:name=>headers[name]??null},json:async()=>({accounts:actions})});
test('Transport probe: authorized fixed test IDs, sanitized successful receipt and no second request',async()=>{
 const journal=memory();let calls=0;
 const deps={journal,request:async rows=>{calls++;assert.deepEqual(rows.map(r=>r.accountId),[ACTIVE,CLOSED]);return response(200,{'Cycle-Period':'604800'});}};
 const r=await runTransportProbe(deps,context,env);
 assert.deepEqual(r,{status:'complete',httpStatus:200,headersReadable:true,cyclePeriod:{kind:'observed',value:'604800'},retryAfter:{kind:'absent'},closed:1,updated:0});
 assert.deepEqual(await runTransportProbe(deps,context,env),r);assert.equal(calls,1);
 assert.ok(!JSON.stringify(await journal.read()).includes(CLOSED));
});
test('Transport probe: wrong installation or production makes no storage/network calls',async()=>{
 const deps={journal:{read:()=>assert.fail('read')},request:()=>assert.fail('request')};
 for(const c of [{...context,environmentType:'PRODUCTION'},{...context,installationAri:null}])assert.deepEqual(await runTransportProbe(deps,c,env),{status:'disabled'});
 assert.deepEqual(await runTransportProbe(deps,context,{...env,SCOPEPROOF_PRIVACY_MODE:'disabled'}),{status:'disabled'});
});
test('Transport probe: missing public method does not call internal transport',async()=>{
 const journal=memory();assert.deepEqual(await runTransportProbe({journal},context,env),{status:'method-unavailable'});
});
test('Transport probe: 429 retains retry observation but never retries',async()=>{
 const journal=memory();let calls=0;
 const deps={journal,request:async()=>{calls++;return response(429,{'Retry-After':'120'});}};
 const r=await runTransportProbe(deps,context,env);
 assert.equal(r.status,'http-rejected');assert.deepEqual(r.retryAfter,{kind:'observed',value:'120'});
 assert.deepEqual(await runTransportProbe(deps,context,env),r);assert.equal(calls,1);
});
test('Transport probe: missing headers, wrong actions and 204 cannot claim expected closed response',async()=>{
 for(const resp of [{status:200,json:async()=>({accounts:[{accountId:CLOSED,status:'closed'}]})},response(200,{},[{accountId:'foreign',status:'closed'}]),response(204)]){
  const r=await runTransportProbe({journal:memory(),request:async()=>resp},context,env);assert.equal(r.status,'unexpected-response');
 }
});
test('Transport probe: concurrent invocations only send once and unrecognized headers are not logged',async()=>{
 const journal=memory();let calls=0;
 const deps={journal,request:async()=>{calls++;return response(200,{'Cycle-Period':'secret arbitrary text'});}};
 const results=await Promise.all([runTransportProbe(deps,context,env),runTransportProbe(deps,context,env)]);
 assert.equal(calls,1);const r=results.find(r=>r.status==='complete');assert.ok(r);assert.deepEqual(r.cyclePeriod,{kind:'unrecognized'});assert.ok(!JSON.stringify(r).includes('secret'));
});
test('Transport probe: interrupted claim holds and unknown network outcome is terminal',async()=>{
 const j=memory();await j.create({phase:'sending'});
 assert.deepEqual(await runTransportProbe({journal:j,request:()=>assert.fail('request')},context,env),{status:'held'});
 const k=memory();const r=await runTransportProbe({journal:k,request:async()=>{throw Error('sensitive text');}},context,env);
 assert.deepEqual(r,{status:'transport-error'});
 assert.deepEqual(await runTransportProbe({journal:k,request:()=>assert.fail('retry')},context,env),r);
});
