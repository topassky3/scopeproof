// R3B: backend-only invokeRemote adapter. Unwired; never accepts a browser
// request or chooses a destination dynamically. No OAuth token forwarding.
import {APP_ID} from './fresh-installation.js';
import {d35ImmutableBinding} from './d35-lifecycle.js';
import {D35_OBSERVATION_MS} from './d35-version-broker.js';
import {sameRecordValue as equal} from '../shared/record-equality.js';
import {REMOTE_KEY,REMOTE_PATH,failWire,exact,contextScope,bound,scopeOf,makeD35Message,uuid} from './d35-remote-wire.js';
export function createD35RemoteClient({getContext,invokeRemote,asApp,secret,clock=Date.now}={}){
 if([getContext,invokeRemote,asApp,clock].some(f=>typeof f!=='function'))failWire();
 const start=contextScope(getContext());let held=false,last=-1,selected;
 const time=()=>{const n=clock();if(!Number.isSafeInteger(n)||n<0||n<last)failWire();last=n;return n;};
 const current=()=>{if(!equal(contextScope(getContext()),start))failWire();};
 async function call(action,args){
  if(held)failWire();
  try{
   current();const m=makeD35Message({scope:start,action,args,secret,now:time()});
   const res=await invokeRemote(REMOTE_KEY,{path:REMOTE_PATH,method:'POST',headers:{'Content-Type':'application/json','x-scopeproof-signature':m.signature},body:m.body});
   current();if(res?.ok!==true||res.status!==200)failWire();
   const out=await res.json();current();
   if(!exact(out,['schema','nonce','value'])||out.schema!==1||out.nonce!==m.nonce)failWire();
   return structuredClone(out.value);
  }catch{held=true;failWire();}
 }
 const valid=a=>{if(!equal(scopeOf(a),start))failWire();return bound(a);};
 const confirm=async(a,observation)=>{
  try{return await call('confirm',{binding:valid(a),observation})===true;}catch{return false;}
 };
 const observe=async a=>{
  try{
   const binding=valid(a),r=await call('observe',{binding});
   if(r?.kind==='observed'&&exact(r,['kind','observation']))return await confirm(a,r.observation)?r.observation:null;
   if(r?.kind!=='reserved'||!exact(r,['kind','claim'])||!equal(scopeOf({...r.claim,appId:APP_ID}),start)||!uuid(r.claim.token)||
    !Number.isSafeInteger(r.claim.startedAt)||time()<r.claim.startedAt||time()-r.claim.startedAt>30000)failWire();
   current();const res=await asApp().requestAtlassian('/forge/installation/v1/'+APP_ID+'/'+start.environmentId+'/installation/'+start.installationId,{method:'GET'});
   current();if(res?.ok!==true||res.status!==200)failWire();
   const b=await res.json();current();
   if(b?.version!==start.version||b?.installationContext?.resourceOwner!=='jira')failWire();
   const item=await call('complete',{binding,claimToken:r.claim.token,version:b.version});
   if(!await confirm(a,item))failWire();return item;
  }catch{held=true;return null;}
 };
 return Object.freeze({readPermit:()=>call('permit',{}),
  verifyPermit:async b=>{try{const p=await call('permit',{});return equal(b,{...p,installationId:start.installationId});}catch{return false;}},
  claimPermit:async binding=>await call('claim',{binding})===true,
  verifyProvisionReceipt:async(row,binding)=>{
   try{if(selected?.phase!=='prepare'||!equal(d35ImmutableBinding(selected),binding))return false;
    return await call('receipt',{row,binding:selected})===true;}catch{return false;}
  },
  readEvidence:async(purpose,a)=>{const b=valid(a);if(selected&&!equal(selected,b))failWire();
   const e=await call('evidence',{purpose,binding:b});selected=structuredClone(b);return e;},
  versionBroker:Object.freeze({observe,confirm})});
}
