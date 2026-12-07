// Opt-in synthetic catalog evaluation candidate; public distribution is not approved.
// No legacy migration, named actors, public release approval or privacy exemption.
import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual as equal } from 'node:util';
import { APP_ID, BOOTSTRAP_KEY } from './fresh-installation.js';
import { createCatalogStore } from './catalog-store.js';
import { createCatalogResolverHandlers } from './catalog-resolver.js';

export const EVAL_RECEIPT='final-evaluation:v1:installation';
export const EVAL_CONTROL='final-evaluation:v1:control';
export const EVAL_PREFIX='final-evaluation:v1:review:';
const JOB='scopeproof-privacy-job', REVIEW='scopeproof-review';
const OLD=[BOOTSTRAP_KEY,'privacy-control:v1:reviews','catalog-qa:v1:control','catalog-release:v1:control'];
const config=Object.freeze({SCOPEPROOF_ACTOR_MODE:'named',SCOPEPROOF_BOOTSTRAP_MODE:'disabled',SCOPEPROOF_PRIVACY_MODE:'disabled',SCOPEPROOF_PRIVACY_WRITE_MODE:'frozen',SCOPEPROOF_FINAL_EVALUATION:'enabled'});
const uuid=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x);
const numeric=x=>typeof x==='string'&&/^[1-9][0-9]{0,47}$/.test(x);
const logical=x=>typeof x==='string'&&/^review:[1-9][0-9]{0,47}$/.test(x);
const exact=(x,keys)=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const fail=()=>{throw Error('FINAL_EVALUATION_BLOCKED');};
export const finalEvaluationSelected=env=>env!=null&&Object.hasOwn(env,'SCOPEPROOF_FINAL_EVALUATION');
export function evaluationIdentity(context,env){
  try{
    if(!Object.entries(config).every(([k,v])=>env[k]===v)||Object.keys(env).some(k=>k.startsWith('SCOPEPROOF_')&&!Object.hasOwn(config,k)))return fail();
    const installationId=context.installationAri.installationId,environmentId=context.environmentAri.environmentId;
    if(!['STAGING','PRODUCTION'].includes(context.environmentType)||!uuid(installationId)||!uuid(environmentId)||context.appAri.appId!==APP_ID||context.appAri.toString()!=='ari:cloud:ecosystem::app/'+APP_ID||context.installationAri.toString()!=='ari:cloud:ecosystem::installation/'+installationId)return fail();
    return Object.freeze({appId:APP_ID,installationId,environmentId,environmentType:context.environmentType});
  }catch{return fail();}
}
function setup({kvs,Filter,FilterConditions},context,env){
  const id=evaluationIdentity(context,env);
  if(typeof FilterConditions?.equalTo!=='function'||typeof FilterConditions?.notExists!=='function')return fail();
  const current=()=>{if(!equal(id,evaluationIdentity(context,env)))fail();};
  const jobs=()=>kvs.entity(JOB),reviews=()=>kvs.entity(REVIEW);
  const absent=()=>new Filter().and('revision',FilterConditions.notExists());
  const condition=row=>new Filter().and('revision',FilterConditions.equalTo(row.revision)).and('token',FilterConditions.equalTo(row.token));
  const payload={schema:1,kind:'final-evaluation-installation',...id};
  const noOld=async()=>{current();for(const key of OLD)if(await jobs().get(key)!=null)fail();current();};
  const receiptOK=row=>exact(row,['revision','token','payload'])&&row.revision==='0'&&uuid(row.token)&&equal(row.payload,payload);
  const controlOK=row=>exact(row,['revision','token','payload'])&&/^(0|[1-9][0-9]*)$/.test(row.revision)&&typeof row.revision==='string'&&Number.isSafeInteger(Number(row.revision))&&uuid(row.token)&&exact(row.payload,['schema','kind','identity','phase','keys'])&&row.payload.schema===1&&row.payload.kind==='final-evaluation'&&equal(row.payload.identity,id)&&row.payload.phase==='open'&&Array.isArray(row.payload.keys)&&row.payload.keys.length<=20&&row.payload.keys.every(logical)&&equal(row.payload.keys,[...new Set(row.payload.keys)].sort())&&Number(row.revision)===row.payload.keys.length;
  const readReceipt=async()=>{await noOld();const row=await jobs().get(EVAL_RECEIPT);if(!receiptOK(row))fail();current();return row;};
  const state=async()=>{const receipt=await readReceipt(),control=await jobs().get(EVAL_CONTROL);if(!controlOK(control))fail();current();return {receipt,control};};
  const fence=receipt=>{const tx=kvs.transact();for(const k of OLD)tx.check(k,{entityName:JOB,conditions:absent()});return tx.check(EVAL_RECEIPT,{entityName:JOB,conditions:condition(receipt)});};
  const unchanged=async s=>{const next=await state();if(!equal(s,next))fail();};
  const physical=k=>{if(!logical(k))fail();return EVAL_PREFIX+k.slice(7);};
  const collision=async k=>{const n=k.slice(7);for(const x of [k,'catalog-qa:review:'+n,'catalog-release:review:'+n,physical(k)])if(await kvs.get(x)!=null)fail();for(const x of [k,'catalog-qa:review:'+n,'catalog-release:review:'+n])if(await reviews().get(x)!=null)fail();};
  const lookup=async(s,k)=>{await collision(k);const row=await reviews().get(physical(k));if(s.control.payload.keys.includes(k)!==(row!=null))fail();return row;};
  return {id,current,jobs,reviews,noOld,receiptOK,controlOK,readReceipt,state,fence,condition,absent,payload,unchanged,physical,collision,lookup};
}
// Called only by a trusted install-event handler. A receipt is not proof
// of no restore or complete absence of historical data.
export async function captureFinalEvaluationInstallation(deps,event,context,env){
  const x=setup(deps,context,env);
  if(context.moduleKey!=='scopeproof-install-capture'||event?.id!==x.id.installationId||event?.app?.id!==APP_ID||(event.environment!==undefined&&event.environment?.id!==x.id.environmentId))fail();
  await x.noOld();
  const prior=await x.jobs().get(EVAL_RECEIPT);
  if(prior!=null){if(!x.receiptOK(prior))fail();return 'captured';}
  if(await x.jobs().get(EVAL_CONTROL)!=null)fail();
  const row={revision:'0',token:randomUUID(),payload:x.payload};
  x.current();
  const tx=deps.kvs.transact();
  for(const k of OLD)tx.check(k,{entityName:JOB,conditions:x.absent()});
  tx.check(EVAL_CONTROL,{entityName:JOB,conditions:x.absent()});
  try{await tx.set(EVAL_RECEIPT,row,{entityName:JOB,conditions:x.absent()}).execute();}catch{/* readback only */}
  const saved=await x.readReceipt();if(!equal(saved,row))fail();
  return 'captured';
}
function authenticated(request){if(typeof request?.context?.accountId!=='string'||!request.context.accountId.trim())fail();}
export function createFinalEvaluationHandlers(deps,context,env){
  if(!['scopeproof-project','scopeproof-issue','main-resolver'].includes(context?.moduleKey))fail();
  const x=setup(deps,context,env);
  const io={
    async get(k){const s=await x.state(),row=await x.lookup(s,k);await x.unchanged(s);return row;},
    async legacyGet(k){await x.state();await x.collision(k);return undefined;},
    async createIfAbsent(k,value){
      const s=await x.state();
      if(s.control.payload.keys.length>=20||await x.lookup(s,k)!=null||value?.revision!=='1'||!uuid(value.token))fail();
      const keys=[...s.control.payload.keys,k].sort(),next={revision:String(keys.length),token:randomUUID(),payload:{...s.control.payload,keys}};
      await x.unchanged(s);
      await x.fence(s.receipt).set(EVAL_CONTROL,next,{entityName:JOB,conditions:x.condition(s.control)}).set(x.physical(k),value,{entityName:REVIEW,conditions:x.absent()}).execute();
    },
    async replaceIfRevision(k,revision,value,token){
      const s=await x.state(),old=await x.lookup(s,k);
      if(!old||old.revision!==revision||old.token!==token||Number(value?.revision)!==Number(revision)+1||!uuid(value.token)||value.token===token)fail();
      await x.unchanged(s);
      await x.fence(s.receipt).check(EVAL_CONTROL,{entityName:JOB,conditions:x.condition(s.control)}).set(x.physical(k),value,{entityName:REVIEW,conditions:x.condition(old)}).execute();
    },
    async listPage(projectId,cursor){
      if(!numeric(projectId)||cursor!==undefined)fail();
      const s=await x.state(),keys=[];
      for(const k of s.control.payload.keys){const row=await x.lookup(s,k);if(row?.projectId===projectId)keys.push(row.issueKey);}
      await x.unchanged(s);return {keys};
    }
  };
  const store=createCatalogStore(io,{writeMode:'isolated-test',authorizeWrite:async()=>{await x.state();return true;}});
  const handlers=createCatalogResolverHandlers({...deps,store});
  const isAdmin=async()=>{
    const response=await deps.api.asUser().requestJira(deps.route`/rest/api/3/mypermissions?permissions=ADMINISTER`);
    return response.ok&&(await response.json())?.permissions?.ADMINISTER?.havePermission===true;
  };
  return {
    async getEvaluationStatus(request){
      authenticated(request);
      if(!exact(request.payload,[]))fail();
      try{
        await x.readReceipt();
        const control=await x.jobs().get(EVAL_CONTROL);
        if(control==null)return {state:'pending',canStart:await isAdmin()};
        await x.state();return {state:'active',canStart:false};
      }catch{return {state:'held',canStart:false};}
    },
    async startEvaluation(request){
      authenticated(request);
      if(!exact(request.payload,['syntheticOnly'])||request.payload.syntheticOnly!==true)fail();
      if(!await isAdmin())fail();
      const receipt=await x.readReceipt(),old=await x.jobs().get(EVAL_CONTROL);
      if(old!=null){await x.state();return {enabled:true};}
      // Observation only, not proof of completeness. Never use an index
      // as permission to read, alter or erase an older record.
      const seen=async()=>{
        const pages=await Promise.all([deps.kvs.query().limit(1).getMany(),x.reviews().query().index('by-key').limit(1).getMany(),x.jobs().query().index('by-key').limit(2).getMany()]);
        const keys=p=>Array.isArray(p?.results)&&p.nextCursor===undefined?p.results.map(r=>r?.key).sort():null;
        if(!equal(keys(pages[0]),[])||!equal(keys(pages[1]),[])||!equal(keys(pages[2]),[EVAL_RECEIPT]))fail();
      };
      await seen();await x.noOld();if(!equal(receipt,await x.readReceipt())||!await isAdmin())fail();
      const control={revision:'0',token:randomUUID(),payload:{schema:1,kind:'final-evaluation',identity:x.id,phase:'open',keys:[]}};
      try{await x.fence(receipt).set(EVAL_CONTROL,control,{entityName:JOB,conditions:x.absent()}).execute();}catch{/* exact readback only */}
      if(!equal((await x.state()).control,control))fail();
      return {enabled:true};
    },
    async getReview(request){const result=await handlers.getReview(request);return {...result,catalogMode:'evaluation',catalogWritesEnabled:true};},
    async command(request){const result=await handlers.command(request);return {...result,catalogMode:'evaluation'};},
    listReviews:handlers.listReviews
  };
}
