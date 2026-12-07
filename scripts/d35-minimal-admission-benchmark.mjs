// D3.5C.1D — reproducible local CPU measurement, NOT Forge latency.
// One deterministic operation shape (one requirement, repeated version edits).
// No production data, network, deployment, timings asserted or npm dependencies.
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { randomUUID } from 'node:crypto';
import { blankReview } from '../src/domain.js';
import { applyMinimalCommand } from '../src/privacy/minimal-operation.js';
import { inspectMinimalAdmission, MINIMAL_ADMISSION_LIMITS } from '../src/privacy/minimal-admission.js';
const issue={id:'123',key:'QA-123',summary:'Synthetic benchmark',projectId:'42',projectKey:'QA'};
const wrap=review=>({projectId:review.projectId,issueKey:review.issueKey,revision:String(review.revision),token:randomUUID(),review});
const check=value=>inspectMinimalAdmission({key:'review:123',value,reviewCount:1});
const samples=[];
let review=blankReview(issue);
for(let n=1;n<=257;n++){
 review=applyMinimalCommand(review,n===1?{type:'addRequirement',title:'Synthetic initial',expectedRevision:0}:
  {type:'publishVersion',requirementId:'RQ-01',title:'Synthetic version '+n,expectedRevision:n-1});
 if([16,64,128,256].includes(n)){
  const value=wrap(review);check(value); // warmup
  const timings=[];
  for(let repeat=0;repeat<7;repeat++){
   const start=performance.now();const result=check(value);timings.push(performance.now()-start);
   assert.equal(result.operationCount,n);
  }
  timings.sort((a,b)=>a-b);
  samples.push({operations:n,bytes:Buffer.byteLength(JSON.stringify(value),'utf8'),
    repetitions:timings.length,min_ms:timings[0],median_ms:timings[3],max_ms:timings.at(-1)});
 }
}
assert.equal(MINIMAL_ADMISSION_LIMITS.operationsPerReview,256);
assert.throws(()=>check(wrap(review)),/MINIMAL_ADMISSION_BUDGET/);
console.log(JSON.stringify({phase:'D3.5C.1D',node:process.version,platform:process.platform,arch:process.arch,
 scope:'local admission replay only; no network or transaction latency',samples,overflow257:'PASS'},null,2));
