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
test('C3 gate binds exact target in both simulated environments without opening writes',async()=>{
 for(const type of ['STAGING','PRODUCTION']){const m=setup();m.context.environmentType=type;const r=await prepare(m);assert.equal(r.status,'prepared');assert.equal(r.writesEnabled,false);assert.equal(r.releaseReady,false);assert.equal(ctl(m).payload.kind,'judge-catalog');assert.deepEqual(ctl(m).payload.target,{environmentType:type,projectId:'10',projectKey:'ABC',issueId:'123',issueKey:'ABC-1'});assert.equal(ctl(m).payload.phase,'frozen');assert.deepEqual(ctl(m).payload.keys,[]);assert.equal(m.counts().transactions,1);}
});
test('C3 gate denies wrong phase, missing independent authority and foreign module before storage',async()=>{
 const m=setup();assert.equal((await prepare(m,judgeEnv(m,'evaluate'))).status,'blocked');assert.equal((await prepare(m,judgeEnv(m,'prepare'),()=>false)).status,'blocked');assert.equal((await prepareFrozenJudgeCatalog(m.deps,m.context,judgeEnv(m,'prepare'))).status,'blocked');m.context.moduleKey='scopeproof-project';assert.equal((await prepare(m)).status,'blocked');assert.deepEqual(m.counts(),{reads:0,transactions:0,attempts:0});
});
test('C3 gate denies missing receipt, prior J6 registry, legacy data and authority retarget',async()=>{
 for(const change of [m=>m.stores[JOB].delete(BOOTSTRAP_KEY),m=>m.ordinary.set('review:123',{}),m=>m.stores[JOB].set(CATALOG_RELEASE_CONTROL,{revision:'1',token,payload:{phase:'closed'}})]){const m=setup();change(m);const old=structuredClone(ctl(m));assert.equal((await prepare(m)).status,'held');assert.equal(m.counts().attempts,0);assert.deepEqual(ctl(m),old);}
 const m=setup(),env=judgeEnv(m,'prepare');assert.equal((await prepare(m,env,()=>{Object.assign(env,judgeEnv(m,'prepare',{issueId:'124'}));return true;})).status,'blocked');assert.equal(m.counts().attempts,0);
});
test('C3 gate retains original J6 schema and cannot overwrite existing judge registry',async()=>{
 const a=setup();assert.equal((await a.run()).status,'prepared');assert.equal(ctl(a).payload.kind,'catalog-release');assert.equal(Object.hasOwn(ctl(a).payload,'target'),false);assert.equal((await prepare(a)).status,'held');const b=setup();await prepare(b);const old=structuredClone(ctl(b));assert.equal((await b.run()).status,'held');assert.deepEqual(ctl(b),old);
});
async function ioFor(m,phase,options={},env=judgeEnv(m,phase)){
 const {createJudgeCatalogIO}=await import('../src/privacy/catalog-release-storage.js');return createJudgeCatalogIO(m.deps,m.context,env,{authorizeEvaluate:ready,authorizeClose:ready,...options});
}
async function storeFor(io){const {createCatalogStore}=await import('../src/privacy/catalog-store.js');return createCatalogStore(io,{writeMode:'isolated-test',authorizeWrite:async()=>true});}
const add=(store,i=issue)=>store.command(i,{type:'addRequirement',expectedRevision:0,title:'Users can sign in using SSO'});
test('C3 storage composed catalog workflow in simulated production retains scope and terminal close',async()=>{
 const m=setup();m.context.environmentType='PRODUCTION';assert.equal((await prepare(m)).status,'prepared');const io=await ioFor(m,'evaluate');const store=await storeFor(io);await assert.rejects(add(store),/CATALOG_RELEASE_HELD/);await io.open();let r=(await add(store)).review;for(const [type,props] of [['addEvidence',{requirementId:'RQ-01',title:'Automated test result',result:'passed'}],['approve',{}],['publishVersion',{requirementId:'RQ-01',title:'SSO requires mandatory MFA'}],['addEvidence',{requirementId:'RQ-01',title:'Regression test result',result:'passed'}],['approve',{}]])r=(await store.command(issue,{type,expectedRevision:r.revision,...props})).review;assert.equal(r.revision,6);assert.equal(r.approvals.length,2);assert.deepEqual(await store.candidateKeys('10'),['ABC-1']);assert.equal((await (await ioFor(m,'close')).close()).phase,'closed');await assert.rejects(io.open(),/CATALOG_RELEASE_HELD/);await assert.rejects(store.getReview(issue),/CATALOG_RELEASE_HELD/);
});
test('C3 storage wrong target, project and control module denied; no retarget of stored binding',async()=>{
 const m=setup();await prepare(m);const io=await ioFor(m,'evaluate');m.context.moduleKey='scopeproof-project';const before=m.counts();await assert.rejects(io.open(),/CATALOG_RELEASE_HELD/);assert.deepEqual(m.counts(),before);m.context.moduleKey='scopeproof-privacy-audit';await io.open();const n=m.counts();await assert.rejects(io.get('review:124'),/CATALOG_RELEASE_HELD/);await assert.rejects(io.listPage('11'),/CATALOG_RELEASE_HELD/);assert.deepEqual(m.counts(),n);const other=await ioFor(m,'evaluate',{},judgeEnv(m,'evaluate',{issueId:'124'}));await assert.rejects(other.get('review:124'),/CATALOG_RELEASE_HELD/);const store=await storeFor(io);
 const snapshot=structuredClone(ctl(m)),counts=m.counts();
 // The public store intentionally masks unconfirmed commit outcomes. Verify
 // the actual rejection and that the underlying guard ran before a transaction.
 await assert.rejects(add(store,{...issue,key:'ABC-2'}),{message:'COMMIT_OUTCOME_UNKNOWN: Reload before any retry.'});
 assert.equal(m.counts().attempts,counts.attempts);
 assert.equal(m.counts().transactions,counts.transactions);
 assert.deepEqual(ctl(m),snapshot);
 assert.equal(m.stores[REVIEW].size,0);
});
test('C3 storage explicit close fences prepared create and cannot reopen',async()=>{
 const m=setup();await prepare(m);const io=await ioFor(m,'evaluate');await io.open();const close=await ioFor(m,'close');const store=await storeFor(io);m.intercept(async()=>{await close.close();});await assert.rejects(add(store));assert.equal(ctl(m).payload.phase,'closed');assert.equal(m.stores[REVIEW].size,0);await assert.rejects(io.open(),/CATALOG_RELEASE_HELD/);assert.equal((await close.close()).phase,'closed');
});
test('C3 storage rejects missing authority, changed configuration and J6 historical control',async()=>{
 const m=setup();await prepare(m);const env=judgeEnv(m,'evaluate');const io=await ioFor(m,'evaluate',{},env);await io.open();delete env.SCOPEPROOF_JUDGE_AUTHORITY;const before=m.counts();await assert.rejects(io.get('review:123'),/CATALOG_RELEASE_HELD/);assert.deepEqual(m.counts(),before);const denied=await ioFor(m,'close',{authorizeClose:()=>false});await assert.rejects(denied.close(),/CATALOG_RELEASE_HELD/);const old=setup();await old.run();const candidate=await ioFor(old,'evaluate');await assert.rejects(candidate.open(),/CATALOG_RELEASE_HELD/);assert.equal(ctl(old).payload.kind,'catalog-release');
});
