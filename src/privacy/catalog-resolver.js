// Unwired candidate handlers. No live entry, no asApp, no account persistence.
// Supply the store from catalog-store.js; defaults are frozen.
import {createCatalogCesStore} from './catalog-store.js';
import {catalogIssue} from './catalog-candidate.js';
const validProject=k=>typeof k==='string'&&/^[A-Z][A-Z0-9_]{0,30}$/.test(k);
const validIssue=k=>typeof k==='string'&&/^[A-Z][A-Z0-9_]{0,30}-[1-9][0-9]{0,8}$/.test(k);
const numeric=v=>typeof v==='string'&&/^[1-9][0-9]{0,47}$/.test(v);
function auth(context){if(typeof context?.accountId!=='string'||!context.accountId.trim())throw Error('AUTH_REQUIRED');}
function payloadShape(payload,fields){
 if(!payload||typeof payload!=='object'||Array.isArray(payload)||Object.keys(payload).length!==fields.length||fields.some(k=>!Object.hasOwn(payload,k)))throw Error('INVALID_REQUEST');
}
function requested(value,valid){
 if(typeof value!=='string')throw Error('INVALID_JIRA_KEY');
 const key=value.trim().toUpperCase();if(!valid(key))throw Error('INVALID_JIRA_KEY');return key;
}
export function createCatalogResolverHandlers({api,route,store}){
 async function jiraIssue(value){
  const key=requested(value,validIssue);
  const res=await api.asUser().requestJira(route`/rest/api/3/issue/${key}?fields=project`);
  if(!res.ok)throw Error([403,404].includes(res.status)?'ISSUE_NOT_ACCESSIBLE':'JIRA_ISSUE_REQUEST_FAILED');
  const data=await res.json(),project=data?.fields?.project;
  if(data?.key!==key||!numeric(data?.id)||!numeric(project?.id)||!validProject(project?.key)||!key.startsWith(project.key+'-'))throw Error('JIRA_ISSUE_RESPONSE_INVALID');
  return catalogIssue({id:data.id,key,projectId:project.id,projectKey:project.key});
 }
 return {
  async getReview({payload,context}={}){
   auth(context);payloadShape(payload,['issueKey']);
   return store.getReview(await jiraIssue(payload.issueKey));
  },
  async command({payload,context}={}){
   auth(context);payloadShape(payload,['issueKey','command']);
   const issue=await jiraIssue(payload.issueKey);
   const perms=await api.asUser().requestJira(route`/rest/api/3/mypermissions?issueKey=${issue.key}&permissions=EDIT_ISSUES`);
   if(!perms.ok||(await perms.json())?.permissions?.EDIT_ISSUES?.havePermission!==true)throw Error('EDIT_PERMISSION_REQUIRED');
   return store.command(issue,payload.command);
  },
  async listReviews({payload,context}={}){
   auth(context);payloadShape(payload,['projectKey']);
   const projectKey=requested(payload.projectKey,validProject);
   const res=await api.asUser().requestJira(route`/rest/api/3/project/${projectKey}`);
   if(!res.ok)throw Error('PROJECT_NOT_ACCESSIBLE');
   const p=await res.json();
   if(!numeric(p?.id)||p.key!==projectKey)throw Error('JIRA_PROJECT_RESPONSE_INVALID');
   const rows=[];
   for(const key of (await store.candidateKeys(p.id)).slice(0,40)){
    try{
     const issue=await jiraIssue(key);
     if(issue.projectId!==p.id||issue.projectKey!==projectKey)continue;
     const row=await store.row(issue);if(row)rows.push(row);
    }catch(e){if(e?.message!=='ISSUE_NOT_ACCESSIBLE')throw e;}
   }
   return rows;
  }
 };
}
export function createCatalogForgeCandidate({api,route,kvs,Filter,FilterConditions},options){
 return createCatalogResolverHandlers({api,route,store:createCatalogCesStore({kvs,Filter,FilterConditions},options)});
}
