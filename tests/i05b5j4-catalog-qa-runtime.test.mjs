import test from 'node:test';
import assert from 'node:assert/strict';
import {APP_ID,BOOTSTRAP_KEY} from '../src/privacy/fresh-installation.js';
import {CONTROL_KEY} from '../src/privacy/managed-writes.js';
import {catalogQaConfig,catalogQaReviewKey,CATALOG_QA_CONTROL,runCatalogQaControl,createCatalogQaHandlers} from '../src/privacy/catalog-qa-runtime.js';
import {CATALOG_REQUIREMENTS,CATALOG_EVIDENCE} from '../src/privacy/catalog-candidate.js';
import {planRevalidation} from '../src/revalidation-planner.js';
const INSTALL='1cde5a1c-3781-4000-aeab-ffecd31f2f5e',ENV='4f7a092a-16b1-4ac7-a55f-d295a92b4754';
const context={environmentType:'STAGING',moduleKey:'scopeproof-privacy-audit',appAri:{appId:APP_ID,toString:()=> 'ari:cloud:ecosystem::app/'+APP_ID},installationAri:{installationId:INSTALL,toString:()=> 'ari:cloud:ecosystem::installation/'+INSTALL},environmentAri:{environmentId:ENV}};
const env={SCOPEPROOF_ACTOR_MODE:'named',SCOPEPROOF_BOOTSTRAP_MODE:'disabled',SCOPEPROOF_PRIVACY_MODE:'disabled',SCOPEPROOF_PRIVACY_WRITE_MODE:'frozen',SCOPEPROOF_CATALOG_QA_MODE:'active',SCOPEPROOF_CATALOG_QA_TARGET:'10203:123456:SPS-2'};
const close={...env,SCOPEPROOF_CATALOG_QA_MODE:'close'};
const key=catalogQaReviewKey(catalogQaConfig(context,env));
const JOB='scopeproof-privacy-job',REVIEW='scopeproof-review',token='00000000-0000-4000-8000-000000000001';
const req={context:{accountId:'synthetic:operator'},payload:{issueKey:'SPS-2'}};
const command=(type,rev,props={})=>({...req,payload:{...req.payload,command:{type,expectedRevision:rev,...props}}});
const add=(r=0)=>command('addRequirement',r,{title:CATALOG_REQUIREMENTS[0]});
function mock(){
 const stores={[JOB]:new Map(),[REVIEW]:new Map()},legacy=new Map();
 let before,transactions=0,permission=true,reads=0;
 const nominal={revision:'1',token,payload:{schema:1,phase:'open',keys:['review:10000']}};
 stores[JOB].set(BOOTSTRAP_KEY,{revision:'0',token,payload:{schema:1,kind:'install-event',appId:APP_ID,installationId:INSTALL,environmentId:ENV}});
 stores[JOB].set(CONTROL_KEY,structuredClone(nominal));
 stores[REVIEW].set('review:10000',{historical:'do not touch'});
 class Filter{constructor(){this.conditions=[];}and(k,v){this.conditions.push([k,v]);return this;}}
 const FilterConditions={equalTo:v=>({eq:v}),notExists:()=>({missing:true})};
 const kvs={entity(n){return {async get(k){reads++;return structuredClone(stores[n].get(k));}};},async get(k){reads++;return structuredClone(legacy.get(k));},
 transact(){const ops=[];const b={set(k,v,o){ops.push({k,v,o});return b;},check(k,o){ops.push({k,o});return b;},async execute(){
  if(before){const fn=before;before=null;await fn();}
  for(const {k,o} of ops){const cur=stores[o.entityName].get(k);if(!o.conditions.conditions.every(([k,p])=>p.missing?cur?.[k]===undefined:cur?.[k]===p.eq))throw Error('condition');}
  for(const {k,v,o} of ops)if(v!==undefined)stores[o.entityName].set(k,structuredClone(v));transactions++;
 }};return b;}};
 const route=(s,...v)=>s.reduce((out,x,i)=>out+x+(i<v.length?v[i]:''),'');
 const api={asUser:()=>({requestJira:async path=>{
  const res=v=>({ok:true,status:200,json:async()=>v});
  if(path.includes('mypermissions'))return res({permissions:{EDIT_ISSUES:{havePermission:permission}}});
  if(path.includes('/project/'))return res({id:'10203',key:'SPS'});
  const issueKey=path.split('/issue/')[1].split('?')[0];
  return res({id:issueKey==='SPS-2'?'123456':'10000',key:issueKey,fields:{project:{id:'10203',key:'SPS'}}});
 }}),asApp:()=>{throw Error('forbidden');}};
 const deps={kvs,Filter,FilterConditions,api,route};
 return {deps,stores,legacy,nominal,intercept:fn=>{before=fn;},deny:()=>{permission=false;},counts:()=>({reads,transactions})};
}
const setup=async()=>{const m=mock();assert.equal((await runCatalogQaControl(m.deps,context,env)).status,'open');return m;};
test('J4 exact staging installation, config and target only; production and residual modes inert',async()=>{
 const m=mock();
 for(const [c,e] of [[{...context,environmentType:'PRODUCTION'},env],[context,{...env,SCOPEPROOF_PRIVACY_WRITE_MODE:'disabled'}],[context,{...env,SCOPEPROOF_CATALOG_QA_TARGET:'10203:10000:SPS-1'}],[context,{...env,SCOPEPROOF_E1_INSPECT:'x'}],[context,{...env,SCOPEPROOF_CATALOG_QA_MODE:'unknown'}],[{...context,moduleKey:'other'},env]]){
  assert.equal((await runCatalogQaControl(m.deps,c,e)).status,'held');
 }
 assert.deepEqual(m.counts(),{reads:0,transactions:0});
});
test('J4 requires existing receipt and unused target; refuses nominal or legacy collisions',async()=>{
 for(const mutate of [m=>m.stores[JOB].delete(BOOTSTRAP_KEY),m=>m.stores[REVIEW].set('review:123456',{}),m=>m.legacy.set('review:123456',{}),m=>m.stores[REVIEW].set(key,{})]){
  const m=mock();mutate(m);assert.equal((await runCatalogQaControl(m.deps,context,env)).status,'held');assert.equal(m.counts().transactions,0);
 }
});
test('J4 exact control must exist, initialization idempotent and target immutable',async()=>{
 const m=mock(),handlers=createCatalogQaHandlers(m.deps,context,env);
 await assert.rejects(handlers.command(add()),/CATALOG_QA_HELD/);
 assert.equal((await runCatalogQaControl(m.deps,context,env)).status,'open');
 const old=structuredClone(m.stores[JOB].get(CATALOG_QA_CONTROL));
 assert.equal((await runCatalogQaControl(m.deps,context,env)).status,'open');
 assert.deepEqual(m.stores[JOB].get(CATALOG_QA_CONTROL),old);
 assert.equal((await runCatalogQaControl(m.deps,context,{...env,SCOPEPROOF_CATALOG_QA_TARGET:'10203:123457:SPS-3'})).status,'held');
});
test('J4 actual composed handlers keep historic data intact and persist catalog workflow',async()=>{
 const m=await setup(),h=createCatalogQaHandlers(m.deps,context,env);
 assert.equal((await h.getReview(req)).catalogMode,'staging-qa');
 let r=(await h.getReview(req)).review;
 const run=async(type,props)=>{r=(await h.command(command(type,r.revision,props))).review;};
 for(const i of [0,2,4])await run('addRequirement',{title:CATALOG_REQUIREMENTS[i]});
 for(let i=1;i<=3;i++)await run('addEvidence',{requirementId:'RQ-0'+i,title:CATALOG_EVIDENCE[0],result:'passed'});
 await run('approve',{});await run('publishVersion',{requirementId:'RQ-01',title:CATALOG_REQUIREMENTS[1]});
 assert.equal(planRevalidation(r).minimumActions,2);
 await run('addEvidence',{requirementId:'RQ-01',title:CATALOG_EVIDENCE[1],result:'passed'});await run('approve',{});
 assert.equal(r.revision,10);assert.equal(planRevalidation(r).minimumActions,0);
 assert.equal((await h.listReviews({context:req.context,payload:{projectKey:'SPS'}})).length,1);
 assert.equal(m.stores[REVIEW].get(key).revision,'10');assert.equal(m.stores[REVIEW].has('review:123456'),false);
 assert.deepEqual(m.stores[REVIEW].get('review:10000'),{historical:'do not touch'});
 assert.deepEqual(m.stores[JOB].get(CONTROL_KEY),m.nominal);
 assert.ok(!JSON.stringify(m.stores[REVIEW].get(key)).includes('synthetic:operator'));
});
test('J4 wrong issue, missing authentication and denied edit cannot write',async()=>{
 const m=await setup(),h=createCatalogQaHandlers(m.deps,context,env);
 await assert.rejects(h.getReview({...req,payload:{issueKey:'SPS-1'}}),/CATALOG_QA_BLOCKED/);
 await assert.rejects(h.command({...add(),context:{}}),/AUTH_REQUIRED/);
 m.deny();await assert.rejects(h.command(add()),/EDIT_PERMISSION_REQUIRED/);
 assert.equal(m.stores[REVIEW].has(key),false);
});
test('J4 close fences transaction already prepared; no reopening on repeated active trigger',async()=>{
 const m=await setup(),h=createCatalogQaHandlers(m.deps,context,env);
 await h.command(add());
 m.intercept(async()=>assert.equal((await runCatalogQaControl(m.deps,context,close)).status,'closed'));
 await assert.rejects(h.command(add(1)),/COMMIT_OUTCOME_UNKNOWN/);
 assert.equal(m.stores[REVIEW].get(key).revision,'1');
 await assert.rejects(h.command(add(1)),/CATALOG_QA_BLOCKED/);
 assert.equal((await runCatalogQaControl(m.deps,context,env)).status,'closed');
 const closed=createCatalogQaHandlers(m.deps,context,close);
 assert.equal((await closed.getReview(req)).catalogWritesEnabled,false);
 await assert.rejects(closed.command(add(1)),/CATALOG_WRITES_BLOCKED/);
});
test('J4 concurrent creates have one winner and no nominal key changes',async()=>{
 const m=await setup(),h=createCatalogQaHandlers(m.deps,context,env);
 const r=await Promise.allSettled([h.command(add()),h.command(add())]);
 assert.equal(r.filter(x=>x.status==='fulfilled').length,1);
 assert.equal(m.stores[REVIEW].get(key).revision,'1');
 assert.deepEqual(m.stores[JOB].get(CONTROL_KEY),m.nominal);
});
