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
