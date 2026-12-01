import test from 'node:test';
import assert from 'node:assert/strict';
import {createCatalogStore} from '../src/privacy/catalog-store.js';
import {createCatalogResolverHandlers} from '../src/privacy/catalog-resolver.js';
import {CATALOG_REQUIREMENTS,CATALOG_EVIDENCE,CATALOG_SUMMARY} from '../src/privacy/catalog-candidate.js';
import {blankReview,applyCommand} from '../src/domain.js';
import {planRevalidation} from '../src/revalidation-planner.js';
const issue={id:'123',key:'QA-123',summary:'private@example.invalid',projectId:'42',projectKey:'QA'};
const key='review:123';
const clone=v=>structuredClone(v);
const opts={writeMode:'isolated-test',authorizeWrite:async()=>true};
function fake(){
 const rows=new Map(),legacy=new Map(),state={writes:0,reads:0,lose:false,fail:false};
 const io={
  async get(k){state.reads++;return clone(rows.get(k));},
  async legacyGet(k){return clone(legacy.get(k));},
  async createIfAbsent(k,v){if(rows.has(k)||state.fail)throw Error('conflict');rows.set(k,clone(v));state.writes++;if(state.lose)throw Error('lost');},
  async replaceIfRevision(k,revision,v,token){const old=rows.get(k);if(old?.revision!==revision||old.token!==token||state.fail)throw Error('conflict');rows.set(k,clone(v));state.writes++;if(state.lose)throw Error('lost');},
  async listPage(){return {keys:['QA-123','QA-124']};}
 };return {io,rows,legacy,state};
}
const add=(rev=0,title=CATALOG_REQUIREMENTS[0])=>({type:'addRequirement',expectedRevision:rev,title});
const ctx={accountId:'synthetic:person'};
function jira({permission=true,denied=false,mismatch=false}={}){
 const calls=[];
 const route=(strings,...args)=>strings.reduce((s,x,i)=>s+x+(i<args.length?args[i]:''),'');
 const response=(value,status=200)=>({ok:status===200,status,json:async()=>value});
 const api={asUser:()=>({requestJira:async path=>{
  calls.push(path);
  if(path.includes('/mypermissions'))return response({permissions:{EDIT_ISSUES:{havePermission:permission}}});
  if(path.includes('/project/'))return response({id:'42',key:'QA'});
  if(denied||path.includes('QA-124'))return response({},403);
  return response({id:'123',key:mismatch?'QA-999':'QA-123',fields:{project:{id:'42',key:'QA'},summary:'private@example.invalid'}});
 }}),asApp:()=>{throw Error('asApp prohibited');}};
 return {api,route,calls};
}
test('Catalog store: defaults frozen and requires explicit true authority',async()=>{
 const f=fake();for(const options of [undefined,{writeMode:'isolated-test'},{...opts,authorizeWrite:async()=>1}]){
 const s=createCatalogStore(f.io,options);assert.equal((await s.getReview(issue)).review.revision,0);
 await assert.rejects(s.command(issue,add()),/CATALOG_WRITES_BLOCKED/);
 }
 assert.equal(f.state.writes,0);assert.equal(f.rows.size,0);
});
test('Catalog store: durable mock roundtrip, full mathematical flow, minimized record',async()=>{
 const f=fake();let s=createCatalogStore(f.io,opts);let r=(await s.getReview(issue)).review;
 const command=async(type,props={})=>{r=(await s.command(issue,{type,expectedRevision:r.revision,...props})).review;};
 for(const i of [0,2,4])await command('addRequirement',{title:CATALOG_REQUIREMENTS[i]});
 for(let i=1;i<=3;i++)await command('addEvidence',{requirementId:'RQ-0'+i,title:CATALOG_EVIDENCE[0],result:'passed'});
 await command('approve');
 await command('publishVersion',{requirementId:'RQ-01',title:CATALOG_REQUIREMENTS[1]});
 assert.equal(planRevalidation(r).minimumActions,2);
 s=createCatalogStore(f.io,opts);r=(await s.getReview(issue)).review;
 assert.equal(r.revision,8);assert.equal(planRevalidation(r).retainedEvidence.length,2);
 await command('addEvidence',{requirementId:'RQ-01',title:CATALOG_EVIDENCE[1],result:'passed'});
 assert.equal(planRevalidation(r).minimumActions,1);
 await command('approve');
 assert.equal(r.revision,10);assert.equal(r.events.length,11);assert.equal(planRevalidation(r).minimumActions,0);
 assert.equal(f.state.writes,10);assert.equal(f.rows.get(key).review.summary,CATALOG_SUMMARY);
 assert.ok(!JSON.stringify(f.rows.get(key)).includes('private@example.invalid'));
});
test('Catalog store: nominal history and legacy copy held without writes or disclosure',async()=>{
 const f=fake(),s=createCatalogStore(f.io,opts);
 const old=applyCommand(blankReview(issue),add(),'synthetic:person');
 f.rows.set(key,{projectId:'42',issueKey:'QA-123',revision:'1',token:'00000000-0000-4000-8000-000000000001',review:old});
 const before=clone(f.rows.get(key));await assert.rejects(s.getReview(issue),/REVIEW_INSPECTION_REQUIRED/);
 await assert.rejects(s.command(issue,add(1)),/REVIEW_INSPECTION_REQUIRED/);
 assert.equal((await s.row(issue)).status,'inspection-required');assert.deepEqual(f.rows.get(key),before);
 f.rows.delete(key);f.legacy.set(key,old);
 await assert.rejects(s.command(issue,add()),/REVIEW_INSPECTION_REQUIRED/);assert.equal(f.state.writes,0);
});
test('Catalog store: unknown wrapper fields and malformed token held',async()=>{
 const f=fake(),s=createCatalogStore(f.io,opts);await s.command(issue,add());const old=clone(f.rows.get(key));
 for(const change of [r=>r.extra='private',r=>r.token='bad',r=>r.revision='2']){
  const row=clone(old);change(row);f.rows.set(key,row);await assert.rejects(s.getReview(issue),/REVIEW_INSPECTION_REQUIRED/);
 }
 assert.equal(f.state.writes,1);
});
test('Catalog store: CAS conflicts and exact receipt recovery, no blind retry',async()=>{
 const f=fake(),s=createCatalogStore(f.io,opts);
 const result=await Promise.allSettled([s.command(issue,add()),s.command(issue,add())]);
 assert.equal(result.filter(x=>x.status==='fulfilled').length,1);assert.equal(f.state.writes,1);
 f.state.lose=true;assert.equal((await s.command(issue,add(1,CATALOG_REQUIREMENTS[2]))).review.revision,2);
 f.state.fail=true;await assert.rejects(s.command(issue,add(2)),/COMMIT_OUTCOME_UNKNOWN/);assert.equal(f.state.writes,2);
});
test('Catalog store: authority rechecked before commit',async()=>{
 const f=fake();let calls=0;const s=createCatalogStore(f.io,{...opts,authorizeWrite:async()=>++calls===1});
 await assert.rejects(s.command(issue,add()),/CATALOG_WRITES_BLOCKED/);assert.equal(f.state.writes,0);
});
test('Catalog resolver: authenticates, checks exact edit permission, no actor forwarded or summary requested',async()=>{
 const f=fake(),j=jira(),s=createCatalogStore(f.io,opts),h=createCatalogResolverHandlers({...j,store:s});
 await assert.rejects(h.getReview({payload:{issueKey:issue.key}}),/AUTH_REQUIRED/);assert.equal(j.calls.length,0);
 await assert.rejects(h.command({context:ctx,payload:{issueKey:issue.key,command:add(),actor:'spoof'}}),/INVALID_REQUEST/);
 const result=await h.command({context:ctx,payload:{issueKey:issue.key,command:add()}});
 assert.equal(result.review.revision,1);assert.ok(!JSON.stringify(f.rows.get(key)).includes(ctx.accountId));
 assert.ok(j.calls.some(x=>x.endsWith('?fields=project')));assert.ok(j.calls.every(x=>!x.includes('fields=summary')));
 for(const permission of [false,'true',1,undefined]){
  if(permission===undefined)continue;
  const blocked=createCatalogResolverHandlers({...jira({permission}),store:s});
  await assert.rejects(blocked.command({context:ctx,payload:{issueKey:issue.key,command:add(1)}}),/EDIT_PERMISSION_REQUIRED/);
 }
 assert.equal(f.state.writes,1);
});
test('Catalog resolver: inaccessible or mismatched issue never accesses storage',async()=>{
 const f=fake(),s=createCatalogStore(f.io,opts);
 for(const settings of [{denied:true},{mismatch:true}]){
  const h=createCatalogResolverHandlers({...jira(settings),store:s});
  await assert.rejects(h.getReview({context:ctx,payload:{issueKey:issue.key}}),/ISSUE_NOT_ACCESSIBLE|JIRA_ISSUE_RESPONSE_INVALID/);
 }
 assert.equal(f.state.reads,0);assert.equal(f.state.writes,0);
});
test('Catalog resolver: project listing authorizes each discovered issue',async()=>{
 const f=fake(),s=createCatalogStore(f.io,opts);await s.command(issue,add());
 const h=createCatalogResolverHandlers({...jira(),store:s});
 const rows=await h.listReviews({context:ctx,payload:{projectKey:'QA'}});
 assert.equal(rows.length,1);assert.equal(rows[0].issueKey,issue.key);assert.equal(rows[0].summary,CATALOG_SUMMARY);
});
