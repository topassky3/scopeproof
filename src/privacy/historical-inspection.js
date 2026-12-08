// Selected only by competition/manifest.historical-inspection.yml.
import ResolverModule from '@forge/resolver';
import {getAppContext} from '@forge/api';
import {kvs} from '@forge/kvs';
import {observeHistoricalInstallation} from './historical-inspection-core.js';
const Resolver=ResolverModule.default??ResolverModule;
const resolver=new Resolver();
const held=()=>{throw Error('HISTORICAL_INSPECTION_ONLY');};
for(const name of ['getReview','command','listReviews','nativeAdmin','getEvaluationStatus','startEvaluation','closeEvaluation'])resolver.define(name,held);
export const handler=resolver.getDefinitions();
export const installation=held;
export async function scheduled(){
 const result=await observeHistoricalInstallation({kvs,getContext:getAppContext,getEnv:()=>process.env});
 console.info('R65I4_HISTORICAL_OBSERVATION',result);
 return {statusCode:result.observationFinished?204:500};
}
