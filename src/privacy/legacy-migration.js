import { randomUUID } from 'node:crypto';
import { ENTITY } from '../ces-adapter.js';
import { MAX_REVIEW_BYTES } from '../review-store.js';
import { readReviewForUse } from '../review-read.js';
import { sameRecordValue } from '../shared/record-equality.js';
import { actorInventory } from './review-data.js';

const absent=v=>v==null;
const validKey=k=>typeof k==='string'&&/^review:[0-9]+$/.test(k);
function checked(key,r){
  if(!validKey(key)||!readReviewForUse(r).ok||'review:'+r.issueId!==key)throw Error('PRIVACY_MIGRATION_IDENTITY');
  actorInventory(r);
  return r;
}
function checkedCes(key,row){
  const r=checked(key,row?.review);
  if(row.projectId!==r.projectId||row.issueKey!==r.issueKey||row.revision!==String(r.revision)||
    typeof row.token!=='string'||!row.token||Object.keys(row).some(k=>!['projectId','issueKey','revision','token','review'].includes(k)))
    throw Error('PRIVACY_MIGRATION_WRAPPER');
  return r;
}
const prefix=(a,b)=>Array.isArray(a)&&Array.isArray(b)&&a.length<=b.length&&sameRecordValue(a,b.slice(0,a.length));
// Strict append-only history proof for the known domain schema. Unknown or
// divergent fields, redacted historical actors, moved issues and rewritten
// notes fail closed. No merge or reconstruction of missing history.
export function legacyContainedInCes(legacy,current){
  if(!readReviewForUse(legacy).ok||!readReviewForUse(current).ok||
     current.revision<legacy.revision)return false;
  if(current.revision===legacy.revision)return sameRecordValue(legacy,current);
  if(!['evidence','events','approvals'].every(k=>prefix(legacy[k],current[k]))||
    legacy.requirements.length>current.requirements.length)return false;
  const projected=[];
  for(let i=0;i<legacy.requirements.length;i++){
    const old=legacy.requirements[i],next=current.requirements[i];
    if(old.id!==next.id||old.version>next.version||!prefix(old.versions,next.versions))return false;
    if(old.version===next.version){if(!sameRecordValue(old,next))return false;projected.push(next);continue;}
    const oldVersion=next.versions.find(v=>v.version===old.version);
    if(!oldVersion||oldVersion.title!==old.title)return false;
    const reconstructed={...next,version:old.version,title:oldVersion.title,versions:next.versions.slice(0,old.versions.length)};
    if(!sameRecordValue(old,reconstructed))return false;
    projected.push(reconstructed);
  }
  return sameRecordValue(legacy,{...current,revision:legacy.revision,requirements:projected,
    evidence:current.evidence.slice(0,legacy.evidence.length),events:current.events.slice(0,legacy.events.length),
    approvals:current.approvals.slice(0,legacy.approvals.length)});
}
export async function inspectLegacyMigration(io,key){
  if(!validKey(key))throw Error('PRIVACY_MIGRATION_KEY');
  const legacy=await io.readLegacy(key),ces=await io.readCes(key);
  if(!absent(ces))checkedCes(key,ces);
  if(absent(legacy))return {status:'legacy-absent'};
  checked(key,legacy);
  if(absent(ces))return {status:'copy-required'};
  return {status:legacyContainedInCes(legacy,ces.review)?'contained':'divergent'};
}
function makeCopy(legacy){
  if(legacy.revision===Number.MAX_SAFE_INTEGER)throw Error('PRIVACY_MIGRATION_REVISION');
  const review=structuredClone(legacy);
  // Advance revision so a form prepared from legacy cannot overwrite the
  // newly authoritative copy using its old expectedRevision.
  review.revision++;
  const row=JSON.parse(JSON.stringify({projectId:review.projectId,issueKey:review.issueKey,
    revision:String(review.revision),token:randomUUID(),review}));
  if(Buffer.byteLength(JSON.stringify(row),'utf8')>MAX_REVIEW_BYTES)throw Error('PRIVACY_MIGRATION_BUDGET');
  return row;
}
async function requireMaintenance(io,key){
  if(typeof io.assertMaintenance!=='function'||await io.assertMaintenance(key)!==true)
    throw Error('PRIVACY_MIGRATION_MAINTENANCE_REQUIRED');
}
// Candidate only. Caller must establish exclusive maintenance across all old
// and current writers, including in-flight invocations, and keep it held
// until this function returns. The SDK cannot prove that condition for KVS.
// No normal resolver, trigger or production transport calls this function.
export async function migrateLegacyRecord(io,key,{cleanup=false}={}){
  if(!validKey(key)||typeof cleanup!=='boolean')throw Error('PRIVACY_MIGRATION_KEY');
  await requireMaintenance(io,key);
  const legacy=await io.readLegacy(key);
  if(absent(legacy))return {status:'legacy-absent'};
  checked(key,legacy);
  let ces=await io.readCes(key),copied=false;
  if(!absent(ces)){
    if(!legacyContainedInCes(legacy,checkedCes(key,ces)))return {status:'divergent'};
  }else{
    const candidate=makeCopy(legacy);
    checkedCes(key,candidate);
    await requireMaintenance(io,key);
    if(!sameRecordValue(await io.readLegacy(key),legacy))return {status:'legacy-changed'};
    // Conditional create prevents overwrite. Exact readback is required even
    // when the response was lost; a competing create is not our receipt.
    try{await io.createCes(key,candidate);}catch{/* outcome checked below */}
    ces=await io.readCes(key);
    if(!sameRecordValue(ces,candidate))return {status:'copy-unconfirmed'};
    copied=true;
  }
  if(!cleanup)return {status:copied?'copied':'contained',legacyRetained:true};
  await requireMaintenance(io,key);
  const currentLegacy=await io.readLegacy(key),currentCes=await io.readCes(key);
  if(!sameRecordValue(currentLegacy,legacy))return {status:'legacy-changed'};
  if(!sameRecordValue(currentCes,ces)||!legacyContainedInCes(legacy,checkedCes(key,currentCes)))
    return {status:'ces-changed'};
  // KVS delete is unconditional, so this is safe ONLY under the externally
  // proven exclusive-maintenance contract. No production gate is supplied.
  try{await io.deleteLegacy(key);}catch{/* verify outcome by readback */}
  const remaining=await io.readLegacy(key),after=await io.readCes(key);
  if(!absent(remaining)||!sameRecordValue(after,ces))return {status:'cleanup-unconfirmed'};
  return {status:'legacy-retired',copied};
}
// Actual SDK methods, but construction requires an externally supplied
// maintenance authority. There is intentionally no default or runtime wiring.
export function createLegacyMigrationAdapter({kvs,assertMaintenance}){
  if(typeof assertMaintenance!=='function')throw Error('PRIVACY_MIGRATION_MAINTENANCE_REQUIRED');
  return {assertMaintenance,readLegacy:key=>kvs.get(key),readCes:key=>kvs.entity(ENTITY).get(key),
    createCes:(key,value)=>kvs.entity(ENTITY).set(key,value,{keyPolicy:'FAIL_IF_EXISTS'}),
    deleteLegacy:key=>kvs.delete(key)};
}
