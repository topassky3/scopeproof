// D3.5E.4C: one exclusive dispatch composition, default hosted authority held.
// A test provider is a server-owned dependency, never accepted from a request.
// No live credentials, evidence source, operator approval or writer activation.
import {runD35NativeDispatch} from './d35-native-dispatch.js';
import {admitD35Staging,d35StagingSelected,NATIVE_SELECTOR,STAGING_AUTHORITY,STAGING_CLOSE_AUTHORITY,STAGING_PROVISION} from './d35-staging-authority.js';
import {createD35DeploymentVerifier} from './d35-deployment-verifier.js';
import {captureD35Provision} from './d35-provisioning.js';
import {runD35Lifecycle} from './d35-lifecycle.js';
import {runD35JiraReview} from './d35-jira-review.js';
import {sameRecordValue as equal} from '../shared/record-equality.js';
const fail=()=>{throw Error('D35_STAGING_ACTIVATION_HELD');};
const reviewOps=['getReview','command','listReviews'];
const controlOps=['prepare','open','observe','close'];
// Explicit release stop. Replacing this provider requires a separately
// approved source, real evidence, rate-limit and provisioning resolution.
// There is deliberately no environment, browser or payload bypass.
export function hostedD35Authority(){return null;}
export function createD35HostedDispatch(getAuthority=hostedD35Authority){
 return async (deps,{entry,operation,request,event,getContext,getEnv}={})=>{
  try{
   if(!['resolver','installation','scheduled'].includes(entry)||typeof getEnv!=='function')fail();
   const env=getEnv();if(!d35StagingSelected(env))fail();
   if(entry==='resolver'&&!reviewOps.includes(operation)&&!(Object.hasOwn(env,NATIVE_SELECTOR)&&operation==='nativeAdmin'))fail();
   const authority=await getAuthority();
   if(!authority||typeof getContext!=='function')fail();
   if(Object.hasOwn(env,NATIVE_SELECTOR))return await runD35NativeDispatch(deps,{entry,operation,request,event,getContext,getEnv,provider:authority.native});
   if(Object.hasOwn(env,STAGING_PROVISION)){
    if(entry!=='installation'||Object.hasOwn(env,STAGING_AUTHORITY)||Object.hasOwn(env,STAGING_CLOSE_AUTHORITY))fail();
    const r=await captureD35Provision(deps,{getContext,getEnv,event,readPermit:authority.readPermit,verifyPermit:authority.verifyPermit,claimPermit:authority.claimPermit});
    if(r.status!=='provisional')fail();return r;
   }
   if(typeof authority.readEvidence!=='function'||typeof authority.versionBroker?.observe!=='function'||typeof authority.versionBroker?.confirm!=='function')fail();
   const context=getContext();
   if(context?.environmentType!=='STAGING')fail();
   if(entry==='installation')operation='capture';
   if(entry==='scheduled'){
    const closing=Object.hasOwn(env,STAGING_CLOSE_AUTHORITY);
    const raw=env[closing?STAGING_CLOSE_AUTHORITY:STAGING_AUTHORITY];
    if(typeof raw!=='string'||raw.length>32768)fail();
    const list=JSON.parse(raw)?.entries;
    if(!Array.isArray(list))fail();
    const selected=list.filter(e=>e?.installationId===context.installationAri.installationId&&e.environmentId===context.environmentAri.environmentId);
    if(selected.length!==1)fail();
    operation=closing?'close':selected[0].phase;
    if(!controlOps.includes(operation))fail();
   }
   // Bind each invocation to a fresh cryptographic verifier; no callback
   // supplied by the resolver payload can replace it.
   const verifier=createD35DeploymentVerifier({getContext,readEvidence:authority.readEvidence,
    normalPublicKey:authority.normalPublicKey,closePublicKey:authority.closePublicKey,observationBroker:authority.versionBroker});
   const selected=await admitD35Staging({context,env,operation,verifyDeployment:verifier});
   const verifyDeployment=async candidate=>{
    if(!equal(candidate,selected))return false;
    const actual=await admitD35Staging({context:getContext(),env:getEnv(),operation,verifyDeployment:verifier});
    return equal(actual,selected);
   };
   if(entry==='resolver'){
    if(typeof authority.authorizeActor!=='function'||typeof authority.verifyEvaluation!=='function')fail();
    const result=await runD35JiraReview({...deps,approvedText:authority.approvedText,knownIdentifiers:authority.knownIdentifiers},{
     operation,request,getContext,getEnv,verifyDeployment,verifyEvaluation:authority.verifyEvaluation,authorizeActor:authority.authorizeActor});
    return operation==='listReviews'?result:{...result,d35Mode:'staging-minimized'};
   }
   const result=await runD35Lifecycle(deps,{context,env,operation,event,verifyDeployment,verifyFresh:authority.verifyFresh,verifyProvisionReceipt:authority.verifyProvisionReceipt});
   if(result.status==='held')fail();
   return result;
  }catch(e){
   if(e?.message==='D35_REVIEW_OUTCOME_UNKNOWN_RELOAD')throw Error(e.message);
   fail();
  }
 };
}
export const runD35Hosted=createD35HostedDispatch();
