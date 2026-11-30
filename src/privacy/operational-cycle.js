import { createManagedWrites } from './managed-writes.js';
import { createCesRemediationAdapter,remediateCesRecord } from './ces-remediation.js';
import { createScheduleJournal } from './forge-journal.js';
import { advanceSchedule,newSchedule,MAX_SCHEDULE_ACCOUNTS } from './report-scheduler.js';
import { MAX_OPERATIONAL_REVIEWS,MAX_OPERATIONAL_ACTIONS,MAX_OPERATIONAL_ACCOUNTS } from './operational-budget.js';
export { MAX_OPERATIONAL_REVIEWS,MAX_OPERATIONAL_ACTIONS };

// Deliberately narrow candidate for a bounded evaluation installation.
// No exported resolver/trigger calls this module. The authority must prove
// the baseline, exclude all bypass writers, cover other personal-data copies
// and reintroduction, and certify the transport's cycle/retry semantics.
// A boolean environment variable is not that authority.

export async function runOperationalCycle(deps,{authorize,report,verifyOtherCopies,clock=Date.now}={}){
 if(typeof authorize!=='function'||typeof report!=='function'||typeof verifyOtherCopies!=='function')return {status:'blocked',reason:'authority-or-transport-missing'};
 let owner;
 try{
  if(await authorize('preflight')!==true)return {status:'blocked',reason:'authority-unverified'};
  const control=createManagedWrites(deps),preflightSchedule=createScheduleJournal(deps);
  const current=await control.read();
  if(current.payload.phase!=='open')return {status:'held',reason:'maintenance-active'};
  if(current.payload.keys.length>MAX_OPERATIONAL_REVIEWS)return {status:'blocked',reason:'review-budget'};
  // No automatic resumption or unlock after a previously interrupted cycle.
  const prior=await preflightSchedule.read();
  if(prior&&prior.payload.phase!=='idle')return {status:'held',reason:'schedule-not-idle'};
  owner=await control.beginMaintenance();
  if(owner.payload.keys.length>MAX_OPERATIONAL_REVIEWS)return {status:'held',reason:'review-budget'};
  const schedule=createScheduleJournal(deps,owner);
  const permitted=async stage=>await control.assertOwner(owner)&&await authorize(stage)===true&&await control.assertOwner(owner);
  const inventory=async()=>{
   if(!await permitted('inventory'))throw Error('PRIVACY_OPERATIONAL_AUTHORITY');
   const observed=await control.inventory(owner);
   if(observed.accounts.length>Math.min(MAX_OPERATIONAL_ACCOUNTS,MAX_SCHEDULE_ACCOUNTS))throw Error('PRIVACY_OPERATIONAL_ACCOUNT_BUDGET');
   // An external proof is required; the registry alone is not completeness.
   if(!await permitted('inventory-complete'))throw Error('PRIVACY_OPERATIONAL_AUTHORITY');
   return {complete:true,accounts:observed.accounts};
  };
  const initial=await inventory();
  if(!await schedule.read()){
   if(!await schedule.create(newSchedule(clock())))return {status:'held',reason:'schedule-create'};
  }
  if((await schedule.read())?.payload?.phase!=='idle')return {status:'held',reason:'schedule-not-idle'};
  const adapter=createCesRemediationAdapter(deps,owner);
  const guardedReport=async batch=>{
   if(!await permitted('report'))throw Error('PRIVACY_OPERATIONAL_AUTHORITY');
   // No guessed cycle period and no inferred retry headers. The caller
   // must provide the documented scheduler transport contract.
   return report(batch);
  };
  const remediate=async action=>{
   if(!await permitted('remediate')||await verifyOtherCopies(action,'before')!==true)return false;
   for(const key of owner.payload.keys){
    if(!await permitted('remediate-record'))return false;
    const r=await remediateCesRecord(adapter,key,action);
    if(!['structured-reference-removed','structured-reference-absent'].includes(r.status))return false;
   }
   const after=await inventory();
   return !after.accounts.some(a=>a.accountId===action.accountId)&&await verifyOtherCopies(action,'after')===true&&await permitted('remediation-verified');
  };
  const options={clock,inventory,report:guardedReport,remediate,maxBatch:MAX_OPERATIONAL_ACTIONS};
  let result=await advanceSchedule(schedule,options);
  const reported=result.reported??0;
  let remediated=0;
  if(result.status==='pending'&&(result.actions??0)>MAX_OPERATIONAL_ACTIONS)return {status:'held',reason:'action-budget'};
  for(let n=0;n<MAX_OPERATIONAL_ACTIONS&&result.status==='pending';n++){
   result=await advanceSchedule(schedule,options);
   remediated+=result.remediated??0;
  }
  if(!['idle','waiting'].includes(result.status)||(await schedule.read())?.payload?.phase!=='idle')return {status:'held',reason:'cycle-not-complete'};
  if(!await permitted('reopen'))return {status:'held',reason:'reopen-unverified'};
  await control.endMaintenance(owner,async()=>await permitted('reopen'));
  return {status:'complete',accounts:initial.accounts.length,reported,remediated};
 }catch{
  // No finally-unlock, no blind retries. A lost claim or uncertain external
  // outcome needs operator reconciliation. Never log personal identifiers.
  return {status:owner?'held':'blocked',reason:'unverified-outcome'};
 }
}
