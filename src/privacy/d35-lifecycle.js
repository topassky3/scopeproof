// D3.5E.3A: staged lifecycle candidate using the public CES transaction seam.
// Not imported by live entrypoints. No review writes or deployment authority.
import {randomUUID} from 'node:crypto';
import {admitD35Staging} from './d35-staging-authority.js';
import {d35ProvisionalMatches,d35JiraSite} from './d35-provisioning.js';
import {APP_ID,BOOTSTRAP_KEY} from './fresh-installation.js';
import {CONTROL_KEY} from './managed-writes.js';
import {KNOWN_NAMESPACE_KEYS,createNamespaceObserver} from './namespace-observation.js';
import {assertPlainMinimalJson} from './minimal-persistent-schema.js';
import {sameRecordValue as equal} from '../shared/record-equality.js';
export const D35_CONTROL_SCHEMA='minimal-v1-staging';
const JOB='scopeproof-privacy-job';
const fail=()=>{throw Error('D35_LIFECYCLE_HELD');};
const absent=x=>x===undefined||x===null;
const exact=(o,ks)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===ks.length&&ks.every(k=>Object.hasOwn(o,k));
const uuid=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(x);
const rev=x=>typeof x==='string'&&/^(0|[1-9][0-9]*)$/.test(x)&&Number.isSafeInteger(Number(x));
export const d35ImmutableBinding=a=>({appId:a.appId,environmentId:a.environmentId,installationId:a.installationId,projectId:a.projectId,projectKey:a.projectKey,issues:a.issues.map(i=>({...i})),commit:a.commit,buildDigest:a.buildDigest});
const receiptPayload=b=>({schema:1,kind:'d35-install-event',binding:b});
const wrap=(revision,payload)=>({revision,token:randomUUID(),payload});
const output=(status,phase,registered=0)=>({status,phase,registered,writesEnabled:false,releaseReady:false,reportEligible:false,rightsComplete:false,completeInstallation:false});
const blocked=()=>output('held','unconfirmed');
const knownJobs=KNOWN_NAMESPACE_KEYS.filter(([s,k])=>s==='job'&&k!==BOOTSTRAP_KEY&&k!==CONTROL_KEY).map(([,k])=>k);
export function d35ControlMatches(row,b){
 try{
  assertPlainMinimalJson(row,2048);
  return exact(row,['revision','token','payload'])&&rev(row.revision)&&uuid(row.token)&&
   exact(row.payload,['schema','binding','phase','keys'])&&row.payload.schema===D35_CONTROL_SCHEMA&&equal(row.payload.binding,b)&&
   ['frozen','open','closed'].includes(row.payload.phase)&&Array.isArray(row.payload.keys)&&row.payload.keys.length<=20&&
   row.payload.keys.every(k=>b.issues.some(i=>k==='review:'+i.id))&&new Set(row.payload.keys).size===row.payload.keys.length&&
   equal(row.payload.keys,[...row.payload.keys].sort())&&(row.payload.phase!=='frozen'||(row.revision==='0'&&row.payload.keys.length===0))&&
   (row.payload.phase==='frozen'||Number(row.revision)>0);
 }catch{return false;}
}
export function d35ReceiptMatches(row,b){
 try{assertPlainMinimalJson(row,2048);return exact(row,['revision','token','payload'])&&uuid(row.token)&&((row.revision==='0'&&equal(row.payload,receiptPayload(b)))||(row.revision==='1'&&exact(row.payload,['schema','kind','binding','capture'])&&row.payload.schema===2&&row.payload.kind==='d35-install-event'&&equal(row.payload.binding,b)&&d35ProvisionalMatches(row.payload.capture,b)));}catch{return false;}
}
export async function runD35Lifecycle(deps,{context,env,operation,event,verifyDeployment,verifyFresh,verifyProvisionReceipt}={}){
 try{
  if(!['capture','prepare','open','observe','close'].includes(operation))return blocked();
  // Actual context version and full environment ARI are documented by Forge.
  // The independent verifier still must establish deployment/artifact identity.
  const admission=async()=>{
   const a=await admitD35Staging({context,env,operation,verifyDeployment});
   if(context.appVersion!==a.version||context.environmentAri.toString()!=='ari:cloud:ecosystem::environment/'+APP_ID+'/'+a.environmentId)fail();
   return a;
  };
  const first=await admission(),b=d35ImmutableBinding(first);
  const gate=async()=>{if(!equal(first,await admission()))fail();};
  const fresh=async()=>{await gate();if(typeof verifyFresh!=='function'||await verifyFresh(structuredClone(b),operation)!==true)fail();await gate();};
  if(operation==='capture'&&(event?.id!==b.installationId||event?.app?.id!==APP_ID||(event.environment!==undefined&&event.environment?.id!==b.environmentId)))return blocked();
  if(['capture','prepare','open'].includes(operation))await fresh();
  const {kvs,Filter,FilterConditions}=deps,eq=FilterConditions?.equalTo??FilterConditions?.equalsTo,missing=FilterConditions?.notExists;
  if(typeof eq!=='function'||typeof missing!=='function'||typeof Filter!=='function')return blocked();
  const observer=createNamespaceObserver({kvs}),read=async(s,k)=>{await gate();return observer.read(s,k);};
  const readJob=k=>read('job',k);
  const condition=row=>new Filter().and('revision',eq.call(FilterConditions,row.revision)).and('token',eq.call(FilterConditions,row.token));
  const notPresent=()=>new Filter().and('revision',missing.call(FilterConditions));
  const check=(tx,key,row)=>tx.check(key,{entityName:JOB,conditions:row===undefined?notPresent():condition(row)});
  function noOtherJobChecks(tx){for(const key of knownJobs)tx=check(tx,key);return tx;}
  const commit=async tx=>{try{await tx.execute();}catch{/* exact readback only, no retry */}};
  // Two observations with exact expected job keys and direct probes, no page
  // continuation permitted. Unlisted dynamic data and concurrent KVS writes
  // are NOT excluded by these observations; independent fresh proof required.
  async function observed(receipt,control){
   const expected=new Map([[BOOTSTRAP_KEY,receipt],[CONTROL_KEY,control]]);
   for(const s of ['kvs','ces','job']){
    await gate();const p=await observer.listPage(s);
    const keys=s==='job'?[...expected].filter(([,v])=>v!==undefined).map(([k])=>k).sort():[];
    if(p.nextCursor!==undefined||!equal([...p.keys].sort(),keys))fail();
   }
   for(const [s,k] of KNOWN_NAMESPACE_KEYS){
    const v=await read(s,k),wanted=s==='job'?expected.get(k):undefined;
    if(wanted===undefined?!absent(v):!equal(v,wanted))fail();
   }
   for(const i of b.issues)for(const s of ['kvs','ces'])if(!absent(await read(s,'review:'+i.id)))fail();
   if(!absent(await read('kvs','project:'+b.projectId+':issues')))fail();
  }
  async function preflight(receipt,control){await observed(receipt,control);await fresh();await observed(receipt,control);await gate();}
  if(operation==='capture'){
   if(!absent(await readJob(CONTROL_KEY)))return blocked();
   const existing=await readJob(BOOTSTRAP_KEY);
   if(!absent(existing)){
    if(!d35ReceiptMatches(existing,b))return blocked();
    await preflight(existing,undefined);return output('captured','receipt-only');
   }
   await preflight(undefined,undefined);
   const next=wrap('0',receiptPayload(b));
   let tx=check(kvs.transact(),CONTROL_KEY);
   tx=noOtherJobChecks(tx).set(BOOTSTRAP_KEY,next,{entityName:JOB,conditions:notPresent()});
   await commit(tx);
   if(!equal(next,await readJob(BOOTSTRAP_KEY))||!absent(await readJob(CONTROL_KEY)))return blocked();
   await gate();return output('captured','receipt-only');
  }
  const control=await readJob(CONTROL_KEY);
  // Independent close intentionally does not depend on the install receipt,
  // other historical rows, or fresh provisioning authority.
  if(operation==='close'){
   if(!d35ControlMatches(control,b))return blocked();
   if(control.payload.phase==='closed'){await gate();return output('closed','closed',control.payload.keys.length);}
   if(Number(control.revision)===Number.MAX_SAFE_INTEGER)return blocked();
   const next=wrap(String(Number(control.revision)+1),{...control.payload,phase:'closed'});
   await gate();
   await commit(kvs.transact().set(CONTROL_KEY,next,{entityName:JOB,conditions:condition(control)}));
   if(!equal(next,await readJob(CONTROL_KEY)))return blocked();
   await gate();return output('closed','closed',next.payload.keys.length);
  }
  const receipt=await readJob(BOOTSTRAP_KEY);
  const provisional=operation==='prepare'&&d35ProvisionalMatches(receipt,b);
  if(!provisional&&!d35ReceiptMatches(receipt,b))return blocked();
  if(operation==='prepare'){
   if(!absent(control))return blocked();
   const verifyCapture=async()=>{
    if(provisional&&(d35JiraSite(context)!==receipt.payload.permit.cloudId||typeof verifyProvisionReceipt!=='function'||await verifyProvisionReceipt(structuredClone(receipt),structuredClone(b))!==true))fail();
    await gate();
   };
   await verifyCapture();await preflight(receipt,undefined);await verifyCapture();
   const next=wrap('0',{schema:D35_CONTROL_SCHEMA,binding:b,phase:'frozen',keys:[]});
   const finalReceipt=provisional?wrap('1',{schema:2,kind:'d35-install-event',binding:b,capture:structuredClone(receipt)}):receipt;
   let tx=provisional?kvs.transact().set(BOOTSTRAP_KEY,finalReceipt,{entityName:JOB,conditions:condition(receipt)}):check(kvs.transact(),BOOTSTRAP_KEY,receipt);
   tx=noOtherJobChecks(tx).set(CONTROL_KEY,next,{entityName:JOB,conditions:notPresent()});
   await commit(tx);
   if(!equal(next,await readJob(CONTROL_KEY))||!equal(finalReceipt,await readJob(BOOTSTRAP_KEY)))return blocked();
   await gate();return output('prepared','frozen');
  }
  if(!d35ControlMatches(control,b))return blocked();
  if(operation==='observe'){
   if(!equal(receipt,await readJob(BOOTSTRAP_KEY))||!equal(control,await readJob(CONTROL_KEY)))return blocked();
   await gate();return output('observed',control.payload.phase,control.payload.keys.length);
  }
  if(control.payload.phase!=='frozen')return blocked();
  await preflight(receipt,control);
  const next=wrap('1',{...control.payload,phase:'open'});
  let tx=check(kvs.transact(),BOOTSTRAP_KEY,receipt);
  tx=noOtherJobChecks(tx).set(CONTROL_KEY,next,{entityName:JOB,conditions:condition(control)});
  await commit(tx);
  if(!equal(next,await readJob(CONTROL_KEY))||!equal(receipt,await readJob(BOOTSTRAP_KEY)))return blocked();
  await gate();return output('opened','open');
 }catch{return blocked();}
}
