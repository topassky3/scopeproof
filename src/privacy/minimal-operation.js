import { randomUUID } from 'node:crypto';
import { applyCommand } from '../domain.js';
import { readReviewForUse } from '../review-read.js';
import { eventDetail } from '../features/history/history-model.mjs';
import { isOperationMarker } from '../shared/actors/operation-marker.mjs';
import { assertMinimalReviewSchema } from './minimal-schema.js';

// Isolated prospective experiment. No resolver, storage or network caller.
// Authentication/authorization remains a separate trusted server boundary.
// Never use to migrate or rewrite existing account-attributed history.
// Only structured actor fields are classified here, not text/metadata.
export function assertMinimalOperationActors(review){
 if(!readReviewForUse(review).ok)throw Error('MINIMAL_REVIEW_INVALID');
 // Reject unknown fields at every persisted record level, never strip them.
 assertMinimalReviewSchema(review);
 const groups=new Map();
 const add=(item,kind)=>{
  if(!isOperationMarker(item.actor)||typeof item.createdAt!=='string'||!Number.isFinite(Date.parse(item.createdAt)))throw Error('MINIMAL_ACTOR_BASELINE_REQUIRED');
  if(!groups.has(item.actor))groups.set(item.actor,[]);
  groups.get(item.actor).push({item,kind});
 };
 for(const req of review.requirements)for(const v of req.versions)add(v,'requirement');
 for(const e of review.evidence)add(e,'evidence');
 for(const a of review.approvals)add(a,'decision');
 for(const e of review.events)add(e,'event');
 for(const group of groups.values()){
  const records=group.filter(x=>x.kind!=='event'),events=group.filter(x=>x.kind==='event').map(x=>x.item);
  const primary=events.filter(e=>e.type!=='approval-revalidation'),secondary=events.filter(e=>e.type==='approval-revalidation');
  if(records.length!==1||primary.length!==1||secondary.length>1||
    group.some(x=>x.item.createdAt!==records[0].item.createdAt)||
    (secondary.length&&records[0].kind==='decision')||
    eventDetail(review,primary[0]).kind!==records[0].kind)throw Error('MINIMAL_OPERATION_LINK_INVALID');
 }
 return groups.size;
}
export function applyMinimalCommand(review,command){
 const count=assertMinimalOperationActors(review);
 // Only the server generates this independent random marker; never accept
 // a caller-supplied actor or derive it from the acting account.
 const marker='operation/'+randomUUID();
 const next=applyCommand(review,command,marker);
 if(assertMinimalOperationActors(next)!==count+1)throw Error('MINIMAL_OPERATION_COLLISION');
 return next;
}
