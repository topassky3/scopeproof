import {createMinimalReviewStore} from './minimal-review-store.js';

// Candidate entry only: not selected by the production manifest.
// Use Forge's acting-user API, never client-supplied identity or asApp.
const validProject=key=>typeof key==='string'&&/^[A-Z][A-Z0-9_]{0,30}$/.test(key);
const validIssue=key=>typeof key==='string'&&/^[A-Z][A-Z0-9_]{0,30}-[1-9][0-9]{0,8}$/.test(key);
const numericId=value=>typeof value==='string'&&/^[1-9][0-9]{0,47}$/.test(value);
function authenticated(context){
 if(typeof context?.accountId!=='string'||!context.accountId.trim())throw Error('AUTH_REQUIRED');
}
function requestedKey(value,valid){
 if(typeof value!=='string')throw Error('INVALID_JIRA_KEY');
 const key=value.trim().toUpperCase();
 if(!valid(key))throw Error('INVALID_JIRA_KEY');
 return key;
}
export function createMinimalResolverHandlers({api,route,kvs,Filter,FilterConditions}){
 const store=createMinimalReviewStore({kvs,Filter,FilterConditions});
 async function jiraIssue(issueKey){
  const key=requestedKey(issueKey,validIssue);
  const response=await api.asUser().requestJira(route`/rest/api/3/issue/${key}?fields=summary,project`);
  if(!response.ok)throw Error(response.status===403||response.status===404?'ISSUE_NOT_ACCESSIBLE':'JIRA_ISSUE_REQUEST_FAILED');
  const data=await response.json(),project=data?.fields?.project;
  // Refuse aliases or mismatched identity rather than routing writes to a
  // different stored record. A moved/renamed issue requires explicit review.
  if(!numericId(data?.id)||data.key!==key||!numericId(project?.id)||
    !validProject(project.key)||!key.startsWith(project.key+'-')||typeof data.fields.summary!=='string')throw Error('JIRA_ISSUE_RESPONSE_INVALID');
  return {id:data.id,key,summary:data.fields.summary,projectId:project.id,projectKey:project.key};
 }
 return {
  async getReview({payload,context}={}){
   authenticated(context);
   const issue=await jiraIssue(payload?.issueKey);
   return store.getReview(issue);
  },
  async command({payload,context}={}){
   authenticated(context);
   const issue=await jiraIssue(payload?.issueKey);
   const perms=await api.asUser().requestJira(route`/rest/api/3/mypermissions?issueKey=${issue.key}&permissions=EDIT_ISSUES`);
   if(!perms.ok||(await perms.json())?.permissions?.EDIT_ISSUES?.havePermission!==true)throw Error('EDIT_PERMISSION_REQUIRED');
   // The storage factory generates the operation marker. Do not forward
   // context.accountId, payload.actor or any other identity argument.
   return store.command(issue,payload?.command);
  },
  async listReviews({payload,context}={}){
   authenticated(context);
   const projectKey=requestedKey(payload?.projectKey,validProject);
   const res=await api.asUser().requestJira(route`/rest/api/3/project/${projectKey}`);
   if(!res.ok)throw Error('PROJECT_NOT_ACCESSIBLE');
   const project=await res.json();
   if(!numericId(project?.id)||project.key!==projectKey)throw Error('JIRA_PROJECT_RESPONSE_INVALID');
   const index=await store.candidateKeys(project.id);
   const rows=[];
   for(const issueKey of index.slice(0,40)){
    try{
     const issue=await jiraIssue(issueKey);
     if(issue.projectId!==project.id||issue.projectKey!==projectKey)continue;
     const row=await store.row(issue);
     if(row)rows.push(row);
    }catch(error){
     if(error?.message!=='ISSUE_NOT_ACCESSIBLE')throw error;
    }
   }
   return rows;
  }
 };
}
