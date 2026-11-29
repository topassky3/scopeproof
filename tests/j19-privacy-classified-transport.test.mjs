import test from 'node:test';
import assert from 'node:assert/strict';
import {runClassifiedTransportProbe} from '../src/privacy/classified-transport-probe.js';
import {CLOSED} from '../src/privacy/fixture.js';
import {readFileSync} from 'node:fs';
const id='00000000-0000-0000-0000-000000000001';
const ctx={environmentType:'DEVELOPMENT',installationAri:{installationId:id,toString:()=> 'ari:cloud:ecosystem::installation/'+id}};
const env={SCOPEPROOF_PRIVACY_MODE:'fixture-transport-classified',SCOPEPROOF_PRIVACY_FIXTURE_INSTALLATION:id};
const prior={read:async()=>({payload:{phase:'complete',result:{status:'transport-error'}}})};
function memory(){
 let value=null;
 return {read:async()=>structuredClone(value),create:async payload=>{if(value)return false;value={revision:'0',token:'a',payload:structuredClone(payload)};return true;},compareAndSet:async(old,payload)=>{if(old.token!==value?.token)return false;value={revision:'1',token:'b',payload:structuredClone(payload)};return true;}};
}
const run=(deps)=>runClassifiedTransportProbe({priorJournal:prior,...deps},ctx,env);
const response=(status=200,actions=[{accountId:CLOSED,status:'closed'}],headers={})=>({status,headers:{get:k=>headers[k]??null},json:async()=>({accounts:actions})});
test('Classified transport: closed-only regression, canonical public route, immutable previous receipt and one request',async()=>{
 const journal=memory();let calls=0;
 const deps={journal,request:async rows=>{calls++;assert.deepEqual(rows,[{accountId:CLOSED,updatedAt:'2020-01-01T00:00:00.000Z'}]);return response(200,undefined,{'Cycle-Period':'P7D'});}};
 const result=await run(deps);
 assert.deepEqual(result,{status:'complete',httpStatus:200,headersReadable:true,cyclePeriod:{kind:'observed',value:'P7D'},retryAfter:{kind:'absent'},closed:1,updated:0});
 assert.deepEqual(await run(deps),result);assert.equal(calls,1);assert.ok(!JSON.stringify(await journal.read()).includes(CLOSED));
 const source=readFileSync(new URL('../src/privacy/forge-audit.js',import.meta.url),'utf8');
 assert.ok(source.includes('requestAtlassian(route`/app/report-accounts`'));
});
test('Classified transport: all non-opt-in and wrong installation contexts are inert',async()=>{
 const deps={priorJournal:{read:()=>assert.fail()},journal:{read:()=>assert.fail()},request:()=>assert.fail()};
 for(const c of [{...ctx,environmentType:'PRODUCTION'},{...ctx,installationAri:null}])assert.deepEqual(await runClassifiedTransportProbe(deps,c,env),{status:'disabled'});
 assert.deepEqual(await runClassifiedTransportProbe(deps,ctx,{...env,SCOPEPROOF_PRIVACY_MODE:'disabled'}),{status:'disabled'});
});
test('Classified transport: missing or different previous receipt prohibits new claim',async()=>{
 for(const v of [null,{payload:{phase:'sending'}},{payload:{phase:'complete',result:{status:'complete'}}}]){
 const journal=memory();assert.deepEqual(await run({priorJournal:{read:async()=>v},journal,request:()=>assert.fail()}),{status:'prior-not-confirmed'});assert.equal(await journal.read(),null);
 }
});
test('Classified transport: proxy error class and HTTP status captured without sensitive strings',async()=>{
 class ProxyRequestError extends Error{constructor(){super('private message');this.status=403;this.reason='private reason';}}
 const journal=memory();let calls=0;const deps={journal,request:async()=>{calls++;throw new ProxyRequestError();}};
 const r=await run(deps);assert.deepEqual(r,{status:'transport-error',stage:'request',errorClass:'ProxyRequestError',errorHttpStatus:403});
 assert.deepEqual(await run(deps),r);assert.equal(calls,1);assert.ok(!JSON.stringify(await journal.read()).includes('private'));
});
test('Classified transport: unexpected class and message never copied',async()=>{
 class SecretName extends Error{}
 const r=await run({journal:memory(),request:async()=>{throw new SecretName('raw secret');}});
 assert.deepEqual(r,{status:'transport-error',stage:'request',errorClass:'other'});
});
test('Classified transport: body and header exceptions retain sanitized HTTP observation',async()=>{
 const a=await run({journal:memory(),request:async()=>({...response(),json:async()=>{throw new TypeError('private');}})});
 assert.equal(a.httpStatus,200);assert.equal(a.stage,'body');assert.equal(a.errorClass,'TypeError');
 const b=await run({journal:memory(),request:async()=>({...response(),headers:{get:()=>{throw Error('private');}}})});
 assert.equal(b.httpStatus,200);assert.equal(b.stage,'headers');
});
test('Classified transport: HTTP 429 does not retry and foreign actions do not pass',async()=>{
 const journal=memory();let calls=0;const deps={journal,request:async()=>{calls++;return response(429,[],{'Retry-After':'120'});}};
 const r=await run(deps);assert.equal(r.status,'http-rejected');assert.deepEqual(r.retryAfter,{kind:'observed',value:'120'});assert.deepEqual(await run(deps),r);assert.equal(calls,1);
 assert.equal((await run({journal:memory(),request:async()=>response(200,[{accountId:'other',status:'closed'}])})).status,'unexpected-response');
});
test('Classified transport: concurrent invocation and interrupted claim never repeat',async()=>{
 const journal=memory();let calls=0;const deps={journal,request:async()=>{calls++;return response();}};
 await Promise.all([run(deps),run(deps)]);assert.equal(calls,1);
 const held=memory();await held.create({phase:'sending'});assert.deepEqual(await run({journal:held,request:()=>assert.fail()}),{status:'held'});
});
