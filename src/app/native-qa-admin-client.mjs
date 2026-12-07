// Client transport for the optional isolated QA admin panel.
// No authority is inferred from the browser. Only backend-verified results
// may be shown; signatures are never generated here.
const fail=()=>{throw Error('NATIVE_QA_ADMIN_HELD');};
const exact=(v,ks)=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===ks.length&&ks.every(k=>Object.hasOwn(v,k));
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(x);
const token=x=>x===null||uuid(x);
const phases=['captured','frozen','open','closed'];
export function parseNativeQaAdminPayload(raw){
 if(typeof raw!=='string'||new TextEncoder().encode(raw).length>49152)fail();
 let q;try{q=JSON.parse(raw);}catch{fail();}
 if(JSON.stringify(q)!==raw.trim()||!exact(q,['action','envelopes'])||!['prepare','open','close'].includes(q.action))fail();
 if(!exact(q.envelopes,q.action==='close'?['close']:['release','ordinary']))fail();
 for(const e of Object.values(q.envelopes)){
  if(!exact(e,['statement','signature'])||typeof e.statement!=='string'||new TextEncoder().encode(e.statement).length>16384||typeof e.signature!=='string'||!/^[A-Za-z0-9_-]{86}$/.test(e.signature))fail();
  let s;try{s=JSON.parse(e.statement);}catch{fail();}
  if(JSON.stringify(s)!==e.statement||!exact(s,['schema','kind','scope','cloudId','configDigest','evidenceDigest','receiptToken','policyToken','controlToken','issuedAt','expiresAt'])||s.schema!==1||s.kind!==q.action)fail();
 }
 return q;
}
export async function nativeQaAdmin(invoke,payload){
 try{
  if(typeof invoke!=='function'||!payload)fail();
  const status=exact(payload,['action'])&&payload.action==='status';
  const q=status?{action:'status'}:parseNativeQaAdminPayload(JSON.stringify(payload));
  const r=await invoke('nativeAdmin',q);
  if(status){
   if(!exact(r,['phase','version','receiptToken','controlToken','policyToken','releaseReady','rightsComplete'])||
    !phases.includes(r.phase)||typeof r.version!=='string'||!/^(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})$/.test(r.version)||
    !uuid(r.receiptToken)||!token(r.controlToken)||!token(r.policyToken)||
    (r.phase==='captured'?(r.controlToken!==null||r.policyToken!==null):r.controlToken===null)||
    (['frozen','open'].includes(r.phase)&&r.policyToken===null))fail();
  }else if(!exact(r,['phase','releaseReady','rightsComplete'])||r.phase!==({prepare:'frozen',open:'open',close:'closed'})[q.action])fail();
  if(r.releaseReady!==false||r.rightsComplete!==false)fail();
  return structuredClone(r);
 }catch{fail();}
}
