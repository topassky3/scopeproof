// B1: volatile local review session. Not a Forge admission boundary.
// Only a future trusted issue resolver may establish authorized issue context.
// User-entered text can contain personal data; no anonymity or release claim.
import { blankReview } from '../domain.js';
import { applyMinimalCommand } from '../privacy/minimal-operation.js';

export const PORTABLE_MAX_REVISIONS=100;
export const PORTABLE_MAX_REQUIREMENTS=30;
const deny=()=>{throw Error('PORTABLE_INPUT_INVALID');};
const plain=o=>o!==null&&typeof o==='object'&&Object.getPrototypeOf(o)===Object.prototype;
const own=(o,k)=>Object.hasOwn(o,k);
const exact=(o,required,optional=[])=>plain(o)&&required.every(k=>own(o,k))&&
 Reflect.ownKeys(o).every(k=>required.includes(k)||optional.includes(k));
const id=v=>typeof v==='string'&&/^[0-9]{1,48}$/.test(v);
const key=v=>typeof v==='string'&&/^[A-Z][A-Z0-9_]{0,63}$/.test(v);
const text=(v,min,max)=>typeof v==='string'&&v.length<=max&&v.trim().length>=min;
const requirement=v=>typeof v==='string'&&/^RQ-[0-9]{2,3}$/.test(v);

function validateIssue(issue){
 if(!exact(issue,['id','key','projectId','projectKey'])||!id(issue.id)||!id(issue.projectId)||
 !key(issue.projectKey)||typeof issue.key!=='string'||!issue.key.startsWith(issue.projectKey+'-')||
 !/^[0-9]{1,48}$/.test(issue.key.slice(issue.projectKey.length+1)))deny();
 return {id:issue.id,key:issue.key,projectId:issue.projectId,projectKey:issue.projectKey,summary:'Local review workspace'};
}
function validateCommand(command){
 if(!plain(command)||!own(command,'type')||!Number.isSafeInteger(command.expectedRevision)||command.expectedRevision<0)deny();
 const common=['type','expectedRevision'];
 switch(command.type){
  case 'addRequirement':
   if(!exact(command,[...common,'title'],['mandatory'])||!text(command.title,5,180)||
    (own(command,'mandatory')&&typeof command.mandatory!=='boolean'))deny();
   break;
  case 'publishVersion':
   if(!exact(command,[...common,'requirementId','title'])||!requirement(command.requirementId)||!text(command.title,5,180))deny();
   break;
  case 'addEvidence':
   // No evidence URL in first portable prototype; no external resource load.
   if(!exact(command,[...common,'requirementId','title','result'])||!requirement(command.requirementId)||
    !text(command.title,3,180)||!['passed','failed'].includes(command.result))deny();
   break;
  case 'approve':
   if(!exact(command,common,['note'])||(own(command,'note')&&!text(command.note,0,500)))deny();
   break;
  case 'reject':
   if(!exact(command,[...common,'note'])||!text(command.note,5,500))deny();
   break;
  default: deny();
 }
 return structuredClone(command);
}
export function createPortableReviewSession(issue){
 let review=blankReview(validateIssue(issue));
 function active(){
  if(review===null)throw Error('PORTABLE_SESSION_CLOSED');
  return review;
 }
 return Object.freeze({
  read(){return structuredClone(active());},
  command(input){
   const current=active(),command=validateCommand(input);
   if(current.revision>=PORTABLE_MAX_REVISIONS||
    (command.type==='addRequirement'&&current.requirements.length>=PORTABLE_MAX_REQUIREMENTS))
    throw Error('PORTABLE_SESSION_LIMIT');
   const next=applyMinimalCommand(current,command);
   const detached=structuredClone(next);
   review=next;
   return detached;
  },
  dispose(){review=null;}
 });
}
