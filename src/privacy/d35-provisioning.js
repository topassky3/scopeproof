// R2: capture-only admission, before the installation ID can be known.
// Trusted provider verifies the pre-install permit and reserves its nonce
// durably across installations. Default hosted provider is still null.
import {randomUUID} from 'node:crypto';
import {APP_ID,BOOTSTRAP_KEY} from './fresh-installation.js';
import {CONTROL_KEY} from './managed-writes.js';
import {STAGING_PROVISION as P} from './d35-staging-authority.js';
import {KNOWN_NAMESPACE_KEYS,createNamespaceObserver} from './namespace-observation.js';
import {assertPlainMinimalJson} from './minimal-persistent-schema.js';
import {sameRecordValue as equal} from '../shared/record-equality.js';
const JOB='scopeproof-privacy-job';
const fail=()=>{throw Error('D35_PROVISION_HELD');};
const absent=v=>v===null||v===undefined;
const exact=(v,ks)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===ks.length&&ks.every(k=>Object.hasOwn(v,k));
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
const hex=(v,n)=>typeof v==='string'&&v.length===n&&/^[a-f0-9]+$/.test(v);
const version=v=>typeof v==='string'&&/^(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})$/.test(v);
const ms=v=>Number.isSafeInteger(v)&&v>=0;
const BASE={SCOPEPROOF_ACTOR_MODE:'named',SCOPEPROOF_BOOTSTRAP_MODE:'disabled',SCOPEPROOF_PRIVACY_MODE:'disabled',SCOPEPROOF_PRIVACY_WRITE_MODE:'frozen',[P]:'capture-v1'};
const keys=['schema','appId','environmentId','cloudId','commit','buildDigest','version','approvalRef','nonce','issuedAt','expiresAt'];
export function validD35Permit(p){
 return exact(p,keys)&&p.schema===1&&p.appId===APP_ID&&uuid(p.environmentId)&&uuid(p.cloudId)&&hex(p.commit,40)&&hex(p.buildDigest,64)&&version(p.version)&&
 typeof p.approvalRef==='string'&&/^D35-[A-Z0-9-]{1,64}$/.test(p.approvalRef)&&uuid(p.nonce)&&ms(p.issuedAt)&&ms(p.expiresAt)&&p.expiresAt>p.issuedAt&&p.expiresAt-p.issuedAt<=3600000;
}
function envOK(env){return Object.entries(BASE).every(([k,v])=>Object.hasOwn(env,k)&&env[k]===v)&&Object.keys(env).every(k=>!k.startsWith('SCOPEPROOF_')||Object.hasOwn(BASE,k));}
export function d35JiraSite(context){
 try{
  const i=context.installationAri.installationId,x=context.installation;
  if(!uuid(i)||x?.ari?.installationId!==i||x.ari.toString()!==context.installationAri.toString()||!Array.isArray(x.contexts)||x.contexts.length!==1)return null;
  const c=x.contexts[0];return c.resourceOwner==='jira'&&uuid(c.cloudId)&&c.toString()==='ari:cloud:jira::site/'+c.cloudId?c.cloudId:null;
 }catch{return null;}
}
function identity(c,event,p){
 const i=c.installationAri.installationId;
 if(c.environmentType!=='STAGING'||c.moduleKey!=='scopeproof-install-capture'||c.appVersion!==p.version||!uuid(i)||
 c.appAri.appId!==APP_ID||c.appAri.toString()!=='ari:cloud:ecosystem::app/'+APP_ID||
 c.environmentAri.environmentId!==p.environmentId||c.environmentAri.toString()!=='ari:cloud:ecosystem::environment/'+APP_ID+'/'+p.environmentId||
 c.installationAri.toString()!=='ari:cloud:ecosystem::installation/'+i||d35JiraSite(c)!==p.cloudId||
 event?.id!==i||event?.app?.id!==APP_ID||(event.environment!==undefined&&event.environment?.id!==p.environmentId))fail();
 return i;
}
export function d35ProvisionalMatches(row,b){
 try{
  assertPlainMinimalJson(row,256);
  const p=row?.payload?.permit;
  return exact(row,['revision','token','payload'])&&row.revision==='0'&&uuid(row.token)&&
   exact(row.payload,['schema','kind','installationId','permit'])&&row.payload.schema===1&&row.payload.kind==='d35-provisional-install'&&validD35Permit(p)&&
   row.payload.installationId===b.installationId&&p.appId===b.appId&&p.environmentId===b.environmentId&&p.commit===b.commit&&p.buildDigest===b.buildDigest;
 }catch{return false;}
}
const out=status=>({status,writesEnabled:false,releaseReady:false,reportEligible:false,rightsComplete:false,completeInstallation:false});
export async function captureD35Provision(deps,{getContext,getEnv,event,readPermit,verifyPermit,claimPermit,clock=Date.now}={}){
 try{
  if([getContext,getEnv,readPermit,verifyPermit,claimPermit,clock].some(f=>typeof f!=='function')||!envOK(getEnv()))fail();
  let last=-1;
  const time=()=>{const n=clock();if(!ms(n)||n<last)fail();last=n;return n;};
  const initial=await readPermit();assertPlainMinimalJson(initial,128);const p=structuredClone(initial);
  if(!validD35Permit(p))fail();
  const id=identity(getContext(),event,p),b={...p,installationId:id};
  const gate=async()=>{
   const n=time();if(n<p.issuedAt||n>=p.expiresAt||!envOK(getEnv())||identity(getContext(),event,p)!==id||
    !equal(await readPermit(),p)||await verifyPermit(structuredClone(b))!==true||!equal(await readPermit(),p)||
    !envOK(getEnv())||identity(getContext(),event,p)!==id||time()>=p.expiresAt)fail();
  };
  await gate();
  // Must atomically bind permit nonce to the actual installation, idempotent
  // only for that exact binding. A failed capture never releases the claim.
  if(await claimPermit(structuredClone(b))!==true)fail();
  await gate();
  const {kvs,Filter,FilterConditions}=deps,missing=FilterConditions?.notExists;
  if(typeof Filter!=='function'||typeof missing!=='function')fail();
  const io=createNamespaceObserver({kvs}),read=async(s,k)=>{await gate();return io.read(s,k);};
  const existing=await read('job',BOOTSTRAP_KEY);
  if(!absent(existing)&&(!d35ProvisionalMatches(existing,b)||!equal(existing.payload.permit,p)))fail();
  const expected=absent(existing)?undefined:existing;
  async function inspect(){
   for(const s of ['kvs','ces','job']){
    await gate();const page=await io.listPage(s);
    if(page.nextCursor!==undefined||!equal(page.keys,s==='job'&&expected?[BOOTSTRAP_KEY]:[]))fail();
   }
   for(const [s,k] of KNOWN_NAMESPACE_KEYS){
    const row=await read(s,k);
    if(s==='job'&&k===BOOTSTRAP_KEY&&expected){if(!equal(row,expected))fail();}
    else if(!absent(row))fail();
   }
  }
  await inspect();await inspect();await gate();
  if(expected)return out('provisional');
  const row={revision:'0',token:randomUUID(),payload:{schema:1,kind:'d35-provisional-install',installationId:id,permit:p}};
  const missingRevision=()=>new Filter().and('revision',missing.call(FilterConditions));
  let tx=kvs.transact();
  for(const [s,k] of KNOWN_NAMESPACE_KEYS)if(s==='job'&&k!==BOOTSTRAP_KEY)tx=tx.check(k,{entityName:JOB,conditions:missingRevision()});
  tx=tx.set(BOOTSTRAP_KEY,row,{entityName:JOB,conditions:missingRevision()});
  await gate();try{await tx.execute();}catch{/* exact receipt only */}
  if(!equal(await read('job',BOOTSTRAP_KEY),row)||!absent(await read('job',CONTROL_KEY)))fail();
  await gate();return out('provisional');
 }catch{return out('held');}
}
