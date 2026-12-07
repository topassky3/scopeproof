// R3B: scoped remote request handler; no listener or deployed credentials.
// jose is supplied by the trusted remote bootstrap (not from the request).
// The official JWKS and issuer/audience are fixed; commercial Cloud only.
import {randomUUID} from 'node:crypto';
import {APP_ID} from '../src/privacy/fresh-installation.js';
import {D35_OBSERVATION_MS,D35_INSTALL_SPACING_MS,D35_APP_SPACING_MS} from '../src/privacy/d35-version-broker.js';
import {sameRecordValue as equal} from '../src/shared/record-equality.js';
import {REMOTE_PATH,REMOTE_KEY, WIRE_MS,failWire,exact,uuid,digest,authenticateD35Message,scopeOf} from '../src/privacy/d35-remote-wire.js';
export const FIT_JWKS='https://forge.cdn.prod.atlassian-dev.net/.well-known/jwks.json';
const appAri='ari:cloud:ecosystem::app/'+APP_ID;
export function createD35FitVerifier(jose){
 if(typeof jose?.jwtVerify!=='function'||typeof jose?.createRemoteJWKSet!=='function')failWire();
 const keys=jose.createRemoteJWKSet(new URL(FIT_JWKS));
 return async token=>(await jose.jwtVerify(token,keys,{audience:appAri,issuer:'forge/invocation-token',requiredClaims:['exp','iat','nbf','jti']})).payload;
}
function fitScope(p,s,now){
 const a=p?.app;
 if(p?.iss!=='forge/invocation-token'||!(p.aud===appAri||Array.isArray(p.aud)&&p.aud.length===1&&p.aud[0]===appAri)||
 !Number.isSafeInteger(p.exp)||!Number.isSafeInteger(p.nbf)||!Number.isSafeInteger(p.iat)||p.exp*1000<=now||p.nbf*1000>now||p.iat*1000>now||
 typeof p.jti!=='string'||!p.jti||p.jti.length>256||p.icLabel!==undefined||
 a?.id!==appAri||a.installationId!=='ari:cloud:ecosystem::installation/'+s.installationId||a.appVersion!==s.version||
 a.environment?.type!=='STAGING'||a.environment.id!=='ari:cloud:ecosystem::environment/'+s.environmentId||
 a.module?.type!=='core:endpoint'||a.module.key!==REMOTE_KEY||!uuid(p.context?.cloudId))failWire();
 return p.context.cloudId;
}
const rowScope=x=>[x.installationId,x.environmentId,x.version];
const sameScope=(a,b)=>equal(rowScope(a),rowScope(b));
const observationLive=(e,s,n)=>e&&sameScope(e,s)&&n>=e.observedAt&&n-e.observedAt<D35_OBSERVATION_MS;
const initial=()=>({schema:1,appId:APP_ID,revision:0,token:randomUUID(),lastAt:0,nextAppAt:0,active:null,entries:[]});
// No generic ledger read/CAS across network. Remote owns global coordination.
// Completion attests the trusted backend's actual successful Installation
// Details GET. It is not independently verified by this remote.
export function createD35RemoteHandler({store,verifyFit,secret,readPermitEnvelope,readEvidence,authorize,clock=Date.now}={}){
 if([verifyFit,readPermitEnvelope,readEvidence,authorize,clock].some(f=>typeof f!=='function')||!store)failWire();
 let last=-1;
 const time=()=>{const n=clock();if(!Number.isSafeInteger(n)||n<0||n<last)failWire();last=n;return n;};
 const load=()=>{const row=store.read();if(row&&time()<row.lastAt)failWire();return row;};
 const swap=(old,next)=>{if(store.compareAndSwap(old,next)!==true||!equal(store.read(),next))failWire();};
 const advance=(r,changes)=>({...r,...changes,revision:r.revision+1,token:randomUUID()});
 return async ({method,path,authorization,signature,body}={})=>{
  try{
   if(method!=='POST'||path!==REMOTE_PATH||typeof authorization!=='string'||authorization.length>16384||!/^Bearer [A-Za-z0-9_.-]+$/.test(authorization))failWire();
   const m=authenticateD35Message(body,signature,secret,time()),s=m.scope;
   const fit=await verifyFit(authorization.slice(7)),cloudId=fitScope(fit,s,time());
   // Reject replay before accessing operational records. Claims survive restart.
   if(store.consumeNonce(digest(m.nonce),m.issuedAt+WIRE_MS)!==true)failWire();
   const args=m.args,action=m.action;
   const gate=async()=>{fitScope(fit,s,time());if(time()-m.issuedAt>=WIRE_MS||await authorize({scope:structuredClone(s),cloudId,action,args:structuredClone(args)})!==true)failWire();fitScope(fit,s,time());if(time()-m.issuedAt>=WIRE_MS)failWire();};
   await gate();
   let value;
   if(action==='permit'||action==='claim'){
    if(!exact(args,action==='permit'?[]:['binding']))failWire();
    const env=await readPermitEnvelope({scope:s,cloudId}),permit=store.readPermit(env);
    if(permit.appId!==APP_ID||permit.environmentId!==s.environmentId||permit.cloudId!==cloudId||permit.version!==s.version)failWire();
    if(action==='permit')value=permit;
    else{if(!equal(args.binding,{...permit,installationId:s.installationId}))failWire();await gate();
     if(!equal(env,await readPermitEnvelope({scope:s,cloudId})))failWire();value=store.claimPermit(env,args.binding)===true;}
    if(!equal(env,await readPermitEnvelope({scope:s,cloudId})))failWire();
   }else if(action==='receipt'){
    if(!exact(args,['row','binding'])||args.row?.payload?.permit?.cloudId!==cloudId||args.binding?.appId!==APP_ID||
     args.binding.installationId!==s.installationId||args.binding.environmentId!==s.environmentId)failWire();
    const env=await readPermitEnvelope({scope:s,cloudId,nonce:args.row.payload.permit.nonce,historical:true});
    value=store.matchesClaim(env,args.row,args.binding)===true;
   }else{
    if(!args?.binding||!equal(scopeOf(args.binding),s)||args.binding.phase==='capture')failWire();
    if(action==='evidence'){
     if(!exact(args,['binding','purpose'])||args.purpose!==(args.binding.phase==='close'?'close':'ordinary'))failWire();
     value=await readEvidence(args.purpose,structuredClone(args.binding));
     if(!exact(value,['statement','signature'])||typeof value.statement!=='string'||typeof value.signature!=='string')failWire();
    }else if(action==='observe'){
     if(!exact(args,['binding']))failWire();
     const old=load(),r=old??initial(),n=time(),e=r.entries.find(x=>x.installationId===s.installationId);
     if(r.active!==null)failWire();
     if(observationLive(e,s,n))value={kind:'observed',observation:e};
     else{
      if(n<r.nextAppAt||e&&n<e.notBefore||!e&&r.entries.length>=20)failWire();
      const active={installationId:s.installationId,environmentId:s.environmentId,version:s.version,token:randomUUID(),startedAt:n};
      const next=advance(r,{active,lastAt:n});await gate();swap(old,next);
      value={kind:'reserved',claim:active};
     }
    }else if(action==='complete'){
     if(!exact(args,['binding','claimToken','version'])||!uuid(args.claimToken)||args.version!==s.version)failWire();
     const r=load(),n=time(),a=r?.active;
     if(!a||!sameScope(a,s)||a.token!==args.claimToken||n-a.startedAt>=D35_OBSERVATION_MS)failWire();
     const item={installationId:s.installationId,environmentId:s.environmentId,version:s.version,token:randomUUID(),observedAt:a.startedAt,notBefore:n+D35_INSTALL_SPACING_MS};
     const next=advance(r,{active:null,lastAt:n,nextAppAt:n+D35_APP_SPACING_MS,entries:[...r.entries.filter(x=>x.installationId!==s.installationId),item]});
     await gate();swap(r,next);value=item;
    }else if(action==='confirm'){
     if(!exact(args,['binding','observation']))failWire();
     const r=load(),e=r?.entries.find(x=>x.installationId===s.installationId);
     value=r?.active===null&&observationLive(e,s,time())&&equal(e,args.observation);
     await gate();const lastRow=load();value=value===true&&lastRow?.active===null&&observationLive(e,s,time())&&equal(e,lastRow.entries.find(x=>x.installationId===s.installationId));
    }else failWire();
   }
   await gate();
   // Only bounded projected values; never raw FIT, global ledger, raw errors.
   return {status:200,body:{schema:1,nonce:m.nonce,value:structuredClone(value)}};
  }catch{return {status:403,body:{code:'D35_REMOTE_AUTHORITY_HELD'}};}
 };
}
