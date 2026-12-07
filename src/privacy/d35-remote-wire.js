// R3B: transport wire contract; server-only import, no UI exports.
// A FIT authenticates Forge, not the caller-controlled JSON body. A separate
// backend-only secret authenticates the exact body. No account IDs or reviews.
import {createHmac,createHash,randomUUID,timingSafeEqual} from 'node:crypto';
import {APP_ID} from './fresh-installation.js';
import {assertPlainMinimalJson} from './minimal-persistent-schema.js';
export const REMOTE_PATH='/d35/v1/authority';
export const REMOTE_KEY='scopeproof-d35-authority';
export const WIRE_MS=60000;
export const failWire=()=>{throw Error('D35_REMOTE_AUTHORITY_HELD');};
export const exact=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
export const uuid=s=>typeof s==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(s);
export const version=s=>typeof s==='string'&&/^(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})$/.test(s);
export const digest=s=>createHash('sha256').update(s).digest('hex');
const keyOK=k=>Buffer.isBuffer(k)&&k.length===32;
export const bindingFields=['appId','environmentId','installationId','projectId','projectKey','issues','commit','buildDigest','version','approvalRef','phase'];
export const bound=a=>Object.fromEntries(bindingFields.map(k=>[k,a[k]]));
export function contextScope(c){
 try{
  const i=c.installationAri.installationId,e=c.environmentAri.environmentId;
  if(c.environmentType!=='STAGING'||c.appAri.appId!==APP_ID||c.appAri.toString()!=='ari:cloud:ecosystem::app/'+APP_ID||
   !uuid(i)||!uuid(e)||!version(c.appVersion)||c.installationAri.toString()!=='ari:cloud:ecosystem::installation/'+i||
   c.environmentAri.toString()!=='ari:cloud:ecosystem::environment/'+APP_ID+'/'+e)failWire();
  return {appId:APP_ID,environmentId:e,installationId:i,version:c.appVersion};
 }catch{failWire();}
}
export function wireScope(s){return exact(s,['appId','environmentId','installationId','version'])&&s.appId===APP_ID&&uuid(s.environmentId)&&uuid(s.installationId)&&version(s.version);}
export function scopeOf(a){return {appId:a.appId,environmentId:a.environmentId,installationId:a.installationId,version:a.version};}
function mac(key,body){
 if(!keyOK(key))failWire();
 return createHmac('sha256',key).update('POST '+REMOTE_PATH+'\n'+body,'utf8').digest('hex');
}
export function makeD35Message({scope,action,args,secret,now=Date.now()}){
 const value={schema:1,scope,action,args,nonce:randomUUID(),issuedAt:now};
 const body=JSON.stringify(value);parseD35Message(body,now);
 return {body,signature:mac(secret,body),nonce:value.nonce};
}
export function parseD35Message(body,now){
 if(typeof body!=='string'||Buffer.byteLength(body)>32768||!Number.isSafeInteger(now)||now<0)failWire();
 const v=JSON.parse(body);assertPlainMinimalJson(v,2048);
 if(JSON.stringify(v)!==body||!exact(v,['schema','scope','action','args','nonce','issuedAt'])||v.schema!==1||!wireScope(v.scope)||
 !['permit','claim','receipt','evidence','observe','complete','confirm'].includes(v.action)||!uuid(v.nonce)||
 !Number.isSafeInteger(v.issuedAt)||v.issuedAt>now||now-v.issuedAt>=WIRE_MS)failWire();
 return v;
}
export function authenticateD35Message(body,signature,secret,now){
 if(typeof body!=='string'||Buffer.byteLength(body)>32768||typeof signature!=='string'||! /^[a-f0-9]{64}$/.test(signature)||!timingSafeEqual(Buffer.from(signature,'hex'),Buffer.from(mac(secret,body),'hex')))failWire();
 return parseD35Message(body,now);
}
