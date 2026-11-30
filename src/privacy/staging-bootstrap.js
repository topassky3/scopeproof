import { APP_ID, BOOTSTRAP_KEY, initializeFresh } from './fresh-installation.js';

const CONTROL='privacy-control:v1:reviews';
const JOB='scopeproof-privacy-job', REVIEW='scopeproof-review';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const outcome=(status,reason)=>({status,reason,releaseReady:false,reportEligible:false,writesEnabled:false});
// The operator assertion is not proof provided by Forge. It records the
// accountable operator's independent provisioning and writer-exclusion checks.
export function expectedApproval(id,envId){
 return `staging-bootstrap-v1:${id}:${envId}:fresh-no-restore-no-bypass-registry-only`;
}
function authorized(context,env){
 try {
  const id=context.installationAri.installationId,eid=context.environmentAri.environmentId;
  return UUID.test(id)&&UUID.test(eid)&&context.environmentType?.toUpperCase()==='STAGING'&&
   context.moduleKey==='scopeproof-privacy-audit'&&context.appAri.appId===APP_ID&&
   context.appAri.toString()===`ari:cloud:ecosystem::app/${APP_ID}`&&
   context.installationAri.toString()===`ari:cloud:ecosystem::installation/${id}`&&
   env.SCOPEPROOF_BOOTSTRAP_MODE==='initialize'&&env.SCOPEPROOF_BOOTSTRAP_INSTALLATION===id&&
   env.SCOPEPROOF_BOOTSTRAP_APPROVAL===expectedApproval(id,eid)&&
   env.SCOPEPROOF_PRIVACY_MODE==='disabled'&&env.SCOPEPROOF_PRIVACY_WRITE_MODE==='frozen'&&env.SCOPEPROOF_ACTOR_MODE==='named';
 }catch{return false;}
}
function exactPage(page,keys){
 return Array.isArray(page?.results)&&page.nextCursor===undefined&&page.results.length===keys.length&&
  keys.every((k,i)=>page.results[i]?.key===k);
}
// Only the existing bootstrap receipt is expected. Unfiltered, bounded reads
// are supplementary observations, not proof of global absence. No secrets
// query, no deletion, no account reporting, no review mutations.
export async function runStagingBootstrap({kvs,makeManaged},context,env){
 if(!authorized(context,env))return outcome('blocked','operator-authority-or-context');
 try {
  const jobs=()=>kvs.entity(JOB);
  const managed=makeManaged();
  const readControl=()=>jobs().get(CONTROL);
  const readReceipt=()=>jobs().get(BOOTSTRAP_KEY);
  if(await readControl()!=null)return outcome('held','control-already-present');
  const observeEmpty=async()=>{
   const basic=await kvs.query().limit(2).getMany();
   if(!exactPage(basic,[]))return false;
   const reviews=await kvs.entity(REVIEW).query().index('by-key').limit(2).getMany();
   if(!exactPage(reviews,[]))return false;
   const aux=await jobs().query().index('by-key').limit(2).getMany();
   return exactPage(aux,[BOOTSTRAP_KEY]);
  };
  return await initializeFresh({readControl,readReceipt,observeEmpty,
    initialize:(keys,gate)=>managed.initialize(keys,gate)},context,env,
    {authorizeFresh:async id=>authorized(context,env)&&id.installationId===context.installationAri.installationId&&id.environmentId===context.environmentAri.environmentId});
 }catch{return outcome('held','bootstrap-unconfirmed');}
}
