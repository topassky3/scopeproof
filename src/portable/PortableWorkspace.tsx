import {useEffect,useRef,useState} from 'react';
import type {FormEvent} from 'react';
import {createPortableReviewSession,PORTABLE_MAX_REVISIONS,PORTABLE_MAX_REQUIREMENTS} from './review-session.js';
import {
 requestContextBoundPortableIssue,
 portableHostMatches
} from './client-admission.js';
import {summarize} from '../domain.js';
import {buildReviewIntelligence} from '../shared/review-intelligence.js';
import type {ReviewData,ReviewSummary} from '../shared/types/review';
import {buildPortableJson,downloadPortablePdf} from './portable-report.js';
import './portable.css';

type Issue={id:string;key:string;projectId:string;projectKey:string};
type Editor={mode:'requirement'|'version'|'evidence'|'reject';target:string;revision:number};
type Admission={kind:'checking'|'denied'}|{kind:'allowed';issue:Issue};

export function PortableWorkspace({issue,preview,onClose}:{issue:Issue;preview:boolean;onClose:()=>void}){
 const [session]=useState(()=>createPortableReviewSession(issue));
 const lifecycle=useRef(0);
 useEffect(()=>{
  const generation=++lifecycle.current;
  return ()=>queueMicrotask(()=>{
   if(lifecycle.current===generation)session.dispose();
  });
 },[session]);
 const [review,setReview]=useState(()=>session.read() as ReviewData);
 const [editor,setEditor]=useState<Editor|null>(null);
 const [value,setValue]=useState('');
 const [mandatory,setMandatory]=useState(true);
 const [result,setResult]=useState<'passed'|'failed'>('passed');
 const [error,setError]=useState('');
 const [exporting,setExporting]=useState(false);
 const exportLock=useRef(false);
 const [tab,setTab]=useState<'requirements'|'evidence'|'history'|'reports'>('requirements');
 const summary:ReviewSummary=summarize(review);
 const intelligence=buildReviewIntelligence(review);
 const plan=intelligence.kind==='available'?intelligence.plan:null;
 const locked=!plan||exporting||review.revision>=PORTABLE_MAX_REVISIONS;
 const planMessage=plan?.disposition==='human-review'?'Local rejection requires human review; coverage is not an authorization to override it.':plan?.disposition==='define-mandatory-scope'?'Define mandatory scope before calculating recovery operations.':plan?.disposition==='no-action'?'Current local acceptance matches the evidence snapshot.':'Review the required evidence and decision.';
 const target=review.requirements.find(r=>r.id===editor?.target);
 const percent=summary.mandatory?Math.round(100*summary.covered/summary.mandatory):null;
 function command(type:string,fields:Record<string,unknown>={},revision=review.revision){
  if(locked||exportLock.current)return false;
  try{setReview(session.command({type,expectedRevision:revision,...fields}) as ReviewData);setError('');return true;}
  catch{setError('Operation rejected. Check the fields and current revision.');return false;}
 }
 function open(mode:Editor['mode'],target=''){
  if(locked)return;
  setEditor({mode,target,revision:review.revision});setValue('');setResult('passed');setMandatory(true);setError('');
 }
 function submit(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!editor||locked)return;
  const fields=editor.mode==='requirement'?{title:value,mandatory}:editor.mode==='version'?{requirementId:editor.target,title:value}:editor.mode==='evidence'?{requirementId:editor.target,title:value,result}:{note:value};
  const type={requirement:'addRequirement',version:'publishVersion',evidence:'addEvidence',reject:'reject'}[editor.mode];
  if(command(type,fields,editor.revision)){setEditor(null);setValue('');}
 }
 async function exportReport(format:'json'|'pdf'){
  if(!plan||editor||exportLock.current)return;
  exportLock.current=true;setExporting(true);setError('');
  try{
   const snapshot=session.read();
   if(snapshot.revision!==review.revision)throw Error('PORTABLE_STALE_EXPORT');
   if(format==='pdf'){await downloadPortablePdf(snapshot,preview);}
   else{
    const data=buildPortableJson(snapshot,preview);
    const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
    try{const a=document.createElement('a');a.href=url;a.download='scopeproof-portable-local-r'+snapshot.revision+'.json';a.click();}
    finally{URL.revokeObjectURL(url);}
   }
  }catch{setError('Report download failed. Review the current revision and try again.');}
  finally{exportLock.current=false;setExporting(false);}
 }
 function close(){
  if(exportLock.current)return;
  if(review.revision&&!window.confirm('Discard this local review? It cannot be restored.'))return;
  session.dispose();setEditor(null);onClose();
 }
 const status=summary.status==='approved'?'Locally accepted':summary.status==='ready'?'Ready for local decision':summary.status==='revalidation'?'Revalidation required':summary.status==='rejected'?'Locally rejected':summary.status==='in-review'?'In review':'Pending';
 return <main className="portable">
  <header className="pr-header"><div><span className="pr-kicker">SCOPEPROOF / PORTABLE REVIEW</span><h1>{issue.key}</h1><p>{preview?'Local preview · fictional issue':'Jira issue · access checked on entry'} · Revision {review.revision}/{PORTABLE_MAX_REVISIONS}</p></div><button type="button" disabled={exporting} onClick={close}>Discard and check access</button></header>
  <aside className="pr-notice"><strong>Local review only — not a Jira approval</strong><p>No Jira writes or app-owned review storage in this workspace. Sessions are temporary. Jira may retain them during navigation. Reload or explicitly discard to reset the review. Do not enter personal or confidential data. Evidence results are user-recorded, not independent tests. {preview?'No Jira access in preview.':'Permissions are checked on entry, not continuously.'}</p></aside>
  <section className="pr-metrics" aria-label="Review metrics">
   <article><span>Mandatory coverage</span><strong>{summary.covered}/{summary.mandatory}</strong><div className="pr-track"><div style={{width:(percent??0)+'%'}}/></div><small>{percent===null?'Not applicable':percent+'%'}</small></article>
   <article><span>Local decision</span><strong>{status}</strong><small>Explicit decision required</small></article>
   <article><span>Minimum operations</span><strong>{plan?.minimumActions??'N/A'}</strong><small>Includes required decision</small></article>
   <article><span>Retained evidence</span><strong>{plan?.retainedEvidence.length??'N/A'}</strong><small>Current evidence reused</small></article>
  </section>
  <section className="pr-panel"><h2>Revalidation plan</h2>{plan?<><p>Only affected mandatory requirements need new passing evidence. Current passing evidence is retained.</p><ul>{plan.actions.map((a,i)=><li key={i}>{a.type==='obtain-passing-evidence'?'Obtain passing evidence for '+a.requirementId+' v'+a.version:'Record explicit local acceptance'}</li>)}</ul>{!plan.actions.length&&<p>{planMessage}</p>}</>:<p>Review inspection required.</p>}</section>
  <div className="pr-tabs" role="group" aria-label="Review views">{(['requirements','evidence','history','reports'] as const).map(t=><button type="button" key={t} aria-pressed={tab===t} disabled={exporting} onClick={()=>{setTab(t);setEditor(null);setValue('');}}>{t}</button>)}</div>
  {error&&<p className="pr-error" role="alert">{error}</p>}
  {tab==='requirements'&&<section className="pr-panel"><div className="pr-row"><h2>Requirements</h2><button className="pr-primary" type="button" disabled={locked||review.requirements.length>=PORTABLE_MAX_REQUIREMENTS} onClick={()=>open('requirement')}>New requirement</button></div>
   {!summary.rows.length&&<p>Create your first requirement to start the review.</p>}
   {summary.rows.map(r=><article key={r.id} className="pr-item"><div><strong>{r.id} · v{r.version} · {r.title}</strong><p>{r.mandatory?'Mandatory':'Optional'} · {r.state}</p></div><div className="pr-actions"><button type="button" disabled={locked} onClick={()=>open('version',r.id)}>New version</button><button type="button" disabled={locked} onClick={()=>open('evidence',r.id)}>Record evidence</button></div></article>)}
  </section>}
  {tab==='evidence'&&<section className="pr-panel"><h2>Recorded evidence</h2>{!review.evidence.length&&<p>No recorded evidence.</p>}{review.evidence.map(e=><article key={e.id} className="pr-item"><div><strong>{e.id} · {e.title}</strong><p>{e.requirementId} v{e.version} · {e.result} · {summary.rows.find(r=>r.id===e.requirementId)?.latestEvidence?.id===e.id?'Current':'Historical'}</p></div></article>)}</section>}
  {tab==='history'&&<section className="pr-panel"><h2>Local session history</h2>{!review.events.length&&<p>No events yet.</p>}{[...review.events].reverse().map(e=><article key={e.id} className="pr-item"><div><strong>{e.description}</strong><p>{e.createdAt} · Local operation</p></div></article>)}</section>}
  <section className="pr-panel"><h2>Local decision</h2><p>Coverage alone never records acceptance. This decision is not attributed to a Jira user and does not change Jira workflow.</p><div className="pr-actions"><button type="button" disabled={locked} onClick={()=>open('reject')}>Record local rejection</button><button className="pr-primary" type="button" disabled={locked||!summary.mandatory||summary.blockers.length>0||summary.status==='approved'} onClick={()=>command('approve')}>Record local acceptance</button></div></section>
  {tab==='reports'&&<section className="pr-panel"><h2>Local review reports</h2><p>Export a detached snapshot of revision {review.revision}. PDF includes issue key, titles and dates; minimized JSON omits issue identity, actor markers and free text. Neither is an authenticated approval or proof of anonymity. Share only with authorized recipients.</p><div className="pr-actions"><button type="button" disabled={exporting||!plan||!!editor} onClick={()=>void exportReport('json')}>Export minimized JSON</button><button className="pr-primary" type="button" disabled={exporting||!plan||!!editor} onClick={()=>void exportReport('pdf')}>{exporting?'Preparing report...':'Export local PDF'}</button></div></section>}
  {editor&&<section className="pr-panel pr-editor" aria-label="Review editor"><form onSubmit={submit}><h2>{editor.mode==='requirement'?'New requirement':editor.mode==='version'?'Publish version':editor.mode==='evidence'?'Record evidence':'Local rejection'}</h2>{error&&<p className="pr-error" role="alert">{error}</p>}<p>Revision {editor.revision}{target?' · '+target.id+' v'+target.version:''}</p><label>{editor.mode==='reject'?'Reason':'Title'}<input autoFocus required maxLength={editor.mode==='reject'?500:180} minLength={editor.mode==='evidence'?3:5} value={value} onChange={e=>setValue(e.target.value)}/></label>
  {editor.mode==='requirement'&&<label className="pr-check"><input type="checkbox" checked={mandatory} onChange={e=>setMandatory(e.target.checked)}/>Mandatory</label>}
  {editor.mode==='evidence'&&<label>Recorded result<select value={result} onChange={e=>setResult(e.target.value==='failed'?'failed':'passed')}><option value="passed">Passed</option><option value="failed">Failed</option></select></label>}
  <div className="pr-actions"><button type="button" onClick={()=>{setEditor(null);setValue('');}}>Cancel</button><button className="pr-primary" type="submit" disabled={locked}>Apply local operation</button></div></form></section>}
 </main>;
}

export function PortableGate(
 { preview = false }: { preview?: boolean }
) {
 const [attempt, setAttempt] = useState(0);
 const [admission, setAdmission] = useState<Admission>({
  kind: 'checking'
 });
 const [contextChecking, setContextChecking] = useState(false);

 useEffect(() => {
  let active = true;

  if (preview) {
   setAdmission({
    kind: 'allowed',
    issue: {
     id: '42',
     key: 'PREVIEW-1',
     projectId: '3',
     projectKey: 'PREVIEW'
    }
   });
   return;
  }

  async function admit() {
   try {
    const { invoke, view } = await import('@forge/bridge');
    const issue = await requestContextBoundPortableIssue(
     (name: string, payload: Record<string, unknown>) =>
      invoke(name, payload),
     () => view.getContext()
    );
    if (active) {
     setAdmission(issue ? { kind: 'allowed', issue } : { kind: 'denied' });
    }
   } catch {
    if (active) setAdmission({ kind: 'denied' });
   }
  }

  void admit();
  return () => { active = false; };
 }, [attempt, preview]);

 useEffect(() => {
  if (preview || admission.kind !== 'allowed') return;
  const issue = admission.issue;
  let active = true;
  let generation = 0;

  async function verify() {
   if (!active || document.visibilityState !== 'visible') return;
   const current = ++generation;
   setContextChecking(true);
   let matches = false;
   try {
    const { view } = await import('@forge/bridge');
    matches = await portableHostMatches(() => view.getContext(), issue);
   } catch {
    matches = false;
   }
   if (!active || current !== generation) return;
   if (!matches) {
    setAdmission(previous => previous === admission ? { kind: 'denied' } : previous);
   }
   setContextChecking(false);
  }

  function checkVisibility() {
   if (document.visibilityState === 'visible') void verify();
  }

  window.addEventListener('focus', verify);
  window.addEventListener('pageshow', verify);
  document.addEventListener('visibilitychange', checkVisibility);
  return () => {
   active = false;
   window.removeEventListener('focus', verify);
   window.removeEventListener('pageshow', verify);
   document.removeEventListener('visibilitychange', checkVisibility);
  };
 }, [admission, preview]);

 function checkAgain() {
  setContextChecking(false);
  setAdmission({ kind: 'checking' });
  setAttempt(n => n + 1);
 }

 if (admission.kind === 'allowed') {
  return <>
   {contextChecking && <main className="portable"><p role="status">Checking issue context...</p></main>}
   <div hidden={contextChecking}>
    <fieldset disabled={contextChecking} style={{border:0,padding:0,margin:0,minWidth:0}}>
     <PortableWorkspace
      key={attempt + ':' + admission.issue.id}
      issue={admission.issue}
      preview={preview}
      onClose={checkAgain}
     />
    </fieldset>
   </div>
  </>;
 }

 return (
  <main className="portable">
   <h1>ScopeProof Portable</h1>
   {admission.kind === 'checking' ? (
    <p role="status">Checking access...</p>
   ) : (
    <>
     <p role="alert">Access or issue context unavailable. No active review session.</p>
     <button type="button" onClick={checkAgain}>Check access again</button>
    </>
   )}
  </main>
 );
}
