import test from 'node:test';
import assert from 'node:assert/strict';
import {APP_ID} from '../src/privacy/fresh-installation.js';
import {createJudgeReleaseCore,RECEIPT,CONTROL,PREFIX} from '../src/privacy/judge-release-core.js';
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
 const core=createJudgeReleaseCore(opts);
 const event={id:uid(n),app:{id:APP_ID,version:'1.0.0'},environment:{id:uid(99)},installerAccountId:'never-persist-installer'};
 return {context,stores,ordinary,permissions,opts,core,event,calls,writes:()=>writes,setRelease:v=>release=v,setFresh:v=>fresh=v,
  beforeTx:fn=>beforeTx=fn,lose:()=>loseResponse=true,
  capture:()=>{context.moduleKey='scopeproof-install-capture';return core.installation(event);},
  invoke:(op,p,account='licensed-test-actor')=>{context.moduleKey='scopeproof-project';return core.resolve(op,{payload:p,context:{accountId:account,accountType:'licensed'}});}};
}
const activate=m=>m.invoke('startEvaluation',{syntheticOnly:true,policyDigest:digest});
const read=(m,key='ABC-1')=>m.invoke('getReview',{issueKey:key});
const cmd=(m,command,key='ABC-1')=>m.invoke('command',{issueKey:key,command});
const requirement=(title='Automated tests pass',expectedRevision=0)=>({type:'addRequirement',title,mandatory:true,expectedRevision});
const evidence=(expectedRevision)=>({type:'addEvidence',requirementId:'RQ-01',title:'Automated test result',result:'passed',expectedRevision});
const approve=expectedRevision=>({type:'approve',expectedRevision,note:'Current evidence reviewed'});
const close=m=>m.invoke('closeEvaluation',{confirm:'FREEZE_EVALUATION'});
const ready=async()=>{const m=setup();await m.capture();await activate(m);return m;};
test('R65H: unknown synthetic tenant can capture, activate, persist, reload and revalidate catalog',async()=>{
 const m=setup(7);await m.capture();assert.deepEqual(await m.invoke('getEvaluationStatus',{}),{state:'pending',canStart:true});await activate(m);
 assert.equal((await read(m)).review.revision,0);
 await cmd(m,requirement());await cmd(m,evidence(1));await cmd(m,approve(2));
 await cmd(m,{type:'publishVersion',requirementId:'RQ-01',title:'Regression tests pass',expectedRevision:3});
 await cmd(m,evidence(4));await cmd(m,approve(5));
 const r=await read(m);assert.equal(r.review.revision,6);assert.equal(r.review.requirements[0].versions.length,2);
 await cmd(m,requirement('Security checks pass'),'ABC-2');
 assert.equal((await m.invoke('listReviews',{projectKey:'ABC'})).length,2);
 assert.equal(m.stores[REVIEW].size,2);assert.ok(m.stores[REVIEW].has(PREFIX+'123'));
 const persisted=JSON.stringify([...m.stores[JOB],...m.stores[REVIEW]]);
 for(const v of ['never-persist-installer','licensed-test-actor','never-persist-this-summary'])assert.ok(!persisted.includes(v));
});
test('R65H: release and freshness authority required; receipt never proves fresh baseline',async()=>{
 const m=setup();m.setRelease(false);await assert.rejects(m.capture());assert.equal(m.writes(),0);
 m.setRelease(true);m.setFresh(false);await assert.rejects(m.capture());assert.equal(m.writes(),0);
 m.setFresh(true);await m.capture();m.setFresh(false);await assert.rejects(activate(m));assert.ok(!m.stores[JOB].has(CONTROL));
 assert.throws(()=>createJudgeReleaseCore({...m.opts,authorizeRelease:undefined}));
});
test('R65H: exact production context, event and tenant receipt binding',async()=>{
 const m=setup();m.context.environmentType='DEVELOPMENT';await assert.rejects(m.capture());
 m.context.environmentType='PRODUCTION';await assert.rejects(m.core.installation({...m.event,id:uid(8)}));
 await assert.rejects(m.core.installation({...m.event,app:{id:APP_ID,version:'2.0.0'}}));assert.equal(m.writes(),0);
 await m.capture();
 const other=setup(2);other.stores[JOB].set(RECEIPT,clone(m.stores[JOB].get(RECEIPT)));await assert.rejects(activate(other));assert.equal(other.writes(),0);
});
test('R65H: old or restored data held without mutation; explicit administrator and policy required',async()=>{
 const m=setup();m.ordinary.set('review:123',{old:true});await assert.rejects(m.capture());assert.equal(m.writes(),0);m.ordinary.clear();
 await m.capture();const before=m.writes();m.permissions.admin=false;await assert.rejects(activate(m));
 m.permissions.admin=true;await assert.rejects(m.invoke('startEvaluation',{syntheticOnly:true,policyDigest:'b'.repeat(64)}));
 await assert.rejects(m.invoke('startEvaluation',{syntheticOnly:false,policyDigest:digest}));
 m.stores[REVIEW].set('review:123',{old:true});await assert.rejects(activate(m));
 assert.equal(m.writes(),before);assert.deepEqual(m.stores[REVIEW].get('review:123'),{old:true});
});
test('R65H: denied browse never reads target row; denied edit, arbitrary text and collision never write',async()=>{
 const m=await ready();const before=m.writes();m.calls.length=0;m.permissions.browse=false;
 await assert.rejects(read(m));assert.ok(!m.calls.some(([s,k])=>s===REVIEW&&k===PREFIX+'123'));
 m.permissions.browse=true;m.permissions.edit=false;await assert.rejects(cmd(m,requirement()));m.permissions.edit=true;
 await assert.rejects(cmd(m,requirement('arbitrary private text')));
 m.ordinary.set('review:123',{old:true});await assert.rejects(read(m));await assert.rejects(cmd(m,requirement()));
 assert.equal(m.writes(),before);assert.deepEqual(m.ordinary.get('review:123'),{old:true});
});
test('R65H: transaction fence denies concurrent control revocation; no automatic retry',async()=>{
 const m=await ready();const before=m.writes();
 m.beforeTx(()=>{const c=m.stores[JOB].get(CONTROL);c.revision='1';c.token=uid(800);c.payload.phase='closed';});
 await assert.rejects(cmd(m,requirement()),/JUDGE_RELEASE_OUTCOME_UNKNOWN_RELOAD/);
 assert.equal(m.writes(),before);assert.equal(m.stores[REVIEW].size,0);await assert.rejects(read(m));
});
test('R65H: exact lost-response readback and stale revision',async()=>{
 const m=await ready();m.lose();assert.equal((await cmd(m,requirement())).review.revision,1);
 const before=m.writes();await assert.rejects(cmd(m,requirement()));assert.equal(m.writes(),before);
});
test('R65H: terminal admin freeze preserves all data and prevents restart; release revocation holds',async()=>{
 const m=await ready();await cmd(m,requirement());const rows=clone([...m.stores[REVIEW]]);
 m.permissions.admin=false;await assert.rejects(close(m));m.permissions.admin=true;
 m.setRelease(false);await assert.rejects(read(m));m.setRelease(true);
 assert.deepEqual(await close(m),{state:'closed'});assert.deepEqual([...m.stores[REVIEW]],rows);
 await assert.rejects(activate(m));await assert.rejects(read(m));await assert.rejects(cmd(m,evidence(1)));
});
test('R65H: context changes during authority check block before storage writes',async()=>{
 const m=setup();const core=createJudgeReleaseCore({...m.opts,authorizeRelease:async()=>{m.context.appVersion='1.0.1';return true;}});
 await assert.rejects(core.installation(m.event));assert.equal(m.writes(),0);
});
