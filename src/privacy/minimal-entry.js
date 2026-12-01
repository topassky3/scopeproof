import ResolverModule from '@forge/resolver';
import api, {route} from '@forge/api';
import {kvs,Filter,FilterConditions} from '@forge/kvs';
import {createMinimalResolverHandlers} from './minimal-resolver.js';

// Deliberately not referenced by manifest.yml. A release must select one
// writer policy, after cutover and privacy review, not expose both entries.
const Resolver=ResolverModule.default??ResolverModule;
const resolver=new Resolver();
const handlers=createMinimalResolverHandlers({api,route,kvs,Filter,FilterConditions});
for(const [name,fn] of Object.entries(handlers))resolver.define(name,fn);
export const handler=resolver.getDefinitions();
