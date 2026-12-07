import {createD35EntryBarrier,runD35Hosted} from './d35-entry-barrier.js';
import { getAppContext, asApp } from '@forge/api';
import { kvs,Filter,FilterConditions } from '@forge/kvs';
import { judgeModeSelected,runJudgeCapture } from './judge-runtime.js';
import { BOOTSTRAP_KEY,captureInstallation } from './fresh-installation.js';
import { CONTROL_KEY } from './managed-writes.js';

// Dedicated lifecycle trigger, inert outside the explicit frozen staging mode.
// No real account reporting, registry initialization or removal is performed.
const d35Held=createD35EntryBarrier(()=>process.env);
export async function handler(event){
  if(d35Held()){
    await runD35Hosted({kvs,Filter,FilterConditions,asApp},{entry:'installation',event,getContext:getAppContext,getEnv:()=>process.env});
    return;
  }
  if(judgeModeSelected(process.env)){
    try{
      const result=await runJudgeCapture({kvs,Filter,FilterConditions},event,getAppContext(),process.env);
      console.info('JUDGE_INSTALL_CAPTURE',result);
    }catch{console.error('JUDGE_INSTALL_CAPTURE_FAILED');}
    return;
  }
  if(process.env.SCOPEPROOF_BOOTSTRAP_MODE!=='capture')return;
  try{
    const context=getAppContext();
    const jobs=()=>kvs.entity('scopeproof-privacy-job');
    const outcome=await captureInstallation({
      readControl:()=>jobs().get(CONTROL_KEY),
      readReceipt:()=>jobs().get(BOOTSTRAP_KEY),
      createReceipt:row=>jobs().set(BOOTSTRAP_KEY,row,{keyPolicy:'FAIL_IF_EXISTS'})
    },event,context,process.env);
    console.info('PRIVACY_INSTALL_CAPTURE',outcome);
  }catch{console.error('PRIVACY_INSTALL_CAPTURE_FAILED');}
}
