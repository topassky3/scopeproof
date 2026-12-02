import test from 'node:test';
import assert from 'node:assert/strict';
import { createEvaluationSession, SESSION_MAX_REVISIONS } from '../src/privacy/evaluation-session.js';
import { summarize } from '../src/domain.js';
import { planRevalidation } from '../src/revalidation-planner.js';
import { CATALOG_REQUIREMENTS, CATALOG_EVIDENCE } from '../src/privacy/catalog-candidate.js';

const cmd=(s,type,props={})=>s.command({type,expectedRevision:s.read().revision,...props});
const requirement=(s,index=0)=>cmd(s,'addRequirement',{title:CATALOG_REQUIREMENTS[index],mandatory:true});
const evidence=(s,id,index=0)=>cmd(s,'addEvidence',{requirementId:id,title:CATALOG_EVIDENCE[index],result:'passed',url:''});

test('synthetic session reproduces the complete selective revalidation workflow',()=>{
 const s=createEvaluationSession();
 for(const i of [0,2,4]) requirement(s,i);
 for(const id of ['RQ-01','RQ-02','RQ-03']) evidence(s,id);
 let r=cmd(s,'approve',{note:'Current evidence reviewed'});
 assert.equal(r.revision,7);assert.equal(summarize(r).status,'approved');
 r=cmd(s,'publishVersion',{requirementId:'RQ-02',title:CATALOG_REQUIREMENTS[3]});
 assert.equal(summarize(r).covered,2);assert.equal(summarize(r).status,'revalidation');
 assert.equal(planRevalidation(r).retainedEvidence.length,2);
 assert.throws(()=>cmd(s,'approve'),/APPROVAL_BLOCKED/);
 r=evidence(s,'RQ-02',3);
 assert.equal(summarize(r).covered,3);assert.equal(summarize(r).status,'revalidation');
 r=cmd(s,'approve');
 assert.equal(r.revision,10);assert.equal(r.approvals.length,2);assert.equal(r.evidence.length,4);
 assert.equal(r.events.length,11);assert.equal(summarize(r).status,'approved');
 assert.equal(planRevalidation(r).minimumActions,0);
});

test('sessions do not share state and a new instance starts empty',()=>{
 const a=createEvaluationSession(), b=createEvaluationSession();
 requirement(a);assert.equal(a.read().revision,1);assert.equal(b.read().revision,0);
 assert.equal(createEvaluationSession().read().revision,0);
 assert.equal(a.read().issueKey,'DEMO-1');
 assert.throws(()=>createEvaluationSession({issueKey:'JQA-1'}),/EVALUATION_SYNTHETIC_ONLY/);
});

test('snapshots cannot mutate the session and disposal blocks further access',()=>{
 const s=createEvaluationSession();const result=requirement(s);
 result.requirements[0].title='tampered';s.read().requirements.length=0;
 assert.equal(s.read().requirements[0].title,CATALOG_REQUIREMENTS[0]);
 s.dispose();s.dispose();assert.throws(()=>s.read(),/EVALUATION_SESSION_CLOSED/);
 assert.throws(()=>s.command({type:'approve',expectedRevision:1}),/EVALUATION_SESSION_CLOSED/);
});

test('invalid catalog inputs and stale revisions leave the session unchanged',()=>{
 const s=createEvaluationSession();requirement(s);const before=s.read();
 for(const c of [
  {type:'addRequirement',expectedRevision:1,title:'private@example.invalid'},
  {type:'addRequirement',expectedRevision:1,title:CATALOG_REQUIREMENTS[0],accountId:'synthetic:person'},
  {type:'addEvidence',expectedRevision:1,requirementId:'RQ-01',title:CATALOG_EVIDENCE[0],result:'passed',url:'https://example.invalid'},
  {type:'reject',expectedRevision:1,note:'Private name'},
  {type:'addRequirement',expectedRevision:0,title:CATALOG_REQUIREMENTS[0]}
 ]) {assert.throws(()=>s.command(c));assert.deepEqual(s.read(),before);}
});

test('session revision cap rejects writes without changing state',()=>{
 const s=createEvaluationSession();requirement(s);
 for(let i=1;i<SESSION_MAX_REVISIONS;i++) cmd(s,'publishVersion',{requirementId:'RQ-01',title:CATALOG_REQUIREMENTS[i%2]});
 const before=s.read();assert.equal(before.revision,SESSION_MAX_REVISIONS);
 assert.throws(()=>cmd(s,'reject',{note:'Evidence insufficient'}),/EVALUATION_SESSION_LIMIT/);
 assert.deepEqual(s.read(),before);
});
