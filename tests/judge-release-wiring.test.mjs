import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {APP_ID} from '../src/privacy/fresh-installation.js';
import {RECEIPT,CONTROL,PREFIX} from '../src/privacy/judge-release-core.js';
import {createJudgeReleaseEntrypoints,judgeReleaseOperations,hostedJudgeReleaseAuthority} from '../src/privacy/judge-release-entry.js';
const uid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const digest='a'.repeat(64), clone=x=>structuredClone(x), JOB='scopeproof-privacy-job', REVIEW='scopeproof-review';
function setup(n=1){
 const installationAri={installationId:uid(n),toString:()=> 'ari:cloud:ecosystem::installation/'+uid(n)};
 const context={environmentType:'PRODUCTION',moduleKey:'scopeproof-install-capture',invocationId:uid(50),appVersion:'1.0.0',
  appAri:{appId:APP_ID,toString:()=> 'ari:cloud:ecosystem::app/'+APP_ID},installationAri,
  environmentAri:{environmentId:uid(99),toString:()=> 'ari:cloud:ecosystem::environment/'+APP_ID+'/'+uid(99)},
  installation:{ari:installationAri,contexts:[{resourceOwner:'jira',cloudId:uid(n+100)}]}};
 const stores={[JOB]:new Map(),[REVIEW]:new Map()},ordinary=new Map(),permissions={admin:true,edit:true,browse:true};
 let writes=0,release=true,fresh=true,beforeTx=null,loseResponse=false;
 const calls=[];
 class Filter{conditions=[];and(k,v){this.conditions.push([k,v]);return this;}}
 const FilterConditions={equalTo:v=>({eq:v}),notExists:()=>({missing:true})};
 const query=map=>({index(){return this;},limit(){return this;},async getMany(){return {results:[...map.keys()].map(key=>({key}))};}});
 const kvs={async get(k){return clone(ordinary.get(k));},query:()=>query(ordinary),entity:name=>({get:async k=>{calls.push([name,k]);return clone(stores[name].get(k));},query:()=>query(stores[name])}),transact(){
  const ops=[],tx={check(k,o){ops.push({k,o});return tx;},set(k,v,o){ops.push({k,v,o});return tx;},async execute(){
   if(beforeTx){const fn=beforeTx;beforeTx=null;fn();}
   for(const {k,o} of ops){const r=stores[o.entityName].get(k);if(!o.conditions.conditions.every(([f,p])=>p.missing?r?.[f]===undefined:r?.[f]===p.eq))throw Error('conflict');}
   for(const {k,v,o} of ops)if(v!==undefined){stores[o.entityName].set(k,clone(v));writes++;}
   if(loseResponse){loseResponse=false;throw Error('lost response');}
  }};return tx;
 }};
 const route=(parts,...values)=>parts.reduce((s,p,i)=>s+p+(i<values.length?values[i]:''),'');
 const response=(body,status=200)=>({ok:status===200,status,json:async()=>body});
 const api={asUser:()=>({requestJira:async p=>{
  if(p.includes('mypermissions'))return response({permissions:{ADMINISTER:{havePermission:permissions.admin},BROWSE_PROJECTS:{havePermission:permissions.browse},EDIT_ISSUES:{havePermission:permissions.edit}}});
  if(p.includes('/project/'))return response({id:'10',key:'ABC'});
  if(!permissions.browse)return response({},403);
  const second=p.includes('ABC-2')||p.includes('/124?');
  return response({id:second?'124':'123',key:second?'ABC-2':'ABC-1',fields:{project:{id:'10',key:'ABC'},summary:'never-persist-this-summary'}});
 }})};
 const deps={kvs,Filter,FilterConditions,api,route},opts={deps,getContext:()=>context,authorizeRelease:async()=>release,authorizeFresh:async()=>fresh,policyDigest:digest};
 const authority=Object.freeze({authorizeRelease:opts.authorizeRelease,authorizeFresh:opts.authorizeFresh,policyDigest:digest});
 const env={SCOPEPROOF_ACTOR_MODE:'named',SCOPEPROOF_BOOTSTRAP_MODE:'disabled',SCOPEPROOF_PRIVACY_MODE:'disabled',SCOPEPROOF_PRIVACY_WRITE_MODE:'frozen',SCOPEPROOF_JUDGE_RELEASE:'judge-v1'};
 let provider=authority;
 const core=createJudgeReleaseEntrypoints({deps,getContext:()=>context,getEnv:()=>env,getAuthority:()=>provider});
 const event={id:uid(n),app:{id:APP_ID,version:'1.0.0'},environment:{id:uid(99)},installerAccountId:'never-persist-installer'};
 return {context,stores,ordinary,permissions,opts,core,event,calls,env,authority,withdraw:()=>{provider=null;},writes:()=>writes,setRelease:v=>release=v,setFresh:v=>fresh=v,
  beforeTx:fn=>beforeTx=fn,lose:()=>loseResponse=true,
  capture:()=>{context.moduleKey='scopeproof-install-capture';return core.installation(event);},
  invoke:(op,p,account='licensed-test-actor')=>{context.moduleKey='scopeproof-project';return core.resolve(op,{payload:p,context:{accountId:account,accountType:'licensed'}});}};
}

const request=payload=>({payload,context:{accountId:'licensed-test-actor',accountType:'licensed'}});
const activate=m=>m.invoke('startEvaluation',{syntheticOnly:true,policyDigest:digest});
const read=m=>m.invoke('getReview',{issueKey:'ABC-1'});
const command=(m,command)=>m.invoke('command',{issueKey:'ABC-1',command});
test('R65H2: exclusive composition with injected authority preserves persistent judge workflow',async()=>{
 const m=setup();await m.capture();
 assert.deepEqual(await m.invoke('getEvaluationStatus',{}),{state:'pending',canStart:true,policyDigest:digest});
 await activate(m);assert.deepEqual(await m.invoke('getEvaluationStatus',{}),{state:'active',canStart:false,canClose:true});
 await command(m,{type:'addRequirement',title:'Automated tests pass',mandatory:true,expectedRevision:0});
 await command(m,{type:'addEvidence',requirementId:'RQ-01',title:'Automated test result',result:'passed',url:'',expectedRevision:1});
 await command(m,{type:'approve',note:'Current evidence reviewed',expectedRevision:2});
 const r=await read(m);assert.equal(r.catalogMode,'judge-release');assert.equal(r.catalogWritesEnabled,true);assert.equal(r.review.revision,3);
 const before=clone([...m.stores[REVIEW]]);
 await m.invoke('closeEvaluation',{confirm:'FREEZE_EVALUATION'});
 assert.deepEqual([...m.stores[REVIEW]],before);await assert.rejects(read(m));await assert.rejects(activate(m));
});
test('R65H2: actual default authority held, no context or storage, scheduled not a reporting success',async()=>{
 const m=setup();let contextReads=0;
 const d=createJudgeReleaseEntrypoints({deps:m.opts.deps,getEnv:()=>m.env,getContext:()=>{contextReads++;throw Error('not reached');}});
 assert.equal(hostedJudgeReleaseAuthority(),null);
 assert.deepEqual(await d.resolve('getEvaluationStatus',request({})),{state:'held',canStart:false});
 for(const op of judgeReleaseOperations.filter(op=>op!=='getEvaluationStatus'))await assert.rejects(d.resolve(op,request({})));
 await assert.rejects(d.installation(m.event));assert.deepEqual(await d.scheduled(),{statusCode:500});
 assert.equal(contextReads,0);assert.equal(m.writes(),0);assert.equal(m.calls.length,0);
});
test('R65H2: wrong selector, competing mode and withdrawal fail closed',async()=>{
 const m=setup();m.env.SCOPEPROOF_JUDGE_RELEASE='bad';await assert.rejects(m.capture());
 m.env.SCOPEPROOF_JUDGE_RELEASE='judge-v1';m.env.D35_QA_CONFIG='conflict';await assert.rejects(m.capture());delete m.env.D35_QA_CONFIG;
 await m.capture();await activate(m);const before=m.writes();m.withdraw();await assert.rejects(read(m));
 assert.deepEqual(await m.invoke('getEvaluationStatus',{}),{state:'held',canStart:false});assert.equal(m.writes(),before);
});
test('R65H2: separate manifest only replaces three handler pointers, no historic fallback',()=>{
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
 assert.equal(read('competition/manifest.judge.yml'),read('manifest.yml').replace('handler: privacy/forge-installation.handler','handler: privacy/judge-release.installation').replace('handler: privacy/forge-audit.handler','handler: privacy/judge-release.scheduled').replace('handler: index.handler','handler: privacy/judge-release.handler'));
 const s=read('src/privacy/judge-release.js');assert.match(s,/getEnv:\(\)=>process\.env/);assert.match(s,/getAppContext/);assert.doesNotMatch(s,/forge-audit|forge-installation|\.\/index|competition-qa/);
});
test('R65H2: frontend opt-in mounts original App only after active status, minimized mode, no fallback',()=>{
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
 const gate=read('src/app/JudgeReleaseGate.tsx'),main=read('src/main.tsx'),app=read('src/app/App.tsx');
 assert.match(main,/judgeSelected \? \(judgeBuild \? <JudgeReleaseGate\/>/);
 assert.match(gate,/!busy&&current\.state==='active'&&<App judgeRelease\/>/);
 assert.match(gate,/setCurrent\(held\)/);assert.match(gate,/FREEZE_EVALUATION/);
 assert.match(app,/judgeRelease&&\(data\?\.catalogMode!=='judge-release'/);
 assert.match(app,/if\(judgeRelease\)setD35Mode\(true\);else setD35Mode\(data\?\.d35Mode==='staging-minimized'\)/);
 assert.match(app,/minimized=\{d35Mode\}/);
 assert.match(app,/catalog\?'Current evidence reviewed'/);
});
