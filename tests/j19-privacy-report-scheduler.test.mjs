import test from 'node:test';
import assert from 'node:assert/strict';
import { newSchedule,advanceSchedule,MAX_SCHEDULE_ACCOUNTS } from '../src/privacy/report-scheduler.js';
import { sameRecordValue } from '../src/shared/record-equality.js';
const T=Date.parse('2026-11-29T00:00:00.000Z'),DAY=86400000;
const account=(i)=>({accountId:'synthetic:'+String(i).padStart(4,'0'),updatedAt:'2020-01-01T00:00:00.000Z'});
function mock(n=1){
 let state={revision:'0',token:'0',payload:newSchedule(T)},now=T,accounts=Array.from({length:n},(_,i)=>account(i)),calls=[],actions=[],behavior;
 const io={read:async()=>structuredClone(state),compareAndSet:async(old,payload)=>{
  if(!sameRecordValue(old,state))return false;
  const next=String(Number(state.revision)+1);state={revision:next,token:next,payload:structuredClone(payload)};return true;
 }};
 const deps={clock:()=>now,inventory:async()=>({complete:true,accounts:structuredClone(accounts)}),
 report:async(batch)=>{calls.push(batch);return behavior?behavior(batch):{kind:'success',cycleMs:7*DAY,actions:[]};},
 remediate:async(action)=>{actions.push(action);accounts=accounts.filter(e=>e.accountId!==action.accountId);return true;}};
 return {io,deps,tick:()=>advanceSchedule(io,deps),get state(){return state.payload},get calls(){return calls},get actions(){return actions},
  time:n=>{now=n;},accounts:a=>{accounts=a;},report:f=>{behavior=f;}};
}
test('Scheduler: recurring per-account deadlines and no early reports',async()=>{
 const m=mock();assert.equal((await m.tick()).reported,1);
 m.time(T+7*DAY-1);assert.equal((await m.tick()).status,'waiting');assert.equal(m.calls.length,1);
 m.time(T+7*DAY);assert.equal((await m.tick()).reported,1);assert.equal(m.calls.length,2);
});
test('Scheduler: 181 accounts partitioned across persisted 90/90/1 batches',async()=>{
 const m=mock(181);for(let i=0;i<3;i++)await m.tick();await m.tick();
 assert.deepEqual(m.calls.map(x=>x.length),[90,90,1]);
 assert.equal(new Set(m.calls.flat().map(x=>x.accountId)).size,181);
});
test('Scheduler: response cycle override measured after response',async()=>{
 const m=mock();m.report(async()=>{m.time(T+500);return {kind:'success',cycleMs:2*DAY,actions:[]};});
 await m.tick();assert.equal(m.state.entries[0].dueAt,T+500+2*DAY);
 m.time(T+2*DAY);await m.tick();assert.equal(m.calls.length,1);
});
test('Scheduler: new account gets immediate first report, existing account retains due date',async()=>{
 const m=mock();await m.tick();m.time(T+1000);m.accounts([account(0),account(1)]);await m.tick();
 assert.deepEqual(m.calls[1],[account(1)]);assert.equal(m.state.entries[0].dueAt,T+7*DAY);
});
test('Scheduler: changed data age does not reset reporting interval',async()=>{
 const m=mock();await m.tick();m.accounts([{...account(0),updatedAt:'2021-01-01T00:00:00.000Z'}]);await m.tick();
 assert.equal(m.calls.length,1);assert.equal(m.state.entries[0].dueAt,T+7*DAY);
 assert.equal(m.state.entries[0].updatedAt,'2021-01-01T00:00:00.000Z');
});
test('Scheduler: complete verified inventory removes absent account metadata',async()=>{
 const m=mock();await m.tick();m.accounts([]);await m.tick();assert.deepEqual(m.state.entries,[]);
});
test('Scheduler: incomplete, duplicated or over-budget inventories never report',async()=>{
 const m=mock();m.deps.inventory=async()=>({complete:false,accounts:[account(0)]});
 await assert.rejects(m.tick(),/INVENTORY_REQUIRED/);
 m.deps.inventory=async()=>({complete:true,accounts:[account(0),account(0)]});await assert.rejects(m.tick(),/INVALID_INVENTORY/);
 m.deps.inventory=async()=>({complete:true,accounts:Array.from({length:MAX_SCHEDULE_ACCOUNTS+1},(_,i)=>account(i))});
 await assert.rejects(m.tick(),/INVENTORY_REQUIRED/);assert.equal(m.calls.length,0);
});
test('Scheduler: simultaneous invocations admit one external report',async()=>{
 const m=mock();await Promise.all([m.tick(),m.tick(),m.tick()]);assert.equal(m.calls.length,1);
});
test('Scheduler: rate rejection respects retry delay including response duration',async()=>{
 const m=mock();m.report(async()=>{m.time(T+500);return {kind:'retry',retryAfterMs:1000};});
 await m.tick();assert.equal(m.state.notBefore,T+1500);m.time(T+1499);await m.tick();assert.equal(m.calls.length,1);
 m.time(T+1500);m.report(async()=>({kind:'success',cycleMs:DAY,actions:[]}));await m.tick();assert.equal(m.calls.length,2);
});
test('Scheduler: uncertain report and missing cycle hold without retry',async()=>{
 for(const f of [async()=>{throw Error('network');},async()=>({kind:'success',actions:[]})]){
  const m=mock();m.report(f);assert.equal((await m.tick()).status,'held');m.time(T+10*DAY);assert.equal((await m.tick()).status,'held');assert.equal(m.calls.length,1);
 }
});
test('Scheduler: foreign actions never reach remediation',async()=>{
 const m=mock();m.report(async()=>({kind:'success',cycleMs:DAY,actions:[{accountId:'foreign',status:'closed'}]}));
 assert.equal((await m.tick()).status,'held');await m.tick();assert.equal(m.actions.length,0);
});
test('Scheduler: pending closed and updated actions persist across invocations; remove metadata only on verified remediation',async()=>{
 const m=mock(3);m.report(async()=>({kind:'success',cycleMs:DAY,actions:[{accountId:account(0).accountId,status:'closed'},{accountId:account(1).accountId,status:'updated'}]}));
 assert.equal((await m.tick()).status,'pending');assert.equal(m.state.entries.length,3);
 await m.tick();assert.equal(m.state.entries.length,2);assert.equal(m.state.phase,'pending');
 await m.tick();assert.equal(m.state.entries.length,1);assert.equal(m.state.phase,'idle');assert.deepEqual(m.state.batch,[]);
 assert.equal(m.calls.length,1);assert.equal(m.actions.length,2);
});
test('Scheduler: interrupted or unverified remediation holds identity and never acknowledges',async()=>{
 const m=mock();m.report(async()=>({kind:'success',cycleMs:DAY,actions:[{accountId:account(0).accountId,status:'closed'}]}));
 await m.tick();m.deps.remediate=async()=>false;assert.equal((await m.tick()).status,'held');
 assert.equal(m.state.entries.length,1);assert.equal(m.state.phase,'remediating');assert.equal((await m.tick()).status,'held');
});
test('Scheduler: malformed timestamps and backward clock are rejected before network',async()=>{
 const m=mock();m.accounts([{...account(0),updatedAt:'2020-01-01'}]);await assert.rejects(m.tick(),/TIMESTAMP/);
 m.time(T-1);await assert.rejects(m.tick(),/CLOCK/);assert.equal(m.calls.length,0);
});
