import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {generateKeyPairSync,sign,randomUUID} from 'node:crypto';
import {initializeD35AuthorityStore,openD35AuthorityStore} from '../authority/d35-sqlite-store.mjs';
import {APP_ID} from '../src/privacy/fresh-installation.js';
import {createD35VersionBroker,D35_OBSERVATION_MS} from '../src/privacy/d35-version-broker.js';
const I='11111111-1111-4111-8111-111111111111',E='22222222-2222-4222-8222-222222222222',SITE='33333333-3333-4333-8333-333333333333';
const keys=generateKeyPairSync('ed25519'),pub=keys.publicKey.export({type:'spki',format:'pem'});
const scope={appId:APP_ID,environmentType:'STAGING',installationId:I,environmentId:E,version:'1.2.3'};
const seal=(p,k=keys)=>{const statement=JSON.stringify(p);return {statement,signature:sign(null,Buffer.from(statement),k.privateKey).toString('base64url')};};
function fixture(t){
 const dir=mkdtempSync(join(tmpdir(),'scopeproof-r3a-')),path=join(dir,'authority.sqlite'),instanceId=randomUUID();
 let now=1000000,calls=0;const stores=[];
 const options={path,instanceId,permitPublicKey:pub,clock:()=>now};
 const permit={schema:1,appId:APP_ID,environmentId:E,cloudId:SITE,commit:'a'.repeat(40),buildDigest:'b'.repeat(64),version:'1.2.3',approvalRef:'D35-SYNTHETIC',nonce:randomUUID(),issuedAt:now-1000,expiresAt:now+600000};
 const open=(overrides={})=>{const s=openD35AuthorityStore({...options,...overrides});stores.push(s);return s;};
 const broker=s=>createD35VersionBroker({read:s.read,compareAndSwap:s.compareAndSwap,clock:()=>now,authorize:async()=>true,request:async()=>{calls++;return {ok:true,status:200,json:async()=>({version:scope.version,installationContext:{resourceOwner:'jira'}})};}});
 t.after(()=>{for(const s of stores)s.close();rmSync(dir,{recursive:true,force:true});});
 return {options,path,permit,open,broker,init:()=>initializeD35AuthorityStore(options),advance:d=>{now+=d;},calls:()=>calls};
}
const held=/D35_AUTHORITY_STORE_HELD/;
test('D35 R3A: missing DB never auto initializes; explicit initialization never overwrites',t=>{
 const f=fixture(t);assert.throws(()=>f.open(),held);assert.equal(existsSync(f.path),false);f.init();
 assert.equal(f.open().read(),null);assert.throws(f.init,held);assert.equal(f.open().read(),null);
 assert.throws(()=>f.open({instanceId:randomUUID()}),held);
 const other=generateKeyPairSync('ed25519');assert.throws(()=>f.open({permitPublicKey:other.publicKey.export({type:'spki',format:'pem'})}),held);
});
test('D35 R3A: real SQLite survives closing and reopening with observation receipt',async t=>{
 const f=fixture(t);f.init();const a=f.open(),item=await f.broker(a).observe(scope);assert.ok(item);a.close();
 const b=f.open();assert.deepEqual(await f.broker(b).observe(scope),item);assert.equal(f.calls(),1);
 f.advance(D35_OBSERVATION_MS);assert.ok(await f.broker(b).observe(scope));assert.equal(f.calls(),2);
});
test('D35 R3A: separate DB connections arbitrate shared broker concurrently',async t=>{
 const f=fixture(t);f.init();const a=f.open(),b=f.open(),c=f.open();
 const results=await Promise.all([f.broker(a).observe(scope),f.broker(b).observe(scope),f.broker(c).observe({...scope,installationId:randomUUID()})]);
 assert.ok(results.some(Boolean));assert.equal(f.calls(),1);assert.deepEqual(a.read(),b.read());
});
test('D35 R3A: CAS rejects stale full record and forbids resetting observation ledger',async t=>{
 const f=fixture(t);f.init();const a=f.open();assert.ok(await f.broker(a).observe(scope));
 const old=a.read();assert.equal(a.compareAndSwap({...old,token:randomUUID()},old),false);
 assert.throws(()=>a.compareAndSwap(old,{...old,revision:old.revision+1,token:randomUUID(),entries:[]}),held);
 assert.deepEqual(a.read(),old);
});
test('D35 R3A: authentic signed permit claimed once across connections and restart',t=>{
 const f=fixture(t);f.init();const a=f.open(),e=seal(f.permit),binding={...f.permit,installationId:I};
 assert.deepEqual(a.readPermit(e),f.permit);assert.equal(a.claimPermit(e,binding),true);a.close();
 const b=f.open();assert.equal(b.claimPermit(e,binding),true);assert.equal(b.claimPermit(e,{...binding,installationId:randomUUID()}),false);
 const row={revision:'0',token:randomUUID(),payload:{schema:1,kind:'d35-provisional-install',installationId:I,permit:f.permit}};
 const scoped={...scope,commit:f.permit.commit,buildDigest:f.permit.buildDigest};
 assert.equal(b.matchesClaim(e,row,scoped),true);
 f.advance(600001);assert.throws(()=>b.claimPermit(e,binding),held);assert.equal(b.matchesClaim(e,row,scoped),true);
});
test('D35 R3A: forged, expired, mutated and noncanonical permit rejected',t=>{
 const f=fixture(t);f.init();const a=f.open(),binding={...f.permit,installationId:I};
 const bad=generateKeyPairSync('ed25519');
 assert.throws(()=>a.claimPermit(seal(f.permit,bad),binding),held);
 assert.throws(()=>a.claimPermit(seal(f.permit),{...binding,cloudId:randomUUID()}),held);
 const duplicate=JSON.stringify(f.permit).replace('{"schema":1','{"schema":1,"schema":1');
 assert.throws(()=>a.readPermit({statement:duplicate,signature:sign(null,Buffer.from(duplicate),keys.privateKey).toString('base64url')}),held);
 f.advance(600001);assert.throws(()=>a.readPermit(seal(f.permit)),held);
});
test('D35 R3A: claimed nonce with changed signed statement cannot retarget',t=>{
 const f=fixture(t);f.init();const a=f.open(),p=f.permit;
 assert.equal(a.claimPermit(seal(p),{...p,installationId:I}),true);
 const modified={...p,approvalRef:'D35-CHANGED'};assert.equal(a.claimPermit(seal(modified),{...modified,installationId:I}),false);
});
test('D35 R3A: unknown platform request remains blocked after reopening actual DB',async t=>{
 const f=fixture(t);f.init();const a=f.open();
 const b=createD35VersionBroker({read:a.read,compareAndSwap:a.compareAndSwap,authorize:async()=>true,clock:f.options.clock,request:async()=>{throw Error('PRIVATE-SENTINEL');}});
 assert.equal(await b.observe(scope),null);const old=a.read();assert.ok(old.active);a.close();
 const c=f.open();f.advance(86400000);assert.equal(await f.broker(c).observe(scope),null);assert.equal(f.calls(),0);assert.deepEqual(c.read(),old);
});
