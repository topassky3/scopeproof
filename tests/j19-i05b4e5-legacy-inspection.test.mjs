import test from 'node:test';
import assert from 'node:assert/strict';
import {blankReview,applyCommand} from '../src/domain.js';
import {inspectLegacyCandidates} from '../src/privacy/legacy-inspection.js';
import {auditAllowedForWriteMode} from '../src/privacy/actor-mode.js';
const key='review:123';
const issue={id:'123',key:'QA-123',summary:'Synthetic issue',projectId:'42',projectKey:'QA'};
const old=blankReview(issue);
const next=applyCommand(old,{type:'addRequirement',title:'Synthetic requirement',expectedRevision:0},'synthetic:account');
const wrap=r=>({projectId:r.projectId,issueKey:r.issueKey,revision:String(r.revision),token:'synthetic-token',review:r});
const io=(legacy,ces)=>({listPage:async(source)=>{assert.equal(source,'legacy');return {keys:[key]};},read:async(source,k)=>{assert.equal(k,key);return structuredClone(source==='legacy'?legacy:ces);}});
test('legacy inspection only in frozen mode',()=>{for(const mode of ['disabled','managed'])assert.equal(auditAllowedForWriteMode(mode,'legacy-inspection'),false);assert.equal(auditAllowedForWriteMode('frozen','legacy-inspection'),true);});
test('contained history does not authorize cleanup or reporting',async()=>{
 const r=await inspectLegacyCandidates(io({review:old},wrap(next)));assert.equal(r.counts.contained,1);assert.equal(r.observationsComplete,true);assert.equal(r.cleanupAuthorized,false);assert.equal(r.reportEligible,false);assert.equal(r.releaseReady,false);assert.equal(r.completeInstallation,false);assert.ok(!JSON.stringify(r).includes(key));assert.ok(!JSON.stringify(r).includes('synthetic:account'));
});
test('divergent history remains held',async()=>{
 const other=applyCommand(old,{type:'addRequirement',title:'Different requirement',expectedRevision:0},'synthetic:account');
 const r=await inspectLegacyCandidates(io({review:other},wrap(next)));assert.equal(r.counts.divergent,1);assert.equal(r.holds.DIVERGENT_HISTORY,1);assert.equal(r.cleanupAuthorized,false);
});
test('legacy-only and missing listed records remain held',async()=>{
 const r=await inspectLegacyCandidates(io({review:old},null));assert.equal(r.counts.copyRequired,1);
 const m=await inspectLegacyCandidates(io(null,wrap(next)));assert.equal(m.counts.missing,1);assert.equal(m.observationsComplete,false);
});
test('observed change and invalid wrapper fail closed',async()=>{
 const a=io({review:old},wrap(next));let n=0;const read=a.read;a.read=async(s,k)=>s==='ces'&&++n===2?wrap(old):read(s,k);
 const r=await inspectLegacyCandidates(a);assert.equal(r.counts.changed,1);assert.equal(r.counts.contained,0);assert.equal(r.observationsComplete,false);
 const b=await inspectLegacyCandidates(io({review:old},{...wrap(next),token:''}));assert.equal(b.counts.invalid,1);assert.equal(b.observationsComplete,false);
});
test('pagination deduplicates and rejects repeated cursors',async()=>{
 const a=io({review:old},wrap(next));a.listPage=async(s,c)=>c?{keys:[key]}:{keys:[key],nextCursor:'p2'};
 const r=await inspectLegacyCandidates(a);assert.equal(r.counts.listedEntries,2);assert.equal(r.counts.uniqueKeys,1);assert.equal(r.counts.contained,1);
 a.listPage=async()=>({keys:[key],nextCursor:'repeat'});const b=await inspectLegacyCandidates(a);assert.equal(b.scanFinished,false);assert.equal(b.holds.CURSOR_INVALID,1);
});
test('empty discovery is not completeness proof',async()=>{
 const r=await inspectLegacyCandidates({listPage:async()=>({keys:[]}),read:async()=>{throw Error('unexpected');}});assert.equal(r.scanFinished,true);assert.equal(r.completeInstallation,false);assert.equal(r.cleanupAuthorized,false);
});
