// Single-issue, installation-bound staging QA. Never a production writer.
// Catalog uses a separate key prefix in the existing CES entity; no migration,
// deletion, personal-data reporting, app registration or nominal registry edits.
import {randomUUID} from 'node:crypto';
import {APP_ID,BOOTSTRAP_KEY} from './fresh-installation.js';
import {CONTROL_KEY as NOMINAL_CONTROL} from './managed-writes.js';
import {sameRecordValue} from '../shared/record-equality.js';
import {assertMinimalWrapperSchema} from './minimal-schema.js';
import {assertCatalogReview} from './catalog-candidate.js';
import {createCatalogStore} from './catalog-store.js';
import {createCatalogResolverHandlers} from './catalog-resolver.js';

const INSTALL='1cde5a1c-3781-4000-aeab-ffecd31f2f5e';
const ENV='4f7a092a-16b1-4ac7-a55f-d295a92b4754';
const JOB='scopeproof-privacy-job',REVIEW='scopeproof-review';
export const CATALOG_QA_CONTROL='catalog-qa:v1:control';
const UUID=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
const absent=v=>v==null;
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const blocked=()=>{throw Error('CATALOG_QA_BLOCKED');};
const held=()=>{throw Error('CATALOG_QA_HELD');};
const allowedKeys=new Set(['SCOPEPROOF_ACTOR_MODE','SCOPEPROOF_BOOTSTRAP_MODE','SCOPEPROOF_PRIVACY_MODE','SCOPEPROOF_PRIVACY_WRITE_MODE','SCOPEPROOF_CATALOG_QA_MODE','SCOPEPROOF_CATALOG_QA_TARGET']);
export function catalogQaConfig(context,env){
 try{
  if(context.environmentType.toUpperCase()!=='STAGING'||context.appAri.appId!==APP_ID||
   context.appAri.toString()!=='ari:cloud:ecosystem::app/'+APP_ID||
   context.installationAri.installationId!==INSTALL||
   context.installationAri.toString()!=='ari:cloud:ecosystem::installation/'+INSTALL||
   context.environmentAri.environmentId!==ENV||
   env.SCOPEPROOF_ACTOR_MODE!=='named'||env.SCOPEPROOF_BOOTSTRAP_MODE!=='disabled'||
   env.SCOPEPROOF_PRIVACY_MODE!=='disabled'||env.SCOPEPROOF_PRIVACY_WRITE_MODE!=='frozen'||
   Object.keys(env).some(k=>k.startsWith('SCOPEPROOF_')&&!allowedKeys.has(k)))return blocked();
  const mode=env.SCOPEPROOF_CATALOG_QA_MODE;
  const parts=/^(10203):([1-9][0-9]{0,47}):(SPS-[1-9][0-9]{0,8})$/.exec(env.SCOPEPROOF_CATALOG_QA_TARGET??'');
  if(!['active','close'].includes(mode)||!parts||parts[3]==='SPS-1')return blocked();
  return Object.freeze({mode,projectId:parts[1],issueId:parts[2],issueKey:parts[3]});
 }catch{return blocked();}
}
const payload=(c,phase)=>({schema:1,kind:'catalog-qa',appId:APP_ID,installationId:INSTALL,environmentId:ENV,projectId:c.projectId,issueId:c.issueId,issueKey:c.issueKey,phase});
const validControl=(row,c)=>exact(row,['revision','token','payload'])&&UUID(row.token)&&
 (row.revision==='0'&&sameRecordValue(row.payload,payload(c,'open'))||row.revision==='1'&&sameRecordValue(row.payload,payload(c,'closed')));
function receiptMatches(row){
 return exact(row,['revision','token','payload'])&&row.revision==='0'&&UUID(row.token)&&
 sameRecordValue(row.payload,{schema:1,kind:'install-event',appId:APP_ID,installationId:INSTALL,environmentId:ENV});
}
const nominalKey=c=>'review:'+c.issueId;
export const catalogQaReviewKey=c=>'catalog-qa:review:'+c.issueId;
const scope=(issue,c)=>issue?.id===c.issueId&&issue?.key===c.issueKey&&issue?.projectId===c.projectId&&issue?.projectKey==='SPS';
function createIO({kvs,Filter,FilterConditions},c){
 const eq=FilterConditions?.equalTo??FilterConditions?.equalsTo,missing=FilterConditions?.notExists;
 if(typeof eq!=='function'||typeof missing!=='function')return blocked();
 const jobs=()=>kvs.entity(JOB),reviews=()=>kvs.entity(REVIEW);
 const cond=(r,t)=>new Filter().and('revision',eq.call(FilterConditions,r)).and('token',eq.call(FilterConditions,t));
 const noRevision=()=>new Filter().and('revision',missing.call(FilterConditions));
 const read=()=>jobs().get(CATALOG_QA_CONTROL);
 const k=catalogQaReviewKey(c);
 async function historical(){
  if(!receiptMatches(await jobs().get(BOOTSTRAP_KEY)))return held();
  const nominal=await jobs().get(NOMINAL_CONTROL);
  if(!exact(nominal,['revision','token','payload'])||!UUID(nominal.token)||
   !exact(nominal.payload,['schema','phase','keys'])||nominal.payload.schema!==1||
   nominal.payload.phase!=='open'||!Array.isArray(nominal.payload.keys)||
   nominal.payload.keys.includes(nominalKey(c)))return held();
  if(!absent(await reviews().get(nominalKey(c)))||!absent(await kvs.get(nominalKey(c)))||
   !absent(await kvs.get(k)))return held();
 }
 async function control(){
  await historical();
  const row=await read();
  if(!validControl(row,c))return held();
  return row;
 }
 async function open(){
  if(c.mode!=='active')return blocked();
  const r=await control();if(r.payload.phase!=='open')return blocked();return r;
 }
 function targetKey(key){if(key!==nominalKey(c))return blocked();}
 function validateValue(value,rev){
  assertMinimalWrapperSchema(value);assertCatalogReview(value.review);
  if(!UUID(value.token)||value.projectId!==c.projectId||value.issueKey!==c.issueKey||
   value.review.issueId!==c.issueId||value.review.projectId!==c.projectId||
   value.review.issueKey!==c.issueKey||value.review.projectKey!=='SPS'||
   value.revision!==String(value.review.revision)||value.revision!==String(rev))return held();
 }
 return {
  read,control,open,historical,
  async initialize(){
   await historical();
   const old=await read();
   if(!absent(old)){if(!validControl(old,c))return held();return old;}
   if(c.mode!=='active'||!absent(await reviews().get(k)))return held();
   const value={revision:'0',token:randomUUID(),payload:payload(c,'open')};
   // The control and the separate record's absence are checked together.
   try{await kvs.transact().check(k,{entityName:REVIEW,conditions:noRevision()})
    .set(CATALOG_QA_CONTROL,value,{entityName:JOB,conditions:noRevision()}).execute();}catch{/* exact readback below */}
   const observed=await read();
   if(!validControl(observed,c))return held();
   return observed; // a concurrent valid initialization is harmless
  },
  async close(){
   // Closure must work even when historical checks fail. It never opens or deletes.
   const old=await read();
   if(!validControl(old,c))return held();
   if(old.payload.phase==='closed')return old;
   const value={revision:'1',token:randomUUID(),payload:payload(c,'closed')};
   try{await kvs.transact().set(CATALOG_QA_CONTROL,value,{entityName:JOB,conditions:cond(old.revision,old.token)}).execute();}catch{/* exact readback below */}
   const observed=await read();
   if(!validControl(observed,c)||observed.payload.phase!=='closed')return held();return observed;
  },
  async get(key){targetKey(key);await control();return reviews().get(k);},
  async legacyGet(key){targetKey(key);await historical();return undefined;},
  async createIfAbsent(key,value){
   targetKey(key);validateValue(value,1);const owner=await open();
   await kvs.transact().check(CATALOG_QA_CONTROL,{entityName:JOB,conditions:cond(owner.revision,owner.token)})
    .set(k,value,{entityName:REVIEW,conditions:noRevision()}).execute();
  },
  async replaceIfRevision(key,revision,value,token){
   targetKey(key);
   if(!/^[1-9][0-9]*$/.test(revision)||!Number.isSafeInteger(Number(revision))||!UUID(token))return held();
   validateValue(value,Number(revision)+1);const owner=await open();
   await kvs.transact().check(CATALOG_QA_CONTROL,{entityName:JOB,conditions:cond(owner.revision,owner.token)})
    .set(k,value,{entityName:REVIEW,conditions:cond(revision,token)}).execute();
  },
  async listPage(projectId,cursor){
   if(projectId!==c.projectId||cursor!==undefined)return blocked();
   await control();return {keys:absent(await reviews().get(k))?[]:[c.issueKey]};
  }
 };
}
export async function runCatalogQaControl(deps,context,env){
 try{
  if(context?.moduleKey!=='scopeproof-privacy-audit')return blocked();
  const c=catalogQaConfig(context,env),io=createIO(deps,c);
  const row=c.mode==='close'?await io.close():await io.initialize();
  return {status:row.payload.phase==='closed'?'closed':'open',releaseReady:false,reportEligible:false,scope:'one-synthetic-issue'};
 }catch{return {status:'held',releaseReady:false,reportEligible:false};}
}
export function createCatalogQaHandlers(deps,context,env){
 const c=catalogQaConfig(context,env),io=createIO(deps,c);
 const store=createCatalogStore(io,{writeMode:c.mode==='active'?'isolated-test':'frozen',authorizeWrite:async issue=>{
  if(!scope(issue,c))return false;await io.open();return true;
 }});
 const guard=issue=>{if(!scope(issue,c))return blocked();};
 const scoped={
  async getReview(issue){guard(issue);const data=await store.getReview(issue);const row=await io.control();return {...data,catalogMode:'staging-qa',catalogWritesEnabled:c.mode==='active'&&row.payload.phase==='open'};},
  async command(issue,command){guard(issue);return {...await store.command(issue,command),catalogMode:'staging-qa'};},
  async row(issue){guard(issue);return store.row(issue);},
  async candidateKeys(projectId){if(projectId!==c.projectId)return [];return store.candidateKeys(projectId);}
 };
 return createCatalogResolverHandlers({...deps,store:scoped});
}
