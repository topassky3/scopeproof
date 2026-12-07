// D3.5D.2: offline inspection of a strictly admitted prospective record.
// No mutation, identity lookup, network, logging, redaction or write authority.
import { inspectMinimalAdmission } from './minimal-admission.js';
import { assertPlainMinimalJson } from './minimal-persistent-schema.js';

export const RESIDUAL_TEXT_LIMITS=Object.freeze({
 identifiers:100,identifierLength:128,fieldBytes:8192,totalBytes:220*1024,decodeRounds:3
});
const categories=['summary','requirementTitles','versionTitles','evidenceTitles','evidenceUrls','decisionNotes','eventDescriptions','metadata'];
const empty=()=>({fields:0,knownIdentifierFields:0,emailFields:0,linkFields:0,
 queryOrFragmentFields:0,credentialFields:0,decodeFailureFields:0,
 decodeLimitFields:0,fieldBudgetExceeded:0});
const result=()=>({status:'held',inspectionFinished:false,knownIdentifiers:0,
 counts:Object.fromEntries(categories.map(k=>[k,empty()])),
 holds:['OTHER_PERSONAL_DATA_NOT_EXCLUDED','EXTERNAL_COPIES_NOT_VERIFIED','OPERATION_PROVENANCE_NOT_ESTABLISHED'],
 anonymous:false,releaseReady:false,reportEligible:false,writeAuthorized:false});
const mail=/[A-Z0-9._%+-]{1,64}@[A-Z0-9.-]{1,253}\.[A-Z]{2,63}/i;
const webLink=/https?:\/\//i;
const percent=/%[0-9a-f]{2}/i;
const malformed=/%(?![0-9a-f]{2})/i;
const sensitiveParam=/^(?:access[_-]?token|token|api[_-]?key|password|passwd|secret|authorization|session(?:id)?|account[_-]?id|email|user(?:name|id)?)$/i;
const normalize=s=>s.normalize('NFKC').toLowerCase();

function variants(text){
 const values=[text];let s=text,failed=false,limited=false;
 for(let i=0;i<RESIDUAL_TEXT_LIMITS.decodeRounds;i++){
  if(!percent.test(s))break;
  if(malformed.test(s))failed=true;
  let decoded;
  try{decoded=decodeURIComponent(s);}
  catch{
   failed=true;
   // Inspect valid percent runs even when another part is malformed.
   decoded=s.replace(/(?:%[0-9a-f]{2})+/gi,part=>{try{return decodeURIComponent(part);}catch{return part;}});
  }
  if(decoded===s)break;
  values.push(decoded);s=decoded;
 }
 if(percent.test(s))limited=true;
 return {values,failed,limited};
}

function scan(text,ids,isUrl){
 const flags={knownIdentifierFields:false,emailFields:false,linkFields:false,
  queryOrFragmentFields:false,credentialFields:false,decodeFailureFields:false,decodeLimitFields:false};
 const v=variants(text);
 flags.decodeFailureFields=v.failed;flags.decodeLimitFields=v.limited;
 for(const raw of v.values){
  const s=normalize(raw);
  if(ids.some(id=>s.includes(id)))flags.knownIdentifierFields=true;
  if(mail.test(s))flags.emailFields=true;
  if(webLink.test(s))flags.linkFields=true;
  if(isUrl&&raw){
   try{
    const url=new URL(raw);
    if(url.search||url.hash)flags.queryOrFragmentFields=true;
    if(url.username||url.password||[...url.searchParams.keys()].some(k=>sensitiveParam.test(k)))flags.credentialFields=true;
    // URL query decoding also interprets '+' as a space. Inspect decoded
    // keys and values without fetching or resolving the target.
    for(const [k,value] of url.searchParams){
     for(const part of [k,value]){
      const normalized=normalize(part);
      if(ids.some(id=>normalized.includes(id)))flags.knownIdentifierFields=true;
      if(mail.test(normalized))flags.emailFields=true;
     }
    }
   }catch{flags.decodeFailureFields=true;}
  }
 }
 return flags;
}

// trusted knownIdentifiers are transient comparison terms, never stored or
// returned. An empty list is allowed but explicitly held as missing context.
// Counts refer to field occurrences (including duplicated historical titles),
// not persons, unique values or reportable account IDs.
export function inspectProspectiveResidual({key,value,reviewCount,knownIdentifiers=[]}={}){
 const out=result();
 try{
  assertPlainMinimalJson(knownIdentifiers,RESIDUAL_TEXT_LIMITS.identifiers+1);
  if(!Array.isArray(knownIdentifiers)||knownIdentifiers.length>RESIDUAL_TEXT_LIMITS.identifiers||
    knownIdentifiers.some(s=>typeof s!=='string'||!s.trim()||s.length>RESIDUAL_TEXT_LIMITS.identifierLength))
   throw Error('IDENTIFIERS');
  const ids=[...new Set(knownIdentifiers.map(normalize))];
  out.knownIdentifiers=ids.length;
  inspectMinimalAdmission({key,value,reviewCount});
  const r=value.review;
  let bytes=0;
  function field(category,text,isUrl=false){
   if(typeof text!=='string')throw Error('FIELD');
   const c=out.counts[category];c.fields++;
   const size=Buffer.byteLength(text,'utf8');bytes+=size;
   if(size>RESIDUAL_TEXT_LIMITS.fieldBytes||bytes>RESIDUAL_TEXT_LIMITS.totalBytes){
    c.fieldBudgetExceeded++;return;
   }
   for(const [k,yes] of Object.entries(scan(text,ids,isUrl)))if(yes)c[k]++;
  }
  field('summary',r.summary);
  for(const q of r.requirements){
   field('requirementTitles',q.title);
   for(const v of q.versions){field('versionTitles',v.title);field('metadata',v.createdAt);}
  }
  for(const e of r.evidence){field('evidenceTitles',e.title);field('evidenceUrls',e.url,true);field('metadata',e.createdAt);}
  for(const a of r.approvals){field('decisionNotes',a.note);field('metadata',a.createdAt);}
  for(const e of r.events){field('eventDescriptions',e.description);field('metadata',e.createdAt);}
  for(const s of [r.issueId,r.issueKey,r.projectId,r.projectKey])field('metadata',s);
  // Strict admission already validates exact operation marker, receipt and
  // generated IDs. They are not identity lookup inputs or scanned free text.
  const totals=Object.values(out.counts);
  for(const [k,code] of [
   ['knownIdentifierFields','KNOWN_IDENTIFIER_MATCH_REVIEW'],['emailFields','EMAIL_PATTERN_REVIEW'],
   ['linkFields','LINK_CONTENT_REVIEW'],['queryOrFragmentFields','URL_QUERY_FRAGMENT_REVIEW'],
   ['credentialFields','URL_CREDENTIAL_PATTERN_REVIEW'],['decodeFailureFields','UNDECODED_TEXT_REVIEW'],
   ['decodeLimitFields','DECODE_DEPTH_REVIEW'],['fieldBudgetExceeded','RESIDUAL_FIELD_BUDGET']
  ])if(totals.some(c=>c[k]>0))out.holds.push(code);
  if(!ids.length)out.holds.push('KNOWN_IDENTIFIER_CONTEXT_EMPTY');
  out.inspectionFinished=!totals.some(c=>c.fieldBudgetExceeded||c.decodeFailureFields||c.decodeLimitFields);
  return out;
 }catch{
  const failed=result();failed.holds.push('RESIDUAL_INPUT_INVALID');return failed;
 }
}
