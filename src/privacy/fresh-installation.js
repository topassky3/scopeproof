import { randomUUID } from 'node:crypto';

export const BOOTSTRAP_KEY='privacy-bootstrap:v1:installation';
export const APP_ID='74c7ab33-fea7-4061-9ecc-1cd5a1b898dc';
const uuid=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x);
const result=(status,reason)=>({status,reason,releaseReady:false,reportEligible:false,writesEnabled:false});
function identity(context){
  try {
    const id=context.installationAri.installationId;
    const env=context.environmentAri.environmentId;
    if(!uuid(id)||!uuid(env)||context.environmentType?.toUpperCase()!=='STAGING'||
      context.appAri.appId!==APP_ID||context.appAri.toString()!=='ari:cloud:ecosystem::app/'+APP_ID||
      context.installationAri.toString()!=='ari:cloud:ecosystem::installation/'+id)return null;
    return {installationId:id,environmentId:env,appId:APP_ID};
  }catch{return null;}
}
const frozen=env=>env?.SCOPEPROOF_PRIVACY_WRITE_MODE==='frozen'&&env?.SCOPEPROOF_PRIVACY_MODE==='disabled'&&env?.SCOPEPROOF_ACTOR_MODE==='named';
function receiptMatches(row,id){
  return row?.revision==='0'&&uuid(row.token)&&row.payload?.schema===1&&row.payload?.kind==='install-event'&&
    row.payload.installationId===id.installationId&&row.payload.environmentId===id.environmentId&&row.payload.appId===id.appId&&
    Object.keys(row).length===3&&Object.keys(row.payload).length===5;
}
// Captures only the platform installation event. Never persists installerAccountId,
// never initializes a registry and never certifies an empty installation.
export async function captureInstallation(io,event,context,env){
  if(env?.SCOPEPROOF_BOOTSTRAP_MODE!=='capture'||!frozen(env))return result('disabled','configuration');
  // Reject every other ScopeProof mode before touching installation storage.
  const captureKeys=new Set(['SCOPEPROOF_BOOTSTRAP_MODE','SCOPEPROOF_PRIVACY_WRITE_MODE','SCOPEPROOF_PRIVACY_MODE','SCOPEPROOF_ACTOR_MODE']);
  if(Object.keys(env).some(k=>k.startsWith('SCOPEPROOF_')&&!captureKeys.has(k)))return result('blocked','configuration-conflict');
  const id=identity(context);
  if(!id||context.moduleKey!=='scopeproof-install-capture'||event?.id!==id.installationId||
     event?.app?.id!==APP_ID||(event.environment!==undefined&&event.environment?.id!==id.environmentId))return result('blocked','identity');
  try {
    if(await io.readControl()!=null)return result('held','control-present');
    const existing=await io.readReceipt();
    if(existing!=null)return receiptMatches(existing,id)?result('captured','existing-receipt'):result('held','receipt-conflict');
    const row={revision:'0',token:randomUUID(),payload:{schema:1,kind:'install-event',...id}};
    try{await io.createReceipt(row);}catch{/* conditional conflict or lost response; direct read only */}
    return receiptMatches(await io.readReceipt(),id)?result('captured','verified-receipt'):result('held','receipt-unconfirmed');
  }catch{return result('held','capture-unconfirmed');}
}
// Candidate for a separate operator-authorized cutover. NOT called by any live
// Forge handler. A receipt and empty indexes are necessary observations, not
// independent authority. authorizeFresh must verify actual provisioning,
// absence of restored data, excluded bypass writers and permission to initialize.
export async function initializeFresh(io,context,env,{authorizeFresh}={}){
  if(env?.SCOPEPROOF_BOOTSTRAP_MODE!=='initialize'||!frozen(env))return result('disabled','configuration');
  const id=identity(context);
  if(!id||env.SCOPEPROOF_BOOTSTRAP_INSTALLATION!==id.installationId||typeof authorizeFresh!=='function')return result('blocked','authority-missing');
  try {
    const receipt=await io.readReceipt();
    if(!receiptMatches(receipt,id))return result('held','receipt-unverified');
    const gate=async()=>await authorizeFresh({...id})===true&&
      receiptMatches(await io.readReceipt(),id)&&await io.readControl()==null&&await io.observeEmpty()===true;
    if(!await gate())return result('held','cutover-unverified');
    const value=await io.initialize([],gate);
    if(value?.revision!=='0'||!uuid(value.token)||value.payload?.schema!==1||value.payload?.phase!=='open'||
      !Array.isArray(value.payload.keys)||value.payload.keys.length!==0)return result('held','control-unconfirmed');
    const observed=await io.readControl();
    if(observed?.revision!==value.revision||observed.token!==value.token||observed.payload?.schema!==1||
      observed.payload?.phase!=='open'||!Array.isArray(observed.payload.keys)||observed.payload.keys.length!==0)return result('held','control-unconfirmed');
    return result('initialized','registry-only');
  }catch{return result('held','initialization-unconfirmed');}
}
