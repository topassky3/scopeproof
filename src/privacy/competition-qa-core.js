// Competition QA only: a candidate-bound composition, not the historical route.
import {createD35PreparedQaDispatch,QA_SETTING_KEYS} from './d35-native-qa-provider.js';
import {NATIVE_SELECTOR} from './d35-staging-authority.js';
const blocked=()=>{throw Error('D35_STAGING_ACTIVATION_HELD');};
const baseline={SCOPEPROOF_ACTOR_MODE:'named',SCOPEPROOF_BOOTSTRAP_MODE:'disabled',SCOPEPROOF_PRIVACY_MODE:'disabled',SCOPEPROOF_PRIVACY_WRITE_MODE:'frozen',[NATIVE_SELECTOR]:'isolated-qa-v1'};
const operations=Object.freeze(['getReview','command','listReviews','nativeAdmin']);
export function createCompetitionQaEntrypoints({deps,getEnv,getContext,clock}={}){
 const readEnv=()=>{
  const e=getEnv();
  if(!e||!Object.entries(baseline).every(([k,v])=>Object.hasOwn(e,k)&&e[k]===v)||
    Object.keys(e).some(k=>k.startsWith('SCOPEPROOF_')&&!Object.hasOwn(baseline,k))||
    Object.keys(e).some(k=>k.startsWith('D35_QA_')&&!QA_SETTING_KEYS.includes(k)))blocked();
  return e;
 };
 const readSettings=()=>{const e=readEnv();return Object.fromEntries(QA_SETTING_KEYS.map(k=>[k,e[k]]));};
 const dispatch=createD35PreparedQaDispatch({isolated:true,readSettings,clock});
 async function run(entry,extra){
  try{
   readEnv();
   if(entry==='resolver'&&!operations.includes(extra.operation))blocked();
   return await dispatch(deps,{entry,...extra,getContext,getEnv:readEnv});
  }catch(e){if(e?.message==='D35_REVIEW_OUTCOME_UNKNOWN_RELOAD')throw Error(e.message);blocked();}
 }
 return Object.freeze({
  resolve:(operation,request)=>run('resolver',{operation,request}),
  installation:async event=>{await run('installation',{event});},
  // Explicitly not a privacy report. Keep the trigger held; never call
  // historical reporters or claim successful reporting.
  scheduled:async()=>({statusCode:500})
 });
}
export {operations as competitionQaOperations};
