import { isAccountId } from './review-data.js';
import { reportInventory } from './cycle.js';

import { interpretCycleHeader } from './report-timing.js';
export { DEFAULT_CYCLE_MS } from './report-timing.js';
export const MAX_REPORT_BATCH=90;
const unknown=reason=>({kind:'unknown',reason});
function canonicalBatch(rows){
 if(!Array.isArray(rows)||rows.length===0||rows.length>MAX_REPORT_BATCH)throw Error('PRIVACY_TRANSPORT_BATCH');
 const seen=new Set();
 return Array.from(rows,r=>{
  if(!isAccountId(r?.accountId)||seen.has(r.accountId)||
   typeof r.updatedAt!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(r.updatedAt)||
   !Number.isFinite(Date.parse(r.updatedAt))||new Date(r.updatedAt).toISOString()!==r.updatedAt)
   throw Error('PRIVACY_TRANSPORT_ROW');
  seen.add(r.accountId);
  return {accountId:r.accountId,updatedAt:r.updatedAt};
 });
}
function readHeader(response,name){
 try{
  if(typeof response?.headers?.get!=='function')return {kind:'unreadable'};
  const value=response.headers.get(name);
  if(value===null)return {kind:'absent'};
  if(typeof value!=='string'||value.length===0||value.length>80)return {kind:'unrecognized'};
  return {kind:'present',value};
 }catch{return {kind:'unreadable'};}
}
function cycleInfo(response,trustAbsentCycle,trustPresentCycleDays){
 return interpretCycleHeader(readHeader(response,'Cycle-Period'),{trustAbsentCycle,trustPresentCycleDays});
}
function retryMs(response){
 const h=readHeader(response,'Retry-After');
 if(h.kind!=='present'||!/^\d{1,15}$/.test(h.value))return null;
 const seconds=Number(h.value),ms=seconds*1000;
 return Number.isSafeInteger(ms)&&ms>=1000?ms:null;
}
// Pure dependency-injected adapter. No automatic retry, logging, storage,
// scheduler wiring or activation. Caller must own durable claim and authority.
// A successful response with cycleMs:null retains validated actions; the
// scheduler persists them together with a durable reporting hold.
export function createPublicReportTransport({request,trustAbsentCycle=false,trustPresentCycleDays=false}={}){
 if(typeof request!=='function')throw Error('PRIVACY_TRANSPORT_REQUIRED');
 return async rows=>{
  const batch=canonicalBatch(rows);
  let response,status;
  try{response=await request(structuredClone(batch));status=response?.status;}catch{return unknown('request-exception');}
  if(status===429){
   const ms=retryMs(response);
   return ms===null?unknown('retry-unverified'):{kind:'retry',retryAfterMs:ms};
  }
  if(status!==200&&status!==204)return unknown('unexpected-http-status');
  let actions;
  try{
   if(status===204)actions=[];
   else{
    const body=await response.json();
    if(!Array.isArray(body?.accounts)||body.accounts.length===0||body.accounts.length>batch.length)
     return unknown('invalid-actions');
    actions=await reportInventory(batch,async()=>body.accounts);
   }
  }catch{return unknown('invalid-actions');}
  return {kind:'success',actions,...cycleInfo(response,trustAbsentCycle,trustPresentCycleDays)};
 };
}
// Use only public SDK methods, with precisely the Cloud-validated safe route.
// Inject SDK for testability. This factory is not imported by a live handler.
export function createForgePublicReportTransport({asApp,route,trustAbsentCycle=false,trustPresentCycleDays=false}={}){
 if(typeof asApp!=='function'||typeof route!=='function')throw Error('PRIVACY_TRANSPORT_SDK_REQUIRED');
 return createPublicReportTransport({trustAbsentCycle,trustPresentCycleDays,request:accounts=>asApp().requestAtlassian(route`/app/report-accounts`,{
  method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({accounts})
 })});
}
