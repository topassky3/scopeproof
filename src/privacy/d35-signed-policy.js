// R3B: independently signed scoped operator policy. Source is server-owned.
// No permit to activate production or persist user identities remotely.
import {createPublicKey,verify} from 'node:crypto';
import {exact,uuid,wireScope,scopeOf,bound,failWire} from './d35-remote-wire.js';
import {sameRecordValue as equal} from '../shared/record-equality.js';
import {assertPlainMinimalJson} from './minimal-persistent-schema.js';
const hex=(s,n)=>typeof s==='string'&&s.length===n&&/^[a-f0-9]+$/.test(s);
const phase=['prepare','open','evaluate','observe','close'];
const keys=['schema','binding','cloudId','issuedAt','expiresAt','evidenceDigest','fresh','evaluation','receipt'];
export function policyAnchor(pem){
 if(typeof pem!=='string'||pem.length>1024||!pem.startsWith('-----BEGIN PUBLIC KEY-----'))failWire();
 const k=createPublicKey(pem);if(k.asymmetricKeyType!=='ed25519')failWire();return k;
}
export function verifyD35Policy(envelope,key,now){
 assertPlainMinimalJson(envelope,8);
 if(!exact(envelope,['statement','signature'])||typeof envelope.statement!=='string'||Buffer.byteLength(envelope.statement)>16384||
 typeof envelope.signature!=='string'||!/^[A-Za-z0-9_-]{86}$/.test(envelope.signature))failWire();
 const sig=Buffer.from(envelope.signature,'base64url');
 if(sig.length!==64||sig.toString('base64url')!==envelope.signature||!verify(null,Buffer.from(envelope.statement),key,sig))failWire();
 const p=JSON.parse(envelope.statement);assertPlainMinimalJson(p,2048);
 if(JSON.stringify(p)!==envelope.statement||!exact(p,keys)||p.schema!==1||!uuid(p.cloudId)||!hex(p.evidenceDigest,64)||
 !equal(p.binding,bound(p.binding))||!wireScope(scopeOf(p.binding))||!phase.includes(p.binding.phase)||
 !Number.isSafeInteger(p.issuedAt)||!Number.isSafeInteger(p.expiresAt)||p.issuedAt>now||p.expiresAt<=now||p.expiresAt<=p.issuedAt||p.expiresAt-p.issuedAt>3600000||
 typeof p.fresh!=='boolean'||typeof p.evaluation!=='boolean'||typeof p.receipt!=='boolean')failWire();
 if(p.fresh!==['prepare','open'].includes(p.binding.phase)||p.evaluation!==(p.binding.phase==='evaluate')||p.receipt!==(p.binding.phase==='prepare'))failWire();
 return p;
}
// Ordinary and close use separate anchors. Receipt claims and evidence must
// still be verified by their own mechanisms. No generic signed "allow true".
export function createD35PolicyAuthority({readPolicy,normalPublicKey,closePublicKey,clock=Date.now}={}){
 const ordinary=policyAnchor(normalPublicKey),close=policyAnchor(closePublicKey);
 if(ordinary.export({type:'spki',format:'der'}).equals(close.export({type:'spki',format:'der'}))||typeof readPolicy!=='function'||typeof clock!=='function')failWire();
 return async ({scope,cloudId,action,args})=>{
  try{
   const b=args?.binding;if(!b||!equal(scopeOf(b),scope))return false;
   const purpose=b.phase==='close'?'close':'ordinary',k=purpose==='close'?close:ordinary;
   const a=await readPolicy(purpose,structuredClone(b)),p=verifyD35Policy(a,k,clock());
   if(!equal(p.binding,b)||p.cloudId!==cloudId||!['evidence','observe','complete','confirm'].includes(action)&&!(action==='receipt'&&p.receipt))return false;
   const last=await readPolicy(purpose,structuredClone(b));verifyD35Policy(last,k,clock());return equal(a,last);
  }catch{return false;}
 };
}

// Capture authority is limited to a current signed permit on the exact FIT
// site/environment/version. The remote bootstrap supplies the protected
// evidence source; removing the envelope revokes new requests.
export function createD35RemoteAuthorization({store,readPermitEnvelope,readPolicy,normalPublicKey,closePublicKey,clock=Date.now}={}){
 const phaseAuthority=createD35PolicyAuthority({readPolicy,normalPublicKey,closePublicKey,clock});
 return async x=>{
  try{
   if(!['permit','claim'].includes(x.action))return await phaseAuthority(x);
   const env=await readPermitEnvelope({scope:x.scope,cloudId:x.cloudId}),p=store.readPermit(env);
   if(p.appId!==x.scope.appId||p.environmentId!==x.scope.environmentId||p.version!==x.scope.version||p.cloudId!==x.cloudId)return false;
   if(x.action==='claim'&&!equal(x.args.binding,{...p,installationId:x.scope.installationId}))return false;
   return equal(env,await readPermitEnvelope({scope:x.scope,cloudId:x.cloudId}));
  }catch{return false;}
 };
}
