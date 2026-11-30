import { getAppContext } from '@forge/api';
import { kvs } from '@forge/kvs';
import { BOOTSTRAP_KEY,captureInstallation } from './fresh-installation.js';
import { CONTROL_KEY } from './managed-writes.js';

// Dedicated lifecycle trigger, inert outside the explicit frozen staging mode.
// No real account reporting, registry initialization or removal is performed.
export async function handler(event){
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
