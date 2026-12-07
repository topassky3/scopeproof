// D3.5E.4A: actual public Forge/Jira API adapter, still unwired candidate.
// The request and context getters must come from the backend resolver, never
// from invoke payload. No offline impersonation, asApp fallback or Jira writes.
import {admitD35Staging} from './d35-staging-authority.js';
import {runD35Review} from './d35-review-runtime.js';
import {APP_ID} from './fresh-installation.js';
import {assertPlainMinimalJson} from './minimal-persistent-schema.js';
import {sameRecordValue as equal} from '../shared/record-equality.js';
const fail=()=>{throw Error('D35_JIRA_AUTHORITY_HELD');};
const actorOK=s=>typeof s==='string'&&s.length>=8&&s.length<=128&&s===s.trim()&&s!=='unidentified';
const absentStatus=s=>s===403||s===404;
const responseOK=r=>r?.ok===true&&r.status===200;
const expected=(a,i)=>a.issues.some(t=>t.id===i?.id&&t.key===i?.key)&&i.projectId===a.projectId&&i.projectKey===a.projectKey;

export async function runD35JiraReview(deps,{operation,request,getContext,getEnv,verifyDeployment,verifyEvaluation,authorizeActor,nativeQa}={}){
 try{
  if(!['getReview','command','listReviews'].includes(operation)||
     [getContext,getEnv,verifyDeployment,verifyEvaluation,authorizeActor,deps?.route,deps?.api?.asUser].some(f=>typeof f!=='function'))fail();
  const accountId=request?.context?.accountId,accountType=request?.context?.accountType;
  if(!actorOK(accountId)||accountType!=='licensed')fail();
  assertPlainMinimalJson(request.payload,32);
  const payload=structuredClone(request.payload);
  const ctx=Object.freeze({accountId,accountType});
  // Snapshot the backend context for E3B; independently re-read the actual
  // context and selector on every boundary. Never authorize from extension,
  // project, issue or user information supplied by Custom UI.
  const runtime=getContext(),env=getEnv();
  function versionMatches(c,a){
   return c?.appVersion===a.version&&c.environmentAri.toString()==='ari:cloud:ecosystem::environment/'+APP_ID+'/'+a.environmentId;
  }
  const first=await admitD35Staging({context:runtime,env,operation,verifyDeployment,nativeQa});
  if(!versionMatches(runtime,first))fail();
  const current=async()=>{
   const c=getContext();
   const a=await admitD35Staging({context:c,env:getEnv(),operation,nativeQa,verifyDeployment:async candidate=>equal(first,candidate)});
   if(!equal(first,a)||!versionMatches(c,a))fail();
   // Explicit operator-scoped test user admission, not a persisted identity map.
   if(await authorizeActor(ctx.accountId,a)!==true)fail();
   const now=getContext();
   const last=await admitD35Staging({context:now,env:getEnv(),operation,nativeQa,verifyDeployment:async candidate=>equal(first,candidate)});
   if(!equal(first,last)||!versionMatches(now,last))fail();
  };
  const verify=async a=>{await current();if(!equal(a,first)||await verifyDeployment(a)!==true)return false;await current();return true;};
  await current();
  const {api,route}=deps;
  const actor=c=>{if(c?.accountId!==accountId)fail();};
  async function read(path,{hidden=false}={}){
   await current();
   // No argument to asUser: Forge supplies the acting identity.
   const res=await api.asUser().requestJira(path,{method:'GET',headers:{Accept:'application/json'}});
   await current();
   if(hidden&&absentStatus(res?.status))return null;
   if(!responseOK(res))fail();
   const body=await res.json();await current();return body;
  }
  async function permissions(id,edit,project=false){
   const names=edit?'BROWSE_PROJECTS,EDIT_ISSUES':'BROWSE_PROJECTS';
   const path=project?route`/rest/api/3/mypermissions?projectId=${id}&permissions=${names}`:route`/rest/api/3/mypermissions?issueId=${id}&permissions=${names}`;
   const body=await read(path,{hidden:true});
   if(body===null)return false;
   const p=body?.permissions;
   // Missing/malformed permission responses are service failures, not a
   // legitimate empty listing. Explicit false is an ordinary denial.
   if(typeof p?.BROWSE_PROJECTS?.havePermission!=='boolean'||edit&&typeof p?.EDIT_ISSUES?.havePermission!=='boolean')fail();
   return p.BROWSE_PROJECTS.havePermission===true&&(!edit||p.EDIT_ISSUES.havePermission===true);
  }
  const lookupIssue=async(c,key)=>{
   actor(c);const target=first.issues.find(i=>i.key===key);if(!target)fail();
   const data=await read(route`/rest/api/3/issue/${target.key}?fields=summary,project`,{hidden:true});
   if(data===null)return null;
   const i={id:data?.id,key:data?.key,summary:data?.fields?.summary,projectId:data?.fields?.project?.id,projectKey:data?.fields?.project?.key};
   if(!expected(first,i)||i.id!==target.id||i.key!==target.key||typeof i.summary!=='string'||i.summary.length>180)fail();
   return await permissions(i.id,false)?i:null;
  };
  const canEdit=async(c,i)=>{actor(c);if(!expected(first,i))fail();return permissions(i.id,true);};
  const authorizeProject=async(c,key)=>{
   actor(c);if(key!==first.projectKey)fail();
   const data=await read(route`/rest/api/3/project/${first.projectKey}`,{hidden:true});
   if(data===null)return null;
   if(data?.id!==first.projectId||data?.key!==first.projectKey)fail();
   return await permissions(first.projectId,false,true)?{id:data.id,key:data.key}:null;
  };
  // These concrete public-API callbacks replace any supplied mock callbacks.
  // No production dispatch or positive activation flag in this adapter.
  return await runD35Review({...deps,lookupIssue,canEdit,authorizeProject},{
   context:runtime,env,operation,nativeQa,request:{context:ctx,payload},verifyDeployment:verify,
   verifyEvaluation:async(b,stage)=>{await current();const allowed=await verifyEvaluation(b,stage);await current();return allowed===true;}
  });
 }catch(e){
  if(e?.message==='D35_REVIEW_OUTCOME_UNKNOWN_RELOAD')throw Error(e.message);
  fail();
 }
}
