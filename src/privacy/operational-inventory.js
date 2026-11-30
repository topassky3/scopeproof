import { inspectObservedCopies } from './data-classification.js';

// A diagnostic view over the existing Forge inventory adapter, not a report
// inventory. Never give this result to the scheduler or use it as cutover proof.
const SOURCES = ['ces','legacy'];
const keyOK = k => typeof k === 'string' && /^review:[0-9]{1,48}$/.test(k);
const bounded = (n, cap) => Number.isSafeInteger(n) && n > 0 && n <= cap;
const newResult = () => ({status:'held', scanFinished:false, observationsComplete:false,
  completeInstallation:false, reportEligible:false, releaseReady:false,
  counts:{listedEntries:0,uniqueKeys:0,inspectedKeys:0,presentCopies:0,namedSlots:0,
    operationGroups:0,erasedSlots:0,unattributedSlots:0,unclassifiedSlots:0},
  kinds:{}, relations:{}, holds:{INSTALLATION_COMPLETENESS_NOT_ESTABLISHED:1,RESIDUAL_DATA_REVIEW_REQUIRED:1}});
const inc = (obj,key) => {obj[key]=(obj[key]??0)+1;};

export async function inspectOperationalInventory(io, {maxPages=50,maxKeys=1000,maxListed=4000}={}) {
  const out = newResult();
  if(!bounded(maxPages,200)||!bounded(maxKeys,10000)||!bounded(maxListed,40000)){
    inc(out.holds,'INVALID_SCAN_BUDGET');return out;
  }
  const listed = new Map();
  // Complete bounded discovery in both stores before inspecting direct reads.
  // Index discovery is eventually consistent, even when every page succeeds.
  try {
    for(const source of SOURCES){
      let cursor; const seen = new Set();
      for(let pageNo=0;;pageNo++){
        if(pageNo>=maxPages){inc(out.holds,'PAGE_BUDGET');return out;}
        const page=await io.listPage(source,cursor);
        if(!Array.isArray(page?.keys)){inc(out.holds,'INVALID_PAGE');return out;}
        for(const key of page.keys){
          if(++out.counts.listedEntries>maxListed){inc(out.holds,'LISTED_ENTRY_BUDGET');return out;}
          if(!keyOK(key)){inc(out.holds,'UNCLASSIFIED_KEY');return out;}
          if(!listed.has(key)){
            if(listed.size>=maxKeys){inc(out.holds,'KEY_BUDGET');return out;}
            listed.set(key,new Set());out.counts.uniqueKeys=listed.size;
          }
          listed.get(key).add(source);
        }
        const next=page.nextCursor;
        if(next===undefined||next===null)break;
        if(typeof next!=='string'||!next||seen.has(next)){inc(out.holds,'CURSOR_INVALID');return out;}
        seen.add(next);cursor=next;
      }
    }
  } catch {inc(out.holds,'DISCOVERY_FAILED');return out;}
  let complete=true;
  for(const [key, sources] of listed){
    try {
      const observation=await inspectObservedCopies(io,key);
      out.counts.inspectedKeys++;
      inc(out.relations,observation.relation);
      const holds=new Set(observation.holds);
      if(holds.has('COPY_READ_FAILED')||holds.has('COPY_INVALID'))complete=false;
      for(const copy of observation.copies){
        if(sources.has(copy.source)&&!copy.present){holds.add('LISTED_COPY_NOT_OBSERVED');complete=false;}
        if(!sources.has(copy.source)&&copy.present){holds.add('UNLISTED_COPY_OBSERVED');complete=false;}
        if(!copy.present)continue;
        out.counts.presentCopies++;
        const c=copy.classification;
        inc(out.kinds,c?.kind??'invalid-wrapper');
        if(!c){complete=false;continue;}
        for(const field of ['namedSlots','operationGroups','erasedSlots','unattributedSlots','unclassifiedSlots'])out.counts[field]+=c[field];
        for(const hold of c.holds)holds.add(hold);
      }
      for(const hold of holds)inc(out.holds,hold);
    } catch {inc(out.holds,'OBSERVATION_FAILED');complete=false;}
  }
  out.scanFinished=true;
  out.observationsComplete=complete;
  // Even zero known keys is not a certified empty installation. Counts are
  // summed per copy, not unique people or unique operations across copies.
  return out;
}
