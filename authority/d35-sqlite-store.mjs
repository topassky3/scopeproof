// R3A: local authority persistence, NEVER imported by Forge handlers.
// A single dedicated local disk database, all workers on the same host.
// No HTTP listener, no auto-init/reset on open, no private key material.
import {DatabaseSync} from 'node:sqlite';
import {closeSync,openSync,existsSync} from 'node:fs';
import {isAbsolute} from 'node:path';
import {createPublicKey,createHash,verify} from 'node:crypto';
import {APP_ID} from '../src/privacy/fresh-installation.js';
import {validD35Permit,d35ProvisionalMatches} from '../src/privacy/d35-provisioning.js';
import {validateD35VersionLedger,D35_INSTALL_SPACING_MS,D35_APP_SPACING_MS,D35_OBSERVATION_MS} from '../src/privacy/d35-version-broker.js';
import {assertPlainMinimalJson} from '../src/privacy/minimal-persistent-schema.js';
import {sameRecordValue as equal} from '../src/shared/record-equality.js';
const fail=()=>{throw Error('D35_AUTHORITY_STORE_HELD');};
const uuid=s=>typeof s==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(s);
const exact=(v,ks)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===ks.length&&ks.every(k=>Object.hasOwn(v,k));
const sha=x=>createHash('sha256').update(x).digest('hex');
function key(pem){
 if(typeof pem!=='string'||pem.length>1024||!pem.startsWith('-----BEGIN PUBLIC KEY-----'))fail();
 const k=createPublicKey(pem);if(k.asymmetricKeyType!=='ed25519')fail();return k;
}
const fingerprint=k=>sha(k.export({type:'spki',format:'der'}));
function permitEnvelope(envelope,k){
 assertPlainMinimalJson(envelope,8);
 if(!exact(envelope,['statement','signature'])||typeof envelope.statement!=='string'||Buffer.byteLength(envelope.statement)>4096||
 typeof envelope.signature!=='string'||!/^[A-Za-z0-9_-]{86}$/.test(envelope.signature))fail();
 const sig=Buffer.from(envelope.signature,'base64url');
 if(sig.length!==64||sig.toString('base64url')!==envelope.signature||!verify(null,Buffer.from(envelope.statement),k,sig))fail();
 const p=JSON.parse(envelope.statement);assertPlainMinimalJson(p,128);
 if(JSON.stringify(p)!==envelope.statement||!validD35Permit(p))fail();return p;
}
function configure(db){
 db.exec('PRAGMA busy_timeout=5000; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON;');
 const j=db.prepare('PRAGMA journal_mode=WAL').get();
 if(j?.journal_mode!=='wal')fail();
 db.exec('PRAGMA synchronous=FULL;');
}
function transaction(db,fn){
 db.exec('BEGIN IMMEDIATE');
 try{const out=fn();db.exec('COMMIT');return out;}catch{try{db.exec('ROLLBACK');}catch{}fail();}
}
function checkPath(path){if(typeof path!=='string'||!isAbsolute(path))fail();}
function metadata(k,instanceId){if(!uuid(instanceId))fail();return {schema:1,appId:APP_ID,instanceId,permitKey:fingerprint(k)};}
// Explicit operator-only initialization for a new path. A partially created
// file is held for manual investigation, never overwritten or auto removed.
export function initializeD35AuthorityStore({path,permitPublicKey,instanceId}={}){
 let db;
 try{
  checkPath(path);const m=metadata(key(permitPublicKey),instanceId);
  closeSync(openSync(path,'wx',0o600));
  db=new DatabaseSync(path);configure(db);
  transaction(db,()=>{
   db.exec("CREATE TABLE meta (id INTEGER PRIMARY KEY CHECK(id=1), body TEXT NOT NULL) STRICT; CREATE TABLE ledger (id INTEGER PRIMARY KEY CHECK(id=1), body TEXT NOT NULL) STRICT; CREATE TABLE claims (nonce TEXT PRIMARY KEY, body TEXT NOT NULL) STRICT; CREATE TABLE transport_nonces (digest TEXT PRIMARY KEY, expires INTEGER NOT NULL) STRICT;");
   db.prepare('INSERT INTO meta VALUES (1,?)').run(JSON.stringify(m));
  });
 }catch{fail();}finally{if(db)db.close();}
}
const scope=a=>[a.installationId,a.environmentId,a.version];
// CAS accepts only the two existing R1 transitions: claim or exact
// completion. No administrative release of an unknown active request.
function transition(old,next){
 validateD35VersionLedger(next);
 if(old!==null)validateD35VersionLedger(old);
 if(next.revision!==(old?.revision??0)+1||next.token===old?.token||next.lastAt<(old?.lastAt??0))fail();
 const before=old?.entries??[];
 if(next.active!==null){
  if(old?.active||next.nextAppAt!==(old?.nextAppAt??0)||!equal(next.entries,before)||next.lastAt<(old?.nextAppAt??0))fail();
  const prev=before.find(e=>e.installationId===next.active.installationId);
  if(prev?next.lastAt<prev.notBefore:before.length>=20)fail();
 }else{
  if(!old?.active||next.lastAt-old.active.startedAt>=D35_OBSERVATION_MS||next.nextAppAt!==next.lastAt+D35_APP_SPACING_MS)fail();
  const item=next.entries.find(e=>e.installationId===old.active.installationId);
  if(!item||!equal(scope(item),scope(old.active))||item.observedAt!==old.active.startedAt||item.notBefore!==next.lastAt+D35_INSTALL_SPACING_MS||
   !equal(next.entries,[...before.filter(e=>e.installationId!==item.installationId),item]))fail();
 }
}
export function openD35AuthorityStore({path,permitPublicKey,instanceId,clock=Date.now}={}){
 let db;
 try{
  checkPath(path);const k=key(permitPublicKey),m=metadata(k,instanceId);
  if(!existsSync(path)||typeof clock!=='function')fail();
  db=new DatabaseSync(path);configure(db);
  const stored=db.prepare('SELECT body FROM meta WHERE id=1').get();
  if(!stored||!equal(JSON.parse(stored.body),m))fail();
  let closed=false,last=-1;
  const time=()=>{const n=clock();if(!Number.isSafeInteger(n)||n<0||n<last)fail();last=n;return n;};
  const current=()=>{if(closed)fail();const row=db.prepare('SELECT body FROM ledger WHERE id=1').get();return row?validateD35VersionLedger(JSON.parse(row.body)):null;};
  const claimRow=nonce=>{if(closed)fail();const r=db.prepare('SELECT body FROM claims WHERE nonce=?').get(nonce);return r?JSON.parse(r.body):null;};
  function read(){try{return structuredClone(current());}catch{fail();}}
  function compareAndSwap(old,next){
   try{
    assertPlainMinimalJson(old,512);assertPlainMinimalJson(next,512);
    return transaction(db,()=>{
     const currentRow=current();if(!equal(old,currentRow))return false;
     transition(currentRow,next);
     db.prepare('INSERT INTO ledger VALUES (1,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body').run(JSON.stringify(next));return true;
    });
   }catch{fail();}
  }
  function readPermit(envelope){
   try{const p=permitEnvelope(envelope,k),n=time();if(n<p.issuedAt||n>=p.expiresAt)fail();return structuredClone(p);}catch{fail();}
  }
  function claimPermit(envelope,binding){
   try{
    assertPlainMinimalJson(binding,128);
    return transaction(db,()=>{
     const p=readPermit(envelope);
     if(!uuid(binding?.installationId)||!equal(binding,{...p,installationId:binding.installationId}))fail();
     const value={binding:structuredClone(binding),envelopeDigest:sha(JSON.stringify(envelope)),claimedAt:time()};
     if(value.claimedAt<p.issuedAt||value.claimedAt>=p.expiresAt)fail();
     const old=claimRow(p.nonce);
     if(old)return equal(old.binding,value.binding)&&old.envelopeDigest===value.envelopeDigest;
     if(db.prepare('SELECT count(*) AS n FROM claims').get().n>=20)fail();
     db.prepare('INSERT INTO claims VALUES (?,?)').run(p.nonce,JSON.stringify(value));return true;
    });
   }catch{fail();}
  }
  // Historical proof only, not fresh authorization or proof of actual event.
  // Separate signed post-install authority must authorize prepare.
  function matchesClaim(envelope,row,binding){
   try{
    if(!d35ProvisionalMatches(row,binding))return false;
    const p=permitEnvelope(envelope,k),old=claimRow(p.nonce);
    return equal(p,row.payload.permit)&&exact(old,['binding','envelopeDigest','claimedAt'])&&
     equal(old.binding,{...p,installationId:binding.installationId})&&old.envelopeDigest===sha(JSON.stringify(envelope))&&
     Number.isSafeInteger(old.claimedAt)&&old.claimedAt>=p.issuedAt&&old.claimedAt<p.expiresAt;
   }catch{return false;}
  }
  // Durable bounded replay fence. Store only a hash of a random message nonce;
  // no JWT, account ID, request body or credential. No automatic purge/reset.
  function consumeNonce(digest,expires){
   try{return transaction(db,()=>{
    const n=time();if(typeof digest!=='string'||! /^[a-f0-9]{64}$/.test(digest)||!Number.isSafeInteger(expires)||expires<=n||expires-n>60000)fail();
    if(db.prepare('SELECT 1 FROM transport_nonces WHERE digest=?').get(digest))return false;
    if(db.prepare('SELECT count(*) AS n FROM transport_nonces').get().n>=100000)fail();
    db.prepare('INSERT INTO transport_nonces VALUES (?,?)').run(digest,expires);return true;
   });}catch{fail();}
  }
  return Object.freeze({read,compareAndSwap,readPermit,claimPermit,matchesClaim,consumeNonce,close(){if(!closed){db.close();closed=true;}}});
 }catch{if(db)try{db.close();}catch{}fail();}
}
