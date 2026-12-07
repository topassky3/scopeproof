// D3.5E.4B — signed deployment evidence + installed version verification.
// Unwired candidate. An operator signature attests a reviewed evidence chain;
// it is NOT a platform signature or remote byte-level integrity proof.
import {createPublicKey,verify} from 'node:crypto';
import {APP_ID} from './fresh-installation.js';
import {D35_OBSERVATION_MS} from './d35-version-broker.js';
import {assertPlainMinimalJson} from './minimal-persistent-schema.js';
import {sameRecordValue as equal} from '../shared/record-equality.js';
const exact=(o,k)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
const uuid=s=>typeof s==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(s);
const hex=(s,n)=>typeof s==='string'&&s.length===n&&/^[0-9a-f]+$/.test(s);
const iso=s=>typeof s==='string'&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString()===s;
const fail=()=>{throw Error('D35_DEPLOYMENT_EVIDENCE_HELD');};
const phases=['capture','prepare','open','evaluate','observe','close'];
const modules={capture:['scopeproof-install-capture'],prepare:['scopeproof-privacy-audit'],open:['scopeproof-privacy-audit'],observe:['scopeproof-privacy-audit'],close:['scopeproof-privacy-audit'],evaluate:['scopeproof-project','scopeproof-issue','main-resolver']};
const fields=['appId','environmentId','installationId','projectId','projectKey','issues','commit','buildDigest','version','approvalRef','phase'];
const binding=a=>Object.fromEntries(fields.map(k=>[k,a[k]]));
const flags=['writesEnabled','releaseReady','reportEligible','rightsComplete','completeInstallation'];
function admitted(a){
 return a?.appId===APP_ID&&a.environmentType==='STAGING'&&uuid(a.environmentId)&&uuid(a.installationId)&&
 phases.includes(a.phase)&&modules[a.phase].includes(a.moduleKey)&&
 (a.phase==='evaluate'?['getReview','command','listReviews'].includes(a.operation):a.operation===a.phase)&&
 hex(a.commit,40)&&hex(a.buildDigest,64)&&typeof a.version==='string'&&/^(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})$/.test(a.version)&&
 typeof a.approvalRef==='string'&&/^D35-[A-Z0-9-]{1,64}$/.test(a.approvalRef)&&flags.every(k=>a[k]===false);
}
function contextMatches(c,a){
 return c?.environmentType==='STAGING'&&c.appVersion===a.version&&c.moduleKey===a.moduleKey&&
 c.appAri.appId===APP_ID&&c.appAri.toString()==='ari:cloud:ecosystem::app/'+APP_ID&&
 c.environmentAri.environmentId===a.environmentId&&c.environmentAri.toString()==='ari:cloud:ecosystem::environment/'+APP_ID+'/'+a.environmentId&&
 c.installationAri.installationId===a.installationId&&c.installationAri.toString()==='ari:cloud:ecosystem::installation/'+a.installationId;
}
// The trust anchors are independently provisioned, never supplied by an
// evidence record, selector or browser request. Do not log PEM or envelopes.
function anchor(pem){
 if(typeof pem!=='string'||pem.length>1024||!pem.startsWith('-----BEGIN PUBLIC KEY-----'))fail();
 const k=createPublicKey(pem);if(k.asymmetricKeyType!=='ed25519')fail();return k;
}
export function verifyEnvelope(envelope,key,a,now){
 assertPlainMinimalJson(envelope,8);
 if(!exact(envelope,['statement','signature'])||typeof envelope.statement!=='string'||Buffer.byteLength(envelope.statement)>16384||
 typeof envelope.signature!=='string'||!/^[A-Za-z0-9_-]{86}$/.test(envelope.signature))fail();
 const bytes=Buffer.from(envelope.signature,'base64url');
 if(bytes.length!==64||bytes.toString('base64url')!==envelope.signature||!verify(null,Buffer.from(envelope.statement,'utf8'),key,bytes))fail();
 const s=JSON.parse(envelope.statement);assertPlainMinimalJson(s,2048);
 if(JSON.stringify(s)!==envelope.statement||!exact(s,['schema','binding','buildTag','evidenceDigest','issuedAt','expiresAt'])||s.schema!==1||
 !exact(s.binding,fields)||!equal(s.binding,binding(a))||
 typeof s.buildTag!=='string'||!/^[a-z0-9][a-z0-9._-]{0,63}$/.test(s.buildTag)||
 !hex(s.evidenceDigest,64)||!iso(s.issuedAt)||!iso(s.expiresAt))fail();
 const start=Date.parse(s.issuedAt),end=Date.parse(s.expiresAt);
 if(end<=start||end-start>24*60*60*1000||now<start||now>=end)fail();
 return s;
}
// Construct once per trusted invocation, NOT globally. Evidence is re-read
// every check; the read-only installed-version result can be reused for <=30s
// within that invocation to avoid hundreds of network calls. No automatic
// retry after a failed check; no storage writes, logs or Jira privilege change.
export function createD35DeploymentVerifier({getContext,readEvidence,normalPublicKey,closePublicKey,asApp,observationBroker,clock=Date.now}={}){
 let cache=null,lastClock=-1,held=false,invocationId;
 const context=()=>{
  const c=getContext();if(!uuid(c?.invocationId)||invocationId!==undefined&&invocationId!==c.invocationId)fail();
  invocationId=c.invocationId;return c;
 };
 const time=()=>{
  const n=clock();if(!Number.isSafeInteger(n)||n<0||n<lastClock)fail();lastClock=n;return n;
 };
 return async a=>{
  if(held)return false;
  try{
   if(!admitted(a)||[getContext,readEvidence,clock].some(f=>typeof f!=='function')||(!observationBroker&&typeof asApp!=='function')||(observationBroker&&(typeof observationBroker.observe!=='function'||typeof observationBroker.confirm!=='function'))||!contextMatches(context(),a))fail();
   // The close key is independent. It can be used even when the normal
   // evidence is missing/revoked. Equal keys are a configuration failure.
   const closing=a.phase==='close',key=anchor(closing?closePublicKey:normalPublicKey);
   const peer=closing?normalPublicKey:closePublicKey;
   if(peer!==undefined&&peer!==null){
    let other;try{other=anchor(peer);}catch{if(!closing)fail();}
    if(other&&key.export({type:'spki',format:'der'}).equals(other.export({type:'spki',format:'der'})))fail();
   }else if(!closing)fail();
   const purpose=closing?'close':'ordinary';
   const received=await readEvidence(purpose,structuredClone(binding(a)));
   const s=verifyEnvelope(received,key,a,time());
   const initial=structuredClone(received);
   if(!contextMatches(context(),a))fail();
   const now=time(),scope=JSON.stringify([a.appId,a.environmentId,a.installationId,a.version]);
   let observation;
   if(observationBroker){
    observation=await observationBroker.observe(a);if(!observation||!contextMatches(context(),a))fail();
   }else if(!cache||cache.scope!==scope||now-cache.at>30000){
    const path='/forge/installation/v1/'+a.appId+'/'+a.environmentId+'/installation/'+a.installationId;
    const res=await asApp().requestAtlassian(path,{method:'GET'});
    if(res?.ok!==true||res.status!==200)fail();
    const body=await res.json();
    if(body?.version!==a.version||body?.installationContext?.resourceOwner!=='jira')fail();
    if(!contextMatches(context(),a))fail();
    cache={scope,at:now};
   }
   const final=await readEvidence(purpose,structuredClone(binding(a)));
   verifyEnvelope(final,key,a,time());
   if(observationBroker&&await observationBroker.confirm(a,observation)!==true)fail();
   // Re-read after the asynchronous shared observation confirmation.
   if(observationBroker){const last=await readEvidence(purpose,structuredClone(binding(a)));verifyEnvelope(last,key,a,time());if(!equal(initial,last))fail();}
   const end=time();
   if(observationBroker&&(!Number.isSafeInteger(observation.observedAt)||observation.observedAt<0||end<observation.observedAt||end-observation.observedAt>=D35_OBSERVATION_MS||observation.installationId!==a.installationId||observation.environmentId!==a.environmentId||observation.version!==a.version))fail();
   if(!equal(initial,final)||!contextMatches(context(),a)||end>=Date.parse(s.expiresAt)||(!observationBroker&&end-cache.at>30000))fail();
   return true;
  }catch{held=true;return false;}
 };
}
