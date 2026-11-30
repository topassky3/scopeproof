import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolveActorMode,resolvePrivacyWriteMode,auditAllowedForWriteMode,MINIMAL} from '../src/privacy/actor-mode.js';
import {createReviewStore} from '../src/review-store.js';
import {createCesAdapter} from '../src/ces-adapter.js';
import {blankReview} from '../src/domain.js';
const issue={id:'123',key:'QA-123',summary:'Synthetic issue',projectId:'42',projectKey:'QA'};
const cmd={type:'addRequirement',title:'Synthetic requirement',expectedRevision:0};
const env=mode=>({SCOPEPROOF_PRIVACY_WRITE_MODE:mode});
const source=p=>readFileSync(new URL(p,import.meta.url),'utf8');

test('I05B4C write modes have explicit semantics and reject unknown configuration',()=>{
  assert.equal(resolvePrivacyWriteMode({}),'disabled');
  for(const m of ['disabled','managed','frozen'])assert.equal(resolvePrivacyWriteMode(env(m)),m);
  for(const m of [null,'','managd','true','FROZEN',false])assert.throws(()=>resolvePrivacyWriteMode(env(m)),/PRIVACY_WRITE_MODE_INVALID/);
  assert.throws(()=>createReviewStore({}, {writeMode:'typo'}),/PRIVACY_WRITE_MODE_INVALID/);
});
test('I05B4C live minimal activation is still prohibited',()=>{
  assert.throws(()=>resolveActorMode({SCOPEPROOF_ACTOR_MODE:MINIMAL}),/MINIMAL_LIVE_ACTIVATION_NOT_APPROVED/);
  assert.throws(()=>resolveActorMode({...env('frozen'),SCOPEPROOF_ACTOR_MODE:MINIMAL}),/ACTOR_MODE_INCOMPATIBLE/);
});
test('I05B4C frozen commands fail before storage reads or mutations',async()=>{
  let calls=0;const fail=async()=>{calls++;throw Error('unexpected storage call');};
  const store=createReviewStore({get:fail,legacyGet:fail,createIfAbsent:fail,replaceIfRevision:fail},{writeMode:'frozen'});
  await assert.rejects(store.command(issue,cmd,'synthetic:account'),/PRIVACY_WRITES_FROZEN/);assert.equal(calls,0);
});
test('I05B4C frozen mode retains authorized read path without writes',async()=>{
  const r=blankReview(issue);let writes=0;
  const store=createReviewStore({get:async()=>null,legacyGet:async()=>structuredClone(r),createIfAbsent:async()=>{writes++},replaceIfRevision:async()=>{writes++}},{writeMode:'frozen'});
  assert.deepEqual((await store.getReview(issue)).review,r);assert.equal(writes,0);
});
test('I05B4C frozen scheduled audit allows only read-only inventory modes',()=>{
  for(const m of ['inventory','inventory-candidate'])assert.equal(auditAllowedForWriteMode('frozen',m),true);
  for(const m of ['fixture-report','fixture-e2e','fixture-managed','fixture-transport','fixture-transport-classified','unknown',undefined])assert.equal(auditAllowedForWriteMode('frozen',m),false);
  assert.throws(()=>auditAllowedForWriteMode('typo','inventory'),/PRIVACY_WRITE_MODE_INVALID/);
  assert.equal(auditAllowedForWriteMode('disabled','fixture-report'),true);
});
test('I05B4C real CES adapter requires exact revision and token, including same-revision changes',async()=>{
  let row={revision:'1',token:'old'},writes=0;
  class Filter{checks=[];and(k,v){this.checks.push([k,v]);return this;}}
  const kvs={transact:()=>({set:(key,value,opts)=>({execute:async()=>{assert.equal(opts.entityName,'scopeproof-review');assert.equal(key,'review:123');assert.deepEqual(opts.conditions.checks.map(c=>c[0]),['revision','token']);if(!opts.conditions.checks.every(([k,v])=>row[k]===v))throw Error('mock CAS conflict');row=value;writes++;}})})};
  const io=createCesAdapter({kvs,Filter,FilterConditions:{equalTo:v=>v}});
  assert.throws(()=>io.replaceIfRevision('review:123','1',{revision:'2',token:'next'}),/SDK_RECEIPT_TOKEN_REQUIRED/);
  row={revision:'1',token:'changed'};
  await assert.rejects(io.replaceIfRevision('review:123','1',{revision:'2',token:'next'},'old'),/mock CAS conflict/);
  assert.equal(writes,0);await io.replaceIfRevision('review:123','1',{revision:'2',token:'next'},'changed');assert.equal(writes,1);
});
test('I05B4C runtime wiring validates write mode and gates fixtures before platform calls',()=>{
  const resolver=source('../src/index.js'), audit=source('../src/privacy/forge-audit.js');
  assert.match(resolver,/resolvePrivacyWriteMode\(process.env\)/);
  assert.match(resolver,/managed:writeMode==='managed'/);
  assert.match(resolver,/\{actorMode,writeMode\}/);
  assert.ok(audit.indexOf('if(!auditAllowedForWriteMode(')>0);
  assert.ok(audit.indexOf('if(!auditAllowedForWriteMode(')<audit.indexOf('const context=getAppContext()'));
  assert.doesNotMatch(resolver,/allowOfflineCandidate\s*:\s*true/);
});
test('I05B4C retention limitations and declared reporting scope are accurately disclosed',()=>{
  const settings=source('../src/features/settings/SettingsPage.tsx');
  assert.match(settings,/report:personal-data/);assert.match(settings,/Automatic retention and deletion are not implemented/);
  assert.match(settings,/operational reporting is not enabled/);
});
