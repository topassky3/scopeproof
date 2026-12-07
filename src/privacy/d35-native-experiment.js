// R5 isolated Forge-native trust model experiment. NOT a substitute for
// E4B's independent installed-version observation; no hosted activation.
// Trusted sync local source, two independently pinned public keys, no network.
// It deliberately does not implement capture, prepare, open, close or production.
import {createPublicKey,verify} from 'node:crypto';
import {verifyEnvelope} from './d35-deployment-verifier.js';
import {d35ImmutableBinding} from './d35-lifecycle.js';
import {NATIVE_R5B} from './minimal-managed-writes.js';
import {runD35JiraReview} from './d35-jira-review.js';
import {assertPlainMinimalJson} from './minimal-persistent-schema.js';
import {sameRecordValue as equal} from '../shared/record-equality.js';
import {APP_ID} from './fresh-installation.js';
const fail=()=>{throw Error('D35_NATIVE_EXPERIMENT_HELD');};
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const uuid=s=>typeof s==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(s);
const actor=s=>typeof s==='string'&&s.length>=8&&s.length<=128&&s===s.trim()&&s!=='unidentified';
const text=s=>typeof s==='string'&&s.length<=180&&/^[A-Za-z0-9][A-Za-z0-9 ._-]*$/.test(s)&&s===s.trim();
const list=(v,max,check)=>Array.isArray(v)&&v.length>0&&v.length<=max&&v.every(check)&&new Set(v).size===v.length;
const bindingFields=['appId','environmentId','installationId','projectId','projectKey','issues','commit','buildDigest','version','approvalRef','phase'];
const binding=a=>Object.fromEntries(bindingFields.map(k=>[k,a[k]]));
const ms=v=>Number.isSafeInteger(v)&&v>=0;
function anchor(pem){
 if(typeof pem!=='string'||pem.length>1024||!pem.startsWith('-----BEGIN PUBLIC KEY-----'))fail();
 const k=createPublicKey(pem);if(k.asymmetricKeyType!=='ed25519')fail();return k;
}
function policy(envelope,key,a,release,now){
 assertPlainMinimalJson(envelope,8);
 if(!exact(envelope,['statement','signature'])||typeof envelope.statement!=='string'||Buffer.byteLength(envelope.statement)>32768||
 typeof envelope.signature!=='string'||!/^[A-Za-z0-9_-]{86}$/.test(envelope.signature))fail();
 const sig=Buffer.from(envelope.signature,'base64url');
 if(sig.length!==64||sig.toString('base64url')!==envelope.signature||!verify(null,Buffer.from(envelope.statement),key,sig))fail();
 const p=JSON.parse(envelope.statement);assertPlainMinimalJson(p,2048);
 if(JSON.stringify(p)!==envelope.statement||!exact(p,['schema','binding','evidenceDigest','issuedAt','expiresAt','actors','approvedText','knownIdentifiers'])||
 p.schema!==1||!equal(p.binding,binding(a))||p.evidenceDigest!==release.evidenceDigest||
 !ms(p.issuedAt)||!ms(p.expiresAt)||p.issuedAt>now||p.expiresAt<=now||p.expiresAt-p.issuedAt>3600000||
 !list(p.actors,20,actor)||!list(p.approvedText,256,text)||!list(p.knownIdentifiers,99,actor)||
 !p.actors.every(id=>p.knownIdentifiers.includes(id)))fail();
 return p;
}
function contextOK(c,a,invocationId){
 return c?.environmentType==='STAGING'&&c.invocationId===invocationId&&uuid(invocationId)&&c.appVersion===a.version&&
 c.moduleKey===a.moduleKey&&c.appAri.appId===APP_ID&&c.appAri.toString()==='ari:cloud:ecosystem::app/'+APP_ID&&
 c.environmentAri.environmentId===a.environmentId&&c.environmentAri.toString()==='ari:cloud:ecosystem::environment/'+APP_ID+'/'+a.environmentId&&
 c.installationAri.installationId===a.installationId&&c.installationAri.toString()==='ari:cloud:ecosystem::installation/'+a.installationId;
}
export async function runD35NativeExperiment(deps,{operation,request,getContext,getEnv,readBundle,releasePublicKey,policyPublicKey,clock=Date.now,isolated,optimize=false}={}){
 try{
  if(isolated!==true||!['getReview','command','listReviews'].includes(operation)||[getContext,getEnv,readBundle,clock].some(x=>typeof x!=='function'))fail();
  const releaseKey=anchor(releasePublicKey),policyKey=anchor(policyPublicKey);
  if(releaseKey.export({type:'spki',format:'der'}).equals(policyKey.export({type:'spki',format:'der'})))fail();
  const invocationId=getContext().invocationId,accountId=request?.context?.accountId;
  if(!uuid(invocationId)||!actor(accountId)||request.context.accountType!=='licensed')fail();
  assertPlainMinimalJson(request.payload,32);
  const detached={context:{accountId,accountType:'licensed'},payload:structuredClone(request.payload)};
  let last=-1,held=false,selected,approved,releaseEnd;
  const time=()=>{const n=clock();if(!ms(n)||n<last)fail();last=n;return n;};
  const first=readBundle();assertPlainMinimalJson(first,16);
  if(!exact(first,['deployment','policy']))fail();
  const pinned=structuredClone(first);
  // Policy values are not trusted until verifyDeployment verifies signatures.
  // Parse just to supply the store arguments; no store can be reached before
  // E1 admission and the signed policy validation.
  const initial=JSON.parse(pinned.policy.statement);assertPlainMinimalJson(initial,2048);
  const check=()=>{
   if(held||!selected||!contextOK(getContext(),selected,invocationId)||!equal(readBundle(),pinned))fail();
   const n=time();if(n>=releaseEnd||n>=approved.expiresAt)fail();
  };
  const guarded=fn=>{try{return fn();}catch{held=true;return false;}};
  const verifyDeployment=async a=>guarded(()=>{
   if(held||a.phase!=='evaluate'||a.operation!==operation||a.appId!==APP_ID||!contextOK(getContext(),a,invocationId))fail();
   if(!selected){
    const n=time(),release=verifyEnvelope(pinned.deployment,releaseKey,a,n);
    approved=policy(pinned.policy,policyKey,a,release,n);
    releaseEnd=Date.parse(release.expiresAt);selected=structuredClone(a);
   }
   if(!equal(a,selected))fail();check();return true;
  });
  const authorizeActor=async(id,a)=>guarded(()=>{check();return equal(selected,a)&&id===accountId&&approved.actors.includes(id);});
  const verifyEvaluation=async b=>guarded(()=>{check();return equal(b,d35ImmutableBinding(selected))&&approved.actors.includes(accountId);});
  return await runD35JiraReview({...deps,nativeExperiment:optimize===true?NATIVE_R5B:undefined,approvedText:initial.approvedText,knownIdentifiers:initial.knownIdentifiers},{
   operation,request:detached,getContext,getEnv,verifyDeployment,authorizeActor,verifyEvaluation});
 }catch(e){if(e?.message==='D35_REVIEW_OUTCOME_UNKNOWN_RELOAD')throw Error(e.message);fail();}
}
