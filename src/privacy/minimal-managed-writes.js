// D3.5C.1C: offline, injected transaction seam for the original review store.
// No live imports, configuration, initialization or reporting authority.
// The caller supplies an isolated synthetic installation and a trusted gate.
import { randomUUID } from 'node:crypto';
import { createReviewStore } from '../review-store.js';
import { storedReviewRow } from '../review-read.js';
import { sameRecordValue } from '../shared/record-equality.js';
import { CONTROL_KEY } from './managed-writes.js';
import { MINIMAL } from './actor-mode.js';
import { inspectMinimalAdmission, MINIMAL_ADMISSION_LIMITS } from './minimal-admission.js';
import { assertPlainMinimalJson } from './minimal-persistent-schema.js';
import { BOOTSTRAP_KEY } from './fresh-installation.js';
import { d35ControlMatches,d35ReceiptMatches } from './d35-lifecycle.js';
import { KNOWN_NAMESPACE_KEYS } from './namespace-observation.js';

const JOB='scopeproof-privacy-job', REVIEW='scopeproof-review';
// Internal capability for isolated R5B single-issue experiments only.
export const NATIVE_R5B=Symbol('D35_NATIVE_R5B');
export const OFFLINE_MINIMAL_SCHEMA='minimal-v1-offline';
const fail=code=>{throw Error(code);};
const absent=x=>x===null||x===undefined;
const id=x=>typeof x==='string'&&/^[1-9][0-9]{0,47}$/.test(x);
const keyOK=x=>typeof x==='string'&&/^review:[1-9][0-9]{0,47}$/.test(x);
const uuid=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(x);
const revision=x=>typeof x==='string'&&/^(0|[1-9][0-9]*)$/.test(x)&&Number.isSafeInteger(Number(x));
const exact=(x,fields)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===fields.length&&fields.every(k=>Object.hasOwn(x,k));
const prefix=(old,updated)=>updated.length>=old.length&&old.every((v,i)=>sameRecordValue(v,updated[i]));

// A valid full replay alone would permit replacement of earlier valid history.
// Require every previous historical record to survive byte-independent exact
// value comparison, and allow only one new operation in a valid successor.
function assertAppendOnly(old,next){
 const a=old.review,b=next.review;
 if(Number(next.revision)!==Number(old.revision)+1||old.token===next.token||
    ['issueId','issueKey','projectId','projectKey','summary'].some(k=>a[k]!==b[k])||
    !prefix(a.events,b.events)||!prefix(a.evidence,b.evidence)||!prefix(a.approvals,b.approvals)||
    b.requirements.length<a.requirements.length||
    a.requirements.some((r,i)=>r.id!==b.requirements[i].id||
      r.mandatory!==b.requirements[i].mandatory||!prefix(r.versions,b.requirements[i].versions)))
   fail('MINIMAL_TX_HISTORY_CONFLICT');
}

export function createOfflineMinimalIO({kvs,Filter,FilterConditions,scope,authorize,offline,validateCandidate}={}){
 if(offline!==true||typeof authorize!=='function'||typeof scope?.installation!=='string'||
    !/^synthetic:[A-Za-z0-9-]{1,64}$/.test(scope.installation)||!id(scope.projectId)||
    typeof scope.projectKey!=='string'||!/^[A-Z][A-Z0-9_]*$/.test(scope.projectKey))
   fail('MINIMAL_TX_OFFLINE_REQUIRED');
 if(validateCandidate!==undefined&&typeof validateCandidate!=='function')fail('MINIMAL_TX_POLICY');
 const binding=Object.freeze({installation:scope.installation,projectId:scope.projectId,projectKey:scope.projectKey});
 return createMinimalIO({kvs,Filter,FilterConditions,authorize,validateCandidate},binding);
}

// Shared transaction engine. Staging is a separate, still-unwired candidate
// with a pinned install receipt and explicit immutable target.
function createMinimalIO({kvs,Filter,FilterConditions,authorize,validateCandidate,nativeExperiment,nativeFence},binding,staging=false){
 const optimized=staging&&nativeExperiment===NATIVE_R5B;
 let snapshot,finished=false;
 const eq=FilterConditions?.equalTo??FilterConditions?.equalsTo, missing=FilterConditions?.notExists;
 if(typeof eq!=='function'||typeof missing!=='function'||typeof Filter!=='function'||
    typeof kvs?.entity!=='function'||typeof kvs?.get!=='function'||typeof kvs?.transact!=='function')
   fail('MINIMAL_TX_SDK');
 const condition=(rev,token)=>new Filter().and('revision',eq.call(FilterConditions,rev)).and('token',eq.call(FilterConditions,token));
 const control=()=>kvs.entity(JOB), reviews=()=>kvs.entity(REVIEW);
 const otherJobs=KNOWN_NAMESPACE_KEYS.filter(([s,k])=>s==='job'&&k!==BOOTSTRAP_KEY&&k!==CONTROL_KEY).map(([,k])=>k);
 let pinnedReceipt;
 const target=k=>!staging||binding.issues.some(i=>k==='review:'+i.id);
 async function receipt(){
   if(!staging)return;
   const row=await safeRead(()=>control().get(BOOTSTRAP_KEY));
   if(!(nativeFence?sameRecordValue(row,nativeFence.receipt):d35ReceiptMatches(row,binding))||pinnedReceipt&&!sameRecordValue(row,pinnedReceipt))fail('MINIMAL_TX_RECEIPT_CONFLICT');
   if(!pinnedReceipt)pinnedReceipt=structuredClone(row);
   if(nativeFence&&!sameRecordValue(await safeRead(()=>control().get(nativeFence.key)),nativeFence.policy))fail('MINIMAL_TX_POLICY_CONFLICT');
   for(const k of otherJobs)if(!absent(await safeRead(()=>control().get(k))))fail('MINIMAL_TX_CONTROL_INVALID');
 }
 function fence(tx){
   if(!staging)return tx;
   if(!pinnedReceipt)fail('MINIMAL_TX_RECEIPT_CONFLICT');
   tx=tx.check(BOOTSTRAP_KEY,{entityName:JOB,conditions:condition(pinnedReceipt.revision,pinnedReceipt.token)});
   if(nativeFence)tx=tx.check(nativeFence.key,{entityName:JOB,conditions:condition(nativeFence.policy.revision,nativeFence.policy.token)});
   for(const k of otherJobs)tx=tx.check(k,{entityName:JOB,conditions:new Filter().and('revision',missing.call(FilterConditions))});
   return tx;
 }
 async function gate(stage){
   let allowed=false;
   try{allowed=await authorize(stage,binding)===true;}catch{/* do not disclose errors */}
   if(!allowed)fail('MINIMAL_TX_AUTHORITY');
 }
 async function safeRead(read){
   try{return await read();}catch{fail('MINIMAL_TX_READ_FAILED');}
 }
 async function readControl(){
   await receipt();
   const row=await safeRead(()=>control().get(CONTROL_KEY));
   if(staging){
     if(!d35ControlMatches(row,binding))fail('MINIMAL_TX_CONTROL_INVALID');
     if(row.payload.phase!=='open')fail('MINIMAL_TX_MAINTENANCE');
     return row;
   }
   try{
     assertPlainMinimalJson(row,1024);
     if(!exact(row,['revision','token','payload'])||!revision(row.revision)||!uuid(row.token)||
        !exact(row.payload,['schema','phase','scope','keys'])||row.payload.schema!==OFFLINE_MINIMAL_SCHEMA||
        !['open','maintenance'].includes(row.payload.phase)||!sameRecordValue(row.payload.scope,binding)||
        !Array.isArray(row.payload.keys)||row.payload.keys.length>MINIMAL_ADMISSION_LIMITS.reviews||
        !row.payload.keys.every(keyOK)||new Set(row.payload.keys).size!==row.payload.keys.length||
        !sameRecordValue(row.payload.keys,[...row.payload.keys].sort()))fail('MINIMAL_TX_CONTROL_INVALID');
   }catch{fail('MINIMAL_TX_CONTROL_INVALID');}
   if(row.payload.phase!=='open')fail('MINIMAL_TX_MAINTENANCE');
   return row;
 }
 async function noLegacy(key){
   if(!keyOK(key)||!target(key))fail('MINIMAL_TX_KEY');
   if(!absent(await safeRead(()=>kvs.get(key))))fail('MINIMAL_TX_LEGACY_PRESENT');
 }
 function validate(key,value,count){
   inspectMinimalAdmission({key,value,reviewCount:count});
   if(value.review.projectId!==binding.projectId||value.review.projectKey!==binding.projectKey)
     fail('MINIMAL_TX_SCOPE');
   if(!target(key)||staging&&!binding.issues.some(i=>i.id===value.review.issueId&&i.key===value.review.issueKey))fail('MINIMAL_TX_SCOPE');
   if(validateCandidate!==undefined&&validateCandidate({key,value:structuredClone(value),reviewCount:count})!==true)fail('MINIMAL_TX_POLICY');
 }
 async function readMember(key,registry){
   await noLegacy(key);
   const value=await safeRead(()=>reviews().get(key));
   const listed=registry.payload.keys.includes(key);
   if(listed===absent(value))fail('MINIMAL_TX_MEMBERSHIP');
   if(listed)validate(key,value,registry.payload.keys.length);
   return listed?value:undefined;
 }
 function detach(key,value,count){
   validate(key,value,count);
   return structuredClone(value);
 }
 function nextControl(old,key){
   if(Number(old.revision)===Number.MAX_SAFE_INTEGER)fail('MINIMAL_TX_CONTROL_CAPACITY');
   return {revision:String(Number(old.revision)+1),token:randomUUID(),
     payload:{...old.payload,keys:[...old.payload.keys,key].sort()}};
 }
 const commit=async tx=>{try{await fence(tx).execute();}catch{fail('MINIMAL_TX_OUTCOME_UNKNOWN');}};
 async function afterCommit(key,candidate){
   if(!staging)return;
   // Exact readback is deferred to mandatory finish in R5B only.
   if(optimized)return;
   await gate('read');
   const registry=await readControl();
   if(!sameRecordValue(await readMember(key,registry),candidate)||!sameRecordValue(await readControl(),registry))fail('MINIMAL_TX_OUTCOME_UNKNOWN');
   await gate('read-result');
 }
 return Object.freeze({
   async get(key){
     if(optimized&&finished)fail('MINIMAL_TX_AUTHORITY');
     await gate(optimized&&snapshot?'recovery':'read');
     const registry=await readControl(),value=await readMember(key,registry);
     if(optimized){
       if(snapshot&&snapshot.key!==key)fail('MINIMAL_TX_SCOPE');
       snapshot={key,registry:structuredClone(registry),value:structuredClone(value)};
     }else if(!sameRecordValue(await readControl(),registry))fail('MINIMAL_TX_CONTROL_CHANGED');
     await gate('read-result');
     return value;
   },
   async legacyGet(key){
     await gate('read');if(staging&&!optimized)await readControl();
     if(optimized&&(!snapshot||snapshot.key!==key||finished))fail('MINIMAL_TX_SCOPE');
     await noLegacy(key);return undefined;
   },
   // Internal synthetic project listing. Authorization callbacks must be
   // server-owned, not supplied by a browser. A null issue means denied/not found;
   // all other errors fail the listing rather than hide storage problems.
   async finish(){
     if(!optimized||!snapshot||finished)fail('MINIMAL_TX_AUTHORITY');
     finished=true;
     await gate('read');
     const registry=await readControl();
     if(!sameRecordValue(registry,snapshot.registry)||!sameRecordValue(await readMember(snapshot.key,registry),snapshot.value))fail('MINIMAL_TX_CONTROL_CHANGED');
     await gate('result');
     if(!sameRecordValue(await safeRead(()=>control().get(BOOTSTRAP_KEY)),pinnedReceipt)||
        !sameRecordValue(await safeRead(()=>control().get(CONTROL_KEY)),registry))fail('MINIMAL_TX_CONTROL_CHANGED');
     if(nativeFence&&!sameRecordValue(await safeRead(()=>control().get(nativeFence.key)),nativeFence.policy))fail('MINIMAL_TX_POLICY_CONFLICT');
     await gate('read-result');
   },
   async listAuthorized({context,projectKey}={}, {authorizeProject,lookupIssue}={}){
     if(optimized)fail('MINIMAL_TX_LIST_AUTHORITY');
     if(typeof context?.accountId!=='string'||!context.accountId.trim()||
        projectKey!==binding.projectKey||typeof authorizeProject!=='function'||typeof lookupIssue!=='function')
       fail('MINIMAL_TX_LIST_AUTHORITY');
     const project=async()=>{
       const p=await safeRead(()=>authorizeProject(context,binding.projectKey));
       if(p?.id!==binding.projectId||p?.key!==binding.projectKey)fail('MINIMAL_TX_LIST_AUTHORITY');
     };
     const lookup=async key=>{
       const issue=await safeRead(()=>lookupIssue(context,key.slice(7)));
       if(issue===null)return null;
       if(!issue||issue.id!==key.slice(7)||issue.projectId!==binding.projectId||
          issue.projectKey!==binding.projectKey||typeof issue.key!=='string'||
          !issue.key.startsWith(binding.projectKey+'-')||
          !/^[A-Z][A-Z0-9_]*-[1-9][0-9]{0,8}$/.test(issue.key)||typeof issue.summary!=='string')
         fail('MINIMAL_TX_SCOPE');
       return issue;
     };
     await gate('list');await project();
     const registry=await readControl(),rows=[],seen=new Set();
     for(const key of registry.payload.keys){
       const issue=await lookup(key);
       if(issue===null)continue; // no stored review read for denied issue
       const value=await readMember(key,registry);
       const row=storedReviewRow(value.review,issue);
       if(row.status==='inspection-required'||seen.has(row.issueKey))fail('MINIMAL_TX_LIST_INVALID');
       const again=await lookup(key);
       if(again===null)continue;
       if(again.key!==issue.key)fail('MINIMAL_TX_SCOPE');
       seen.add(row.issueKey);rows.push(row);
     }
     // No global consistent snapshot claim: per-row direct observations, with
     // registry epoch and project authority rechecked before returning.
     await project();
     if(!sameRecordValue(await readControl(),registry))fail('MINIMAL_TX_CONTROL_CHANGED');
     await gate('list-result');
     return rows;
   },
   async createIfAbsent(key,value){
     // Detach before awaits; no writes on failed validation.
     const candidate=detach(key,value,1);
     if(candidate.revision!=='1')fail('MINIMAL_TX_REVISION');
     await gate('write');
     if(optimized&&(!snapshot||snapshot.key!==key||finished))fail('MINIMAL_TX_SCOPE');
     const registry=optimized?snapshot.registry:await readControl();
     if(!absent(optimized?snapshot.value:await readMember(key,registry)))fail('MINIMAL_TX_MEMBERSHIP');
     validate(key,candidate,registry.payload.keys.length+1);
     const updated=nextControl(registry,key);
     await gate('commit');await noLegacy(key);
     if(staging){if(!optimized)await receipt();await gate('commit-confirmed');}
     await commit(kvs.transact()
       .set(CONTROL_KEY,updated,{entityName:JOB,conditions:condition(registry.revision,registry.token)})
       .set(key,candidate,{entityName:REVIEW,conditions:new Filter().and('revision',missing.call(FilterConditions))}));
     if(optimized)snapshot={key,registry:structuredClone(updated),value:structuredClone(candidate)};
     await afterCommit(key,candidate);
   },
   async replaceIfRevision(key,rev,value,oldToken){
     const candidate=detach(key,value,1);
     if(!revision(rev)||!uuid(oldToken)||Number(candidate.revision)!==Number(rev)+1)
       fail('MINIMAL_TX_REVISION');
     await gate('write');
     if(optimized&&(!snapshot||snapshot.key!==key||finished))fail('MINIMAL_TX_SCOPE');
     const registry=optimized?snapshot.registry:await readControl(),old=optimized?snapshot.value:await readMember(key,registry);
     if(absent(old)||old.revision!==rev||old.token!==oldToken)fail('MINIMAL_TX_RECEIPT_CONFLICT');
     validate(key,candidate,registry.payload.keys.length);
     assertAppendOnly(old,candidate);
     await gate('commit');await noLegacy(key);
     if(staging){if(!optimized)await receipt();await gate('commit-confirmed');}
     await commit(kvs.transact()
       .check(CONTROL_KEY,{entityName:JOB,conditions:condition(registry.revision,registry.token)})
       .set(key,candidate,{entityName:REVIEW,conditions:condition(rev,oldToken)}));
     if(optimized)snapshot={key,registry:structuredClone(registry),value:structuredClone(candidate)};
     await afterCommit(key,candidate);
   }
 });
}

// Only internal trusted callers use this seam. Jira authentication/edit checks
// remain upstream (createAuthorizedCommand). No live resolver uses this factory.
// Only injected, server-owned synthetic listing callbacks are accepted.
export function createOfflineMinimalReviewStore(deps){
 return wrapStore(createOfflineMinimalIO(deps),deps);
}

// Internal staging candidate only. Caller must obtain E1 admission and Jira
// authorization; no production handler imports this seam. No initializer.
export function createStagingMinimalReviewStore(deps){
 if(deps?.candidateOnly!==true||typeof deps.authorize!=='function'||typeof deps.validateCandidate!=='function')fail('MINIMAL_TX_STAGING_HELD');
 assertPlainMinimalJson(deps.scope,2048);
 const binding=structuredClone(deps.scope);
 return wrapStore(createMinimalIO(deps,binding,true),{...deps,scope:binding});
}
function wrapStore(io,deps){
 const projectId=deps.scope.projectId,projectKey=deps.scope.projectKey;
 const store=createReviewStore(io,{actorMode:MINIMAL});
 function issueForUse(issue){
   if(!id(String(issue?.id))||String(issue?.projectId)!==projectId||issue.projectKey!==projectKey||
      typeof issue.key!=='string'||!issue.key.startsWith(projectKey+'-')||
      !/^[A-Z][A-Z0-9_]*-[1-9][0-9]{0,8}$/.test(issue.key)||typeof issue.summary!=='string')
     fail('MINIMAL_TX_SCOPE');
   return {id:String(issue.id),key:issue.key,summary:issue.summary,projectId,projectKey};
 }
 return Object.freeze({
   ...(deps.nativeExperiment===NATIVE_R5B?{finish:()=>io.finish()}:{}),
   listReviews:request=>io.listAuthorized(request,{authorizeProject:deps.authorizeProject,lookupIssue:deps.lookupIssue}),
   getReview:issue=>store.getReview(issueForUse(issue)),
   command:(issue,command,actor)=>store.command(issueForUse(issue),command,actor)
 });
}
