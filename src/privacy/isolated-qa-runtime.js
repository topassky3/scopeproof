// D3.5D.5A: composed synthetic QA only; no live entrypoint imports.
// Dependencies are trusted offline test adapters, not a Forge authorization API.
import {randomUUID} from 'node:crypto';
import {createOfflineMinimalReviewStore,OFFLINE_MINIMAL_SCHEMA} from './minimal-managed-writes.js';
import {CONTROL_KEY} from './managed-writes.js';
import {createNamespaceObserver,inspectNamespaces} from './namespace-observation.js';
import {inspectProspectiveResidual} from './prospective-residual.js';
import {assertPlainMinimalJson} from './minimal-persistent-schema.js';
import {sameRecordValue} from '../shared/record-equality.js';

const JOB='scopeproof-privacy-job';
const fail=code=>{throw Error(code);};
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const id=x=>typeof x==='string'&&/^[1-9][0-9]{0,47}$/.test(x);
const modes={SCOPEPROOF_ACTOR_MODE:'named',SCOPEPROOF_PRIVACY_WRITE_MODE:'frozen',SCOPEPROOF_PRIVACY_MODE:'disabled',SCOPEPROOF_BOOTSTRAP_MODE:'disabled',SCOPEPROOF_OFFLINE_QA:'d35-v1'};
const select=env=>env&&Object.entries(modes).every(([k,v])=>env[k]===v)&&!Object.keys(env).some(k=>k.startsWith('SCOPEPROOF_')&&!Object.hasOwn(modes,k));
const textOK=s=>typeof s==='string'&&s.length>0&&s.length<=180&&s===s.trim()&&/^[A-Za-z0-9][A-Za-z0-9 ._-]*$/.test(s);
const uuid=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(x);
const cleanError=()=>fail('OFFLINE_QA_REQUEST_HELD');

export function createIsolatedQaRuntime(deps={}){
 const {offline,scope,env,authorizeOperator,lookupIssue,lookupIssueById,authorizeProject,canEdit,kvs,Filter,FilterConditions,approvedText,knownIdentifiers}=deps;
 if(offline!==true||!select(env)||typeof scope?.installation!=='string'||!/^synthetic:[A-Za-z0-9-]{1,64}$/.test(scope.installation)||!id(scope.projectId)||typeof scope.projectKey!=='string'||!/^[A-Z][A-Z0-9_]{0,30}$/.test(scope.projectKey)||
 [authorizeOperator,lookupIssue,lookupIssueById,authorizeProject,canEdit].some(f=>typeof f!=='function'))fail('OFFLINE_QA_CONFIGURATION');
 assertPlainMinimalJson(approvedText,257);assertPlainMinimalJson(knownIdentifiers,101);
 if(!Array.isArray(approvedText)||!approvedText.length||approvedText.length>256||!approvedText.every(textOK)||!Array.isArray(knownIdentifiers)||!knownIdentifiers.length||knownIdentifiers.length>100||knownIdentifiers.some(s=>typeof s!=='string'||s.length<8||s.length>128||!s.trim()))fail('OFFLINE_QA_POLICY');
 const binding=Object.freeze({...scope}), allowed=new Set(approvedText), ids=Object.freeze([...knownIdentifiers]);
 if(!exact(binding,['installation','projectId','projectKey']))fail('OFFLINE_QA_CONFIGURATION');
 const allowedText=s=>allowed.has(s);
 const gate=async(stage)=>{try{return select(env)&&await authorizeOperator(stage,binding)===true&&select(env);}catch{return false;}};
 const requireGate=async stage=>{if(!await gate(stage))fail('OFFLINE_QA_AUTHORITY');};
 const job=()=>kvs.entity(JOB), eq=FilterConditions.equalTo??FilterConditions.equalsTo;
 const cond=row=>new Filter().and('revision',eq.call(FilterConditions,row.revision)).and('token',eq.call(FilterConditions,row.token));
 const absent=new Filter().and('revision',FilterConditions.notExists());
 const readControl=async()=>{try{return await job().get(CONTROL_KEY);}catch{fail('OFFLINE_QA_CONTROL_READ_HELD');}};
 const control=(phase,revision,keys)=>({revision,token:randomUUID(),payload:{schema:OFFLINE_MINIMAL_SCHEMA,phase,scope:{...binding},keys:[...keys]}});
 function validControl(row){
  try{assertPlainMinimalJson(row,1024);return exact(row,['revision','token','payload'])&&uuid(row.token)&&typeof row.revision==='string'&&/^(0|[1-9][0-9]*)$/.test(row.revision)&&Number.isSafeInteger(Number(row.revision))&&exact(row.payload,['schema','phase','scope','keys'])&&row.payload.schema===OFFLINE_MINIMAL_SCHEMA&&['open','maintenance'].includes(row.payload.phase)&&sameRecordValue(row.payload.scope,binding)&&Array.isArray(row.payload.keys)&&row.payload.keys.length<=20&&row.payload.keys.every(k=>typeof k==='string'&&/^review:[1-9][0-9]{0,47}$/.test(k))&&new Set(row.payload.keys).size===row.payload.keys.length&&sameRecordValue(row.payload.keys,[...row.payload.keys].sort());}catch{return false;}
 }
 const observer=createNamespaceObserver({kvs});
 async function empty(){
  const o=await inspectNamespaces(observer,{offline:true,authorize:()=>gate('initialize-observe')});
  return o.observationFinished&&o.stableReadback&&Object.values(o.counts.listed).every(n=>n===0)&&o.counts.knownPresent===0;
 }
 async function initialize(){
  await requireGate('initialize');
  if(await readControl()!=null||!await empty())fail('OFFLINE_QA_NOT_EMPTY');
  await requireGate('initialize-commit');
  if(await readControl()!=null)fail('OFFLINE_QA_NOT_EMPTY');
  await requireGate('initialize-commit-confirmed');
  const row=control('open','0',[]);
  // Synthetic mock only. No proof against competing out-of-band writers.
  try{await kvs.transact().set(CONTROL_KEY,row,{entityName:JOB,conditions:absent}).execute();}catch{/* exact readback only */}
  if(!sameRecordValue(await readControl(),row)||!await gate('initialize-result'))fail('OFFLINE_QA_INITIALIZATION_HELD');
  return {initialized:true,liveWritesEnabled:false,releaseReady:false};
 }
 async function close(){
  await requireGate('close');
  const row=await readControl();
  if(!validControl(row))fail('OFFLINE_QA_CONTROL');
  if(row.payload.phase==='maintenance'){
   await requireGate('close-result');
   return {closed:true,liveWritesEnabled:false};
  }
  if(Number(row.revision)===Number.MAX_SAFE_INTEGER)fail('OFFLINE_QA_CONTROL');
  const next=control('maintenance',String(Number(row.revision)+1),row.payload.keys);
  await requireGate('close-commit');
  try{await kvs.transact().set(CONTROL_KEY,next,{entityName:JOB,conditions:cond(row)}).execute();}catch{/* exact readback only */}
  if(!sameRecordValue(await readControl(),next)||!await gate('close-result'))fail('OFFLINE_QA_CLOSE_HELD');
  return {closed:true,liveWritesEnabled:false};
 }
 function safeIssue(i,key){
  if(!i||!id(i.id)||i.key!==key||i.projectId!==binding.projectId||i.projectKey!==binding.projectKey||!allowedText(i.summary))fail('OFFLINE_QA_ISSUE');
  return {id:i.id,key:i.key,summary:i.summary,projectId:i.projectId,projectKey:i.projectKey};
 }
 function issueKey(key){return typeof key==='string'&&key.startsWith(binding.projectKey+'-')&&/^[A-Z][A-Z0-9_]*-[1-9][0-9]{0,8}$/.test(key);}
 function checkCommand(c){
  assertPlainMinimalJson(c,16);
  const fields={addRequirement:['title','mandatory'],publishVersion:['requirementId','title'],addEvidence:['requirementId','title','result','url'],approve:['note'],reject:['note']};
  if(!c||!Object.hasOwn(fields,c.type)||!Number.isSafeInteger(c.expectedRevision)||c.expectedRevision<0||Object.keys(c).some(k=>!['type','expectedRevision',...fields[c.type]].includes(k)))fail('OFFLINE_QA_COMMAND');
  if(['addRequirement','publishVersion','addEvidence'].includes(c.type)&&!allowedText(c.title))fail('OFFLINE_QA_CONTENT');
  if(Object.hasOwn(c,'mandatory')&&typeof c.mandatory!=='boolean')fail('OFFLINE_QA_COMMAND');
  if(['publishVersion','addEvidence'].includes(c.type)&&!/^(RQ-[0-9]+)$/.test(typeof c.requirementId==='string'?c.requirementId:''))fail('OFFLINE_QA_COMMAND');
  if(c.type==='addEvidence'&&(!['passed','failed'].includes(c.result)||(Object.hasOwn(c,'url')&&c.url!=='')))fail('OFFLINE_QA_CONTENT');
  if(['approve','reject'].includes(c.type)&&((c.note!==undefined&&c.note!==''&&!allowedText(c.note))||(c.type==='reject'&&!allowedText(c.note))))fail('OFFLINE_QA_CONTENT');
  return structuredClone(c);
 }
 function store(ctx,issue,write){
  const terms=[...new Set([...ids,ctx.accountId])];
  return createOfflineMinimalReviewStore({kvs,Filter,FilterConditions,scope:binding,offline:true,
   authorize:async stage=>{
    if(!await gate('review-'+stage))return false;
    if(!issue)return true;
    const now=safeIssue(await lookupIssue(ctx,issue.key),issue.key);
    if(!sameRecordValue(now,issue)||write&&await canEdit(ctx,now)!==true)return false;
    // Operator/configuration may change while Jira callbacks are pending.
    return await gate('review-'+stage+'-confirmed');
   },
   authorizeProject,lookupIssue:async(c,i)=>{
    const row=await lookupIssueById(c,i);
    if(row===null)return null;
    if(!issueKey(row?.key)||row.id!==i)fail('OFFLINE_QA_ISSUE');
    return safeIssue(row,row.key);
   },
   validateCandidate:input=>{
    const r=input.value.review;
    if(!allowedText(r.summary)||r.requirements.some(q=>!allowedText(q.title)||q.versions.some(v=>!allowedText(v.title)))||r.evidence.some(e=>!allowedText(e.title)||e.url!=='')||r.approvals.some(a=>a.note!==''&&!allowedText(a.note)))return false;
    const x=inspectProspectiveResidual({...input,knownIdentifiers:terms});
    return x.inspectionFinished&&x.holds.every(h=>['OTHER_PERSONAL_DATA_NOT_EXCLUDED','EXTERNAL_COPIES_NOT_VERIFIED','OPERATION_PROVENANCE_NOT_ESTABLISHED'].includes(h));
   }
  });
 }
 async function invoke(name,request){
  try{
   await requireGate('resolver');
   const accountId=request?.context?.accountId;
   if(typeof accountId!=='string'||!/^synthetic:[A-Za-z0-9-]{1,64}$/.test(accountId)||!ids.includes(accountId))fail('OFFLINE_QA_AUTH');
   const ctx=Object.freeze({accountId});
   assertPlainMinimalJson(request.payload,32);
   const p=structuredClone(request.payload);
   if(name==='listReviews'){
    if(!exact(p,['projectKey'])||p.projectKey!==binding.projectKey)fail('OFFLINE_QA_REQUEST');
    return await store(ctx,null,false).listReviews({context:ctx,projectKey:p.projectKey});
   }
   if(!['getReview','command'].includes(name)||!exact(p,name==='command'?['issueKey','command']:['issueKey'])||!issueKey(p.issueKey))fail('OFFLINE_QA_REQUEST');
   const cmd=name==='command'?checkCommand(p.command):null;
   const issue=safeIssue(await lookupIssue(ctx,p.issueKey),p.issueKey);
   if(cmd&&await canEdit(ctx,issue)!==true)fail('OFFLINE_QA_EDIT');
   const s=store(ctx,issue,!!cmd);
   const result=cmd?await s.command(issue,cmd,accountId):await s.getReview(issue);
   // A denied post-commit response does not imply rollback: reload explicitly.
   try{
    await requireGate('resolver-result');
    const current=safeIssue(await lookupIssue(ctx,issue.key),issue.key);
    if(!sameRecordValue(current,issue)||cmd&&await canEdit(ctx,current)!==true)fail('OFFLINE_QA_ISSUE');
    await requireGate('resolver-result-confirmed');
   }catch{
    // The store has already confirmed a commit for a command. Do not disclose
    // its result after revoked authority, and never imply that it rolled back.
    if(cmd)fail('OFFLINE_QA_OUTCOME_UNKNOWN_RELOAD');
    cleanError();
   }
   return result;
  }catch(error){
   if(['COMMIT_OUTCOME_UNKNOWN: Reload before any retry.','OFFLINE_QA_OUTCOME_UNKNOWN_RELOAD'].includes(error?.message))throw Error('OFFLINE_QA_OUTCOME_UNKNOWN_RELOAD');
   cleanError();
  }
 }
 return Object.freeze({initialize,close,invoke});
}
