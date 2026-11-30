import { isAccountId } from './review-data.js';
import { reportInventory } from './cycle.js';
import { sameRecordValue } from '../shared/record-equality.js';

export const MAX_SCHEDULE_ACCOUNTS=500;
const MAX_BATCH=90,MAX_BYTES=220*1024;
const time=n=>Number.isSafeInteger(n)&&n>=0;
const phases=new Set(['idle','sending','pending','remediating','cycle-held']);
const CYCLE_HOLD='cycle-unverified';
const statuses=new Set(['closed','updated']);
function stamp(value){
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)||!Number.isFinite(Date.parse(value))||new Date(value).toISOString()!==value)
    throw Error('PRIVACY_SCHEDULE_TIMESTAMP');
  return Date.parse(value);
}
function validate(s){
  if(!s||s.schema!==1||!phases.has(s.phase)||!time(s.clock)||!time(s.notBefore)||
     !Array.isArray(s.entries)||s.entries.length>MAX_SCHEDULE_ACCOUNTS||
     !Array.isArray(s.batch)||!Array.isArray(s.actions)||s.batch.length>MAX_BATCH||
     Buffer.byteLength(JSON.stringify(s),'utf8')>MAX_BYTES)throw Error('PRIVACY_SCHEDULE_INVALID');
  const ids=new Set();
  for(const e of s.entries){
    if(!isAccountId(e?.accountId)||ids.has(e.accountId)||!time(e.dueAt)||stamp(e.updatedAt)>s.clock)throw Error('PRIVACY_SCHEDULE_INVALID_ENTRY');
    ids.add(e.accountId);
  }
  const batchIds=new Set();
  for(const e of s.batch){
    if(!ids.has(e?.accountId)||batchIds.has(e.accountId)||stamp(e.updatedAt)>s.clock||
      !s.entries.some(x=>x.accountId===e.accountId&&x.updatedAt===e.updatedAt))
      throw Error('PRIVACY_SCHEDULE_INVALID_BATCH');
    batchIds.add(e.accountId);
  }
  const actionIds=new Set();
  for(const e of s.actions){
    if(!batchIds.has(e?.accountId)||actionIds.has(e.accountId)||!statuses.has(e.status))
      throw Error('PRIVACY_SCHEDULE_INVALID_ACTION');
    actionIds.add(e.accountId);
  }
  if(s.reportHold!==undefined&&(s.reportHold!==CYCLE_HOLD||!['pending','remediating','cycle-held'].includes(s.phase))||
     s.phase==='cycle-held'&&s.reportHold!==CYCLE_HOLD)throw Error('PRIVACY_SCHEDULE_INVALID_HOLD');
  if(['idle','cycle-held'].includes(s.phase)&&(s.batch.length||s.actions.length)||
     s.phase==='sending'&&(!s.batch.length||s.actions.length)||
     ['pending','remediating'].includes(s.phase)&&!s.actions.length)
    throw Error('PRIVACY_SCHEDULE_INVALID_PHASE');
  return s;
}
export function newSchedule(now=Date.now()){
  return validate({schema:1,phase:'idle',clock:now,notBefore:now,entries:[],batch:[],actions:[]});
}
function idle(s){return {...s,phase:s.reportHold===CYCLE_HOLD?'cycle-held':'idle',batch:[],actions:[]};}
async function save(io,old,payload){
  validate(payload);
  return await io.compareAndSet(old,payload)===true;
}
function nowFor(clock,minimum){
  const n=clock();
  if(!time(n)||n<minimum)throw Error('PRIVACY_SCHEDULE_CLOCK');
  return n;
}
// Only a server-side caller with a verified COMPLETE inventory may supply
// this snapshot. Eventual-consistency queries alone do not prove absence.
// No runtime caller currently establishes that contract.
function reconcile(s,snapshot,now){
  if(snapshot?.complete!==true||!Array.isArray(snapshot.accounts)||snapshot.accounts.length>MAX_SCHEDULE_ACCOUNTS)
    throw Error('PRIVACY_SCHEDULE_INVENTORY_REQUIRED');
  const old=new Map(s.entries.map(e=>[e.accountId,e])),seen=new Set(),entries=[];
  for(const e of snapshot.accounts){
    if(!isAccountId(e?.accountId)||seen.has(e.accountId)||stamp(e.updatedAt)>now)
      throw Error('PRIVACY_SCHEDULE_INVALID_INVENTORY');
    seen.add(e.accountId);
    entries.push({accountId:e.accountId,updatedAt:e.updatedAt,dueAt:old.get(e.accountId)?.dueAt??now});
  }
  // Drop absent accounts only under the complete-inventory contract.
  return {...s,clock:now,entries:entries.sort((a,b)=>a.accountId.localeCompare(b.accountId))};
}
async function claim(io,old,payload){
  if(!await save(io,old,payload))return null;
  const observed=await io.read();
  if(!observed||!sameRecordValue(observed.payload,payload))throw Error('PRIVACY_SCHEDULE_CLAIM_LOST');
  return observed;
}
// Candidate per-installation scheduler; transport and complete-inventory
// authority are injected and intentionally not wired to real data.
// A held external outcome needs authorized reconciliation, not a blind retry.
export async function advanceSchedule(io,{inventory,report,remediate,clock=Date.now,maxBatch=MAX_BATCH}){
  if(!Number.isSafeInteger(maxBatch)||maxBatch<1||maxBatch>MAX_BATCH)throw Error('PRIVACY_SCHEDULE_BATCH_BUDGET');
  const old=await io.read();
  if(!old)throw Error('PRIVACY_SCHEDULE_MISSING');
  const s=validate(old.payload),now=nowFor(clock,s.clock);
  if(['sending','remediating','cycle-held'].includes(s.phase))return {status:'held'};
  if(s.phase==='pending'){
    const p={...s,phase:'remediating',clock:now};
    const owner=await claim(io,old,p);
    if(!owner)return {status:'conflict'};
    const action=p.actions[0];
    let ok;
    // True must mean installation-wide verified absence, including other
    // stores and any pending personal-data copies, not merely one CES write.
    try{ok=await remediate(structuredClone(action));}catch{return {status:'held'};}
    if(ok!==true)return {status:'held'};
    const actions=p.actions.slice(1);
    const next={...p,clock:nowFor(clock,now),phase:'pending',actions,
      entries:p.entries.filter(e=>e.accountId!==action.accountId),
      batch:p.batch.filter(e=>e.accountId!==action.accountId)};
    if(!await save(io,owner,actions.length?next:idle(next)))return {status:'held'};
    return {status:actions.length?'pending':p.reportHold===CYCLE_HOLD?'held':'idle',remediated:1};
  }
  if(now<s.notBefore)return {status:'waiting'};
  const refreshed=reconcile(s,await inventory(),now);
  const due=refreshed.entries.filter(e=>e.dueAt<=now).sort((a,b)=>a.dueAt-b.dueAt||a.accountId.localeCompare(b.accountId)).slice(0,maxBatch);
  if(!due.length){
    if(!await save(io,old,refreshed))return {status:'conflict'};
    return {status:'waiting',accounts:refreshed.entries.length};
  }
  const batch=due.map(({accountId,updatedAt})=>({accountId,updatedAt}));
  const p={...refreshed,phase:'sending',batch};
  const owner=await claim(io,old,p);
  if(!owner)return {status:'conflict'};
  let response;
  try{response=await report(structuredClone(batch));}catch{return {status:'held'};}
  // Clock failure after a response must not discard validated privacy actions.
  // Keep the last proven time; prohibit all further reports until reconciliation.
  let finished=now,clockVerified=true;
  try{finished=nowFor(clock,now);}catch{clockVerified=false;}
  if(response?.kind==='retry'){
    if(!clockVerified)return {status:'held'};
    const ms=response.retryAfterMs;
    if(!Number.isSafeInteger(ms)||ms<1000||!time(finished+ms))return {status:'held'};
    if(!await save(io,owner,idle({...p,clock:finished,notBefore:finished+ms})))return {status:'held'};
    return {status:'waiting'};
  }
  if(response?.kind!=='success')return {status:'held'};
  let actions;
  try{actions=await reportInventory(batch,async()=>response.actions);}catch{return {status:'held'};}
  const cycle=response.cycleMs;
  const verified=clockVerified&&Number.isSafeInteger(cycle)&&cycle>0&&time(finished+cycle);
  const reported=new Set(batch.map(e=>e.accountId));
  // Commit validated actions and scheduling hold together. A missing or
  // unverified interval is NOT a reason to discard a valid erase/update.
  // Anchor known deadlines to completion; never invent an unknown deadline.
  const next={...p,clock:finished,notBefore:finished,phase:'pending',actions,
    ...(verified?{}:{reportHold:CYCLE_HOLD}),
    entries:p.entries.map(e=>verified&&reported.has(e.accountId)?{...e,dueAt:finished+cycle}:e)};
  if(!await save(io,owner,actions.length?next:idle(next)))return {status:'held'};
  return {status:actions.length?'pending':verified?'idle':'held',reported:batch.length,actions:actions.length};
}

// Acknowledge only the first durable action in an interrupted remediation.
// This never sends, repeats a mutation, clears a cycle hold or reopens writes.
// The caller must prove quiescence, authority and complete absence, and supply
// a journal whose CAS is atomically fenced by the same maintenance owner.
export async function confirmInterruptedRemediation(io,{expected,verifyAbsent,clock=Date.now}={}){
  if(!expected||typeof verifyAbsent!=='function')return {status:'blocked'};
  const old=await io.read();
  if(!old||!sameRecordValue(old,expected))return {status:'held'};
  const s=validate(old.payload);
  if(s.phase!=='remediating')return {status:'held'};
  const now=nowFor(clock,s.clock),action=s.actions[0];
  if(await verifyAbsent(structuredClone(action))!==true)return {status:'held'};
  const actions=s.actions.slice(1);
  const next={...s,clock:nowFor(clock,now),phase:'pending',actions,
    entries:s.entries.filter(e=>e.accountId!==action.accountId),
    batch:s.batch.filter(e=>e.accountId!==action.accountId)};
  if(!await save(io,old,actions.length?next:idle(next)))return {status:'held'};
  return {status:'acknowledged',phase:actions.length?'pending':s.reportHold===CYCLE_HOLD?'cycle-held':'idle'};
}
