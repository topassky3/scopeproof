import { ACTIVE,CLOSED,fixtureAllowed } from './fixture.js';
import { reportInventory } from './cycle.js';
import { sameRecordValue } from '../shared/record-equality.js';

const accounts=Object.freeze([ACTIVE,CLOSED].map(accountId=>Object.freeze({accountId,updatedAt:'2020-01-01T00:00:00.000Z'})));
const header=(headers,name)=>{
 const v=headers.get(name);
 if(v===null)return {kind:'absent'};
 // Preserve only bounded numeric or duration-shaped strings. Never log
 // arbitrary header content. Cycle-Period units are not inferred here.
 if(typeof v==='string'&&v.length<=40&&/^(?:[0-9]+|P[0-9DTHMSW.]+)$/.test(v))return {kind:'observed',value:v};
 return {kind:'unrecognized'};
};
const resultOK=r=>r&&['complete','http-rejected','unexpected-response','transport-error','method-unavailable'].includes(r.status)&&
 Object.keys(r).every(k=>['status','httpStatus','headersReadable','cyclePeriod','retryAfter','closed','updated'].includes(k))&&
 (r.httpStatus===undefined||Number.isInteger(r.httpStatus)&&r.httpStatus>=100&&r.httpStatus<=599)&&
 (r.headersReadable===undefined||typeof r.headersReadable==='boolean')&&
 ['cyclePeriod','retryAfter'].every(k=>r[k]===undefined||(['absent','observed','unrecognized'].includes(r[k]?.kind)&&
 Object.keys(r[k]).every(x=>['kind','value'].includes(x))&&
 (r[k].kind==='observed'?typeof r[k].value==='string'&&r[k].value.length<=40&&/^(?:[0-9]+|P[0-9DTHMSW.]+)$/.test(r[k].value):r[k].value===undefined)))&&
 ['closed','updated'].every(k=>r[k]===undefined||[0,1,2].includes(r[k]));
// Only the two documented test accounts, one POST per durable receipt.
// No actual review or personal data store is read or mutated by this probe.
export async function runTransportProbe({journal,request},context,env){
 if(env?.SCOPEPROOF_PRIVACY_MODE!=='fixture-transport'||!fixtureAllowed(context,env))return {status:'disabled'};
 const previous=await journal.read();
 if(previous){
  if(previous.payload?.phase==='complete'&&resultOK(previous.payload.result))return previous.payload.result;
  return {status:'held'};
 }
 if(!await journal.create({phase:'sending'}))return {status:'conflict'};
 const owner=await journal.read();
 if(!owner||!sameRecordValue(owner.payload,{phase:'sending'}))return {status:'held'};
 let result={status:'method-unavailable'};
 if(typeof request==='function'){
  result={status:'transport-error'};
  try{
   const response=await request(structuredClone(accounts));
   const httpStatus=response?.status;
   if(Number.isInteger(httpStatus)&&httpStatus>=100&&httpStatus<=599){
    result={status:'http-rejected',httpStatus,headersReadable:typeof response.headers?.get==='function'};
    if(result.headersReadable){
     result.cyclePeriod=header(response.headers,'Cycle-Period');
     result.retryAfter=header(response.headers,'Retry-After');
    }
    if(httpStatus===200||httpStatus===204){
     result.status='unexpected-response';
     const actions=await reportInventory(accounts,async()=>httpStatus===204?[]:(await response.json()).accounts);
     result.closed=actions.filter(a=>a.status==='closed').length;
     result.updated=actions.filter(a=>a.status==='updated').length;
     if(httpStatus===200&&actions.length===1&&actions[0].accountId===CLOSED&&actions[0].status==='closed'&&result.headersReadable)
      result.status='complete';
    }
   }
  }catch{/* never log raw errors or responses; retain sanitized outcome */}
 }
 if(!resultOK(result))return {status:'held'};
 if(!await journal.compareAndSet(owner,{phase:'complete',result}))return {status:'held'};
 return result;
}
