import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,generateKeyPairSync,sign} from 'node:crypto';
import {NATIVE_POLICY_KEY} from '../src/privacy/d35-native-dispatch.js';
import {NATIVE_SELECTOR,admitD35Staging,createNativeQaCapability} from '../src/privacy/d35-staging-authority.js';
import {createHash} from 'node:crypto';
import {runD35NativeExperiment} from '../src/privacy/d35-native-experiment.js';
import {createD35VersionBroker} from '../src/privacy/d35-version-broker.js';
import {sameRecordValue as exactRecord} from '../src/shared/record-equality.js';
import {createD35HostedDispatch,runD35Hosted,hostedD35Authority} from '../src/privacy/d35-hosted-dispatch.js';
import {readFileSync} from 'node:fs';
import {runD35JiraReview} from '../src/privacy/d35-jira-review.js';
import {runD35Review} from '../src/privacy/d35-review-runtime.js';
import {planRevalidation} from '../src/revalidation-planner.js';
import {runD35Lifecycle,D35_CONTROL_SCHEMA} from '../src/privacy/d35-lifecycle.js';
import {captureD35Provision} from '../src/privacy/d35-provisioning.js';
import {STAGING_AUTHORITY as K,STAGING_CLOSE_AUTHORITY as C,STAGING_PROVISION as P,d35StagingSelected} from '../src/privacy/d35-staging-authority.js';
import {APP_ID,BOOTSTRAP_KEY as B} from '../src/privacy/fresh-installation.js';
import {CONTROL_KEY as R} from '../src/privacy/managed-writes.js';
const I='11111111-1111-4111-8111-111111111111',E='22222222-2222-4222-8222-222222222222',J='scopeproof-privacy-job',V='scopeproof-review';
const other='33333333-3333-4333-8333-333333333333';
function fixture(installationId=I){
 const maps={kvs:new Map(),[J]:new Map(),[V]:new Map()};let reads=0,transactions=0,hook,after,allowed=true,fresh=true;
 class Filter{constructor(){this.c=[];}and(k,v){this.c.push([k,v]);return this;}}
 const FilterConditions={equalTo:v=>({eq:v}),notExists:()=>({missing:true})};
 const entity=n=>({async get(k){reads++;return structuredClone(maps[n].get(k));},query(){let size=40;const q={index(){return q;},limit(v){size=v;return q;},async getMany(){reads++;const keys=[...maps[n].keys()].sort();return {results:keys.slice(0,size).map(key=>({key})),nextCursor:keys.length>size?'more':undefined};}};return q;}});
 const kvs={...entity('kvs'),entity,transact(){const ops=[];const t={set(k,v,o){ops.push({k,v,o});return t;},check(k,o){ops.push({k,o});return t;},async execute(){transactions++;assert.ok(ops.length<=25);assert.equal(new Set(ops.map(x=>x.k)).size,ops.length);if(hook){const f=hook;hook=undefined;await f();}for(const {k,o} of ops){const old=maps[o.entityName].get(k);if(!o.conditions.c.every(([key,p])=>p.missing?old?.[key]===undefined:old?.[key]===p.eq))throw Error('condition');}for(const {k,v,o} of ops)if(v!==undefined)maps[o.entityName].set(k,structuredClone(v));if(after){const f=after;after=undefined;await f();}}};return t;}};
 const entry={installationId,environmentId:E,projectId:'42',projectKey:'QA',issues:[{id:'1',key:'QA-1'}],commit:'a'.repeat(40),buildDigest:'b'.repeat(64),version:'1.2.3',approvalRef:'D35-SYNTHETIC-001'};
 const deps={kvs,Filter,FilterConditions};
 function request(operation,overrides={}){
  const e={...entry,phase:operation,...overrides};
  const env={SCOPEPROOF_ACTOR_MODE:'named',SCOPEPROOF_BOOTSTRAP_MODE:'disabled',SCOPEPROOF_PRIVACY_MODE:'disabled',SCOPEPROOF_PRIVACY_WRITE_MODE:'frozen',[operation==='close'?C:K]:JSON.stringify({schema:1,entries:[e]})};
  const context={environmentType:'STAGING',appVersion:e.version,moduleKey:operation==='capture'?'scopeproof-install-capture':'scopeproof-privacy-audit',appAri:{appId:APP_ID,toString:()=>`ari:cloud:ecosystem::app/${APP_ID}`},installationAri:{installationId,toString:()=>`ari:cloud:ecosystem::installation/${installationId}`},environmentAri:{environmentId:E,toString:()=>`ari:cloud:ecosystem::environment/${APP_ID}/${E}`}};
  return {context,env,operation,event:{id:installationId,app:{id:APP_ID},environment:{id:E},installerAccountId:'PRIVATE-SENTINEL'},verifyDeployment:async()=>allowed,verifyFresh:async()=>fresh};
 }
 return {maps,deps,request,run:(op,override)=>runD35Lifecycle(deps,request(op,override)),reads:()=>reads,tx:()=>transactions,hook:f=>{hook=f;},after:f=>{after=f;},allow:v=>{allowed=v;},fresh:v=>{fresh=v;}};
}
const state=f=>structuredClone([...f.maps[J]]);
const setup=async f=>{assert.equal((await f.run('capture')).status,'captured');assert.equal((await f.run('prepare')).status,'prepared');};
test('D35 E3A: exact trusted version and full environment ARI required before storage',async()=>{
 const f=fixture();for(const field of ['version','ari','event','authority','fresh']){
  const r=f.request('capture');if(field==='version')r.context.appVersion='9.9.9';if(field==='ari')r.context.environmentAri.toString=()=>other;if(field==='event')r.event.id=other;if(field==='authority')r.verifyDeployment=undefined;if(field==='fresh')r.verifyFresh=undefined;
  assert.equal((await runD35Lifecycle(f.deps,r)).status,'held');
 }assert.equal(f.reads(),0);assert.equal(f.tx(),0);
});
test('D35 E3A: capture receipt only, no installer identity, exact repeat',async()=>{
 const f=fixture();assert.equal((await f.run('capture')).status,'captured');
 const before=state(f);assert.equal((await f.run('capture')).status,'captured');assert.deepEqual(state(f),before);assert.equal(f.tx(),1);assert.equal(f.maps[V].size,0);assert.ok(!JSON.stringify(before).includes('PRIVATE-SENTINEL'));
});
test('D35 E3A: prepare frozen, separate open, observe and terminal close after new invocation',async()=>{
 const f=fixture();await setup(f);
 assert.equal(f.maps[J].get(R).payload.schema,D35_CONTROL_SCHEMA);assert.equal(f.maps[J].get(R).payload.phase,'frozen');
 assert.equal((await f.run('prepare')).status,'held');assert.equal((await f.run('open',{version:'1.2.4'})).phase,'open');
 assert.equal((await f.run('observe')).phase,'open');f.fresh(false);
 const result=await f.run('close',{version:'1.2.5',approvalRef:'D35-CLOSE-001'});assert.equal(result.phase,'closed');assert.equal(result.writesEnabled,false);
 const before=state(f);assert.equal((await f.run('close')).phase,'closed');assert.deepEqual(state(f),before);
 f.fresh(true);for(const op of ['capture','prepare','open'])assert.equal((await f.run(op)).status,'held');
 assert.deepEqual(state(f),before);assert.equal(f.maps[V].size,0);
});
test('D35 E3A: old nominal control, unknown job, KVS and review refuse capture without mutation',async()=>{
 for(const [s,k] of [[J,R],[J,'unknown-key'],['kvs','review:1'],[V,'review:1']]){
  const f=fixture();f.maps[s].set(k,{historic:true});assert.equal((await f.run('capture')).status,'held');assert.equal(f.tx(),0);assert.deepEqual(f.maps[s].get(k),{historic:true});
 }
});
test('D35 E3A: exact immutable target and artifact cannot be retargeted across phases',async()=>{
 const f=fixture();await setup(f);const before=state(f);for(const v of [{projectId:'43'},{commit:'c'.repeat(40)},{buildDigest:'d'.repeat(64)},{issues:[{id:'2',key:'QA-2'}]}])assert.equal((await f.run('open',v)).status,'held');
 assert.deepEqual(state(f),before);
});
test('D35 E3A: competing prepare attempts one exact winner',async()=>{
 const f=fixture();await f.run('capture');const rs=await Promise.all([f.run('prepare'),f.run('prepare')]);assert.equal(rs.filter(r=>r.status==='prepared').length,1);assert.equal(f.maps[J].size,2);assert.equal(f.maps[J].get(R).revision,'0');
});
test('D35 E3A: receipt token change and competing historical control fence prepare',async()=>{
 for(const k of [B,'catalog-qa:v1:control']){
  const f=fixture();await f.run('capture');f.hook(()=>{if(k===B)f.maps[J].get(B).token=randomUUID();else f.maps[J].set(k,{revision:'0',token:randomUUID(),payload:{historic:true}});});
  assert.equal((await f.run('prepare')).status,'held');assert.equal(f.maps[J].has(R),false);
 }
});
test('D35 E3A: close fences an already prepared open transaction',async()=>{
 const f=fixture();await setup(f);f.hook(async()=>{assert.equal((await f.run('close')).status,'closed');});
 assert.equal((await f.run('open')).status,'held');assert.equal(f.maps[J].get(R).payload.phase,'closed');
});
test('D35 E3A: lost response exact readback and post-commit authority withdrawal held',async()=>{
 const f=fixture();f.after(()=>{throw Error('PRIVATE-SENTINEL');});assert.equal((await f.run('capture')).status,'captured');
 f.after(()=>{f.allow(false);});assert.equal((await f.run('prepare')).status,'held');assert.equal(f.maps[J].get(R).payload.phase,'frozen');
 f.allow(true);assert.equal((await f.run('observe')).phase,'frozen');
});
test('D35 E3A: independent close preserves review and historical bytes despite missing receipt',async()=>{
 const f=fixture();await setup(f);await f.run('open');const review={revision:'1',token:randomUUID(),review:{synthetic:true}};
 f.maps[V].set('review:1',review);f.maps[J].get(R).payload.keys=['review:1'];f.maps[J].delete(B);f.maps[J].set('historic',{original:true});
 f.fresh(false);assert.equal((await f.run('close')).status,'closed');assert.deepEqual(f.maps[V].get('review:1'),review);assert.deepEqual(f.maps[J].get('historic'),{original:true});assert.equal(f.maps[J].get(R).payload.keys.length,1);
});
test('D35 E3A: two isolated stores and foreign receipt not interchangeable',async()=>{
 const a=fixture(),b=fixture(other);await setup(a);b.maps[J].set(B,structuredClone(a.maps[J].get(B)));
 assert.equal((await b.run('prepare')).status,'held');assert.equal(b.tx(),0);assert.equal((await a.run('open')).status,'opened');
});
test('D35 E3A: all entrypoints retain unconditional hold; no live import of lifecycle',()=>{
 for(const p of ['src/index.js','src/privacy/forge-audit.js','src/privacy/forge-installation.js'])assert.doesNotMatch(readFileSync(new URL('../'+p,import.meta.url),'utf8'),/d35-lifecycle/);
 assert.match(readFileSync(new URL('../src/privacy/d35-entry-barrier.js',import.meta.url),'utf8'),/D35_STAGING_ACTIVATION_HELD/);
});

const A='synthetic:actor-a',U='synthetic:actor-b',DENIED='synthetic:denied';
const issue={id:'1',key:'QA-1',projectId:'42',projectKey:'QA',summary:'Synthetic review'};
const approved=['Synthetic review','Requirement 1','Requirement 2','Requirement 3','Updated requirement','Passing evidence','Replacement evidence','Explicit approval','Explicit reapproval','Rejected review'];
function reviewRequest(f,operation,payload,actor=A){
 const r=f.request('evaluate');r.operation=operation;r.context.moduleKey='scopeproof-issue';
 r.request={context:{accountId:actor},payload};r.verifyEvaluation=async()=>true;return r;
}
function reviewer(f){
 return {...f.deps,approvedText:approved,knownIdentifiers:[A,U,DENIED],
  lookupIssue:async(c,k)=>c.accountId!==DENIED&&k===issue.key?{...issue}:null,
  authorizeProject:async c=>c.accountId===DENIED?null:{id:'42',key:'QA'},canEdit:async()=>true};
}
const get=(f,d=reviewer(f),actor=A)=>runD35Review(d,reviewRequest(f,'getReview',{issueKey:'QA-1'},actor));
const cmd=(f,n,c,d=reviewer(f),actor=A)=>runD35Review(d,reviewRequest(f,'command',{issueKey:'QA-1',command:{...c,expectedRevision:n}},actor));
const list=(f,d=reviewer(f),actor=A)=>runD35Review(d,reviewRequest(f,'listReviews',{projectKey:'QA'},actor));
const add={type:'addRequirement',title:'Requirement 1'};
const opened=async f=>{await setup(f);assert.equal((await f.run('open')).status,'opened');};
const held=/D35_REVIEW_HELD|D35_REVIEW_OUTCOME_UNKNOWN_RELOAD/;
test('D35 E3B: no reads before exact staging authority, evaluation verifier or user permission',async()=>{
 const f=fixture(),d=reviewer(f),n=f.reads();
 for(const type of ['version','authority','evaluation','user','scope','edit']){
  const r=reviewRequest(f,'command',{issueKey:'QA-1',command:{...add,expectedRevision:0}});
  let deps=d;
  if(type==='version')r.context.appVersion='9.9.9';
  if(type==='authority')r.verifyDeployment=undefined;
  if(type==='evaluation')r.verifyEvaluation=async()=>false;
  if(type==='user')r.request.context.accountId=DENIED;
  if(type==='scope')r.request.payload.issueKey='QA-999';
  if(type==='edit')deps={...d,canEdit:async()=>false};
  await assert.rejects(runD35Review(deps,r),held);
 }
 assert.equal(f.reads(),n);assert.equal(f.tx(),0);
});
test('D35 E3B: frozen, missing and terminal control deny all review operations',async()=>{
 const f=fixture();await assert.rejects(get(f),held);await setup(f);
 for(const fn of [()=>get(f),()=>cmd(f,0,add),()=>list(f)])await assert.rejects(fn(),held);
 await f.run('open');await f.run('close');
 for(const fn of [()=>get(f),()=>cmd(f,0,add),()=>list(f)])await assert.rejects(fn(),held);
 assert.equal(f.maps[V].size,0);
});
test('D35 E3B: original persistent workflow through separate invocations and two actors',async()=>{
 const f=fixture();await opened(f);
 const steps=[...Array.from({length:3},(_,i)=>({type:'addRequirement',title:'Requirement '+(i+1)})),...Array.from({length:3},(_,i)=>({type:'addEvidence',requirementId:'RQ-0'+(i+1),title:'Passing evidence',result:'passed'})),{type:'approve',note:'Explicit approval'},{type:'publishVersion',requirementId:'RQ-01',title:'Updated requirement'},{type:'addEvidence',requirementId:'RQ-01',title:'Replacement evidence',result:'passed'},{type:'approve',note:'Explicit reapproval'}];
 for(let i=0;i<steps.length;i++){
  const out=await cmd(f,i,steps[i],reviewer(f),i%2?A:U);assert.deepEqual((await get(f)).review,out.review);
  if(i===6||i===9)assert.equal(out.derived.status,'approved');
  if(i===7){assert.equal(out.derived.covered,2);assert.equal(out.derived.status,'revalidation');assert.equal(planRevalidation(out.review).minimumActions,2);}
  if(i===8){assert.equal(out.derived.covered,3);assert.equal(out.derived.status,'revalidation');}
 }
 assert.equal((await list(f)).length,1);assert.equal(f.maps[J].get(R).payload.keys[0],'review:1');
 const stored=JSON.stringify([...f.maps[V]]);assert.ok(!stored.includes(A)&&!stored.includes(U));assert.equal(f.maps[V].get('review:1').revision,'10');
});
test('D35 E3B: rejected content and caller actor fail before storage',async()=>{
 const f=fixture();await opened(f);const n=f.reads(),t=f.tx();
 for(const c of [{...add,title:'private@example.test'},{...add,actor:U},{type:'addEvidence',title:'Passing evidence',requirementId:'RQ-01',result:'passed',url:'https://example.test'}])await assert.rejects(cmd(f,0,c),held);
 assert.equal(f.reads(),n);assert.equal(f.tx(),t);
});
test('D35 E3B: prospective approved text matching known identity still held',async()=>{
 const f=fixture();await opened(f);const d=reviewer(f);d.approvedText=[...approved,'PRIVATE SENTINEL'];d.knownIdentifiers.push('PRIVATE SENTINEL');
 await assert.rejects(cmd(f,0,{...add,title:'PRIVATE SENTINEL'},d),held);assert.equal(f.maps[V].size,0);
});
test('D35 E3B: concurrent create and update admit one winner each',async()=>{
 const f=fixture();await opened(f);
 for(let i=0;i<2;i++){const c=i===0?add:{type:'addRequirement',title:'Requirement 2'};const results=await Promise.allSettled([cmd(f,i,c,reviewer(f),A),cmd(f,i,c,reviewer(f),U)]);assert.equal(results.filter(x=>x.status==='fulfilled').length,1);}
 assert.equal(f.maps[V].get('review:1').revision,'2');assert.deepEqual(f.maps[J].get(R).payload.keys,['review:1']);
});
test('D35 E3B: terminal close fences prepared create and update',async()=>{
 for(const existing of [false,true]){const f=fixture();await opened(f);if(existing)await cmd(f,0,add);
  f.hook(async()=>{assert.equal((await f.run('close')).phase,'closed');});
  await assert.rejects(cmd(f,existing?1:0,existing?{type:'addRequirement',title:'Requirement 2'}:add),held);
  assert.equal(f.maps[V].size,existing?1:0);if(existing)assert.equal(f.maps[V].get('review:1').revision,'1');assert.equal(f.maps[J].get(R).payload.phase,'closed');
 }
});
test('D35 E3B: changed install receipt or competing job fences review commit',async()=>{
 for(const k of [B,'catalog-qa:v1:control']){const f=fixture();await opened(f);
  f.hook(()=>{if(k===B)f.maps[J].get(B).token=randomUUID();else f.maps[J].set(k,{revision:'0',token:randomUUID(),payload:{historic:true}});});
  await assert.rejects(cmd(f,0,add),held);assert.equal(f.maps[V].size,0);assert.deepEqual(f.maps[J].get(R).payload.keys,[]);
 }
});
test('D35 E3B: legacy, unregistered nominal and absent registered row fail closed',async()=>{
 for(const kind of ['legacy','unregistered','missing']){const f=fixture();await opened(f);
  if(kind==='legacy')f.maps.kvs.set('review:1',{historic:true});
  if(kind==='unregistered')f.maps[V].set('review:1',{historic:true});
  if(kind==='missing')f.maps[J].get(R).payload.keys=['review:1'];
  const n=f.tx();await assert.rejects(get(f),held);await assert.rejects(cmd(f,0,add),held);assert.equal(f.tx(),n);
 }
});
test('D35 E3B: exact lost-response readback; revoked permission after commit requires reload',async()=>{
 const f=fixture();await opened(f);f.after(()=>{throw Error('PRIVATE-SENTINEL');});
 assert.equal((await cmd(f,0,add)).review.revision,1);
 const d=reviewer(f);let allowed=true;d.canEdit=async()=>allowed;
 f.after(()=>{allowed=false;});await assert.rejects(cmd(f,1,{type:'addRequirement',title:'Requirement 2'},d),{message:'D35_REVIEW_OUTCOME_UNKNOWN_RELOAD'});
 assert.equal((await get(f)).review.revision,2);
});
test('D35 E3B: unauthorized listing hides inaccessible rows, denied project reads nothing',async()=>{
 const f=fixture();await opened(f);await cmd(f,0,add);const n=f.reads();
 await assert.rejects(list(f,reviewer(f),DENIED),held);assert.equal(f.reads(),n);
 const d=reviewer(f);d.lookupIssue=async()=>null;
 assert.deepEqual(await list(f,d),[]);
});
test('D35 E3B: independent installations and no live runtime import',async()=>{
 const a=fixture(),b=fixture(other);await opened(a);await opened(b);await cmd(a,0,add);
 assert.equal((await get(b)).review.revision,0);assert.equal(b.maps[V].size,0);
 for(const p of ['src/index.js','src/privacy/forge-audit.js','src/privacy/forge-installation.js'])assert.doesNotMatch(readFileSync(new URL('../'+p,import.meta.url),'utf8'),/d35-review-runtime|createStagingMinimalReviewStore/);
});

test('D35 E3B: empty review cannot return approved issue summary containing known identity',async()=>{
 const f=fixture();await opened(f);const d=reviewer(f);
 d.approvedText=[...approved,'PRIVATE SENTINEL'];d.knownIdentifiers.push('private sentinel');
 d.lookupIssue=async()=>({...issue,summary:'PRIVATE SENTINEL'});
 const n=f.reads(),t=f.tx();await assert.rejects(get(f,d),held);await assert.rejects(cmd(f,0,add,d),held);
 assert.equal(f.reads(),n);assert.equal(f.tx(),t);assert.equal(f.maps[V].size,0);
});

function jiraFixture(f,operation='command',payload={issueKey:'QA-1',command:{...add,expectedRevision:0}}){
 const calls=[];let browse=true,edit=true,projectBrowse=true,actorAllowed=true,transform,afterResponse;
 const r=reviewRequest(f,operation,payload);r.request.context.accountType='licensed';
 const route=(parts,...values)=>parts.reduce((s,p,i)=>s+p+(i<values.length?encodeURIComponent(values[i]):''),'');
 const api={asApp(){assert.fail('asApp forbidden');},asUser(...args){assert.equal(args.length,0);return {async requestJira(path,options){
  calls.push({path,options});assert.equal(options.method,'GET');
  let body,status=200;
  if(path.startsWith('/rest/api/3/issue/'))body={id:issue.id,key:issue.key,fields:{summary:issue.summary,project:{id:issue.projectId,key:issue.projectKey}}};
  else if(path.startsWith('/rest/api/3/project/'))body={id:'42',key:'QA'};
  else if(path.startsWith('/rest/api/3/mypermissions?')){const q=new URL('https://example.test'+path).searchParams;body={permissions:{BROWSE_PROJECTS:{havePermission:q.has('projectId')?projectBrowse:browse},EDIT_ISSUES:{havePermission:edit}}};}
  else assert.fail('unexpected route '+path);
  if(transform){const x=transform(path,body);if(x){body=x.body;status=x.status??200;}}
  return {ok:status===200,status,async json(){if(afterResponse)await afterResponse(path);return structuredClone(body);}};
 }};}};
 const deps={...reviewer(f),api,route,lookupIssue:()=>assert.fail('mock fallback'),authorizeProject:()=>assert.fail('mock fallback'),canEdit:()=>assert.fail('mock fallback')};
 const input={operation,request:r.request,getContext:()=>r.context,getEnv:()=>r.env,verifyDeployment:r.verifyDeployment,verifyEvaluation:r.verifyEvaluation,authorizeActor:async()=>actorAllowed};
 return {calls,r,deps,input,run:()=>runD35JiraReview(deps,input),browse:v=>{browse=v;},edit:v=>{edit=v;},projectBrowse:v=>{projectBrowse=v;},actor:v=>{actorAllowed=v;},transform:v=>{transform=v;},afterResponse:v=>{afterResponse=v;}};
}
const jiraHeld=/D35_JIRA_AUTHORITY_HELD/;
test('D35 E4A: actual public API adapter persists and reloads through acting-user GETs only',async()=>{
 const f=fixture();await opened(f);
 const j=jiraFixture(f),out=await j.run();assert.equal(out.review.revision,1);
 const read=jiraFixture(f,'getReview',{issueKey:'QA-1'});assert.deepEqual((await read.run()).review,out.review);
 const listing=jiraFixture(f,'listReviews',{projectKey:'QA'});assert.equal((await listing.run()).length,1);
 assert.ok(j.calls.some(c=>c.path.includes('issueId=1&permissions=BROWSE_PROJECTS%2CEDIT_ISSUES')));
 assert.ok(listing.calls.some(c=>c.path.includes('projectId=42&permissions=BROWSE_PROJECTS')));
 assert.ok([...j.calls,...read.calls,...listing.calls].every(c=>c.options.method==='GET'));
 assert.ok(!JSON.stringify([...f.maps[V]]).includes(A));
});
test('D35 E4A: missing or unlicensed actor, absent verifier and out-of-scope target deny before Jira/storage',async()=>{
 const f=fixture();await opened(f);const n=f.reads(),tx=f.tx();
 for(const kind of ['unlicensed','anonymous','actor','verifier','target','payloadActor','production']){
  const j=jiraFixture(f);
  if(kind==='unlicensed')j.r.request.context.accountType='customer';
  if(kind==='anonymous')j.r.request.context.accountId='unidentified';
  if(kind==='actor')j.actor(false);
  if(kind==='verifier')j.input.verifyDeployment=undefined;
  if(kind==='target')j.r.request.payload.issueKey='QA-999';
  if(kind==='payloadActor')j.r.request.payload.command.actor=U;
  if(kind==='production')j.r.context.environmentType='PRODUCTION';
  await assert.rejects(j.run(),jiraHeld);assert.equal(j.calls.length,0);
 }
 assert.equal(f.reads(),n);assert.equal(f.tx(),tx);
});
test('D35 E4A: explicit false browse or edit denies without storage access',async()=>{
 const f=fixture();await opened(f);const n=f.reads(),tx=f.tx();
 for(const kind of ['browse','edit','project']){
  const j=kind==='project'?jiraFixture(f,'listReviews',{projectKey:'QA'}):jiraFixture(f);
  if(kind==='browse')j.browse(false);if(kind==='edit')j.edit(false);if(kind==='project')j.projectBrowse(false);
  await assert.rejects(j.run(),jiraHeld);
 }assert.equal(f.reads(),n);assert.equal(f.tx(),tx);
});
test('D35 E4A: wrong Jira issue identity or nonboolean permission response fails closed',async()=>{
 const f=fixture();await opened(f);const n=f.reads();
 for(const kind of ['id','project','key','permission']){
  const j=jiraFixture(f);j.transform((path,body)=>{
   if(path.includes('/issue/')){if(kind==='id')body.id='2';if(kind==='key')body.key='QA-2';if(kind==='project')body.fields.project.id='43';}
   if(kind==='permission'&&path.includes('mypermissions'))body.permissions.EDIT_ISSUES.havePermission='true';
   return {body};
  });await assert.rejects(j.run(),jiraHeld);
 }
 assert.equal(f.reads(),n);
});
test('D35 E4A: explicit inaccessible issue hidden in list but service failures held',async()=>{
 const f=fixture();await opened(f);await jiraFixture(f).run();
 for(const status of [403,404,429,500]){
  const j=jiraFixture(f,'listReviews',{projectKey:'QA'});j.transform((path,body)=>path.includes('/issue/')?{body,status}:null);
  if(status===403||status===404)assert.deepEqual(await j.run(),[]);else await assert.rejects(j.run(),jiraHeld);
 }
 const malformed=jiraFixture(f,'listReviews',{projectKey:'QA'});malformed.transform((path,body)=>path.includes('issueId=')?{body:{}}:null);
 await assert.rejects(malformed.run(),jiraHeld);
});
test('D35 E4A: fresh context and selector checked after async Jira response',async()=>{
 const f=fixture();await opened(f);const n=f.reads(),tx=f.tx();
 for(const kind of ['version','close','actor']){
  const j=jiraFixture(f);j.afterResponse(()=>{if(kind==='version')j.r.context.appVersion='9.9.9';if(kind==='close')j.r.env[C]='invalid';if(kind==='actor')j.actor(false);});
  await assert.rejects(j.run(),jiraHeld);
 }
 assert.equal(f.reads(),n);assert.equal(f.tx(),tx);
});
test('D35 E4A: post-commit edit revocation withholds result and demands reload',async()=>{
 const f=fixture();await opened(f);const j=jiraFixture(f);
 f.after(()=>j.edit(false));
 await assert.rejects(j.run(),{message:'D35_REVIEW_OUTCOME_UNKNOWN_RELOAD'});
 assert.equal(f.maps[V].get('review:1').revision,'1');
 assert.equal((await jiraFixture(f,'getReview',{issueKey:'QA-1'}).run()).review.revision,1);
});
test('D35 E4A: payload detached and extension hints cannot choose authority or identity',async()=>{
 const f=fixture();await opened(f);const j=jiraFixture(f);
 j.r.request.context.extension={issue:{id:'999',key:'OTHER-1'},accountId:U};
 j.afterResponse(()=>{j.r.request.payload.issueKey='OTHER-1';j.r.request.payload.command.title='private text';});
 const out=await j.run();assert.equal(out.review.issueKey,'QA-1');assert.equal(out.review.requirements[0].title,add.title);
 assert.ok(j.calls.every(c=>!c.path.includes('OTHER')));
});
test('D35 E4A: errors sanitized and adapter not imported by live entrypoints',async()=>{
 const f=fixture();await opened(f);const j=jiraFixture(f);j.afterResponse(()=>{throw Error('PRIVATE-SENTINEL');});
 await assert.rejects(j.run(),{message:'D35_JIRA_AUTHORITY_HELD'});
 for(const p of ['src/index.js','src/privacy/forge-installation.js','src/privacy/forge-audit.js'])assert.doesNotMatch(readFileSync(new URL('../'+p,import.meta.url),'utf8'),/d35-jira-review|runD35JiraReview/);
});

const normalKeys=generateKeyPairSync('ed25519'),terminalKeys=generateKeyPairSync('ed25519');
const hostedLedgers=new WeakMap();
function hostedFixture(f,phase,op='command',payload={issueKey:'QA-1',command:{...add,expectedRevision:0}}){
 const user=phase==='evaluate',j=user?jiraFixture(f,op,payload):null,r=user?j.r:f.request(phase);
 r.context.invocationId=randomUUID();
 const selector=phase==='close'?C:K,entry=JSON.parse(r.env[selector]).entries[0];
 const statement=JSON.stringify({schema:1,binding:{appId:APP_ID,...entry},buildTag:'scopeproof-synthetic',evidenceDigest:'c'.repeat(64),issuedAt:new Date(Date.now()-10000).toISOString(),expiresAt:new Date(Date.now()+3600000).toISOString()});
 const signing=phase==='close'?terminalKeys:normalKeys;
 const envelope={statement,signature:sign(null,Buffer.from(statement),signing.privateKey).toString('base64url')};
 let evidence=envelope,apiCalls=0;
 const authority={normalPublicKey:normalKeys.publicKey.export({type:'spki',format:'pem'}),closePublicKey:terminalKeys.publicKey.export({type:'spki',format:'pem'}),
  readEvidence:async()=>evidence,verifyFresh:async()=>true,verifyEvaluation:async()=>true,authorizeActor:async id=>id===A||id===U,
  approvedText:approved,knownIdentifiers:[A,U,DENIED]};
 const deps={...(j?j.deps:f.deps),asApp:()=>({async requestAtlassian(){apiCalls++;return {ok:true,status:200,json:async()=>({version:r.context.appVersion,installationContext:{resourceOwner:'jira'}})};}})};
 const ledger=hostedLedgers.get(f)??{row:null};hostedLedgers.set(f,ledger);
 authority.versionBroker=createD35VersionBroker({read:async()=>structuredClone(ledger.row),compareAndSwap:async(old,next)=>{if(!exactRecord(old,ledger.row))return false;ledger.row=structuredClone(next);return true;},request:(...args)=>deps.asApp().requestAtlassian(...args),authorize:async()=>true});
 const input={entry:user?'resolver':phase==='capture'?'installation':'scheduled',operation:op,request:r.request,event:r.event,getContext:()=>r.context,getEnv:()=>r.env};
 const run=createD35HostedDispatch(()=>authority);
 return {run:()=>run(deps,input),deps,input,r,authority,apiCalls:()=>apiCalls,withdraw:()=>{evidence=null;}};
}
const hostedHeld=/D35_STAGING_ACTIVATION_HELD/;
test('D35 E4C: default hosted provider held before context, Jira or storage',async()=>{
 assert.equal(hostedD35Authority(),null);
 const f=fixture();for(const phase of ['capture','prepare','evaluate','close']){
  const h=hostedFixture(f,phase);h.input.getContext=()=>assert.fail('context');
  await assert.rejects(runD35Hosted(h.deps,h.input),hostedHeld);assert.equal(h.apiCalls(),0);
 }assert.equal(f.reads(),0);assert.equal(f.tx(),0);
});
test('D35 E4C: composed signed lifecycle and Jira review workflow through all entry types',async()=>{
 const f=fixture();
 for(const [phase,status] of [['capture','captured'],['prepare','prepared'],['open','opened']])assert.equal((await hostedFixture(f,phase).run()).status,status);
 const write=hostedFixture(f,'evaluate');const result=await write.run();
 assert.equal(result.d35Mode,'staging-minimized');assert.equal(result.review.revision,1);assert.equal(write.apiCalls(),0);
 const read=await hostedFixture(f,'evaluate','getReview',{issueKey:'QA-1'}).run();assert.deepEqual(read.review,result.review);assert.equal(read.d35Mode,'staging-minimized');
 assert.equal((await hostedFixture(f,'evaluate','listReviews',{projectKey:'QA'}).run()).length,1);
 assert.equal((await hostedFixture(f,'observe').run()).registered,1);
 assert.equal((await hostedFixture(f,'close').run()).phase,'closed');
 await assert.rejects(hostedFixture(f,'evaluate','getReview',{issueKey:'QA-1'}).run(),hostedHeld);
 assert.equal(f.maps[V].get('review:1').revision,'1');
});
test('D35 E4C: malformed selection and wrong entry cannot fall through',async()=>{
 const f=fixture();for(const kind of ['malformed','foreign','entry','evaluationAdmission','close']){
  const h=hostedFixture(f,'evaluate');
  if(kind==='malformed')h.r.env[K]='invalid';
  if(kind==='foreign')h.r.context.environmentType='PRODUCTION';
  if(kind==='entry')h.input.entry='scheduled';
  if(kind==='evaluationAdmission')h.input.operation='evaluationAdmission';
  if(kind==='close')h.r.env[C]='invalid';
  await assert.rejects(h.run(),hostedHeld);assert.equal(h.apiCalls(),0);
 }assert.equal(f.tx(),0);assert.equal(f.reads(),0);
});
test('D35 E4C: independent fresh and actor authorities remain mandatory',async()=>{
 const f=fixture(),capture=hostedFixture(f,'capture');capture.authority.verifyFresh=async()=>false;await assert.rejects(capture.run(),hostedHeld);assert.equal(f.tx(),0);
 await opened(f);const h=hostedFixture(f,'evaluate');h.authority.authorizeActor=async()=>false;const n=f.reads();await assert.rejects(h.run(),hostedHeld);assert.equal(f.reads(),n);
});
test('D35 E4C: independent close after ordinary authority withdrawal preserves data',async()=>{
 const f=fixture();await opened(f);await hostedFixture(f,'evaluate').run();
 const h=hostedFixture(f,'close');h.r.env[K]='malformed';h.authority.normalPublicKey=undefined;delete h.authority.verifyFresh;
 assert.equal((await h.run()).phase,'closed');assert.equal(f.maps[V].get('review:1').revision,'1');
});
test('D35 E4C: signed evidence withdrawal denies subsequent invocation before storage',async()=>{
 const f=fixture();await opened(f);const h=hostedFixture(f,'evaluate');h.withdraw();
 const n=f.reads(),t=f.tx();await assert.rejects(h.run(),hostedHeld);assert.equal(f.reads(),n);assert.equal(f.tx(),t);assert.equal(h.apiCalls(),0);
});

const SITE='44444444-4444-4444-8444-444444444444';
function provisionFixture(f,claim={binding:null}){
 const r=f.request('capture'),n=Date.now(),permit={schema:1,appId:APP_ID,environmentId:E,cloudId:SITE,commit:'a'.repeat(40),buildDigest:'b'.repeat(64),version:'1.2.3',approvalRef:'D35-PROVISION-001',nonce:'55555555-5555-4555-8555-555555555555',issuedAt:n-1000,expiresAt:n+600000};
 const env={...r.env};delete env[K];env[P]='capture-v1';
 const site=c=>{c.installation={ari:c.installationAri,contexts:[{resourceOwner:'jira',cloudId:SITE,toString:()=>`ari:cloud:jira::site/${SITE}`}]};return c;};
 site(r.context);let allowed=true;
 const authority={readPermit:async()=>structuredClone(permit),verifyPermit:async()=>allowed,claimPermit:async b=>{if(claim.binding===null)claim.binding=structuredClone(b);return exactRecord(claim.binding,b);}};
 const input={entry:'installation',event:r.event,getContext:()=>r.context,getEnv:()=>env};
 const run=createD35HostedDispatch(()=>authority);
 const prepare=()=>{const p=f.request('prepare');site(p.context);p.verifyProvisionReceipt=async(row,b)=>allowed&&claim.binding?.installationId===b.installationId&&exactRecord(row.payload.permit,permit);return p;};
 return {run:()=>run(f.deps,input),permit,env,r,input,authority,prepare,site,allow:v=>{allowed=v;},claim};
}
test('D35 R2: provisional selector exclusive and default hosted provider still held',async()=>{
 const f=fixture(),p=provisionFixture(f);assert.equal(d35StagingSelected({[P]:''}),true);
 await assert.rejects(runD35Hosted(f.deps,p.input),hostedHeld);
 for(const entry of ['resolver','scheduled'])await assert.rejects(createD35HostedDispatch(()=>p.authority)(f.deps,{...p.input,entry,operation:'getReview'}),hostedHeld);
 p.env[K]='invalid';await assert.rejects(p.run(),hostedHeld);assert.equal(f.reads(),0);assert.equal(f.tx(),0);
});
test('D35 R2: pre-install permit binds actual site and event, receipt only, exact repeat',async()=>{
 const f=fixture(),p=provisionFixture(f);assert.equal((await p.run()).status,'provisional');const before=state(f);
 assert.equal((await p.run()).status,'provisional');assert.deepEqual(state(f),before);assert.equal(f.tx(),1);
 assert.equal(f.maps[J].has(R),false);assert.equal(f.maps[V].size,0);assert.ok(!JSON.stringify(before).includes('PRIVATE-SENTINEL'));
 await assert.rejects(get(f),held);assert.equal(f.maps[V].size,0);
});
test('D35 R2: invalid or expired permit and untrusted site/event denied before storage',async()=>{
 for(const kind of ['expired','site','event','version','production','no-context','denied','long']){
  const f=fixture(),p=provisionFixture(f);
  if(kind==='expired')p.permit.expiresAt=Date.now()-1;
  if(kind==='site')p.r.context.installation.contexts[0].cloudId=other;
  if(kind==='event')p.r.event.id=other;
  if(kind==='version')p.r.context.appVersion='9.9.9';
  if(kind==='production')p.r.context.environmentType='PRODUCTION';
  if(kind==='no-context')delete p.r.context.installation;
  if(kind==='denied')p.allow(false);
  if(kind==='long')p.permit.expiresAt=p.permit.issuedAt+3600001;
  await assert.rejects(p.run(),hostedHeld);assert.equal(f.reads(),0);assert.equal(f.tx(),0);
 }
});
test('D35 R2: one permit claim cannot bind another installation',async()=>{
 const claim={binding:null},a=fixture(),b=fixture(other),x=provisionFixture(a,claim),y=provisionFixture(b,claim);
 Object.assign(y.permit,x.permit);
 assert.equal((await x.run()).status,'provisional');await assert.rejects(y.run(),hostedHeld);assert.equal(b.reads(),0);assert.equal(b.tx(),0);
});
test('D35 R2: historical namespace or concurrent control never overwritten',async()=>{
 for(const kind of ['historic','race']){
  const f=fixture(),p=provisionFixture(f);
  const historical={revision:'0',token:randomUUID(),payload:{historic:true}};
  if(kind==='historic')f.maps[J].set(R,historical);else f.hook(()=>f.maps[J].set(R,historical));
  await assert.rejects(p.run(),hostedHeld);assert.deepEqual(f.maps[J].get(R),historical);assert.equal(f.maps[J].has(B),false);
 }
});
test('D35 R2: post-install signed binding promotes receipt and freezes registry atomically',async()=>{
 const f=fixture(),p=provisionFixture(f);await p.run();const receipt=structuredClone(f.maps[J].get(B));
 const r=p.prepare();r.context.appVersion='1.2.4';const e=JSON.parse(r.env[K]);e.entries[0].version='1.2.4';r.env[K]=JSON.stringify(e);
 assert.equal((await runD35Lifecycle(f.deps,r)).phase,'frozen');
 assert.deepEqual(f.maps[J].get(B).payload.capture,receipt);assert.equal(f.maps[J].get(B).revision,'1');
 assert.equal(f.maps[J].get(R).payload.phase,'frozen');assert.equal(f.maps[V].size,0);
 await assert.rejects(get(f),held);assert.equal((await f.run('open')).phase,'open');assert.equal((await cmd(f,0,add)).review.revision,1);
 assert.equal((await f.run('close')).phase,'closed');assert.deepEqual(f.maps[J].get(B).payload.capture,receipt);
});
test('D35 R2: prepare refuses missing independent receipt approval or different site/artifact',async()=>{
 for(const kind of ['missing','denied','site','artifact']){
  const f=fixture(),p=provisionFixture(f);await p.run();const before=state(f),r=p.prepare();
  if(kind==='missing')delete r.verifyProvisionReceipt;if(kind==='denied')r.verifyProvisionReceipt=async()=>false;
  if(kind==='site')r.context.installation.contexts[0].cloudId=other;
  if(kind==='artifact'){const e=JSON.parse(r.env[K]);e.entries[0].buildDigest='d'.repeat(64);r.env[K]=JSON.stringify(e);}
  assert.equal((await runD35Lifecycle(f.deps,r)).status,'held');assert.deepEqual(state(f),before);
 }
});
test('D35 R2: stale provisional token fences atomic promotion, lost response readback exact',async()=>{
 const f=fixture(),p=provisionFixture(f);await p.run();
 f.hook(()=>{f.maps[J].get(B).token=randomUUID();});
 assert.equal((await runD35Lifecycle(f.deps,p.prepare())).status,'held');assert.equal(f.maps[J].has(R),false);
 const g=fixture(),q=provisionFixture(g);await q.run();g.after(()=>{throw Error('PRIVATE-SENTINEL');});
 assert.equal((await runD35Lifecycle(g.deps,q.prepare())).phase,'frozen');assert.equal(g.maps[J].get(B).revision,'1');
});
test('D35 R2: withdrawal during capture prevents success and no implicit event replay',async()=>{
 const f=fixture(),p=provisionFixture(f);f.after(()=>p.allow(false));await assert.rejects(p.run(),hostedHeld);
 assert.equal(f.maps[J].get(B).payload.kind,'d35-provisional-install');assert.equal(f.maps[J].has(R),false);
 const q=provisionFixture(f);delete q.input.event;await assert.rejects(createD35HostedDispatch(()=>q.authority)(f.deps,q.input),hostedHeld);
 assert.equal(f.tx(),1);
});

// R4 measurement, not a release admission test. Count the existing verifier
// seams; translate to R3B wire calls for a warm observation. No real network.
// Each readEvidence => evidence; observe => observe + confirm (warm);
// confirm => confirm. A cold reservation adds one complete and one platform GET.
test('D35 R4: measure composed authority amplification without network or activation',async()=>{
 const f=fixture(),measurements=[];
 const measure=async(name,phase,op,payload)=>{
  const h=hostedFixture(f,phase,op,payload);
  const calls={evidence:0,observe:0,confirm:0,actor:0,evaluation:0,fresh:0};
  for(const [field,key] of [['readEvidence','evidence'],['authorizeActor','actor'],['verifyEvaluation','evaluation'],['verifyFresh','fresh']]){
   const original=h.authority[field];h.authority[field]=async(...args)=>{calls[key]++;return original(...args);};
  }
  const broker=h.authority.versionBroker;
  h.authority.versionBroker={observe:async(...args)=>{calls.observe++;return broker.observe(...args);},confirm:async(...args)=>{calls.confirm++;return broker.confirm(...args);}};
  const begin=performance.now(),result=await h.run();
  const warmRemote=calls.evidence+2*calls.observe+calls.confirm;
  assert.ok(warmRemote>0);assert.equal(calls.evidence,3*calls.observe);assert.equal(calls.confirm,calls.observe);
  measurements.push({name,...calls,warmRemote,coldExtra:h.apiCalls()?2:0,localMs:Math.round((performance.now()-begin)*100)/100,
   documentedEgressBudget:phase==='evaluate'?100:null,documentedResolverMs:phase==='evaluate'?25000:null,
   warmRemoteExceeds100:warmRemote>100});
  return result;
 };
 await measure('capture','capture');await measure('prepare','prepare');await measure('open','open');
 const created=await measure('create','evaluate','command',{issueKey:'QA-1',command:{...add,expectedRevision:0}});assert.equal(created.review.revision,1);
 const updated=await measure('update','evaluate','command',{issueKey:'QA-1',command:{...add,title:'Requirement 2',expectedRevision:1}});assert.equal(updated.review.revision,2);
 const read=await measure('reload','evaluate','getReview',{issueKey:'QA-1'});assert.equal(read.review.revision,2);
 assert.equal((await measure('list-one','evaluate','listReviews',{projectKey:'QA'})).length,1);
 await measure('observe','observe');assert.equal((await measure('close','close')).phase,'closed');
 console.log('D35_R4_BUDGET='+JSON.stringify(measurements));
 // The benchmark must NOT silently enable production or approve deployment.
 assert.equal(hostedD35Authority(),null);
});

const nativeReleaseKeys=generateKeyPairSync('ed25519'),nativePolicyKeys=generateKeyPairSync('ed25519');
function nativeFixture(f,operation='command',payload={issueKey:'QA-1',command:{...add,expectedRevision:0}}){
 const j=jiraFixture(f,operation,payload);j.r.context.invocationId=randomUUID();
 let now=1000000,bundleReads=0;
 const binding={appId:APP_ID,...JSON.parse(j.r.env[K]).entries[0]};
 const release={schema:1,binding,buildTag:'scopeproof-synthetic-native',evidenceDigest:'c'.repeat(64),issuedAt:new Date(now-1000).toISOString(),expiresAt:new Date(now+600000).toISOString()};
 const policy={schema:1,binding,evidenceDigest:release.evidenceDigest,issuedAt:now-1000,expiresAt:now+600000,actors:[A,U],approvedText:approved,knownIdentifiers:[A,U,DENIED]};
 const seal=(s,k)=>{const statement=JSON.stringify(s);return {statement,signature:sign(null,Buffer.from(statement),k.privateKey).toString('base64url')};};
 let bundle={deployment:seal(release,nativeReleaseKeys),policy:seal(policy,nativePolicyKeys)};
 const options={operation,request:j.r.request,getContext:()=>j.r.context,getEnv:()=>j.r.env,isolated:true,clock:()=>now,
  releasePublicKey:nativeReleaseKeys.publicKey.export({type:'spki',format:'pem'}),policyPublicKey:nativePolicyKeys.publicKey.export({type:'spki',format:'pem'}),
  readBundle:()=>{bundleReads++;return structuredClone(bundle);}};
 return {j,options,run:()=>runD35NativeExperiment(j.deps,options),reads:()=>bundleReads,withdraw:()=>{bundle=null;},advance:n=>{now+=n;},
  changePolicy:changes=>{bundle.policy=seal({...policy,...changes},nativePolicyKeys);},
  corrupt:()=>{bundle.policy.signature='a'.repeat(86);}};
}
const nativeHeld=/D35_NATIVE_EXPERIMENT_HELD/;
test('D35 R5: native signed evaluation preserves original workflow and measures actual adapter calls',async()=>{
 const f=fixture();await opened(f);const measurements=[];
 const run=async(name,operation,payload)=>{
  const h=nativeFixture(f,operation,payload),n=f.reads(),t=f.tx(),start=performance.now(),result=await h.run();
  measurements.push({name,authorityRemote:0,jiraGET:h.j.calls.length,localBundleReads:h.reads(),mockStorageReads:f.reads()-n,transactions:f.tx()-t,localMs:Math.round((performance.now()-start)*100)/100});
  assert.ok(h.j.calls.every(c=>c.options.method==='GET'));return result;
 };
 const cmd1=await run('create','command',{issueKey:'QA-1',command:{...add,expectedRevision:0}});assert.equal(cmd1.review.revision,1);
 const cmd2=await run('update','command',{issueKey:'QA-1',command:{...add,title:'Requirement 2',expectedRevision:1}});assert.equal(cmd2.review.revision,2);
 const reload=await run('reload','getReview',{issueKey:'QA-1'});assert.deepEqual(reload.review,cmd2.review);
 assert.equal((await run('list-one','listReviews',{projectKey:'QA'})).length,1);
 console.log('D35_R5_NATIVE_BUDGET='+JSON.stringify(measurements));
 assert.equal(hostedD35Authority(),null);
});
test('D35 R5: unsigned policy, wrong digest, scope, actor and same keys denied before Jira or storage',async()=>{
 const f=fixture();await opened(f);const n=f.reads(),tx=f.tx();
 for(const kind of ['signature','digest','actor','scope','keys','production','isolated','expired']){
  const h=nativeFixture(f);
  if(kind==='signature')h.corrupt();
  if(kind==='digest')h.changePolicy({evidenceDigest:'d'.repeat(64)});
  if(kind==='actor')h.j.r.request.context.accountId=DENIED;
  if(kind==='scope')h.j.r.context.installationAri.installationId=other;
  if(kind==='keys')h.options.policyPublicKey=h.options.releasePublicKey;
  if(kind==='production')h.j.r.context.environmentType='PRODUCTION';
  if(kind==='isolated')h.options.isolated=false;
  if(kind==='expired')h.advance(600000);
  await assert.rejects(h.run(),nativeHeld);assert.equal(h.j.calls.length,0);
 }assert.equal(f.reads(),n);assert.equal(f.tx(),tx);
});
test('D35 R5: local bundle withdrawal or invocation change during Jira response denies before write',async()=>{
 const f=fixture();await opened(f);const n=f.tx();
 for(const kind of ['withdraw','context','expiry']){
  const h=nativeFixture(f);h.j.afterResponse(()=>{if(kind==='withdraw')h.withdraw();if(kind==='context')h.j.r.context.invocationId=randomUUID();if(kind==='expiry')h.advance(600000);});
  await assert.rejects(h.run(),nativeHeld);assert.equal(f.tx(),n);
 }
});
test('D35 R5: withdrawal after commit returns unknown reload, preserves actual committed review',async()=>{
 const f=fixture();await opened(f);const h=nativeFixture(f);f.after(h.withdraw);
 await assert.rejects(h.run(),/D35_REVIEW_OUTCOME_UNKNOWN_RELOAD/);
 assert.equal(f.maps[V].get('review:1').revision,'1');
});
test('D35 R5: terminal control fences prepared native command and preserves history',async()=>{
 const f=fixture();await opened(f);await nativeFixture(f).run();
 const h=nativeFixture(f,'command',{issueKey:'QA-1',command:{...add,title:'Requirement 2',expectedRevision:1}});
 f.hook(async()=>{assert.equal((await f.run('close')).phase,'closed');});
 await assert.rejects(h.run(),/D35_NATIVE_EXPERIMENT_HELD|D35_REVIEW_OUTCOME_UNKNOWN_RELOAD/);
 assert.equal(f.maps[V].get('review:1').revision,'1');assert.equal(f.maps[J].get(R).payload.phase,'closed');
});
test('D35 R5: experiment not wired into real entrypoints, manifest or default authority',()=>{
 for(const p of ['src/index.js','src/privacy/forge-installation.js','src/privacy/forge-audit.js','src/privacy/d35-hosted-dispatch.js','manifest.yml'])
  assert.doesNotMatch(readFileSync(new URL('../'+p,import.meta.url),'utf8'),/d35-native-experiment|runD35NativeExperiment/);
 assert.equal(hostedD35Authority(),null);
});

function optimizedFixture(f,operation,payload){
 const h=nativeFixture(f,operation,payload);h.options.optimize=true;return h;
}
test('D35 R5B: optimized single issue preserves full workflow and measures budgets',async()=>{
 const f=fixture();await opened(f);const metrics=[];
 const run=async(name,operation,payload)=>{
  const h=optimizedFixture(f,operation,payload),before=f.reads(),tx=f.tx(),start=performance.now(),result=await h.run();
  const m={name,authorityRemote:0,jiraGET:h.j.calls.length,mockStorageReads:f.reads()-before,localBundleReads:h.reads(),transactions:f.tx()-tx,localMs:Math.round((performance.now()-start)*100)/100};
  metrics.push(m);if(operation==='command'){assert.ok(m.jiraGET<=9);assert.ok(m.mockStorageReads<=35);assert.equal(m.transactions,1);}
  return result;
 };
 const command=async(c,rev)=>run(c.type,'command',{issueKey:'QA-1',command:{...c,expectedRevision:rev}});
 for(let i=1;i<=3;i++)await command({...add,title:'Requirement '+i},i-1);
 for(let i=1;i<=3;i++)await command({type:'addEvidence',requirementId:'RQ-0'+i,title:'Passing evidence',result:'passed',url:''},i+2);
 const first=await command({type:'approve',note:'Explicit approval'},6);assert.equal(first.review.revision,7);
 const changed=await command({type:'publishVersion',requirementId:'RQ-01',title:'Updated requirement'},7);assert.equal(changed.review.revision,8);
 const restored=await command({type:'addEvidence',requirementId:'RQ-01',title:'Replacement evidence',result:'passed',url:''},8);assert.equal(restored.review.revision,9);
 const final=await command({type:'approve',note:'Explicit reapproval'},9);
 const read=await run('reload','getReview',{issueKey:'QA-1'});assert.deepEqual(read.review,final.review);
 assert.equal((await run('list-one','listReviews',{projectKey:'QA'})).length,1);
 console.log('D35_R5B_BUDGET='+JSON.stringify(metrics));
 assert.equal(hostedD35Authority(),null);
});
test('D35 R5B: fresh commit permission denial preserves original record and never transacts',async()=>{
 const f=fixture();await opened(f);await optimizedFixture(f).run();const n=f.tx(),h=optimizedFixture(f,'command',{issueKey:'QA-1',command:{...add,title:'Requirement 2',expectedRevision:1}});
 h.j.afterResponse(()=>{if(h.j.calls.length===3)h.j.edit(false);});
 await assert.rejects(h.run(),/D35_NATIVE_EXPERIMENT_HELD|D35_REVIEW_OUTCOME_UNKNOWN_RELOAD/);
 assert.equal(f.tx(),n);assert.equal(f.maps[V].get('review:1').revision,'1');
});
test('D35 R5B: concurrent receipt, control, row and competing job changes fence original snapshot',async()=>{
 for(const kind of ['receipt','control','row','job']){
  const f=fixture();await opened(f);await optimizedFixture(f).run();
  const h=optimizedFixture(f,'command',{issueKey:'QA-1',command:{...add,title:'Requirement 2',expectedRevision:1}});
  f.hook(async()=>{if(kind==='receipt')f.maps[J].get(B).token=randomUUID();if(kind==='control')await f.run('close');
   if(kind==='row')f.maps[V].get('review:1').token=randomUUID();if(kind==='job')f.maps[J].set('catalog-qa:v1:control',{revision:'0',token:randomUUID(),payload:{historical:true}});});
  await assert.rejects(h.run(),/D35_NATIVE_EXPERIMENT_HELD|D35_REVIEW_OUTCOME_UNKNOWN_RELOAD/);
  assert.equal(f.maps[V].get('review:1').revision,'1');
 }
});
test('D35 R5B: post-commit permission withdrawal or close returns unknown and retains commit',async()=>{
 for(const kind of ['edit','close','policy']){
  const f=fixture();await opened(f);const h=optimizedFixture(f);
  f.after(async()=>{if(kind==='edit')h.j.edit(false);if(kind==='close')await f.run('close');if(kind==='policy')h.withdraw();});
  await assert.rejects(h.run(),/D35_REVIEW_OUTCOME_UNKNOWN_RELOAD/);
  assert.equal(f.maps[V].get('review:1').revision,'1');
 }
});
test('D35 R5B: lost response recovers exact receipt once without retry',async()=>{
 const f=fixture();await opened(f);const n=f.tx();f.after(()=>{throw Error('PRIVATE-SENTINEL');});
 const r=await optimizedFixture(f).run();assert.equal(r.review.revision,1);assert.equal(f.tx(),n+1);
});
test('D35 R5B: denied read and late control closure withhold result, no review writes',async()=>{
 const f=fixture();await opened(f);await optimizedFixture(f).run();const n=f.tx();
 const h=optimizedFixture(f,'getReview',{issueKey:'QA-1'});h.j.browse(false);
 await assert.rejects(h.run(),nativeHeld);assert.equal(f.tx(),n);
 const q=optimizedFixture(f,'getReview',{issueKey:'QA-1'});
 q.j.afterResponse(async()=>{if(q.j.calls.length===4)await f.run('close');});
 await assert.rejects(q.run(),nativeHeld);assert.equal(f.maps[V].get('review:1').revision,'1');
});
test('D35 R5B: unoptimized baseline and hosted provider unchanged',()=>{
 assert.equal(hostedD35Authority(),null);
 for(const p of ['src/index.js','src/privacy/forge-installation.js','src/privacy/forge-audit.js','src/privacy/d35-hosted-dispatch.js','manifest.yml'])
  assert.doesNotMatch(readFileSync(new URL('../'+p,import.meta.url),'utf8'),/NATIVE_R5B|d35-native-experiment/);
});

import {createD35PreparedQaProvider,createD35PreparedQaDispatch,QA_SETTING_KEYS} from '../src/privacy/d35-native-qa-provider.js';
import {nativeQaAdmin,parseNativeQaAdminPayload} from '../src/app/native-qa-admin-client.mjs';
import {createCompetitionQaEntrypoints} from '../src/privacy/competition-qa-core.js';
function r6(f,observedVersion='1.2.3',qa){
 const keys=qa?.keys??['release','ordinary','close'].map(()=>generateKeyPairSync('ed25519')),now=1000000;
 const environmentId=qa?.environmentId??E,cloudId=qa?.cloudId??SITE;
 const config={sites:qa?.sites??[cloudId],actors:[A,U],knownIdentifiers:[A,U,DENIED],approvedText:approved,...(qa?{environmentType:'DEVELOPMENT',environmentId,excludedEnvironmentIds:qa.excluded}: {})};
 const seal=(v,i,d)=>{const statement=JSON.stringify(v);return {statement,signature:sign(null,Buffer.from(d+'\n'+statement),keys[i].privateKey).toString('base64url')};};
 const permit={schema:2,appId:APP_ID,environmentId,cloudId,commit:'a'.repeat(40),buildDigest:'b'.repeat(64),configDigest:createHash('sha256').update(JSON.stringify(config)).digest('hex'),approvalRef:'D35-SYNTHETIC-001',nonce:randomUUID(),issuedAt:now-1,expiresAt:now+600000};
 const provider={isolated:true,clock:()=>now,readConfig:()=>structuredClone(config),readPermit:()=>seal(permit,0,'scopeproof-native-capture-v2')};
 for(const [i,n] of ['release','ordinary','close'].entries())provider[n+'PublicKey']=keys[i].publicKey.export({type:'spki',format:'pem'});
 const env={SCOPEPROOF_ACTOR_MODE:'named',SCOPEPROOF_BOOTSTRAP_MODE:'disabled',SCOPEPROOF_PRIVACY_MODE:'disabled',SCOPEPROOF_PRIVACY_WRITE_MODE:'frozen',[NATIVE_SELECTOR]:qa?'isolated-qa-v1':'isolated-v1'};
 const site=c=>{c.invocationId=randomUUID();if(qa){c.environmentType='DEVELOPMENT';c.environmentAri={environmentId,toString:()=> 'ari:cloud:ecosystem::environment/'+APP_ID+'/'+environmentId};}c.installation={ari:c.installationAri,contexts:[{resourceOwner:'jira',cloudId,toString:()=> 'ari:cloud:jira::site/'+cloudId}]};return c;};
 const settings=qa?.prepared?(qa.settings??{D35_QA_CONFIG:JSON.stringify(config),D35_QA_RELEASE_PUBLIC:provider.releasePublicKey,D35_QA_ORDINARY_PUBLIC:provider.ordinaryPublicKey,D35_QA_CLOSE_PUBLIC:provider.closePublicKey,
  D35_QA_CAPTURE_A:JSON.stringify(seal({...permit,cloudId:config.sites[0]},0,'scopeproof-native-capture-v2')),
  D35_QA_CAPTURE_B:JSON.stringify(seal({...permit,cloudId:config.sites[1],nonce:randomUUID()},0,'scopeproof-native-capture-v2'))}):null;
 const dispatch=qa?.competition?async(deps,args)=>{
  const q=createCompetitionQaEntrypoints({deps,getContext:args.getContext,getEnv:()=>({...env,...settings}),clock:()=>now});
  return args.entry==='installation'?q.installation(args.event):q.resolve(args.operation,args.request);
 }:qa?.prepared?createD35PreparedQaDispatch({isolated:true,readSettings:()=>structuredClone(settings),clock:()=>now}):createD35HostedDispatch(async()=>({native:provider}));
 const capture=(mutate=()=>{})=>{const r=f.request('capture',{version:observedVersion});site(r.context);r.event.app.version=r.context.appVersion;r.event.environment.id=environmentId;mutate(r);return dispatch(f.deps,{entry:'installation',event:r.event,getContext:()=>r.context,getEnv:()=>env});};
 const call=(operation,payload,admin=true,actor=A)=>{
  const j=jiraFixture(f,operation,payload);j.r.request.context.accountId=actor;j.r.context.appVersion=observedVersion;site(j.r.context);
  j.transform((path,body)=>path.includes('permissions=ADMINISTER')?{body:{permissions:{ADMINISTER:{havePermission:admin}}}}:null);
  return {j,run:()=>dispatch(j.deps,{entry:'resolver',operation,request:j.r.request,getContext:()=>j.r.context,getEnv:()=>env})};
 };
 const envelope=(kind,changes={})=>{
  const r=f.request('evaluate',{version:observedVersion,environmentId}),scope=JSON.parse(r.env[K]).entries[0];
  const s={schema:1,kind,scope,cloudId,configDigest:createHash('sha256').update(JSON.stringify(config)).digest('hex'),evidenceDigest:'c'.repeat(64),
   receiptToken:kind==='close'?null:f.maps[J].get(B)?.token??null,policyToken:kind==='close'?null:f.maps[J].get(NATIVE_POLICY_KEY)?.token??null,controlToken:f.maps[J].get(R)?.token??null,issuedAt:now-1,expiresAt:now+600000,...changes};
  return kind==='close'?{close:seal(s,2,'scopeproof-native-close-v1')}:{release:seal(s,0,'scopeproof-native-release-v1'),ordinary:seal(s,1,'scopeproof-native-policy-v1')};
 };
 const admin=(kind,changes,allowed=true)=>call('nativeAdmin',{action:kind,envelopes:envelope(kind,changes)},allowed).run();
 return {capture,admin,call,envelope,provider,env,settings,config:structuredClone(config),keys,permit:structuredClone(permit),sealPermit:(s,domain='scopeproof-native-capture-v2',i=0)=>seal(s,i,domain)};
}
const r6Held=/D35_STAGING_ACTIVATION_HELD|D35_REVIEW_OUTCOME_UNKNOWN_RELOAD/;
test('D35 R6: full native lifecycle with independent signatures and preserved review',async()=>{
 const f=fixture(),h=r6(f);assert.equal((await h.capture()).phase,'captured');assert.equal(f.maps[V].size,0);
 await assert.rejects(h.call('command',{issueKey:'QA-1',command:{...add,expectedRevision:0}}).run(),r6Held);
 assert.equal((await h.admin('prepare')).phase,'frozen');
 assert.equal((await h.admin('open')).phase,'open');
 const c=await h.call('command',{issueKey:'QA-1',command:{...add,expectedRevision:0}}).run();assert.equal(c.review.revision,1);
 assert.deepEqual((await h.call('getReview',{issueKey:'QA-1'}).run()).review,c.review);
 assert.equal((await h.call('listReviews',{projectKey:'QA'}).run()).length,1);
 assert.equal((await h.admin('close')).phase,'closed');
 await assert.rejects(h.call('command',{issueKey:'QA-1',command:{...add,expectedRevision:1}}).run(),r6Held);
 assert.equal(f.maps[V].get('review:1').revision,'1');
});
test('D35 R6: denied admin, wrong site, receipt and signature never prepare',async()=>{
 const f=fixture(),h=r6(f);await h.capture();const n=f.tx();
 await assert.rejects(h.admin('prepare',{},false),r6Held);
 await assert.rejects(h.admin('prepare',{cloudId:other}),r6Held);
 await assert.rejects(h.admin('prepare',{receiptToken:randomUUID()}),r6Held);
 const e=h.envelope('prepare');e.ordinary.signature='a'.repeat(86);
 await assert.rejects(h.call('nativeAdmin',{action:'prepare',envelopes:e}).run(),r6Held);assert.equal(f.tx(),n);
});
test('D35 R6: same logical issue in separate installation, foreign policy rejected',async()=>{
 const a=fixture(),b=fixture(other),x=r6(a),y=r6(b);
 for(const h of [x,y]){await h.capture();await h.admin('prepare');await h.admin('open');}
 await x.call('command',{issueKey:'QA-1',command:{...add,expectedRevision:0}}).run();
 assert.equal(b.maps[V].size,0);
 b.maps[J].set(NATIVE_POLICY_KEY,structuredClone(a.maps[J].get(NATIVE_POLICY_KEY)));
 await assert.rejects(y.call('getReview',{issueKey:'QA-1'}).run(),r6Held);
});
test('D35 R6: policy token race fences write and independent close survives missing ordinary policy',async()=>{
 const f=fixture(),h=r6(f);await h.capture();await h.admin('prepare');await h.admin('open');
 f.hook(()=>{f.maps[J].get(NATIVE_POLICY_KEY).token=randomUUID();});
 await assert.rejects(h.call('command',{issueKey:'QA-1',command:{...add,expectedRevision:0}}).run(),r6Held);assert.equal(f.maps[V].size,0);
 f.maps[J].delete(NATIVE_POLICY_KEY);assert.equal((await h.admin('close')).phase,'closed');
});
test('D35 R6: prior namespaces held and default hosted provider cannot activate',async()=>{
 const f=fixture(),h=r6(f);f.maps.kvs.set('historical',{original:true});await assert.rejects(h.capture(),r6Held);assert.equal(f.tx(),0);
 assert.equal(hostedD35Authority(),null);assert.equal(d35StagingSelected(h.env),true);
});

test('D35 R6: competing signed prepare and open operations admit one winner each',async()=>{
 const f=fixture(),h=r6(f);await h.capture();
 for(const kind of ['prepare','open']){
  const e=h.envelope(kind),runs=await Promise.allSettled([h.call('nativeAdmin',{action:kind,envelopes:e}).run(),h.call('nativeAdmin',{action:kind,envelopes:e}).run()]);
  assert.equal(runs.filter(r=>r.status==='fulfilled').length,1);
 }assert.equal(f.maps[J].get(R).payload.phase,'open');assert.equal(f.maps[V].size,0);
});
test('D35 R6: selective revalidation and explicit reapproval through signed dispatcher',async()=>{
 const f=fixture(),h=r6(f);await h.capture();await h.admin('prepare');await h.admin('open');
 const steps=[...Array.from({length:3},(_,i)=>({...add,title:'Requirement '+(i+1)})),
 ...Array.from({length:3},(_,i)=>({type:'addEvidence',requirementId:'RQ-0'+(i+1),title:'Passing evidence',result:'passed',url:''})),
 {type:'approve',note:'Explicit approval'},{type:'publishVersion',requirementId:'RQ-01',title:'Updated requirement'},
 {type:'addEvidence',requirementId:'RQ-01',title:'Replacement evidence',result:'passed',url:''},{type:'approve',note:'Explicit reapproval'}];
 const metrics=[];
 for(let i=0;i<steps.length;i++){
  const q=h.call('command',{issueKey:'QA-1',command:{...steps[i],expectedRevision:i}},true,i%2?U:A),reads=f.reads(),tx=f.tx(),start=performance.now();
  const out=await q.run();assert.equal(out.review.revision,i+1);
  metrics.push({step:i+1,jiraGET:q.j.calls.length,mockStorageReads:f.reads()-reads,transactions:f.tx()-tx,localMs:Math.round((performance.now()-start)*100)/100});
  if(i===6){assert.equal(out.derived.covered,3);assert.equal(out.derived.status,'approved');}
  if(i===7){assert.equal(out.derived.covered,2);assert.equal(out.derived.status,'revalidation');assert.equal(planRevalidation(out.review).minimumActions,2);}
  if(i===8){assert.equal(out.derived.covered,3);assert.equal(out.derived.status,'revalidation');}
  if(i===9){assert.equal(out.derived.status,'approved');}
 }
 assert.ok(metrics.every(m=>m.jiraGET===9&&m.transactions===1));
 console.log('D35_R6_BUDGET='+JSON.stringify(metrics));
});
test('D35 R6: independent close fences prepared write',async()=>{
 const f=fixture(),h=r6(f);await h.capture();await h.admin('prepare');await h.admin('open');
 f.hook(async()=>{assert.equal((await h.admin('close')).phase,'closed');});
 await assert.rejects(h.call('command',{issueKey:'QA-1',command:{...add,expectedRevision:0}}).run(),r6Held);
 assert.equal(f.maps[V].size,0);assert.equal(f.maps[J].get(R).payload.phase,'closed');
});
test('D35 R6: lost response recovered by exact receipt without duplicate transaction',async()=>{
 const f=fixture(),h=r6(f);
 for(const action of [()=>h.capture(),()=>h.admin('prepare'),()=>h.admin('open'),()=>h.call('command',{issueKey:'QA-1',command:{...add,expectedRevision:0}}).run()]){
  const n=f.tx();f.after(()=>{throw Error('PRIVATE-SENTINEL');});await action();assert.equal(f.tx(),n+1);
 }assert.equal(f.maps[V].get('review:1').revision,'1');
});
test('D35 R6: denied actor, altered version and expired grant withhold review',async()=>{
 const f=fixture(),h=r6(f);await h.capture();await h.admin('prepare');await h.admin('open');
 const n=f.tx(),p={issueKey:'QA-1',command:{...add,expectedRevision:0}};
 await assert.rejects(h.call('command',p,true,DENIED).run(),r6Held);
 const q=h.call('command',p);q.j.r.context.appVersion='1.2.4';await assert.rejects(q.run(),r6Held);
 h.provider.clock=()=>2000000;await assert.rejects(h.call('command',p).run(),r6Held);assert.equal(f.tx(),n);
});

test('D35 R65B1: version-free signed capture records actual version and is inert until exact dual approval',async()=>{
 for(const v of ['1.2.3','7.8.91']){
  const f=fixture(),h=r6(f,v);assert.equal(Object.hasOwn(h.permit,'version'),false);
  assert.equal((await h.capture()).phase,'captured');const r=f.maps[J].get(B);
  assert.equal(r.payload.schema,2);assert.equal(r.payload.kind,'native-install-event-v2');assert.equal(r.payload.version,v);
  assert.equal(r.payload.configDigest,h.permit.configDigest);assert.equal(r.payload.approvalRef,h.permit.approvalRef);
  assert.equal(f.maps[J].size,1);assert.equal(f.maps[V].size,0);assert.equal(f.tx(),1);
  const original=state(f);assert.equal((await h.capture()).phase,'captured');assert.deepEqual(state(f),original);assert.equal(f.tx(),1);
  for(const operation of ['getReview','command','listReviews'])await assert.rejects(h.call(operation,operation==='listReviews'?{projectKey:'QA'}:operation==='command'?{issueKey:'QA-1',command:{...add,expectedRevision:0}}:{issueKey:'QA-1'}).run(),r6Held);
  await assert.rejects(h.admin('open'),r6Held);assert.deepEqual(state(f),original);
  assert.equal((await h.admin('prepare')).phase,'frozen');assert.equal((await h.admin('open')).phase,'open');
  assert.equal((await h.call('command',{issueKey:'QA-1',command:{...add,expectedRevision:0}}).run()).review.revision,1);
 }
});
test('D35 R65B1: capture rejects old domain/schema, version fields, wrong binding, config and time before storage',async()=>{
 const f=fixture(),h=r6(f);
 for(const [changes,domain,i] of [
  [{},'scopeproof-native-capture-v1',0],[{schema:1},undefined,0],[{version:'1.2.3'},undefined,0],
  [{appId:other},undefined,0],[{environmentId:other},undefined,0],[{cloudId:other},undefined,0],
  [{configDigest:'c'.repeat(64)},undefined,0],[{commit:'bad'},undefined,0],[{buildDigest:'bad'},undefined,0],
  [{approvalRef:'bad'},undefined,0],[{nonce:'bad'},undefined,0],[{expiresAt:1000000},undefined,0],
  [{issuedAt:1000001},undefined,0],[{expiresAt:5000000},undefined,0],[{},undefined,1]
 ]){
  const signed=h.sealPermit({...h.permit,...changes},domain,i);h.provider.readPermit=()=>structuredClone(signed);
  await assert.rejects(h.capture(),r6Held);
 }assert.equal(f.reads(),0);assert.equal(f.tx(),0);
});
test('D35 R65B1: authentic event and trusted observed version must agree before any read',async()=>{
 const f=fixture(),h=r6(f);
 for(const mutate of [r=>{r.event.app.version='7.8.9';},r=>{delete r.event.app.version;},
 r=>{r.context.appVersion='01.2.3';r.event.app.version=r.context.appVersion;},
 r=>{r.event.id=other;},r=>{r.event.environment.id=other;},r=>{r.event.app.id=other;}]){
  await assert.rejects(h.capture(mutate),r6Held);
 }assert.equal(f.reads(),0);assert.equal(f.tx(),0);
});
test('D35 R65B1: signed post-install preparation binds observed version, artifact, approval and receipt',async()=>{
 const f=fixture(),h=r6(f,'7.8.9');await h.capture();const original=state(f),n=f.tx();
 const scope=JSON.parse(h.envelope('prepare').release.statement).scope;
 for(const changes of [{scope:{...scope,version:'1.2.3'}},{scope:{...scope,installationId:other}},
 {scope:{...scope,commit:'d'.repeat(40)}},{scope:{...scope,buildDigest:'d'.repeat(64)}},
 {scope:{...scope,approvalRef:'D35-OTHER'}},{receiptToken:randomUUID()},{configDigest:'d'.repeat(64)}]){
  await assert.rejects(h.admin('prepare',changes),r6Held);
 }assert.equal(f.tx(),n);assert.deepEqual(state(f),original);
 assert.equal((await h.admin('prepare')).phase,'frozen');
});
test('D35 R65B1: prior receipt is never migrated or overwritten; different actual version cannot recapture',async()=>{
 const f=fixture(),h=r6(f);await h.capture();const n=f.tx(),original=state(f);
 await assert.rejects(h.capture(r=>{r.context.appVersion='1.2.4';r.event.app.version='1.2.4';}),r6Held);
 assert.deepEqual(state(f),original);
 const r=f.maps[J].get(B);r.payload.schema=1;r.payload.kind='native-install-event';delete r.payload.approvalRef;
 const old=state(f);await assert.rejects(h.capture(),r6Held);await assert.rejects(h.admin('prepare'),r6Held);
 assert.deepEqual(state(f),old);assert.equal(f.tx(),n);
});
test('D35 R65B1: withdrawn capture signature after commit cannot report success or authorize review',async()=>{
 const f=fixture(),h=r6(f);f.after(()=>{h.provider.readPermit=()=>null;});
 await assert.rejects(h.capture(),r6Held);assert.equal(f.tx(),1);assert.equal(f.maps[J].size,1);
 assert.equal(f.maps[J].get(B).payload.kind,'native-install-event-v2');
 await assert.rejects(h.call('getReview',{issueKey:'QA-1'}).run(),r6Held);assert.equal(f.maps[V].size,0);
});

const QA_ENV='44444444-4444-4444-8444-444444444444';
const QA_OLD=['55555555-5555-4555-8555-555555555555','66666666-6666-4666-8666-666666666666','77777777-7777-4777-8777-777777777777'];
const QA_SITE_B='88888888-8888-4888-8888-888888888888';
const qaOpts={environmentId:QA_ENV,excluded:QA_OLD};
const moveEnv=(c,id,type='DEVELOPMENT')=>{c.environmentType=type;c.environmentAri={environmentId:id,toString:()=> 'ari:cloud:ecosystem::environment/'+APP_ID+'/'+id};};
test('D35 R65D1: native QA full capture, signed phases, persistent selective recovery and terminal close',async()=>{
 const f=fixture(),h=r6(f,'7.8.9',qaOpts);
 assert.equal((await h.capture()).phase,'captured');assert.equal(f.maps[J].get(B).payload.environmentId,QA_ENV);
 assert.equal(f.maps[J].size,1);assert.equal(f.maps[V].size,0);
 assert.equal((await h.admin('prepare')).phase,'frozen');assert.equal((await h.admin('open')).phase,'open');
 const steps=[...Array.from({length:3},(_,i)=>({...add,title:'Requirement '+(i+1)})),
 ...Array.from({length:3},(_,i)=>({type:'addEvidence',requirementId:'RQ-0'+(i+1),title:'Passing evidence',result:'passed',url:''})),
 {type:'approve',note:'Explicit approval'},{type:'publishVersion',requirementId:'RQ-01',title:'Updated requirement'},
 {type:'addEvidence',requirementId:'RQ-01',title:'Replacement evidence',result:'passed',url:''},{type:'approve',note:'Explicit reapproval'}];
 let last;
 for(let i=0;i<steps.length;i++){const q=h.call('command',{issueKey:'QA-1',command:{...steps[i],expectedRevision:i}},true,i%2?U:A);last=await q.run();
  assert.equal(last.review.revision,i+1);assert.equal(q.j.calls.length,9);
  if(i===6){assert.equal(last.derived.covered,3);assert.equal(last.derived.status,'approved');}
  if(i===7){assert.equal(last.derived.covered,2);assert.equal(planRevalidation(last.review).minimumActions,2);}
  if(i===8)assert.equal(last.derived.status,'revalidation');if(i===9)assert.equal(last.derived.status,'approved');
 }
 assert.deepEqual((await h.call('getReview',{issueKey:'QA-1'}).run()).review,last.review);
 assert.equal((await h.call('listReviews',{projectKey:'QA'}).run()).length,1);
 const before=structuredClone(f.maps[V].get('review:1'));assert.equal((await h.admin('close')).phase,'closed');
 await assert.rejects(h.call('getReview',{issueKey:'QA-1'}).run(),r6Held);assert.deepEqual(f.maps[V].get('review:1'),before);
});
test('D35 R65D1: excluded environments, production, staging, wrong ARI and site held before Jira or storage',async()=>{
 const f=fixture(),h=r6(f,'1.2.3',qaOpts);
 for(const mutate of [...QA_OLD.map(id=>r=>{moveEnv(r.context,id);r.event.environment.id=id;}),
 r=>{moveEnv(r.context,QA_ENV,'PRODUCTION');},r=>{moveEnv(r.context,QA_ENV,'STAGING');},
 r=>{r.context.environmentAri.toString=()=>other;},r=>{r.context.installation.contexts[0].cloudId=QA_SITE_B;}])await assert.rejects(h.capture(mutate),r6Held);
 for(const id of [...QA_OLD,other]){const q=h.call('nativeAdmin',{action:'status'});moveEnv(q.j.r.context,id);await assert.rejects(q.run(),r6Held);assert.equal(q.j.calls.length,0);}
 assert.equal(f.reads(),0);assert.equal(f.tx(),0);
});
test('D35 R65D1: config must pin exact environment and exclusions; conflicting selectors and mode fail closed',async()=>{
 const f=fixture(),h=r6(f,'1.2.3',qaOpts);
 for(const c of [{...h.config,excludedEnvironmentIds:[]},{...h.config,excludedEnvironmentIds:[...QA_OLD,QA_ENV]},{...h.config,excludedEnvironmentIds:[QA_OLD[0],QA_OLD[0],QA_OLD[1]]},{...h.config,environmentType:'STAGING'},{...h.config,environmentId:other},{...h.config,excludedEnvironmentIds:[...QA_OLD,other]}]){
  h.provider.readConfig=()=>structuredClone(c);await assert.rejects(h.capture(),r6Held);
 }h.provider.readConfig=()=>structuredClone(h.config);
 h.env[K]='{}';await assert.rejects(h.capture(),r6Held);delete h.env[K];
 h.env[NATIVE_SELECTOR]='isolated-v1';await assert.rejects(h.capture(),r6Held);
 assert.equal(f.reads(),0);assert.equal(f.tx(),0);
});
test('D35 R65D1: old E1 cannot admit development or forged capability and real capability cannot cross invocation',async()=>{
 const f=fixture(),h=r6(f,'1.2.3',qaOpts),q=h.call('getReview',{issueKey:'QA-1'}),context=q.j.r.context;
 const scope=JSON.parse(h.envelope('prepare').release.statement).scope,env={...h.env};delete env[NATIVE_SELECTOR];env[K]=JSON.stringify({schema:1,entries:[scope]});
 let verifies=0;const a={context,env,operation:'getReview',verifyDeployment:async()=>{verifies++;return true;}};
 await assert.rejects(admitD35Staging(a));await assert.rejects(admitD35Staging({...a,nativeQa:{environmentId:QA_ENV}}));assert.equal(verifies,0);
 const cap=createNativeQaCapability(context,h.config);assert.equal((await admitD35Staging({...a,nativeQa:cap})).environmentType,'DEVELOPMENT');
 context.invocationId=randomUUID();await assert.rejects(admitD35Staging({...a,nativeQa:cap}));assert.equal(verifies,1);
});
test('D35 R65D1: two separate synthetic sites with same logical issue and shared anchors cannot exchange receipts or policy',async()=>{
 const a=fixture(),b=fixture(other),sites=[SITE,QA_SITE_B],x=r6(a,'1.2.3',{...qaOpts,sites}),y=r6(b,'1.2.3',{...qaOpts,sites,cloudId:QA_SITE_B,keys:x.keys});
 for(const h of [x,y]){await h.capture();await h.admin('prepare');await h.admin('open');}
 await x.call('command',{issueKey:'QA-1',command:{...add,expectedRevision:0}}).run();assert.equal(b.maps[V].size,0);
 const p=b.maps[J].get(NATIVE_POLICY_KEY);b.maps[J].set(NATIVE_POLICY_KEY,structuredClone(a.maps[J].get(NATIVE_POLICY_KEY)));
 await assert.rejects(y.call('getReview',{issueKey:'QA-1'}).run(),r6Held);b.maps[J].set(NATIVE_POLICY_KEY,p);
 const r=b.maps[J].get(B);b.maps[J].set(B,structuredClone(a.maps[J].get(B)));
 await assert.rejects(y.call('getReview',{issueKey:'QA-1'}).run(),r6Held);b.maps[J].set(B,r);
 assert.equal((await y.call('command',{issueKey:'QA-1',command:{...add,expectedRevision:0}}).run()).review.revision,1);
 assert.equal(a.maps[V].get('review:1').revision,'1');
});
test('D35 R65D1: context/selector/config withdrawal during Jira response fences QA write',async()=>{
 for(const change of ['context','selector','config']){
  const f=fixture(),h=r6(f,'1.2.3',qaOpts);await h.capture();await h.admin('prepare');await h.admin('open');const n=f.tx();
  const q=h.call('command',{issueKey:'QA-1',command:{...add,expectedRevision:0}});
  q.j.transform(()=>{if(change==='context')moveEnv(q.j.r.context,QA_OLD[0]);else if(change==='selector')h.env[NATIVE_SELECTOR]='isolated-v1';else h.provider.readConfig=()=>({...h.config,excludedEnvironmentIds:[...QA_OLD,other]});return null;});
  await assert.rejects(q.run(),r6Held);assert.equal(f.tx(),n);assert.equal(f.maps[V].size,0);
 }
});
test('D35 R65D1: independent QA close fences pending write even without ordinary policy; historical storage held',async()=>{
 const f=fixture(),h=r6(f,'1.2.3',qaOpts);f.maps.kvs.set('historical',{original:true});await assert.rejects(h.capture(),r6Held);assert.equal(f.tx(),0);
 assert.deepEqual(f.maps.kvs.get('historical'),{original:true});
 const g=fixture(),k=r6(g,'1.2.3',qaOpts);await k.capture();await k.admin('prepare');await k.admin('open');
 g.hook(async()=>{g.maps[J].delete(NATIVE_POLICY_KEY);assert.equal((await k.admin('close')).phase,'closed');});
 await assert.rejects(k.call('command',{issueKey:'QA-1',command:{...add,expectedRevision:0}}).run(),r6Held);
 assert.equal(g.maps[V].size,0);assert.equal(g.maps[J].get(R).payload.phase,'closed');
});

const preparedOpts={...qaOpts,sites:[SITE,QA_SITE_B],prepared:true};
test('D35 R65B2: prepared settings provider selects two site permits and completes signed workflow through admin transport',async()=>{
 const a=fixture(),b=fixture(other),x=r6(a,'1.2.3',preparedOpts),y=r6(b,'1.2.3',{...preparedOpts,cloudId:QA_SITE_B,keys:x.keys,settings:x.settings});
 for(const h of [x,y]){
  assert.equal((await h.capture()).phase,'captured');
  const invoke=(op,payload)=>h.call(op,payload).run();
  const status=()=>nativeQaAdmin(invoke,{action:'status'});
  assert.equal((await status()).phase,'captured');
  for(const [action,phase] of [['prepare','frozen'],['open','open']]){
   const q=parseNativeQaAdminPayload(JSON.stringify({action,envelopes:h.envelope(action)}));
   assert.equal((await nativeQaAdmin(invoke,q)).phase,phase);assert.equal((await status()).phase,phase);
  }
 }
 assert.notEqual(a.maps[J].get(B).payload.capture.payload.permitDigest,b.maps[J].get(B).payload.capture.payload.permitDigest);
 assert.equal((await x.call('command',{issueKey:'QA-1',command:{...add,expectedRevision:0}}).run()).review.revision,1);
 assert.equal(b.maps[V].size,0);
 assert.equal((await nativeQaAdmin((op,p)=>x.call(op,p).run(),{action:'close',envelopes:x.envelope('close')})).phase,'closed');
 await assert.rejects(x.call('getReview',{issueKey:'QA-1'}).run(),r6Held);
 assert.equal(a.maps[V].get('review:1').revision,'1');
});
test('D35 R65B2: missing, oversized, noncanonical, private or repeated anchor settings deny before I/O',async()=>{
 const f=fixture(),h=r6(f,'1.2.3',preparedOpts),original=structuredClone(h.settings);
 for(const change of [s=>delete s.D35_QA_CONFIG,s=>s.EXTRA='bad',s=>s.D35_QA_CONFIG=' '+s.D35_QA_CONFIG,
 s=>s.D35_QA_CONFIG='x'.repeat(3073),s=>s.D35_QA_RELEASE_PUBLIC=h.keys[0].privateKey.export({type:'pkcs8',format:'pem'}),
 s=>s.D35_QA_CLOSE_PUBLIC=s.D35_QA_RELEASE_PUBLIC,s=>s.D35_QA_CAPTURE_B=s.D35_QA_CAPTURE_A,
 s=>s.D35_QA_CAPTURE_A=JSON.stringify({...JSON.parse(s.D35_QA_CAPTURE_A),signature:'a'.repeat(86)})]){
  Object.assign(h.settings,original);delete h.settings.EXTRA;change(h.settings);await assert.rejects(h.capture(),r6Held);
 }
 assert.equal(f.reads(),0);assert.equal(f.tx(),0);
});
test('D35 R65B2: signed permits must share artifact and bind exact site, config, environment and distinct nonce',async()=>{
 const f=fixture(),h=r6(f,'1.2.3',preparedOpts),old=h.settings.D35_QA_CAPTURE_B;
 const a=JSON.parse(JSON.parse(h.settings.D35_QA_CAPTURE_A).statement),b=JSON.parse(JSON.parse(old).statement);
 for(const changes of [{cloudId:SITE},{environmentId:other},{configDigest:'d'.repeat(64)},{nonce:a.nonce},{commit:'d'.repeat(40)},{buildDigest:'d'.repeat(64)}]){
  h.settings.D35_QA_CAPTURE_B=JSON.stringify(h.sealPermit({...b,...changes}));await assert.rejects(h.capture(),r6Held);
 }
 assert.equal(f.reads(),0);assert.equal(f.tx(),0);
});
test('D35 R65B2: provider immutable snapshot and invocation withdrawal latch',()=>{
 const f=fixture(),h=r6(f,'1.2.3',preparedOpts),q=h.call('getReview',{issueKey:'QA-1'}),c=q.j.r.context;
 const settings=structuredClone(h.settings),opts={isolated:true,readSettings:()=>structuredClone(settings),getContext:()=>c,clock:()=>1000000};
 assert.throws(()=>createD35PreparedQaProvider({...opts,isolated:false}),/D35_QA_PROVIDER_HELD/);
 const p=createD35PreparedQaProvider(opts);const first=p.readConfig();first.sites.pop();assert.equal(p.readConfig().sites.length,2);
 const grant=p.readPermit();grant.signature='x';assert.notEqual(p.readPermit().signature,'x');
 const orig=settings.D35_QA_CAPTURE_B;settings.D35_QA_CAPTURE_B='bad';assert.throws(()=>p.readConfig(),/D35_QA_PROVIDER_HELD/);
 settings.D35_QA_CAPTURE_B=orig;assert.throws(()=>p.readPermit(),/D35_QA_PROVIDER_HELD/);
 const p2=createD35PreparedQaProvider(opts);c.invocationId=randomUUID();assert.throws(()=>p2.readPermit(),/D35_QA_PROVIDER_HELD/);
});
test('D35 R65B2: revoked source during Jira response prevents write, expired capture does not permit recapture',async()=>{
 const f=fixture(),h=r6(f,'1.2.3',preparedOpts);await h.capture();await h.admin('prepare');await h.admin('open');
 const n=f.tx(),q=h.call('command',{issueKey:'QA-1',command:{...add,expectedRevision:0}});
 q.j.transform(()=>{h.settings.D35_QA_CAPTURE_B='withdrawn';return null;});await assert.rejects(q.run(),r6Held);
 assert.equal(f.tx(),n);assert.equal(f.maps[V].size,0);
 const g=fixture(),k=r6(g,'1.2.3',preparedOpts),e=JSON.parse(JSON.parse(k.settings.D35_QA_CAPTURE_A).statement);
 k.settings.D35_QA_CAPTURE_A=JSON.stringify(k.sealPermit({...e,issuedAt:0,expiresAt:999999}));
 await assert.rejects(k.capture(),r6Held);assert.equal(g.reads(),0);assert.equal(g.tx(),0);
});
test('D35 R65B2: admin client validates explicit result, sanitizes errors and never retries or uses a forged actor',async()=>{
 const f=fixture(),h=r6(f,'1.2.3',preparedOpts);await h.capture();
 const q={action:'prepare',envelopes:h.envelope('prepare')};
 for(const raw of ['{}','{"action":"prepare","action":"close"}',JSON.stringify({...q,actor:A}),JSON.stringify({action:'close',envelopes:q.envelopes}),'x'.repeat(49153)])assert.throws(()=>parseNativeQaAdminPayload(raw),/NATIVE_QA_ADMIN_HELD/);
 let calls=0;await assert.rejects(nativeQaAdmin(async()=>{calls++;throw Error('PRIVATE-SENTINEL');},q),{message:'NATIVE_QA_ADMIN_HELD'});assert.equal(calls,1);
 await assert.rejects(nativeQaAdmin(async()=>({phase:'frozen',releaseReady:true,rightsComplete:false}),q),/NATIVE_QA_ADMIN_HELD/);
 await assert.rejects(nativeQaAdmin((op,p)=>h.call(op,p,false).run(),q),/NATIVE_QA_ADMIN_HELD/);assert.equal(f.tx(),1);
 assert.equal((await nativeQaAdmin((op,p)=>h.call(op,p).run(),q)).phase,'frozen');
});

test('D35 R65G: candidate-bound composition performs genuine-shaped capture and signed review lifecycle in two mocked sites',async()=>{
 const a=fixture(),b=fixture(other),opts={...preparedOpts,competition:true},x=r6(a,'1.2.3',opts),y=r6(b,'1.2.3',{...opts,cloudId:QA_SITE_B,keys:x.keys,settings:x.settings});
 for(const h of [x,y]){await h.capture();assert.equal((await h.admin('prepare')).phase,'frozen');assert.equal((await h.admin('open')).phase,'open');}
 assert.equal((await x.call('command',{issueKey:'QA-1',command:{...add,expectedRevision:0}}).run()).review.revision,1);
 assert.equal((await x.call('getReview',{issueKey:'QA-1'}).run()).review.revision,1);
 assert.equal(b.maps[V].size,0);
 assert.equal((await x.admin('close')).phase,'closed');
 await assert.rejects(x.call('getReview',{issueKey:'QA-1'}).run(),r6Held);
});
test('D35 R65G: candidate has no historical cold-start fallback and no reporting success',async()=>{
 let touches=0;const forbidden=()=>{touches++;throw Error('PLATFORM');};
 for(const env of [{},{[NATIVE_SELECTOR]:'isolated-v1'},{[NATIVE_SELECTOR]:'isolated-qa-v1',SCOPEPROOF_PRIVACY_WRITE_MODE:'managed'}]){
  const q=createCompetitionQaEntrypoints({deps:{kvs:{entity:forbidden}},getEnv:()=>env,getContext:forbidden});
  for(const op of ['getReview','command','listReviews','nativeAdmin','evaluationAdmission'])await assert.rejects(q.resolve(op,{}),r6Held);
  await assert.rejects(q.installation({}),r6Held);assert.deepEqual(await q.scheduled(),{statusCode:500});
 }assert.equal(touches,0);
});
test('D35 R65G: candidate env settings removal fails closed and denies unexpected configuration',async()=>{
 const f=fixture(),h=r6(f,'1.2.3',{...preparedOpts,competition:true});
 await h.capture();await h.admin('prepare');await h.admin('open');const n=f.tx();
 const saved=h.settings.D35_QA_CONFIG;
 delete h.settings.D35_QA_CONFIG;await assert.rejects(h.call('command',{issueKey:'QA-1',command:{...add,expectedRevision:0}}).run(),r6Held);
 h.settings.D35_QA_CONFIG=saved;h.settings.D35_QA_UNKNOWN='x';
 await assert.rejects(h.call('command',{issueKey:'QA-1',command:{...add,expectedRevision:0}}).run(),r6Held);
 delete h.settings.D35_QA_UNKNOWN;delete h.env[NATIVE_SELECTOR];
 await assert.rejects(h.call('command',{issueKey:'QA-1',command:{...add,expectedRevision:0}}).run(),r6Held);
 assert.equal(f.tx(),n);assert.equal(f.maps[V].size,0);
});
