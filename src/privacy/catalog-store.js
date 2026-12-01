// Offline integration: never select this factory in the live manifest.
// Same CES keyspace, strict catalog admission; no migration or deletion.
// The injected authority is a test seam, NOT a production authorization.
import {randomUUID} from 'node:crypto';
import {createCesAdapter} from '../ces-adapter.js';
import {requireReviewForUse,storedReviewRow} from '../review-read.js';
import {sameRecordValue} from '../shared/record-equality.js';
import {MAX_REVIEW_BYTES} from '../review-store.js';
import {assertMinimalWrapperSchema} from './minimal-schema.js';
import {catalogIssue,createCatalogReview,assertCatalogReview,applyCatalogCommand,validateCatalogCommand} from './catalog-candidate.js';

const absent=v=>v==null;
const key=i=>'review:'+i.id;
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
const inspection=()=>{throw Error('REVIEW_INSPECTION_REQUIRED');};
export function createCatalogStore(io,{writeMode='frozen',authorizeWrite}={}){
 if(!['frozen','isolated-test'].includes(writeMode))throw Error('CATALOG_WRITE_MODE_INVALID');
 async function gate(issue){
  if(writeMode!=='isolated-test'||typeof authorizeWrite!=='function'||await authorizeWrite(issue)!==true)throw Error('CATALOG_WRITES_BLOCKED');
 }
 async function load(input){
  const issue=catalogIssue(input),k=key(issue);
  const row=await io.get(k);
  // Legacy is never consumed, migrated or hidden by a CES row.
  if(!absent(await io.legacyGet(k)))return inspection();
  if(absent(row)){
   const review=createCatalogReview(issue);
   return {issue,row:null,review,derived:requireReviewForUse(review,issue)};
  }
  try{
   assertMinimalWrapperSchema(row);
   assertCatalogReview(row.review);
   if(row.projectId!==issue.projectId||row.issueKey!==issue.key||
     row.revision!==String(row.review.revision)||row.review.revision<1||!uuid(row.token))return inspection();
   return {issue,row,review:row.review,derived:requireReviewForUse(row.review,issue)};
  }catch{return inspection();}
 }
 async function getReview(issue){
  const {review,derived}=await load(issue);
  return {review,derived};
 }
 async function command(input,command){
  const issue=catalogIssue(input);
  await gate(issue);
  const requested=validateCatalogCommand(command);
  const old=await load(issue);
  const review=applyCatalogCommand(old.review,requested);
  const value=JSON.parse(JSON.stringify({projectId:issue.projectId,issueKey:issue.key,
    revision:String(review.revision),token:randomUUID(),review}));
  assertMinimalWrapperSchema(value);assertCatalogReview(value.review);
  const derived=requireReviewForUse(value.review,issue);
  if(Buffer.byteLength(JSON.stringify(value),'utf8')>MAX_REVIEW_BYTES)throw Error('REVIEW_STORAGE_BUDGET_EXCEEDED');
  // Recheck authority before the actual write. This is not a durable epoch
  // fence: live activation requires an installation-scoped cutover/fence.
  await gate(issue);
  if(!absent(await io.legacyGet(key(issue))))return inspection();
  try{
   if(old.row)await io.replaceIfRevision(key(issue),old.row.revision,value,old.row.token);
   else await io.createIfAbsent(key(issue),value);
  }catch{
   let observed;
   try{observed=await io.get(key(issue));}catch{/* unknown outcome */}
   if(observed?.token!==value.token||!sameRecordValue(observed,value))throw Error('COMMIT_OUTCOME_UNKNOWN: Reload before any retry.');
  }
  return {review:value.review,derived};
 }
 async function row(input){
  const issue=catalogIssue(input);
  try{
   const loaded=await load(issue);
   return loaded.row?storedReviewRow(loaded.review,issue):null;
  }catch(e){
   if(e?.message==='REVIEW_INSPECTION_REQUIRED')return storedReviewRow(null,issue);
   throw e;
  }
 }
 async function candidateKeys(projectId){
  if(typeof projectId!=='string'||!/^[1-9][0-9]{0,47}$/.test(projectId))throw Error('CATALOG_PROJECT_INVALID');
  const keys=new Set(),seen=new Set();let cursor;
  for(let i=0;i<5&&keys.size<40;i++){
   const page=await io.listPage(projectId,cursor);
   if(!Array.isArray(page?.keys))throw Error('CATALOG_QUERY_INVALID');
   for(const k of page.keys)if(typeof k==='string'&&/^[A-Z][A-Z0-9_]{0,30}-[1-9][0-9]{0,8}$/.test(k)&&keys.size<40)keys.add(k);
   cursor=page.nextCursor;
   if(cursor===undefined)break;
   if(typeof cursor!=='string'||!cursor||seen.has(cursor))throw Error('CATALOG_QUERY_INVALID');
   seen.add(cursor);
  }
  return [...keys];
 }
 return {getReview,command,row,candidateKeys};
}
export function createCatalogCesStore(deps,options){
 // Managed nominal adapter inventories account IDs; cannot be used for
 // operation markers. No live writer is authorized by this integration.
 return createCatalogStore(createCesAdapter({...deps,managed:false}),options);
}
