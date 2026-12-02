import test from 'node:test';
import assert from 'node:assert/strict';
import {APP_ID,BOOTSTRAP_KEY} from '../src/privacy/fresh-installation.js';
import {CATALOG_RELEASE_CONTROL,prepareFrozenCatalogRelease} from '../src/privacy/catalog-release-gate.js';
import {createIsolatedCatalogReleaseIO} from '../src/privacy/catalog-release-storage.js';
import {createCatalogStore} from '../src/privacy/catalog-store.js';
import {CATALOG_REQUIREMENTS,CATALOG_EVIDENCE} from '../src/privacy/catalog-candidate.js';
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
test('J6A prepares only a frozen registry for two distinct fresh staging installations',async()=>{
 const a=setup(),b=setup('00000000-0000-4000-8000-000000000004');
 for(const m of [a,b]){const r=await m.run();assert.equal(r.status,'prepared');for(const k of ['writesEnabled','releaseReady','reportEligible','completeInstallation','rightsComplete'])assert.equal(r[k],false);assert.equal(m.counts().transactions,1);const row=m.stores[JOB].get(CATALOG_RELEASE_CONTROL);assert.equal(row.payload.phase,'frozen');assert.deepEqual(row.payload.keys,[]);assert.equal(row.payload.installationId,m.context.installationAri.installationId);assert.equal(m.stores[REVIEW].size,0);assert.equal(m.stores[JOB].size,2);assert.ok(!JSON.stringify(r).includes(row.payload.installationId));}
 assert.notEqual(a.stores[JOB].get(CATALOG_RELEASE_CONTROL).token,b.stores[JOB].get(CATALOG_RELEASE_CONTROL).token);
});
test('J6A invalid environment, identity, configuration and missing authority never touch storage',async()=>{
 const m=setup();for(const [c,e] of [[{...m.context,environmentType:'PRODUCTION'},m.env],[{...m.context,moduleKey:'other'},m.env],[m.context,{...m.env,SCOPEPROOF_CATALOG_RELEASE_INSTALLATION:envId}],[m.context,{...m.env,SCOPEPROOF_PRIVACY_WRITE_MODE:'managed'}],[m.context,{...m.env,SCOPEPROOF_J5_INSPECT:'x'}]])assert.equal((await m.run(c,e)).status,'blocked');
 assert.equal((await prepareFrozenCatalogRelease(m.deps,m.context,m.env)).status,'blocked');assert.equal((await m.run(m.context,m.env,async()=>false)).status,'blocked');assert.deepEqual(m.counts(),{reads:0,transactions:0,attempts:0});
});
test('J6A prior controls, wrong receipt, legacy, historical review or pagination hold before mutation',async()=>{
 for(const mutate of [m=>m.stores[JOB].set(NOMINAL,{}),m=>m.stores[JOB].set(QA,{}),m=>m.stores[JOB].delete(BOOTSTRAP_KEY),m=>m.stores[JOB].get(BOOTSTRAP_KEY).payload.installationId=envId,m=>m.ordinary.set('review:1',{}),m=>m.stores[REVIEW].set('review:1',{}),m=>m.paginate()]){const m=setup();mutate(m);assert.equal((await m.run()).status,'held');assert.equal(m.counts().attempts,0);}
});
test('J6A withdrawn authority before transaction holds without writes',async()=>{const m=setup();let calls=0;assert.equal((await m.run(m.context,m.env,async()=>++calls===1)).status,'held');assert.equal(m.counts().attempts,0);});
test('J6A receipt or historical control race fences preparation atomically',async()=>{for(const change of [m=>m.stores[JOB].get(BOOTSTRAP_KEY).token=envId,m=>m.stores[JOB].set(QA,{revision:'1',token,payload:{}})]){const m=setup();m.intercept(()=>change(m));assert.equal((await m.run()).status,'held');assert.equal(m.counts().transactions,0);assert.equal(m.stores[JOB].has(CATALOG_RELEASE_CONTROL),false);}});
test('J6A exact lost response verified, duplicate invocation never overwrites',async()=>{const m=setup();m.lose();assert.equal((await m.run()).status,'prepared');const row=structuredClone(m.stores[JOB].get(CATALOG_RELEASE_CONTROL));assert.equal((await m.run()).status,'held');assert.deepEqual(m.stores[JOB].get(CATALOG_RELEASE_CONTROL),row);assert.equal(m.counts().attempts,1);});
test('J6A unknown failures sanitized and post-commit authority loss leaves frozen control held',async()=>{const m=setup();m.intercept(()=>{throw Error('private identifier');});const r=await m.run();assert.equal(r.status,'held');assert.ok(!JSON.stringify(r).includes('private identifier'));const n=setup();let calls=0;assert.equal((await n.run(n.context,n.env,async()=>++calls<3)).status,'held');assert.equal(n.stores[JOB].get(CATALOG_RELEASE_CONTROL).payload.phase,'frozen');});
const issue={id:'123',key:'ABC-1',projectId:'10',projectKey:'ABC'};
const physicalKey='catalog-release:review:123';
const qaEnv=m=>({...m.env,SCOPEPROOF_CATALOG_RELEASE_MODE:'isolated-qa'});
const qaIO=(m,authorizeQa=async()=>true,authorizeClose=async()=>true)=>createIsolatedCatalogReleaseIO(m.deps,m.context,qaEnv(m),{authorizeQa,authorizeClose});
const prepared=async()=>{const m=setup();assert.equal((await m.run()).status,'prepared');return m;};
const qaStore=io=>createCatalogStore(io,{writeMode:'isolated-test',authorizeWrite:async()=>true});
const add=(store,i=issue,expectedRevision=0)=>store.command(i,{type:'addRequirement',expectedRevision,title:CATALOG_REQUIREMENTS[0]});
test('J6C frozen registry cannot serve writes; exact authorized opening and terminal close',async()=>{
 const m=await prepared(),io=qaIO(m),store=qaStore(io);
 await assert.rejects(add(store),/CATALOG_RELEASE_HELD/);assert.equal(m.stores[REVIEW].size,0);
 assert.equal((await io.open()).phase,'qa-open');await add(store);assert.equal((await io.close()).phase,'closed');
 await assert.rejects(io.open(),/CATALOG_RELEASE_HELD/);await assert.rejects(store.getReview(issue),/CATALOG_RELEASE_HELD/);
 assert.equal(m.stores[REVIEW].get(physicalKey).revision,'1');
});
test('J6C composed catalog store retains approval, versioning, explicit reapproval and project listing',async()=>{
 const m=await prepared(),io=qaIO(m),store=qaStore(io);await io.open();let r=(await add(store)).review;
 const run=async(type,props={})=>{r=(await store.command(issue,{type,expectedRevision:r.revision,...props})).review;};
 await run('addEvidence',{requirementId:'RQ-01',title:CATALOG_EVIDENCE[0],result:'passed'});await run('approve');
 await run('publishVersion',{requirementId:'RQ-01',title:CATALOG_REQUIREMENTS[1]});
 await run('addEvidence',{requirementId:'RQ-01',title:CATALOG_EVIDENCE[1],result:'passed'});await run('approve');
 assert.equal(r.revision,6);assert.equal(r.approvals.length,2);assert.equal(r.evidence.length,2);
 assert.deepEqual(await store.candidateKeys('10'),['ABC-1']);assert.deepEqual(await store.candidateKeys('11'),[]);
 assert.deepEqual(m.stores[JOB].get(CATALOG_RELEASE_CONTROL).payload.keys,[physicalKey]);
 assert.equal(m.stores[REVIEW].has('review:123'),false);
});
test('J6C isolated installations can hold identical logical issue ids without crossing storage',async()=>{
 const a=await prepared(),b=setup('00000000-0000-4000-8000-000000000004');await b.run();
 const ai=qaIO(a),bi=qaIO(b);await ai.open();await bi.open();await add(qaStore(ai));
 assert.equal((await qaStore(bi).getReview(issue)).review.revision,0);await add(qaStore(bi));
 assert.notEqual(a.stores[REVIEW].get(physicalKey).token,b.stores[REVIEW].get(physicalKey).token);
});
test('J6C concurrent creation atomically registers exactly one winner',async()=>{
 const m=await prepared(),io=qaIO(m),store=qaStore(io);await io.open();
 const results=await Promise.allSettled([add(store),add(store)]);
 assert.equal(results.filter(x=>x.status==='fulfilled').length,1);assert.deepEqual(m.stores[JOB].get(CATALOG_RELEASE_CONTROL).payload.keys,[physicalKey]);
});
test('J6C close fences a prepared create and a prepared update',async()=>{
 for(const update of [false,true]){const m=await prepared(),io=qaIO(m),store=qaStore(io);await io.open();if(update)await add(store);
  m.intercept(()=>io.close());await assert.rejects(add(store,issue,update?1:0),/COMMIT_OUTCOME_UNKNOWN/);
  assert.equal(m.stores[REVIEW].get(physicalKey)?.revision,update?'1':undefined);assert.equal(m.stores[JOB].get(CATALOG_RELEASE_CONTROL).payload.phase,'closed');}
});
test('J6C nominal and legacy collisions and missing registry membership fail closed',async()=>{
 for(const mutate of [m=>m.stores[REVIEW].set('review:123',{}),m=>m.ordinary.set(physicalKey,{}),m=>m.stores[REVIEW].set(physicalKey,{})]){
  const m=await prepared(),io=qaIO(m);await io.open();mutate(m);const before=m.counts().attempts;await assert.rejects(add(qaStore(io)),/CATALOG_RELEASE_HELD/);assert.equal(m.counts().attempts,before);
 }
});
test('J6C wrong environment and denied authority are blocked before storage',async()=>{
 const m=await prepared(),before=m.counts();assert.throws(()=>createIsolatedCatalogReleaseIO(m.deps,{...m.context,environmentType:'PRODUCTION'},qaEnv(m),{authorizeQa:async()=>true}),/CATALOG_RELEASE_HELD/);
 await assert.rejects(qaIO(m,async()=>false).open(),/CATALOG_RELEASE_HELD/);assert.deepEqual(m.counts(),before);
});

test('J6F separately authorized close after write authority withdrawal fences pending update',async()=>{
 const m=await prepared();let allowed=true;const io=qaIO(m,async()=>allowed);await io.open();const store=qaStore(io);await add(store);
 m.intercept(async()=>{allowed=false;await io.close();});
 await assert.rejects(add(store,issue,1),/COMMIT_OUTCOME_UNKNOWN/);
 assert.equal(m.stores[REVIEW].get(physicalKey).revision,'1');assert.equal(m.stores[JOB].get(CATALOG_RELEASE_CONTROL).payload.phase,'closed');
});
test('J6F close-only mode denies ordinary operations and closes despite historical control or receipt loss',async()=>{
 const m=await prepared(),io=qaIO(m);await io.open();await add(qaStore(io));m.stores[JOB].delete(BOOTSTRAP_KEY);m.stores[JOB].set(NOMINAL,{revision:'1'});
 const close=createIsolatedCatalogReleaseIO(m.deps,m.context,{...qaEnv(m),SCOPEPROOF_CATALOG_RELEASE_MODE:'close-qa'},{authorizeClose:async()=>true});
 await assert.rejects(close.open(),/CATALOG_RELEASE_HELD/);await assert.rejects(close.get('review:123'),/CATALOG_RELEASE_HELD/);
 assert.equal((await close.close()).phase,'closed');assert.equal((await close.close()).phase,'closed');assert.equal(m.stores[REVIEW].get(physicalKey).revision,'1');assert.ok(m.stores[JOB].has(NOMINAL));
});
test('J6F missing or denied close authority cannot access storage or alter frozen control',async()=>{
 const m=await prepared(),before=m.counts();assert.throws(()=>createIsolatedCatalogReleaseIO(m.deps,m.context,qaEnv(m),{authorizeQa:async()=>true}),/CATALOG_RELEASE_HELD/);
 await assert.rejects(qaIO(m,async()=>true,async()=>false).close(),/CATALOG_RELEASE_HELD/);assert.deepEqual(m.counts(),before);
 const close=qaIO(m,async()=>false);assert.equal((await close.close()).phase,'closed');await assert.rejects(qaIO(m).open(),/CATALOG_RELEASE_HELD/);
});

import { releaseQaSelected, releaseQaApproval, releaseQaConfig, runReleaseQaControl, createReleaseQaHandlers } from '../src/privacy/catalog-release-runtime.js';
const hostedId='294197f8-5677-4346-b197-1661f63cc324';
const hostedEnvId='4f7a092a-16b1-4ac7-a55f-d295a92b4754';
function hosted(){
 const m=setup(hostedId);m.context.environmentAri.environmentId=hostedEnvId;m.stores[JOB].get(BOOTSTRAP_KEY).payload.environmentId=hostedEnvId;
 return m;
}
const hostEnv=(m,mode)=>({...m.env,SCOPEPROOF_CATALOG_RELEASE_MODE:mode,SCOPEPROOF_CATALOG_RELEASE_APPROVAL:releaseQaApproval(mode)});
const control=(m,mode)=>runReleaseQaControl(m.deps,m.context,hostEnv(m,mode));
test('J6K hosted authority exact installation, environment, approval, mode and no competing variables',async()=>{
 const m=hosted(),e=hostEnv(m,'prepare');assert.equal(releaseQaConfig(m.context,e).mode,'prepare');
 assert.equal(releaseQaSelected({SCOPEPROOF_CATALOG_RELEASE_APPROVAL:''}),true);assert.equal(releaseQaSelected({}),false);
 for(const [c,env] of [[{...m.context,environmentType:'PRODUCTION'},e],[{...m.context,installationAri:setup().context.installationAri},e],[m.context,{...e,SCOPEPROOF_CATALOG_RELEASE_APPROVAL:'wrong'}],[m.context,{...e,SCOPEPROOF_J5_INSPECT:'x'}],[{...m.context,moduleKey:'other'},e]]){
  assert.equal((await runReleaseQaControl(m.deps,c,env)).status,'held');
 }
 assert.deepEqual(m.counts(),{reads:0,transactions:0,attempts:0});
});
test('J6K hosted scheduled preparation, opening, observation and independent terminal close',async()=>{
 const m=hosted();assert.equal((await control(m,'prepare')).status,'prepared');
 assert.equal(m.stores[JOB].get(CATALOG_RELEASE_CONTROL).payload.phase,'frozen');
 assert.throws(()=>createReleaseQaHandlers(m.deps,m.context,hostEnv(m,'prepare')),/CATALOG_RELEASE_BLOCKED/);
 assert.equal((await control(m,'isolated-qa')).status,'open');const before=m.counts().transactions;
 assert.equal((await control(m,'isolated-qa')).status,'open');assert.equal(m.counts().transactions,before);
 assert.equal((await control(m,'close-qa')).status,'closed');assert.equal((await control(m,'isolated-qa')).status,'held');
 assert.throws(()=>createReleaseQaHandlers(m.deps,m.context,hostEnv(m,'close-qa')),/CATALOG_RELEASE_BLOCKED/);
});
test('J6K hosted resolver authorizes acting user and exact synthetic target before persistence',async()=>{
 const m=hosted();assert.equal((await control(m,'prepare')).status,'prepared');assert.equal((await control(m,'isolated-qa')).status,'open');
 let key='KAN-1',id='10000',permitted=true;
 const route=(parts,...values)=>parts.reduce((s,p,i)=>s+p+(values[i]??''),'');
 const api={asUser:()=>({requestJira:async p=>({ok:true,json:async()=>p.includes('mypermissions')?{permissions:{EDIT_ISSUES:{havePermission:permitted}}}:{key,id,fields:{project:{id:'10000',key:'KAN'}}}})})};
 const h=createReleaseQaHandlers({...m.deps,api,route},m.context,hostEnv(m,'isolated-qa'));
 const req={context:{accountId:'synthetic-test'},payload:{issueKey:'KAN-1',command:{type:'addRequirement',expectedRevision:0,title:CATALOG_REQUIREMENTS[0]}}};
 const before=m.counts().transactions;permitted=false;await assert.rejects(h.command(req),/EDIT_PERMISSION_REQUIRED/);permitted=true;
 id='10001';await assert.rejects(h.command(req),/CATALOG_RELEASE_BLOCKED/);id='10000';
 key='KAN-2';await assert.rejects(h.command({...req,payload:{...req.payload,issueKey:'KAN-2'}}),/CATALOG_RELEASE_BLOCKED/);key='KAN-1';
 assert.equal(m.counts().transactions,before);
 assert.equal((await h.command(req)).review.revision,1);
 assert.equal((await h.getReview({context:req.context,payload:{issueKey:'KAN-1'}})).catalogMode,'staging-qa');
 assert.equal(m.stores[REVIEW].has('catalog-release:review:10000'),true);
});
