// D3.5E.4C-R1: app-wide observation budget candidate, no hosted store.
// The authority must supply ONE durable, strongly consistent CAS ledger for
// the whole app (all environments/installations/callers), not per-install KVS.
// Do not activate until the six-minute observation policy is explicitly approved.
import {randomUUID} from 'node:crypto';
import {APP_ID} from './fresh-installation.js';
import {assertPlainMinimalJson} from './minimal-persistent-schema.js';
import {sameRecordValue as equal} from '../shared/record-equality.js';
export const D35_OBSERVATION_MS=360000;
export const D35_INSTALL_SPACING_MS=310000;
export const D35_APP_SPACING_MS=1500;
const fail=()=>{throw Error('D35_VERSION_OBSERVATION_HELD');};
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
const ms=v=>Number.isSafeInteger(v)&&v>=0&&v<=Number.MAX_SAFE_INTEGER-D35_OBSERVATION_MS;
const version=v=>typeof v==='string'&&/^(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})$/.test(v);
const scopeFields=['installationId','environmentId','version'];
const scope=a=>Object.fromEntries(scopeFields.map(k=>[k,a[k]]));
const scopeOK=a=>uuid(a?.installationId)&&uuid(a.environmentId)&&version(a.version);
const sameScope=(a,b)=>equal(scope(a),scope(b));
const empty=()=>({schema:1,appId:APP_ID,revision:0,token:randomUUID(),lastAt:0,nextAppAt:0,active:null,entries:[]});
const entryFields=[...scopeFields,'token','observedAt','notBefore'];
const entryOK=e=>exact(e,entryFields)&&scopeOK(e)&&uuid(e.token)&&ms(e.observedAt)&&ms(e.notBefore)&&e.notBefore>=e.observedAt+D35_INSTALL_SPACING_MS;
const activeOK=a=>a===null||exact(a,[...scopeFields,'token','startedAt'])&&scopeOK(a)&&uuid(a.token)&&ms(a.startedAt);
export function validateD35VersionLedger(r){
 assertPlainMinimalJson(r,512);
 if(!exact(r,['schema','appId','revision','token','lastAt','nextAppAt','active','entries'])||r.schema!==1||r.appId!==APP_ID||
 !Number.isSafeInteger(r.revision)||r.revision<0||!uuid(r.token)||!ms(r.lastAt)||!ms(r.nextAppAt)||!activeOK(r.active)||
 !Array.isArray(r.entries)||r.entries.length>20||!r.entries.every(entryOK)||new Set(r.entries.map(e=>e.installationId)).size!==r.entries.length||
 r.entries.some(e=>e.observedAt>r.lastAt||e.notBefore>r.lastAt+D35_INSTALL_SPACING_MS)||r.nextAppAt>r.lastAt+D35_APP_SPACING_MS||
 r.active!==null&&r.active.startedAt!==r.lastAt)fail();
 return r;
}
function advance(r,changes){if(r.revision===Number.MAX_SAFE_INTEGER)fail();return validateD35VersionLedger({...r,...changes,revision:r.revision+1,token:randomUUID()});}
function live(e,a,now){return e&&sameScope(e,a)&&now>=e.observedAt&&now-e.observedAt<D35_OBSERVATION_MS;}
// read() returns null or the exact current ledger. compareAndSwap(old,next)
// atomically compares the ENTIRE expected record (null = absent), returns
// literal true only for success. No lease takeover, deletion or auto reset.
export function createD35VersionBroker({read,compareAndSwap,request,authorize,clock=Date.now}={}){
 let localTime=-1;
 const time=()=>{const n=clock();if(!ms(n)||n<localTime)fail();localTime=n;return n;};
 const gate=async(a,stage)=>{
  if(a?.appId!==APP_ID||a.environmentType!=='STAGING'||!scopeOK(a)||
   [read,compareAndSwap,request,authorize,clock].some(f=>typeof f!=='function')||await authorize(a,stage)!==true)fail();
 };
 const load=async()=>{const r=await read();return r===null?null:structuredClone(validateD35VersionLedger(r));};
 async function swap(old,next){
  if(await compareAndSwap(old===null?null:structuredClone(old),structuredClone(next))!==true)fail();
  if(!equal(await load(),next))fail();
 }
 const checked=(r,n)=>{if(r&&n<r.lastAt)fail();};
 async function confirm(a,observation){
  try{
   await gate(a,'confirm');const r=await load(),n=time();checked(r,n);
   const e=r?.entries.find(x=>x.installationId===a.installationId);
   if(!r||r.active!==null||!live(e,a,n)||!equal(e,observation))return false;
   await gate(a,'confirm-result');const last=await load(),end=time();checked(last,end);
   return last?.active===null&&live(e,a,end)&&equal(last.entries.find(x=>x.installationId===a.installationId),e);
  }catch{return false;}
 }
 async function observe(a){
  try{
   await gate(a,'observe');const old=await load(),now=time();checked(old,now);
   const r=old??empty(),e=r.entries.find(x=>x.installationId===a.installationId);
   // An unfinished or unknown external request blocks the app budget.
   if(r.active!==null)fail();
   if(live(e,a,now)){if(!await confirm(a,e))fail();return structuredClone(e);}
   if(now<r.nextAppAt||e&&now<e.notBefore||!e&&r.entries.length>=20)fail();
   const active={...scope(a),token:randomUUID(),startedAt:now};
   const claim=advance(r,{active,lastAt:now});
   await gate(a,'claim');await swap(old,claim);
   // Never send after a lost claim acknowledgement or withdrawn authority.
   await gate(a,'send');
   if(!equal(await load(),claim))fail();
   const started=time();
   if(started-now>30000)fail();
   const path='/forge/installation/v1/'+APP_ID+'/'+a.environmentId+'/installation/'+a.installationId;
   const res=await request(path,{method:'GET'});
   if(res?.ok!==true||res.status!==200)fail();
   const body=await res.json();
   if(body?.version!==a.version||body?.installationContext?.resourceOwner!=='jira')fail();
   const end=time();if(end-now>=D35_OBSERVATION_MS)fail();
   const item={...scope(a),token:randomUUID(),observedAt:now,notBefore:end+D35_INSTALL_SPACING_MS};
   const entries=[...claim.entries.filter(x=>x.installationId!==a.installationId),item];
   const next=advance(claim,{active:null,lastAt:end,nextAppAt:end+D35_APP_SPACING_MS,entries});
   await gate(a,'record');await swap(claim,next);
   if(!await confirm(a,item))fail();
   return structuredClone(item);
  }catch{return null;} // active retained on all uncertain/failed sends; never retry automatically
 }
 return Object.freeze({observe,confirm});
}
