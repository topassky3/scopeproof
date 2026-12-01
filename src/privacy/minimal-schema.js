// Closed structural schema for prospective minimal records only.
// This is NOT a personal-data detector: permitted text/IDs can contain
// personal data. Reject unfamiliar fields rather than silently deleting them.
const fields=(value,names)=>{
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('MINIMAL_SCHEMA_INVALID');
 const actual=Object.keys(value);
 if(actual.length!==names.length||names.some(k=>!Object.hasOwn(value,k)))throw Error('MINIMAL_SCHEMA_INVALID');
};
export function assertMinimalReviewSchema(review){
 fields(review,['issueId','issueKey','summary','projectId','projectKey','revision','requirements','evidence','approvals','events']);
 for(const r of review.requirements){
  fields(r,['id','title','mandatory','version','versions']);
  for(const v of r.versions)fields(v,['version','title','actor','createdAt']);
 }
 for(const e of review.evidence)fields(e,['id','requirementId','version','title','url','result','actor','createdAt']);
 for(const a of review.approvals){
  fields(a,['id','type','actor','createdAt','note','snapshot']);
  for(const s of a.snapshot)fields(s,['requirementId','version','evidenceId']);
 }
 for(const e of review.events)fields(e,['id','type','description','actor','createdAt']);
}
export function assertMinimalWrapperSchema(record){
 fields(record,['projectId','issueKey','revision','token','review']);
}
