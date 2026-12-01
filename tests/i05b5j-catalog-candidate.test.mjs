import test from 'node:test';
import assert from 'node:assert/strict';
import { createCatalogReview,applyCatalogCommand,assertCatalogReview,validateCatalogCommand,CATALOG_SUMMARY,CATALOG_REQUIREMENTS,CATALOG_EVIDENCE } from '../src/privacy/catalog-candidate.js';
import { applyCommand, summarize } from '../src/domain.js';
import { planRevalidation } from '../src/revalidation-planner.js';
const fresh=()=>createCatalogReview({id:'123',key:'QA-123',summary:'private@example.invalid',projectId:'42',projectKey:'QA',accountId:'synthetic:person'});
const cmd=(r,type,props={})=>applyCatalogCommand(r,{type,expectedRevision:r.revision,...props});
function approved(){
 let r=fresh();
 for(const i of [0,2,4])r=cmd(r,'addRequirement',{title:CATALOG_REQUIREMENTS[i]});
 for(let i=1;i<=3;i++)r=cmd(r,'addEvidence',{requirementId:'RQ-0'+i,title:CATALOG_EVIDENCE[0],result:'passed'});
 return cmd(r,'approve',{note:'Current evidence reviewed'});
}
test('Catalog does not copy live summary or account fields',()=>{const r=fresh();assert.equal(r.summary,CATALOG_SUMMARY);assert.ok(!JSON.stringify(r).includes('private@example.invalid'));assert.ok(!JSON.stringify(r).includes('synthetic:person'));assert.equal(assertCatalogReview(r),true);});
test('Catalog preserves 3/3 approval, targeted recovery, explicit reapproval',()=>{
 let r=approved();assert.equal(summarize(r).status,'approved');
 r=cmd(r,'publishVersion',{requirementId:'RQ-01',title:CATALOG_REQUIREMENTS[1]});
 assert.equal(summarize(r).covered,2);assert.equal(planRevalidation(r).minimumActions,2);assert.equal(planRevalidation(r).retainedEvidence.length,2);
 r=cmd(r,'addEvidence',{requirementId:'RQ-01',title:CATALOG_EVIDENCE[1],result:'passed'});
 assert.equal(summarize(r).covered,3);assert.equal(summarize(r).status,'revalidation');assert.equal(planRevalidation(r).minimumActions,1);
 r=cmd(r,'approve');assert.equal(r.revision,10);assert.equal(summarize(r).status,'approved');assert.equal(planRevalidation(r).minimumActions,0);assert.equal(r.events.length,11);
});
test('Catalog rejects arbitrary text, URLs, caller actor and unknown properties',()=>{
 const bad=[
 {type:'addRequirement',title:'private@example.invalid'},
 {type:'addRequirement',title:CATALOG_REQUIREMENTS[0],accountId:'synthetic:person'},
 {type:'publishVersion',requirementId:'RQ-01',title:'Private name'},
 {type:'addEvidence',requirementId:'RQ-01',title:CATALOG_EVIDENCE[0],result:'passed',url:'https://example.invalid'},
 {type:'addEvidence',requirementId:'RQ-01',title:'Private name',result:'passed'},
 {type:'approve',note:'Private name'},{type:'reject',note:'Private name'},
 {type:'approve',actor:'synthetic:person'},{type:'approve',extra:true}
 ];
 for(const v of bad)assert.throws(()=>validateCatalogCommand({expectedRevision:0,...v}),/CATALOG_POLICY_REJECTED/);
});
test('Catalog rejects nominal historical review without mutating it',()=>{
 const r=applyCommand(fresh(),{type:'addRequirement',expectedRevision:0,title:CATALOG_REQUIREMENTS[0]},'synthetic:person');
 const before=structuredClone(r);assert.throws(()=>cmd(r,'approve'),/MINIMAL_ACTOR_BASELINE_REQUIRED/);assert.deepEqual(r,before);
});
test('Catalog checks persisted content, not only incoming command',()=>{
 for(const mutate of [r=>r.summary='private@example.invalid',r=>{r.requirements[0].versions[0].title='Private name';},r=>r.evidence[0].url='https://example.invalid',r=>r.approvals[0].note='Private name',r=>r.events[0].description='Private name',r=>r.extra='Private name']){
 const r=approved();mutate(r);const before=structuredClone(r);assert.throws(()=>assertCatalogReview(r));assert.deepEqual(r,before);
 }
});
test('Catalog retains domain rejection and stale revision checks',()=>{
 let r=cmd(fresh(),'addRequirement',{title:CATALOG_REQUIREMENTS[0]});
 assert.throws(()=>cmd(r,'approve'),/APPROVAL_BLOCKED/);
 assert.throws(()=>applyCatalogCommand(r,{type:'reject',expectedRevision:0,note:'Evidence insufficient'}),/CONFLICT/);
 r=cmd(r,'reject',{note:'Evidence insufficient'});assert.equal(summarize(r).status,'rejected');assert.equal(assertCatalogReview(r),true);
});
