// R6.5H: isolated Judge Release integration core. No live caller or positive
// release authority. Never use a client assertion as release/freshness proof.
import {randomUUID} from 'node:crypto';
import {APP_ID} from './fresh-installation.js';
import {createCatalogStore} from './catalog-store.js';
import {catalogIssue,assertCatalogReview} from './catalog-candidate.js';
import {inspectMinimalAdmission,MINIMAL_ADMISSION_LIMITS} from './minimal-admission.js';
import {assertPlainMinimalJson} from './minimal-persistent-schema.js';
import {createNamespaceObserver,KNOWN_NAMESPACE_KEYS} from './namespace-observation.js';
import {sameRecordValue as equal} from '../shared/record-equality.js';

export const RECEIPT='judge-release:v1:installation';
export const CONTROL='judge-release:v1:control';
export const PREFIX='judge-release:v1:review:';
const JOB='scopeproof-privacy-job', REVIEW='scopeproof-review';
const OLD=[...new Set([...KNOWN_NAMESPACE_KEYS.filter(([s])=>s==='job').map(([,k])=>k),
 'privacy-native:v1:policy','final-evaluation:v1:installation','final-evaluation:v1:control'])];
const MODULES=['scopeproof-project','scopeproof-issue','main-resolver'];
const absent=x=>x==null;
const fail=()=>{throw Error('JUDGE_RELEASE_HELD');};
const uuid=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x);
const numeric=x=>typeof x==='string'&&/^[1-9][0-9]{0,47}$/.test(x);
const issueKey=x=>typeof x==='string'&&/^[A-Z][A-Z0-9_]{0,30}-[1-9][0-9]{0,8}$/.test(x);
const projectKey=x=>typeof x==='string'&&/^[A-Z][A-Z0-9_]{0,30}$/.test(x);
const logical=x=>typeof x==='string'&&/^review:[1-9][0-9]{0,47}$/.test(x);
const exact=(x,ks)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===ks.length&&ks.every(k=>Object.hasOwn(x,k));
const rev=x=>typeof x==='string'&&/^(0|[1-9][0-9]*)$/.test(x)&&Number.isSafeInteger(Number(x));
const version=x=>typeof x==='string'&&/^(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})$/.test(x);
const row=(revision,payload)=>({revision:String(revision),token:randomUUID(),payload});
const rowOK=r=>exact(r,['revision','token','payload'])&&rev(r.revision)&&uuid(r.token);
const policyOK=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
function identity(c){
 const a=c?.appAri,e=c?.environmentAri,i=c?.installationAri,x=c?.installation;
 if(c?.environmentType!=='PRODUCTION'||a?.appId!==APP_ID||a.toString()!=='ari:cloud:ecosystem::app/'+APP_ID||
 !uuid(e?.environmentId)||e.toString()!=='ari:cloud:ecosystem::environment/'+APP_ID+'/'+e.environmentId||
 !uuid(i?.installationId)||i.toString()!=='ari:cloud:ecosystem::installation/'+i.installationId||
 x?.ari?.installationId!==i.installationId||x.ari.toString()!==i.toString()||
 !Array.isArray(x.contexts)||x.contexts.length!==1||x.contexts[0]?.resourceOwner!=='jira'||
 !uuid(x.contexts[0].cloudId)||!uuid(c.invocationId)||!version(c.appVersion))fail();
 return {appId:APP_ID,environmentId:e.environmentId,installationId:i.installationId,cloudId:x.contexts[0].cloudId,version:c.appVersion,moduleKey:c.moduleKey,invocationId:c.invocationId};
}
const binding=i=>({appId:i.appId,environmentId:i.environmentId,installationId:i.installationId,cloudId:i.cloudId});
const snapshot=x=>structuredClone(x);
export function createJudgeReleaseCore({deps,getContext,authorizeRelease,authorizeFresh,policyDigest}={}){
 // The policy digest and both callbacks are backend-owned inputs. This seam
 // is deliberately not composed into Forge; tests inject synthetic proof.
 if(!policyOK(policyDigest)||typeof getContext!=='function'||typeof authorizeRelease!=='function'||typeof authorizeFresh!=='function')fail();
 const {kvs,Filter,FilterConditions,api,route}=deps??{};
 const eq=FilterConditions?.equalTo??FilterConditions?.equalsTo;
 if(typeof eq!=='function'||typeof FilterConditions?.notExists!=='function'||typeof Filter!=='function'||
 typeof kvs?.transact!=='function'||typeof api?.asUser!=='function'||typeof route!=='function')fail();
 const obs=createNamespaceObserver({kvs});
 const jobs=()=>kvs.entity(JOB),reviews=()=>kvs.entity(REVIEW);
 const missing=()=>new Filter().and('revision',FilterConditions.notExists());
 const condition=r=>new Filter().and('revision',eq.call(FilterConditions,r.revision)).and('token',eq.call(FilterConditions,r.token));
 const opt=(entityName,r)=>({entityName,conditions:absent(r)?missing():condition(r)});
 function scope(){
  const start=identity(getContext()),id=binding(start);
  const local=()=>{if(!equal(start,identity(getContext())))fail();};
  const gate=async stage=>{local();if(await authorizeRelease(snapshot(id),stage,start.version,policyDigest)!==true)fail();local();};
  const fresh=async stage=>{await gate(stage);if(await authorizeFresh(snapshot(id),stage,start.version)!==true)fail();await gate(stage);};
  const receiptPayload={schema:1,kind:'judge-release-installation',identity:id,version:start.version};
  const receiptOK=r=>rowOK(r)&&r.revision==='0'&&equal(r.payload,receiptPayload);
  const controlOK=r=>rowOK(r)&&exact(r.payload,['schema','kind','identity','policyDigest','phase','keys'])&&
    r.payload.schema===1&&r.payload.kind==='judge-release'&&equal(r.payload.identity,id)&&r.payload.policyDigest===policyDigest&&
    ['active','closed'].includes(r.payload.phase)&&Array.isArray(r.payload.keys)&&r.payload.keys.length<=MINIMAL_ADMISSION_LIMITS.reviews&&
    r.payload.keys.every(logical)&&equal(r.payload.keys,[...new Set(r.payload.keys)].sort())&&
    Number(r.revision)===r.payload.keys.length+(r.payload.phase==='closed'?1:0);
  async function oldAbsent(){for(const k of OLD){if(!absent(await jobs().get(k)))fail();}local();}
  async function observe(expected){
   // Bounded observation is supplementary, not proof of no restored data.
   for(let pass=0;pass<2;pass++){
    await fresh('baseline');
    for(const s of ['kvs','ces','job']){
     const p=await obs.listPage(s);
     if(!absent(p.nextCursor)||!equal([...p.keys].sort(),s==='job'?[...expected].sort():[]))fail();
    }
    for(const [s,k] of KNOWN_NAMESPACE_KEYS)if(!absent(await obs.read(s,k)))fail();
    await oldAbsent();
    if(!absent(await jobs().get(CONTROL)))fail();
    if(expected.includes(RECEIPT)?!receiptOK(await jobs().get(RECEIPT)):!absent(await jobs().get(RECEIPT)))fail();
   }
   await fresh('baseline-confirmed');
  }
  const readReceipt=async()=>{await gate('receipt');await oldAbsent();const r=await jobs().get(RECEIPT);if(!receiptOK(r))fail();local();return r;};
  const state=async()=>{const receipt=await readReceipt(),control=await jobs().get(CONTROL);if(!controlOK(control))fail();await gate('state');return {receipt,control};};
  const fence=()=>{let tx=kvs.transact();for(const k of OLD)tx=tx.check(k,opt(JOB,null));return tx;};
  const checkReceipt=(tx,r)=>tx.check(RECEIPT,opt(JOB,r));
  async function capture(event){
   if(start.moduleKey!=='scopeproof-install-capture'||event?.id!==id.installationId||event?.app?.id!==APP_ID||
     event.app.version!==start.version||event.environment!==undefined&&event.environment?.id!==id.environmentId)fail();
   await fresh('capture');await oldAbsent();
   const prior=await jobs().get(RECEIPT);
   if(!absent(prior)){if(!receiptOK(prior))fail();await gate('capture-existing');return {state:'captured'};}
   await observe([]);
   const next=row(0,receiptPayload);
   await fresh('capture-commit');
   try{await fence().check(CONTROL,opt(JOB,null)).set(RECEIPT,next,opt(JOB,null)).execute();}catch{/* exact readback only */}
   if(!equal(next,await readReceipt()))fail();
   return {state:'captured'};
  }
  function actor(request){
   const c=request?.context;
   if(!MODULES.includes(start.moduleKey)||c?.accountType!=='licensed'||typeof c.accountId!=='string'||c.accountId.length<8||
      c.accountId.length>128||c.accountId!==c.accountId.trim()||c.accountId==='unidentified')fail();
   const account=c.accountId;
   const check=()=>{local();if(request.context?.accountId!==account||request.context?.accountType!=='licensed')fail();};
   assertPlainMinimalJson(request.payload,64);
   return {p:snapshot(request.payload),check};
  }
  async function jira(path,check,{hidden=false}={}){
   check();await gate('jira');const r=await api.asUser().requestJira(path,{method:'GET',headers:{Accept:'application/json'}});
   check();await gate('jira-result');
   if(hidden&&[403,404].includes(r?.status))return null;
   if(r?.ok!==true||r.status!==200)fail();
   const body=await r.json();check();return body;
  }
  async function perms(path,names,check){
   const body=await jira(path,check,{hidden:true});
   if(body===null)return false;
   return names.every(n=>body?.permissions?.[n]?.havePermission===true);
  }
  const admin=check=>perms(route`/rest/api/3/mypermissions?permissions=ADMINISTER`,['ADMINISTER'],check);
  async function lookup(key,check,edit=false){
   if(!issueKey(key)&&!numeric(key))fail();
   const data=await jira(route`/rest/api/3/issue/${key}?fields=project`,check,{hidden:true});
   if(data===null)return null;
   const i=catalogIssue({id:data.id,key:data.key,projectId:data.fields?.project?.id,projectKey:data.fields?.project?.key});
   if(numeric(key)?i.id!==key:i.key!==key)fail();
   const names=edit?'BROWSE_PROJECTS,EDIT_ISSUES':'BROWSE_PROJECTS';
   return await perms(route`/rest/api/3/mypermissions?issueId=${i.id}&permissions=${names}`,names.split(','),check)?i:null;
  }
  async function project(key,check){
   if(!projectKey(key))fail();
   const p=await jira(route`/rest/api/3/project/${key}`,check);
   if(!numeric(p?.id)||p.key!==key||!await perms(route`/rest/api/3/mypermissions?projectId=${p.id}&permissions=BROWSE_PROJECTS`,['BROWSE_PROJECTS'],check))fail();
   return p.id;
  }
  async function resolve(operation,request){
   const {p,check}=actor(request);
   await gate('resolver');
   if(operation==='getEvaluationStatus'){
    if(!exact(p,[]))fail();
    const receipt=await readReceipt(),old=await jobs().get(CONTROL);
    if(absent(old))return {state:'pending',canStart:await admin(check)};
    if(!controlOK(old)||!equal(receipt,await readReceipt()))fail();
    return {state:old.payload.phase,canStart:false,canClose:old.payload.phase==='active'&&await admin(check)};
   }
   if(operation==='startEvaluation'){
    if(!exact(p,['syntheticOnly','policyDigest'])||p.syntheticOnly!==true||p.policyDigest!==policyDigest||!await admin(check))fail();
    const receipt=await readReceipt();
    if(!absent(await jobs().get(CONTROL)))fail();
    await observe([RECEIPT]);
    if(!equal(receipt,await readReceipt())||!await admin(check))fail();
    const next=row(0,{schema:1,kind:'judge-release',identity:id,policyDigest,phase:'active',keys:[]});
    await fresh('activate-commit');check();
    try{await checkReceipt(fence(),receipt).set(CONTROL,next,opt(JOB,null)).execute();}catch{/* exact readback only */}
    if(!equal((await state()).control,next)||!await admin(check))fail();
    return {state:'active'};
   }
   if(operation==='closeEvaluation'){
    if(!exact(p,['confirm'])||p.confirm!=='FREEZE_EVALUATION'||!await admin(check))fail();
    const s=await state();
    if(s.control.payload.phase==='closed')return {state:'closed'};
    const next=row(Number(s.control.revision)+1,{...s.control.payload,phase:'closed'});
    await gate('close-commit');if(!await admin(check)||!equal(s,await state()))fail();
    try{await checkReceipt(fence(),s.receipt).set(CONTROL,next,opt(JOB,s.control)).execute();}catch{/* exact readback only */}
    if(!equal((await state()).control,next))fail();
    return {state:'closed'}; // no data deletion or reopening
   }
   const edit=operation==='command',list=operation==='listReviews';
   if(!['command','getReview','listReviews'].includes(operation)||!exact(p,list?['projectKey']:edit?['issueKey','command']:['issueKey']))fail();
   if(!list&&!issueKey(p.issueKey))fail();
   let s=await state();
   if(s.control.payload.phase!=='active')fail();
   const target=list?null:await lookup(p.issueKey,check,edit);
   if(!list&&!target)fail();
   const unchanged=async()=>{check();if(!equal(s,await state()))fail();};
   const targetGate=async()=>{await unchanged();if(!target||!equal(target,await lookup(target.key,check,edit)))fail();await unchanged();};
   const physical=k=>{if(!logical(k))fail();return PREFIX+k.slice(7);};
   async function collision(k){
    const n=k.slice(7);
    const aliases=[k,'catalog-qa:review:'+n,'catalog-release:review:'+n,'final-evaluation:v1:review:'+n];
    for(const x of [...aliases,physical(k)])if(!absent(await kvs.get(x)))fail();
    for(const x of aliases)if(!absent(await reviews().get(x)))fail();
   }
   function validate(k,value,count){
    inspectMinimalAdmission({key:k,value,reviewCount:count});assertCatalogReview(value.review);
   }
   async function member(k){
    await unchanged();if(!logical(k))fail();await collision(k);
    const value=await reviews().get(physical(k));
    if(s.control.payload.keys.includes(k)===absent(value))fail();
    if(!absent(value))validate(k,value,s.control.payload.keys.length);
    await unchanged();return value;
   }
   let attempted=false;
   const io={
    async get(k){return member(k);},
    async legacyGet(k){await unchanged();await collision(k);return undefined;},
    async createIfAbsent(k,value){
     if(!edit||k!=='review:'+target.id||s.control.payload.keys.length>=MINIMAL_ADMISSION_LIMITS.reviews||
       !absent(await member(k))||value.revision!=='1')fail();
     const keys=[...s.control.payload.keys,k].sort(),next=row(keys.length,{...s.control.payload,keys});
     validate(k,value,keys.length);
     await targetGate();await collision(k);await targetGate();
     const previous=s;attempted=true;
     try{await checkReceipt(fence(),s.receipt).set(CONTROL,next,opt(JOB,s.control)).set(physical(k),value,opt(REVIEW,null)).execute();}catch{/* exact readback only */}
     s=await state();if(!equal(s,{receipt:previous.receipt,control:next})||!equal(value,await member(k)))fail();
    },
    async replaceIfRevision(k,revision,value,token){
     if(!edit||k!=='review:'+target.id)fail();
     const old=await member(k);
     if(!old||old.revision!==revision||old.token!==token||value.token===token||Number(value.revision)!==Number(revision)+1)fail();
     validate(k,value,s.control.payload.keys.length);
     await targetGate();await collision(k);await targetGate();attempted=true;
     try{await checkReceipt(fence(),s.receipt).check(CONTROL,opt(JOB,s.control)).set(physical(k),value,opt(REVIEW,old)).execute();}catch{/* exact readback only */}
     if(!equal(value,await member(k)))fail();
    },
    async listPage(){fail();}
   };
   const store=createCatalogStore(io,{writeMode:'isolated-test',authorizeWrite:async()=>{await targetGate();return true;}});
   try{
    if(list){
     const projectId=await project(p.projectKey,check),rows=[];
     for(const k of s.control.payload.keys){
      const i=await lookup(k.slice(7),check);
      if(!i||i.projectId!==projectId||i.projectKey!==p.projectKey)continue;
      const r=await store.row(i);
      if(!r||r.status==='inspection-required')fail();
      if(equal(i,await lookup(i.key,check)))rows.push(r);
     }
     if(projectId!==await project(p.projectKey,check))fail();
     for(const r of rows)if(!await lookup(r.issueKey,check))fail();
     await unchanged();return rows;
    }
    const result=edit?await store.command(target,p.command):await store.getReview(target);
    await targetGate();
    return {...result,catalogMode:'judge-release',catalogWritesEnabled:true};
   }catch(e){if(attempted||e?.message==='COMMIT_OUTCOME_UNKNOWN: Reload before any retry.')throw Error('JUDGE_RELEASE_OUTCOME_UNKNOWN_RELOAD');throw e;}
  }
  return {capture,resolve};
 }
 async function safe(fn){try{return await fn();}catch(e){if(e?.message==='JUDGE_RELEASE_OUTCOME_UNKNOWN_RELOAD')throw e;fail();}}
 return Object.freeze({installation:event=>safe(()=>scope().capture(event)),
  resolve:(operation,request)=>safe(()=>scope().resolve(operation,request))});
}
