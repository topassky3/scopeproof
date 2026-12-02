// Offline candidate: no resolver, lifecycle handler or scheduled trigger imports this.
// A frozen registry is preparation only, not authority to write or distribute.
import {randomUUID} from 'node:crypto';
import {isDeepStrictEqual as equal} from 'node:util';
import {APP_ID,BOOTSTRAP_KEY} from './fresh-installation.js';

export const CATALOG_RELEASE_CONTROL='catalog-release:v1:control';
const NOMINAL_CONTROL='privacy-control:v1:reviews', QA_CONTROL='catalog-qa:v1:control';
const JOB='scopeproof-privacy-job', REVIEW='scopeproof-review';
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const result=(status,reason)=>({status,reason,writesEnabled:false,releaseReady:false,reportEligible:false,completeInstallation:false,rightsComplete:false});
const baseEnv=Object.freeze({SCOPEPROOF_ACTOR_MODE:'named',SCOPEPROOF_BOOTSTRAP_MODE:'disabled',SCOPEPROOF_PRIVACY_MODE:'disabled',SCOPEPROOF_PRIVACY_WRITE_MODE:'frozen',SCOPEPROOF_CATALOG_RELEASE_MODE:'prepare'});
function identity(context,env){
 try{
  const installationId=context.installationAri.installationId,environmentId=context.environmentAri.environmentId;
  if(!uuid(installationId)||!uuid(environmentId)||context.environmentType?.toUpperCase()!=='STAGING'||context.moduleKey!=='scopeproof-privacy-audit'||context.appAri.appId!==APP_ID||context.appAri.toString()!=='ari:cloud:ecosystem::app/'+APP_ID||context.installationAri.toString()!=='ari:cloud:ecosystem::installation/'+installationId||env.SCOPEPROOF_CATALOG_RELEASE_INSTALLATION!==installationId||!Object.entries(baseEnv).every(([k,v])=>env[k]===v)||Object.keys(env).some(k=>k.startsWith('SCOPEPROOF_')&&!Object.hasOwn(baseEnv,k)&&k!=='SCOPEPROOF_CATALOG_RELEASE_INSTALLATION'))return null;
  return Object.freeze({appId:APP_ID,installationId,environmentId});
 }catch{return null;}
}
function receiptOK(row,id){
 return exact(row,['revision','token','payload'])&&row.revision==='0'&&uuid(row.token)&&equal(row.payload,{schema:1,kind:'install-event',...id});
}
const exactPage=(page,keys)=>Array.isArray(page?.results)&&page.nextCursor===undefined&&equal(page.results.map(x=>x?.key).sort(),[...keys].sort());

// authorizeFresh must be supplied by a separately reviewed TRUSTED server-side
// authority: independent provisioning/no restore, writer exclusion/quiescence,
// exact installation and explicit permission. A callback is a test seam here;
// there is no live implementation. Index observations alone are insufficient.
export async function prepareFrozenCatalogRelease({kvs,Filter,FilterConditions},context,env,{authorizeFresh}={}){
 const id=identity(context,env);
 if(!id||typeof authorizeFresh!=='function')return result('blocked','authority-or-context');
 try{
  const authorized=async()=>await authorizeFresh(id)===true;
  if(!await authorized())return result('blocked','independent-authority');
  const eq=FilterConditions?.equalTo??FilterConditions?.equalsTo,missing=FilterConditions?.notExists;
  if(typeof eq!=='function'||typeof missing!=='function')return result('held','sdk-unverified');
  const jobs=kvs.entity(JOB),reviews=kvs.entity(REVIEW);
  const receipt=await jobs.get(BOOTSTRAP_KEY);
  if(!receiptOK(receipt,id))return result('held','receipt-unverified');
  const snapshot=structuredClone(receipt);
  const observedEmpty=async()=>{
   for(const key of [NOMINAL_CONTROL,QA_CONTROL,CATALOG_RELEASE_CONTROL])if(await jobs.get(key)!=null)return false;
   return equal(snapshot,await jobs.get(BOOTSTRAP_KEY))&&
    exactPage(await kvs.query().limit(2).getMany(),[])&&
    exactPage(await reviews.query().index('by-key').limit(2).getMany(),[])&&
    exactPage(await jobs.query().index('by-key').limit(2).getMany(),[BOOTSTRAP_KEY]);
  };
  if(!await observedEmpty()||!await authorized()||!await observedEmpty())return result('held','fresh-cutover-unverified');
  const value={revision:'0',token:randomUUID(),payload:{schema:1,kind:'catalog-release',...id,phase:'frozen',keys:[]}};
  const absent=()=>new Filter().and('revision',missing.call(FilterConditions));
  const receiptCondition=new Filter().and('revision',eq.call(FilterConditions,snapshot.revision)).and('token',eq.call(FilterConditions,snapshot.token));
  try{
   await kvs.transact().check(BOOTSTRAP_KEY,{entityName:JOB,conditions:receiptCondition})
    .check(NOMINAL_CONTROL,{entityName:JOB,conditions:absent()})
    .check(QA_CONTROL,{entityName:JOB,conditions:absent()})
    .set(CATALOG_RELEASE_CONTROL,value,{entityName:JOB,conditions:absent()}).execute();
  }catch{/* unknown outcome: exact receipt only, never retry */}
  if(!equal(value,await jobs.get(CATALOG_RELEASE_CONTROL))||!equal(snapshot,await jobs.get(BOOTSTRAP_KEY)))return result('held','commit-unconfirmed');
  if(await jobs.get(NOMINAL_CONTROL)!=null||await jobs.get(QA_CONTROL)!=null||!await authorized())return result('held','post-cutover-unverified');
  return result('prepared','frozen-registry-only');
 }catch{return result('held','preparation-unconfirmed');}
}
