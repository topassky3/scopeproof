import { isDeepStrictEqual } from 'node:util';
const APP='74c7ab33-fea7-4061-9ecc-1cd5a1b898dc';
const INSTALL='1cde5a1c-3781-4000-aeab-ffecd31f2f5e';
const ENV='4f7a092a-16b1-4ac7-a55f-d295a92b4754';
const JOB='scopeproof-privacy-job', REVIEW='scopeproof-review';
const CONTROL='privacy-control:v1:reviews', RECEIPT='privacy-bootstrap:v1:installation';
export const E1_MODE='sps-10203-readonly-v1';
const uuid=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x);
const out=(status,reason)=>({status,reason,releaseReady:false,reportEligible:false,writesEnabled:false});
function allowed(c,e){try{return e.SCOPEPROOF_E1_INSPECT===E1_MODE&&e.SCOPEPROOF_ACTOR_MODE==='named'&&e.SCOPEPROOF_PRIVACY_WRITE_MODE==='frozen'&&e.SCOPEPROOF_PRIVACY_MODE==='disabled'&&e.SCOPEPROOF_BOOTSTRAP_MODE==='disabled'&&Object.keys(e).every(k=>!/^SCOPEPROOF_(MANAGED_QA_|BOOTSTRAP_(APPROVAL|INSTALLATION)$|PRIVACY_FIXTURE_)/.test(k))&&c.environmentType.toUpperCase()==='STAGING'&&c.moduleKey==='scopeproof-privacy-audit'&&c.appAri.appId===APP&&c.appAri.toString()===`ari:cloud:ecosystem::app/${APP}`&&c.installationAri.installationId===INSTALL&&c.installationAri.toString()===`ari:cloud:ecosystem::installation/${INSTALL}`&&c.environmentAri.environmentId===ENV;}catch{return false;}}
const receiptOK=r=>r?.revision==='0'&&uuid(r.token)&&r.payload?.schema===1&&r.payload.kind==='install-event'&&r.payload.appId===APP&&r.payload.installationId===INSTALL&&r.payload.environmentId===ENV&&Object.keys(r).length===3&&Object.keys(r.payload).length===5;
const controlOK=r=>r?.revision==='1'&&uuid(r.token)&&r.payload?.schema===1&&r.payload.phase==='open'&&Array.isArray(r.payload.keys)&&r.payload.keys.length===1&&typeof r.payload.keys[0]==='string'&&/^review:[0-9]{1,48}$/.test(r.payload.keys[0])&&Object.keys(r).length===3&&Object.keys(r.payload).length===3;
const absent=x=>x===undefined||x===null;
function exactPage(page,keys){return Array.isArray(page?.results)&&page.nextCursor===undefined&&page.results.length===keys.length&&isDeepStrictEqual(page.results.map(x=>x?.key).sort(),[...keys].sort());}
export async function inspectStagingManaged({kvs,validateReview,actorInventory},context,env){
 if(!allowed(context,env))return out('blocked','configuration-or-context');
 try{
  const jobs=kvs.entity(JOB),reviews=kvs.entity(REVIEW);
  const receipt=await jobs.get(RECEIPT),control=await jobs.get(CONTROL);
  if(!receiptOK(receipt)||!controlOK(control))return out('held','receipt-or-control');
  const key=control.payload.keys[0], row=await reviews.get(key), r=row?.review;
  if(!r||row.revision!=='1'||!uuid(row.token)||r.revision!==1||r.issueId!==key.slice(7)||r.issueKey!=='SPS-1'||r.projectId!=='10203'||r.projectKey!=='SPS'||row.issueKey!==r.issueKey||row.projectId!==r.projectId||validateReview(r)?.ok!==true)return out('held','review-identity-or-integrity');
  const title='QA Managed Write Validation', q=r.requirements[0],v=q?.versions?.[0],event=r.events[0];
  if(r.requirements.length!==1||q?.id!=='RQ-01'||q.title!==title||q.mandatory!==true||q.version!==1||q.versions.length!==1||v?.version!==1||v.title!==title||r.events.length!==1||event?.type!=='requirement-created'||event.description!=='RQ-01 v1 created'||v.actor!==event.actor||v.createdAt!==event.createdAt||r.evidence.length!==0||r.approvals.length!==0||actorInventory(r).size!==1)return out('held','unexpected-review-content');
  if(!absent(await kvs.get(key)))return out('held','legacy-copy');
  if(!exactPage(await kvs.query().limit(3).getMany(),[])||!exactPage(await reviews.query().index('by-key').limit(3).getMany(),[key])||!exactPage(await jobs.query().index('by-key').limit(3).getMany(),[CONTROL,RECEIPT]))return out('held','unexpected-index-observation');
  if(!isDeepStrictEqual(receipt,await jobs.get(RECEIPT))||!isDeepStrictEqual(control,await jobs.get(CONTROL))||!isDeepStrictEqual(row,await reviews.get(key))||!absent(await kvs.get(key)))return out('held','changed-during-read');
  return {...out('observed','managed-qa-record'),registeredReviews:1,reviewRevision:1,controlRevision:1,requirements:1,events:1,structuredAccounts:1,legacyCopyObserved:false,ordinaryKeysObserved:0,auxiliaryKeysObserved:2,stableReadback:true};
 }catch{return out('held','inspection-unconfirmed');}
}
