import test from 'node:test';
import assert from 'node:assert/strict';
import {createD35VersionBroker,D35_OBSERVATION_MS,D35_INSTALL_SPACING_MS,D35_APP_SPACING_MS} from '../src/privacy/d35-version-broker.js';
import {APP_ID} from '../src/privacy/fresh-installation.js';
import {sameRecordValue as equal} from '../src/shared/record-equality.js';
const scope={appId:APP_ID,environmentType:'STAGING',installationId:'11111111-1111-4111-8111-111111111111',environmentId:'22222222-2222-4222-8222-222222222222',version:'1.2.3'};
const other={...scope,installationId:'33333333-3333-4333-8333-333333333333'};
function fixture(){
 let row=null,now=1000000,calls=[],reads=0,allowed=true,hook,casHook,response={ok:true,status:200,json:async()=>({version:'1.2.3',installationContext:{resourceOwner:'jira'}})};
 const deps={read:async()=>{reads++;return structuredClone(row);},compareAndSwap:async(old,next)=>{if(!equal(old,row))return false;row=structuredClone(next);if(casHook)await casHook(next);return true;},request:async(path,options)=>{calls.push({path,options,now});if(hook)await hook();return response;},authorize:async()=>allowed,clock:()=>now};
 return {deps,make:()=>createD35VersionBroker(deps),row:()=>structuredClone(row),setRow:r=>{row=r;},clock:t=>{now=t;},advance:d=>{now+=d;},calls,reads:()=>reads,allow:v=>{allowed=v;},hook:v=>{hook=v;},casHook:v=>{casHook=v;},response:v=>{response=v;}};
}
test('D35 R1: durable observation shared by recreated invocations, including independent close',async()=>{
 const f=fixture(),a=await f.make().observe(scope);assert.ok(a);assert.equal(f.calls.length,1);
 for(let i=0;i<10;i++){const b=f.make();assert.deepEqual(await b.observe({...scope,phase:i%2?'close':'evaluate'}),a);assert.equal(await b.confirm(scope,a),true);}
 assert.equal(f.calls.length,1);assert.equal(f.calls[0].options.method,'GET');
 f.advance(D35_OBSERVATION_MS);assert.equal(await f.make().confirm(scope,a),false);
 const b=await f.make().observe(scope);assert.ok(b);assert.notEqual(b.token,a.token);assert.equal(f.calls.length,2);
});
test('D35 R1: concurrent workers reserve at most one app-wide call',async()=>{
 const f=fixture();const results=await Promise.all([f.make().observe(scope),f.make().observe(scope),f.make().observe(other)]);
 assert.equal(f.calls.length,1);assert.ok(results.some(Boolean));assert.equal(f.row().active,null);
});
test('D35 R1: app throttle is shared across installations and environments',async()=>{
 const f=fixture();assert.ok(await f.make().observe(scope));assert.equal(await f.make().observe(other),null);
 f.advance(D35_APP_SPACING_MS-1);assert.equal(await f.make().observe(other),null);
 f.advance(1);assert.ok(await f.make().observe(other));assert.equal(f.calls.length,2);
});
test('D35 R1: changed version cannot reuse old observation or evade installation cooldown',async()=>{
 const f=fixture();const a=await f.make().observe(scope),changed={...scope,version:'1.2.4'};
 assert.equal(await f.make().confirm(changed,a),false);assert.equal(await f.make().observe(changed),null);
 f.advance(D35_INSTALL_SPACING_MS-1);assert.equal(await f.make().observe(changed),null);
 f.advance(1);f.response({ok:true,status:200,json:async()=>({version:'1.2.4',installationContext:{resourceOwner:'jira'}})});
 assert.ok(await f.make().observe(changed));assert.equal(await f.make().confirm(scope,a),false);assert.equal(f.calls.length,2);
});
test('D35 R1: cooldown measured after response, not merely after request start',async()=>{
 const f=fixture();f.hook(()=>f.advance(60000));const a=await f.make().observe(scope);assert.ok(a);
 assert.equal(a.notBefore,1060000+D35_INSTALL_SPACING_MS);f.advance(300000);
 assert.equal(await f.make().observe(scope),null);assert.equal(f.calls.length,1);
 f.advance(10000);f.hook(undefined);assert.ok(await f.make().observe(scope));
});
test('D35 R1: 429, mismatch and unknown transport permanently retain claim without retry',async()=>{
 for(const kind of ['429','mismatch','throw']){
  const f=fixture();
  if(kind==='429')f.response({ok:false,status:429});
  if(kind==='mismatch')f.response({ok:true,status:200,json:async()=>({version:'9.9.9',installationContext:{resourceOwner:'jira'}})});
  if(kind==='throw')f.hook(()=>{throw Error('PRIVATE-SENTINEL');});
  assert.equal(await f.make().observe(scope),null);assert.ok(f.row().active);
  f.advance(86400000);assert.equal(await f.make().observe(scope),null);assert.equal(await f.make().observe(other),null);assert.equal(f.calls.length,1);
 }
});
test('D35 R1: lost claim acknowledgement never sends; unknown completed receipt never retries',async()=>{
 const f=fixture();f.casHook(()=>{throw Error('PRIVATE-SENTINEL');});assert.equal(await f.make().observe(scope),null);assert.equal(f.calls.length,0);assert.ok(f.row().active);
 const g=fixture();g.casHook(r=>{if(r.active===null)throw Error('PRIVATE-SENTINEL');});assert.equal(await g.make().observe(scope),null);
 assert.ok(await g.make().observe(scope));assert.equal(g.calls.length,1);
});
test('D35 R1: authority denied before ledger and withdrawn during send holds',async()=>{
 const f=fixture();f.allow(false);assert.equal(await f.make().observe(scope),null);assert.equal(f.reads(),0);assert.equal(f.calls.length,0);
 f.allow(true);f.hook(()=>f.allow(false));assert.equal(await f.make().observe(scope),null);assert.ok(f.row().active);assert.equal(f.calls.length,1);
});
test('D35 R1: corrupt ledger, wrong environment and backward clock fail closed',async()=>{
 const f=fixture();assert.equal(await f.make().observe({...scope,environmentType:'PRODUCTION'}),null);assert.equal(f.reads(),0);
 assert.ok(await f.make().observe(scope));const r=f.row();f.clock(r.lastAt-1);assert.equal(await f.make().observe(scope),null);
 f.clock(r.lastAt+1);r.extra='invalid';f.setRow(r);assert.equal(await f.make().observe(scope),null);assert.equal(f.calls.length,1);
});
test('D35 R1: observation confirmation rejects foreign scope or tampering',async()=>{
 const f=fixture(),a=await f.make().observe(scope);assert.ok(a);
 assert.equal(await f.make().confirm(other,a),false);assert.equal(await f.make().confirm(scope,{...a,observedAt:a.observedAt+1}),false);
 assert.equal(await f.make().confirm(scope,a),true);
});
