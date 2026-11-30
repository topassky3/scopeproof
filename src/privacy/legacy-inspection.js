import { inspectLegacyMigration } from './legacy-migration.js';
import { sameRecordValue } from '../shared/record-equality.js';

// Development-only wiring is enforced in forge-audit. This function is read
// only and discovers KVS candidates, not a certified complete installation.
export async function inspectLegacyCandidates(io) {
  const out={status:'held',scanFinished:false,observationsComplete:false,
    completeInstallation:false,cleanupAuthorized:false,reportEligible:false,releaseReady:false,
    counts:{listedEntries:0,uniqueKeys:0,inspectedKeys:0,contained:0,divergent:0,copyRequired:0,missing:0,changed:0,invalid:0},
    holds:{INSTALLATION_COMPLETENESS_NOT_ESTABLISHED:1,EXCLUSIVE_MAINTENANCE_NOT_ESTABLISHED:1,RESIDUAL_DATA_REVIEW_REQUIRED:1}};
  const hold=k=>{out.holds[k]=(out.holds[k]??0)+1;};
  const keys=new Set(),cursors=new Set();
  try {
    let cursor;
    for(let pageNo=0;;pageNo++){
      if(pageNo>=10){hold('PAGE_BUDGET');return out;}
      const page=await io.listPage('legacy',cursor);
      if(!Array.isArray(page?.keys)){hold('INVALID_PAGE');return out;}
      for(const key of page.keys){
        if(++out.counts.listedEntries>1000){hold('LISTED_ENTRY_BUDGET');return out;}
        if(typeof key!=='string'||!/^review:[0-9]{1,48}$/.test(key)){hold('UNCLASSIFIED_KEY');return out;}
        keys.add(key);out.counts.uniqueKeys=keys.size;
        if(keys.size>100){hold('KEY_BUDGET');return out;}
      }
      const next=page.nextCursor;
      if(next==null)break;
      if(typeof next!=='string'||!next||cursors.has(next)){hold('CURSOR_INVALID');return out;}
      cursors.add(next);cursor=next;
    }
  }catch{hold('DISCOVERY_FAILED');return out;}
  let complete=true;
  for(const key of keys){
    try{
      // Compare detached snapshots; the second read detects observed changes,
      // but cannot prove absence of earlier in-flight or subsequent writers.
      const legacy=structuredClone(await io.read('legacy',key));
      const ces=structuredClone(await io.read('ces',key));
      const result=await inspectLegacyMigration({readLegacy:async()=>legacy?.review??null,readCes:async()=>ces??null},key);
      const legacyAfter=await io.read('legacy',key),cesAfter=await io.read('ces',key);
      out.counts.inspectedKeys++;
      if(!sameRecordValue(legacy,legacyAfter)||!sameRecordValue(ces,cesAfter)){
        out.counts.changed++;hold('COPY_CHANGED');complete=false;continue;
      }
      switch(result.status){
        case 'contained':out.counts.contained++;break;
        case 'divergent':out.counts.divergent++;hold('DIVERGENT_HISTORY');break;
        case 'copy-required':out.counts.copyRequired++;hold('CES_COPY_REQUIRED');break;
        case 'legacy-absent':out.counts.missing++;hold('LISTED_COPY_NOT_OBSERVED');complete=false;break;
        default:out.counts.invalid++;hold('UNKNOWN_COMPARISON');complete=false;
      }
    }catch{out.counts.invalid++;hold('COMPARISON_FAILED');complete=false;}
  }
  out.scanFinished=true;out.observationsComplete=complete;
  return out;
}
