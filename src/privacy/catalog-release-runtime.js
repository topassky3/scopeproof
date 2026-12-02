// Hosted synthetic QA only. Never a public release or a privacy compliance claim.
// Approval strings record the operator's independent attestations; they are not
// platform proof of fresh provisioning, no restore, or writer exclusion.
import { APP_ID } from './fresh-installation.js';
import { prepareFrozenCatalogRelease } from './catalog-release-gate.js';
import { createIsolatedCatalogReleaseIO } from './catalog-release-storage.js';
import { createCatalogStore } from './catalog-store.js';
import { createCatalogResolverHandlers } from './catalog-resolver.js';

const INSTALL='294197f8-5677-4346-b197-1661f63cc324';
const ENV='4f7a092a-16b1-4ac7-a55f-d295a92b4754';
const TARGET='10000:10000:KAN-1';
const MODE='SCOPEPROOF_CATALOG_RELEASE_MODE', INSTALLATION='SCOPEPROOF_CATALOG_RELEASE_INSTALLATION', APPROVAL='SCOPEPROOF_CATALOG_RELEASE_APPROVAL';
const base={SCOPEPROOF_ACTOR_MODE:'named',SCOPEPROOF_BOOTSTRAP_MODE:'disabled',SCOPEPROOF_PRIVACY_MODE:'disabled',SCOPEPROOF_PRIVACY_WRITE_MODE:'frozen'};
const modes={prepare:'fresh-no-restore-no-bypass-registry-only','isolated-qa':'synthetic-only-no-restore-no-bypass','close-qa':'terminal-close-only'};
const blocked=()=>{throw Error('CATALOG_RELEASE_BLOCKED');};
export const releaseQaSelected=env=>[MODE,INSTALLATION,APPROVAL].some(k=>env[k]!==undefined);
export function releaseQaApproval(mode){
 if(!Object.hasOwn(modes,mode))return blocked();
 return `j6k-v1:${INSTALL}:${ENV}:${TARGET}:${modes[mode]}`;
}
export function releaseQaConfig(context,env){
 try{
  const mode=env[MODE];
  if(context.environmentType!=='STAGING'||context.appAri.appId!==APP_ID||context.appAri.toString()!=='ari:cloud:ecosystem::app/'+APP_ID||context.installationAri.installationId!==INSTALL||context.installationAri.toString()!=='ari:cloud:ecosystem::installation/'+INSTALL||context.environmentAri.environmentId!==ENV||env[INSTALLATION]!==INSTALL||!Object.hasOwn(modes,mode)||env[APPROVAL]!==releaseQaApproval(mode)||!Object.entries(base).every(([k,v])=>env[k]===v)||Object.keys(env).some(k=>k.startsWith('SCOPEPROOF_')&&!Object.hasOwn(base,k)&&![MODE,INSTALLATION,APPROVAL].includes(k)))return blocked();
  // The underlying offline candidates accept exactly their own configuration.
  // Strip only the approval we just validated; never discard competing modes.
  return {mode,inner:{...base,[MODE]:mode,[INSTALLATION]:INSTALL}};
 }catch{return blocked();}
}
const scope=i=>i?.id==='10000'&&i?.key==='KAN-1'&&i?.projectId==='10000'&&i?.projectKey==='KAN';
const result=(status,reason)=>({status,reason,releaseReady:false,reportEligible:false,rightsComplete:false,completeInstallation:false,writesEnabled:status==='open'});
function authority(context,env,mode){return async id=>{
 try{return releaseQaConfig(context,env).mode===mode&&id.appId===APP_ID&&id.installationId===INSTALL&&id.environmentId===ENV;}catch{return false;}
};}
function ioFor(deps,context,env,c){return createIsolatedCatalogReleaseIO(deps,context,c.inner,{authorizeQa:authority(context,env,'isolated-qa'),authorizeClose:authority(context,env,'close-qa')});}
export async function runReleaseQaControl(deps,context,env){
 try{
  if(context?.moduleKey!=='scopeproof-privacy-audit')return blocked();
  const c=releaseQaConfig(context,env);
  if(c.mode==='prepare')return await prepareFrozenCatalogRelease(deps,context,c.inner,{authorizeFresh:authority(context,env,'prepare')});
  const io=ioFor(deps,context,env,c);
  if(c.mode==='close-qa'){await io.close();return result('closed','terminal-close');}
  // Subsequent scheduled observations do not reopen or mutate an open control.
  try{await io.get('review:10000');return result('open','verified-open');}catch{/* frozen controls may be opened only through io.open */}
  await io.open();await io.get('review:10000');return result('open','verified-open');
 }catch{return result('held','control-unconfirmed');}
}
export function createReleaseQaHandlers(deps,context,env){
 const c=releaseQaConfig(context,env);
 if(c.mode!=='isolated-qa')return blocked();
 const io=ioFor(deps,context,env,c);
 const guard=i=>{if(!scope(i))return blocked();};
 const store=createCatalogStore(io,{writeMode:'isolated-test',authorizeWrite:async i=>scope(i)&&await authority(context,env,'isolated-qa')({appId:APP_ID,installationId:INSTALL,environmentId:ENV})});
 const scoped={
  async getReview(i){guard(i);return {...await store.getReview(i),catalogMode:'staging-qa',catalogWritesEnabled:true};},
  async command(i,command){guard(i);return {...await store.command(i,command),catalogMode:'staging-qa'};},
  async row(i){guard(i);return store.row(i);},
  async candidateKeys(projectId){if(projectId!=='10000')return [];return (await store.candidateKeys(projectId)).filter(k=>k==='KAN-1');}
 };
 return createCatalogResolverHandlers({...deps,store:scoped});
}
