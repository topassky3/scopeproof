// Selected only by competition/manifest.judge.yml; root and QA unchanged.
import ResolverModule from '@forge/resolver';
import api,{route,getAppContext} from '@forge/api';
import {kvs,Filter,FilterConditions} from '@forge/kvs';
import {createJudgeReleaseEntrypoints,judgeReleaseOperations} from './judge-release-entry.js';
import {createJudgeReleaseAuthorityProvider} from './judge-release-authority.js';
const getAuthority=createJudgeReleaseAuthorityProvider({getEnv:()=>process.env});
const Resolver=ResolverModule.default??ResolverModule;
const resolver=new Resolver();
const judge=createJudgeReleaseEntrypoints({deps:{api,route,kvs,Filter,FilterConditions},getEnv:()=>process.env,getContext:getAppContext,getAuthority});
for(const name of judgeReleaseOperations)resolver.define(name,request=>judge.resolve(name,request));
export const handler=resolver.getDefinitions();
export const installation=judge.installation;
export const scheduled=judge.scheduled;
