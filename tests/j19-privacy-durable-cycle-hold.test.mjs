import test from 'node:test';
import assert from 'node:assert/strict';
import {newSchedule,advanceSchedule} from '../src/privacy/report-scheduler.js';
import {createPublicReportTransport,DEFAULT_CYCLE_MS} from '../src/privacy/public-report-transport.js';
import {sameRecordValue} from '../src/shared/record-equality.js';
const T=Date.parse('2026-11-29T00:00:00.000Z');
const rows=['synthetic:a','synthetic:b','synthetic:c'].map(accountId=>({accountId,updatedAt:'2020-01-01T00:00:00.000Z'}));
const actions=[{accountId:rows[0].accountId,status:'closed'},{accountId:rows[1].accountId,status:'updated'}];
const response=(status=200,accounts=actions,headers={})=>({status,headers:{get:k=>headers[k]??null},json:async()=>({accounts})});
function setup(resp=response(),opts={}){
 let stored={revision:'0',token:'0',payload:newSchedule(T)},now=T,inventory=structuredClone(rows),calls=0,remediations=[],failSave=false;
 const io={read:async()=>structuredClone(stored),compareAndSet:async(old,payload)=>{
  if(!sameRecordValue(old,stored)||failSave&&payload.phase!=='sending')return false;
  const revision=String(Number(old.revision)+1);stored={revision,token:revision,payload:structuredClone(payload)};return true;
 }};
 const report=createPublicReportTransport({trustAbsentCycle:opts.trusted===true,request:async()=>{
  calls++;if(opts.clockBack)now=T-1;
  return resp;
 }});
 const deps={clock:()=>now,inventory:async()=>({complete:true,accounts:structuredClone(inventory)}),report,
  remediate:async action=>{remediations.push(action);inventory=inventory.filter(e=>e.accountId!==action.accountId);return true;}};
 return {io,deps,tick:()=>advanceSchedule(io,deps),get state(){return stored.payload},get calls(){return calls},get remediations(){return remediations},
  time:v=>now=v,replace:s=>stored={...stored,payload:structuredClone(s)},failSave:()=>failSave=true};
}
test('Durable cycle hold: real adapter preserves both actions before remediation, then no further sends',async()=>{
 const m=setup();assert.deepEqual(await m.tick(),{status:'pending',reported:3,actions:2});
 assert.equal(m.state.reportHold,'cycle-unverified');assert.deepEqual(m.state.actions,actions);assert.equal(m.remediations.length,0);
 assert.equal((await m.tick()).status,'pending');assert.deepEqual(m.state.actions,[actions[1]]);
 assert.ok(!JSON.stringify(m.state).includes('synthetic:a'));
 assert.deepEqual(await m.tick(),{status:'held',remediated:1});assert.equal(m.state.phase,'cycle-held');
 assert.deepEqual(m.state.actions,[]);assert.deepEqual(m.state.batch,[]);assert.ok(!JSON.stringify(m.state).includes('synthetic:b'));
 m.time(T+30*DEFAULT_CYCLE_MS);assert.equal((await m.tick()).status,'held');assert.equal(m.calls,1);
});
test('Durable cycle hold: 204 without trusted cycle commits hold, no remediation or later inventory',async()=>{
 const m=setup(response(204));assert.equal((await m.tick()).status,'held');assert.equal(m.state.phase,'cycle-held');
 m.deps.inventory=()=>assert.fail('inventory');m.time(T+DEFAULT_CYCLE_MS);assert.equal((await m.tick()).status,'held');assert.equal(m.calls,1);assert.equal(m.remediations.length,0);
});
test('Durable cycle hold: unverified override remains blocked even when absence is trusted',async()=>{
 const m=setup(response(200,actions,{'Cycle-Period':'604800'}),{trusted:true});
 await m.tick();assert.equal(m.state.reportHold,'cycle-unverified');assert.deepEqual(m.state.actions,actions);
 await m.tick();await m.tick();assert.equal(m.state.phase,'cycle-held');assert.equal(m.calls,1);
});
test('Durable cycle hold: trusted default preserves existing scheduling semantics',async()=>{
 const m=setup(response(200,[actions[0]]),{trusted:true});await m.tick();
 assert.equal(m.state.reportHold,undefined);assert.equal(m.state.entries[2].dueAt,T+DEFAULT_CYCLE_MS);
 assert.equal((await m.tick()).status,'idle');assert.equal(m.state.phase,'idle');assert.equal((await m.tick()).status,'waiting');assert.equal(m.calls,1);
});
test('Durable cycle hold: unsuccessful remediation preserves action and reporting hold',async()=>{
 const m=setup();await m.tick();m.deps.remediate=async()=>false;
 assert.equal((await m.tick()).status,'held');assert.equal(m.state.phase,'remediating');
 assert.equal(m.state.reportHold,'cycle-unverified');assert.deepEqual(m.state.actions,actions);
 assert.equal((await m.tick()).status,'held');assert.equal(m.calls,1);
});
test('Durable cycle hold: concurrent workers and recreated dependencies preserve one send and ordered actions',async()=>{
 const m=setup();await Promise.all([m.tick(),m.tick(),m.tick()]);assert.equal(m.calls,1);assert.deepEqual(m.state.actions,actions);
 const deps={...m.deps,report:()=>assert.fail('report')};
 await Promise.all([advanceSchedule(m.io,deps),advanceSchedule(m.io,deps)]);
 assert.equal(m.remediations.length,1);assert.equal((await advanceSchedule(m.io,deps)).status,'held');assert.deepEqual(m.remediations,actions);
});
test('Durable cycle hold: failed response persistence holds sending without claiming action receipt',async()=>{
 const m=setup();m.failSave();assert.equal((await m.tick()).status,'held');assert.equal(m.state.phase,'sending');
 assert.equal(m.state.reportHold,undefined);assert.deepEqual(m.state.actions,[]);
 assert.equal((await m.tick()).status,'held');assert.equal(m.calls,1);assert.equal(m.remediations.length,0);
});
test('Durable cycle hold: post-response backward clock does not discard valid actions',async()=>{
 const m=setup(response(),{clockBack:true,trusted:true});assert.equal((await m.tick()).status,'pending');
 assert.equal(m.state.clock,T);assert.deepEqual(m.state.actions,actions);assert.equal(m.state.reportHold,'cycle-unverified');
 m.time(T);await m.tick();await m.tick();assert.equal(m.state.phase,'cycle-held');assert.equal(m.calls,1);
});
test('Durable cycle hold: inconsistent hold fields and phases fail closed before network',async()=>{
 for(const patch of [{phase:'cycle-held'},{reportHold:'cycle-unverified'},{phase:'cycle-held',reportHold:'bogus'},{phase:'cycle-held',reportHold:'cycle-unverified',batch:[rows[0]]}]){
 const m=setup();m.replace({...m.state,...patch});await assert.rejects(m.tick(),/PRIVACY_SCHEDULE_INVALID/);assert.equal(m.calls,0);
 }
});
test('Durable cycle hold: unknown or foreign response cannot authorize remediation',async()=>{
 for(const resp of [response(500),response(200,[{accountId:'foreign',status:'closed'}])]){
 const m=setup(resp);assert.equal((await m.tick()).status,'held');assert.equal(m.state.phase,'sending');
 assert.deepEqual(m.state.actions,[]);assert.equal((await m.tick()).status,'held');assert.equal(m.calls,1);
 }
});
