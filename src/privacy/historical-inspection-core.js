// R6.5I.4 diagnostic only. No write, reporting, remediation or release authority.
import {APP_ID} from './fresh-installation.js';
import {createNamespaceObserver,KNOWN_NAMESPACE_KEYS} from './namespace-observation.js';
import {classifyReviewData} from './data-classification.js';
import {actorInventory,isAccountId} from './review-data.js';
import {assertCatalogReview} from './catalog-candidate.js';
import {assertPlainMinimalJson} from './minimal-persistent-schema.js';
import {sameRecordValue as equal} from '../shared/record-equality.js';

export const INSPECTION_SETTING='D35_HISTORICAL_INSPECTION';
const base={SCOPEPROOF_ACTOR_MODE:'named',SCOPEPROOF_BOOTSTRAP_MODE:'disabled',SCOPEPROOF_PRIVACY_MODE:'disabled',SCOPEPROOF_PRIVACY_WRITE_MODE:'frozen'};
const sources=['kvs','ces','job'];
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(x);
const exact=(x,k)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===k.length&&k.every(p=>Object.hasOwn(x,p));
const safeKey=x=>typeof x==='string'&&x.length>0&&x.length<=500&&!/[\x00-\x1f\x7f]/.test(x);
const reviewKey=/^(?:review:|catalog-qa:review:|catalog-release:review:|final-evaluation:v1:review:|judge-release:v1:review:)[1-9][0-9]{0,47}$/;
const nominalKey=/^review:[1-9][0-9]{0,47}$/;
const absent=x=>x===null||x===undefined;
const fail=()=>{throw Error('HISTORICAL_INSPECTION_HELD');};
const fixed=new Map([...KNOWN_NAMESPACE_KEYS,
 ...['privacy-native:v1:policy','final-evaluation:v1:installation','final-evaluation:v1:control','judge-release:v1:installation','judge-release:v1:control'].map(k=>['job',k,'control'])
].map(([s,k,t])=>[s+'\0'+k,t]));
const controls=new Set(['privacy-control:v1:reviews','catalog-qa:v1:control','catalog-release:v1:control','final-evaluation:v1:control','judge-release:v1:control']);
const empty=()=>({status:'held',observationFinished:false,stableReadback:false,counts:null,completeInstallation:false,writerExclusionProven:false,rightsComplete:false,reportEligible:false,releaseReady:false,writesEnabled:false,pendingActionsVerified:false});
function binding(c){
 const a=c?.appAri,e=c?.environmentAri,i=c?.installationAri,x=c?.installation;
 if(!['DEVELOPMENT','STAGING'].includes(c?.environmentType)||c.moduleKey!=='scopeproof-privacy-audit'||
 a?.appId!==APP_ID||a.toString()!=='ari:cloud:ecosystem::app/'+APP_ID||
 !uuid(e?.environmentId)||e.toString()!=='ari:cloud:ecosystem::environment/'+APP_ID+'/'+e.environmentId||
 !uuid(i?.installationId)||i.toString()!=='ari:cloud:ecosystem::installation/'+i.installationId||
 x?.ari?.installationId!==i.installationId||x.ari.toString()!==i.toString()||
 !Array.isArray(x.contexts)||x.contexts.length!==1||x.contexts[0]?.resourceOwner!=='jira'||!uuid(x.contexts[0].cloudId)||
 !uuid(c.invocationId)||typeof c.appVersion!=='string'||!/^\d{1,9}\.\d{1,9}\.\d{1,9}$/.test(c.appVersion))fail();
 return {environmentType:c.environmentType,environmentId:e.environmentId,installationId:i.installationId,cloudId:x.contexts[0].cloudId,version:c.appVersion,invocationId:c.invocationId};
}
function admission(raw,id,now){
 if(typeof raw!=='string'||raw.length>4096||!Number.isSafeInteger(now))fail();
 const c=JSON.parse(raw);assertPlainMinimalJson(c,80);
 if(!exact(c,['schema','environmentType','environmentId','issuedAt','expiresAt','entries'])||c.schema!==1||
 c.environmentType!==id.environmentType||c.environmentId!==id.environmentId||
 !Number.isSafeInteger(c.issuedAt)||!Number.isSafeInteger(c.expiresAt)||c.issuedAt>now||now>=c.expiresAt||c.expiresAt-c.issuedAt>7200000||
 !Array.isArray(c.entries)||c.entries.length!==(id.environmentType==='DEVELOPMENT'?1:3)||
 c.entries.some(v=>!exact(v,['label','installationId','cloudId'])||!uuid(v.installationId)||!uuid(v.cloudId)||
 !(id.environmentType==='DEVELOPMENT'?/^D1$/:/^S[123]$/).test(v.label))||
 ['label','installationId','cloudId'].some(k=>new Set(c.entries.map(v=>v[k])).size!==c.entries.length))fail();
 const entry=c.entries.find(v=>v.installationId===id.installationId&&v.cloudId===id.cloudId);if(!entry)fail();return entry.label;
}
function kind(s,k){
 const f=fixed.get(s+'\0'+k);if(f)return f;
 if((s==='ces'&&reviewKey.test(k))||(s==='kvs'&&nominalKey.test(k)))return 'review';
 if(s==='kvs'&&/^project:[1-9][0-9]{0,47}:issues$/.test(k))return 'legacy-index';
 return 'unexpected';
}
export async function observeHistoricalInstallation({kvs,getContext,getEnv,clock=Date.now}={}){
 try{
  const start=binding(getContext()),env=getEnv(),raw=env?.[INSPECTION_SETTING];let last=-1;
  const gate=()=>{const n=clock(),e=getEnv();if(n<last||!e||!Object.entries(base).every(([k,v])=>e[k]===v)||e[INSPECTION_SETTING]!==raw||!equal(start,binding(getContext())))fail();last=n;return admission(raw,start,n);};
  const label=gate(),io=createNamespaceObserver({kvs});
  async function enumerate(){
   const result={},total=new Set();
   for(const s of sources){
    const keys=new Set(),cursors=new Set();let cursor;
    for(let n=0;;n++){
     if(n>=5)fail();gate();const page=await io.listPage(s,cursor);gate();
     for(const k of page.keys){if(!safeKey(k)||keys.has(k)||total.size>=100)fail();keys.add(k);total.add(s+'\0'+k);}
     if(absent(page.nextCursor))break;
     if(typeof page.nextCursor!=='string'||!page.nextCursor||page.nextCursor.length>4096||!page.keys.length||cursors.has(page.nextCursor))fail();
     cursors.add(page.nextCursor);cursor=page.nextCursor;
    }result[s]=[...keys].sort();
   }return result;
  }
  const first=await enumerate(),targets=new Map(),snapshots=new Map();let bytes=0;
  function target(s,k){const t=s+'\0'+k;if(!targets.has(t)){if(targets.size>=160)fail();targets.set(t,{s,k});}}
  for(const t of fixed.keys()){const [s,k]=t.split('\0');target(s,k);}
  const counts={listed:Object.fromEntries(sources.map(s=>[s,first[s].length])),unexpectedKeys:0,directPresent:0,unlistedPresent:0,listedMissing:0,reviewCopies:0,invalidReviews:0,namedReviewCopies:0,namedSlots:0,observedDistinctNamedActors:0,catalogCopies:0,legacyIndexes:0,auxiliaryRows:0,auxiliaryAccountIdFields:0,invalidRegistry:0,scheduleLedgerPresent:false,schedulePhase:'not-observed',scheduleActionEntries:null};
  for(const s of sources)for(const k of first[s]){if(kind(s,k)==='unexpected'){counts.unexpectedKeys++;continue;}target(s,k);if(nominalKey.test(k)&&s!=='job'){target('ces',k);target('kvs',k);}}
  async function read(s,k,retain){
   gate();const x=await io.read(s,k);gate();if(absent(x))return null;
   assertPlainMinimalJson(x,100000);const size=Buffer.byteLength(JSON.stringify(x),'utf8');
   if(size>256*1024||(retain&&(bytes+=size)>6*1024*1024))fail();return structuredClone(x);
  }
  const accounts=new Set();
  function registry(k,p){
   if(!controls.has(k))return;
   if(k==='catalog-qa:v1:control'){
    if(typeof p?.issueId!=='string'||!/^\d{1,48}$/.test(p.issueId)||p.issueId.startsWith('0')){counts.invalidRegistry++;return;}
    const key='review:'+p.issueId;target('ces','catalog-qa:'+key);target('ces',key);target('kvs',key);return;
   }
   const prefix=k==='catalog-release:v1:control'?'catalog-release:review:':k==='privacy-control:v1:reviews'?'review:':k.replace('control','review:');
   if(!Array.isArray(p?.keys)||p.keys.length>100||new Set(p.keys).size!==p.keys.length){counts.invalidRegistry++;return;}
   for(const key of p.keys){
    if(typeof key!=='string'||!reviewKey.test(key)||(!key.startsWith(prefix)&&!nominalKey.test(key))){counts.invalidRegistry++;continue;}
    const n=key.slice(key.lastIndexOf(':')+1),logical='review:'+n;
    target('ces',prefix+n);target('ces',logical);target('kvs',logical);
   }
  }
  function auxiliary(x){
   let n=0;const stack=[x];while(stack.length){const v=stack.pop();if(!v||typeof v!=='object')continue;
    for(const [k,z] of Object.entries(v)){if(k==='accountId'&&isAccountId(z))n++;if(z&&typeof z==='object')stack.push(z);}
   }return n;
  }
  for(const [t,{s,k}] of targets){
   const x=await read(s,k,true);snapshots.set(t,x);
   const listed=first[s].includes(k);if(absent(x)){if(listed)counts.listedMissing++;continue;}
   counts.directPresent++;if(!listed)counts.unlistedPresent++;
   const type=kind(s,k);
   if(type==='review'){
    counts.reviewCopies++;const r=s==='ces'?x.review:x;
    try{
     if(r?.issueId!==k.slice(k.lastIndexOf(':')+1)||s==='ces'&&(x.revision!==String(r.revision)||x.projectId!==String(r.projectId)||x.issueKey!==r.issueKey||typeof x.token!=='string'||!x.token))fail();
     const c=classifyReviewData(r);if(c.kind==='invalid'||c.kind==='invalid-operation-history')fail();
     if(c.namedSlots){counts.namedReviewCopies++;counts.namedSlots+=c.namedSlots;for(const id of actorInventory(r).keys())accounts.add(id);}
     if(!nominalKey.test(k)){assertCatalogReview(r);counts.catalogCopies++;}
    }catch{counts.invalidReviews++;}
   }else if(type==='legacy-index')counts.legacyIndexes++;
   else{
    counts.auxiliaryRows++;counts.auxiliaryAccountIdFields+=auxiliary(x);
    if(s==='job')registry(k,x.payload);
    if(s==='job'&&k==='privacy-schedule:v1:ledger'){
     counts.scheduleLedgerPresent=true;const p=x.payload;
     counts.schedulePhase=['idle','sending','pending','remediating','cycle-held'].includes(p?.phase)?p.phase:'unrecognized';
     counts.scheduleActionEntries=Array.isArray(p?.actions)?p.actions.length:null;
    }
   }
  }
  for(const [t,{s,k}] of targets)if(!equal(snapshots.get(t),await read(s,k,false)))fail();
  if(!equal(first,await enumerate()))fail();gate();counts.observedDistinctNamedActors=accounts.size;
  return {...empty(),status:'observed',observationFinished:true,stableReadback:true,label,environment:start.environmentType,version:start.version,counts};
 }catch{return empty();}
}
