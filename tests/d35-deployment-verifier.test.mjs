import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {createD35DeploymentVerifier} from '../src/privacy/d35-deployment-verifier.js';
import {admitD35Staging,STAGING_AUTHORITY as K,STAGING_CLOSE_AUTHORITY as C} from '../src/privacy/d35-staging-authority.js';
import {APP_ID} from '../src/privacy/fresh-installation.js';
const I='11111111-1111-4111-8111-111111111111',E='22222222-2222-4222-8222-222222222222';
const now=Date.parse('2026-12-07T12:00:00.000Z'),keys=generateKeyPairSync('ed25519'),closeKeys=generateKeyPairSync('ed25519');
const pub=k=>k.publicKey.export({type:'spki',format:'pem'});
const entry={installationId:I,environmentId:E,projectId:'42',projectKey:'QA',issues:[{id:'1',key:'QA-1'}],phase:'evaluate',commit:'a'.repeat(40),buildDigest:'b'.repeat(64),version:'1.2.3',approvalRef:'D35-SYNTHETIC-001'};
const fields=['appId','environmentId','installationId','projectId','projectKey','issues','commit','buildDigest','version','approvalRef','phase'];
const seal=(s,k=keys)=>{const statement=typeof s==='string'?s:JSON.stringify(s);return {statement,signature:sign(null,Buffer.from(statement),k.privateKey).toString('base64url')};};
function fixture(closing=false){
 const e={...entry,issues:structuredClone(entry.issues),phase:closing?'close':'evaluate'};
 const context={invocationId:'33333333-3333-4333-8333-333333333333',environmentType:'STAGING',appVersion:e.version,moduleKey:closing?'scopeproof-privacy-audit':'scopeproof-issue',appAri:{appId:APP_ID,toString:()=>`ari:cloud:ecosystem::app/${APP_ID}`},installationAri:{installationId:I,toString:()=>`ari:cloud:ecosystem::installation/${I}`},environmentAri:{environmentId:E,toString:()=>`ari:cloud:ecosystem::environment/${APP_ID}/${E}`}};
 const env={SCOPEPROOF_ACTOR_MODE:'named',SCOPEPROOF_BOOTSTRAP_MODE:'disabled',SCOPEPROOF_PRIVACY_MODE:'disabled',SCOPEPROOF_PRIVACY_WRITE_MODE:'frozen',[closing?C:K]:JSON.stringify({schema:1,entries:[e]})};
 const a={...e,appId:APP_ID,environmentType:'STAGING',operation:closing?'close':'command',moduleKey:context.moduleKey,writesEnabled:false,releaseReady:false,reportEligible:false,rightsComplete:false,completeInstallation:false};
 const s={schema:1,binding:Object.fromEntries(fields.map(k=>[k,a[k]])),buildTag:'scopeproof-test-build',evidenceDigest:'c'.repeat(64),issuedAt:new Date(now-1000).toISOString(),expiresAt:new Date(now+3600000).toISOString()};
 let evidence=seal(s,closing?closeKeys:keys),calls=[],reads=[],clock=now,status=200,body={version:e.version,installationContext:{resourceOwner:'jira'}},hook;
 const deps={getContext:()=>context,readEvidence:async(p,b)=>{reads.push(p);assert.deepEqual(b,s.binding);return structuredClone(evidence);},normalPublicKey:pub(keys),closePublicKey:pub(closeKeys),clock:()=>clock,asApp:()=>({async requestAtlassian(path,options){calls.push({path,options});if(hook)await hook();return {ok:status===200,status,json:async()=>structuredClone(body)};}})};
 return {a,context,env,s,deps,calls,reads,make:()=>createD35DeploymentVerifier(deps),evidence:v=>{evidence=v;},clock:v=>{clock=v;},response:(v,b)=>{status=v;body=b;},hook:v=>{hook=v;}};
}
test('D35 E4B: signed exact evidence and platform installed version compose with E1 admission',async()=>{
 const f=fixture(),v=f.make(),a=await admitD35Staging({context:f.context,env:f.env,operation:'command',verifyDeployment:v});
 assert.equal(a.writesEnabled,false);assert.equal(a.releaseReady,false);
 assert.deepEqual(f.calls,[{path:`/forge/installation/v1/${APP_ID}/${E}/installation/${I}`,options:{method:'GET'}}]);
 assert.equal(await v(f.a),true);assert.equal(f.calls.length,1);assert.equal(f.reads.length,4);
 f.clock(now+30001);assert.equal(await v(f.a),true);assert.equal(f.calls.length,2);
});
test('D35 E4B: wrong signature, key, payload or evidence field blocks before network',async()=>{
 for(const kind of ['signature','wrong-key','digest','commit','phase','scope','extra','duplicate','format','tag']){
  const f=fixture();let s=structuredClone(f.s),e;
  if(kind==='digest')s.binding.buildDigest='d'.repeat(64);
  if(kind==='commit')s.binding.commit='d'.repeat(40);
  if(kind==='phase')s.binding.phase='open';
  if(kind==='scope')s.binding.issues=[{id:'2',key:'QA-2'}];
  if(kind==='extra')s.extra=true;
  if(kind==='tag')s.buildTag='bad/tag';
  if(kind==='duplicate')e=seal(JSON.stringify(s).replace('{"schema":1','{"schema":1,"schema":1'));
  else if(kind==='format')e=seal(' '+JSON.stringify(s));
  else e=seal(s,kind==='wrong-key'?closeKeys:keys);
  if(kind==='signature')e.signature='a'.repeat(86);
  f.evidence(e);assert.equal(await f.make()(f.a),false);assert.equal(f.calls.length,0);
 }
});
test('D35 E4B: expired, premature, excessively long and malformed timestamps deny',async()=>{
 for(const kind of ['expired','future','long','malformed']){
  const f=fixture(),s=structuredClone(f.s);
  if(kind==='expired')s.expiresAt=new Date(now).toISOString();
  if(kind==='future')s.issuedAt=new Date(now+1).toISOString();
  if(kind==='long')s.expiresAt=new Date(now+86400001).toISOString();
  if(kind==='malformed')s.issuedAt='2026-12-07';
  f.evidence(seal(s));assert.equal(await f.make()(f.a),false);assert.equal(f.calls.length,0);
 }
});
test('D35 E4B: trusted context rejects wrong version, environment, module and ARI before network',async()=>{
 for(const k of ['version','env','module','ari']){
  const f=fixture();if(k==='version')f.context.appVersion='9.9.9';if(k==='env')f.context.environmentType='PRODUCTION';if(k==='module')f.context.moduleKey='scopeproof-privacy-audit';if(k==='ari')f.context.installationAri.toString=()=>I;
  assert.equal(await f.make()(f.a),false);assert.equal(f.calls.length,0);
 }
});
test('D35 E4B: installed version mismatch, non-Jira context and service errors fail without retry',async()=>{
 for(const [status,body] of [[200,{version:'9.9.9',installationContext:{resourceOwner:'jira'}}],[200,{version:'1.2.3',installationContext:{resourceOwner:'confluence'}}],[403,{}],[429,{}],[500,{}]]){
  const f=fixture();f.response(status,body);const v=f.make();assert.equal(await v(f.a),false);assert.equal(await v(f.a),false);assert.equal(f.calls.length,1);
 }
});
test('D35 E4B: independent close key and evidence survive withdrawn ordinary authority',async()=>{
 const f=fixture(true);f.deps.normalPublicKey=undefined;f.env[K]='invalid';
 const v=f.make(),a=await admitD35Staging({context:f.context,env:f.env,operation:'close',verifyDeployment:v});
 assert.equal(a.phase,'close');assert.ok(f.reads.every(p=>p==='close'));assert.equal(a.writesEnabled,false);
 const bad=fixture(true);bad.evidence(seal(bad.s,keys));assert.equal(await bad.make()(bad.a),false);assert.equal(bad.calls.length,0);
});
test('D35 E4B: equal trust anchors, missing ordinary close anchor and invalid key denied',async()=>{
 for(const type of ['same','missing','invalid']){
  const f=fixture();if(type==='same')f.deps.closePublicKey=f.deps.normalPublicKey;if(type==='missing')delete f.deps.closePublicKey;if(type==='invalid')f.deps.normalPublicKey='invalid';
  assert.equal(await f.make()(f.a),false);assert.equal(f.calls.length,0);
 }
});
test('D35 E4B: withdrawal or replacement of signed evidence during platform request denies',async()=>{
 for(const k of ['withdraw','replace','version','expire']){
  const f=fixture();f.hook(()=>{if(k==='withdraw')f.evidence(null);if(k==='replace')f.evidence(seal({...f.s,buildTag:'other-build'}));if(k==='version')f.context.appVersion='9.9.9';if(k==='expire')f.clock(now+3600000);});
  assert.equal(await f.make()(f.a),false);assert.equal(f.calls.length,1);
 }
});
test('D35 E4B: evidence re-read despite version cache; backward clock holds',async()=>{
 for(const k of ['withdraw','clock']){
  const f=fixture(),v=f.make();assert.equal(await v(f.a),true);
  if(k==='withdraw')f.evidence(null);else f.clock(now-1);
  assert.equal(await v(f.a),false);assert.equal(f.calls.length,1);
 }
});
test('D35 E4B: sanitized failure and no live import or generated trust material',async()=>{
 const f=fixture();f.deps.readEvidence=async()=>{throw Error('PRIVATE-SENTINEL');};assert.equal(await f.make()(f.a),false);assert.equal(f.calls.length,0);
 for(const p of ['src/index.js','src/privacy/forge-audit.js','src/privacy/forge-installation.js'])assert.doesNotMatch(readFileSync(new URL('../'+p,import.meta.url),'utf8'),/d35-deployment-verifier|createD35DeploymentVerifier/);
 assert.doesNotMatch(readFileSync(new URL('../src/privacy/d35-deployment-verifier.js',import.meta.url),'utf8'),/BEGIN PRIVATE KEY|generateKeyPair/);
});

test('D35 E4B: verifier cannot be reused by another invocation or return stale long-running observation',async()=>{
 const f=fixture(),v=f.make();assert.equal(await v(f.a),true);f.context.invocationId='44444444-4444-4444-8444-444444444444';assert.equal(await v(f.a),false);assert.equal(f.calls.length,1);
 const slow=fixture();slow.hook(()=>slow.clock(now+30001));assert.equal(await slow.make()(slow.a),false);assert.equal(slow.calls.length,1);
});
test('D35 E4B: shared mutable evidence cannot change between checks',async()=>{
 const f=fixture(),e=seal(f.s);f.deps.readEvidence=async()=>e;
 f.hook(()=>Object.assign(e,seal({...f.s,buildTag:'other-build'})));
 assert.equal(await f.make()(f.a),false);
});

test('D35 R1: shared observation expires during final evidence read and cannot authorize result',async()=>{
 const f=fixture();let reads=0;const original=f.deps.readEvidence;
 f.deps.readEvidence=async(...args)=>{const e=await original(...args);if(++reads===3)f.clock(now+360000);return e;};
 f.deps.observationBroker={observe:async()=>({installationId:I,environmentId:E,version:f.a.version,observedAt:now}),confirm:async()=>true};
 assert.equal(await f.make()(f.a),false);assert.equal(f.calls.length,0);
});
test('D35 R1: shared observation failure never falls back to direct platform call',async()=>{
 const f=fixture();f.deps.observationBroker={observe:async()=>null,confirm:async()=>assert.fail('confirm')};
 assert.equal(await f.make()(f.a),false);assert.equal(f.calls.length,0);
});
