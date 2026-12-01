// Offline release feasibility experiment. No live handler imports this file.
// Fixed product vocabulary, not a PII detector or an anonymization guarantee.
import { blankReview } from '../domain.js';
import { applyMinimalCommand, assertMinimalOperationActors } from './minimal-operation.js';
import { assertMinimalReviewSchema } from './minimal-schema.js';
export const CATALOG_SUMMARY='Structured delivery review';
export const CATALOG_REQUIREMENTS=Object.freeze([
 'Users can sign in using SSO','SSO requires mandatory MFA',
 'Sessions expire after 30 minutes','Sessions expire after 15 minutes',
 'All sign-in attempts are audited','All sign-in attempts and failures are audited',
 'Automated tests pass','Regression tests pass','Security checks pass',
 'Critical security checks pass','Deployment verification succeeds',
 'Rollback verification succeeds','Accessibility checks pass','Performance checks pass'
]);
export const CATALOG_EVIDENCE=Object.freeze(['Automated test result','Manual verification result','Security verification result','Regression test result','Deployment verification result']);
export const CATALOG_APPROVAL_NOTES=Object.freeze(['','Current evidence reviewed']);
export const CATALOG_REJECTION_NOTES=Object.freeze(['Evidence insufficient','Verification failed','Further review required']);
const fail=()=>{throw Error('CATALOG_POLICY_REJECTED');};
const one=(v,choices)=>choices.includes(v);
const id=v=>typeof v==='string'&&/^[1-9][0-9]{0,47}$/.test(v);
const project=v=>typeof v==='string'&&/^[A-Z][A-Z0-9_]{0,30}$/.test(v);
const issueKey=v=>typeof v==='string'&&/^[A-Z][A-Z0-9_]{0,30}-[1-9][0-9]{0,8}$/.test(v);
const rq=v=>typeof v==='string'&&/^RQ-[0-9]{2,16}$/.test(v);
const ev=v=>typeof v==='string'&&/^EV-[0-9]{3,16}$/.test(v);
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
const date=v=>typeof v==='string'&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
function shape(obj,required,optional=[]){
 if(!obj||typeof obj!=='object'||Array.isArray(obj)||required.some(k=>!Object.hasOwn(obj,k))||Object.keys(obj).some(k=>!required.includes(k)&&!optional.includes(k)))fail();
}
export function catalogIssue(issue){
 if(!id(issue?.id)||!id(issue?.projectId)||!project(issue.projectKey)||!issueKey(issue.key)||!issue.key.startsWith(issue.projectKey+'-'))fail();
 // Deliberately omit the live Jira summary and all other input attributes.
 return {id:issue.id,key:issue.key,summary:CATALOG_SUMMARY,projectId:issue.projectId,projectKey:issue.projectKey};
}
export function createCatalogReview(issue){const r=blankReview(catalogIssue(issue));assertCatalogReview(r);return r;}
export function validateCatalogCommand(command){
 const common=['type','expectedRevision'];
 if(!Number.isSafeInteger(command?.expectedRevision)||command.expectedRevision<0)fail();
 switch(command.type){
  case 'addRequirement':
   shape(command,[...common,'title'],['mandatory']);
   if(!one(command.title,CATALOG_REQUIREMENTS)||(Object.hasOwn(command,'mandatory')&&typeof command.mandatory!=='boolean'))fail();
   break;
  case 'publishVersion':
   shape(command,[...common,'requirementId','title']);
   if(!rq(command.requirementId)||!one(command.title,CATALOG_REQUIREMENTS))fail();
   break;
  case 'addEvidence':
   shape(command,[...common,'requirementId','title','result'],['url']);
   if(!rq(command.requirementId)||!one(command.title,CATALOG_EVIDENCE)||!one(command.result,['passed','failed'])||(Object.hasOwn(command,'url')&&command.url!==''))fail();
   break;
  case 'approve':
   shape(command,common,['note']);
   if(Object.hasOwn(command,'note')&&!one(command.note,CATALOG_APPROVAL_NOTES))fail();
   break;
  case 'reject':
   shape(command,[...common,'note']);
   if(!one(command.note,CATALOG_REJECTION_NOTES))fail();
   break;
  default:fail();
 }
 return structuredClone(command);
}
const descriptions={
 'requirement-created':/^RQ-[0-9]{2,16} v1 created$/,
 'requirement-updated':/^RQ-[0-9]{2,16} updated to v[0-9]{1,16}; evidence must be reviewed$/,
 'evidence-added':/^EV-[0-9]{3,16} (passed|failed) for RQ-[0-9]{2,16} v[0-9]{1,16}$/,
 'review-approved':/^Review approved with [0-9]{1,16} mandatory requirements$/,
 'review-rejected':/^Review rejected$/,
 'approval-revalidation':/^Prior approval requires revalidation because (RQ-[0-9]{2,16} (was added|changed)|EV-[0-9]{3,16} replaced the latest evidence for RQ-[0-9]{2,16} v[0-9]{1,16})$/
};
export function assertCatalogReview(review){
 assertMinimalReviewSchema(review);
 assertMinimalOperationActors(review);
 if(review.summary!==CATALOG_SUMMARY)fail();
 catalogIssue({id:review.issueId,key:review.issueKey,projectId:review.projectId,projectKey:review.projectKey});
 for(const r of review.requirements){
  if(!rq(r.id)||!one(r.title,CATALOG_REQUIREMENTS)||typeof r.mandatory!=='boolean')fail();
  for(const v of r.versions)if(!one(v.title,CATALOG_REQUIREMENTS)||!date(v.createdAt))fail();
 }
 for(const e of review.evidence)if(!ev(e.id)||!rq(e.requirementId)||!one(e.title,CATALOG_EVIDENCE)||e.url!==''||!date(e.createdAt))fail();
 for(const a of review.approvals){
  if(!uuid(a.id)||!date(a.createdAt)||!one(a.note,a.type==='approved'?CATALOG_APPROVAL_NOTES:CATALOG_REJECTION_NOTES))fail();
  for(const s of a.snapshot)if(!rq(s.requirementId)||!ev(s.evidenceId))fail();
 }
 for(const e of review.events)if(!uuid(e.id)||!date(e.createdAt)||!Object.hasOwn(descriptions,e.type)||typeof e.description!=='string'||!descriptions[e.type].test(e.description))fail();
 return true;
}
export function applyCatalogCommand(current,command){
 assertCatalogReview(current);
 const next=applyMinimalCommand(current,validateCatalogCommand(command));
 assertCatalogReview(next);
 return next;
}
