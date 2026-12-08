// Only competition/manifest.qa.yml selects these entrypoints.
// Root manifest and already-deployed historical code remain unchanged.
import ResolverModule from '@forge/resolver';
import api,{route,getAppContext} from '@forge/api';
import {kvs,Filter,FilterConditions} from '@forge/kvs';
import {createCompetitionQaEntrypoints,competitionQaOperations} from './competition-qa-core.js';
const Resolver=ResolverModule.default??ResolverModule;
const resolver=new Resolver();
const qa=createCompetitionQaEntrypoints({deps:{api,route,kvs,Filter,FilterConditions},getEnv:()=>process.env,getContext:getAppContext});
for(const name of competitionQaOperations)resolver.define(name,request=>qa.resolve(name,request));
export const handler=resolver.getDefinitions();
export const installation=qa.installation;
export const scheduled=qa.scheduled;
