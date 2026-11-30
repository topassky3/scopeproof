import { createManagedWrites } from './managed-writes.js';
import { createCesRemediationAdapter, remediateCesRecord } from './ces-remediation.js';
import { actorInventory, isAccountId } from './review-data.js';
import { readReviewForUse } from '../review-read.js';
import { sameRecordValue } from '../shared/record-equality.js';

// Server-side candidate only. Never invoke from a UI, trigger, or env flag.
// Authority must bind the verified requester, target, purpose, installation,
// exact maintenance owner, complete key set and quiescence of all writers.
const keyOK = k => typeof k === 'string' && /^review:[0-9]{1,48}$/.test(k);
const actions = ['access','erase','update'];
const validOwner = o => o?.payload?.phase === 'maintenance' &&
  typeof o.token === 'string' && !!o.token && typeof o.revision === 'string' &&
  /^(0|[1-9][0-9]*)$/.test(o.revision) && Number.isSafeInteger(Number(o.revision)) &&
  Array.isArray(o.payload.keys) && o.payload.keys.length <= 20 &&
  o.payload.keys.every(keyOK) && new Set(o.payload.keys).size === o.payload.keys.length;
const slots = r => [ ['event',r.events], ['evidence',r.evidence], ['decision',r.approvals],
  ['requirement-version',r.requirements.flatMap(q=>q.versions)] ];
function checked(key,row) {
  const r=row?.review;
  if(!readReviewForUse(r).ok || key !== 'review:'+r.issueId || row.projectId!==r.projectId ||
    row.issueKey!==r.issueKey || row.revision!==String(r.revision) || typeof row.token!=='string' || !row.token ||
    Object.keys(row).some(k=>!['review','projectId','issueKey','revision','token'].includes(k))) throw Error('RIGHTS_INVALID_REVIEW');
  actorInventory(r); // Existing strict policy: no unproven operation markers.
  return r;
}
// Literal/encoded detection is not general PII identification. Deliberately
// conservative, including unknown wrapper fields; external review still needed.
function contains(value,id) {
  if(typeof value==='string') {
    let s=value;
    for(let i=0;i<3;i++) {
      if(s.includes(id))return true;
      try {const next=decodeURIComponent(s);if(next===s)break;s=next;}catch{break;}
    }
    return false;
  }
  return !!value && typeof value==='object' && Object.entries(value).some(([k,v])=>contains(k,id)||contains(v,id));
}
const result=(status,reason,verifiedWrites=0)=>({status,reason,verifiedWrites,rightsComplete:false,releaseReady:false});

export async function runHistoricalRights(io,request) {
  if(!request||!actions.includes(request.kind)||!isAccountId(request.accountId)||
    Object.keys(request).some(k=>!['kind','accountId'].includes(k)))return result('blocked','invalid-request');
  // Snapshot the target: caller mutation cannot change authorization or writes.
  const target=Object.freeze({kind:request.kind,accountId:request.accountId});
  let verifiedWrites=0;
  try {
    if(typeof io?.authorize!=='function'||typeof io?.verifyOtherCopies!=='function'||
      typeof io?.assertOwner!=='function')return result('blocked','authority-missing');
    const owner=structuredClone(await io.readOwner());
    if(!validOwner(owner))return result('blocked','maintenance-required');
    const permitted=async stage=>await io.assertOwner(structuredClone(owner))===true &&
      await io.authorize({...target},stage,structuredClone(owner))===true &&
      await io.assertOwner(structuredClone(owner))===true;
    if(!await permitted('preflight-complete-scope'))return result('blocked','authority-unverified');
    const action={accountId:target.accountId,status:target.kind==='update'?'updated':'closed'};
    const planned=[], access=[];
    // Preflight every registered key before any write. Never use an index or
    // infer that a legacy copy is safe to delete. Explicit migration separate.
    for(const key of owner.payload.keys) {
      if(!await permitted('inspect-record'))return result('held','authority-changed');
      const old=structuredClone(await io.readCes(key));
      const legacy=await io.readLegacy(key);
      if(legacy!==null)return result('held','legacy-review-required');
      const r=checked(key,old);
      if(target.kind==='access') {
        const observed=[];
        for(const [category,items] of slots(r))for(const item of items)if(item.actor===target.accountId)
          observed.push({category,createdAt:new Date(item.createdAt).toISOString()});
        if(observed.length)access.push({recordRef:'R'+(access.length+1),observations:observed});
        planned.push({key,old,next:null});continue;
      }
      let next=null;
      // Reuse the existing remediator as a planner against a detached record.
      // The injected replace captures a proposed value only; no storage write.
      const p=await remediateCesRecord({readCes:async()=>structuredClone(old),readLegacy:async()=>null,
        replaceCes:async(k,previous,candidate)=>{
          if(k!==key||!sameRecordValue(previous,old)||next!==null)throw Error('RIGHTS_PLAN_MISMATCH');
          next=structuredClone(candidate);return false;
        }},key,action);
      if(p.status==='text-review-required')return result('held','text-review-required');
      if(!((p.status==='write-unconfirmed'&&next!==null)||(p.status==='structured-reference-absent'&&next===null)))
        return result('held','plan-unverified');
      if(contains(next??old,target.accountId))return result('held','residual-identifier-review');
      planned.push({key,old,next});
    }
    if(await io.verifyOtherCopies({...target},'before',structuredClone(owner))!==true ||
      !await permitted('preflight-other-copies'))return result('held','other-copies-unverified');
    // Detect any preflight changes before starting the batch. CAS + owner
    // fencing remain necessary for each write; this is not a multi-row tx.
    for(const {key,old} of planned)if(!sameRecordValue(await io.readCes(key),old)||await io.readLegacy(key)!==null)
      return result('held','snapshot-changed');
    if(target.kind==='access') {
      if(!await permitted('access-release-private-draft'))return result('held','authority-changed');
      // Private, limited access draft, not a full data subject response.
      // Never log or send through ordinary reports. Other text/metadata rights
      // require manual verified review, including third-party rights.
      return {...result('structured-access-ready','limited-private-draft'),records:access};
    }
    for(const {key,old,next} of planned) {
      if(!await permitted('remediate-record'))return result('held','authority-changed',verifiedWrites);
      if(!sameRecordValue(await io.readCes(key),old)||await io.readLegacy(key)!==null)
        return result('held','snapshot-changed',verifiedWrites);
      if(next===null)continue;
      if(await io.replaceCes(structuredClone(owner),key,structuredClone(old),structuredClone(next))!==true ||
        !sameRecordValue(await io.readCes(key),next))return result('held','write-unconfirmed',verifiedWrites);
      verifiedWrites++;
    }
    for(const {key,old,next} of planned) {
      if(!await permitted('verify-record')||await io.readLegacy(key)!==null)return result('held','verification-unconfirmed',verifiedWrites);
      const observed=await io.readCes(key);
      if(!sameRecordValue(observed,next??old)||actorInventory(checked(key,observed)).has(target.accountId)||contains(observed,target.accountId))
        return result('held','verification-unconfirmed',verifiedWrites);
    }
    if(await io.verifyOtherCopies({...target},'after',structuredClone(owner))!==true||!await permitted('verification-complete'))
      return result('held','other-copies-unverified',verifiedWrites);
    // Never acknowledge scheduler actions, unlock maintenance, or certify full rights.
    return result('structured-remediation-verified','manual-rights-closure-required',verifiedWrites);
  } catch {return result('held','unverified-outcome',verifiedWrites);}
}

// Actual adapter, not runtime-wired. Requires a trusted server-side authority
// and an existing maintenance epoch; no default authorization or unlock.
export function createHistoricalRightsAdapter(deps,{authorize,verifyOtherCopies}={}) {
  if(typeof authorize!=='function'||typeof verifyOtherCopies!=='function')throw Error('RIGHTS_AUTHORITY_REQUIRED');
  const control=createManagedWrites(deps);
  return {authorize,verifyOtherCopies,readOwner:()=>control.read(),assertOwner:o=>control.assertOwner(o),
    readCes:async k=>(await deps.kvs.entity('scopeproof-review').get(k))??null,
    readLegacy:async k=>(await deps.kvs.get(k))??null,
    replaceCes:(o,k,old,next)=>createCesRemediationAdapter(deps,o).replaceCes(k,old,next)};
}
