import { randomUUID } from 'node:crypto';
import { sameRecordValue } from '../shared/record-equality.js';
import { CONTROL_KEY } from './managed-writes.js';
export const JOB_ENTITY='scopeproof-privacy-job';
export const FIXTURE_JOB_KEY='privacy-fixture:v2:journal';
// Key is fixed and never taken from a request. Forge storage is installation
// scoped. The new entity is separate from actual review storage.
function createJournal({kvs,Filter,FilterConditions},key,owner=null) {
  if(owner!==null&&(owner?.payload?.phase!=='maintenance'||typeof owner.revision!=='string'||typeof owner.token!=='string'))throw Error('PRIVACY_JOURNAL_OWNER');
  const eq=FilterConditions.equalTo??FilterConditions.equalsTo;
  if(typeof eq!=='function')throw Error('PRIVACY_CAS_UNAVAILABLE');
  // Keep a detached epoch: caller mutation must not change the fence.
  owner=owner===null?null:structuredClone(owner);
  const entity=()=>kvs.entity(JOB_ENTITY);
  const ownerCondition=()=>new Filter().and('revision',eq.call(FilterConditions,owner.revision)).and('token',eq.call(FilterConditions,owner.token));
  const fence=tx=>owner?tx.check(CONTROL_KEY,{entityName:JOB_ENTITY,conditions:ownerCondition()}):tx;
  const stillOwner=async()=>owner===null||sameRecordValue(await entity().get(CONTROL_KEY),owner);
  const read=async()=>{
    const r=await entity().get(key);
    if(r==null)return null;
    if(!/^(0|[1-9][0-9]*)$/.test(r.revision)||!Number.isSafeInteger(Number(r.revision))||
      typeof r.token!=='string'||!r.token||!r.payload)throw Error('PRIVACY_JOURNAL_WRAPPER');
    return r;
  };
  async function receipt(value){
    try{return sameRecordValue(await read(),value)&&await stillOwner();}catch{return false;}
  }
  return {
    read,
    async create(payload){
      const value={revision:'0',token:randomUUID(),payload};
      if(owner===null){
        try{await entity().set(key,value,{keyPolicy:'FAIL_IF_EXISTS'});return true;}
        catch{return receipt(value);}
      }
      const missing=FilterConditions.notExists;
      if(typeof missing!=='function')throw Error('PRIVACY_CAS_UNAVAILABLE');
      try{
        if(!await stillOwner()||await read()!==null)return false;
        // Both the maintenance epoch and mandatory revision absence are
        // checked atomically. Never overwrite an existing schedule.
        await fence(kvs.transact()).set(key,value,{entityName:JOB_ENTITY,conditions:new Filter().and('revision',missing.call(FilterConditions))}).execute();
        return receipt(value);
      }catch{return receipt(value);}
    },
    async compareAndSet(old,payload){
      if(Number(old.revision)===Number.MAX_SAFE_INTEGER)throw Error('PRIVACY_JOURNAL_CAPACITY');
      const value={revision:String(Number(old.revision)+1),token:randomUUID(),payload};
      const conditions=new Filter().and('revision',eq.call(FilterConditions,old.revision)).and('token',eq.call(FilterConditions,old.token));
      try{
        if(owner&&!await stillOwner())return false;
        await fence(kvs.transact()).set(key,value,{entityName:JOB_ENTITY,conditions}).execute();
        return owner?receipt(value):true;
      }
      catch{return receipt(value);}
    }
  };
}

export const SCHEDULE_JOB_KEY='privacy-schedule:v1:ledger';
export function createFixtureJournal(deps){return createJournal(deps,FIXTURE_JOB_KEY);}
// Separate fixed key; not instantiated by a live handler.
export function createScheduleJournal(deps,owner=null){return createJournal(deps,SCHEDULE_JOB_KEY,owner);}

export const E2E_JOB_KEY='privacy-e2e:v1:receipt';
export const E2E_SCHEDULE_KEY='privacy-e2e:v1:schedule';
export function createE2eJournal(deps){return createJournal(deps,E2E_JOB_KEY);}
export function createE2eSchedule(deps){return createJournal(deps,E2E_SCHEDULE_KEY);}

export const MANAGED_FIXTURE_JOB='privacy-managed-fixture:v1:receipt';
export function createManagedFixtureJournal(deps){return createJournal(deps,MANAGED_FIXTURE_JOB);}

export const TRANSPORT_FIXTURE_JOB='privacy-transport:v1:receipt';
export function createTransportFixtureJournal(deps){return createJournal(deps,TRANSPORT_FIXTURE_JOB);}

export const CLASSIFIED_TRANSPORT_FIXTURE_JOB='privacy-transport:v2:receipt';
export function createClassifiedTransportFixtureJournal(deps){return createJournal(deps,CLASSIFIED_TRANSPORT_FIXTURE_JOB);}
