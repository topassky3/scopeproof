import { randomUUID } from 'node:crypto';
import { sameRecordValue } from '../shared/record-equality.js';
import { readReviewForUse } from '../review-read.js';
import { actorInventory } from './review-data.js';
import { assertAdmissionBudget } from './operational-budget.js';

// One installation-scoped control record. No account IDs in the registry.
// A verified cutover is required BEFORE initialization; an eventually
// consistent scan or an empty result is not proof of an empty installation.
export const CONTROL_KEY='privacy-control:v1:reviews';
const JOB='scopeproof-privacy-job',REVIEW='scopeproof-review';
export const MAX_REGISTERED_REVIEWS=2000;
const keyOK=k=>typeof k==='string'&&/^review:[0-9]{1,48}$/.test(k);
const keysOK=keys=>Array.isArray(keys)&&keys.length<=MAX_REGISTERED_REVIEWS&&keys.every(keyOK)&&new Set(keys).size===keys.length;
const revOK=r=>typeof r==='string'&&/^(0|[1-9][0-9]*)$/.test(r)&&Number.isSafeInteger(Number(r));
const tokenOK=t=>typeof t==='string'&&t.length>0;
function checked(row){
 if(!row||!revOK(row.revision)||!tokenOK(row.token)||row.payload?.schema!==1||
   !['open','maintenance'].includes(row.payload.phase)||!keysOK(row.payload.keys)||
   Object.keys(row).some(k=>!['revision','token','payload'].includes(k))||
   Object.keys(row.payload).some(k=>!['schema','phase','keys'].includes(k)))
   throw Error('PRIVACY_CONTROL_INVALID');
 return row;
}
function reviewOK(key,row){
 const r=row?.review;
 if(!keyOK(key)||!readReviewForUse(r).ok||key!=='review:'+r.issueId||
   row.projectId!==r.projectId||row.issueKey!==r.issueKey||row.revision!==String(r.revision)||!tokenOK(row.token))
   throw Error('PRIVACY_CONTROL_REVIEW_INVALID');
 actorInventory(r);
 return r;
}
function next(old,phase,keys=old.payload.keys){
 if(Number(old.revision)===Number.MAX_SAFE_INTEGER)throw Error('PRIVACY_CONTROL_CAPACITY');
 return checked({revision:String(Number(old.revision)+1),token:randomUUID(),payload:{schema:1,phase,keys:[...keys].sort()}});
}
export function createManagedWrites({kvs,Filter,FilterConditions}){
 const eq=FilterConditions?.equalTo??FilterConditions?.equalsTo;
 const missing=FilterConditions?.notExists;
 if(typeof eq!=='function'||typeof missing!=='function')throw Error('PRIVACY_CONTROL_SDK');
 const control=()=>kvs.entity(JOB),reviews=()=>kvs.entity(REVIEW);
 const condition=(revision,token)=>new Filter().and('revision',eq.call(FilterConditions,revision)).and('token',eq.call(FilterConditions,token));
 const controlCondition=old=>condition(old.revision,old.token);
 async function read(){
  const row=await control().get(CONTROL_KEY);
  if(row==null)throw Error('PRIVACY_CONTROL_UNINITIALIZED');
  return checked(row);
 }
 async function requireOpen(){
  const row=await read();
  if(row.payload.phase!=='open')throw Error('PRIVACY_MAINTENANCE_ACTIVE');
  return row;
 }
 async function assertOwner(owner){
  return owner?.payload?.phase==='maintenance'&&sameRecordValue(await read(),owner);
 }
 async function change(old,value){
  try{await kvs.transact().set(CONTROL_KEY,value,{entityName:JOB,conditions:controlCondition(old)}).execute();}
  catch{/* exact receipt only */}
  if(!sameRecordValue(await read(),value))throw Error('PRIVACY_CONTROL_CONFLICT');
  return value;
 }
 return {
  read,
  // Not exposed to a resolver, scheduled trigger, or web trigger. Only an
  // authorized cutover procedure can certify all historical keys and writers.
  async initialize(keys,assertCutover){
   if(!keysOK(keys)||typeof assertCutover!=='function'||await assertCutover()!==true)throw Error('PRIVACY_CUTOVER_REQUIRED');
   assertAdmissionBudget(keys.length,0);
   for(const key of keys){
    const r=reviewOK(key,await reviews().get(key));
    assertAdmissionBudget(keys.length,actorInventory(r).size);
    if((await kvs.get(key))!=null)throw Error('PRIVACY_LEGACY_PRESENT');
   }
   if(await assertCutover()!==true)throw Error('PRIVACY_CUTOVER_REQUIRED');
   const value=checked({revision:'0',token:randomUUID(),payload:{schema:1,phase:'open',keys:[...keys].sort()}});
   try{await control().set(CONTROL_KEY,value,{keyPolicy:'FAIL_IF_EXISTS'});}catch{/* exact receipt only */}
   if(!sameRecordValue(await read(),value))throw Error('PRIVACY_CONTROL_ALREADY_EXISTS');
   return value;
  },
  async createIfAbsent(key,value){
   const r=reviewOK(key,value);
   const old=await requireOpen();
   assertAdmissionBudget(old.payload.keys.length+1,actorInventory(r).size);
   if(old.payload.keys.includes(key)||old.payload.keys.length>=MAX_REGISTERED_REVIEWS)throw Error('PRIVACY_CONTROL_KEY_OR_CAPACITY');
   // No implicit migration in managed mode; legacy retirement is separate.
   if((await kvs.get(key))!=null)throw Error('PRIVACY_LEGACY_PRESENT');
   const updated=next(old,'open',[...old.payload.keys,key]);
   // Registry and review are committed together, never as two writes.
   // The absence predicate is on a mandatory typed attribute.
   await kvs.transact()
    .set(CONTROL_KEY,updated,{entityName:JOB,conditions:controlCondition(old)})
    .set(key,value,{entityName:REVIEW,conditions:new Filter().and('revision',missing.call(FilterConditions))})
    .execute();
  },
  async replaceIfRevision(key,revision,value,oldToken){
   const r=reviewOK(key,value);
   if(!revOK(revision)||!tokenOK(oldToken)||Number(value.revision)!==Number(revision)+1)throw Error('PRIVACY_CONTROL_REVISION');
   const old=await requireOpen();
   assertAdmissionBudget(old.payload.keys.length,actorInventory(r).size);
   if(!old.payload.keys.includes(key))throw Error('PRIVACY_CONTROL_UNREGISTERED');
   if((await kvs.get(key))!=null)throw Error('PRIVACY_LEGACY_PRESENT');
   // Check the same durable epoch atomically with the review write. A writer
   // that started before maintenance cannot commit after the epoch changes.
   await kvs.transact()
    .check(CONTROL_KEY,{entityName:JOB,conditions:controlCondition(old)})
    .set(key,value,{entityName:REVIEW,conditions:condition(revision,oldToken)})
    .execute();
  },
  async beginMaintenance(){
   const old=await requireOpen();
   return change(old,next(old,'maintenance'));
  },
  assertOwner,
  // Enumerate known keys by direct get, not by an eventually consistent index.
  // This returns observations, NOT an assertion of global completeness.
  // Legacy outside the registry, other writers and cutover remain external gates.
  async inventory(owner){
   if(!await assertOwner(owner))throw Error('PRIVACY_MAINTENANCE_OWNER');
   const accounts=new Map(),records=[];
   for(const key of owner.payload.keys){
    const r=reviewOK(key,await reviews().get(key));
    if((await kvs.get(key))!=null)throw Error('PRIVACY_LEGACY_PRESENT');
    for(const [id,age] of actorInventory(r))if(!accounts.has(id)||age<accounts.get(id))accounts.set(id,age);
    records.push({source:'ces',key});
   }
   if(!await assertOwner(owner))throw Error('PRIVACY_MAINTENANCE_OWNER');
   return {accounts:[...accounts].sort(([a],[b])=>a.localeCompare(b)).map(([accountId,updatedAt])=>({accountId,updatedAt})),records};
  },
  async endMaintenance(owner,verifyReady){
   if(!await assertOwner(owner)||typeof verifyReady!=='function'||await verifyReady()!==true)throw Error('PRIVACY_MAINTENANCE_OWNER_OR_UNVERIFIED');
   return change(owner,next(owner,'open'));
  }
 };
}
