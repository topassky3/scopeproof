// D3.5D.3A — independent bounded namespace observation, offline only.
// The SDK query shape is reused from existing closed-catalog inspection.
// No runtime wiring, migration, mutation, reporting or completeness claim.
import { AUX } from './residual-inspection.js';
import { BOOTSTRAP_KEY } from './fresh-installation.js';
import { CATALOG_QA_CONTROL } from './catalog-qa-runtime.js';
import { CATALOG_RELEASE_CONTROL } from './catalog-release-gate.js';
import { assertPlainMinimalJson } from './minimal-persistent-schema.js';
import { sameRecordValue } from '../shared/record-equality.js';

const SOURCES=Object.freeze(['kvs','ces','job']);
const entityName=Object.freeze({ces:'scopeproof-review',job:'scopeproof-privacy-job'});
export const KNOWN_NAMESPACE_KEYS=Object.freeze([...AUX,
 ['job',BOOTSTRAP_KEY,'control'],['job',CATALOG_QA_CONTROL,'control'],
 ['job',CATALOG_RELEASE_CONTROL,'control']
].map(row=>Object.freeze([...row])));
const LIMITS=Object.freeze({pageSize:40,pagesPerSource:5,listed:100,rowBytes:256*1024,totalBytes:6*1024*1024});
const fixed=new Map(KNOWN_NAMESPACE_KEYS.map(([source,key,kind])=>[source+'\0'+key,kind]));
const keyOK=k=>typeof k==='string'&&k.length>=1&&k.length<=500&&!/[\x00-\x1f\x7f]/.test(k);
const cursorOK=k=>typeof k==='string'&&k.length>0&&k.length<=4096;
const fail=code=>{throw Error(code);};
function classify(source,key){
 const match=fixed.get(source+'\0'+key);
 if(match)return match;
 if(['ces','kvs'].includes(source)&&/^review:[0-9]{1,48}$/.test(key))return 'review';
 if(source==='kvs'&&/^project:[0-9]{1,48}:issues$/.test(key))return 'legacy-index';
 if(source==='ces'&&/^catalog-(?:qa|release):review:[1-9][0-9]{0,47}$/.test(key))return 'catalog-review';
 return 'unexpected';
}
const summary=()=>({status:'held',observationFinished:false,stableReadback:false,
 counts:{listed:{kvs:0,ces:0,job:0},knownProbes:0,knownPresent:0,review:0,'legacy-index':0,'catalog-review':0,
 operational:0,control:0,fixture:0,'fixture-data':0,unexpected:0,directReads:0},
 holds:['INSTALLATION_COMPLETENESS_NOT_ESTABLISHED','WRITER_EXCLUSION_NOT_ESTABLISHED','EXTERNAL_COPIES_NOT_VERIFIED'],
 completeInstallation:false,writerExclusionProven:false,rightsComplete:false,
 cleanupAuthorized:false,reportEligible:false,releaseReady:false,writesEnabled:false});

// Only the read interface is exposed, with no where/prefix filter. Unknown
// key names are observed transiently, never returned. Query result values are
// ignored; the observer performs independent reads of recognized records.
export function createNamespaceObserver({kvs}={}){
 if(typeof kvs?.query!=='function'||typeof kvs?.entity!=='function'||typeof kvs?.get!=='function')fail('INVALID_ADAPTER');
 const store=s=>s==='kvs'?kvs:kvs.entity(entityName[s]);
 const check=s=>{if(!SOURCES.includes(s))fail('INVALID_SOURCE');};
 return Object.freeze({
  async listPage(source,cursor){
   check(source);let q=store(source).query();
   if(source!=='kvs')q=q.index('by-key');
   q=q.limit(LIMITS.pageSize);
   if(cursor!==undefined)q=q.cursor(cursor);
   const p=await q.getMany();
   if(!Array.isArray(p?.results)||p.results.length>LIMITS.pageSize)fail('INVALID_PAGE');
   return {keys:p.results.map(r=>r?.key),nextCursor:p.nextCursor};
  },
  async read(source,key){check(source);return store(source).get(key);}
 });
}

export async function inspectNamespaces(io,{offline,authorize}={}){
 const out=summary();
 try{
  if(offline!==true||typeof authorize!=='function'||typeof io?.listPage!=='function'||typeof io?.read!=='function')fail('AUTHORITY');
  const gate=async stage=>{if(await authorize(stage)!==true)fail('AUTHORITY');};
  async function enumerate(){
   const indexes=new Map();let total=0;
   for(const s of SOURCES){
    await gate('enumerate');
    const keys=new Set(),cursors=new Set();let cursor;
    for(let page=0;;page++){
     if(page>=LIMITS.pagesPerSource)fail('LIST_BUDGET');
     const p=await io.listPage(s,cursor);
     if(!Array.isArray(p?.keys)||p.keys.length>LIMITS.pageSize)fail('INVALID_PAGE');
     for(const key of p.keys){
      if(!keyOK(key))fail('INVALID_PAGE');
      if(keys.has(key))fail('DUPLICATE_KEY');
      if(++total>LIMITS.listed)fail('LIST_BUDGET');
      keys.add(key);
     }
     if(p.nextCursor===undefined||p.nextCursor===null)break;
     if(!cursorOK(p.nextCursor)||cursors.has(p.nextCursor)||p.keys.length===0)fail('CURSOR_INVALID');
     cursors.add(p.nextCursor);cursor=p.nextCursor;
    }
    indexes.set(s,[...keys].sort());
   }
   return indexes;
  }
  const first=await enumerate(),targets=new Map();let bytes=0;
  for(const [source,key] of KNOWN_NAMESPACE_KEYS)targets.set(source+'\0'+key,{source,key,listed:first.get(source).includes(key),fixed:true});
  out.counts.knownProbes=targets.size;
  for(const [source,keys] of first){
   out.counts.listed[source]=keys.length;
   for(const key of keys){
    const kind=classify(source,key);
    out.counts[kind]++;
    if(kind==='unexpected')continue; // never read unclassified payloads
    const k=source+'\0'+key;
    if(!targets.has(k))targets.set(k,{source,key,listed:true,fixed:false});
   }
  }
  async function read(t,retain){
   await gate('read');
   const raw=await io.read(t.source,t.key);out.counts.directReads++;
   if(raw===null||raw===undefined)return null;
   try{assertPlainMinimalJson(raw,LIMITS.rowBytes);}catch{fail('INVALID_ROW');}
   const size=Buffer.byteLength(JSON.stringify(raw),'utf8');
   if(size>LIMITS.rowBytes||(retain&&(bytes+=size)>LIMITS.totalBytes))fail('ROW_BUDGET');
   return structuredClone(raw);
  }
  for(const t of targets.values()){
   t.snapshot=await read(t,true);
   if(t.listed!==(t.snapshot!==null))fail('DIRECT_MISMATCH');
   if(t.fixed&&t.snapshot!==null)out.counts.knownPresent++;
  }
  for(const t of targets.values())if(!sameRecordValue(t.snapshot,await read(t,false)))fail('UNSTABLE_READ');
  const second=await enumerate();
  for(const s of SOURCES)if(!sameRecordValue(first.get(s),second.get(s)))fail('UNSTABLE_INDEX');
  await gate('result');
  out.observationFinished=true;out.stableReadback=true;
  if(out.counts.unexpected)out.holds.push('UNEXPECTED_KEYS_PRESENT');
  if(out.counts['legacy-index']||out.counts.listed.kvs)out.holds.push('KVS_CONTENT_REVIEW');
  if(out.counts['catalog-review']||out.counts.control)out.holds.push('CATALOG_OR_INSTALL_CONTROL_REVIEW');
  if(out.counts.fixture||out.counts['fixture-data'])out.holds.push('FIXTURE_CONTENT_REVIEW');
  return out;
 }catch{
  // Never reflect adapter exceptions, key names, cursors or payloads. A
  // failed run has no trusted partial counts, even if some reads succeeded.
  const failed=summary();failed.holds.push('NAMESPACE_OBSERVATION_FAILED');return failed;
 }
}
