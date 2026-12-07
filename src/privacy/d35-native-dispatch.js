// R6 N01-N05 isolated native composition. Default hosted provider remains null.
// No remote service, production, keys, config or actual installation activation.
import {createHash,createPublicKey,verify,randomUUID} from 'node:crypto';
import {APP_ID,BOOTSTRAP_KEY as B} from './fresh-installation.js';
import {CONTROL_KEY as R} from './managed-writes.js';
import {D35_CONTROL_SCHEMA,d35ControlMatches,d35ImmutableBinding} from './d35-lifecycle.js';
import {NATIVE_SELECTOR,STAGING_AUTHORITY,admitD35Staging,createNativeQaCapability} from './d35-staging-authority.js';
import {NATIVE_R5B} from './minimal-managed-writes.js';
import {runD35JiraReview} from './d35-jira-review.js';
import {KNOWN_NAMESPACE_KEYS,createNamespaceObserver} from './namespace-observation.js';
import {assertPlainMinimalJson} from './minimal-persistent-schema.js';
import {sameRecordValue as equal} from '../shared/record-equality.js';
export const NATIVE_POLICY_KEY='privacy-native:v1:policy';
const P=NATIVE_POLICY_KEY,J='scopeproof-privacy-job';
const BASE={SCOPEPROOF_ACTOR_MODE:'named',SCOPEPROOF_BOOTSTRAP_MODE:'disabled',SCOPEPROOF_PRIVACY_MODE:'disabled',SCOPEPROOF_PRIVACY_WRITE_MODE:'frozen'};
const fail=()=>{throw Error('D35_NATIVE_OPERATION_HELD');};
const absent=x=>x===undefined||x===null;
const exact=(v,ks)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===ks.length&&ks.every(k=>Object.hasOwn(v,k));
const uuid=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x);
const hex=(x,n)=>typeof x==='string'&&x.length===n&&/^[a-f0-9]+$/.test(x);
const ms=x=>Number.isSafeInteger(x)&&x>=0;
const version=x=>typeof x==='string'&&/^(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})$/.test(x);
const approval=x=>typeof x==='string'&&/^D35-[A-Z0-9-]{1,64}$/.test(x);
// R6.5B.1: signed admission is inert and intentionally has NO version field.
// R2 remote permits remain unchanged. Distinct domain/schema prevent reuse.
function validNativeCapture(s){
 return exact(s,['schema','appId','environmentId','cloudId','commit','buildDigest','configDigest','approvalRef','nonce','issuedAt','expiresAt'])&&
 s.schema===2&&s.appId===APP_ID&&uuid(s.environmentId)&&uuid(s.cloudId)&&hex(s.commit,40)&&hex(s.buildDigest,64)&&hex(s.configDigest,64)&&approval(s.approvalRef)&&uuid(s.nonce)&&
 ms(s.issuedAt)&&ms(s.expiresAt)&&s.expiresAt>s.issuedAt&&s.expiresAt-s.issuedAt<=3600000;
}
const actor=x=>typeof x==='string'&&x.length>=8&&x.length<=128&&x===x.trim()&&x!=='unidentified';
const text=x=>typeof x==='string'&&x.length<=180&&/^[A-Za-z0-9][A-Za-z0-9 ._-]*$/.test(x)&&x===x.trim();
const list=(v,n,f)=>Array.isArray(v)&&v.length>0&&v.length<=n&&v.every(f)&&new Set(v).size===v.length;
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const row=(revision,payload)=>({revision,token:randomUUID(),payload});
const rowOK=x=>exact(x,['revision','token','payload'])&&uuid(x.token)&&typeof x.revision==='string'&&/^(0|[1-9][0-9]*)$/.test(x.revision)&&Number.isSafeInteger(Number(x.revision));
const jobs=KNOWN_NAMESPACE_KEYS.filter(([s,k])=>s==='job'&&k!==B&&k!==R).map(([,k])=>k);
const ui=['scopeproof-issue','scopeproof-project','main-resolver'];
const envOK=(e,mode)=>e&&['isolated-v1','isolated-qa-v1'].includes(mode)&&Object.hasOwn(e,NATIVE_SELECTOR)&&e[NATIVE_SELECTOR]===mode&&Object.entries(BASE).every(([k,v])=>e[k]===v)&&Object.keys(e).every(k=>!k.startsWith('SCOPEPROOF_')||k===NATIVE_SELECTOR||Object.hasOwn(BASE,k));
function configOK(c,qa){
 assertPlainMinimalJson(c,512);
 const fields=['sites','actors','knownIdentifiers','approvedText'];
 if(qa)fields.push('environmentType','environmentId','excludedEnvironmentIds');
 return exact(c,fields)&&(!qa||c.environmentType==='DEVELOPMENT'&&uuid(c.environmentId)&&list(c.excludedEnvironmentIds,64,uuid)&&c.excludedEnvironmentIds.length>=3&&!c.excludedEnvironmentIds.includes(c.environmentId))&&Buffer.byteLength(JSON.stringify(c))<=3072&&list(c.sites,20,uuid)&&list(c.actors,20,actor)&&list(c.knownIdentifiers,99,actor)&&list(c.approvedText,256,text)&&c.actors.every(a=>c.knownIdentifiers.includes(a));
}
function key(pem){if(typeof pem!=='string'||pem.length>1024||!pem.startsWith('-----BEGIN PUBLIC KEY-----'))fail();const k=createPublicKey(pem);if(k.asymmetricKeyType!=='ed25519')fail();return k;}
function signed(e,k,domain){
 assertPlainMinimalJson(e,8);
 if(!exact(e,['statement','signature'])||typeof e.statement!=='string'||Buffer.byteLength(e.statement)>16384||typeof e.signature!=='string'||!/^[A-Za-z0-9_-]{86}$/.test(e.signature))fail();
 const sig=Buffer.from(e.signature,'base64url');if(sig.length!==64||sig.toString('base64url')!==e.signature||!verify(null,Buffer.from(domain+'\n'+e.statement),k,sig))fail();
 const s=JSON.parse(e.statement);assertPlainMinimalJson(s,2048);if(JSON.stringify(s)!==e.statement)fail();return s;
}
function identity(c,qa,config){
 const i=c.installationAri,e=c.environmentAri,a=c.appAri,x=c.installation;
 if(c.environmentType!==(qa?'DEVELOPMENT':'STAGING')||qa&&(e.environmentId!==config.environmentId||config.excludedEnvironmentIds.includes(e.environmentId))||a.appId!==APP_ID||a.toString()!=='ari:cloud:ecosystem::app/'+APP_ID||!uuid(i.installationId)||!uuid(e.environmentId)||
 i.toString()!=='ari:cloud:ecosystem::installation/'+i.installationId||e.toString()!=='ari:cloud:ecosystem::environment/'+APP_ID+'/'+e.environmentId||
 !uuid(c.invocationId)||!x||x.ari.installationId!==i.installationId||x.ari.toString()!==i.toString()||!Array.isArray(x.contexts)||x.contexts.length!==1||
 x.contexts[0].resourceOwner!=='jira'||!uuid(x.contexts[0].cloudId)||!version(c.appVersion))fail();
 return {appId:APP_ID,environmentType:c.environmentType,environmentId:e.environmentId,installationId:i.installationId,cloudId:x.contexts[0].cloudId,version:c.appVersion,invocationId:c.invocationId,moduleKey:c.moduleKey};
}
const projected=scope=>({...BASE,[STAGING_AUTHORITY]:JSON.stringify({schema:1,entries:[scope]})});
const summary=(phase,extra={})=>({phase,...extra,releaseReady:false,rightsComplete:false});
export async function runD35NativeDispatch(deps,{entry,operation,request,event,getContext,getEnv,provider}={}){
 try{
  if(provider?.isolated!==true||typeof provider.readConfig!=='function')fail();
  const env=getEnv(),mode=env?.[NATIVE_SELECTOR],qa=mode==='isolated-qa-v1';
  if(!envOK(env,mode))fail();
  const config=structuredClone(provider.readConfig());
  if(!configOK(config,qa))fail();
  const context=getContext(),start=identity(context,qa,config);
  if(!config.sites.includes(start.cloudId))fail();
  const nativeQa=qa?createNativeQaCapability(context,config):undefined;
  const digest=hash(config),release=key(provider.releasePublicKey),ordinary=key(provider.ordinaryPublicKey),close=key(provider.closePublicKey);
  if(new Set([release,ordinary,close].map(k=>k.export({type:'spki',format:'der'}).toString('hex'))).size!==3)fail();
  let last=-1;
  const now=()=>{const n=(provider.clock??Date.now)();if(!ms(n)||n<last)fail();last=n;return n;};
  const gate=()=>{if(!envOK(getEnv(),mode)||!equal(identity(getContext(),qa,config),start)||!equal(provider.readConfig(),config))fail();return now();};
  const timed=s=>{const n=gate();if(!ms(s.issuedAt)||!ms(s.expiresAt)||s.issuedAt>n||s.expiresAt<=n||s.expiresAt-s.issuedAt>3600000)fail();};
  gate();
  const {kvs,Filter,FilterConditions,api,route}=deps,obs=createNamespaceObserver({kvs}),get=k=>obs.read('job',k);
  const eq=FilterConditions.equalTo??FilterConditions.equalsTo,missing=()=>new Filter().and('revision',FilterConditions.notExists());
  const condition=x=>absent(x)?missing():new Filter().and('revision',eq(x.revision)).and('token',eq(x.token));
  const options=x=>({entityName:J,conditions:condition(x)});
  const guardedJobs=tx=>{for(const k of jobs)tx=tx.check(k,options(undefined));return tx;};
  async function observe(expected,scope){
   for(let pass=0;pass<2;pass++){
    for(const s of ['job','kvs','ces']){
     gate();const page=await obs.listPage(s),wanted=s==='job'?Object.keys(expected).sort():[];
     if(page.nextCursor!==undefined&&!absent(page.nextCursor)||!equal([...page.keys].sort(),wanted))fail();
    }
    for(const [s,k] of KNOWN_NAMESPACE_KEYS){gate();const v=await obs.read(s,k);if(s==='job'&&Object.hasOwn(expected,k)?!equal(v,expected[k]):!absent(v))fail();}
    const policy=await get(P);if(!equal(policy,expected[P])&&!(absent(policy)&&absent(expected[P])))fail();
    if(scope){for(const i of scope.issues)for(const s of ['kvs','ces'])if(!absent(await obs.read(s,'review:'+i.id)))fail();
     if(!absent(await obs.read('kvs','project:'+scope.projectId+':issues')))fail();}
   }gate();
  }
  async function commit(tx,expected,check){
   await check();try{await tx.execute();}catch{/* exact readback, no retry */}
   await check();for(const [k,v] of Object.entries(expected))if(!equal(await get(k),v))fail();await check();
  }
  if(entry==='scheduled')fail(); // no ordinary reporting or successful audit claim
  if(entry==='installation'){
   if(start.moduleKey!=='scopeproof-install-capture'||event?.id!==start.installationId||event?.app?.id!==APP_ID||event.app.version!==start.version||event.environment!==undefined&&event.environment.id!==start.environmentId)fail();
   const permit=provider.readPermit?.(),s=verifyNativeCaptureEnvelope(permit,release);
   if(s.environmentId!==start.environmentId||s.cloudId!==start.cloudId||s.configDigest!==digest)fail();
   const check=async()=>{timed(s);if(!equal(provider.readPermit(),permit))fail();};
   await check();const payload={schema:2,kind:'native-install-event-v2',installationId:start.installationId,cloudId:start.cloudId,permitDigest:hash(s),configDigest:digest,environmentId:s.environmentId,version:start.version,commit:s.commit,buildDigest:s.buildDigest,approvalRef:s.approvalRef};
   const existing=await get(B);if(!absent(existing)){if(!rowOK(existing)||existing.revision!=='0'||!equal(existing.payload,payload))fail();await observe({[B]:existing});await check();return summary('captured');}
   await observe({});const next=row('0',payload);
   await commit(guardedJobs(kvs.transact().check(R,options(undefined)).check(P,options(undefined)).set(B,next,options(undefined))),{[B]:next},check);
   return summary('captured');
  }
  if(entry!=='resolver'||!ui.includes(start.moduleKey)||!config.actors.includes(request?.context?.accountId)||request.context.accountType!=='licensed')fail();
  const actorId=request.context.accountId;
  async function admin(){
   gate();if(request.context.accountId!==actorId||request.context.accountType!=='licensed')fail();
   const res=await api.asUser().requestJira(route`/rest/api/3/mypermissions?permissions=ADMINISTER`,{method:'GET',headers:{Accept:'application/json'}});
   if(res?.ok!==true||res.status!==200||(await res.json())?.permissions?.ADMINISTER?.havePermission!==true)fail();gate();
  }
  async function scopeOK(scope){
   gate();const a=await admitD35Staging({context:getContext(),env:projected(scope),operation:'getReview',nativeQa,verifyDeployment:async x=>x.version===start.version});
   gate();if(a.installationId!==start.installationId||a.environmentId!==start.environmentId||a.environmentType!==start.environmentType)fail();return d35ImmutableBinding(a);
  }
  async function grant(envelopes,kind,live=true){
   if(!exact(envelopes,kind==='close'?['close']:['release','ordinary']))fail();
   const s=kind==='close'?signed(envelopes.close,close,'scopeproof-native-close-v1'):signed(envelopes.release,release,'scopeproof-native-release-v1');
   if(kind!=='close'&&!equal(s,signed(envelopes.ordinary,ordinary,'scopeproof-native-policy-v1')))fail();
   if(!exact(s,['schema','kind','scope','cloudId','configDigest','evidenceDigest','receiptToken','policyToken','controlToken','issuedAt','expiresAt'])||s.schema!==1||s.kind!==kind||s.cloudId!==start.cloudId||s.configDigest!==digest||!hex(s.evidenceDigest,64))fail();
   if(live)timed(s);else if(!ms(s.issuedAt)||!ms(s.expiresAt)||s.expiresAt<=s.issuedAt||s.expiresAt-s.issuedAt>3600000)fail();
   if(![s.receiptToken,s.policyToken,s.controlToken].every(x=>x===null||uuid(x)))fail();
   const binding=await scopeOK(s.scope);return {s,binding};
  }
  function captureOK(r,s){return rowOK(r)&&r.revision==='0'&&exact(r.payload,['schema','kind','installationId','cloudId','permitDigest','configDigest','environmentId','version','commit','buildDigest','approvalRef'])&&r.payload.schema===2&&r.payload.kind==='native-install-event-v2'&&r.payload.installationId===start.installationId&&r.payload.cloudId===start.cloudId&&r.payload.configDigest===digest&&r.payload.environmentId===start.environmentId&&r.payload.version===start.version&&r.payload.version===s.scope.version&&r.payload.commit===s.scope.commit&&r.payload.buildDigest===s.scope.buildDigest&&r.payload.approvalRef===s.scope.approvalRef&&hex(r.payload.permitDigest,64);}
  async function policyOK(p,kind,live=true){
   if(!rowOK(p)||p.revision!==(kind==='prepare'?'0':'1')||!exact(p.payload,['schema','envelopes'])||p.payload.schema!==1)fail();
   return grant(p.payload.envelopes,kind,live);
  }
  if(operation==='nativeAdmin'){
   assertPlainMinimalJson(request.payload,64);const q=structuredClone(request.payload);
   await admin();
   if(exact(q,['action'])&&q.action==='status'){
    const r=await get(B),c=await get(R),p=await get(P);await admin();
    if(!rowOK(r)||!['native-install-event-v2','native-install-promoted'].includes(r.payload?.kind)||r.payload.installationId!==start.installationId)fail();
    if(qa){const capture=r.payload.kind==='native-install-promoted'?r.payload.capture:r;
     if(!rowOK(capture)||capture.payload?.kind!=='native-install-event-v2'||capture.payload.configDigest!==digest||capture.payload.environmentId!==start.environmentId||capture.payload.installationId!==start.installationId||capture.payload.cloudId!==start.cloudId||capture.payload.version!==start.version)fail();}
    return summary(c?.payload?.phase??'captured',{version:start.version,receiptToken:r.token,controlToken:c?.token??null,policyToken:p?.token??null});
   }
   if(!exact(q,['action','envelopes'])||!['prepare','open','close'].includes(q.action))fail();
   const kind=q.action,{s,binding}=await grant(q.envelopes,kind),check=async()=>{timed(s);await admin();timed(s);};
   if(kind==='close'){
    const c=await get(R);if(!d35ControlMatches(c,binding)||s.controlToken!==c.token||s.receiptToken!==null||s.policyToken!==null||c.payload.phase==='closed')fail();
    const next=row(String(Number(c.revision)+1),{...c.payload,phase:'closed'});if(!rowOK(next))fail();
    await commit(kvs.transact().set(R,next,options(c)),{[R]:next},check);return summary('closed');
   }
   const r=await get(B),c=await get(R),p=await get(P);
   if(!rowOK(r)||s.receiptToken!==r.token)fail();
   if(kind==='prepare'){
    if(!captureOK(r,s)||!absent(c)||!absent(p)||s.policyToken!==null||s.controlToken!==null)fail();
    await observe({[B]:r},s.scope);
    const next=row('1',{schema:1,kind:'native-install-promoted',installationId:start.installationId,binding,capture:r}),control=row('0',{schema:D35_CONTROL_SCHEMA,binding,phase:'frozen',keys:[]}),policy=row('0',{schema:1,envelopes:q.envelopes});
    await commit(guardedJobs(kvs.transact().set(B,next,options(r)).set(R,control,options(undefined)).set(P,policy,options(undefined))),{[B]:next,[R]:control,[P]:policy},check);return summary('frozen');
   }
   const old=await policyOK(p,'prepare',false);
   if(!d35ControlMatches(c,binding)||c.payload.phase!=='frozen'||s.controlToken!==c.token||s.policyToken!==p.token||!equal(old.binding,binding)||old.s.evidenceDigest!==s.evidenceDigest||r.revision!=='1'||!exact(r.payload,['schema','kind','installationId','binding','capture'])||r.payload.schema!==1||r.payload.kind!=='native-install-promoted'||r.payload.installationId!==start.installationId||!equal(r.payload.binding,binding)||!captureOK(r.payload.capture,s)||old.s.receiptToken!==r.payload.capture.token)fail();
   await observe({[B]:r,[R]:c,[P]:p},s.scope);
   const next=row('1',{...c.payload,phase:'open'}),policy=row('1',{schema:1,envelopes:q.envelopes});
   await commit(guardedJobs(kvs.transact().check(B,options(r)).set(R,next,options(c)).set(P,policy,options(p))),{[B]:r,[R]:next,[P]:policy},check);return summary('open');
  }
  if(!['command','getReview','listReviews'].includes(operation))fail();
  const p=await get(P),{s,binding}=await policyOK(p,'open'),r=await get(B),c=await get(R);
  if(!rowOK(r)||r.revision!=='1'||r.token!==s.receiptToken||!exact(r.payload,['schema','kind','installationId','binding','capture'])||r.payload.schema!==1||r.payload.kind!=='native-install-promoted'||r.payload.installationId!==start.installationId||!equal(r.payload.binding,binding)||!captureOK(r.payload.capture,s)||!d35ControlMatches(c,binding)||c.payload.phase!=='open')fail();
  const check=()=>{timed(s);if(request.context.accountId!==actorId)fail();};
  const current=async stage=>{check();if(['entry','commit-confirmed','result','list-final','read-result','recovery'].includes(stage)){
    if(!equal(await get(P),p)||!equal(await get(B),r))fail();
    const control=await get(R);if(!d35ControlMatches(control,binding)||control.payload.phase!=='open')fail();}check();return true;};
  const result=await runD35JiraReview({...deps,nativeExperiment:NATIVE_R5B,nativeFence:{key:P,receipt:r,policy:p},approvedText:config.approvedText,knownIdentifiers:config.knownIdentifiers},{
   operation,request,getContext,nativeQa,getEnv:()=>{check();return projected(s.scope);},
   verifyDeployment:async a=>{check();return equal(d35ImmutableBinding(a),binding)&&a.version===s.scope.version;},
   authorizeActor:async id=>{check();return id===actorId;},verifyEvaluation:async(b,stage)=>equal(b,binding)&&await current(stage)});
  return operation==='listReviews'?result:{...result,d35Mode:'staging-minimized'};
 }catch(e){if(e?.message==='D35_REVIEW_OUTCOME_UNKNOWN_RELOAD')throw Error(e.message);fail();}
}

 // Shared validators for the isolated prepared provider. No authority is
 // created here; the hosted default remains null.
export {identity as nativeDispatchIdentity,configOK as nativeConfigOK};
export function verifyNativeCaptureEnvelope(envelope,releaseKey){
 const s=signed(envelope,releaseKey,'scopeproof-native-capture-v2');
 if(!validNativeCapture(s))fail();
 return s;
}
