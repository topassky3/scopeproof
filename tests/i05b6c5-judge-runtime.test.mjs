import test from 'node:test';
import assert from 'node:assert/strict';
import {APP_ID,BOOTSTRAP_KEY} from '../src/privacy/fresh-installation.js';
import {CATALOG_RELEASE_CONTROL,prepareFrozenCatalogRelease,prepareFrozenJudgeCatalog} from '../src/privacy/catalog-release-gate.js';
const JOB='scopeproof-privacy-job',REVIEW='scopeproof-review',NOMINAL='privacy-control:v1:reviews',QA='catalog-qa:v1:control';
const token='00000000-0000-4000-8000-000000000001',envId='00000000-0000-4000-8000-000000000002';
function setup(id='00000000-0000-4000-8000-000000000003'){
 const context={environmentType:'STAGING',moduleKey:'scopeproof-privacy-audit',appAri:{appId:APP_ID,toString:()=> 'ari:cloud:ecosystem::app/'+APP_ID},installationAri:{installationId:id,toString:()=> 'ari:cloud:ecosystem::installation/'+id},environmentAri:{environmentId:envId}};
 const env={SCOPEPROOF_ACTOR_MODE:'named',SCOPEPROOF_BOOTSTRAP_MODE:'disabled',SCOPEPROOF_PRIVACY_MODE:'disabled',SCOPEPROOF_PRIVACY_WRITE_MODE:'frozen',SCOPEPROOF_CATALOG_RELEASE_MODE:'prepare',SCOPEPROOF_CATALOG_RELEASE_INSTALLATION:id};
 const stores={[JOB]:new Map([[BOOTSTRAP_KEY,{revision:'0',token,payload:{schema:1,kind:'install-event',appId:APP_ID,installationId:id,environmentId:envId}}]]),[REVIEW]:new Map()},ordinary=new Map();
 let reads=0,transactions=0,attempts=0,before=()=>{},lost=false,paginated=false;
 class Filter{conditions=[];and(k,v){this.conditions.push([k,v]);return this;}}
 const FilterConditions={equalTo:v=>({eq:v}),notExists:()=>({missing:true})};
 const query=map=>({index(){return this;},limit(){return this;},async getMany(){reads++;return {results:[...map.keys()].map(key=>({key})),...(paginated?{nextCursor:'next'}:{})};}});
 const kvs={async get(k){reads++;return structuredClone(ordinary.get(k));},entity(n){return {async get(k){reads++;return structuredClone(stores[n].get(k));},query:()=>query(stores[n])};},query:()=>query(ordinary),transact(){const ops=[];const b={check(k,o){ops.push({k,o});return b;},set(k,v,o){ops.push({k,v,o});return b;},async execute(){attempts++;const hook=before;before=()=>{};await hook();for(const {k,o} of ops){const row=stores[o.entityName].get(k);if(!o.conditions.conditions.every(([f,p])=>p.missing?row?.[f]===undefined:row?.[f]===p.eq))throw Error('conflict');}for(const {k,v,o} of ops)if(v!==undefined)stores[o.entityName].set(k,structuredClone(v));transactions++;if(lost)throw Error('lost response');}};return b;}};
 const deps={kvs,Filter,FilterConditions};
 const run=(c=context,e=env,authorizeFresh=async()=>true)=>prepareFrozenCatalogRelease(deps,c,e,{authorizeFresh});
 return {context,env,stores,ordinary,deps,run,counts:()=>({reads,transactions,attempts}),intercept:fn=>{before=fn;},lose:()=>{lost=true;},paginate:()=>{paginated=true;}};
}

const issue={id:'123',key:'ABC-1',projectId:'10',projectKey:'ABC'};
const phases={prepare:'fresh-no-restore-no-bypass-registry-only',evaluate:'synthetic-only-no-restore-no-bypass',close:'terminal-close-only'};
function judgeEnv(m,phase,overrides={}){
 const {installationId}=m.context.installationAri,{environmentId}=m.context.environmentAri;
 return {SCOPEPROOF_ACTOR_MODE:'named',SCOPEPROOF_BOOTSTRAP_MODE:'disabled',SCOPEPROOF_PRIVACY_MODE:'disabled',SCOPEPROOF_PRIVACY_WRITE_MODE:'frozen',SCOPEPROOF_JUDGE_AUTHORITY:JSON.stringify({schema:1,entries:[{environmentType:m.context.environmentType,environmentId,installationId,projectId:issue.projectId,projectKey:issue.projectKey,issueId:issue.id,issueKey:issue.key,phase,attestation:phases[phase],...overrides}]})};
}
const ready=()=>true;
const prepare=(m,env=judgeEnv(m,'prepare'),authorizeFresh=ready)=>prepareFrozenJudgeCatalog(m.deps,m.context,env,{authorizeFresh});
const ctl=m=>m.stores[JOB].get(CATALOG_RELEASE_CONTROL);
import {judgeModeSelected,runJudgeCapture,runJudgeControl,createJudgeRuntimeHandlers} from '../src/privacy/judge-runtime.js';
const captureEnv=m=>({...judgeEnv(m,'prepare'),SCOPEPROOF_JUDGE_CAPTURE:'enabled'});
function captureConfig(m){const e=captureEnv(m);delete e.SCOPEPROOF_JUDGE_AUTHORITY;return e;}
function eventFor(m){return {id:m.context.installationAri.installationId,app:{id:APP_ID},environment:{id:envId},installerAccountId:'private-installer'};}
const control=(m,phase,env=judgeEnv(m,phase))=>runJudgeControl(m.deps,m.context,env);
function resolver(m,env,allow=true){
 const calls=[];const route=(strings,...values)=>strings.reduce((s,v,i)=>s+v+(i<values.length?values[i]:''),'');
 const api={asUser:()=>({requestJira:async path=>{calls.push(path);const data=path.includes('mypermissions')?{permissions:{EDIT_ISSUES:{havePermission:allow}}}:path.includes('/project/')?{id:'10',key:'ABC'}:{id:'123',key:'ABC-1',fields:{project:{id:'10',key:'ABC'}}};return {ok:true,json:async()=>data};}})};
 return {handlers:createJudgeRuntimeHandlers({...m.deps,api,route},m.context,env),calls};
}
const request=(payload,accountId='synthetic-user')=>({payload,context:{accountId}});
test('C5 any explicit judge variable selects exclusive route',()=>{assert.equal(judgeModeSelected({}),false);assert.equal(judgeModeSelected({SCOPEPROOF_JUDGE_CAPTURE:''}),true);assert.equal(judgeModeSelected({SCOPEPROOF_JUDGE_AUTHORITY:''}),true);});
test('C5 production denied before storage for all hosted entry points',async()=>{const m=setup();m.context.environmentType='PRODUCTION';assert.equal((await control(m,'prepare')).status,'held');assert.equal((await runJudgeCapture(m.deps,eventFor(m),{...m.context,moduleKey:'scopeproof-install-capture'},captureConfig(m))).status,'blocked');m.context.moduleKey='scopeproof-project';assert.throws(()=>resolver(m,judgeEnv(m,'evaluate')),/JUDGE_RUNTIME_BLOCKED/);assert.deepEqual(m.counts(),{reads:0,transactions:0,attempts:0});});
test('C5 capture route is receipt only and rejects conflicts',async()=>{const m=setup();m.stores[JOB].clear();m.context.moduleKey='scopeproof-install-capture';assert.equal((await runJudgeCapture(m.deps,eventFor(m),m.context,captureEnv(m))).status,'blocked');assert.deepEqual(m.counts(),{reads:0,transactions:0,attempts:0});assert.equal((await runJudgeCapture(m.deps,eventFor(m),m.context,captureConfig(m))).status,'captured');assert.equal(m.stores[JOB].size,1);assert.equal(m.stores[REVIEW].size,0);});
test('C5 conflicting modes and non-control module cannot initialize',async()=>{const m=setup();assert.equal((await control(m,'prepare',captureEnv(m))).status,'held');m.context.moduleKey='scopeproof-project';assert.equal((await control(m,'prepare')).status,'held');assert.deepEqual(m.counts(),{reads:0,transactions:0,attempts:0});});
test('C5 staged prepare, open, authenticated catalog workflow and independent close',async()=>{const m=setup();assert.equal((await control(m,'prepare')).status,'prepared');assert.equal((await control(m,'evaluate')).status,'open');m.context.moduleKey='scopeproof-project';const env=judgeEnv(m,'evaluate'),{handlers:h}=resolver(m,env);let r=(await h.getReview(request({issueKey:'ABC-1'}))).review;assert.equal(r.revision,0);for(const [type,props] of [['addRequirement',{title:'Users can sign in using SSO'}],['addEvidence',{requirementId:'RQ-01',title:'Automated test result',result:'passed'}],['approve',{}],['publishVersion',{requirementId:'RQ-01',title:'SSO requires mandatory MFA'}],['addEvidence',{requirementId:'RQ-01',title:'Regression test result',result:'passed'}],['approve',{}]])r=(await h.command(request({issueKey:'ABC-1',command:{type,expectedRevision:r.revision,...props}}))).review;assert.equal(r.revision,6);assert.equal(r.approvals.length,2);assert.equal((await h.listReviews(request({projectKey:'ABC'}))).length,1);m.context.moduleKey='scopeproof-privacy-audit';assert.equal((await control(m,'close')).status,'closed');assert.equal((await control(m,'evaluate')).status,'held');m.context.moduleKey='scopeproof-project';await assert.rejects(h.getReview(request({issueKey:'ABC-1'})));});
test('C5 wrong scope and missing auth cannot access storage or Jira; denied edit cannot mutate',async()=>{const m=setup();await control(m,'prepare');await control(m,'evaluate');m.context.moduleKey='scopeproof-project';const {handlers:h,calls}=resolver(m,judgeEnv(m,'evaluate'),false),before=m.counts();await assert.rejects(h.getReview(request({issueKey:'ABC-2'})),/JUDGE_RUNTIME_BLOCKED/);await assert.rejects(h.getReview(request({issueKey:'ABC-1'},'')),/AUTH_REQUIRED/);assert.equal(calls.length,0);await assert.rejects(h.command(request({issueKey:'ABC-1',command:{type:'addRequirement',title:'Users can sign in using SSO',expectedRevision:0}})),/EDIT_PERMISSION_REQUIRED/);assert.deepEqual(m.counts(),before);});
