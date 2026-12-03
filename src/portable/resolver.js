// Independent candidate entry. Do not wire into the original manifest.
import ResolverModule from '@forge/resolver';
import api,{route,getAppContext} from '@forge/api';
import {admitPortableIssue} from './admission.js';
const Resolver=ResolverModule.default??ResolverModule;
const resolver=new Resolver();
resolver.define('portableAdmission',request=>admitPortableIssue({api,route,getContext:getAppContext},request));
export const handler=resolver.getDefinitions();
