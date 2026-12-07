import {createD35EntryBarrier,runD35Hosted} from './d35-entry-barrier.js';
import { privacy,getAppContext,asApp,route } from '@forge/api';
import { kvs,WhereConditions,Filter,FilterConditions } from '@forge/kvs';
import { createPrivacyInventoryAdapter } from './forge-storage.js';
import { createManagedWrites } from './managed-writes.js';
import { runStagingBootstrap } from './staging-bootstrap.js';
import { inventoryStorage } from './cycle.js';
import { inspectOperationalInventory } from './operational-inventory.js';
import { inspectLegacyCandidates } from './legacy-inspection.js';
import { inspectResidual } from './residual-inspection.js';
import { resolvePrivacyWriteMode, auditAllowedForWriteMode } from './actor-mode.js';
import { fixtureAllowed,runFixture } from './fixture.js';
import { runE2eFixture } from './e2e-fixture.js';
import { runManagedFixture } from './managed-fixture.js';
import { runTransportProbe } from './transport-probe.js';
import { createTransportFixtureJournal,createClassifiedTransportFixtureJournal } from './forge-journal.js';
import { runClassifiedTransportProbe } from './classified-transport-probe.js';
import { inspectStagingManaged } from './staging-managed-inspection.js';
import { readReviewForUse } from '../review-read.js';
import { actorInventory } from './review-data.js';
import { runCatalogQaControl } from './catalog-qa-runtime.js';
import { runClosedCatalogInspection } from './catalog-lifecycle-inventory.js';
import { releaseQaSelected, runReleaseQaControl } from './catalog-release-runtime.js';
import { judgeModeSelected, runJudgeControl } from './judge-runtime.js';

// No real report or erasure path. Require platform development context and
// exact installation opt-in for both modes, not merely an environment flag.
const d35Held=createD35EntryBarrier(()=>process.env);
export async function handler() {
  if(d35Held()){
    try{await runD35Hosted({kvs,Filter,FilterConditions,asApp},{entry:'scheduled',getContext:getAppContext,getEnv:()=>process.env});return {statusCode:204};}
    catch{return {statusCode:500};}
  }
  if(judgeModeSelected(process.env)){
    try{
      const result=await runJudgeControl({kvs,Filter,FilterConditions},getAppContext(),process.env);
      console.info('JUDGE_CATALOG_CONTROL',result);
      return {statusCode:result.status==='held'||result.status==='blocked'?500:204};
    }catch{console.error('JUDGE_CATALOG_CONTROL_FAILED');return {statusCode:500};}
  }
  if(releaseQaSelected(process.env)){
    try{
      const result=await runReleaseQaControl({kvs,Filter,FilterConditions},getAppContext(),process.env);
      console.info('CATALOG_RELEASE_QA_CONTROL',result);
      return {statusCode:result.status==='held'||result.status==='blocked'?500:204};
    }catch{console.error('CATALOG_RELEASE_QA_CONTROL_FAILED');return {statusCode:500};}
  }
  // Any explicit J5 request takes precedence and fails closed on conflicting modes.
  if(process.env.SCOPEPROOF_J5_INSPECT!==undefined){
    try{
      const result=await runClosedCatalogInspection(kvs,getAppContext(),process.env);
      console.info('CATALOG_LIFECYCLE_INSPECTION',result);
      return {statusCode:result.status==='observed'?204:500};
    }catch{console.error('CATALOG_LIFECYCLE_INSPECTION_FAILED');return {statusCode:500};}
  }
  if(process.env.SCOPEPROOF_CATALOG_QA_MODE!==undefined||process.env.SCOPEPROOF_CATALOG_QA_TARGET!==undefined){
    const result=await runCatalogQaControl({kvs,Filter,FilterConditions},getAppContext(),process.env);
    console.info('CATALOG_QA_CONTROL',result);
    return {statusCode:result.status==='held'?500:204};
  }
  // One separately authorized registry initialization in frozen staging.
  if(process.env.SCOPEPROOF_BOOTSTRAP_MODE==='initialize'){
    try{
      const result=await runStagingBootstrap({kvs,makeManaged:()=>createManagedWrites({kvs,Filter,FilterConditions})},getAppContext(),process.env);
      console.info('PRIVACY_STAGING_BOOTSTRAP',result);
      return {statusCode:result.status==='initialized'||result.reason==='control-already-present'?204:500};
    }catch{console.error('PRIVACY_STAGING_BOOTSTRAP_FAILED');return {statusCode:500};}
  }
  // E1: read-only observation of the one approved staging QA record.
  if(process.env.SCOPEPROOF_E1_INSPECT!==undefined){
    try{
      const result=await inspectStagingManaged({kvs,validateReview:readReviewForUse,actorInventory},getAppContext(),process.env);
      console.info('PRIVACY_STAGING_MANAGED_INSPECTION',result);
      return {statusCode:result.status==='observed'?204:500};
    }catch{console.error('PRIVACY_STAGING_MANAGED_INSPECTION_FAILED');return {statusCode:500};}
  }
  const mode=process.env.SCOPEPROOF_PRIVACY_MODE;
  if(mode!=='inventory'&&mode!=='fixture-report'&&mode!=='fixture-e2e'&&mode!=='fixture-managed'&&mode!=='fixture-transport'&&mode!=='fixture-transport-classified'&&mode!=='inventory-candidate'&&mode!=='legacy-inspection'&&mode!=='residual-inspection')return {statusCode:204};
  try {
    if(!auditAllowedForWriteMode(resolvePrivacyWriteMode(process.env),mode))return {statusCode:204};
    const context=getAppContext();
    if(!fixtureAllowed(context,process.env)){
      console.info('PRIVACY_QA_SKIPPED');
      return {statusCode:204};
    }
    if(mode==='residual-inspection'){
      const io=createPrivacyInventoryAdapter({kvs,WhereConditions});
      const result=await inspectResidual({...io,readAux:async(source,key)=>{
        if(source==='job')return kvs.entity('scopeproof-privacy-job').get(key);
        if(source==='ces')return kvs.entity('scopeproof-review').get(key);
        if(source==='kvs')return kvs.get(key);
        throw Error('RESIDUAL_AUX_SOURCE');
      }},inventoryStorage);
      console.info('PRIVACY_RESIDUAL_INSPECTION_HELD',result);
      if(!result.scanFinished||!result.observationsComplete)return {statusCode:500};
    }else if(mode==='legacy-inspection'){
      const result=await inspectLegacyCandidates(createPrivacyInventoryAdapter({kvs,WhereConditions}));
      console.info('PRIVACY_LEGACY_INSPECTION_HELD',result);
      if(!result.scanFinished||!result.observationsComplete)return {statusCode:500};
    }else if(mode==='inventory-candidate'){
      const result=await inspectOperationalInventory(createPrivacyInventoryAdapter({kvs,WhereConditions}));
      console.info('PRIVACY_CANDIDATE_INVENTORY_HELD',result);
      if(!result.scanFinished||!result.observationsComplete)return {statusCode:500};
    }else if(mode==='inventory'){
      const result=await inventoryStorage(createPrivacyInventoryAdapter({kvs,WhereConditions}));
      console.info('PRIVACY_INVENTORY_COUNTS',{accounts:result.accounts.length,records:result.records.length});
    }else if(mode==='fixture-transport-classified'){
      const deps={kvs,Filter,FilterConditions};
      // Same canonical path as the SDK helper. Keep the public safe Route.
      const client=asApp();
      const request=typeof client.requestAtlassian==='function'?accounts=>client.requestAtlassian(route`/app/report-accounts`,{
        method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({accounts})
      }):undefined;
      const result=await runClassifiedTransportProbe({priorJournal:createTransportFixtureJournal(deps),journal:createClassifiedTransportFixtureJournal(deps),request},context,process.env);
      console.info('PRIVACY_CLASSIFIED_TRANSPORT_STATE',result);
      if(result.status!=='complete')return {statusCode:500};
    }else if(mode==='fixture-transport'){
      const client=asApp();
      const request=typeof client.requestAtlassian==='function'?accounts=>client.requestAtlassian(route`/app/report-accounts/`,{
        method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({accounts})
      }):undefined;
      const result=await runTransportProbe({journal:createTransportFixtureJournal({kvs,Filter,FilterConditions}),request},context,process.env);
      console.info('PRIVACY_TRANSPORT_STATE',result);
      if(result.status!=='complete')return {statusCode:500};
    }else if(mode==='fixture-managed'){
      const result=await runManagedFixture({kvs,Filter,FilterConditions},context,process.env,stage=>console.info('PRIVACY_MANAGED_STAGE',stage));
      if(result.status==='held'){console.error('PRIVACY_MANAGED_HELD');return {statusCode:500};}
      console.info('PRIVACY_MANAGED_STATE',result);
    }else if(mode==='fixture-e2e'){
      const result=await runE2eFixture({kvs,Filter,FilterConditions},context,process.env);
      if(result.status==='held'){console.error('PRIVACY_E2E_HELD');return {statusCode:500};}
      console.info('PRIVACY_E2E_STATE',result);
    }else{
      const result=await runFixture({kvs,Filter,FilterConditions,privacy},context,process.env);
      if(result.status==='held'){console.error('PRIVACY_FIXTURE_HELD');return {statusCode:500};}
      console.info('PRIVACY_FIXTURE_STATE',result);
    }
    return {statusCode:204};
  }catch{
    console.error('PRIVACY_AUDIT_FAILED');
    return {statusCode:500};
  }
}
