// R6.5I.2. No credentials, deployment or positive default. A signed dossier
// authenticates an operator decision; it does not independently prove its facts.
import {createHash,createPublicKey,verify} from 'node:crypto';
import {APP_ID} from './fresh-installation.js';
import {assertPlainMinimalJson} from './minimal-persistent-schema.js';
export const JUDGE_SETTINGS=Object.freeze(['D35_JUDGE_RELEASE','D35_JUDGE_RELEASE_PUBLIC','D35_JUDGE_PRIVACY_PUBLIC']);
const RELEASE='scopeproof-judge-release-v1',PRIVACY='scopeproof-judge-privacy-v1';
const fail=()=>{throw Error('JUDGE_AUTHORITY_HELD');};
const exact=(o,ks)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===ks.length&&ks.every(k=>Object.hasOwn(o,k));
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(x);
const hex=(x,n)=>typeof x==='string'&&x.length===n&&/^[a-f0-9]+$/.test(x);
const version=x=>typeof x==='string'&&/^(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})$/.test(x);
const hash=x=>createHash('sha256').update(x,'utf8').digest('hex');
const ms=x=>Number.isSafeInteger(x)&&x>=0;
const ids=x=>Array.isArray(x)&&x.length<=64&&x.every(uuid)&&new Set(x).size===x.length&&JSON.stringify(x)===JSON.stringify([...x].sort());
const text=x=>typeof x==='string'&&x.length>=80&&x.length<=4000&&x===x.trim()&&!/[\x00-\x08\x0b-\x1f\x7f]/.test(x);
function key(pem){
 if(typeof pem!=='string'||pem.length>1024||!pem.startsWith('-----BEGIN PUBLIC KEY-----'))fail();
 const k=createPublicKey(pem);if(k.asymmetricKeyType!=='ed25519')fail();return k;
}
function signature(statement,sig,k,domain){
 if(typeof sig!=='string'||!/^[A-Za-z0-9_-]{86}$/.test(sig))fail();
 const b=Buffer.from(sig,'base64url');
 if(b.length!==64||b.toString('base64url')!==sig||!verify(null,Buffer.from(domain+'\n'+statement),k,b))fail();
}
const fields=['schema','appId','environmentId','version','commit','artifactDigest','operationalEvidenceDigest','privacyEvidenceDigest','policyNotice','policyDigest','issuedAt','expiresAt','excludedInstallationIds','provenance','disposition'];
const provenance=['noPriorProductionInstallations','noPendingRecovery','noRelinkDuringEvaluation','exclusiveProductionWriter','rolloutBoundaryVerified','freeBudgetReviewed'];
const disposition=['newAccountReporting','historicalReporting','rightsProcedure','retentionPolicy','otherCopies','noticeApproved','budgetReviewed'];
const freshStages=new Set(['capture','baseline','baseline-confirmed','capture-commit','activate-commit']);
function parse(raw,releasePem,privacyPem,now){
 if(typeof raw!=='string'||Buffer.byteLength(raw)>16384)fail();
 const e=JSON.parse(raw);assertPlainMinimalJson(e,12);
 if(!exact(e,['statement','releaseSignature','privacySignature'])||JSON.stringify(e)!==raw||typeof e.statement!=='string')fail();
 const r=key(releasePem),p=key(privacyPem);
 if(r.export({type:'spki',format:'der'}).equals(p.export({type:'spki',format:'der'})))fail();
 signature(e.statement,e.releaseSignature,r,RELEASE);signature(e.statement,e.privacySignature,p,PRIVACY);
 const s=JSON.parse(e.statement);assertPlainMinimalJson(s,128);
 if(JSON.stringify(s)!==e.statement||!exact(s,fields)||s.schema!==1||s.appId!==APP_ID||
 !uuid(s.environmentId)||!version(s.version)||!hex(s.commit,40)||!hex(s.artifactDigest,64)||
 !hex(s.operationalEvidenceDigest,64)||!hex(s.privacyEvidenceDigest,64)||!text(s.policyNotice)||
 s.policyDigest!==hash(s.policyNotice)||!ids(s.excludedInstallationIds)||
 !ms(s.issuedAt)||!ms(s.expiresAt)||s.issuedAt>now||s.expiresAt<=now||
 s.expiresAt-s.issuedAt>60*86400000||!exact(s.provenance,provenance)||
 !provenance.every(k=>s.provenance[k]===true)||!exact(s.disposition,disposition)||
 s.disposition.newAccountReporting!=='not-required-reviewed'||
 s.disposition.historicalReporting!=='resolved-reviewed'||
 !['rightsProcedure','retentionPolicy','otherCopies','noticeApproved','budgetReviewed'].every(k=>s.disposition[k]==='reviewed-approved'))fail();
 return s;
}
// Source is exclusively server environment, never payload or browser context.
// Repeated reads must return the same object within a stable signed configuration.
// A removed/changed/expired configuration invalidates the old object.
export function createJudgeReleaseAuthorityProvider({getEnv,clock=Date.now}={}){
 let cache=null,last=-1;
 function read(){
  const n=clock();if(!ms(n)||n<last)fail();last=n;
  const env=getEnv();if(!env||Object.keys(env).some(k=>k.startsWith('D35_JUDGE_')&&!JUDGE_SETTINGS.includes(k)))fail();
  const raw=JUDGE_SETTINGS.map(k=>Object.hasOwn(env,k)?env[k]:null);
  if(raw.some(x=>typeof x!=='string'||!x))fail();
  return {n,raw};
 }
 function matches(a,b){return a.length===b.length&&a.every((x,i)=>x===b[i]);}
 function get(){
  try{
   const {n,raw}=read();
   if(cache&&matches(raw,cache.raw)&&n<cache.statement.expiresAt)return cache.authority;
   cache=null;
   const s=parse(...raw,n);
   function current(){try{const v=read();return matches(v.raw,raw)&&v.n>=s.issuedAt&&v.n<s.expiresAt;}catch{return false;}}
   function binding(id,versionValue){
    return current()&&exact(id,['appId','environmentId','installationId','cloudId'])&&id.appId===APP_ID&&
    id.environmentId===s.environmentId&&uuid(id.installationId)&&uuid(id.cloudId)&&
    !s.excludedInstallationIds.includes(id.installationId)&&versionValue===s.version;
   }
   const authority=Object.freeze({policyDigest:s.policyDigest,policyNotice:s.policyNotice,
    authorizeRelease:async(id,stage,v,d)=>binding(id,v)&&typeof stage==='string'&&d===s.policyDigest,
    authorizeFresh:async(id,stage,v)=>binding(id,v)&&freshStages.has(stage)});
   cache={raw,statement:s,authority};return authority;
  }catch{cache=null;return null;}
 }
 return get;
}
