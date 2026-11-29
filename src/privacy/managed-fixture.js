import { createManagedWrites,CONTROL_KEY } from './managed-writes.js';
import { createCesAdapter,ENTITY } from '../ces-adapter.js';
import { createReviewStore } from '../review-store.js';
import { sameRecordValue } from '../shared/record-equality.js';
import { fixtureAllowed } from './fixture.js';
import { JOB_ENTITY,createManagedFixtureJournal } from './forge-journal.js';

export const MANAGED_FIXTURE_PREFIX='privacy-managed-fixture:v1:';
const keys=['review:900000003','review:900000004'];
const physical=(entity,key)=>{
 if(entity===JOB_ENTITY&&key===CONTROL_KEY)return MANAGED_FIXTURE_PREFIX+'control';
 if(entity===ENTITY&&keys.includes(key))return MANAGED_FIXTURE_PREFIX+key;
 throw Error('MANAGED_FIXTURE_KEY_FORBIDDEN');
};
const issue=i=>({id:keys[i].slice(7),key:'SCOPEPROOFQA-'+keys[i].slice(7),summary:'Synthetic transaction fixture',projectId:'900000003',projectKey:'SCOPEPROOFQA'});
const cmd=(expectedRevision,title)=>({type:'addRequirement',expectedRevision,title});
const ok=(value,stage)=>{if(!value)throw Error('MANAGED_FIXTURE_'+stage);};
const completed=Object.freeze({status:'complete',registered:2,atomicCreate:true,rollback:true,maintenanceFence:true,tokenFence:true,reopened:true,cleaned:true});
// The mapped adapter cannot access real review/control keys. The hook runs
// only after the actual transaction builder has received all operations;
// execute still calls the original SDK, not a simulated transaction.
function isolated(kvs,beforeExecute){
 return {
  get:key=>kvs.get(physical(ENTITY,key)),
  entity(name){
   if(![ENTITY,JOB_ENTITY].includes(name))throw Error('MANAGED_FIXTURE_ENTITY_FORBIDDEN');
   const entity=kvs.entity(name);
   return {get:key=>entity.get(physical(name,key)),set:(key,v,o)=>entity.set(physical(name,key),v,o)};
  },
  transact(){
   let tx=kvs.transact();
   const wrapper={
    set(key,v,o){tx=tx.set(physical(o.entityName,key),v,o);return wrapper;},
    check(key,o){tx=tx.check(physical(o.entityName,key),o);return wrapper;},
    async execute(){if(beforeExecute)await beforeExecute();return tx.execute();}
   };
   return wrapper;
  }
 };
}
async function rejects(fn){
 try{await fn();return false;}catch{return true;}
}
export async function runManagedFixture(deps,context,env,progress=()=>{}){
 if(env?.SCOPEPROOF_PRIVACY_MODE!=='fixture-managed'||!fixtureAllowed(context,env))return {status:'disabled'};
 const {kvs}=deps,job=createManagedFixtureJournal(deps);
 let old=await job.read();
 if(!old){await job.create({phase:'ready'});old=await job.read();}
 ok(old,'JOURNAL');
 if(sameRecordValue(old.payload,{phase:'complete',result:completed}))return completed;
 if(sameRecordValue(old.payload,{phase:'running'}))return {status:'held'};
 ok(sameRecordValue(old.payload,{phase:'ready'}),'JOURNAL_PHASE');
 if(!await job.compareAndSet(old,{phase:'running'}))return {status:'conflict'};
 const owner=await job.read();
 ok(owner&&sameRecordValue(owner.payload,{phase:'running'}),'CLAIM');
 const safe=isolated(kvs),cfg={...deps,kvs:safe};
 const control=createManagedWrites(cfg);
 const store=createReviewStore(createCesAdapter({...cfg,managed:true}));
 const direct=createReviewStore(createCesAdapter(cfg));
 const row=i=>safe.entity(ENTITY).get(keys[i]);
 const targets=[[JOB_ENTITY,CONTROL_KEY],...keys.map(k=>[ENTITY,k])];
 progress('preflight');
 for(const [e,k] of targets)ok((await safe.entity(e).get(k))==null,'OCCUPIED');
 for(const k of keys)ok((await safe.get(k))==null,'LEGACY_OCCUPIED');
 // Completeness here is only for this fixed synthetic namespace, which no
 // normal resolver writes. This is NOT a real-installation cutover proof.
 await control.initialize([],async()=>sameRecordValue(await job.read(),owner));
 progress('atomic-create');
 await store.command(issue(0),cmd(0,'First synthetic requirement'),'synthetic:managed-a');
 const initial=await row(0),baseline=await control.read();
 ok(initial?.revision==='1'&&sameRecordValue(baseline.payload.keys,[keys[0]]),'CREATE_RECEIPT');
 // Seed an unregistered occupied review ONLY in the fixture namespace.
 // Force the absence condition to fail in a mixed-entity transaction.
 progress('rollback');
 await direct.command(issue(1),cmd(0,'Occupied synthetic requirement'),'synthetic:managed-b');
 const occupied=await row(1);
 ok(await rejects(()=>control.createIfAbsent(keys[1],{...occupied,token:'synthetic-conflicting-token'})),'EXPECTED_REJECTION');
 ok(sameRecordValue(await control.read(),baseline)&&sameRecordValue(await row(1),occupied),'ROLLBACK_RECEIPT');
 await kvs.entity(ENTITY).delete(physical(ENTITY,keys[1]));
 ok((await row(1))==null,'ROLLBACK_CLEANUP');
 await store.command(issue(1),cmd(0,'Second synthetic requirement'),'synthetic:managed-b');
 ok(sameRecordValue((await control.read()).payload.keys,keys),'SECOND_REGISTRATION');
 // Positive check/set control before the negative test.
 progress('positive-update');
 await store.command(issue(0),cmd(1,'Second revision'),'synthetic:managed-a');
 const before=await row(0);
 ok(before.revision==='2','UPDATE_RECEIPT');
 progress('maintenance-fence');
 let maintenance,hookRan=false,executed=false;
 const paused=isolated(kvs,async()=>{
  ok(!hookRan,'HOOK_REENTRY');hookRan=true;
  maintenance=await control.beginMaintenance();
  executed=true;
 });
 const staleWriter=createReviewStore(createCesAdapter({...deps,kvs:paused,managed:true}));
 ok(await rejects(()=>staleWriter.command(issue(0),cmd(2,'Must not commit'),'synthetic:managed-c')),'STALE_NOT_REJECTED');
 ok(hookRan&&executed&&await control.assertOwner(maintenance)&&sameRecordValue(await row(0),before),'FENCE_RECEIPT');
 ok(await rejects(()=>store.command(issue(1),cmd(1,'Must not commit'),'synthetic:managed-c')),'MAINTENANCE_NOT_REJECTED');
 const inventory=await control.inventory(maintenance);
 ok(inventory.records.length===2&&sameRecordValue(inventory.accounts.map(a=>a.accountId),['synthetic:managed-a','synthetic:managed-b']),'INVENTORY');
 await control.endMaintenance(maintenance,async()=>true);
 ok(!await control.assertOwner(maintenance),'OWNER_STILL_ACTIVE');
 // Token-only mismatch at same revision. Positive writes bracket failures.
 progress('token-fence');
 const prior=await row(0);
 const changed={...prior,token:'synthetic-changed-token'};
 await safe.entity(ENTITY).set(keys[0],changed);
 const candidate={...prior,revision:String(Number(prior.revision)+1),token:'synthetic-candidate',review:{...prior.review,revision:prior.review.revision+1}};
 ok(await rejects(()=>control.replaceIfRevision(keys[0],prior.revision,candidate,prior.token)),'TOKEN_NOT_REJECTED');
 ok(sameRecordValue(await row(0),changed),'TOKEN_RECEIPT');
 await store.command(issue(0),cmd(2,'After maintenance'),'synthetic:managed-a');
 ok((await row(0)).revision==='3','REOPEN_RECEIPT');
 progress('cleanup');
 ok(sameRecordValue(await job.read(),owner),'CLEANUP_OWNER');
 for(const [entity,key] of targets)await kvs.entity(entity).delete(physical(entity,key));
 for(const [entity,key] of targets)ok((await safe.entity(entity).get(key))==null,'CLEANUP_RECEIPT');
 for(const key of keys)ok((await safe.get(key))==null,'LEGACY_CLEANUP_RECEIPT');
 ok(await job.compareAndSet(owner,{phase:'complete',result:completed}),'FINAL_RECEIPT');
 return completed;
}
