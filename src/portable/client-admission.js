// Client-side shape validation only. The resolver is the authorization boundary.
const exact=(o,keys)=>o!==null&&typeof o==='object'&&Object.getPrototypeOf(o)===Object.prototype&&
 Reflect.ownKeys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const numeric=v=>typeof v==='string'&&/^[0-9]{1,48}$/.test(v);
export function parsePortableCapability(value){
 if(!exact(value,['schema','mode','issue','jiraWrites','persistence'])||value.schema!==1||
 value.mode!=='portable-review'||value.jiraWrites!==false||value.persistence!==false)return null;
 const i=value.issue;
 if(!exact(i,['id','key','projectId','projectKey'])||!numeric(i.id)||!numeric(i.projectId)||
 typeof i.projectKey!=='string'||!/^[A-Z][A-Z0-9_]{0,63}$/.test(i.projectKey)||
 typeof i.key!=='string'||!i.key.startsWith(i.projectKey+'-')||!numeric(i.key.slice(i.projectKey.length+1)))return null;
 return {id:i.id,key:i.key,projectId:i.projectId,projectKey:i.projectKey};
}
export async function requestPortableIssue(invoke){
 try{return parsePortableCapability(await invoke('portableAdmission',{}));}catch{return null;}
}

// RR-01: host consistency only, never an authorization boundary.
export function parsePortableHostIssue(context) {
 const ext = context?.extension;
 if (context?.moduleKey !== 'portable-issue' || ext?.type !== 'jira:issuePanel') return null;
 return parsePortableCapability({
  schema: 1,
  mode: 'portable-review',
  issue: {id: ext?.issue?.id, key: ext?.issue?.key, projectId: ext?.project?.id, projectKey: ext?.project?.key},
  jiraWrites: false,
  persistence: false
 });
}
function sameIssue(a, b) {
 return !!a && !!b && a.id === b.id && a.key === b.key &&
  a.projectId === b.projectId && a.projectKey === b.projectKey;
}
export async function portableHostMatches(getContext, issue) {
 try { return sameIssue(parsePortableHostIssue(await getContext()), issue); }
 catch { return false; }
}
export async function requestContextBoundPortableIssue(invoke, getContext) {
 try {
  const before = parsePortableHostIssue(await getContext());
  if (!before) return null;
  const issue = await requestPortableIssue(invoke);
  if (!sameIssue(before, issue)) return null;
  if (!(await portableHostMatches(getContext, issue))) return null;
  return issue;
 } catch { return null; }
}
