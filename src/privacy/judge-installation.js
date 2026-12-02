// I05B.6C.4: offline installation-event capture; not wired to Forge.
// A receipt is not proof of freshness, permission to initialize, or release.
import {randomUUID} from 'node:crypto';
import {isDeepStrictEqual as equal} from 'node:util';
import {APP_ID,BOOTSTRAP_KEY} from './fresh-installation.js';
import {CATALOG_RELEASE_CONTROL} from './catalog-release-gate.js';
const JOB='scopeproof-privacy-job';
const controls=['privacy-control:v1:reviews','catalog-qa:v1:control',CATALOG_RELEASE_CONTROL];
const BASE=Object.freeze({SCOPEPROOF_ACTOR_MODE:'named',SCOPEPROOF_BOOTSTRAP_MODE:'disabled',SCOPEPROOF_PRIVACY_MODE:'disabled',SCOPEPROOF_PRIVACY_WRITE_MODE:'frozen',SCOPEPROOF_JUDGE_CAPTURE:'enabled'});
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
const result=(status,reason)=>({status,reason,writesEnabled:false,releaseReady:false,reportEligible:false,rightsComplete:false,completeInstallation:false});
export const judgeCaptureSelected=env=>env!=null&&Object.hasOwn(env,'SCOPEPROOF_JUDGE_CAPTURE');
function identity(event,context,env){
 try{
  if(!judgeCaptureSelected(env)||!Object.entries(BASE).every(([k,v])=>env[k]===v)||Object.keys(env).some(k=>k.startsWith('SCOPEPROOF_')&&!Object.hasOwn(BASE,k)))return null;
  const installationId=context.installationAri.installationId,environmentId=context.environmentAri.environmentId;
  if(!['STAGING','PRODUCTION'].includes(context.environmentType)||context.moduleKey!=='scopeproof-install-capture'||!uuid(installationId)||!uuid(environmentId)||context.appAri.appId!==APP_ID||context.appAri.toString()!=='ari:cloud:ecosystem::app/'+APP_ID||context.installationAri.toString()!=='ari:cloud:ecosystem::installation/'+installationId||event?.id!==installationId||event?.app?.id!==APP_ID||(event.environment!==undefined&&event.environment?.id!==environmentId))return null;
  return Object.freeze({appId:APP_ID,installationId,environmentId,environmentType:context.environmentType});
 }catch{return null;}
}
function receiptOK(row,payload){return row!=null&&Object.keys(row).length===3&&row.revision==='0'&&uuid(row.token)&&equal(row.payload,payload);}
export async function captureJudgeInstallation(deps,event,context,env){
 const id=identity(event,context,env);
 if(!id)return result('blocked','configuration-or-identity');
 const current=()=>equal(id,identity(event,context,env));
 const {environmentType,...metadata}=id;
 const payload={schema:1,kind:'install-event',...metadata};
 try{
  const {kvs,Filter,FilterConditions}=deps;
  if(typeof FilterConditions?.notExists!=='function')return result('held','sdk-unverified');
  const jobs=kvs.entity(JOB);
  const noControls=async()=>{for(const k of controls)if(await jobs.get(k)!=null)return false;return true;};
  if(!await noControls()||!current())return result('held','control-or-context');
  const prior=await jobs.get(BOOTSTRAP_KEY);
  if(prior!=null)return receiptOK(prior,payload)&&await noControls()&&current()?result('captured','existing-receipt'):result('held','receipt-conflict');
  if(!current())return result('held','context-changed');
  const row={revision:'0',token:randomUUID(),payload};
  const absent=()=>new Filter().and('revision',FilterConditions.notExists());
  try{
   const tx=kvs.transact();
   for(const k of controls)tx.check(k,{entityName:JOB,conditions:absent()});
   await tx.set(BOOTSTRAP_KEY,row,{entityName:JOB,conditions:absent()}).execute();
  }catch{/* direct verification only; do not retry */}
  const observed=await jobs.get(BOOTSTRAP_KEY);
  if(!receiptOK(observed,payload)||!await noControls()||!current())return result('held','capture-unconfirmed');
  return result('captured','verified-receipt');
 }catch{return result('held','capture-unconfirmed');}
}
