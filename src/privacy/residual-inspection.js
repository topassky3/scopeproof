import { sameRecordValue } from '../shared/record-equality.js';

// Known auxiliary keys from the pinned runtime and fixture modules. No user
// supplied key, no write methods, and no inference of global completeness.
export const AUX = Object.freeze([
 ['job','privacy-control:v1:reviews','operational'],
 ['job','privacy-schedule:v1:ledger','operational'],
 ['job','privacy-fixture:v2:journal','fixture'],
 ['job','privacy-e2e:v1:receipt','fixture'],
 ['job','privacy-e2e:v1:schedule','fixture'],
 ['job','privacy-managed-fixture:v1:receipt','fixture'],
 ['job','privacy-transport:v1:receipt','fixture'],
 ['job','privacy-transport:v2:receipt','fixture'],
 ['job','privacy-fixture:v2:ces','fixture-data'],
 ['kvs','privacy-fixture:v2:legacy','fixture-data'],
 ['ces','privacy-e2e:v1:review:900000002','fixture-data'],
 ['kvs','privacy-e2e:v1:review:900000002','fixture-data'],
 ['job','privacy-managed-fixture:v1:control','fixture-data'],
 ...['900000003','900000004'].flatMap(id=>[
  ['ces','privacy-managed-fixture:v1:review:'+id,'fixture-data'],
  ['kvs','privacy-managed-fixture:v1:review:'+id,'fixture-data']])
].map(Object.freeze));
const keyOK=k=>typeof k==='string'&&/^review:[0-9]{1,48}$/.test(k);
const email=/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
function inspectValue(value, ids, structuredSlots = new Set()) {
 let strings=0,identifierMatches=0,emailMatches=0,decodeFailures=0;
 const check=v=>{
  strings++;let s=v,matched=false,mail=false;
  for(let i=0;i<3;i++){
   if(ids.some(id=>s.includes(id)))matched=true;
   if(email.test(s))mail=true;
   if(!s.includes('%'))break;
   try{const decoded=decodeURIComponent(s);if(decoded===s)break;s=decoded;}catch{decodeFailures++;break;}
  }
  if(matched)identifierMatches++;
  if(mail)emailMatches++;
 };
 const stack=[{value,depth:0}];let nodes=0;
 while(stack.length){
  const {value:v,depth}=stack.pop();
  if(++nodes>100000||depth>40)throw Error('RESIDUAL_WALK_BUDGET');
  if(typeof v==='string'){check(v);continue;}
  if(!v||typeof v!=='object')continue;
  for(const [k,x] of Object.entries(v)){
   if(!Array.isArray(v))check(k);
   if(k==='actor'&&structuredSlots.has(v))continue;
   stack.push({value:x,depth:depth+1});
  }
 }
 return {strings,identifierMatches,emailMatches,decodeFailures};
}
export async function inspectResidual(io, inventory) {
 const out={status:'held',scanFinished:false,observationsComplete:false,
  completeInstallation:false,rightsComplete:false,cleanupAuthorized:false,reportEligible:false,releaseReady:false,
  counts:{reviewCopies:0,knownActorIds:0,reviewStrings:0,reviewIdentifierMatches:0,reviewEmailMatches:0,
   auxChecked:0,operationalPresent:0,fixtureJournalPresent:0,fixtureDataPresent:0,auxIdentifierMatches:0,auxEmailMatches:0,decodeFailures:0},
  holds:['INSTALLATION_COMPLETENESS_NOT_ESTABLISHED','OTHER_PERSONAL_DATA_NOT_EXCLUDED','EXTERNAL_COPIES_NOT_VERIFIED']};
 const snapshots=[];let listed=0,bytes=0;
 const detached=v=>{const size=Buffer.byteLength(JSON.stringify(v),'utf8');if(size>256*1024||(bytes+=size)>6*1024*1024)throw Error('RESIDUAL_SIZE_BUDGET');return structuredClone(v);};
 try{
  const found=await inventory({listPage:async(source,cursor)=>{
   const p=await io.listPage(source,cursor);
   if(!Array.isArray(p?.keys)||p.keys.some(k=>!keyOK(k))||(listed+=p.keys.length)>200)throw Error('RESIDUAL_LIST_BUDGET');return p;
  },read:async(source,key)=>{
   const v=await io.read(source,key);if(v==null||snapshots.length>=20)throw Error('RESIDUAL_READ_BUDGET_OR_MISSING');
   const row=detached(v);snapshots.push({source,key,row});return row;
  }},{maxPages:5,maxRecords:20});
  if(!Array.isArray(found?.accounts)||!Array.isArray(found?.records)||found.records.length!==snapshots.length||found.accounts.length>100)throw Error('RESIDUAL_INVENTORY');
  const ids=found.accounts.map(a=>a.accountId);
  if(ids.some(id=>typeof id!=='string'||!id||id.length>128)||new Set(ids).size!==ids.length)throw Error('RESIDUAL_ACCOUNTS');
  out.counts.knownActorIds=ids.length;
  for(const {row} of snapshots){
   const r=row.review;
   const slots=new Set([...r.events,...r.evidence,...r.approvals,...r.requirements.flatMap(q=>q.versions)]);
   const x=inspectValue(row,ids,slots);
   out.counts.reviewCopies++;out.counts.reviewStrings+=x.strings;out.counts.reviewIdentifierMatches+=x.identifierMatches;out.counts.reviewEmailMatches+=x.emailMatches;out.counts.decodeFailures+=x.decodeFailures;
  }
  const auxiliary=[];
  for(const [source,key,kind] of AUX){
   const raw=await io.readAux(source,key);const row=raw==null?null:detached(raw);
   auxiliary.push({source,key,row});out.counts.auxChecked++;
   if(row===null)continue;
   out.counts[kind==='operational'?'operationalPresent':kind==='fixture'?'fixtureJournalPresent':'fixtureDataPresent']++;
   const x=inspectValue(row,ids);out.counts.auxIdentifierMatches+=x.identifierMatches;out.counts.auxEmailMatches+=x.emailMatches;out.counts.decodeFailures+=x.decodeFailures;
  }
  for(const {source,key,row} of snapshots)if(!sameRecordValue(row,await io.read(source,key)))throw Error('RESIDUAL_CHANGED');
  for(const {source,key,row} of auxiliary)if(!sameRecordValue(row,(await io.readAux(source,key))??null))throw Error('RESIDUAL_CHANGED');
  out.scanFinished=true;out.observationsComplete=true;
  if(out.counts.reviewIdentifierMatches||out.counts.auxIdentifierMatches)out.holds.push('KNOWN_IDENTIFIER_MATCH_REVIEW');
  if(out.counts.reviewEmailMatches||out.counts.auxEmailMatches)out.holds.push('EMAIL_PATTERN_REVIEW');
  if(out.counts.decodeFailures)out.holds.push('UNDECODED_TEXT_REVIEW');
  if(out.counts.fixtureDataPresent)out.holds.push('FIXTURE_DATA_PRESENT');
  if(out.counts.operationalPresent)out.holds.push('OPERATIONAL_STATE_PRESENT');
 }catch{out.holds.push('RESIDUAL_OBSERVATION_FAILED');}
 return out;
}
