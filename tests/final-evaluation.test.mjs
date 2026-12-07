import test from 'node:test';
import assert from 'node:assert/strict';
import {APP_ID} from '../src/privacy/fresh-installation.js';
import {captureFinalEvaluationInstallation,createFinalEvaluationHandlers,EVAL_RECEIPT,EVAL_CONTROL,EVAL_PREFIX} from '../src/privacy/final-evaluation.js';

const uid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const env={SCOPEPROOF_ACTOR_MODE:'named',SCOPEPROOF_BOOTSTRAP_MODE:'disabled',SCOPEPROOF_PRIVACY_MODE:'disabled',SCOPEPROOF_PRIVACY_WRITE_MODE:'frozen',SCOPEPROOF_FINAL_EVALUATION:'enabled'};
const clone=x=>structuredClone(x);
function setup(n=1){
 const context={environmentType:'STAGING',moduleKey:'scopeproof-install-capture',appAri:{appId:APP_ID,toString:()=> 'ari:cloud:ecosystem::app/'+APP_ID},installationAri:{installationId:uid(n),toString:()=> 'ari:cloud:ecosystem::installation/'+uid(n)},environmentAri:{environmentId:uid(99)}};
 const stores={'scopeproof-review':new Map(),'scopeproof-privacy-job':new Map()},ordinary=new Map(),permissions={admin:true,edit:true,browse:true};
 let writes=0;
 class Filter{conditions=[];and(k,v){this.conditions.push([k,v]);return this;}}
 const FilterConditions={equalTo:v=>({eq:v}),notExists:()=>({missing:true})};
 const query=map=>({index(){return this},limit(){return this},async getMany(){return {results:[...map.keys()].map(key=>({key}))}}});
 const kvs={async get(k){return clone(ordinary.get(k))},query:()=>query(ordinary),entity:n=>({get:async k=>clone(stores[n].get(k)),query:()=>query(stores[n])}),transact(){
  const ops=[],tx={check(k,o){ops.push({k,o});return tx},set(k,v,o){ops.push({k,v,o});return tx},delete(k,o){ops.push({k,o,remove:true});return tx},async execute(){
   for(const {k,o} of ops){const row=stores[o.entityName].get(k);if(!o.conditions.conditions.every(([f,p])=>p.missing?row?.[f]===undefined:row?.[f]===p.eq))throw Error('conflict');}
   for(const {k,v,o,remove} of ops){if(remove){stores[o.entityName].delete(k);writes++;}else if(v!==undefined){stores[o.entityName].set(k,clone(v));writes++;}}
  }};return tx;
 }};
 const route=(parts,...values)=>parts.reduce((s,p,i)=>s+p+(i<values.length?values[i]:''),'');
 const api={asUser:()=>({requestJira:async p=>{
  if(p.includes('ADMINISTER'))return {ok:true,json:async()=>({permissions:{ADMINISTER:{havePermission:permissions.admin}}})};
  if(p.includes('EDIT_ISSUES'))return {ok:true,json:async()=>({permissions:{EDIT_ISSUES:{havePermission:permissions.edit}}})};
  if(p.includes('/project/'))return {ok:true,json:async()=>({id:'10',key:'ABC'})};
  if(!permissions.browse)return {ok:false,status:403};
  const key=p.includes('ABC-2')?'ABC-2':'ABC-1';
  return {ok:true,json:async()=>({id:key==='ABC-1'?'123':'124',key,fields:{project:{id:'10',key:'ABC'}}})};
 }})};
 const deps={kvs,Filter,FilterConditions,api,route};
 const event={id:uid(n),app:{id:APP_ID},environment:{id:uid(99)},installerAccountId:'do-not-store'};
 return {context,deps,stores,ordinary,permissions,event,writes:()=>writes,capture:()=>captureFinalEvaluationInstallation(deps,event,context,env),handlers:()=>{context.moduleKey='scopeproof-project';return createFinalEvaluationHandlers(deps,context,env)}};
}
const request=(payload,accountId='not-persisted')=>({payload,context:{accountId}});
const start=h=>h.startEvaluation(request({syntheticOnly:true}));
const cmd=(h,issueKey,command)=>h.command(request({issueKey,command}));
test('self-service: verified install event and explicit administrator activation, persistent catalog across issues',async()=>{
 const m=setup();await m.capture();const h=m.handlers();await start(h);
 let r=await h.getReview(request({issueKey:'ABC-1'}));assert.equal(r.review.revision,0);assert.equal(r.catalogMode,'evaluation');
 r=await cmd(h,'ABC-1',{type:'addRequirement',title:'Users can sign in using SSO',expectedRevision:0,mandatory:true});
 assert.equal(r.review.revision,1);
 r=await cmd(h,'ABC-1',{type:'addEvidence',title:'Automated test result',requirementId:'RQ-01',result:'passed',expectedRevision:1});
 r=await cmd(h,'ABC-1',{type:'approve',expectedRevision:2});
 assert.equal(r.review.revision,3);
 assert.equal((await h.getReview(request({issueKey:'ABC-2'}))).review.revision,0);
 await cmd(h,'ABC-2',{type:'addRequirement',title:'Automated tests pass',expectedRevision:0});
 const later=m.handlers();assert.equal((await later.getReview(request({issueKey:'ABC-1'}))).review.revision,3);
 assert.equal((await later.listReviews(request({projectKey:'ABC'}))).length,2);
 assert.equal(m.stores['scopeproof-review'].size,2);
 assert.ok(m.stores['scopeproof-review'].has(EVAL_PREFIX+'123'));
 assert.ok(!JSON.stringify([...m.stores['scopeproof-review'],...m.stores['scopeproof-privacy-job']]).includes('not-persisted'));
 assert.ok(!JSON.stringify([...m.stores['scopeproof-privacy-job']]).includes('do-not-store'));
});
test('no receipt, invalid installation event, missing admin or missing explicit acknowledgement cannot activate',async()=>{
 const m=setup();
 await assert.rejects(captureFinalEvaluationInstallation(m.deps,{...m.event,id:uid(3)},m.context,env));
 let h=m.handlers();await assert.rejects(start(h));assert.equal(m.writes(),0);
 m.context.moduleKey='scopeproof-install-capture';await m.capture();h=m.handlers();
 const before=m.writes();m.permissions.admin=false;await assert.rejects(start(h));m.permissions.admin=true;
 await assert.rejects(h.startEvaluation(request({syntheticOnly:false})));
 await assert.rejects(h.startEvaluation(request({syntheticOnly:true},'')));
 assert.equal(m.writes(),before);assert.ok(!m.stores['scopeproof-privacy-job'].has(EVAL_CONTROL));
});
test('no read for inaccessible issue, no edit without permission, free text rejected and old namespace collision held',async()=>{
 const m=setup();await m.capture();const h=m.handlers();await start(h);const before=m.writes();
 m.permissions.browse=false;await assert.rejects(h.getReview(request({issueKey:'ABC-1'})));m.permissions.browse=true;
 m.permissions.edit=false;await assert.rejects(cmd(h,'ABC-1',{type:'addRequirement',title:'Automated tests pass',expectedRevision:0}));m.permissions.edit=true;
 await assert.rejects(cmd(h,'ABC-1',{type:'addRequirement',title:'arbitrary user text',expectedRevision:0}));
 m.ordinary.set('review:123',{historical:true});await assert.rejects(h.getReview(request({issueKey:'ABC-1'})));
 assert.equal(m.writes(),before);assert.equal(m.stores['scopeproof-review'].size,0);
});
test('existing historical records prevent initial activation; a receipt never authorizes other installations',async()=>{
 const m=setup();await m.capture();m.stores['scopeproof-review'].set('review:123',{legacy:true});const h=m.handlers();await assert.rejects(start(h));
 const other=setup(2);other.stores['scopeproof-privacy-job'].set(EVAL_RECEIPT,clone(m.stores['scopeproof-privacy-job'].get(EVAL_RECEIPT)));
 await assert.rejects(start(other.handlers()));assert.equal(other.writes(),0);
});
test('no accidental development activation, conflicting config, or wrong module',()=>{
 const m=setup();
 assert.throws(()=>createFinalEvaluationHandlers(m.deps,m.context,env));
 m.context.moduleKey='scopeproof-project';m.context.environmentType='DEVELOPMENT';
 assert.throws(()=>createFinalEvaluationHandlers(m.deps,m.context,env));
 m.context.environmentType='STAGING';
 assert.throws(()=>createFinalEvaluationHandlers(m.deps,m.context,{...env,SCOPEPROOF_JUDGE_CAPTURE:'enabled'}));
});

test('evaluation status: held before receipt; pending admin or nonadmin; active after explicit enable',async()=>{
 const m=setup();let h=m.handlers();
 assert.deepEqual(await h.getEvaluationStatus(request({})),{state:'held',canStart:false});
 m.context.moduleKey='scopeproof-install-capture';await m.capture();h=m.handlers();
 m.permissions.admin=false;
 assert.deepEqual(await h.getEvaluationStatus(request({})),{state:'pending',canStart:false});
 m.permissions.admin=true;
 assert.deepEqual(await h.getEvaluationStatus(request({})),{state:'pending',canStart:true});
 await assert.rejects(h.getEvaluationStatus(request({unexpected:true})));
 await assert.rejects(h.getEvaluationStatus(request({},'')));
 await start(h);
 assert.deepEqual(await h.getEvaluationStatus(request({})),{state:'active',canStart:false,canClose:true});
});

test('authorized terminal cleanup deletes registered evaluation reviews only and denies reopening or stale commands',async()=>{
 const m=setup();await m.capture();const h=m.handlers();await start(h);
 await cmd(h,'ABC-1',{type:'addRequirement',title:'Automated tests pass',expectedRevision:0});
 await cmd(h,'ABC-2',{type:'addRequirement',title:'Security checks pass',expectedRevision:0});
 const close=()=>h.closeEvaluation(request({confirm:'CLOSE_AND_DELETE_EVALUATION'}));
 const before=m.writes();m.permissions.admin=false;await assert.rejects(close());m.permissions.admin=true;
 await assert.rejects(h.closeEvaluation(request({confirm:'no'})));assert.equal(m.writes(),before);
 m.stores['scopeproof-review'].set('review:999',{legacy:true});
 assert.deepEqual(await close(),{state:'closed',remaining:0});
 assert.deepEqual([...m.stores['scopeproof-review'].keys()],['review:999']);
 assert.deepEqual(await h.getEvaluationStatus(request({})),{state:'closed',canStart:false,canClose:false});
 await assert.rejects(start(h));await assert.rejects(h.getReview(request({issueKey:'ABC-1'})));
 await assert.rejects(cmd(h,'ABC-1',{type:'addRequirement',title:'Automated tests pass',expectedRevision:0}));
 assert.deepEqual(await close(),{state:'closed',remaining:0});
});
test('cleanup holds on unexpected row identity without deleting it; writes stay frozen',async()=>{
 const m=setup();await m.capture();const h=m.handlers();await start(h);
 await cmd(h,'ABC-1',{type:'addRequirement',title:'Automated tests pass',expectedRevision:0});
 const key=EVAL_PREFIX+'123';const row=m.stores['scopeproof-review'].get(key);
 row.issueKey='OTHER-1';
 await assert.rejects(h.closeEvaluation(request({confirm:'CLOSE_AND_DELETE_EVALUATION'})));
 assert.ok(m.stores['scopeproof-review'].has(key));
 assert.equal((await h.getEvaluationStatus(request({}))).state,'closing');
 await assert.rejects(cmd(h,'ABC-2',{type:'addRequirement',title:'Security checks pass',expectedRevision:0}));
});
