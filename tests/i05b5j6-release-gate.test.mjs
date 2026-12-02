import test from 'node:test';
import assert from 'node:assert/strict';
import {APP_ID,BOOTSTRAP_KEY} from '../src/privacy/fresh-installation.js';
import {CATALOG_RELEASE_CONTROL,prepareFrozenCatalogRelease} from '../src/privacy/catalog-release-gate.js';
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
 const kvs={entity(n){return {async get(k){reads++;return structuredClone(stores[n].get(k));},query:()=>query(stores[n])};},query:()=>query(ordinary),transact(){const ops=[];const b={check(k,o){ops.push({k,o});return b;},set(k,v,o){ops.push({k,v,o});return b;},async execute(){attempts++;await before();for(const {k,o} of ops){const row=stores[o.entityName].get(k);if(!o.conditions.conditions.every(([f,p])=>p.missing?row?.[f]===undefined:row?.[f]===p.eq))throw Error('conflict');}for(const {k,v,o} of ops)if(v!==undefined)stores[o.entityName].set(k,structuredClone(v));transactions++;if(lost)throw Error('lost response');}};return b;}};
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
