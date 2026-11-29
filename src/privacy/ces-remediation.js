import { randomUUID } from 'node:crypto';
import { ENTITY } from '../ces-adapter.js';
import { CONTROL_KEY } from './managed-writes.js';
import { MAX_REVIEW_BYTES } from '../review-store.js';
import { sameRecordValue } from '../shared/record-equality.js';
import { readReviewForUse } from '../review-read.js';
import { actorInventory,isAccountId,redactActorReferences } from './review-data.js';

const validKey=key=>typeof key==='string'&&/^review:[0-9]+$/.test(key);
const absent=value=>value==null;
function validateReview(key,review) {
  if(!validKey(key)||!readReviewForUse(review).ok||key!=='review:'+review.issueId)throw Error('PRIVACY_REVIEW_IDENTITY');
  actorInventory(review);
  return review;
}
function validateWrapper(key,record) {
  const r=validateReview(key,record?.review);
  if(record.projectId!==r.projectId||record.issueKey!==r.issueKey||record.revision!==String(r.revision)||
     typeof record.token!=='string'||!record.token||
     Object.keys(record).some(k=>!['projectId','issueKey','revision','token','review'].includes(k)))throw Error('PRIVACY_INVALID_WRAPPER');
  return r;
}
// Conservative literal detection, not general PII discovery. Check nested
// values and object keys, including URL-encoded IDs in user-entered URLs.
function containsIdentifier(value,id) {
  if(typeof value==='string') {
    if(value.includes(id))return true;
    try{return decodeURIComponent(value).includes(id);}catch{return false;}
  }
  if(!value||typeof value!=='object')return false;
  return Object.entries(value).some(([k,v])=>containsIdentifier(k,id)||containsIdentifier(v,id));
}
export function createCesRemediationAdapter({kvs,Filter,FilterConditions},owner=null) {
  if(owner!==null&&(owner?.payload?.phase!=='maintenance'||typeof owner.revision!=='string'||typeof owner.token!=='string'||!Array.isArray(owner.payload.keys)))throw Error('PRIVACY_REMEDIATION_OWNER');
  const eq=FilterConditions?.equalTo??FilterConditions?.equalsTo;
  if(typeof eq!=='function')throw Error('PRIVACY_CAS_UNAVAILABLE');
  const entity=()=>kvs.entity(ENTITY);
  return {
    readCes:key=>entity().get(key),
    readLegacy:key=>kvs.get(key),
    async replaceCes(key,old,next) {
      const conditions=new Filter().and('revision',eq.call(FilterConditions,old.revision)).and('token',eq.call(FilterConditions,old.token));
      if(owner&&!owner.payload.keys.includes(key))throw Error('PRIVACY_REMEDIATION_UNREGISTERED');
      try {
        let tx=kvs.transact();
        if(owner)tx=tx.check(CONTROL_KEY,{entityName:'scopeproof-privacy-job',conditions:new Filter().and('revision',eq.call(FilterConditions,owner.revision)).and('token',eq.call(FilterConditions,owner.token))});
        await tx.set(key,next,{entityName:ENTITY,conditions}).execute();
      } catch {
        // A lost response is not a success unless the exact unique receipt
        // can be read directly. Never retry a write from a stale snapshot.
        let observed;
        try{observed=await entity().get(key);}catch{return false;}
        return sameRecordValue(observed,next);
      }
      try{return sameRecordValue(await entity().get(key),next);}catch{return false;}
    }
  };
}
// One authoritative record, never an installation-wide completion claim.
// Only a verified server-side maintenance caller may invoke this candidate.
// No resolver/trigger invokes it and it performs no KVS writes or deletions.
export async function remediateCesRecord(io,key,action) {
  if(!validKey(key)||!isAccountId(action?.accountId)||!['closed','updated'].includes(action.status))throw Error('PRIVACY_INVALID_TARGET');
  const id=action.accountId;
  const old=await io.readCes(key),legacy=await io.readLegacy(key);
  // Validate BOTH copies before any mutation. The legacy store has no
  // established CAS path; do not silently discard or overwrite its contents.
  if(!absent(legacy)){
    validateReview(key,legacy);
    if(containsIdentifier(legacy,id))return {status:'legacy-review-required'};
  }
  if(absent(old))return {status:absent(legacy)?'record-absent':'legacy-only-review-required'};
  const review=validateWrapper(key,old);
  // Atlassian allows erasure of invalidated stored data instead of refresh.
  const result=redactActorReferences(review,[id]);
  if(containsIdentifier(result.review,id))return {status:'text-review-required'};
  if(!result.removed)return {status:'structured-reference-absent'};
  const next=JSON.parse(JSON.stringify({...old,revision:String(result.review.revision),token:randomUUID(),review:result.review}));
  validateWrapper(key,next);
  if(Buffer.byteLength(JSON.stringify(next),'utf8')>MAX_REVIEW_BYTES)throw Error('PRIVACY_STORAGE_BUDGET');
  if(await io.replaceCes(key,old,next)!==true)return {status:'write-unconfirmed'};
  return {status:'structured-reference-removed',removed:result.removed};
}
