import { blankReview,applyCommand,summarize } from '../domain.js';
import { ENTITY } from '../ces-adapter.js';
import { sameRecordValue } from '../shared/record-equality.js';
import { actorInventory } from './review-data.js';
import { inventoryStorage } from './cycle.js';
import { createLegacyMigrationAdapter,migrateLegacyRecord } from './legacy-migration.js';
import { createCesRemediationAdapter,remediateCesRecord } from './ces-remediation.js';
import { newSchedule,advanceSchedule } from './report-scheduler.js';
import { fixtureAllowed } from './fixture.js';
import { JOB_ENTITY,E2E_SCHEDULE_KEY,createE2eJournal,createE2eSchedule } from './forge-journal.js';

const logical='review:900000002';
export const E2E_REVIEW_KEY='privacy-e2e:v1:review:900000002';
const A='synthetic:e2e-closed',B='synthetic:e2e-updated',C='synthetic:e2e-active';
const T=Date.parse('2030-01-01T00:00:00.000Z'),cycle=7*86400000;
function seed(){
 let r=blankReview({id:'900000002',key:'SCOPEPROOFQA-900000002',summary:'Synthetic integration',projectId:'900000002',projectKey:'SCOPEPROOFQA'});
 r=applyCommand(r,{type:'addRequirement',title:'Synthetic requirement',expectedRevision:r.revision},A);
 r=applyCommand(r,{type:'addEvidence',requirementId:'RQ-01',title:'Synthetic passing evidence',result:'passed',expectedRevision:r.revision},B);
 return applyCommand(r,{type:'approve',expectedRevision:r.revision},C);
}
const mapKey=k=>{if(k!==logical)throw Error('E2E_KEY_FORBIDDEN');return E2E_REVIEW_KEY;};
// Wrap only the methods the production candidates use, remapping exactly one
// logical key into a reserved namespace that normal review readers never use.
function isolated(kvs){
 const entity=()=>kvs.entity(ENTITY);
 return {
  get:k=>kvs.get(mapKey(k)),delete:k=>kvs.delete(mapKey(k)),
  entity(name){
   if(name!==ENTITY)throw Error('E2E_ENTITY_FORBIDDEN');
   return {get:k=>entity().get(mapKey(k)),set:(k,v,o)=>entity().set(mapKey(k),v,o)};
  },
  transact(){return {set(k,v,o){
   if(o.entityName!==ENTITY)throw Error('E2E_ENTITY_FORBIDDEN');
   return kvs.transact().set(mapKey(k),v,o);
  }};}
 };
}
const result={status:'complete',reported:3,closed:1,updated:1,remediated:2,retained:1,approved:true,cleaned:true};
function expect(condition){if(!condition)throw Error('E2E_ASSERTION');}
// One durable outer claim excludes overlapping fixture workers. A failure
// leaves running state and any synthetic evidence intact, never auto-reseeds.
// This is not an authority to lock real review writers or delete real data.
export async function runE2eFixture(deps,context,env){
 if(env?.SCOPEPROOF_PRIVACY_MODE!=='fixture-e2e'||!fixtureAllowed(context,env))return {status:'disabled'};
 const {kvs}=deps,job=createE2eJournal(deps),schedule=createE2eSchedule(deps);
 let old=await job.read();
 if(!old){await job.create({phase:'ready'});old=await job.read();}
 if(!old)throw Error('E2E_JOURNAL_MISSING');
 if(sameRecordValue(old.payload,{phase:'complete',result} ))return result;
 if(sameRecordValue(old.payload,{phase:'running'}))return {status:'held'};
 expect(sameRecordValue(old.payload,{phase:'ready'}));
 if(!await job.compareAndSet(old,{phase:'running'}))return {status:'conflict'};
 const owner=await job.read();
 expect(owner&&sameRecordValue(owner.payload,{phase:'running'}));
 const assertMaintenance=async()=>sameRecordValue(await job.read(),owner);
 const e=()=>kvs.entity(ENTITY);
 // Reserved fixture keys and a separate durable scheduler only.
 expect((await e().get(E2E_REVIEW_KEY))==null&&(await kvs.get(E2E_REVIEW_KEY))==null&&!(await schedule.read()));
 const r=seed();
 await kvs.set(E2E_REVIEW_KEY,r);
 expect(sameRecordValue(await kvs.get(E2E_REVIEW_KEY),r));
 const safeKvs=isolated(kvs),migration=createLegacyMigrationAdapter({kvs:safeKvs,assertMaintenance});
 const m=await migrateLegacyRecord(migration,logical,{cleanup:true});
 expect(m.status==='legacy-retired'&&m.copied===true);
 const copied=await e().get(E2E_REVIEW_KEY);
 expect(copied.review.revision===r.revision+1&&sameRecordValue({...copied.review,revision:r.revision},r));
 const io=createCesRemediationAdapter({...deps,kvs:safeKvs});
 const inventory=async()=>{
  expect(await assertMaintenance());
  const x=await inventoryStorage({
   listPage:async source=>({keys:source==='ces'?[logical]:[]}),
   read:async(source,key)=>source==='ces'?await io.readCes(key):null
  });
  // Completeness only for this one isolated fixture key; no real scan.
  expect((await kvs.get(E2E_REVIEW_KEY))==null);
  return {complete:true,accounts:x.accounts};
 };
 expect(await schedule.create(newSchedule(T)));
 let reports=0;
 const callbacks={clock:()=>T,inventory,report:async rows=>{
  // Explicit synthetic transport: no privacy API call and no real IDs.
  expect(rows.length===3&&[A,B,C].every(id=>rows.some(x=>x.accountId===id)));
  reports++;return {kind:'success',cycleMs:cycle,actions:[{accountId:A,status:'closed'},{accountId:B,status:'updated'}]};
 },remediate:async action=>{
  expect(await assertMaintenance());
  expect([A,B].includes(action.accountId));
  const x=await remediateCesRecord(io,logical,action);
  const after=await io.readCes(logical);
  return x.status==='structured-reference-removed'&&!actorInventory(after.review).has(action.accountId)&&
    (await kvs.get(E2E_REVIEW_KEY))==null&&summarize(after.review).status==='approved';
 }};
 expect((await advanceSchedule(schedule,callbacks)).status==='pending');
 expect((await advanceSchedule(schedule,callbacks)).status==='pending');
 expect((await advanceSchedule(schedule,callbacks)).status==='idle');
 expect((await advanceSchedule(schedule,callbacks)).status==='waiting'&&reports===1);
 const after=await io.readCes(logical),ledger=(await schedule.read()).payload;
 expect(after.review.revision===r.revision+3&&summarize(after.review).status==='approved');
 expect(sameRecordValue(after.review.approvals[0].snapshot,r.approvals[0].snapshot));
 expect(sameRecordValue([...actorInventory(after.review).keys()],[C]));
 expect(ledger.phase==='idle'&&ledger.entries.length===1&&ledger.entries[0].accountId===C&&ledger.entries[0].dueAt===T+cycle);
 expect(await assertMaintenance());
 await e().delete(E2E_REVIEW_KEY);
 await kvs.entity(JOB_ENTITY).delete(E2E_SCHEDULE_KEY);
 expect((await e().get(E2E_REVIEW_KEY))==null&&(await kvs.get(E2E_REVIEW_KEY))==null&&!(await schedule.read()));
 expect(await job.compareAndSet(owner,{phase:'complete',result}));
 return result;
}
