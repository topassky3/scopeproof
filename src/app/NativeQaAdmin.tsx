import React,{useRef,useState} from 'react';
import {nativeQaAdmin,parseNativeQaAdminPayload} from './native-qa-admin-client.mjs';

// Visible only in a separately selected QA frontend build. This flag confers
// no permission, and the default backend rejects all requests.
export function NativeQaAdmin({onInvalidate}:{onInvalidate:()=>void}){
 const [status,setStatus]=useState<any>(null),[raw,setRaw]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
 const pending=useRef(false);
 async function run(readOnly:boolean){
  if(pending.current)return;
  pending.current=true;setBusy(true);setNotice('');
  let mutating=false;
  try{
   const q=readOnly?{action:'status'}:parseNativeQaAdminPayload(raw);
   if(!readOnly&&q.action!=='close'&&status?.phase!==({prepare:'captured',open:'frozen'} as any)[q.action])throw Error('READ_STATUS_FIRST');
   if(!readOnly){mutating=true;setRaw('');setStatus(null);onInvalidate();}
   const {invoke}=await import('@forge/bridge');
   const r=await nativeQaAdmin(invoke,q);
   if(readOnly){setStatus(r);setNotice('Server status received. Verify privately against the independent release dossier.');}
   else setNotice('Server confirmed '+r.phase+'. Read status before any further operation.');
  }catch{setRaw('');setStatus(null);setNotice('Held or outcome unknown. Read status and reconcile privately; do not retry blindly.');}
  finally{if(mutating)onInvalidate();pending.current=false;setBusy(false);}
 }
 return <section className="panel" aria-label="Isolated QA administration">
  <h2>Isolated QA administration</h2>
  <p className="muted">Synthetic QA only. The server checks Jira administration permission and signed grants. Never enter private keys or personal data.</p>
  <button type="button" disabled={busy} onClick={()=>run(true)}>Read installation status</button>
  {status&&<dl style={{overflowWrap:'anywhere'}}><dt>Phase</dt><dd>{status.phase}</dd><dt>Observed version</dt><dd>{status.version}</dd><dt>Receipt token (private)</dt><dd>{status.receiptToken}</dd><dt>Control token (private)</dt><dd>{status.controlToken??'None'}</dd><dt>Policy token (private)</dt><dd>{status.policyToken??'None'}</dd></dl>}
  <label className="field">Exact signed administrative JSON<textarea autoComplete="off" spellCheck={false} maxLength={49152} value={raw} disabled={busy} onChange={e=>setRaw(e.target.value)}/></label>
  <p className="muted">Prepare/open require a fresh status. Close requires a separately signed grant for the current control token, even when ordinary policy is unavailable.</p>
  <button type="button" disabled={busy||!raw.trim()} onClick={()=>run(false)}>Submit signed operation once</button>
  <button type="button" disabled={busy} onClick={()=>{setRaw('');setStatus(null);setNotice('');}}>Clear private view</button>
  {notice&&<p role="status">{notice}</p>}
 </section>;
}
