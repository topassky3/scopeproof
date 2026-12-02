// C5: hosted STAGING candidate only. An explicit operator attestation is not
// independent platform proof; do not configure it until manually verified.
import {isDeepStrictEqual as equal} from 'node:util';
import {judgeAuthoritySelected,resolveJudgeAuthority,judgeIssueAdmitted} from './judge-authority.js';
import {judgeCaptureSelected,captureJudgeInstallation} from './judge-installation.js';
import {judgeCatalogBinding,prepareFrozenJudgeCatalog} from './catalog-release-gate.js';
import {createJudgeCatalogIO} from './catalog-release-storage.js';
import {createCatalogStore} from './catalog-store.js';
import {createCatalogResolverHandlers} from './catalog-resolver.js';
export const judgeModeSelected=env=>judgeCaptureSelected(env)||judgeAuthoritySelected(env);
const fail=()=>{throw Error('JUDGE_RUNTIME_BLOCKED');};
const outcome=(status,reason)=>({status,reason,writesEnabled:status==='open',releaseReady:false,reportEligible:false,rightsComplete:false,completeInstallation:false});
function admitted(context,env){
 if(context?.environmentType!=='STAGING'||judgeCaptureSelected(env))return fail();
 return resolveJudgeAuthority(context,env);
}
function authority(context,env,phase){
 return async binding=>{try{return admitted(context,env).phase===phase&&equal(binding,judgeCatalogBinding(context,env,phase));}catch{return false;}};
}
export async function runJudgeCapture(deps,event,context,env){
 if(context?.environmentType!=='STAGING'||!judgeCaptureSelected(env))return outcome('blocked','staging-capture-only');
 return captureJudgeInstallation(deps,event,context,env);
}
function ioFor(deps,context,env){return createJudgeCatalogIO(deps,context,env,{authorizeEvaluate:authority(context,env,'evaluate'),authorizeClose:authority(context,env,'close')});}
export async function runJudgeControl(deps,context,env){
 try{
  if(context?.moduleKey!=='scopeproof-privacy-audit')return fail();
  const a=admitted(context,env);
  if(a.phase==='prepare')return await prepareFrozenJudgeCatalog(deps,context,env,{authorizeFresh:authority(context,env,'prepare')});
  const io=ioFor(deps,context,env);
  if(a.phase==='close'){await io.close();return outcome('closed','terminal-close');}
  const key='review:'+a.issueId;
  try{await io.get(key);return outcome('open','verified-open');}catch{/* only the guarded open transition is permitted */}
  await io.open();await io.get(key);return outcome('open','verified-open');
 }catch{return outcome('held','control-unconfirmed');}
}
export function createJudgeRuntimeHandlers(deps,context,env){
 if(!['scopeproof-project','scopeproof-issue','main-resolver'].includes(context?.moduleKey))return fail();
 const a=admitted(context,env);if(a.phase!=='evaluate')return fail();
 const io=ioFor(deps,context,env);
 const guard=i=>{if(!judgeIssueAdmitted(context,env,i))return fail();};
 const store=createCatalogStore(io,{writeMode:'isolated-test',authorizeWrite:async i=>judgeIssueAdmitted(context,env,i)&&await authority(context,env,'evaluate')(judgeCatalogBinding(context,env,'evaluate'))});
 const scoped={
  async getReview(i){guard(i);return {...await store.getReview(i),catalogMode:'staging-qa',catalogWritesEnabled:true};},
  async command(i,cmd){guard(i);return {...await store.command(i,cmd),catalogMode:'staging-qa'};},
  async row(i){guard(i);return store.row(i);},
  async candidateKeys(projectId){if(admitted(context,env).phase!=='evaluate'||projectId!==a.projectId)return [];return (await store.candidateKeys(projectId)).filter(k=>k===a.issueKey);}
 };
 const handlers=createCatalogResolverHandlers({...deps,store:scoped});
 return Object.fromEntries(Object.entries(handlers).map(([name,handler])=>[name,async request=>{
  // Recheck server authority and the exact permitted key before Jira or storage.
  const current=admitted(context,env);if(!equal(a,current))return fail();
  const key=name==='listReviews'?'projectKey':'issueKey',expected=name==='listReviews'?a.projectKey:a.issueKey;
  if(typeof request?.payload?.[key]!=='string'||request.payload[key].trim().toUpperCase()!==expected)return fail();
  return handler(request);
 }]));
}
