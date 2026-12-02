// Offline, read-only inspection candidate for the known, CLOSED staging QA.
// Not wired to Forge. No report, mutation, authorization or completeness proof.
import { APP_ID, BOOTSTRAP_KEY } from './fresh-installation.js';
import { CONTROL_KEY } from './managed-writes.js';
import { CATALOG_QA_CONTROL } from './catalog-qa-runtime.js';
import { assertCatalogReview } from './catalog-candidate.js';
import { assertMinimalWrapperSchema } from './minimal-schema.js';
import { actorInventory } from './review-data.js';
import { readReviewForUse } from '../review-read.js';
import { sameRecordValue } from '../shared/record-equality.js';

const INSTALL='1cde5a1c-3781-4000-aeab-ffecd31f2f5e';
const ENV='4f7a092a-16b1-4ac7-a55f-d295a92b4754';
const JOB='scopeproof-privacy-job', REVIEW='scopeproof-review';
const TARGET='catalog-qa:review:66408', NOMINAL_TARGET='review:66408';
const uuid=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x);
const absent=x=>x==null;
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const wrapper=(row,rev)=>exact(row,['revision','token','payload'])&&row.revision===rev&&uuid(row.token);
const result=(status,reason,counts=null)=>({status,reason,counts,completeInstallation:false,rightsComplete:false,cleanupAuthorized:false,reportEligible:false,releaseReady:false,writesEnabled:false});
const fail=reason=>{throw new Error(reason);};
const allowedReasons=new Set(['receipt','catalog-control','nominal-control','nominal-record','catalog-record','unexpected-index','legacy-copy','unstable-read','size-budget']);
const copy=v=>{
 if(v==null)return null;
 if(Buffer.byteLength(JSON.stringify(v),'utf8')>256*1024)fail('size-budget');
 return structuredClone(v);
};
function pageKeys(page,expected){
 return Array.isArray(page?.results)&&page.nextCursor===undefined&&page.results.length===expected.length&&
  sameRecordValue(page.results.map(r=>r?.key).sort(),[...expected].sort());
}

export async function inspectClosedCatalogQa(kvs){
 try{
  const jobs=kvs.entity(JOB),reviews=kvs.entity(REVIEW);
  const receipt=copy(await jobs.get(BOOTSTRAP_KEY));
  if(!wrapper(receipt,'0')||!sameRecordValue(receipt.payload,{schema:1,kind:'install-event',appId:APP_ID,installationId:INSTALL,environmentId:ENV}))fail('receipt');
  const control=copy(await jobs.get(CATALOG_QA_CONTROL));
  if(!wrapper(control,'1')||!sameRecordValue(control.payload,{schema:1,kind:'catalog-qa',appId:APP_ID,installationId:INSTALL,environmentId:ENV,projectId:'10203',issueId:'66408',issueKey:'SPS-2',phase:'closed'}))fail('catalog-control');
  const registry=copy(await jobs.get(CONTROL_KEY));
  if(!wrapper(registry,'1')||!exact(registry.payload,['schema','phase','keys'])||registry.payload.schema!==1||registry.payload.phase!=='open'||!Array.isArray(registry.payload.keys)||registry.payload.keys.length!==1||typeof registry.payload.keys[0]!=='string'||!/^review:[1-9][0-9]{0,47}$/.test(registry.payload.keys[0])||registry.payload.keys[0]===NOMINAL_TARGET)fail('nominal-control');
  const namedKey=registry.payload.keys[0];
  const named=copy(await reviews.get(namedKey));
  const n=named?.review;
  if(!n||!uuid(named.token)||named.revision!=='1'||n.revision!==1||n.issueKey!=='SPS-1'||n.issueId!==namedKey.slice(7)||n.projectId!=='10203'||n.projectKey!=='SPS'||named.issueKey!==n.issueKey||named.projectId!==n.projectId||!readReviewForUse(n).ok)fail('nominal-record');
  const namedAccounts=actorInventory(n).size;
  const catalog=copy(await reviews.get(TARGET));
  try{
   assertMinimalWrapperSchema(catalog);assertCatalogReview(catalog.review);
   const r=catalog.review;
   if(!uuid(catalog.token)||catalog.revision!=='10'||r.revision!==10||catalog.projectId!=='10203'||catalog.issueKey!=='SPS-2'||r.issueId!=='66408'||r.issueKey!=='SPS-2'||r.projectId!=='10203'||r.projectKey!=='SPS'||!readReviewForUse(r).ok)fail('catalog-record');
  }catch{fail('catalog-record');}
  const absentKeys=[namedKey,NOMINAL_TARGET,TARGET];
  async function checkAbsence(){
   for(const k of absentKeys)if(!absent(await kvs.get(k)))fail('legacy-copy');
   if(!absent(await reviews.get(NOMINAL_TARGET)))fail('nominal-record');
  }
  async function checkIndexes(){
   // Limits deliberately exceed the expected counts. Unknown or truncated pages HOLD.
   if(!pageKeys(await kvs.query().limit(1).getMany(),[])||
      !pageKeys(await reviews.query().index('by-key').limit(3).getMany(),[namedKey,TARGET])||
      !pageKeys(await jobs.query().index('by-key').limit(4).getMany(),[BOOTSTRAP_KEY,CONTROL_KEY,CATALOG_QA_CONTROL]))fail('unexpected-index');
  }
  await checkAbsence();await checkIndexes();
  for(const [store,k,old] of [[jobs,BOOTSTRAP_KEY,receipt],[jobs,CONTROL_KEY,registry],[jobs,CATALOG_QA_CONTROL,control],[reviews,namedKey,named],[reviews,TARGET,catalog]]){
   if(!sameRecordValue(old,copy(await store.get(k))))fail('unstable-read');
  }
  await checkAbsence();await checkIndexes();
  return result('observed','bounded-closed-qa',{nominalReviews:1,catalogReviews:1,nominalStructuredAccounts:namedAccounts,catalogRevision:catalog.review.revision,auxiliaryRecords:3,legacyCopiesObserved:0,stableReadback:true});
 }catch(e){return result('held',allowedReasons.has(e?.message)?e.message:'inspection-unconfirmed');}
}

// Explicit one-installation inspection. Never an authorization to mutate or report.
export const J5_INSPECTION_MODE='closed-sps-qa-v1';
const j5Env=Object.freeze({
 SCOPEPROOF_ACTOR_MODE:'named',
 SCOPEPROOF_BOOTSTRAP_MODE:'disabled',
 SCOPEPROOF_PRIVACY_MODE:'disabled',
 SCOPEPROOF_PRIVACY_WRITE_MODE:'frozen',
 SCOPEPROOF_J5_INSPECT:J5_INSPECTION_MODE
});
export function closedCatalogInspectionAllowed(context,env){
 try{
  return context.environmentType.toUpperCase()==='STAGING'&&
   context.moduleKey==='scopeproof-privacy-audit'&&
   context.appAri.appId===APP_ID&&context.appAri.toString()==='ari:cloud:ecosystem::app/'+APP_ID&&
   context.installationAri.installationId===INSTALL&&context.installationAri.toString()==='ari:cloud:ecosystem::installation/'+INSTALL&&
   context.environmentAri.environmentId===ENV&&
   Object.entries(j5Env).every(([k,v])=>env[k]===v)&&
   Object.keys(env).every(k=>!k.startsWith('SCOPEPROOF_')||Object.hasOwn(j5Env,k));
 }catch{return false;}
}
export async function runClosedCatalogInspection(kvs,context,env){
 if(!closedCatalogInspectionAllowed(context,env))return result('blocked','configuration-or-context');
 return inspectClosedCatalogQa(kvs);
}
