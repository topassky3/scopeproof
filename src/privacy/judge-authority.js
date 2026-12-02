// I05B.6C.2: offline admission candidate; not wired to Forge. An operator
// attestation is not platform evidence of freshness or privacy compliance.
import {APP_ID} from './fresh-installation.js';
const KEY='SCOPEPROOF_JUDGE_AUTHORITY';
const BASE=Object.freeze({SCOPEPROOF_ACTOR_MODE:'named',SCOPEPROOF_BOOTSTRAP_MODE:'disabled',SCOPEPROOF_PRIVACY_MODE:'disabled',SCOPEPROOF_PRIVACY_WRITE_MODE:'frozen'});
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
const numeric=v=>typeof v==='string'&&/^[1-9][0-9]{0,47}$/.test(v);
const projectKey=v=>typeof v==='string'&&/^[A-Z][A-Z0-9_]{0,30}$/.test(v);
const issueKey=v=>typeof v==='string'&&/^[A-Z][A-Z0-9_]{0,30}-[1-9][0-9]{0,8}$/.test(v);
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const fail=()=>{throw Error('JUDGE_AUTHORITY_BLOCKED');};
const phases=Object.freeze({prepare:'fresh-no-restore-no-bypass-registry-only',evaluate:'synthetic-only-no-restore-no-bypass',close:'terminal-close-only'});
const fields=['environmentType','environmentId','installationId','projectId','projectKey','issueId','issueKey','phase','attestation'];
export const judgeAuthoritySelected=env=>env!=null&&Object.hasOwn(env,KEY);
function validEntry(e){
 return exact(e,fields)&&['STAGING','PRODUCTION'].includes(e.environmentType)&&uuid(e.environmentId)&&uuid(e.installationId)&&numeric(e.projectId)&&projectKey(e.projectKey)&&numeric(e.issueId)&&issueKey(e.issueKey)&&e.issueKey.startsWith(e.projectKey+'-')&&typeof e.phase==='string'&&Object.hasOwn(phases,e.phase)&&e.attestation===phases[e.phase];
}
// Only the trusted runtime may supply context and environment; never derive
// either from browser payload. No storage or network operations in this module.
export function resolveJudgeAuthority(context,env){
 try{
  if(!judgeAuthoritySelected(env)||!Object.entries(BASE).every(([k,v])=>env[k]===v)||Object.keys(env).some(k=>k.startsWith('SCOPEPROOF_')&&!Object.hasOwn(BASE,k)&&k!==KEY))return fail();
  if(typeof env[KEY]!=='string'||env[KEY].length>16384)return fail();
  const registry=JSON.parse(env[KEY]);
  if(!exact(registry,['schema','entries'])||registry.schema!==1||!Array.isArray(registry.entries)||registry.entries.length<1||registry.entries.length>20||!registry.entries.every(validEntry))return fail();
  const identities=registry.entries.map(e=>e.installationId);
  if(new Set(identities).size!==identities.length)return fail();
  const installationId=context.installationAri.installationId,environmentId=context.environmentAri.environmentId;
  if(context.appAri.appId!==APP_ID||context.appAri.toString()!==`ari:cloud:ecosystem::app/${APP_ID}`||!uuid(installationId)||!uuid(environmentId)||context.installationAri.toString()!==`ari:cloud:ecosystem::installation/${installationId}`)return fail();
  const e=registry.entries.find(e=>e.installationId===installationId&&e.environmentId===environmentId&&e.environmentType===context.environmentType);
  if(!e)return fail();
  // Module identity and acting-user permissions must also be checked by the
  // eventual runtime. This admission result grants no access by itself.
  return Object.freeze({appId:APP_ID,...e,releaseReady:false,reportEligible:false,rightsComplete:false,writesEnabled:false});
 }catch{return fail();}
}
// Re-resolve on each check rather than accepting a caller-supplied authority.
export function judgeIssueAdmitted(context,env,issue){
 try{
  const a=resolveJudgeAuthority(context,env);
  return a.phase==='evaluate'&&issue?.id===a.issueId&&issue?.key===a.issueKey&&issue?.projectId===a.projectId&&issue?.projectKey===a.projectKey;
 }catch{return false;}
}
