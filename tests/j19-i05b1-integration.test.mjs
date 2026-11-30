import test from 'node:test';
import assert from 'node:assert/strict';
import {createReviewStore, MAX_REVIEW_BYTES} from '../src/review-store.js';
import {blankReview,applyCommand} from '../src/domain.js';
import {resolveActorMode,MINIMAL,NAMED} from '../src/privacy/actor-mode.js';
import {createAuthorizedCommand} from '../src/privacy/authorized-command.js';
import {assertMinimalOperationActors} from '../src/privacy/minimal-operation.js';
import {planRevalidation} from '../src/revalidation-planner.js';
import {buildReport} from '../src/features/reports/report-model.mjs';
import {eventDetail} from '../src/features/history/history-model.mjs';
const issue={id:'123',key:'QA-123',summary:'Synthetic review',projectId:'42',projectKey:'QA'};
const key='review:123';
const accountA='synthetic:alice', accountB='synthetic:bob';
function fakeIO(){
  const ces=new Map(),legacy=new Map();let writes=0, outcome='normal';
  const copy=x=>x===undefined?undefined:structuredClone(x);
  const put=(k,v)=>{ces.set(k,copy(v));writes++;if(outcome==='commit-then-error')throw Error('mock transport');};
  const io={get:async k=>copy(ces.get(k)),legacyGet:async k=>copy(legacy.get(k)),legacyIndex:async()=>[],listPage:async()=>({keys:[]}),
    createIfAbsent:async(k,v)=>{if(ces.has(k))throw Error('exists');if(outcome==='fail-before-write')throw Error('mock transport');put(k,v);},
    replaceIfRevision:async(k,rev,v,token)=>{const old=ces.get(k);if(old?.revision!==rev||old?.token!==token)throw Error('conflict');if(outcome==='fail-before-write')throw Error('mock transport');put(k,v);}};
  return {io,ces,legacy,writes:()=>writes,setOutcome:x=>{outcome=x;}};
}
const req=(revision,title='Requirement one')=>({type:'addRequirement',expectedRevision:revision,title});
const stored=review=>({projectId:'42',issueKey:'QA-123',revision:String(review.revision),token:'test-token',review});
const actorSlots=r=>[...r.events,...r.evidence,...r.approvals,...r.requirements.flatMap(q=>q.versions)];
const minimal=io=>createReviewStore(io,{actorMode:MINIMAL});
const named=io=>createReviewStore(io);
async function approved(store){
 let r=await store.getReview(issue);
 for(let i=1;i<=3;i++)r=await store.command(issue,req(r.review.revision,'Requirement '+i),accountA);
 for(let i=1;i<=3;i++)r=await store.command(issue,{type:'addEvidence',expectedRevision:r.review.revision,requirementId:'RQ-0'+i,title:'Test '+i,result:'passed'},accountB);
 return store.command(issue,{type:'approve',expectedRevision:r.review.revision,note:'Initial approval'},accountA);
}
test('I05B1 configuration defaults to named, rejects unknown, incompatible and all live minimal activation',()=>{
 assert.equal(resolveActorMode({}),NAMED);
 assert.equal(resolveActorMode({SCOPEPROOF_ACTOR_MODE:NAMED,SCOPEPROOF_PRIVACY_WRITE_MODE:'managed'}),NAMED);
 assert.throws(()=>resolveActorMode({SCOPEPROOF_ACTOR_MODE:'bad'}),/ACTOR_MODE_INVALID/);
 const env={SCOPEPROOF_ACTOR_MODE:MINIMAL,SCOPEPROOF_PRIVACY_MODE:'disabled'};
 assert.throws(()=>resolveActorMode(env),/MINIMAL_LIVE_ACTIVATION_NOT_APPROVED/);
 assert.equal(resolveActorMode(env,{allowOfflineCandidate:true}),MINIMAL);
 for(const key of ['SCOPEPROOF_PRIVACY_MODE','SCOPEPROOF_PRIVACY_WRITE_MODE'])assert.throws(()=>resolveActorMode({...env,[key]:'managed'},{allowOfflineCandidate:true}),/ACTOR_MODE_INCOMPATIBLE/);
 assert.throws(()=>createReviewStore(fakeIO().io,{actorMode:'bad'}),/ACTOR_MODE_INVALID/);
});
test('I05B1 existing named behavior and authenticated resolver ignore payload identity',async()=>{
 const f=fakeIO(); const handler=createAuthorizedCommand({jiraIssue:async()=>issue,hasEditPermission:async()=>true,store:named(f.io)});
 const out=await handler({payload:{issueKey:issue.key,accountId:accountB,command:{...req(0),actor:accountB}},context:{accountId:accountA}});
 assert.ok(actorSlots(out.review).every(s=>s.actor===accountA));assert.equal(f.writes(),1);
});
test('I05B1 authentication, Jira issue access and edit permission all precede mutation',async()=>{
 const f=fakeIO();let reads=0,perms=0;
 const handler=createAuthorizedCommand({jiraIssue:async k=>{reads++;if(k==='QA-999')throw Error('ISSUE_NOT_ACCESSIBLE');return issue;},hasEditPermission:async()=>{perms++;return false;},store:minimal(f.io)});
 const invoke=(k,context)=>handler({payload:{issueKey:k,command:req(0),accountId:accountA},context});
 await assert.rejects(()=>invoke(issue.key,{}),/AUTH_REQUIRED/);assert.equal(reads,0);
 await assert.rejects(()=>invoke('QA-999',{accountId:accountA}),/ISSUE_NOT_ACCESSIBLE/);assert.equal(perms,0);
 await assert.rejects(()=>invoke(issue.key,{accountId:accountB}),/EDIT_PERMISSION_REQUIRED/);assert.equal(perms,1);assert.equal(f.writes(),0);
});
test('I05B1 two authorized simulated identities, unique markers, no structured supplied actor',async()=>{
 const f=fakeIO();const handler=createAuthorizedCommand({jiraIssue:async()=>issue,hasEditPermission:async()=>true,store:minimal(f.io)});
 const invoke=(rev,accountId)=>handler({payload:{issueKey:issue.key,actor:accountA,command:{...req(rev,'Requirement '+rev),accountId:accountA,actor:accountB}},context:{accountId}});
 await invoke(0,accountA);const out=await invoke(1,accountB);const persisted=f.ces.get(key).review;
 assert.equal(assertMinimalOperationActors(persisted),2);assert.notEqual(persisted.events[0].actor,persisted.events[1].actor);
 assert.ok(!JSON.stringify(persisted).includes(accountA));assert.ok(!JSON.stringify(persisted).includes(accountB));assert.deepEqual(out.review,persisted);
});
test('I05B1 legacy CES, KVS, shadow KVS and existing empty CES refused without mutation',async()=>{
 const old=applyCommand(blankReview(issue),req(0),accountA);
 for(const kind of ['CES','KVS','shadow','empty']){
  const f=fakeIO();if(kind==='CES'||kind==='shadow')f.ces.set(key,stored(old));if(kind==='KVS'||kind==='shadow')f.legacy.set(key,old);if(kind==='empty')f.ces.set(key,stored(blankReview(issue)));
  const before=structuredClone([f.ces,f.legacy]);
  await assert.rejects(()=>minimal(f.io).command(issue,req(kind==='empty'?0:1),accountA),/MINIMAL_(ACTOR_BASELINE_REQUIRED|LEGACY_RECORD_PRESENT|EXISTING_EMPTY_RECORD)/);
  assert.deepEqual([f.ces,f.legacy],before);assert.equal(f.writes(),0);
 }
});
test('I05B1 named rollback refuses marked history, including malformed marker',async()=>{
 const f=fakeIO();await minimal(f.io).command(issue,req(0),accountA);const before=structuredClone(f.ces);
 await assert.rejects(()=>named(f.io).command(issue,req(1),accountB),/ACTOR_MODE_TRANSITION_BLOCKED/);assert.deepEqual(f.ces,before);
 f.ces.get(key).review.events[0].actor='operation/broken';
 await assert.rejects(()=>named(f.io).getReview(issue),/REVIEW_INSPECTION_REQUIRED/);
});
test('I05B1 conditional create and replace simulate one winner, stale command refuses',async()=>{
 const f=fakeIO();const s=minimal(f.io);
 for(const rev of [0,1]){const results=await Promise.allSettled([s.command(issue,req(rev,'First '+rev),accountA),s.command(issue,req(rev,'Second '+rev),accountB)]);assert.equal(results.filter(x=>x.status==='fulfilled').length,1);assert.equal(results.filter(x=>x.status==='rejected').length,1);}
 assert.equal(f.writes(),2);assert.equal(f.ces.get(key).review.revision,2);
 await assert.rejects(()=>s.command(issue,req(0),accountA),/CONFLICT/);
});
test('I05B1 exact receipt and unknown outcome never blindly retry',async()=>{
 const f=fakeIO();const s=minimal(f.io);f.setOutcome('commit-then-error');const out=await s.command(issue,req(0),accountA);assert.equal(out.review.revision,1);assert.equal(f.writes(),1);
 f.setOutcome('fail-before-write');await assert.rejects(()=>s.command(issue,req(1),accountB),/COMMIT_OUTCOME_UNKNOWN/);assert.equal(f.writes(),1);
});
test('I05B1 preserved selective revalidation, explicit approval, history and report',async()=>{
 const f=fakeIO();const s=minimal(f.io);const old=await approved(s);
 let out=await s.command(issue,{type:'publishVersion',expectedRevision:old.review.revision,requirementId:'RQ-01',title:'Changed requirement'},accountB);
 assert.equal(out.derived.status,'revalidation');assert.equal(planRevalidation(out.review).minimumActions,2);assert.equal(planRevalidation(out.review).retainedEvidence.length,2);
 assert.deepEqual(out.review.approvals,old.review.approvals);assert.deepEqual(out.review.evidence,old.review.evidence);
 out=await s.command(issue,{type:'addEvidence',expectedRevision:out.review.revision,requirementId:'RQ-01',title:'New passing test',result:'passed'},accountB);assert.equal(out.derived.status,'revalidation');
 out=await s.command(issue,{type:'approve',expectedRevision:out.review.revision,note:'New approval'},accountA);assert.equal(out.derived.status,'approved');assert.equal(assertMinimalOperationActors(out.review),10);
 assert.equal(eventDetail(out.review,out.review.events.at(-1)).note,'New approval');assert.equal(buildReport(out.review,out.derived).decisions[0].detail.note,'New approval');
});
test('I05B1 existing invalid record and size budget reject before write',async()=>{
 const f=fakeIO();const s=minimal(f.io);f.ces.set(key,stored({...blankReview(issue),revision:-1}));await assert.rejects(()=>s.command(issue,req(0),accountA),/REVIEW_INSPECTION_REQUIRED/);assert.equal(f.writes(),0);
 f.ces.clear();await assert.rejects(()=>s.command({...issue,summary:'x'.repeat(MAX_REVIEW_BYTES)},req(0),accountA),/REVIEW_STORAGE_BUDGET_EXCEEDED/);assert.equal(f.writes(),0);
});
