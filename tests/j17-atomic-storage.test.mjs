import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createCesAdapter} from '../src/ces-adapter.js';
import {createReviewStore,MAX_REVIEW_BYTES} from '../src/review-store.js';
import {blankReview,applyCommand} from '../src/domain.js';
import {createMinimalReviewStore} from '../src/privacy/minimal-review-store.js';
import {assertMinimalOperationActors} from '../src/privacy/minimal-operation.js';
import {planRevalidation} from '../src/revalidation-planner.js';
const issue=i=>({id:String(i),key:`QA-${i}`,summary:`Issue ${i}`,projectId:'42',projectKey:'QA'});
const cmd=(expectedRevision,title='Synthetic requirement')=>({type:'addRequirement',expectedRevision,title});
function mock(){
 const data=new Map(),legacy=new Map(),writes=[];let gate,fail,hidden=false,reverse=false,allowEdit=true;const handlers={};
 class Filter{constructor(){this.conditions=[];}and(k,v){this.condition={k,v};this.conditions.push({k,v});return this;}}
 const FilterConditions={equalTo:v=>({eq:v})};
 const clone=structuredClone;
 async function get(k){const value=clone(data.get(k));if(gate?.key===k&&gate.count>0){const g=gate;if(--g.count===0)g.release();await g.wait;}return reverse&&value?Object.fromEntries(Object.entries(value).reverse()):value;}
 async function put(k,v,expected){if(fail==='before')throw Error('MOCK_TRANSPORT');if(expected===null?data.has(k):data.get(k)?.revision!==expected)throw Error('MOCK_CONDITION');data.set(k,clone(v));writes.push(k);if(fail==='after')throw Error('MOCK_LOST_RESPONSE');}
 const entity={get,set:async(k,v,o)=>{assert.deepEqual(o,{keyPolicy:'FAIL_IF_EXISTS'});await put(k,v,null);},query:()=>{let project,offset=0,limit=40;const q={index:(n,o)=>{assert.equal(n,'by-project-issue');project=o.partition[0];return q;},limit:n=>{limit=n;return q;},cursor:c=>{offset=Number(c);return q;},getMany:async()=>{const all=hidden?[]:[...data.entries()].filter(([,v])=>v.projectId===project).map(([key,value])=>({key,value:clone(value)}));return {results:all.slice(offset,offset+limit),nextCursor:all.length>offset+limit?String(offset+limit):undefined};}};return q;}};
 const kvs={entity:n=>{assert.equal(n,'scopeproof-review');return entity;},get:async k=>clone(legacy.get(k)),transact:()=>({set:(k,v,o)=>({execute:async()=>{assert.equal(o.entityName,'scopeproof-review');const conditions=o.conditions.conditions;assert.equal(conditions[0].k,'revision');if(conditions.length===2){assert.equal(conditions[1].k,'token');if(data.get(k)?.token!==conditions[1].v.eq)throw Error('MOCK_TOKEN_CONDITION');}await put(k,v,conditions[0].v.eq);}})})};
 class ResolverModule{define(n,f){handlers[n]=f;}getDefinitions(){return handlers;}}
 const route=(strings,...v)=>strings.reduce((s,x,i)=>s+x+(i<v.length?v[i]:''),'');
 const api={asUser:()=>({requestJira:async path=>{const response=(data,status=200)=>({ok:status===200,status,json:async()=>data});if(path.includes('/mypermissions?'))return response({permissions:{EDIT_ISSUES:{havePermission:allowEdit}}});if(path.endsWith('/project/QA'))return response({id:'42',key:'QA'});const i=Number(path.match(/\/issue\/QA-(\d+)\?/u)?.[1]);if(i===99)return response({},403);if(i){const x=issue(i);return response({id:x.id,key:x.key,fields:{summary:x.summary,project:{id:x.projectId,key:x.projectKey}}});}throw Error('UNEXPECTED_JIRA_REQUEST');}})};
 return {data,legacy,writes,io:createCesAdapter({kvs,Filter,FilterConditions}),deps:{kvs,Filter,FilterConditions,ResolverModule,route,api},synchronize(k){let release;const wait=new Promise(r=>{release=r;});gate={key:k,count:2,wait,release};},fail(v){fail=v;},hide(v){hidden=v;},reverse(v){reverse=v;},deny(){allowEdit=false;}};
}
async function within(p){let timer;try{return await Promise.race([p,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('BARRIER_TIMEOUT')),5000);})]);}finally{clearTimeout(timer);}}
const setup=()=>{const m=mock();return {m,s:createReviewStore(m.io)};};
for(const existing of [false,true])test(`Atomic: concurrent ${existing?'update':'create'} has one winner`,async()=>{const {m,s}=setup();if(existing)await s.command(issue(1),cmd(0),'QA');const rev=existing?1:0;m.synchronize('review:1');const r=await within(Promise.allSettled([s.command(issue(1),cmd(rev,'First candidate'),'A'),s.command(issue(1),cmd(rev,'Second candidate'),'B')]));assert.equal(r.filter(x=>x.status==='fulfilled').length,1);assert.match(r.find(x=>x.status==='rejected').reason.message,/COMMIT_OUTCOME_UNKNOWN/);assert.equal(m.data.get('review:1').review.revision,rev+1);assert.equal(m.writes.length,rev+1);});
test('Atomic: distinct issues preserve both rows without legacy writes',async()=>{const {m,s}=setup();await Promise.all([s.command(issue(1),cmd(0),'A'),s.command(issue(2),cmd(0),'B')]);assert.deepEqual((await s.candidateKeys('42')).sort(),['QA-1','QA-2']);assert.equal(m.legacy.size,0);assert.equal(m.writes.length,2);});
test('Atomic: failure before commit is unknown, never retried',async()=>{const {m,s}=setup();m.fail('before');await assert.rejects(s.command(issue(1),cmd(0),'A'),/COMMIT_OUTCOME_UNKNOWN/);assert.equal(m.writes.length,0);});
test('Atomic: response loss confirms only exact receipt even if property order differs',async()=>{const {m,s}=setup();m.reverse(true);m.fail('after');const r=await s.command(issue(1),cmd(0),'A');assert.equal(r.review.revision,1);assert.equal(m.writes.length,1);});
test('Atomic: migration preserves legacy data and authoritative CES wins',async()=>{const {m,s}=setup();const old=applyCommand(blankReview(issue(1)),cmd(0),'legacy');m.legacy.set('review:1',old);m.legacy.set('project:42:issues',['QA-1']);assert.deepEqual((await s.getReview(issue(1))).review,old);assert.equal(m.writes.length,0);m.synchronize('review:1');const r=await within(Promise.allSettled([s.command(issue(1),cmd(1,'Migration candidate A'),'A'),s.command(issue(1),cmd(1,'Migration candidate B'),'B')]));assert.equal(r.filter(x=>x.status==='fulfilled').length,1);assert.deepEqual(m.legacy.get('review:1'),old);assert.deepEqual((await s.getReview(issue(1))).review.requirements[0],old.requirements[0]);assert.deepEqual(await s.candidateKeys('42'),['QA-1']);});
test('Atomic: stale revision and oversize values refuse writes',async()=>{const {m,s}=setup();await s.command(issue(1),cmd(0),'A');await assert.rejects(s.command(issue(1),cmd(0),'B'),/CONFLICT/);const big=blankReview(issue(2));big.summary='x'.repeat(MAX_REVIEW_BYTES+1);m.legacy.set('review:2',big);await assert.rejects(s.command(issue(2),cmd(0),'A'),/REVIEW_STORAGE_BUDGET_EXCEEDED/);assert.equal(m.writes.length,1);});
test('Atomic: malformed CES wrapper never falls back or discloses foreign records',async()=>{const {m,s}=setup();await s.command(issue(2),cmd(0),'A');m.data.set('review:1',m.data.get('review:2'));m.legacy.set('review:1',blankReview(issue(1)));await assert.rejects(s.getReview(issue(1)),/REVIEW_INSPECTION_REQUIRED/);assert.deepEqual(await s.row(issue(1)),{issueKey:'QA-1',summary:'Issue 1',status:'inspection-required',covered:0,mandatory:0});});
test('Atomic: index delay and legacy index coexist without modifying stored review',async()=>{const {m,s}=setup();await s.command(issue(1),cmd(0),'A');m.legacy.set('review:2',blankReview(issue(2)));m.legacy.set('project:42:issues',['QA-2','bad/key']);m.hide(true);assert.deepEqual(await s.candidateKeys('42'),['QA-2']);assert.equal((await s.getReview(issue(1))).review.revision,1);m.hide(false);assert.deepEqual(await s.candidateKeys('42'),['QA-1','QA-2']);});
test('Atomic: bounded query pagination merges and deduplicates legacy keys',async()=>{const {m,s}=setup();for(let i=1;i<=45;i++){m.data.set(`review:${i}`,{projectId:'42',issueKey:`QA-${i}`});}m.legacy.set('project:42:issues',['QA-1','QA-90']);const keys=await s.candidateKeys('42');assert.equal(keys.length,40);assert.equal(new Set(keys).size,40);assert.ok(keys.includes('QA-90'));});
test('Atomic: actual resolver wiring checks permissions before storage and filters inaccessible issues',async()=>{const m=mock(),name='__scopeproof_atomic_mock__';globalThis[name]=m.deps;try{let source=readFileSync(new URL('../src/index.js',import.meta.url),'utf8');for(const [from,to]of [["import ResolverModule from '@forge/resolver';",`const {ResolverModule}=globalThis.${name};`],["import api, { route } from '@forge/api';",`const {api,route}=globalThis.${name};`],["import { kvs, Filter, FilterConditions } from '@forge/kvs';",`const {kvs,Filter,FilterConditions}=globalThis.${name};`],["'./ces-adapter.js'",JSON.stringify(new URL('../src/ces-adapter.js',import.meta.url).href)],["'./review-store.js'",JSON.stringify(new URL('../src/review-store.js',import.meta.url).href)]]){assert.equal(source.split(from).length,2);source=source.replace(from,to);}const {handler}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));const call=(i,rev)=>handler.command({payload:{issueKey:`QA-${i}`,command:cmd(rev)},context:{accountId:'QA'}});await call(1,0);m.legacy.set('project:42:issues',['QA-99']);assert.equal((await handler.listReviews({payload:{projectKey:'QA'}})).length,1);assert.equal((await handler.getReview({payload:{issueKey:'QA-1'}})).review.revision,1);m.deny();await assert.rejects(call(2,0),/EDIT_PERMISSION_REQUIRED/);assert.equal(m.writes.length,1);}finally{delete globalThis[name];}});

const minimalSetup=()=>{const m=mock();return {m,s:createMinimalReviewStore(m.deps)};};
test('Minimal store: persists independent operation markers and never supplied structured actor',async()=>{
 const {m,s}=minimalSetup();
 await s.command(issue(1),cmd(0),'synthetic:a');
 await s.command(issue(1),{type:'addEvidence',expectedRevision:1,requirementId:'RQ-01',title:'Passed test',result:'passed',actor:'synthetic:b',accountId:'synthetic:b'},'synthetic:b');
 const stored=m.data.get('review:1');assert.equal(assertMinimalOperationActors(stored.review),2);
 assert.ok(!JSON.stringify(stored).includes('synthetic:'));assert.equal(m.legacy.size,0);
 assert.deepEqual((await s.getReview(issue(1))).review,stored.review);
});
test('Minimal store: full revalidation through actual store preserves business history and minimum plan',async()=>{
 const {m,s}=minimalSetup();const i=issue(1);
 let r=await s.command(i,cmd(0),'synthetic:a');
 r=await s.command(i,{type:'addEvidence',expectedRevision:1,requirementId:'RQ-01',title:'Passed',result:'passed'});
 r=await s.command(i,{type:'approve',expectedRevision:2,note:'Approved'});
 const prior=structuredClone(r.review.approvals);
 r=await s.command(i,{type:'publishVersion',expectedRevision:3,requirementId:'RQ-01',title:'Changed requirement'});
 assert.equal(r.derived.status,'revalidation');assert.equal(planRevalidation(r.review).minimumActions,2);assert.deepEqual(r.review.approvals,prior);
 assert.equal(m.writes.length,4);
});
test('Minimal store: attributed CES and legacy records are held without mutation or disclosure',async()=>{
 const {m,s}=minimalSetup();const old=createReviewStore(m.io);await old.command(issue(1),cmd(0),'synthetic:a');
 m.legacy.set('review:2',applyCommand(blankReview(issue(2)),cmd(0),'synthetic:b'));
 const before=structuredClone([...m.data]),legacy=structuredClone([...m.legacy]);
 for(const id of [1,2]){
  await assert.rejects(s.getReview(issue(id)),/REVIEW_INSPECTION_REQUIRED/);
  await assert.rejects(s.command(issue(id),cmd(1)),/REVIEW_INSPECTION_REQUIRED/);
  assert.equal((await s.row(issue(id))).status,'inspection-required');
 }
 assert.deepEqual([...m.data],before);assert.deepEqual([...m.legacy],legacy);assert.equal(m.writes.length,1);
});
test('Minimal store: legacy copy cannot be masked by valid minimal CES',async()=>{
 const {m,s}=minimalSetup();await s.command(issue(1),cmd(0));m.legacy.set('review:1',blankReview(issue(1)));
 await assert.rejects(s.getReview(issue(1)),/REVIEW_INSPECTION_REQUIRED/);
 await assert.rejects(s.command(issue(1),cmd(1)),/REVIEW_INSPECTION_REQUIRED/);assert.equal(m.writes.length,1);
});
test('Minimal store: concurrent update admits one winner',async()=>{
 const {m,s}=minimalSetup();await s.command(issue(1),cmd(0));m.synchronize('review:1');
 const results=await within(Promise.allSettled([s.command(issue(1),cmd(1,'Candidate A')),s.command(issue(1),cmd(1,'Candidate B'))]));
 assert.equal(results.filter(x=>x.status==='fulfilled').length,1);
 assert.equal(results.filter(x=>x.status==='rejected').length,1);assert.equal(m.writes.length,2);
 assert.equal(assertMinimalOperationActors(m.data.get('review:1').review),2);
});
test('Minimal store: same revision changed token rejects stale update',async()=>{
 const {m,s}=minimalSetup();await s.command(issue(1),cmd(0));
 const io=createCesAdapter({...m.deps,strictToken:true});const old=await io.get('review:1');m.data.get('review:1').token='changed-token';
 const next=structuredClone(old);next.revision='2';next.token='new-token';
 await assert.rejects(io.replaceIfRevision('review:1',old.revision,next,old.token),/MOCK_TOKEN_CONDITION/);
 assert.equal(m.data.get('review:1').token,'changed-token');assert.equal(m.writes.length,1);
});
test('Minimal store: lost create response confirms exact receipt, failed update never retries',async()=>{
 const {m,s}=minimalSetup();m.fail('after');const r=await s.command(issue(1),cmd(0));assert.equal(r.review.revision,1);
 m.fail('before');await assert.rejects(s.command(issue(1),cmd(1)),/COMMIT_OUTCOME_UNKNOWN/);
 assert.equal(m.writes.length,1);assert.equal(assertMinimalOperationActors(m.data.get('review:1').review),1);
});
test('Minimal store: malformed correlation is rejected on read and command',async()=>{
 const {m,s}=minimalSetup();await s.command(issue(1),cmd(0));m.data.get('review:1').review.events[0].actor='synthetic:bad';
 await assert.rejects(s.getReview(issue(1)),/REVIEW_INSPECTION_REQUIRED/);await assert.rejects(s.command(issue(1),cmd(1)),/REVIEW_INSPECTION_REQUIRED/);
 assert.equal(m.writes.length,1);
});
