import { CLOSED,fixtureAllowed } from './fixture.js';
import { sameRecordValue } from '../shared/record-equality.js';

const MODE='fixture-transport-classified';
const priorFailure={phase:'complete',result:{status:'transport-error'}};
const allowedClasses=new Set(['ProxyRequestError','NeedsAuthenticationError','ProductEndpointNotAllowedError','RequestProductNotAllowedError','NotAllowedError','FetchError','HttpError','TypeError','RangeError','Error']);
const validStatus=v=>Number.isInteger(v)&&v>=100&&v<=599;
const header=(headers,name)=>{
 const v=headers.get(name);
 if(v==null)return {kind:'absent'};
 if(typeof v==='string'&&v.length<=40&&/^(?:[0-9]+|P[0-9DTHMSW.]+)$/.test(v))return {kind:'observed',value:v};
 return {kind:'unrecognized'};
};
const validHeader=h=>h&&Object.keys(h).every(k=>['kind','value'].includes(k))&&
 (h.kind==='observed'?typeof h.value==='string'&&h.value.length<=40&&/^(?:[0-9]+|P[0-9DTHMSW.]+)$/.test(h.value):['absent','unrecognized'].includes(h.kind)&&h.value===undefined);
export function classifyTransportError(error,stage){
 const result={status:'transport-error',stage};
 try{
  const name=error?.constructor?.name;
  result.errorClass=allowedClasses.has(name)?name:'other';
  for(const code of [error?.status,error?.statusCode,error?.response?.status]){
   if(validStatus(code)){result.errorHttpStatus=code;break;}
  }
 }catch{result.errorClass='other';}
 return result;
}
function validResult(r){
 if(!r||!['complete','http-rejected','unexpected-response','transport-error','method-unavailable'].includes(r.status))return false;
 if(!Object.keys(r).every(k=>['status','stage','errorClass','errorHttpStatus','httpStatus','headersReadable','cyclePeriod','retryAfter','closed','updated'].includes(k)))return false;
 if(r.stage!==undefined&&!['request','headers','body'].includes(r.stage))return false;
 if(r.errorClass!==undefined&&r.errorClass!=='other'&&!allowedClasses.has(r.errorClass))return false;
 if(['errorHttpStatus','httpStatus'].some(k=>r[k]!==undefined&&!validStatus(r[k])))return false;
 if(r.headersReadable!==undefined&&typeof r.headersReadable!=='boolean')return false;
 if(['cyclePeriod','retryAfter'].some(k=>r[k]!==undefined&&!validHeader(r[k])))return false;
 if(['closed','updated'].some(k=>r[k]!==undefined&&![0,1].includes(r[k])))return false;
 if(r.status==='complete'&&(r.httpStatus!==200||r.headersReadable!==true||r.closed!==1||r.updated!==0||!r.cyclePeriod||!r.retryAfter))return false;
 return true;
}
// Separate one-shot regression of the documented CLOSED test account only.
// No active test account, real identity, review reads or automatic retries.
// The old receipt is required and never modified. The new receipt prevents replay.
export async function runClassifiedTransportProbe({priorJournal,journal,request},context,env){
 if(env?.SCOPEPROOF_PRIVACY_MODE!==MODE||!fixtureAllowed(context,env))return {status:'disabled'};
 const previous=await journal.read();
 if(previous){
  if(previous.payload?.phase==='complete'&&validResult(previous.payload.result))return previous.payload.result;
  return {status:'held'};
 }
 const prior=await priorJournal.read();
 if(!sameRecordValue(prior?.payload,priorFailure))return {status:'prior-not-confirmed'};
 if(!await journal.create({phase:'sending'}))return {status:'conflict'};
 const owner=await journal.read();
 if(!owner||!sameRecordValue(owner.payload,{phase:'sending'}))return {status:'held'};
 let result={status:'method-unavailable'};
 if(typeof request==='function'){
  let stage='request';
  try{
   const response=await request([{accountId:CLOSED,updatedAt:'2020-01-01T00:00:00.000Z'}]);
   result={status:'unexpected-response'};
   if(validStatus(response?.status)){
    result.httpStatus=response.status;
    result.status='http-rejected';
    stage='headers';
    result.headersReadable=typeof response.headers?.get==='function';
    if(result.headersReadable){
     result.cyclePeriod=header(response.headers,'Cycle-Period');
     result.retryAfter=header(response.headers,'Retry-After');
    }
    if(response.status===200||response.status===204){
     result.status='unexpected-response';
     stage='body';
     const actions=response.status===204?[]:(await response.json()).accounts;
     if(Array.isArray(actions)&&actions.length===1&&actions[0]?.accountId===CLOSED&&actions[0]?.status==='closed'){
      result.closed=1;result.updated=0;
      if(response.status===200&&result.headersReadable)result.status='complete';
     }else if(Array.isArray(actions)&&actions.length===0){result.closed=0;result.updated=0;}
    }
   }
  }catch(error){
   // Preserve only already sanitized fields and allowlisted error classification.
   // In particular never store error.message, stack, reason, body or URL.
   result={...result,...classifyTransportError(error,stage)};
  }
 }
 if(!validResult(result))return {status:'held'};
 if(!await journal.compareAndSet(owner,{phase:'complete',result}))return {status:'held'};
 return result;
}
