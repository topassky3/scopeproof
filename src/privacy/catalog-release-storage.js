// Offline, installation-scoped candidate. Do not import from live Forge handlers.
// Independent authority must establish fresh provisioning and exclusion of all
// historical writers. Neither empty indexes nor a callback alone proves this.
import {randomUUID} from 'node:crypto';
import {isDeepStrictEqual as equal} from 'node:util';
import {APP_ID,BOOTSTRAP_KEY} from './fresh-installation.js';
import {CATALOG_RELEASE_CONTROL as CONTROL,judgeCatalogBinding} from './catalog-release-gate.js';
import {assertCatalogReview} from './catalog-candidate.js';
import {assertMinimalWrapperSchema} from './minimal-schema.js';
import {MAX_REVIEW_BYTES} from '../review-store.js';
const JOB='scopeproof-privacy-job', REVIEW='scopeproof-review';
const NOMINAL='privacy-control:v1:reviews',QA='catalog-qa:v1:control';
const PREFIX='catalog-release:review:';
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
const rev=v=>typeof v==='string'&&/^(0|[1-9][0-9]*)$/.test(v)&&Number.isSafeInteger(Number(v));
const logical=v=>typeof v==='string'&&/^review:[1-9][0-9]{0,47}$/.test(v);
const physical=v=>typeof v==='string'&&/^catalog-release:review:[1-9][0-9]{0,47}$/.test(v);
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const fail=()=>{throw Error('CATALOG_RELEASE_HELD');};
const config={SCOPEPROOF_ACTOR_MODE:'named',SCOPEPROOF_BOOTSTRAP_MODE:'disabled',SCOPEPROOF_PRIVACY_MODE:'disabled',SCOPEPROOF_PRIVACY_WRITE_MODE:'frozen'};
const outcome=phase=>({phase,releaseReady:false,reportEligible:false,rightsComplete:false,completeInstallation:false});
export function createIsolatedCatalogReleaseIO(deps,context,env,{authorizeQa,authorizeClose}={}){
 let id;
 const mode=env?.SCOPEPROOF_CATALOG_RELEASE_MODE;
 try{
  const installationId=context.installationAri.installationId,environmentId=context.environmentAri.environmentId;
  if(context.environmentType!=='STAGING'||context.appAri.appId!==APP_ID||context.appAri.toString()!=='ari:cloud:ecosystem::app/'+APP_ID||!uuid(installationId)||!uuid(environmentId)||context.installationAri.toString()!=='ari:cloud:ecosystem::installation/'+installationId||env.SCOPEPROOF_CATALOG_RELEASE_INSTALLATION!==installationId||!Object.entries(config).every(([k,v])=>env[k]===v)||Object.keys(env).some(k=>k.startsWith('SCOPEPROOF_')&&!Object.hasOwn(config,k)&&!['SCOPEPROOF_CATALOG_RELEASE_INSTALLATION','SCOPEPROOF_CATALOG_RELEASE_MODE'].includes(k))||!['isolated-qa','close-qa'].includes(mode)||typeof authorizeClose!=='function'||(mode==='isolated-qa'&&typeof authorizeQa!=='function'))fail();
  id=Object.freeze({appId:APP_ID,installationId,environmentId});
 }catch{fail();}
 return createCatalogIO(deps,id,mode,{authorizeQa,authorizeClose});
}

// Offline judge adapter. No synthetic Forge context or translated environment:
// the explicit C2 admission is rechecked against the actual supplied context.
export function createJudgeCatalogIO(deps,context,env,{authorizeEvaluate,authorizeClose}={}){
 let binding,phase;
 try{
  try{binding=judgeCatalogBinding(context,env,'evaluate');phase='evaluate';}
  catch{binding=judgeCatalogBinding(context,env,'close');phase='close';}
  if((phase==='evaluate'&&typeof authorizeEvaluate!=='function')||(phase==='close'&&typeof authorizeClose!=='function'))fail();
 }catch{fail();}
 const allowed=async(p,fn)=>{
  try{return phase===p&&equal(binding,judgeCatalogBinding(context,env,p))&&typeof fn==='function'&&await fn(binding)===true&&equal(binding,judgeCatalogBinding(context,env,p));}catch{return false;}
 };
 return createCatalogIO(deps,binding.id,phase==='evaluate'?'isolated-qa':'close-qa',{
  authorizeQa:()=>allowed('evaluate',authorizeEvaluate),authorizeClose:()=>allowed('close',authorizeClose),
  target:binding.target,controlModule:()=>context?.moduleKey==='scopeproof-privacy-audit'
 });
}
function createCatalogIO({kvs,Filter,FilterConditions},id,mode,{authorizeQa,authorizeClose,target,controlModule}){
 const eq=FilterConditions?.equalTo??FilterConditions?.equalsTo,missing=FilterConditions?.notExists;
 if(typeof eq!=='function'||typeof missing!=='function')fail();
 const jobs=()=>kvs.entity(JOB),reviews=()=>kvs.entity(REVIEW);
 const cond=(r,t)=>new Filter().and('revision',eq.call(FilterConditions,r)).and('token',eq.call(FilterConditions,t));
 const absent=()=>new Filter().and('revision',missing.call(FilterConditions));
 const authority=async()=>{if(mode!=='isolated-qa'||await authorizeQa(id)!==true)fail();};
 const closeAuthority=async()=>{if(await authorizeClose(id)!==true)fail();};
 const key=k=>{if(!logical(k)||(target&&k!=='review:'+target.issueId))fail();return PREFIX+k.slice(7);};
 function controlOK(row){
  const p=row?.payload;
  if(!exact(row,['revision','token','payload'])||!rev(row.revision)||!uuid(row.token)||!exact(p,['schema','kind','appId','installationId','environmentId','phase','keys',...(target?['target']:[])])||p.schema!==1||p.kind!==(target?'judge-catalog':'catalog-release')||(target&&!equal(p.target,target))||!Object.entries(id).every(([k,v])=>p[k]===v)||!['frozen','qa-open','closed'].includes(p.phase)||!Array.isArray(p.keys)||p.keys.length>(target?1:20)||!p.keys.every(physical)||(target&&p.keys.some(k=>k!==PREFIX+target.issueId))||!equal(p.keys,[...new Set(p.keys)].sort())||(p.phase==='frozen'&&(row.revision!=='0'||p.keys.length!==0))||(p.phase!=='frozen'&&row.revision==='0'))fail();
  return row;
 }
 async function state(){
  await authority();
  const receipt=await jobs().get(BOOTSTRAP_KEY);
  if(!exact(receipt,['revision','token','payload'])||receipt.revision!=='0'||!uuid(receipt.token)||!equal(receipt.payload,{schema:1,kind:'install-event',...id})||await jobs().get(NOMINAL)!=null||await jobs().get(QA)!=null)fail();
  return {receipt,control:controlOK(await jobs().get(CONTROL))};
 }
 const successor=(old,phase,keys=old.payload.keys)=>{
  if(Number(old.revision)===Number.MAX_SAFE_INTEGER)fail();
  return controlOK({revision:String(Number(old.revision)+1),token:randomUUID(),payload:{...old.payload,phase,keys:[...keys].sort()}});
 };
 function fence(s){return kvs.transact().check(BOOTSTRAP_KEY,{entityName:JOB,conditions:cond(s.receipt.revision,s.receipt.token)}).check(NOMINAL,{entityName:JOB,conditions:absent()}).check(QA,{entityName:JOB,conditions:absent()});}
 async function unchanged(s){await authority();if(!equal(s.control,await jobs().get(CONTROL))||!equal(s.receipt,await jobs().get(BOOTSTRAP_KEY))||await jobs().get(NOMINAL)!=null||await jobs().get(QA)!=null)fail();}
 async function phaseChange(s,phase){
  const next=successor(s.control,phase);
  await unchanged(s);
  try{await fence(s).set(CONTROL,next,{entityName:JOB,conditions:cond(s.control.revision,s.control.token)}).execute();}catch{/* exact readback only */}
  if(!equal(next,await jobs().get(CONTROL)))fail();
  await unchanged({...s,control:next});return outcome(phase);
 }
 async function collision(k){
  const p=key(k),qa='catalog-qa:review:'+k.slice(7);
  for(const x of [k,qa,p])if(await kvs.get(x)!=null)fail();
  for(const x of [k,qa])if(await reviews().get(x)!=null)fail();
 }
 function rowOK(k,value){
  try{assertMinimalWrapperSchema(value);assertCatalogReview(value.review);
   const r=value.review;
   if((target&&(r.issueId!==target.issueId||r.issueKey!==target.issueKey||r.projectId!==target.projectId||r.projectKey!==target.projectKey))||k!==PREFIX+r.issueId||value.projectId!==r.projectId||value.issueKey!==r.issueKey||value.revision!==String(r.revision)||!rev(value.revision)||Number(value.revision)<1||!uuid(value.token)||Buffer.byteLength(JSON.stringify(value),'utf8')>MAX_REVIEW_BYTES)fail();
  }catch{fail();}
  return value;
 }
 async function lookup(s,k){
  const p=key(k);await collision(k);const value=await reviews().get(p);
  if(s.control.payload.keys.includes(p)!==(value!=null))fail();
  return value==null?undefined:rowOK(p,value);
 }
 const openState=async()=>{const s=await state();if(s.control.payload.phase!=='qa-open')fail();return s;};
 return {
  // Only synthetic isolated QA. No production release authority.
  async open(){if(target&&!controlModule())fail();const s=await state();if(s.control.payload.phase!=='frozen')fail();
   const page=await reviews().query().index('by-key').limit(1).getMany();
   const basic=await kvs.query().limit(1).getMany();
   const aux=await jobs().query().index('by-key').limit(3).getMany();
   const keys=page=>Array.isArray(page?.results)&&page.nextCursor===undefined?page.results.map(x=>x?.key).sort():null;
   if(!equal(keys(page),[])||!equal(keys(basic),[])||!equal(keys(aux),[BOOTSTRAP_KEY,CONTROL].sort()))fail();
   return phaseChange(s,'qa-open');},
  // A distinct trusted authority may close after write authority is withdrawn.
  // No receipt/nominal read is required: terminal closure only changes the
  // exact installation-bound control and cannot create or reopen review data.
  async close(){
   if(target&&!controlModule())fail();
   await closeAuthority();
   const old=controlOK(await jobs().get(CONTROL));
   if(old.payload.phase==='closed')return outcome('closed');
   const next=successor(old,'closed');
   await closeAuthority();
   if(!equal(old,await jobs().get(CONTROL)))fail();
   try{await kvs.transact().set(CONTROL,next,{entityName:JOB,conditions:cond(old.revision,old.token)}).execute();}catch{/* exact readback only */}
   if(!equal(next,await jobs().get(CONTROL)))fail();
   return outcome('closed');
  },
  async get(k){if(target)key(k);const s=await openState(),v=await lookup(s,k);await unchanged(s);return v;},
  async legacyGet(k){if(target)key(k);const s=await openState();await collision(k);await unchanged(s);return undefined;},
  async createIfAbsent(k,value){
   if(target)key(k);const s=await openState(),p=key(k),v=structuredClone(rowOK(p,value));
   if(v.revision!=='1'||s.control.payload.keys.length>=(target?1:20)||await lookup(s,k)!=null)fail();
   const next=successor(s.control,'qa-open',[...s.control.payload.keys,p]);
   await unchanged(s);
   await fence(s).set(CONTROL,next,{entityName:JOB,conditions:cond(s.control.revision,s.control.token)})
    .set(p,v,{entityName:REVIEW,conditions:absent()}).execute();
  },
  async replaceIfRevision(k,revision,value,token){
   if(target)key(k);const s=await openState(),p=key(k),v=structuredClone(rowOK(p,value)),old=await lookup(s,k);
   if(!old||!rev(revision)||!uuid(token)||old.revision!==revision||old.token!==token||Number(v.revision)!==Number(revision)+1||v.token===token)fail();
   await unchanged(s);
   await fence(s).check(CONTROL,{entityName:JOB,conditions:cond(s.control.revision,s.control.token)})
    .set(p,v,{entityName:REVIEW,conditions:cond(revision,token)}).execute();
  },
  async listPage(projectId,cursor){
   if(typeof projectId!=='string'||!/^[1-9][0-9]{0,47}$/.test(projectId)||cursor!==undefined||(target&&projectId!==target.projectId))fail();
   const s=await openState(),keys=[];
   for(const p of s.control.payload.keys){const row=await lookup(s,'review:'+p.slice(PREFIX.length));if(row.projectId===projectId)keys.push(row.issueKey);}
   await unchanged(s);return {keys};
  }
 };
}
