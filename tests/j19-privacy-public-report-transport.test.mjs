import test from 'node:test';
import assert from 'node:assert/strict';
import {createPublicReportTransport,createForgePublicReportTransport,DEFAULT_CYCLE_MS} from '../src/privacy/public-report-transport.js';
const row={accountId:'test-account-a',updatedAt:'2020-01-01T00:00:00.000Z'};
const rowB={...row,accountId:'test-account-b'};
const closed={accountId:row.accountId,status:'closed'};
const response=(status=200,accounts=[closed],headers={})=>({status,headers:{get:k=>headers[k]??null},json:async()=>({accounts})});
const adapt=(resp,opts={})=>createPublicReportTransport({request:async()=>resp,...opts});
test('Public report: exact public canonical route, JSON shape, no factory-side request',async()=>{
 let calls=0;const safe={safe:true};
 const report=createForgePublicReportTransport({trustAbsentCycle:true,route:(strings,...values)=>{assert.deepEqual([...strings],['/app/report-accounts']);assert.deepEqual(values,[]);return safe;},asApp:()=>({requestAtlassian:async(path,init)=>{calls++;assert.equal(path,safe);assert.deepEqual(init,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({accounts:[row]})});return response();}})});
 assert.equal(calls,0);assert.deepEqual(await report([{...row,ignored:'not sent'}]),{kind:'success',actions:[closed],cycleMs:DEFAULT_CYCLE_MS,cycleSource:'documented-default'});assert.equal(calls,1);
});
test('Public report: unverified header absence preserves actions but not a deadline',async()=>{
 assert.deepEqual(await adapt(response())([row]),{kind:'success',actions:[closed],cycleMs:null,cycleSource:'absence-unverified'});
});
test('Public report: 204 uses no response body and documented default only when trusted',async()=>{
 const r=await adapt({...response(204),json:()=>assert.fail('body read')},{trustAbsentCycle:true})([row]);
 assert.deepEqual(r,{kind:'success',actions:[],cycleMs:604800000,cycleSource:'documented-default'});
});
test('Public report: every nonempty cycle override stays unverified even with trusted absence',async()=>{
 for(const value of ['604800','7','P7D','arbitrary private value','0']){
 const r=await adapt(response(200,[closed],{'Cycle-Period':value}),{trustAbsentCycle:true})([row]);assert.equal(r.cycleMs,null);assert.equal(r.cycleSource,'override-unverified');assert.deepEqual(r.actions,[closed]);assert.ok(!JSON.stringify(r).includes(value==='0'?'arbitrary private value':value));
 }
});
test('Public report: missing, malformed or throwing header interface never defaults',async()=>{
 for(const headers of [undefined,{get:()=>undefined},{get:()=>''},{get:()=>42},{get:()=>{throw Error('private');}}]){
 const r=await adapt({...response(),headers},{trustAbsentCycle:true})([row]);assert.equal(r.cycleMs,null);assert.deepEqual(r.actions,[closed]);
 }
});
test('Public report: 429 seconds converted exactly and no retry or body read',async()=>{
 let calls=0;const report=createPublicReportTransport({request:async()=>{calls++;return {...response(429,[],{'Retry-After':'120'}),json:()=>assert.fail()};}});
 assert.deepEqual(await report([row]),{kind:'retry',retryAfterMs:120000});assert.equal(calls,1);
});
test('Public report: invalid or absent Retry-After remains unknown',async()=>{
 for(const value of [undefined,'0','-1','1.5','120, 120','999999999999999','Sun, 29 Nov 2026 20:00:00 GMT']){
 assert.deepEqual(await adapt(response(429,[],{'Retry-After':value}))([row]),{kind:'unknown',reason:'retry-unverified'});
 }
});
test('Public report: validates input before any request including sparse, duplicate and oversized batches',async()=>{
 const report=createPublicReportTransport({request:()=>assert.fail('network')});
 for(const rows of [[],Array(1),[row,row],[{...row,accountId:'unknown'}],[{...row,updatedAt:'2020-02-30T00:00:00.000Z'}],Array.from({length:91},(_,i)=>({...row,accountId:'a-'+i}))])
 await assert.rejects(report(rows),/PRIVACY_TRANSPORT/);
});
test('Public report: maximum 90 rows accepted once, response actions detached and minimized',async()=>{
 let calls=0;const rows=Array.from({length:90},(_,i)=>({...row,accountId:'account-'+i}));
 const actions=[{accountId:rows[89].accountId,status:'updated',extra:'private'}];
 const report=createPublicReportTransport({request:async sent=>{calls++;assert.deepEqual(sent,rows);return response(200,actions);}});
 const r=await report(rows);assert.deepEqual(r.actions,[{accountId:rows[89].accountId,status:'updated'}]);assert.equal(calls,1);actions[0].status='closed';assert.equal(r.actions[0].status,'updated');
});
test('Public report: invalid, duplicate or foreign actions never accepted',async()=>{
 for(const actions of [null,[],[closed,closed],[{accountId:'foreign',status:'closed'}],[{accountId:row.accountId,status:'active'}]])
 assert.deepEqual(await adapt(response(200,actions))([row,rowB]),{kind:'unknown',reason:'invalid-actions'});
});
test('Public report: valid closed and updated actions are preserved together',async()=>{
 const actions=[closed,{accountId:rowB.accountId,status:'updated'}];assert.deepEqual((await adapt(response(200,actions))([row,rowB])).actions,actions);
});
test('Public report: unexpected HTTP, malformed JSON and thrown request never retry or expose errors',async()=>{
 for(const status of [201,400,401,403,500,503,undefined])assert.deepEqual(await adapt({...response(),status,json:()=>assert.fail() })([row]),{kind:'unknown',reason:'unexpected-http-status'});
 assert.deepEqual(await adapt({...response(),json:()=>{throw Error('private');}})([row]),{kind:'unknown',reason:'invalid-actions'});
 let calls=0;const report=createPublicReportTransport({request:async()=>{calls++;throw Object.assign(Error('private'),{status:429});}});
 assert.deepEqual(await report([row]),{kind:'unknown',reason:'request-exception'});assert.equal(calls,1);
});
