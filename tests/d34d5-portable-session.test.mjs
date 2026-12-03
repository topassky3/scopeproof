import test from 'node:test';
import assert from 'node:assert/strict';
import {createPortableReviewSession,PORTABLE_MAX_REQUIREMENTS} from '../src/portable/review-session.js';
import {summarize} from '../src/domain.js';
import {assertMinimalOperationActors} from '../src/privacy/minimal-operation.js';

const issue={id:'42',key:'QA-7',projectId:'3',projectKey:'QA'};
const send=(s,type,fields={})=>s.command({type,expectedRevision:s.read().revision,...fields});
const add=(s,title)=>send(s,'addRequirement',{title});
const evidence=(s,requirementId)=>send(s,'addEvidence',{requirementId,title:'Local test observation',result:'passed'});

test('Portable B1: arbitrary authored scope preserves selective revalidation and explicit reapproval',()=>{
 const s=createPortableReviewSession(issue);
 for(const title of ['Validate message checksum','Enforce retry budget','Reject corrupted frames'])add(s,title);
 for(const id of ['RQ-01','RQ-02','RQ-03'])evidence(s,id);
 assert.equal(summarize(s.read()).status,'ready');
 send(s,'approve');
 assert.equal(summarize(s.read()).status,'approved');
 send(s,'publishVersion',{requirementId:'RQ-02',title:'Enforce bounded adaptive retry'});
 let v=summarize(s.read());
 assert.equal(v.status,'revalidation');assert.equal(v.covered,2);
 assert.deepEqual(v.blockers.map(r=>r.id),['RQ-02']);
 evidence(s,'RQ-02');v=summarize(s.read());
 assert.equal(v.covered,3);assert.equal(v.status,'revalidation');
 send(s,'approve');assert.equal(summarize(s.read()).status,'approved');
 assert.equal(assertMinimalOperationActors(s.read()),10);
 assert.equal(s.read().issueKey,issue.key);
});
test('Portable B1: strict input rejects identity injection, extra keys, URLs and malformed commands atomically',()=>{
 const s=createPortableReviewSession(issue);add(s,'Validate input shape');
 const before=s.read();
 for(const c of [
 {type:'addRequirement',expectedRevision:1,title:'Valid title',actor:'account:1'},
 {type:'addRequirement',expectedRevision:1,title:'Valid title',mandatory:'true'},
 {type:'addRequirement',expectedRevision:1,title:'x'.repeat(181)},
 {type:'addEvidence',expectedRevision:1,requirementId:'RQ-01',title:'Evidence',result:'passed',url:'https://example.com'},
 {type:'publishVersion',expectedRevision:1,requirementId:'RQ-01',title:'Changed title',issueId:'999'},
 {type:'approve',expectedRevision:1,actor:'account:1'},
 {type:'reject',expectedRevision:1,note:'x'},
 {type:'unknown',expectedRevision:1}
 ]){assert.throws(()=>s.command(c),/PORTABLE_INPUT_INVALID/);assert.deepEqual(s.read(),before);}
 assert.throws(()=>s.command({type:'addRequirement',expectedRevision:0,title:'Another title'}),/CONFLICT/);
 assert.deepEqual(s.read(),before);
});
test('Portable B1: issue binding requires exact context shape but is not authorization',()=>{
 for(const i of [{...issue,accountId:'x'},{...issue,key:'OTHER-7'},{...issue,id:'abc'},{...issue,projectKey:''},null])
  assert.throws(()=>createPortableReviewSession(i),/PORTABLE_INPUT_INVALID/);
 const source={...issue};const s=createPortableReviewSession(source);source.key='QA-8';
 assert.equal(s.read().issueKey,'QA-7');
});
test('Portable B1: independent volatile sessions, detached snapshots and disposal',()=>{
 const a=createPortableReviewSession(issue),b=createPortableReviewSession(issue);
 const result=add(a,'First requirement');result.requirements[0].title='tampered';
 const snapshot=a.read();snapshot.events.length=0;
 assert.equal(a.read().requirements[0].title,'First requirement');
 assert.equal(a.read().events.length,1);assert.equal(b.read().revision,0);
 a.dispose();assert.throws(()=>a.read(),/PORTABLE_SESSION_CLOSED/);
 assert.throws(()=>a.command({type:'approve',expectedRevision:1}),/PORTABLE_SESSION_CLOSED/);
 assert.equal(b.read().revision,0);
});
test('Portable B1: bounded requirements and approval guard preserve state',()=>{
 const s=createPortableReviewSession(issue);
 assert.throws(()=>send(s,'approve'),/APPROVAL_BLOCKED/);
 for(let n=0;n<PORTABLE_MAX_REQUIREMENTS;n++)add(s,'Requirement '+n);
 const before=s.read();
 assert.throws(()=>add(s,'One too many'),/PORTABLE_SESSION_LIMIT/);
 assert.deepEqual(s.read(),before);
});
