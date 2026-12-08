import {useEffect,useRef,useState} from 'react';
import {App} from './App';

type Status={state:'held'|'pending'|'active'|'closed';canStart:boolean;canClose:boolean;policyDigest?:string;policyNotice?:string};
const held:Status={state:'held',canStart:false,canClose:false};
function status(value:any):Status{
 if(typeof value?.policyDigest!=='string'||! /^[a-f0-9]{64}$/.test(value.policyDigest)||typeof value.policyNotice!=='string'||value.policyNotice.length<80||value.policyNotice.length>4000)return held;
 const policy={policyDigest:value.policyDigest,policyNotice:value.policyNotice};
 if(value.state==='pending'&&typeof value.canStart==='boolean')return {state:'pending',canStart:value.canStart,canClose:false,...policy};
 if(value.state==='active'&&value.canStart===false&&typeof value.canClose==='boolean')return {state:'active',canStart:false,canClose:value.canClose,...policy};
 if(value.state==='closed'&&value.canStart===false&&value.canClose===false)return {state:'closed',canStart:false,canClose:false,...policy};
 return held;
}
// No normal/preview fallback. The backend checks every operation separately.
export function JudgeReleaseGate(){
 const [current,setCurrent]=useState<Status>(held),[busy,setBusy]=useState(true),[accepted,setAccepted]=useState(false),[notice,setNotice]=useState('');
 const epoch=useRef(0),pending=useRef(false);
 async function read(){
  const n=++epoch.current;setBusy(true);setCurrent(held);setAccepted(false);
  try{const {invoke}=await import('@forge/bridge');const r=await invoke('getEvaluationStatus',{});if(n===epoch.current)setCurrent(status(r));}
  catch{if(n===epoch.current)setCurrent(held);}
  finally{if(n===epoch.current)setBusy(false);}
 }
 useEffect(()=>{void read();return()=>{epoch.current++;};},[]);
 async function mutate(close:boolean){
  if(pending.current||busy||(!close&&(!accepted||!current.canStart||!current.policyDigest))||(close&&!current.canClose))return;
  if(close&&!window.confirm('Freeze this evaluation permanently? Records are retained; this is not a deletion request.'))return;
  const digest=current.policyDigest,n=++epoch.current;
  pending.current=true;setBusy(true);setCurrent(held);setAccepted(false);setNotice('');
  try{
   const {invoke}=await import('@forge/bridge');
   const r:any=close?await invoke('closeEvaluation',{confirm:'FREEZE_EVALUATION'}):await invoke('startEvaluation',{syntheticOnly:true,policyDigest:digest});
   if(n!==epoch.current)return;
   setNotice(r?.state===(close?'closed':'active')?'Operation returned. Read server status before continuing.':'Outcome unconfirmed. Read server status; do not retry blindly.');
  }catch{if(n===epoch.current)setNotice('Held or outcome unknown. Read server status; do not retry blindly.');}
  finally{pending.current=false;if(n===epoch.current)setBusy(false);}
 }
 return <>
  <section className="panel" aria-label="Judge evaluation status">
   <h2>ScopeProof · Judge evaluation</h2>
   <p role="status">{busy?'Checking server status…':current.state==='held'?'Evaluation held. Release or installation authority is not established.':current.state==='pending'?'Administrator activation required.':current.state==='active'?'Evaluation active at last status check.':'Evaluation closed. Records are retained.'}</p>
   <button type="button" disabled={busy} onClick={()=>void read()}>Read installation status</button>
   {current.policyNotice&&<><p>Use a synthetic Jira issue and structured catalog entries only. No personal or confidential content. Records are persistent; closing does not delete them. This is not an anonymity guarantee.</p>
    <p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{current.policyNotice}</p>
    <p>Policy reference: <code style={{overflowWrap:'anywhere'}}>{current.policyDigest}</code></p></>}
   {current.state==='pending'&&current.canStart&&<>
    <label className="check"><input type="checkbox" checked={accepted} onChange={e=>setAccepted(e.target.checked)}/> I acknowledge the approved evaluation notice and synthetic evaluation restrictions.</label>
    <button type="button" disabled={busy||!accepted} onClick={()=>void mutate(false)}>Activate evaluation</button>
   </>}
   {current.state==='active'&&current.canClose&&<button type="button" disabled={busy} onClick={()=>void mutate(true)}>Freeze evaluation (retain records)</button>}
   {notice&&<p role="status">{notice}</p>}
  </section>
  {!busy&&current.state==='active'&&<App judgeRelease/>}
 </>;
}
