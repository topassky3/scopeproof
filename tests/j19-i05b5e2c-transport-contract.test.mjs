import test from 'node:test';
import assert from 'node:assert/strict';
import {createPublicReportTransport,createForgePublicReportTransport} from '../src/privacy/public-report-transport.js';
const rows=[{accountId:'synthetic-a',updatedAt:'2026-11-01T00:00:00.000Z'}];
const actions=[{accountId:'synthetic-a',status:'closed'}];
function response(status,headers,body={accounts:actions}){return {status,headers:{get:name=>headers[name]??null},json:async()=>body};}
test('E2C public transport keeps actions and accepts explicitly trusted days',async()=>{
  let calls=0;
  const transport=createPublicReportTransport({trustPresentCycleDays:true,request:async batch=>{calls++;assert.deepEqual(batch,rows);return response(200,{'Cycle-Period':'10'});}});
  assert.deepEqual(await transport(rows),{kind:'success',actions,cycleMs:864000000,cycleSource:'documented-override-days'});
  assert.equal(calls,1);
});
test('E2C missing or malformed override preserves validated actions and hold',async()=>{
  for(const headers of [{},{'Cycle-Period':'3, 4'}]){
    const transport=createPublicReportTransport({trustPresentCycleDays:true,request:async()=>response(200,headers)});
    const result=await transport(rows);assert.equal(result.kind,'success');assert.deepEqual(result.actions,actions);assert.equal(result.cycleMs,null);
  }
});
test('E2C SDK factory forwards explicit authority, without eager network',async()=>{
  let calls=0;
  const report=createForgePublicReportTransport({trustPresentCycleDays:true,asApp:()=>({requestAtlassian:async(path,init)=>{calls++;assert.equal(path,'/app/report-accounts');assert.equal(init.method,'POST');assert.deepEqual(JSON.parse(init.body),{accounts:rows});return response(204,{'Cycle-Period':'2'});}}),route:strings=>strings[0]});
  assert.equal(calls,0);assert.deepEqual(await report(rows),{kind:'success',actions:[],cycleMs:172800000,cycleSource:'documented-override-days'});assert.equal(calls,1);
});
test('E2C retry remains seconds and malformed retry never guesses',async()=>{
  for(const [raw,expected] of [['30',{kind:'retry',retryAfterMs:30000}],['x',{kind:'unknown',reason:'retry-unverified'}]]){
    const transport=createPublicReportTransport({trustPresentCycleDays:true,request:async()=>response(429,{'Retry-After':raw,'Cycle-Period':'9'})});
    assert.deepEqual(await transport(rows),expected);
  }
});
