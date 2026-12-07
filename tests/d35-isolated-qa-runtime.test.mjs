import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {createIsolatedQaRuntime} from '../src/privacy/isolated-qa-runtime.js';
import {CONTROL_KEY} from '../src/privacy/managed-writes.js';
import {planRevalidation} from '../src/revalidation-planner.js';
import {buildReviewIntelligence} from '../src/shared/review-intelligence.js';
import {buildReportDiagnostic,buildJsonReport} from '../src/features/reports/report-intelligence.js';
import {buildMinimizedPdfDefinition} from '../src/features/reports/minimized-pdf-candidate.mjs';
const J='scopeproof-privacy-job',R='scopeproof-review',A='synthetic:tester-a',B='synthetic:tester-b',D='synthetic:denied-user';
const issue={id:'1',key:'QA-1',projectId:'42',projectKey:'QA',summary:'Synthetic review'};
const texts=['Synthetic review','Requirement 1','Requirement 2','Requirement 3','Updated requirement','Passing evidence','Replacement evidence','Explicit approval','Explicit reapproval','Rejected for review'];
function fixture(installation='synthetic:test-a'){
 const maps={kvs:new Map(),[J]:new Map(),[R]:new Map()};let reads=0,txs=0,hook,enabled=true,edit=true;
 class Filter{constructor(){this.c=[];}and(k,v){this.c.push([k,v]);return this;}}
 const FilterConditions={equalTo:v=>({eq:v}),notExists:()=>({missing:true})};
 function entity(n){return {async get(k){reads++;return structuredClone(maps[n].get(k));},query(){let start=0,size=40;const q={index(){return q;},limit(v){size=v;return q;},cursor(v){start=Number(v);return q;},async getMany(){reads++;const keys=[...maps[n].keys()].sort();return {results:keys.slice(start,start+size).map(key=>({key})),nextCursor:start+size<keys.length?String(start+size):undefined};}};return q;}};}
 const kvs={...entity('kvs'),entity,transact(){const ops=[];const t={set(k,v,o){ops.push({k,v,o});return t;},check(k,o){ops.push({k,o});return t;},async execute(){txs++;if(hook){const f=hook;hook=undefined;await f();}for(const {k,o} of ops){const old=maps[o.entityName].get(k);if(!o.conditions.c.every(([key,p])=>p.missing?old?.[key]===undefined:old?.[key]===p.eq))throw Error('condition');}for(const {k,v,o} of ops)if(v!==undefined)maps[o.entityName].set(k,structuredClone(v));}};return t;}};
 const deps={offline:true,scope:{installation,projectId:'42',projectKey:'QA'},env:{SCOPEPROOF_ACTOR_MODE:'named',SCOPEPROOF_PRIVACY_WRITE_MODE:'frozen',SCOPEPROOF_PRIVACY_MODE:'disabled',SCOPEPROOF_BOOTSTRAP_MODE:'disabled',SCOPEPROOF_OFFLINE_QA:'d35-v1'},authorizeOperator:async stage=>enabled||stage.startsWith('close'),lookupIssue:async(c,k)=>c.accountId!==D&&k===issue.key?{...issue}:null,lookupIssueById:async(c,i)=>c.accountId!==D&&i===issue.id?{...issue}:null,authorizeProject:async c=>c.accountId!==D?{id:'42',key:'QA'}:null,canEdit:async()=>edit,kvs,Filter,FilterConditions,approvedText:texts,knownIdentifiers:[A,B,D]};
 const rt=createIsolatedQaRuntime(deps);
 return {deps,rt,maps,reads:()=>reads,txs:()=>txs,intercept:f=>{hook=f;},enable:v=>{enabled=v;},edit:v=>{edit=v;}};
}
const call=(f,name,payload,accountId=A)=>f.rt.invoke(name,{context:{accountId},payload});
const get=(f,actor=A)=>call(f,'getReview',{issueKey:'QA-1'},actor);
const cmd=(f,expectedRevision,c,actor=A)=>call(f,'command',{issueKey:'QA-1',command:{expectedRevision,...c}},actor);
const add={type:'addRequirement',title:'Requirement 1'};
const snapshot=f=>structuredClone(Object.fromEntries(Object.entries(f.maps).map(([k,m])=>[k,[...m]])));
test('D35 D5A: conflicting selectors and missing offline authority deny before storage',async()=>{
 const f=fixture();assert.throws(()=>createIsolatedQaRuntime({...f.deps,offline:false}),/CONFIGURATION/);
 assert.throws(()=>createIsolatedQaRuntime({...f.deps,env:{...f.deps.env,SCOPEPROOF_JUDGE_AUTHORITY:'x'}}),/CONFIGURATION/);
 f.enable(false);await assert.rejects(()=>f.rt.initialize(),/AUTHORITY/);assert.equal(f.reads(),0);assert.equal(f.txs(),0);
});
test('D35 D5A: initialization refuses existing legacy, unknown, and nominal copies without mutation',async()=>{
 for(const [n,k] of [['kvs','review:1'],[R,'review:1'],[J,'unknown-key'],[J,CONTROL_KEY]]){
  const f=fixture();f.maps[n].set(k,{private:'sentinel'});const before=snapshot(f);
  await assert.rejects(()=>f.rt.initialize(),/NOT_EMPTY/);assert.deepEqual(snapshot(f),before);assert.equal(f.txs(),0);
 }
});
test('D35 D5A: exact initialization, no reinitialization, explicit terminal closure',async()=>{
 const f=fixture();assert.equal((await f.rt.initialize()).initialized,true);
 await assert.rejects(()=>f.rt.initialize(),/NOT_EMPTY/);
 await cmd(f,0,add);const history=structuredClone([...f.maps[R]]);
 f.enable(false);assert.equal((await f.rt.close()).closed,true);
 assert.equal((await f.rt.close()).closed,true);f.enable(true);
 await assert.rejects(()=>cmd(f,1,{type:'addRequirement',title:'Requirement 2'}),/HELD/);
 await assert.rejects(()=>f.rt.initialize(),/NOT_EMPTY/);assert.deepEqual([...f.maps[R]],history);
});
test('D35 D5A: denied issue, edit, identity and payload extra fields before storage',async()=>{
 const f=fixture();await f.rt.initialize();const reads=f.reads(),txs=f.txs();
 await assert.rejects(()=>get(f,D),/HELD/);
 await assert.rejects(()=>get(f,'synthetic:unknown'),/HELD/);
 f.edit(false);await assert.rejects(()=>cmd(f,0,add),/HELD/);
 await assert.rejects(()=>call(f,'command',{issueKey:'QA-1',command:{...add,expectedRevision:0},actor:B}),/HELD/);
 assert.equal(f.reads(),reads);assert.equal(f.txs(),txs);
});
test('D35 D5A: unapproved text, nonempty URL and extra command fields refused without storage',async()=>{
 const f=fixture();await f.rt.initialize();const reads=f.reads(),txs=f.txs();
 for(const c of [{...add,title:'private@example.test'},{...add,actor:B},{type:'addEvidence',requirementId:'RQ-01',title:'Passing evidence',result:'passed',url:'https://example.test'}])await assert.rejects(()=>cmd(f,0,c),/HELD/);
 assert.equal(f.reads(),reads);assert.equal(f.txs(),txs);
});
test('D35 D5A: persistent original workflow, reload, two actors, minimized JSON and PDF parity',async()=>{
 const f=fixture();await f.rt.initialize();
 const steps=[...Array.from({length:3},(_,i)=>({type:'addRequirement',title:'Requirement '+(i+1)})),...Array.from({length:3},(_,i)=>({type:'addEvidence',requirementId:'RQ-0'+(i+1),title:'Passing evidence',result:'passed'})),{type:'approve',note:'Explicit approval'},{type:'publishVersion',requirementId:'RQ-01',title:'Updated requirement'},{type:'addEvidence',requirementId:'RQ-01',title:'Replacement evidence',result:'passed'},{type:'approve',note:'Explicit reapproval'}];
 for(let i=0;i<steps.length;i++){
  const out=await cmd(f,i,steps[i],i%2?B:A);f.rt=createIsolatedQaRuntime(f.deps);
  const reloaded=await get(f);assert.deepEqual(out.review,reloaded.review);
  if(i===7){assert.equal(out.derived.covered,2);assert.equal(out.derived.status,'revalidation');assert.equal(planRevalidation(out.review).minimumActions,2);
   const d=buildReportDiagnostic(buildReviewIntelligence(out.review)),at='2026-12-07T00:00:00.000Z';
   const j=buildJsonReport(out.review,out.derived,d,at,'minimized'),pdf=buildMinimizedPdfDefinition(out.review,out.derived,at,d);
   assert.equal(j.coverage.covered,2);assert.ok(JSON.stringify(pdf.content).includes('Minimum operations: 2'));}
  if(i===8)assert.equal(out.derived.status,'revalidation');
  if(i===6||i===9)assert.equal(out.derived.status,'approved');
 }
 assert.equal((await call(f,'listReviews',{projectKey:'QA'})).length,1);
 assert.ok(!JSON.stringify(snapshot(f)).includes(A));assert.ok(!JSON.stringify(snapshot(f)).includes(B));
});
test('D35 D5A: concurrent command one winner, close fences prepared transaction',async()=>{
 const f=fixture();await f.rt.initialize();
 const results=await Promise.allSettled([cmd(f,0,add,A),cmd(f,0,add,B)]);assert.equal(results.filter(x=>x.status==='fulfilled').length,1);
 f.intercept(()=>f.rt.close());await assert.rejects(()=>cmd(f,1,{type:'addRequirement',title:'Requirement 2'}),/OUTCOME_UNKNOWN|HELD/);
 assert.equal(f.maps[R].get('review:1').revision,'1');assert.equal(f.maps[J].get(CONTROL_KEY).payload.phase,'maintenance');
});
test('D35 D5A: two mock installations preserve independent stores and historical records',async()=>{
 const a=fixture(),b=fixture('synthetic:test-b');b.maps[R].set('review:1',{historical:true});const before=snapshot(b);
 await a.rt.initialize();await cmd(a,0,add);await assert.rejects(()=>b.rt.initialize(),/NOT_EMPTY/);assert.deepEqual(snapshot(b),before);
});
test('D35 D5A: residual inspector refuses an operator-approved string matching known identity',async()=>{
 const f=fixture();const term='PRIVATE SENTINEL';f.deps.approvedText=[...texts,term];f.deps.knownIdentifiers=[A,B,D,term];f.rt=createIsolatedQaRuntime(f.deps);
 await f.rt.initialize();await assert.rejects(()=>cmd(f,0,{...add,title:term}),/OUTCOME_UNKNOWN|HELD/);assert.equal(f.maps[R].size,0);
});
test('D35 D5A: live handlers remain unwired and original live minimal gate unchanged',()=>{
 for(const p of ['src/index.js','src/privacy/forge-audit.js','src/privacy/forge-installation.js'])assert.doesNotMatch(readFileSync(new URL('../'+p,import.meta.url),'utf8'),/isolated-qa-runtime|SCOPEPROOF_OFFLINE_QA/);
 assert.match(readFileSync(new URL('../src/privacy/actor-mode.js',import.meta.url),'utf8'),/MINIMAL_LIVE_ACTIVATION_NOT_APPROVED/);
});

test('D35 D5B: concurrent initialization has one exact receipt and no overwrite',async()=>{
 const f=fixture(),other=createIsolatedQaRuntime(f.deps);
 const outcomes=await Promise.allSettled([f.rt.initialize(),other.initialize()]);
 assert.equal(outcomes.filter(x=>x.status==='fulfilled').length,1);
 assert.equal(f.maps[J].size,1);assert.equal(f.maps[J].get(CONTROL_KEY).revision,'0');
 assert.equal(f.maps[R].size,0);
});
test('D35 D5B: edit revoked before transaction denies write',async()=>{
 const f=fixture();let commit=false;
 const base=f.deps.authorizeOperator;
 f.deps.authorizeOperator=async(stage,binding)=>{if(stage==='review-commit')commit=true;return base(stage,binding);};
 f.deps.canEdit=async()=>!commit;f.rt=createIsolatedQaRuntime(f.deps);
 await f.rt.initialize();const before=snapshot(f),n=f.txs();
 await assert.rejects(()=>cmd(f,0,add),/OUTCOME_UNKNOWN|HELD/);
 assert.equal(f.txs(),n);assert.deepEqual(snapshot(f),before);
});
test('D35 D5B: conflicting config introduced inside issue lookup denies transaction',async()=>{
 const f=fixture();let commit=false;
 const base=f.deps.authorizeOperator,lookup=f.deps.lookupIssue;
 f.deps.authorizeOperator=async(stage,binding)=>{if(stage==='review-commit')commit=true;return base(stage,binding);};
 f.deps.lookupIssue=async(c,k)=>{if(commit)f.deps.env.SCOPEPROOF_JUDGE_AUTHORITY='unexpected';return lookup(c,k);};
 f.rt=createIsolatedQaRuntime(f.deps);await f.rt.initialize();
 const before=snapshot(f),n=f.txs();
 await assert.rejects(()=>cmd(f,0,add),/OUTCOME_UNKNOWN|HELD/);
 assert.equal(f.txs(),n);assert.deepEqual(snapshot(f),before);
});
test('D35 D5B: withdrawal after commit withholds result and requires explicit reload',async()=>{
 const f=fixture();await f.rt.initialize();const n=f.txs();
 f.intercept(()=>{f.edit(false);});
 await assert.rejects(()=>cmd(f,0,add),{message:'OFFLINE_QA_OUTCOME_UNKNOWN_RELOAD'});
 assert.equal(f.txs(),n+1);assert.equal(f.maps[R].get('review:1').revision,'1');
 assert.equal((await get(f)).review.revision,1);
});
test('D35 D5B: payload detached before async issue lookup',async()=>{
 const f=fixture(),p={issueKey:'QA-1',command:{...add,expectedRevision:0}},lookup=f.deps.lookupIssue;
 f.deps.lookupIssue=async(c,k)=>{p.command.title='PRIVATE changed';p.issueKey='QA-999';return lookup(c,k);};
 f.rt=createIsolatedQaRuntime(f.deps);await f.rt.initialize();
 const result=await call(f,'command',p);
 assert.equal(result.review.requirements[0].title,add.title);
 assert.equal(result.review.issueKey,'QA-1');
});
test('D35 D5B: terminal close requires result authority even on repeated call',async()=>{
 const f=fixture();let allow=true;const base=f.deps.authorizeOperator;
 f.deps.authorizeOperator=async(stage,binding)=>stage==='close-result'&&!allow?false:base(stage,binding);
 f.rt=createIsolatedQaRuntime(f.deps);await f.rt.initialize();await f.rt.close();
 const n=f.txs(),before=snapshot(f);allow=false;
 await assert.rejects(()=>f.rt.close(),/AUTHORITY/);assert.equal(f.txs(),n);assert.deepEqual(snapshot(f),before);
});
test('D35 D5B: actual minimized PDF bytes render from persisted selective recovery and rejection',async()=>{
 const f=fixture();await f.rt.initialize();
 const steps=[...Array.from({length:3},(_,i)=>({type:'addRequirement',title:'Requirement '+(i+1)})),...Array.from({length:3},(_,i)=>({type:'addEvidence',requirementId:'RQ-0'+(i+1),title:'Passing evidence',result:'passed'})),{type:'approve',note:'Explicit approval'},{type:'publishVersion',requirementId:'RQ-01',title:'Updated requirement'},{type:'reject',note:'Rejected for review'}];
 const [{default:pdfMake},{default:fonts}]=await Promise.all([import('pdfmake/build/pdfmake.js'),import('pdfmake/build/vfs_fonts.js')]);
 pdfMake.addVirtualFileSystem(fonts);
 for(let i=0;i<steps.length;i++){
  await cmd(f,i,steps[i]);
  if(i<6)continue;
  const {review,derived}=await get(f),d=buildReportDiagnostic(buildReviewIntelligence(review)),at='2026-12-07T00:00:00.000Z';
  const def=buildMinimizedPdfDefinition(review,derived,at,d),text=JSON.stringify({content:def.content,info:def.info,footer:def.footer(1,1)});
  for(const s of [issue.key,issue.summary,A,B,'Passing evidence','Explicit approval','Rejected for review','Updated requirement'])assert.ok(!text.includes(s),s);
  assert.ok(text.includes('Status: '+derived.status));
  if(i===7)assert.ok(text.includes('Minimum operations: 2'));
  const bytes=Buffer.from(await pdfMake.createPdf(def).getBuffer());
  assert.equal(bytes.subarray(0,5).toString('ascii'),'%PDF-');assert.ok(bytes.length>1000);
  assert.match(bytes.subarray(-1024).toString('ascii'),/%%EOF/);
 }
});
