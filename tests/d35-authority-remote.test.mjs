import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {generateKeyPairSync,sign,randomUUID,randomBytes} from 'node:crypto';
import {initializeD35AuthorityStore,openD35AuthorityStore} from '../authority/d35-sqlite-store.mjs';
import {createD35RemoteHandler,createD35FitVerifier,FIT_JWKS} from '../authority/d35-remote-handler.mjs';
import {createD35RemoteClient} from '../src/privacy/d35-remote-client.js';
import {d35ImmutableBinding} from '../src/privacy/d35-lifecycle.js';
import {createD35RemoteAuthorization,createD35PolicyAuthority} from '../src/privacy/d35-signed-policy.js';
import {REMOTE_KEY,REMOTE_PATH,makeD35Message} from '../src/privacy/d35-remote-wire.js';
import {APP_ID} from '../src/privacy/fresh-installation.js';
const I='11111111-1111-4111-8111-111111111111',E='22222222-2222-4222-8222-222222222222',SITE='33333333-3333-4333-8333-333333333333';
const keys=generateKeyPairSync('ed25519'),close=generateKeyPairSync('ed25519'),permitKeys=generateKeyPairSync('ed25519');
const pub=k=>k.publicKey.export({type:'spki',format:'pem'});
const seal=(p,k=keys)=>{const statement=JSON.stringify(p);return {statement,signature:sign(null,Buffer.from(statement),k.privateKey).toString('base64url')};};
const scope={appId:APP_ID,environmentId:E,installationId:I,version:'1.2.3'};
const binding={...scope,projectId:'42',projectKey:'QA',issues:[{id:'1',key:'QA-1'}],commit:'a'.repeat(40),buildDigest:'b'.repeat(64),approvalRef:'D35-SYNTHETIC',phase:'evaluate'};
function fixture(t){
 const dir=mkdtempSync(join(tmpdir(),'scopeproof-r3b-')),path=join(dir,'authority.sqlite'),secret=randomBytes(32),instanceId=randomUUID();
 let now=1000000,reads=0,calls=0,allowed=true,withdrawn=false,permitWithdrawn=false,version='1.2.3';
 const options={path,instanceId,permitPublicKey:pub(permitKeys),clock:()=>now};
 initializeD35AuthorityStore(options);let store=openD35AuthorityStore(options);
 const context={environmentType:'STAGING',appVersion:scope.version,appAri:{appId:APP_ID,toString:()=>`ari:cloud:ecosystem::app/${APP_ID}`},installationAri:{installationId:I,toString:()=>`ari:cloud:ecosystem::installation/${I}`},environmentAri:{environmentId:E,toString:()=>`ari:cloud:ecosystem::environment/${APP_ID}/${E}`}};
 const fit={iss:'forge/invocation-token',aud:`ari:cloud:ecosystem::app/${APP_ID}`,exp:now/1000+60,nbf:now/1000-1,iat:now/1000-1,jti:'synthetic-jti',app:{id:`ari:cloud:ecosystem::app/${APP_ID}`,installationId:`ari:cloud:ecosystem::installation/${I}`,appVersion:scope.version,environment:{id:`ari:cloud:ecosystem::environment/${E}`,type:'STAGING'},module:{type:'core:endpoint',key:REMOTE_KEY}},context:{cloudId:SITE}};
 const permit={schema:1,appId:APP_ID,environmentId:E,cloudId:SITE,commit:binding.commit,buildDigest:binding.buildDigest,version:scope.version,approvalRef:'D35-PROVISION',nonce:randomUUID(),issuedAt:now-1000,expiresAt:now+600000};
 const statement=b=>({schema:1,binding:b,cloudId:SITE,issuedAt:999000,expiresAt:1600000,evidenceDigest:'c'.repeat(64),fresh:['prepare','open'].includes(b.phase),evaluation:b.phase==='evaluate',receipt:b.phase==='prepare'});
 const readPolicy=async(p,b)=>withdrawn&&p!=='close'?null:seal(statement(b),p==='close'?close:keys);
 const readPermitEnvelope=async()=>permitWithdrawn?null:seal(permit,permitKeys);
 const policies=createD35PolicyAuthority({normalPublicKey:pub(keys),closePublicKey:pub(close),clock:()=>now,readPolicy});
 const deps=()=>({store,secret,clock:()=>now,verifyFit:async token=>{assert.equal(token,'synthetic.fit.token');return structuredClone(fit);},
  readPermitEnvelope,readEvidence:async()=>{reads++;return {statement:'synthetic evidence',signature:'synthetic signature'};},
  authorize:async x=>allowed&&await createD35RemoteAuthorization({store,readPermitEnvelope,readPolicy,normalPublicKey:pub(keys),closePublicKey:pub(close),clock:()=>now})(x)});
 let handler=createD35RemoteHandler(deps());
 const send=async m=>handler({method:'POST',path:REMOTE_PATH,authorization:'Bearer synthetic.fit.token',signature:m.signature,body:m.body});
 const client=()=>createD35RemoteClient({getContext:()=>context,secret,clock:()=>now,invokeRemote:async(key,opt)=>{
  assert.equal(key,REMOTE_KEY);const out=await handler({method:opt.method,path:opt.path,authorization:'Bearer synthetic.fit.token',signature:opt.headers['x-scopeproof-signature'],body:opt.body});
  return {ok:out.status===200,status:out.status,json:async()=>out.body};
 },asApp:()=>({async requestAtlassian(path,opt){calls++;assert.equal(opt.method,'GET');return {ok:true,status:200,json:async()=>({version,installationContext:{resourceOwner:'jira'}})};}})});
 t.after(()=>{store.close();rmSync(dir,{recursive:true,force:true});});
 return {fit,context,secret,permit,send,client,statement,policies,reads:()=>reads,calls:()=>calls,row:()=>store.read(),allow:v=>{allowed=v;},withdraw:()=>{withdrawn=true;},withdrawPermit:()=>{permitWithdrawn=true;},version:v=>{version=v;},restart:()=>{store.close();store=openD35AuthorityStore(options);handler=createD35RemoteHandler(deps());},message:(action,args)=>makeD35Message({scope,action,args,secret,now})};
}
test('D35 R3B: official FIT library adapter fixes JWKS issuer audience and claims',async()=>{
 const v=createD35FitVerifier({createRemoteJWKSet:url=>{assert.equal(url.href,FIT_JWKS);return 'keyset';},jwtVerify:async(t,k,o)=>{
  assert.equal(t,'token');assert.equal(k,'keyset');assert.equal(o.issuer,'forge/invocation-token');assert.equal(o.audience,'ari:cloud:ecosystem::app/'+APP_ID);assert.ok(o.requiredClaims.includes('exp'));return {payload:{verified:true}};
 }});assert.deepEqual(await v('token'),{verified:true});
});
test('D35 R3B: actual HMAC binds request and durable replay fence survives restart',async t=>{
 const f=fixture(t),m=f.message('evidence',{binding,purpose:'ordinary'});
 assert.equal((await f.send(m)).status,200);f.restart();assert.equal((await f.send(m)).status,403);assert.equal(f.reads(),1);
 const modified={...f.message('evidence',{binding,purpose:'ordinary'})};modified.body=modified.body.replace('QA-1','QA-2');assert.equal((await f.send(modified)).status,403);assert.equal(f.reads(),1);
});
test('D35 R3B: foreign FIT app/install/env/module/site and expired token denied',async t=>{
 const f=fixture(t);
 for(const [obj,key,bad] of [[f.fit.app,'id','other'],[f.fit.app,'installationId','other'],[f.fit.app.environment,'type','PRODUCTION'],[f.fit.app.environment,'id','other'],[f.fit.app.module,'key','frontend'],[f.fit.context,'cloudId',randomUUID()],[f.fit,'exp',0]]){
  const saved=obj[key];obj[key]=bad;assert.equal((await f.send(f.message('evidence',{binding,purpose:'ordinary'}))).status,403);obj[key]=saved;
 }assert.equal(f.reads(),0);
});
test('D35 R3B: signed phase policy tampering, expiry, wrong scope and withdrawal deny',async t=>{
 const f=fixture(t);
 const make=envelope=>createD35PolicyAuthority({readPolicy:async()=>envelope,normalPublicKey:pub(keys),closePublicKey:pub(close),clock:()=>1000000});
 const x={scope,cloudId:SITE,action:'observe',args:{binding}};
 for(const e of [seal({...f.statement(binding),expiresAt:1000000}),seal(f.statement({...binding,projectId:'43'})),seal(f.statement(binding),close),{...seal(f.statement(binding)),signature:'a'.repeat(86)}])assert.equal(await make(e)(x),false);
 assert.equal(await make(seal(f.statement(binding)))(x),true);f.withdraw();assert.equal((await f.send(f.message('evidence',{binding,purpose:'ordinary'}))).status,403);
});
test('D35 R3B: remote broker uses real SQLite, projected scope only, one platform GET across clients',async t=>{
 const f=fixture(t),a=await f.client().versionBroker.observe(binding);assert.ok(a);f.restart();
 const b=await f.client().versionBroker.observe(binding);assert.deepEqual(a,b);assert.equal(f.calls(),1);
 assert.equal(await f.client().versionBroker.confirm(binding,a),true);assert.equal(await f.client().versionBroker.confirm(binding,{...a,token:randomUUID()}),false);
});
test('D35 R3B: failed version or revoked phase holds durable active reservation, no fallback',async t=>{
 const f=fixture(t);f.version('9.9.9');assert.equal(await f.client().versionBroker.observe(binding),null);assert.ok(f.row().active);
 f.restart();f.version(scope.version);assert.equal(await f.client().versionBroker.observe(binding),null);assert.equal(f.calls(),1);
});
test('D35 R3B: signed permit and exclusive durable claim through scoped transport',async t=>{
 const f=fixture(t),c=f.client(),p=await c.readPermit();assert.deepEqual(p,f.permit);assert.equal(await c.claimPermit({...p,installationId:I}),true);
 f.restart();assert.equal(await f.client().claimPermit({...p,installationId:I}),true);
 const m=f.message('claim',{binding:{...p,installationId:randomUUID()}});assert.equal((await f.send(m)).status,403);
});
test('D35 R3B: no raw ledger endpoint, independent close despite ordinary withdrawal',async t=>{
 const f=fixture(t),c=f.client(),a=await c.versionBroker.observe(binding);assert.ok(a);f.withdraw();
 assert.equal(await f.client().versionBroker.observe(binding),null);
 assert.deepEqual(await f.client().versionBroker.observe({...binding,phase:'close'}),a);assert.equal(f.calls(),1);
 assert.throws(()=>f.message('readLedger',{}),/D35_REMOTE_AUTHORITY_HELD/);
});

test('D35 R3B: capture verifies signed current permit and withdrawal blocks claim',async t=>{
 const f=fixture(t),c=f.client(),p=await c.readPermit(),b={...p,installationId:I};
 assert.equal(await c.verifyPermit(b),true);assert.equal(await c.verifyPermit({...b,installationId:randomUUID()}),false);
 f.withdrawPermit();assert.equal(await c.verifyPermit(b),false);
 await assert.rejects(f.client().claimPermit(b),/D35_REMOTE_AUTHORITY_HELD/);
});
test('D35 R3B: provisional receipt uses pinned full prepare phase and exact immutable binding',async t=>{
 const f=fixture(t),c=f.client(),p=await c.readPermit();assert.equal(await c.claimPermit({...p,installationId:I}),true);
 const prepare={...binding,phase:'prepare'},b=d35ImmutableBinding(prepare),row={revision:'0',token:randomUUID(),payload:{schema:1,kind:'d35-provisional-install',installationId:I,permit:p}};
 assert.equal(await c.verifyProvisionReceipt(row,b),false);
 await c.readEvidence('ordinary',prepare);assert.equal(await c.verifyProvisionReceipt(row,b),true);
 assert.equal(await c.verifyProvisionReceipt(row,{...b,projectId:'43'}),false);
 f.withdraw();assert.equal(await c.verifyProvisionReceipt(row,b),false);
});
