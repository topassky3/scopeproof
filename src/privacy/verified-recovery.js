import { createManagedWrites } from './managed-writes.js';
import { createScheduleJournal } from './forge-journal.js';
import { createCesRemediationAdapter,remediateCesRecord } from './ces-remediation.js';
import { confirmInterruptedRemediation } from './report-scheduler.js';
import { sameRecordValue } from '../shared/record-equality.js';

// Candidate, not wired to a runtime handler. No reporting, review mutations,
// automatic unlock or recovery from an ambiguous external HTTP outcome.
// External authority must prove cutover, completeness, prior-worker quiescence
// and absence in other copies. A flag or timeout is NOT sufficient.
export async function recoverVerifiedRemediation(deps,{authorize,verifyOtherCopies,clock=Date.now}={}){
 if(typeof authorize!=='function'||typeof verifyOtherCopies!=='function')return {status:'blocked'};
 try{
  const control=createManagedWrites(deps),owner=await control.read();
  if(owner.payload.phase!=='maintenance'||owner.payload.keys.length>20)return {status:'held'};
  const journal=createScheduleJournal(deps,owner),expected=await journal.read();
  if(expected?.payload?.phase!=='remediating')return {status:'held'};
  const permitted=async stage=>await control.assertOwner(owner)&&
   sameRecordValue(await journal.read(),expected)&&
   await authorize(stage,structuredClone(owner),structuredClone(expected))===true;
  if(!await permitted('recovery-quiescence-and-authority'))return {status:'held'};
  const adapter=createCesRemediationAdapter(deps,owner);
  // Reuse the strict wrapper/text checks, but do NOT permit any mutation.
  const readOnly={readCes:adapter.readCes,readLegacy:adapter.readLegacy,replaceCes:async()=>false};
  const verifyAbsent=async action=>{
   if(!await permitted('recovery-inventory-complete'))return false;
   if((await control.inventory(owner)).accounts.some(a=>a.accountId===action.accountId))return false;
   for(const key of owner.payload.keys){
    if(!await permitted('recovery-verify-record'))return false;
    const r=await remediateCesRecord(readOnly,key,action);
    if(r.status!=='structured-reference-absent')return false;
   }
   if(await verifyOtherCopies(structuredClone(action))!==true)return false;
   if((await control.inventory(owner)).accounts.some(a=>a.accountId===action.accountId))return false;
   return permitted('recovery-acknowledge');
  };
  return await confirmInterruptedRemediation(journal,{expected,verifyAbsent,clock});
 }catch{return {status:'held'};}
}
