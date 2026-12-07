// D3.5E.2 — entrypoint containment only; no deployment verifier or writer.
// Once selected in a warm module, even removal of config cannot reopen the
// legacy path. A cold start is NOT fenced by this process-local latch.
import {d35StagingSelected} from './d35-staging-authority.js';
export {NATIVE_SELECTOR} from './d35-staging-authority.js';
export {runD35Hosted} from './d35-hosted-dispatch.js';
export function createD35EntryBarrier(getEnv){
 let held=false;
 return ()=>{
  if(held)return true;
  try{
   const env=getEnv();
   if(!env||typeof env!=='object')held=true;
   else held=d35StagingSelected(env);
  }catch{held=true;}
  return held;
 };
}
export function guardD35Resolver(held,handler,onHeld){
 return async (...args)=>{
  if(held()){
   if(typeof onHeld==='function')return onHeld(...args);
   throw Error('D35_STAGING_ACTIVATION_HELD');
  }
  return handler(...args);
 };
}
