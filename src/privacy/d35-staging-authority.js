// D3.5E.1 — staging authority candidate, not wired to live handlers.
// Trusted server inputs only. An admission result is not write permission,
// proof of deployment, fresh storage, legal compliance or writer exclusion.
import {APP_ID} from './fresh-installation.js';
import {sameRecordValue} from '../shared/record-equality.js';
export const NATIVE_SELECTOR='SCOPEPROOF_D35_NATIVE';
export const STAGING_AUTHORITY='SCOPEPROOF_D35_STAGING_AUTHORITY';
export const STAGING_PROVISION='SCOPEPROOF_D35_STAGING_PROVISION';
export const STAGING_CLOSE_AUTHORITY='SCOPEPROOF_D35_STAGING_CLOSE_AUTHORITY';
const BASE=Object.freeze({SCOPEPROOF_ACTOR_MODE:'named',SCOPEPROOF_BOOTSTRAP_MODE:'disabled',SCOPEPROOF_PRIVACY_MODE:'disabled',SCOPEPROOF_PRIVACY_WRITE_MODE:'frozen'});
const own=(o,k)=>o!=null&&Object.hasOwn(o,k);
const exact=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>own(o,k));
const uuid=s=>typeof s==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(s);
const numeric=s=>typeof s==='string'&&/^[1-9][0-9]{0,47}$/.test(s);
const project=s=>typeof s==='string'&&/^[A-Z][A-Z0-9_]{0,30}$/.test(s);
const issueKey=s=>typeof s==='string'&&/^[A-Z][A-Z0-9_]{0,30}-[1-9][0-9]{0,8}$/.test(s);
const hex=(s,n)=>typeof s==='string'&&s.length===n&&/^[0-9a-f]+$/.test(s);
const approval=s=>typeof s==='string'&&/^D35-[A-Z0-9-]{1,64}$/.test(s);
const version=s=>typeof s==='string'&&/^(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})$/.test(s);
const fail=()=>{throw Error('D35_STAGING_AUTHORITY_BLOCKED');};
const fields=['installationId','environmentId','projectId','projectKey','issues','phase','commit','buildDigest','version','approvalRef'];
const controlModules=Object.freeze({capture:'scopeproof-install-capture',prepare:'scopeproof-privacy-audit',open:'scopeproof-privacy-audit',observe:'scopeproof-privacy-audit',close:'scopeproof-privacy-audit'});
export function d35StagingSelected(env){
 return own(env,NATIVE_SELECTOR)||own(env,STAGING_AUTHORITY)||own(env,STAGING_CLOSE_AUTHORITY)||own(env,STAGING_PROVISION);
}
function validEntry(e,close){
 if(!exact(e,fields)||!uuid(e.installationId)||!uuid(e.environmentId)||!numeric(e.projectId)||!project(e.projectKey)||
 !hex(e.commit,40)||!hex(e.buildDigest,64)||!version(e.version)||!approval(e.approvalRef)||
 !(close?e.phase==='close':['capture','prepare','open','evaluate','observe'].includes(e.phase))||
 !Array.isArray(e.issues)||e.issues.length<1||e.issues.length>20)return false;
 return e.issues.every(i=>exact(i,['id','key'])&&numeric(i.id)&&issueKey(i.key)&&i.key.startsWith(e.projectKey+'-'))&&
 new Set(e.issues.map(i=>i.id)).size===e.issues.length&&new Set(e.issues.map(i=>i.key)).size===e.issues.length;
}
// R6.5D.1: invocation-local capability, minted only by trusted backend code.
 // It is neither a JSON credential nor a substitute for the signed phase grant.
const qaCapabilities=new WeakMap();
function qaIdentity(c){
 const i=c.installationAri,e=c.environmentAri,a=c.appAri,x=c.installation;
 if(c.environmentType!=='DEVELOPMENT'||a.appId!==APP_ID||a.toString()!=='ari:cloud:ecosystem::app/'+APP_ID||
 !uuid(e.environmentId)||e.toString()!=='ari:cloud:ecosystem::environment/'+APP_ID+'/'+e.environmentId||
 !uuid(i.installationId)||i.toString()!=='ari:cloud:ecosystem::installation/'+i.installationId||
 x?.ari?.installationId!==i.installationId||x.ari.toString()!==i.toString()||
 !Array.isArray(x.contexts)||x.contexts.length!==1||x.contexts[0].resourceOwner!=='jira'||!uuid(x.contexts[0].cloudId)||
 !uuid(c.invocationId)||!version(c.appVersion)||!['scopeproof-issue','scopeproof-project','main-resolver','scopeproof-install-capture'].includes(c.moduleKey))fail();
 return {environmentId:e.environmentId,installationId:i.installationId,cloudId:x.contexts[0].cloudId,invocationId:c.invocationId,version:c.appVersion,moduleKey:c.moduleKey};
}
export function createNativeQaCapability(context,config){
 const id=qaIdentity(context);
 if(config?.environmentType!=='DEVELOPMENT'||config.environmentId!==id.environmentId||
 !Array.isArray(config.excludedEnvironmentIds)||config.excludedEnvironmentIds.length<3||config.excludedEnvironmentIds.length>64||
 !config.excludedEnvironmentIds.every(uuid)||new Set(config.excludedEnvironmentIds).size!==config.excludedEnvironmentIds.length||
 config.excludedEnvironmentIds.includes(id.environmentId)||!Array.isArray(config.sites)||!config.sites.includes(id.cloudId))fail();
 const cap=Object.freeze(Object.create(null));qaCapabilities.set(cap,Object.freeze(id));return cap;
}
function resolve(context,env,operation,nativeQa){
 const qa=nativeQa!==undefined;
 if(qa&&(!['getReview','command','listReviews'].includes(operation)||!qaCapabilities.has(nativeQa)||
 !sameRecordValue(qaCapabilities.get(nativeQa),qaIdentity(context))))fail();
 if(!d35StagingSelected(env)||!Object.entries(BASE).every(([k,v])=>own(env,k)&&env[k]===v)||
 Object.keys(env).some(k=>k.startsWith('SCOPEPROOF_')&&!own(BASE,k)&&![STAGING_AUTHORITY,STAGING_CLOSE_AUTHORITY].includes(k)))return fail();
 // Presence of CLOSE selects terminal-only mode, even if ordinary config
 // is malformed. A malformed close selector must never fall back to evaluate.
 const close=own(env,STAGING_CLOSE_AUTHORITY),key=close?STAGING_CLOSE_AUTHORITY:STAGING_AUTHORITY;
 if(close&&operation!=='close')return fail();
 const raw=env[key];if(typeof raw!=='string'||raw.length>32768)return fail();
 const registry=JSON.parse(raw);
 // Require compact canonical JSON as emitted by JSON.stringify: rejects
 // duplicate properties and noncanonical encodings instead of last-key wins.
 if(JSON.stringify(registry)!==raw||!exact(registry,['schema','entries'])||registry.schema!==1||
 !Array.isArray(registry.entries)||registry.entries.length<1||registry.entries.length>20||
 !registry.entries.every(e=>validEntry(e,close))||new Set(registry.entries.map(e=>e.installationId)).size!==registry.entries.length)return fail();
 const installationId=context.installationAri.installationId,environmentId=context.environmentAri.environmentId;
 if(context.environmentType!==(qa?'DEVELOPMENT':'STAGING')||context.appAri.appId!==APP_ID||
 context.appAri.toString()!=='ari:cloud:ecosystem::app/'+APP_ID||!uuid(installationId)||!uuid(environmentId)||
 context.installationAri.toString()!=='ari:cloud:ecosystem::installation/'+installationId)return fail();
 const e=registry.entries.find(x=>x.installationId===installationId&&x.environmentId===environmentId);
 if(!e)return fail();
 if(own(controlModules,operation)){
  if(e.phase!==operation||context.moduleKey!==controlModules[operation])return fail();
 }else if(['getReview','command','listReviews'].includes(operation)){
  if(e.phase!=='evaluate'||!['scopeproof-project','scopeproof-issue','main-resolver'].includes(context.moduleKey))return fail();
 }else return fail();
 return Object.freeze({appId:APP_ID,environmentType:context.environmentType,moduleKey:context.moduleKey,operation,...e,
 issues:Object.freeze(e.issues.map(i=>Object.freeze({...i}))),writesEnabled:false,releaseReady:false,reportEligible:false,rightsComplete:false,completeInstallation:false});
}
// An injected independent verifier must check actual deployed artifact and
// operator approval out of band. It receives only the scoped binding. Never
// substitute a config string, browser value or successful local test for it.
// Re-resolve after the asynchronous callback; no platform call in this module.
export async function admitD35Staging({context,env,operation,verifyDeployment,nativeQa}={}){
 try{
  const first=resolve(context,env,operation,nativeQa);
  if(typeof verifyDeployment!=='function'||await verifyDeployment(first)!==true)return fail();
  const last=resolve(context,env,operation,nativeQa);
  if(!sameRecordValue(first,last))return fail();
  return last;
 }catch{return fail();}
}
// This checks target membership only, NOT Jira permissions or trusted origin.
// Caller must supply an independently admitted binding from the server.
export function d35TargetMatches(a,issue){
 return a?.phase==='evaluate'&&['getReview','command'].includes(a.operation)&&issue?.projectId===a.projectId&&issue?.projectKey===a.projectKey&&Array.isArray(a.issues)&&a.issues.some(i=>i.id===issue.id&&i.key===issue.key);
}
