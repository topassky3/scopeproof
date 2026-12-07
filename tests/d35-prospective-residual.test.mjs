import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {blankReview} from '../src/domain.js';
import {applyMinimalCommand} from '../src/privacy/minimal-operation.js';
import {inspectProspectiveResidual} from '../src/privacy/prospective-residual.js';
const id='synthetic:private-123',mail='qa-sentinel@example.test';
const issue={id:'123',key:'QA-123',summary:'Synthetic review',projectId:'42',projectKey:'QA'};
function candidate({summary=issue.summary,title='Synthetic requirement',url='',note='Synthetic approval',versionTitle}={}){
 let r=blankReview({...issue,summary});
 const cmd=(type,props)=>{r=applyMinimalCommand(r,{type,expectedRevision:r.revision,...props});};
 cmd('addRequirement',{title});
 if(versionTitle)cmd('publishVersion',{requirementId:'RQ-01',title:versionTitle});
 cmd('addEvidence',{requirementId:'RQ-01',title:'Passing synthetic evidence',result:'passed',url});
 cmd('approve',{note});
 return {key:'review:123',value:{review:r,projectId:'42',issueKey:'QA-123',revision:String(r.revision),token:randomUUID()},reviewCount:1,knownIdentifiers:[id]};
}
test('D35 D2: clean candidate remains held, never implies anonymity or authority',()=>{
 const input=candidate(),before=structuredClone(input),out=inspectProspectiveResidual(input);
 assert.equal(out.inspectionFinished,true);assert.equal(out.status,'held');
 for(const k of ['anonymous','releaseReady','reportEligible','writeAuthorized'])assert.equal(out[k],false);
 assert.ok(out.holds.includes('OTHER_PERSONAL_DATA_NOT_EXCLUDED'));assert.deepEqual(input,before);
 assert.equal(out.counts.summary.knownIdentifierFields,0);
});
test('D35 D2: known identifiers and emails counted by field without leaking values',()=>{
 const out=inspectProspectiveResidual(candidate({summary:id+' '+mail,title:'Requirement '+id,note:'Contact '+mail}));
 assert.equal(out.counts.summary.knownIdentifierFields,1);assert.equal(out.counts.summary.emailFields,1);
 assert.equal(out.counts.requirementTitles.knownIdentifierFields,1);assert.equal(out.counts.versionTitles.knownIdentifierFields,1);
 assert.equal(out.counts.decisionNotes.emailFields,1);
 assert.ok(!JSON.stringify(out).includes(id));assert.ok(!JSON.stringify(out).includes(mail));
});
test('D35 D2: historical title remains detected after a new version',()=>{
 const out=inspectProspectiveResidual(candidate({title:'Requirement '+id,versionTitle:'New safe title'}));
 assert.equal(out.counts.requirementTitles.knownIdentifierFields,0);assert.equal(out.counts.versionTitles.knownIdentifierFields,1);
});
test('D35 D2: case and Unicode compatibility normalization',()=>{
 const out=inspectProspectiveResidual(candidate({summary:'ＳＹＮＴＨＥＴＩＣ:PRIVATE-123'}));
 assert.equal(out.counts.summary.knownIdentifierFields,1);
});
test('D35 D2: percent encoded identifiers and email up to three rounds',()=>{
 const encoded=encodeURIComponent(encodeURIComponent(id+' '+mail));
 const out=inspectProspectiveResidual(candidate({summary:encoded}));
 assert.equal(out.counts.summary.knownIdentifierFields,1);assert.equal(out.counts.summary.emailFields,1);
 assert.equal(out.inspectionFinished,true);
});
test('D35 D2: malformed encoding does not silently discard valid runs',()=>{
 const out=inspectProspectiveResidual(candidate({summary:'%ZZ '+encodeURIComponent(id)}));
 assert.equal(out.counts.summary.knownIdentifierFields,1);assert.equal(out.counts.summary.decodeFailureFields,1);
 assert.equal(out.inspectionFinished,false);
});
test('D35 D2: decoding budget exhaustion is held',()=>{
 let s=id;for(let i=0;i<5;i++)s=encodeURIComponent(s);
 const out=inspectProspectiveResidual(candidate({summary:s}));
 assert.equal(out.counts.summary.decodeLimitFields,1);assert.equal(out.inspectionFinished,false);
});
test('D35 D2: URL query, fragment and credential names are flagged, never fetched',()=>{
 const url='https://example.test/test?email='+encodeURIComponent(mail)+'&access_token=synthetic-value#part';
 const out=inspectProspectiveResidual(candidate({url}));
 const c=out.counts.evidenceUrls;
 assert.equal(c.linkFields,1);assert.equal(c.emailFields,1);assert.equal(c.queryOrFragmentFields,1);assert.equal(c.credentialFields,1);
 assert.ok(!JSON.stringify(out).includes('synthetic-value'));
});
test('D35 D2: ordinary link is a review signal, not a personal data verdict',()=>{
 const out=inspectProspectiveResidual(candidate({url:'https://example.test/test'}));
 assert.equal(out.counts.evidenceUrls.linkFields,1);assert.equal(out.counts.evidenceUrls.credentialFields,0);
 assert.ok(out.holds.includes('LINK_CONTENT_REVIEW'));assert.equal(out.anonymous,false);
});
test('D35 D2: empty identity context remains explicit; duplicates not counted twice',()=>{
 const input=candidate();input.knownIdentifiers=[];let out=inspectProspectiveResidual(input);
 assert.ok(out.holds.includes('KNOWN_IDENTIFIER_CONTEXT_EMPTY'));
 input.knownIdentifiers=[id,id.toUpperCase()];out=inspectProspectiveResidual(input);assert.equal(out.knownIdentifiers,1);
});
test('D35 D2: oversized field is held without truncation or mutation',()=>{
 const input=candidate({summary:'x'.repeat(8193)+id}),before=structuredClone(input);
 const out=inspectProspectiveResidual(input);
 assert.equal(out.counts.summary.fieldBudgetExceeded,1);assert.equal(out.inspectionFinished,false);assert.deepEqual(input,before);
});
test('D35 D2: malformed record and comparison terms fail closed with fixed codes',()=>{
 const input=candidate();input.value.review.events[0].actor=id;
 let out=inspectProspectiveResidual(input);assert.equal(out.inspectionFinished,false);assert.ok(out.holds.includes('RESIDUAL_INPUT_INVALID'));assert.ok(!JSON.stringify(out).includes(id));
 const valid=candidate();valid.knownIdentifiers=Array.from({length:101},()=>id);
 out=inspectProspectiveResidual(valid);assert.ok(out.holds.includes('RESIDUAL_INPUT_INVALID'));
});
