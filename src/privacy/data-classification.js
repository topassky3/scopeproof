import { readReviewForUse } from '../review-read.js';
import { actorInventory, isAccountId } from './review-data.js';
import { assertMinimalOperationActors } from './minimal-operation.js';
import { isOperationMarker } from '../shared/actors/operation-marker.mjs';
import { sameRecordValue } from '../shared/record-equality.js';

// Offline observations only. Never an exemption, authorization or proof of
// installation-wide completeness. Existing operational inventory unchanged.
const slots = r => [...r.events, ...r.evidence, ...r.approvals, ...r.requirements.flatMap(x => x.versions)];
const erased = a => a === 'privacy-erased' || (typeof a === 'string' && /^privacy-erased\/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(a));
const namespace = a => typeof a === 'string' && a.startsWith('operation/');
const validAge = a => typeof a === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(a) && Number.isFinite(Date.parse(a));
const residual = ['free-text','jira-identifiers-and-timestamps','browser-and-profile-lookups','exports-and-downloads','logs-and-other-storage','retention-and-data-rights'];
const base = () => ({ kind:'invalid', slots:0, namedSlots:0, accountCount:null, operationGroups:0, erasedSlots:0, unattributedSlots:0, unclassifiedSlots:0, holds:[], residualReview:[...residual], releaseReady:false });
export function classifyReviewData(review) {
 const result=base();
 if(!readReviewForUse(review).ok){result.holds.push('INVALID_REVIEW');return result;}
 const items=slots(review);result.slots=items.length;
 for(const item of items){
  const a=item.actor;
  if(isOperationMarker(a)) continue;
  if(erased(a)) result.erasedSlots++;
  else if(a==null||a===''||['unknown','demo','local-preview'].includes(a)) result.unattributedSlots++;
  else if(isAccountId(a)) result.namedSlots++;
  else result.unclassifiedSlots++;
 }
 if(result.unclassifiedSlots)result.holds.push('UNCLASSIFIED_ACTOR');
 if(result.unattributedSlots)result.holds.push('UNATTRIBUTED_HISTORY');
 if(result.erasedSlots)result.holds.push('ERASURE_HISTORY_REQUIRES_REVIEW');
 if(items.some(x=>!validAge(x.createdAt)))result.holds.push('UNVERIFIED_ACTOR_AGE');
 if(items.some(x=>namespace(x.actor))){
  try {
   if(result.holds.length)throw Error('classification held');
   result.operationGroups=assertMinimalOperationActors(review);
   result.kind='operation-structured';result.accountCount=0;
   // A valid shape does not establish generation provenance or anonymity.
   result.holds.push('OPERATION_PROVENANCE_NOT_ESTABLISHED');
  } catch {result.kind='invalid-operation-history';result.holds.push('OPERATION_HISTORY_INVALID');}
 }else{
  try {result.accountCount=actorInventory(review).size;}
  catch {result.holds.push('LEGACY_INVENTORY_REJECTED');}
  result.kind=!items.length?'empty-structured':result.namedSlots?'named-history':'legacy-unattributed-history';
  if(result.namedSlots)result.holds.push('NAMED_ACTOR_RIGHTS_PENDING');
 }
 result.holds.push('RESIDUAL_DATA_REVIEW_REQUIRED');
 return result;
}

// Input adapter is read-only. Require both direct reads; never infer absence
// from an index. Returns counts/hold codes only, not record contents or IDs.
export async function inspectObservedCopies(io, key) {
 const out={copies:[],relation:'unknown',holds:[],completeInstallation:false,releaseReady:false};
 if(typeof key!=='string'||!/^review:[0-9]+$/.test(key))throw Error('CLASSIFICATION_INVALID_KEY');
 let ces,legacy;
 try {ces=await io.read('ces',key);legacy=await io.read('legacy',key);}
 catch {out.holds.push('COPY_READ_FAILED');return out;}
 for(const [source,row] of [['ces',ces],['legacy',legacy]]){
  if(row===null){out.copies.push({source,present:false});continue;}
  const r=row?.review;
  if(!r||key!=='review:'+r.issueId||(source==='ces'&&(row.revision!==String(r.revision)||row.projectId!==String(r.projectId)||row.issueKey!==r.issueKey||typeof row.token!=='string'||!row.token))){
   out.copies.push({source,present:true,kind:'invalid-wrapper'});out.holds.push('COPY_INVALID');continue;
  }
  const classification=classifyReviewData(r);
  out.copies.push({source,present:true,classification});
  if(source==='legacy')out.holds.push('LEGACY_COPY_PRESENT');
  if(source==='legacy'&&classification.kind==='operation-structured')out.holds.push('OPERATION_MARKER_IN_LEGACY');
  if(classification.kind==='invalid'||classification.kind==='invalid-operation-history')out.holds.push('COPY_INVALID');
 }
 if(out.holds.includes('COPY_INVALID'))return out;
 if(ces===null&&legacy===null)out.relation='not-observed';
 else if(ces===null)out.relation='legacy-only';
 else if(legacy===null)out.relation='ces-only';
 else {out.relation=sameRecordValue(ces.review,legacy.review)?'equal-copies':'different-copies';out.holds.push('SHADOW_COPY_REQUIRES_REVIEW');}
 out.holds.push('INSTALLATION_COMPLETENESS_NOT_ESTABLISHED');
 return out;
}
