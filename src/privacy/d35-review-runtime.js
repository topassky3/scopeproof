// D3.5E.3B — composed staging review candidate. NOT wired to Forge handlers.
// Dependencies must be server-owned; a mock verifier is not activation proof.
import {admitD35Staging,d35TargetMatches} from './d35-staging-authority.js';
import {d35ImmutableBinding} from './d35-lifecycle.js';
import {APP_ID} from './fresh-installation.js';
import {createStagingMinimalReviewStore,NATIVE_R5B} from './minimal-managed-writes.js';
import {assertPlainMinimalJson} from './minimal-persistent-schema.js';
import {inspectProspectiveResidual} from './prospective-residual.js';
import {sameRecordValue as equal} from '../shared/record-equality.js';
const fail=()=>{throw Error('D35_REVIEW_HELD');};
const exact=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const textOK=s=>typeof s==='string'&&s.length<=180&&/^[A-Za-z0-9][A-Za-z0-9 ._-]*$/.test(s)&&s===s.trim();
const actorOK=s=>typeof s==='string'&&s.length>=8&&s.length<=128&&s===s.trim();
const fields={addRequirement:['title','mandatory'],publishVersion:['requirementId','title'],addEvidence:['requirementId','title','result','url'],approve:['note'],reject:['note']};
const baseline=['OTHER_PERSONAL_DATA_NOT_EXCLUDED','EXTERNAL_COPIES_NOT_VERIFIED','OPERATION_PROVENANCE_NOT_ESTABLISHED'];
export async function runD35Review(deps,{context,env,operation,verifyDeployment,verifyEvaluation,request,nativeQa}={}){
 let committed=false;
 try{
  if(!['getReview','command','listReviews'].includes(operation)||typeof verifyEvaluation!=='function')fail();
  const {lookupIssue,authorizeProject,canEdit,approvedText,knownIdentifiers}=deps;
  if([lookupIssue,authorizeProject,canEdit].some(f=>typeof f!=='function'))fail();
  assertPlainMinimalJson(approvedText,257);assertPlainMinimalJson(knownIdentifiers,101);
  if(!Array.isArray(approvedText)||!approvedText.length||approvedText.length>256||!approvedText.every(textOK)||
     !Array.isArray(knownIdentifiers)||!knownIdentifiers.length||knownIdentifiers.length>99||!knownIdentifiers.every(actorOK))fail();
  const allowed=new Set(approvedText),accountId=request?.context?.accountId;
  if(!actorOK(accountId))fail();
  const ctx=Object.freeze({accountId}),terms=[...new Set([...knownIdentifiers,accountId])];
  const normalize=s=>s.normalize('NFKC').toLowerCase();
  const normalizedTerms=terms.map(normalize);
  const containsIdentity=s=>typeof s==='string'&&normalizedTerms.some(t=>normalize(s).includes(t));
  assertPlainMinimalJson(request.payload,32);const p=structuredClone(request.payload);
  const admission=async()=>{
   const a=await admitD35Staging({context,env,operation,verifyDeployment,nativeQa});
   if(context.appVersion!==a.version||context.environmentAri.toString()!=='ari:cloud:ecosystem::environment/'+APP_ID+'/'+a.environmentId)fail();
   return a;
  };
  const first=await admission(),binding=d35ImmutableBinding(first);
  const gate=async stage=>{
   if(!equal(first,await admission())||await verifyEvaluation(structuredClone(binding),stage)!==true||!equal(first,await admission()))fail();
  };
  await gate('entry');
  const target=key=>binding.issues.find(i=>i.key===key);
  const safeIssue=async key=>{
   const t=target(key);if(!t)fail();
   const i=await lookupIssue(ctx,key);
   if(i===null)return null;
   if(i?.id!==t.id||i.key!==t.key||i.projectId!==binding.projectId||i.projectKey!==binding.projectKey||!allowed.has(i.summary)||[i.id,i.key,i.projectId,i.projectKey,i.summary].some(containsIdentity))fail();
   return {id:i.id,key:i.key,summary:i.summary,projectId:i.projectId,projectKey:i.projectKey};
  };
  const cmd=operation==='command';
  const optimized=deps.nativeExperiment===NATIVE_R5B&&operation!=='listReviews';
  let issue=null,command=null;
  if(operation==='listReviews'){
   if(!exact(p,['projectKey'])||p.projectKey!==binding.projectKey)fail();
  }else{
   if(!exact(p,cmd?['issueKey','command']:['issueKey'])||!target(p.issueKey))fail();
   if(cmd){
    command=p.command;
    if(!command||!Object.hasOwn(fields,command.type)||!Number.isSafeInteger(command.expectedRevision)||command.expectedRevision<0||
       Object.keys(command).some(k=>!['type','expectedRevision',...fields[command.type]].includes(k)))fail();
    if(['addRequirement','publishVersion','addEvidence'].includes(command.type)&&!allowed.has(command.title))fail();
    if(Object.hasOwn(command,'mandatory')&&typeof command.mandatory!=='boolean')fail();
    if(['publishVersion','addEvidence'].includes(command.type)&&(typeof command.requirementId!=='string'||!/^RQ-[0-9]+$/.test(command.requirementId)))fail();
    if(command.type==='addEvidence'&&(!['passed','failed'].includes(command.result)||(Object.hasOwn(command,'url')&&command.url!=='')))fail();
    if(['approve','reject'].includes(command.type)&&((command.note!==undefined&&command.note!==''&&!allowed.has(command.note))||(command.type==='reject'&&!allowed.has(command.note))))fail();
   }
   issue=await safeIssue(p.issueKey);
   if(!issue||!d35TargetMatches(first,issue)||cmd&&await canEdit(ctx,issue)!==true)fail();
  }
  const project=async()=>{
   const r=await authorizeProject(ctx,binding.projectKey);
   if(r?.id!==binding.projectId||r.key!==binding.projectKey)fail();
   return {id:r.id,key:r.key};
  };
  const authorize=async stage=>{
   await gate(stage);
   if(optimized){
    // Initial issue/edit checks already ran. Repeat Jira at commit,
    // recovery and final result. Every stage still checks local authority.
    if(!['read','read-result','write','commit','commit-confirmed','recovery','result'].includes(stage))fail();
    if(['commit-confirmed','recovery','result'].includes(stage)&&(!equal(issue,await safeIssue(issue.key))||cmd&&await canEdit(ctx,issue)!==true))fail();
   }else if(issue){
    if(!equal(issue,await safeIssue(issue.key))||cmd&&await canEdit(ctx,issue)!==true)fail();
   }else await project();
   await gate(stage+'-confirmed');return true;
  };
  const store=createStagingMinimalReviewStore({...deps,nativeExperiment:optimized?NATIVE_R5B:undefined,candidateOnly:true,scope:binding,authorize,
   authorizeProject:async()=>project(),
   lookupIssue:async(_,id)=>{const t=binding.issues.find(i=>i.id===id);if(!t)fail();return safeIssue(t.key);},
   validateCandidate:input=>{
    const r=input.value.review;
    if(!allowed.has(r.summary)||r.requirements.some(q=>!allowed.has(q.title)||q.versions.some(v=>!allowed.has(v.title)))||
       r.evidence.some(e=>!allowed.has(e.title)||e.url!=='')||r.approvals.some(a=>a.note!==''&&!allowed.has(a.note)))return false;
    const x=inspectProspectiveResidual({...input,knownIdentifiers:terms});
    return x.inspectionFinished&&x.holds.every(h=>baseline.includes(h));
   }
  });
  if(operation==='listReviews'){
   const rows=await store.listReviews({context:ctx,projectKey:p.projectKey});
   const visible=[];
   for(const row of rows)if(await safeIssue(row.issueKey))visible.push(row);
   await authorize('list-final');return visible;
  }
  const result=cmd?await store.command(issue,command,accountId):await store.getReview(issue);
  committed=cmd;
  if(optimized)await store.finish();else await authorize('result');
  return result;
 }catch(e){
  if(committed||e?.message==='COMMIT_OUTCOME_UNKNOWN: Reload before any retry.')throw Error('D35_REVIEW_OUTCOME_UNKNOWN_RELOAD');
  fail();
 }
}
