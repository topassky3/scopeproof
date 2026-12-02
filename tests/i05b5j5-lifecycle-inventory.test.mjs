import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectClosedCatalogQa, runClosedCatalogInspection, J5_INSPECTION_MODE } from '../src/privacy/catalog-lifecycle-inventory.js';
import { APP_ID, BOOTSTRAP_KEY } from '../src/privacy/fresh-installation.js';
import { CONTROL_KEY } from '../src/privacy/managed-writes.js';
import { CATALOG_QA_CONTROL } from '../src/privacy/catalog-qa-runtime.js';
import { blankReview, applyCommand } from '../src/domain.js';
import { createCatalogReview, applyCatalogCommand, CATALOG_REQUIREMENTS, CATALOG_EVIDENCE } from '../src/privacy/catalog-candidate.js';
const INSTALL='1cde5a1c-3781-4000-aeab-ffecd31f2f5e',ENV='4f7a092a-16b1-4ac7-a55f-d295a92b4754';
const token='00000000-0000-4000-8000-000000000001',JOB='scopeproof-privacy-job',REVIEW='scopeproof-review',K='catalog-qa:review:66408',N='review:10000';
const row=r=>({projectId:r.projectId,issueKey:r.issueKey,revision:String(r.revision),token,review:r});
function mock(){
 let n=blankReview({id:'10000',key:'SPS-1',summary:'Synthetic history',projectId:'10203',projectKey:'SPS'});
 n=applyCommand(n,{type:'addRequirement',title:'QA Managed Write Validation',expectedRevision:0},'synthetic:operator');
 let r=createCatalogReview({id:'66408',key:'SPS-2',projectId:'10203',projectKey:'SPS'});
 const run=(type,p={})=>{r=applyCatalogCommand(r,{type,expectedRevision:r.revision,...p});};
 for(const i of [1,2,4])run('addRequirement',{title:CATALOG_REQUIREMENTS[i]});
 for(let i=1;i<=3;i++)run('addEvidence',{requirementId:'RQ-0'+i,title:CATALOG_EVIDENCE[0],result:'passed'});
 run('approve');run('publishVersion',{requirementId:'RQ-02',title:CATALOG_REQUIREMENTS[3]});
 run('addEvidence',{requirementId:'RQ-02',title:CATALOG_EVIDENCE[3],result:'passed'});run('approve');
 const jobs=new Map([[BOOTSTRAP_KEY,{revision:'0',token,payload:{schema:1,kind:'install-event',appId:APP_ID,installationId:INSTALL,environmentId:ENV}}],[CONTROL_KEY,{revision:'1',token,payload:{schema:1,phase:'open',keys:[N]}}],[CATALOG_QA_CONTROL,{revision:'1',token,payload:{schema:1,kind:'catalog-qa',appId:APP_ID,installationId:INSTALL,environmentId:ENV,projectId:'10203',issueId:'66408',issueKey:'SPS-2',phase:'closed'}}]]);
 const reviews=new Map([[N,row(n)],[K,row(r)]]),legacy=new Map();
 const state={jobs,reviews,legacy,reads:0,onRead:null,truncated:false};
 const get=async(m,k)=>{state.reads++;state.onRead?.(m,k);return structuredClone(m.get(k));};
 const query=m=>({index(){return this;},limit(){return this;},async getMany(){return {results:[...m.keys()].map(key=>({key})),...(state.truncated?{nextCursor:'more'}:{})};}});
 state.kvs={entity(name){const m=name===JOB?jobs:name===REVIEW?reviews:null;assert.ok(m);return {get:k=>get(m,k),query:()=>query(m)};},get:k=>get(legacy,k),query:()=>query(legacy)};
 return state;
}
const held=async(m,reason)=>{const x=await inspectClosedCatalogQa(m.kvs);assert.equal(x.status,'held');assert.equal(x.reason,reason);assert.equal(x.counts,null);assert.equal(x.releaseReady,false);assert.equal(x.reportEligible,false);};
test('J5 bounded closed QA inventory separates nominal actors from catalog markers without raw output',async()=>{
 const m=mock(),before=structuredClone([m.jobs,m.reviews,m.legacy]);const x=await inspectClosedCatalogQa(m.kvs);
 assert.equal(x.status,'observed');assert.deepEqual(x.counts,{nominalReviews:1,catalogReviews:1,nominalStructuredAccounts:1,catalogRevision:10,auxiliaryRecords:3,legacyCopiesObserved:0,stableReadback:true});
 for(const flag of ['completeInstallation','rightsComplete','cleanupAuthorized','reportEligible','releaseReady','writesEnabled'])assert.equal(x[flag],false);
 assert.ok(!JSON.stringify(x).includes('synthetic:operator'));assert.ok(!JSON.stringify(x).includes('SPS-2'));assert.deepEqual([m.jobs,m.reviews,m.legacy],before);
});
test('J5 open catalog and wrong receipt are held',async()=>{
 const a=mock();a.jobs.get(CATALOG_QA_CONTROL).payload.phase='open';await held(a,'catalog-control');
 const b=mock();b.jobs.get(BOOTSTRAP_KEY).payload.installationId='foreign';await held(b,'receipt');
});
test('J5 wrong nominal registry or identity held',async()=>{
 const a=mock();a.jobs.get(CONTROL_KEY).payload.keys.push('review:42');await held(a,'nominal-control');
 const b=mock();b.reviews.get(N).review.issueKey='SPS-3';await held(b,'nominal-record');
});
test('J5 unknown catalog fields, noncatalog actor and revision mismatch held',async()=>{
 const a=mock();a.reviews.get(K).review.unexpected='secret';await held(a,'catalog-record');
 const b=mock();b.reviews.get(K).review.events[0].actor='synthetic:operator';await held(b,'catalog-record');
 const c=mock();c.reviews.get(K).revision='9';await held(c,'catalog-record');
});
test('J5 legacy shadow and nominal collision held',async()=>{
 const a=mock();a.legacy.set(K,{});await held(a,'legacy-copy');
 const b=mock();b.reviews.set('review:66408',{});await held(b,'nominal-record');
});
test('J5 unexpected keys and paginated observation held',async()=>{
 const a=mock();a.jobs.set('unknown',{});await held(a,'unexpected-index');
 const b=mock();b.truncated=true;await held(b,'unexpected-index');
});
test('J5 changes during direct reread held',async()=>{
 const m=mock();let seen=0;m.onRead=(store,k)=>{if(store===m.reviews&&k===K&&++seen===2)store.get(k).token='00000000-0000-4000-8000-000000000002';};await held(m,'unstable-read');
});
test('J5 read error sanitized and no write API required',async()=>{
 const m=mock();m.onRead=()=>{throw Error('private:synthetic:operator');};const x=await inspectClosedCatalogQa(m.kvs);assert.equal(x.reason,'inspection-unconfirmed');assert.ok(!JSON.stringify(x).includes('private:'));
});

const j5Context={environmentType:'STAGING',moduleKey:'scopeproof-privacy-audit',appAri:{appId:APP_ID,toString:()=> 'ari:cloud:ecosystem::app/'+APP_ID},installationAri:{installationId:INSTALL,toString:()=> 'ari:cloud:ecosystem::installation/'+INSTALL},environmentAri:{environmentId:ENV}};
const j5Env={SCOPEPROOF_ACTOR_MODE:'named',SCOPEPROOF_BOOTSTRAP_MODE:'disabled',SCOPEPROOF_PRIVACY_MODE:'disabled',SCOPEPROOF_PRIVACY_WRITE_MODE:'frozen',SCOPEPROOF_J5_INSPECT:J5_INSPECTION_MODE};
async function blockedWithoutRead(context,env){
 const m=mock();const x=await runClosedCatalogInspection(m.kvs,context,env);
 assert.equal(x.status,'blocked');assert.equal(m.reads,0);assert.equal(x.releaseReady,false);assert.equal(x.writesEnabled,false);
}
test('J5C exact frozen staging context invokes bounded inspector, no writes',async()=>{
 const m=mock(),before=structuredClone([m.jobs,m.reviews,m.legacy]);
 const x=await runClosedCatalogInspection(m.kvs,j5Context,j5Env);
 assert.equal(x.status,'observed');assert.equal(x.counts.catalogRevision,10);assert.ok(m.reads>0);
 assert.deepEqual([m.jobs,m.reviews,m.legacy],before);
 for(const k of ['releaseReady','reportEligible','completeInstallation','rightsComplete','cleanupAuthorized','writesEnabled'])assert.equal(x[k],false);
});
test('J5C other environments and module blocked before storage',async()=>{
 for(const patch of [{environmentType:'PRODUCTION'},{environmentType:'DEVELOPMENT'},{moduleKey:'other'}])await blockedWithoutRead({...j5Context,...patch},j5Env);
});
test('J5C wrong app, installation, environment or noncanonical ARI blocked',async()=>{
 for(const patch of [{appAri:{...j5Context.appAri,appId:'wrong'}},{installationAri:{...j5Context.installationAri,installationId:'wrong'}},{environmentAri:{environmentId:'wrong'}},{installationAri:{...j5Context.installationAri,toString:()=> 'wrong'}}])await blockedWithoutRead({...j5Context,...patch},j5Env);
});
test('J5C missing opt-in, unfrozen and competing modes blocked',async()=>{
 for(const patch of [{SCOPEPROOF_J5_INSPECT:undefined},{SCOPEPROOF_J5_INSPECT:'unknown'},{SCOPEPROOF_PRIVACY_WRITE_MODE:'managed'},{SCOPEPROOF_PRIVACY_MODE:'inventory'},{SCOPEPROOF_BOOTSTRAP_MODE:'initialize'},{SCOPEPROOF_ACTOR_MODE:'minimal'},{SCOPEPROOF_CATALOG_QA_MODE:'close'},{SCOPEPROOF_CATALOG_QA_TARGET:'10203:66408:SPS-2'},{SCOPEPROOF_E1_INSPECT:'x'},{SCOPEPROOF_PRIVACY_FIXTURE_INSTALLATION:INSTALL}])await blockedWithoutRead(j5Context,{...j5Env,...patch});
});
test('J5C authorized inspection holds on unstable or unreadable storage',async()=>{
 const m=mock();m.onRead=()=>{throw Error('private-account-value');};
 const x=await runClosedCatalogInspection(m.kvs,j5Context,j5Env);
 assert.equal(x.status,'held');assert.equal(x.reason,'inspection-unconfirmed');assert.equal(x.counts,null);assert.ok(!JSON.stringify(x).includes('private-account-value'));
});
