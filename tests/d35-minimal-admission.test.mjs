import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { blankReview, applyCommand, summarize } from '../src/domain.js';
import { applyMinimalCommand } from '../src/privacy/minimal-operation.js';
import { assertMinimalAdmissionBudget, inspectMinimalAdmission, MINIMAL_ADMISSION_LIMITS as limits } from '../src/privacy/minimal-admission.js';
import { MAX_REVIEW_BYTES } from '../src/review-store.js';

const fresh = () => blankReview({ id:'123', key:'QA-123', summary:'Synthetic review', projectId:'42', projectKey:'QA' });
const command = (r,type,props={}) => applyMinimalCommand(r,{ type, expectedRevision:r.revision, ...props });
const first = () => command(fresh(),'addRequirement',{title:'Synthetic requirement'});
const wrap = review => JSON.parse(JSON.stringify({ projectId:review.projectId, issueKey:review.issueKey,
  revision:String(review.revision), token:randomUUID(), review }));
const check = (value,reviewCount=1,key='review:123') => inspectMinimalAdmission({key,value,reviewCount});
const invalid = /MINIMAL_ADMISSION_RECORD_INVALID/;
const budget = /MINIMAL_ADMISSION_BUDGET/;

test('D35 C1A: accepts prospective marker record, counts only, immutable input',()=>{
  const value=wrap(first()), before=structuredClone(value);
  const result=check(value);
  assert.deepEqual(result,{reviewCount:1,operationCount:1,bytes:Buffer.byteLength(JSON.stringify(value),'utf8')});
  assert.ok(Object.isFrozen(result));
  assert.deepEqual(value,before);
});
test('D35 C1A: independent resource bounds, not named actor limits',()=>{
  assert.equal(limits.bytesPerReview,MAX_REVIEW_BYTES);
  assert.ok(limits.operationsPerReview>25);
  assert.doesNotThrow(()=>assertMinimalAdmissionBudget({reviewCount:limits.reviews,operationCount:limits.operationsPerReview,bytes:limits.bytesPerReview}));
  for(const v of [0,-1,1.5,NaN,Infinity,'1',undefined]){
    for(const field of ['reviewCount','operationCount','bytes']){
      assert.throws(()=>assertMinimalAdmissionBudget({...{reviewCount:1,operationCount:1,bytes:1},[field]:v}),budget);
    }
  }
  for(const [field,max] of [['reviewCount',limits.reviews],['operationCount',limits.operationsPerReview],['bytes',limits.bytesPerReview]]){
    assert.throws(()=>assertMinimalAdmissionBudget({...{reviewCount:1,operationCount:1,bytes:1},[field]:max+1}),budget);
  }
});
test('D35 C1A: registry count is a required post-write bound',()=>{
  assert.throws(()=>check(wrap(first()),0),budget);
  assert.throws(()=>check(wrap(first()),limits.reviews+1),budget);
  assert.equal(check(wrap(first()),limits.reviews).reviewCount,limits.reviews);
});
test('D35 C1A: refuses named history without mutation',()=>{
  const value=wrap(applyCommand(fresh(),{type:'addRequirement',expectedRevision:0,title:'Synthetic requirement'},'synthetic:person'));
  const before=structuredClone(value);
  assert.throws(()=>check(value),invalid);assert.deepEqual(value,before);
});
test('D35 C1A: refuses mixed, erased, malformed and missing actor',()=>{
  for(const actor of ['synthetic:person','privacy-erased','operation/not-a-uuid',undefined]){
    const value=wrap(first());value.review.events[0].actor=actor;
    assert.throws(()=>check(value),invalid);
  }
});
test('D35 C1A: refuses uncommitted blank and revision-count mismatch',()=>{
  assert.throws(()=>check(wrap(fresh())),invalid);
  const value=wrap(first());value.revision='2';value.review.revision=2;
  assert.throws(()=>check(value),invalid);
});
test('D35 C1A: wrapper identity and receipt must match',()=>{
  assert.throws(()=>check(wrap(first()),1,'review:124'),invalid);
  for(const [field,bad] of [['projectId','43'],['issueKey','QA-124'],['revision','01'],['token','not-a-uuid']]){
    const value=wrap(first());value[field]=bad;assert.throws(()=>check(value),invalid);
  }
});
test('D35 C1A: closed schema refuses unexpected identity fields',()=>{
  for(const pick of [v=>v,v=>v.review,v=>v.review.requirements[0],v=>v.review.requirements[0].versions[0],v=>v.review.events[0]]){
    const value=wrap(first());pick(value).accountId='synthetic:person';
    assert.throws(()=>check(value),invalid);
  }
});
test('D35 C1A: byte bound measures UTF-8, not JS character count',()=>{
  const value=wrap(first());value.review.summary='é'.repeat(limits.bytesPerReview/2);
  assert.ok(JSON.stringify(value).length<limits.bytesPerReview);
  assert.throws(()=>check(value),budget);
});
test('D35 C1A: malformed input fails with fixed error',()=>{
  for(const value of [null,[],{},'record',{review:null}])assert.throws(()=>check(value),invalid);
});
test('D35 C1A: secondary revalidation event does not consume another operation',()=>{
  let r=first();
  r=command(r,'addEvidence',{requirementId:'RQ-01',title:'Synthetic test',result:'passed'});
  r=command(r,'approve');
  r=command(r,'publishVersion',{requirementId:'RQ-01',title:'Changed synthetic requirement'});
  assert.equal(summarize(r).status,'revalidation');assert.equal(r.events.length,5);
  assert.equal(check(wrap(r)).operationCount,4);
});
test('D35 C1A: permitted text is not classified as anonymous',()=>{
  const r=first();r.summary='Synthetic residual text';
  const result=check(wrap(r));assert.deepEqual(Object.keys(result).sort(),['bytes','operationCount','reviewCount']);
});
