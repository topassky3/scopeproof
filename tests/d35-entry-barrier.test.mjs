import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createD35EntryBarrier,guardD35Resolver} from '../src/privacy/d35-entry-barrier.js';
import {STAGING_AUTHORITY as K,STAGING_CLOSE_AUTHORITY as C,NATIVE_SELECTOR} from '../src/privacy/d35-staging-authority.js';
const blocked={message:'D35_STAGING_ACTIVATION_HELD'};
test('D35 E2: absence retains original handler arguments, result and errors',async()=>{
 const held=createD35EntryBarrier(()=>({})),request={payload:{x:1}};
 assert.equal(await guardD35Resolver(held,(x)=>x)(request),request);
 await assert.rejects(guardD35Resolver(held,()=>{throw Error('ORIGINAL');})(),/ORIGINAL/);
});
test('D35 E2: malformed, valid-looking, close and conflicting selections all held before callbacks',async()=>{
 for(const env of [{[K]:''},{[K]:undefined},{[K]:'{"schema":1}'},{[C]:'invalid'},{[K]:'x',[C]:'y',SCOPEPROOF_JUDGE_AUTHORITY:'x'}]){
  let calls=0;const guarded=guardD35Resolver(createD35EntryBarrier(()=>env),()=>{calls++;});
  await assert.rejects(guarded({payload:{phase:'evaluate'}}),blocked);assert.equal(calls,0);
 }
});
test('D35 E2: warm module latches a later selection even after removal',async()=>{
 const env={},held=createD35EntryBarrier(()=>env);let calls=0;
 const a=guardD35Resolver(held,()=>++calls),b=guardD35Resolver(held,()=>++calls);
 assert.equal(await a(),1);env[C]='';await assert.rejects(b(),blocked);delete env[C];await assert.rejects(a(),blocked);assert.equal(calls,1);
});
test('D35 E2: missing or throwing environment fails closed',async()=>{
 for(const get of [()=>null,()=>{throw Error('PRIVATE-SENTINEL');}])await assert.rejects(guardD35Resolver(createD35EntryBarrier(get),()=>assert.fail('fallback'))(),blocked);
});
// Import actual entrypoints with mocked platform dependencies. No SDK calls.
async function load(path,env){
 const name='__d35_e2_test__',calls=[],handlers={};
 const forbidden=()=>{calls.push('platform');throw Error('PLATFORM_CALLED');};
 class ResolverModule{define(n,f){handlers[n]=f;}getDefinitions(){return handlers;}}
 const deps={ResolverModule,api:{asUser:forbidden},route:forbidden,getAppContext:forbidden,kvs:{entity:forbidden,get:forbidden,transact:forbidden},Filter:class{},FilterConditions:{equalTo:x=>x},WhereConditions:{},privacy:{},asApp:forbidden,env};
 globalThis[name]=deps;
 let s=readFileSync(new URL('../'+path,import.meta.url),'utf8');
 s=s.replace(/import ResolverModule from '@forge\/resolver';/,"const {ResolverModule}=globalThis."+name+";");
 s=s.replace(/import api, \{ route, getAppContext \} from '@forge\/api';/,"const {api,route,getAppContext}=globalThis."+name+";");
 s=s.replace(/import \{ getAppContext, asApp \} from '@forge\/api';/,"const {getAppContext,asApp}=globalThis."+name+";");
 s=s.replace(/import \{ privacy,getAppContext,asApp,route \} from '@forge\/api';/,"const {privacy,getAppContext,asApp,route}=globalThis."+name+";");
 s=s.replace(/import \{[^}]+\} from '@forge\/kvs';/,"const {kvs,Filter,FilterConditions,WhereConditions}=globalThis."+name+";");
 s=s.replace(/from '(\.[^']+)'/g,(_,rel)=>'from '+JSON.stringify(new URL(rel,new URL('../'+path,import.meta.url)).href));
 s=s.replaceAll('process.env','globalThis.'+name+'.env');
 const {handler}=await import('data:text/javascript;base64,'+Buffer.from(s+'\n// '+(++serial)).toString('base64'));
 return {handler,calls,dispose:()=>{delete globalThis[name];}};
}
let serial=0;
test('D35 E2: actual resolver blocks all four operations even with invalid historic actor mode',async()=>{
 const m=await load('src/index.js',{[K]:'invalid',SCOPEPROOF_ACTOR_MODE:'bad',SCOPEPROOF_JUDGE_AUTHORITY:'x'});
 try{assert.deepEqual(Object.keys(m.handler).sort(),['command','evaluationAdmission','getReview','listReviews']);
 for(const f of Object.values(m.handler))await assert.rejects(f({payload:{},context:{accountId:'synthetic'}}),blocked);
 assert.deepEqual(m.calls,[]);}finally{m.dispose();}
});
test('D35 E2: actual resolver created without selector blocks later selection and removal',async()=>{
 const env={},m=await load('src/index.js',env);
 try{env[C]='';await assert.rejects(m.handler.getReview({payload:{}}),blocked);delete env[C];await assert.rejects(m.handler.evaluationAdmission({payload:{}}),blocked);assert.deepEqual(m.calls,[]);}finally{m.dispose();}
});
test('D35 E2: actual installation handler blocks before capture or historic routes',async()=>{
 const m=await load('src/privacy/forge-installation.js',{[K]:'',SCOPEPROOF_BOOTSTRAP_MODE:'capture',SCOPEPROOF_JUDGE_AUTHORITY:'x'});
 try{await assert.rejects(m.handler({}),blocked);assert.deepEqual(m.calls,[]);}finally{m.dispose();}
});
test('D35 E2: actual scheduled handler holds rather than reports success, no historical writer',async()=>{
 const m=await load('src/privacy/forge-audit.js',{[C]:'bad',SCOPEPROOF_PRIVACY_MODE:'fixture-report',SCOPEPROOF_JUDGE_AUTHORITY:'x'});
 try{assert.deepEqual(await m.handler(),{statusCode:500});assert.deepEqual(m.calls,[]);}finally{m.dispose();}
});

test('D35 R6: actual native selector holds all three entrypoints; admin is registered only for native mode',async()=>{
 const env={[NATIVE_SELECTOR]:'isolated-v1'},r=await load('src/index.js',env);
 try{assert.deepEqual(Object.keys(r.handler).sort(),['command','evaluationAdmission','getReview','listReviews','nativeAdmin']);
 for(const f of Object.values(r.handler))await assert.rejects(f({payload:{}}),blocked);
 assert.deepEqual(r.calls,[]);delete env[NATIVE_SELECTOR];await assert.rejects(r.handler.nativeAdmin({payload:{}}),blocked);}finally{r.dispose();}
 for(const path of ['src/privacy/forge-installation.js','src/privacy/forge-audit.js']){
  const m=await load(path,{[NATIVE_SELECTOR]:'isolated-v1'});
  try{if(path.endsWith('forge-audit.js'))assert.deepEqual(await m.handler(),{statusCode:500});else await assert.rejects(m.handler({}),blocked);assert.deepEqual(m.calls,[]);}finally{m.dispose();}
 }
});

test('D35 R65D1: QA selector holds every real entrypoint with default provider null',async()=>{
 const env={[NATIVE_SELECTOR]:'isolated-qa-v1'},r=await load('src/index.js',env);
 try{assert.deepEqual(Object.keys(r.handler).sort(),['command','evaluationAdmission','getReview','listReviews','nativeAdmin']);
 for(const f of Object.values(r.handler))await assert.rejects(f({payload:{}}),blocked);
 assert.deepEqual(r.calls,[]);}finally{r.dispose();}
 for(const path of ['src/privacy/forge-installation.js','src/privacy/forge-audit.js']){
  const m=await load(path,{[NATIVE_SELECTOR]:'isolated-qa-v1'});
  try{if(path.endsWith('forge-audit.js'))assert.deepEqual(await m.handler(),{statusCode:500});else await assert.rejects(m.handler({}),blocked);assert.deepEqual(m.calls,[]);}finally{m.dispose();}
 }
});
