// Exclusive Judge Release candidate entrypoints. Default authority is held.
// This composition is not a privacy disposition or a freshness verifier.
import {createJudgeReleaseCore} from './judge-release-core.js';
import {JUDGE_SETTINGS} from './judge-release-authority.js';
export const judgeReleaseOperations=Object.freeze(['getEvaluationStatus','startEvaluation','closeEvaluation','getReview','command','listReviews']);
const baseline=Object.freeze({SCOPEPROOF_ACTOR_MODE:'named',SCOPEPROOF_BOOTSTRAP_MODE:'disabled',SCOPEPROOF_PRIVACY_MODE:'disabled',SCOPEPROOF_PRIVACY_WRITE_MODE:'frozen',SCOPEPROOF_JUDGE_RELEASE:'judge-v1'});
const held=()=>{throw Error('JUDGE_RELEASE_HELD');};
export function hostedJudgeReleaseAuthority(){return null;}
export function createJudgeReleaseEntrypoints({deps,getEnv,getContext,getAuthority=hostedJudgeReleaseAuthority}={}){
 const read=()=>{
  const e=getEnv();
  if(!e||!Object.entries(baseline).every(([k,v])=>Object.hasOwn(e,k)&&e[k]===v)||
   Object.keys(e).some(k=>k.startsWith('SCOPEPROOF_')&&!Object.hasOwn(baseline,k)||k.startsWith('D35_QA_')||k.startsWith('D35_JUDGE_')&&!JUDGE_SETTINGS.includes(k)))held();
 };
 async function run(operation,request){
  try{
   read();
   if(operation!=='installation'&&!judgeReleaseOperations.includes(operation))held();
   const a=await getAuthority();
   if(!a||typeof a.authorizeRelease!=='function'||typeof a.authorizeFresh!=='function'||typeof a.policyDigest!=='string')held();
   const digest=a.policyDigest,notice=a.policyNotice,release=a.authorizeRelease,fresh=a.authorizeFresh;
   async function current(){
    read();const now=await getAuthority();read();
    if(now!==a||a.policyDigest!==digest||a.policyNotice!==notice||a.authorizeRelease!==release||a.authorizeFresh!==fresh)held();
   }
   const verify=fn=>async(...args)=>{await current();const ok=await fn(...args);await current();return ok===true;};
   const core=createJudgeReleaseCore({deps,getContext,policyDigest:digest,authorizeRelease:verify(release),authorizeFresh:verify(fresh)});
   const result=operation==='installation'?await core.installation(request):await core.resolve(operation,request);
   await current();
   if(operation==='getEvaluationStatus'&&['pending','active','closed'].includes(result?.state)&&(result.state==='pending'||typeof notice==='string'))return {...result,policyDigest:digest,...(typeof notice==='string'?{policyNotice:notice}:{})};
   return result;
  }catch(e){
   if(operation==='getEvaluationStatus')return {state:'held',canStart:false};
   if(e?.message==='JUDGE_RELEASE_OUTCOME_UNKNOWN_RELOAD'||operation==='command')throw Error('JUDGE_RELEASE_OUTCOME_UNKNOWN_RELOAD');
   held();
  }
 }
 return Object.freeze({resolve:(op,request)=>run(op,request),installation:async event=>{await run('installation',event);},
  // No reporting success, no fallback to historical scheduled writers.
  scheduled:async()=>({statusCode:500})});
}
