import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, AlertTriangle, CheckCircle2, ArrowRight, X, Download, Save, Inbox } from 'lucide-react';
import { applyCommand, exampleReview } from '../domain.js';
import { applyCatalogCommand, assertCatalogReview, createCatalogReview, CATALOG_REQUIREMENTS, CATALOG_EVIDENCE, CATALOG_REJECTION_NOTES } from '../privacy/catalog-candidate.js';
import { readReviewForUse } from '../review-read.js';
import { captureEditorContext, editorContextMatches } from './editor-context.mjs';
import { AppShell, PageHeader } from '../shared/layout/AppShell';
import type { PageId } from '../shared/config/navigation';
import { OverviewPage } from '../features/overview/OverviewPage';
import { ReviewsPage } from '../features/reviews/ReviewsPage';
import { buildReviewIntelligence } from '../shared/review-intelligence.js';
import { reviewDecisionPresentation } from '../features/reviews/reviews-intelligence.js';
import { LocalReviewsPage } from '../features/reviews/LocalReviewsPage';
import { RequirementsPage } from '../features/requirements/RequirementsPage';
import { EvidencePage } from '../features/evidence/EvidencePage';
import { HistoryPage } from '../features/history/HistoryPage';
import { ReportsPage } from '../features/reports/ReportsPage';
import { buildReportDiagnostic, buildJsonReport, canPublishReport } from '../features/reports/report-intelligence.js';
import { SettingsPage } from '../features/settings/SettingsPage';
import { useActorNames } from '../shared/actors/useActorNames';
import { clearLegacySelections } from './review-selection.mjs';

// The local preview is explicitly sample data; the installed Forge app talks to Jira + Forge KVS.
const preview = import.meta.env.DEV;
const previewKey = (username?: string, catalog = false) => catalog ? 'scopeproof-catalog-preview:v1' : `scopeproof-preview:${username ?? 'anonymous'}`;
const catalogSeed = () => createCatalogReview({id:'142',key:'ACO-142',projectId:'1',projectKey:'ACO'});
function catalogValid(value: any, localOnly=true) { try { return assertCatalogReview(value) === true && (!localOnly || value.issueId==='142' && value.issueKey==='ACO-142' && value.projectId==='1' && value.projectKey==='ACO'); } catch { return false; } }
const projectDemo = (username?: string, catalog = false)=> {
  if(catalog){
    try { const raw=localStorage.getItem(previewKey(username,true));return raw===null?catalogSeed():(JSON.parse(raw) ?? {}); }
    catch { return {}; } // Invalid catalog storage is held, not overwritten.
  }
  try { const raw = localStorage.getItem(previewKey(username)); return raw ? JSON.parse(raw) : exampleReview(); }
  catch { return exampleReview(); }
};
export function App({ localUsername, csrfToken, onLogout, loggingOut, sessionError, catalogPreview }: {
  localUsername?: string;
  csrfToken?: string;
  onLogout?: () => void;
  loggingOut?: boolean;
  sessionError?: string;
  catalogPreview?: boolean;
} = {}){
  // Explicit development-only harness opt-in; no production activation.
  const [hostedCatalog,setHostedCatalog]=useState(false);
  const [evaluationState,setEvaluationState]=useState<'inactive'|'pending'|'active'|'held'|'closing'|'closed'>('inactive');
  const [evaluationAdmin,setEvaluationAdmin]=useState(false);
  const [evaluationConsent,setEvaluationConsent]=useState(false);
  const [evaluationCloseAllowed,setEvaluationCloseAllowed]=useState(false);
  const [evaluationCloseConfirm,setEvaluationCloseConfirm]=useState(false);
  const [catalogWritesEnabled,setCatalogWritesEnabled]=useState(false);
  const catalog = preview ? catalogPreview === true : hostedCatalog;
  const [active,setActive]=useState<PageId>('Overview');
  const sessionReviews = !catalog && Boolean(localUsername && csrfToken) && active === 'Reviews';
  const issueInputRef = useRef<HTMLInputElement>(null);
  const loadingReviewRef = useRef(false);
  const [initializing,setInitializing] = useState(!preview);
  const [issueKey,setIssueKey]=useState(preview?'ACO-142':'');
  const [inputKey,setInputKey]=useState(preview?'ACO-142':'');
  const [projectKey,setProjectKey]=useState(preview?'ACO':'');
  const [rawReview,setReview]=useState<any>(preview?projectDemo(localUsername,catalog):null);
  const [list,setList]=useState<any[]>([]);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [busy,setBusy]=useState(false);
  const [modal,setModal]=useState<'requirement'|'version'|'evidence'|'reject'|null>(null);
  const [target,setTarget]=useState('');
  const [editorRevision,setEditorRevision]=useState<number|null>(null);
  const [editorContext,setEditorContext]=useState<ReturnType<typeof captureEditorContext>>(null);
  const [title,setTitle]=useState('');
  const [link,setLink]=useState('');
  const [result,setResult]=useState('passed');
  const [note,setNote]=useState('');
  const [mandatory,setMandatory]=useState(true);
  // Never give uninspected records to render helpers, actor lookup or commands.
  const read = useMemo(() => rawReview === null ? null : catalog && !catalogValid(rawReview,preview) ? {ok:false,summary:null} : readReviewForUse(rawReview), [rawReview,catalog]);
  const review = read?.ok ? rawReview : null;
  const summary:any = read?.summary ?? null;
  const intelligence = useMemo(() => review && !sessionReviews ? buildReviewIntelligence(review) : null, [review,sessionReviews]);
  const reportDiagnostic = useMemo(() => active === 'Reports' && intelligence ? buildReportDiagnostic(intelligence) : null, [active,intelligence]);
  const reportPublishable = Boolean(review && summary && reportDiagnostic && canPublishReport(review, summary, reportDiagnostic));
  const decisionPresentation = intelligence ? reviewDecisionPresentation(intelligence) : null;
  const decisionInspectionRequired = decisionPresentation?.decisionBlocked === true;
  const actorNames = useActorNames(review, !preview && !catalog);

  useEffect(()=>{ if (preview) return;
    clearLegacySelections(() => window.sessionStorage);
    (async()=>{try { const {view,invoke}=await import('@forge/bridge');const c:any=await view.getContext();
      const issue=c?.extension?.issue?.key; const project=c?.extension?.project?.key;
      if(project)setProjectKey(project);
      if(issue)setInputKey(issue);
      const status:any=await invoke('getEvaluationStatus',{});
      if(!status||!['inactive','pending','active','held','closing','closed'].includes(status.state))throw new Error('Evaluation status unavailable. Reload before proceeding.');
      setEvaluationState(status.state);setEvaluationAdmin(status.canStart===true);setEvaluationCloseAllowed(status.canClose===true);
      if(status.state!=='inactive'&&status.state!=='active')return;
      if(issue) { await fetchReview(issue); }
    }catch(e:any){setError(e?.message ?? 'Could not load Jira context');}
    finally {setInitializing(false);}})();
  },[]);
  useEffect(()=>{if(preview && review)localStorage.setItem(previewKey(localUsername,catalog),JSON.stringify(review));},[review,localUsername,catalog]);
  // Keep local preview tabs in sync. Storage events fire in other tabs, not the writer.
  useEffect(() => {
    if (!preview) return;
    const key = previewKey(localUsername,catalog);
    const onStorage = (event: StorageEvent) => {
      if (event.key !== key) return;
      try {
        const incoming = event.newValue ? JSON.parse(event.newValue) : catalog ? catalogSeed() : exampleReview();
        if(catalog && (!catalogValid(incoming)||incoming.issueKey!=='ACO-142'||incoming.issueId!=='142'||incoming.projectId!=='1'||incoming.projectKey!=='ACO')) {setReview({});setError('REVIEW_INSPECTION_REQUIRED');return;}
        if (incoming && Number.isInteger(incoming.revision)) {
          setReview((current: any) => !current || incoming.revision > current.revision ? incoming : current);
        }
      } catch { if(catalog)setReview({});setError('Preview data changed in another tab but could not be read. Reload this page.'); }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [localUsername,catalog]);
  useEffect(()=>{ if(preview){setList(review?[{issueKey:review.issueKey,summary:review.summary,status:summary.status,covered:summary.covered,mandatory:summary.mandatory}]:[]);return;}
    if(!projectKey||(evaluationState!=='inactive'&&evaluationState!=='active')){setList([]);return;}
    let cancelled=false;
    (async()=>{try{const {invoke}=await import('@forge/bridge');const rows:any=await invoke('listReviews',{projectKey});if(!cancelled)setList(rows??[]);}catch{if(!cancelled)setList([]);}})();
    return ()=>{cancelled=true;};
  },[projectKey,review,evaluationState]);

  async function activateEvaluation(){
    if(preview||busy||evaluationState!=='pending'||!evaluationAdmin||!evaluationConsent)return;
    setBusy(true);setError('');
    try{
      const {invoke}=await import('@forge/bridge');const response:any=await invoke('startEvaluation',{syntheticOnly:true});
      if(response?.enabled!==true)throw new Error('Evaluation activation could not be confirmed.');
      setEvaluationState('active');setEvaluationConsent(false);setEvaluationCloseAllowed(true);
      if(inputKey)await fetchReview(inputKey);
      else setNotice('Evaluation enabled. Open a synthetic Jira issue.');
    }catch(e:any){setError(e?.message??'Activation held. Contact the administrator.');}
    finally{setBusy(false);}
  }

  async function closeEvaluation(){
    if(preview||busy||!evaluationCloseAllowed||!evaluationCloseConfirm||!['active','closing'].includes(evaluationState))return;
    setBusy(true);setError('');setNotice('');setReview(null);setList([]);setModal(null);setEvaluationState('closing');setEvaluationCloseConfirm(false);
    try{
      const {invoke}=await import('@forge/bridge');const response:any=await invoke('closeEvaluation',{confirm:'CLOSE_AND_DELETE_EVALUATION'});
      if(!response||!['closing','closed'].includes(response.state))throw new Error('Closure could not be confirmed. Reload to verify.');
      setEvaluationState(response.state);setNotice(response.state==='closed'?'Evaluation closed. Registered evaluation reviews removed from active app storage.':'Evaluation closed to writes. Confirm to continue cleanup.');
    }catch(e:any){setEvaluationState('held');setError(e?.message??'Closure unconfirmed. Reload to verify before retrying.');}
    finally{setBusy(false);}
  }

  async function fetchReview(key:string){
    const clean=key.trim().toUpperCase(); if(!clean){setError('Enter a Jira issue key first.');return;}
    if(loadingReviewRef.current) return;
    loadingReviewRef.current = true;
    setError('');setNotice('');setModal(null);setBusy(true);
    try{ if(preview){
        if(catalog && clean!=='ACO-142') throw new Error('Catalog preview supports only the synthetic issue ACO-142.');
        const loaded = projectDemo(localUsername,catalog);setIssueKey(clean);setReview(loaded);
        if(catalog && !catalogValid(loaded)) throw new Error('REVIEW_INSPECTION_REQUIRED');
        if (!readReviewForUse(loaded).ok) {setError('REVIEW_INSPECTION_REQUIRED');return;}
      }
      else {
        const {invoke}=await import('@forge/bridge');
        // Always load through the acting-user Jira resolver.
        const data:any=await invoke('getReview',{issueKey:clean});
        const loaded=data?.review;
        if(!loaded || typeof loaded.issueKey !== 'string') throw new Error('Invalid review response');
        const catalogResponse=data?.catalogMode==='staging-qa'||data?.catalogMode==='evaluation';
        if(!readReviewForUse(loaded).ok || (catalogResponse&&!catalogValid(loaded,false))) throw new Error('REVIEW_INSPECTION_REQUIRED');
        setHostedCatalog(catalogResponse);setCatalogWritesEnabled(catalogResponse&&data.catalogWritesEnabled===true);
        setIssueKey(loaded.issueKey);setInputKey(loaded.issueKey);setReview(loaded);
      }
      setNotice('Review loaded.');
    }catch(e:any){
      // A failed lookup must not leave an old review available for decisions or exports.
      setReview(null);
      setError(e?.message??'Issue not accessible');
    }finally{loadingReviewRef.current=false;setBusy(false);}
  }
  async function change(type:string,props:Record<string,any>={}){
    if(!review)return false;
    if(!preview&&hostedCatalog&&!catalogWritesEnabled){setError('CATALOG_QA_WRITES_CLOSED');return false;}
    if (!readReviewForUse(review).ok) {setError('REVIEW_INSPECTION_REQUIRED');return false;}
    if ((type === 'approve' || type === 'reject') && buildReviewIntelligence(review).kind === 'unavailable') {
      setError('Inspect inconsistent records before recording another decision.'); return false;
    }
    setBusy(true);setError('');setNotice('');
    try {const command={type,expectedRevision:review.revision,...props};let updated:any;
      if(preview) {
        const stored = projectDemo(localUsername,catalog);
        if(catalog && !catalogValid(stored)){setReview(stored);throw new Error('REVIEW_INSPECTION_REQUIRED');}
        if (!readReviewForUse(stored).ok) {setReview(stored);throw new Error('REVIEW_INSPECTION_REQUIRED');}
        if (stored.revision !== review.revision) {
          setReview(stored);
          throw new Error('CONFLICT: Another tab updated this review. Your view has been refreshed; review changes before saving again.');
        }
        if(catalog) updated=applyCatalogCommand(review,command);
        else updated=applyCommand(review,command,'local-preview');
      }
      else {const {invoke}=await import('@forge/bridge');const response:any=await invoke('command',{issueKey:review.issueKey,command});updated=response.review;if(hostedCatalog&&((response.catalogMode!=='staging-qa'&&response.catalogMode!=='evaluation')||!catalogValid(updated,false)))throw new Error('REVIEW_INSPECTION_REQUIRED');}
      setReview(updated);
      if (!readReviewForUse(updated).ok) throw new Error('REVIEW_INSPECTION_REQUIRED');
      setNotice('Saved successfully.');return true;
    }catch(e:any){setError(e?.message??'Unable to save. Please reload.');return false;}
    finally{setBusy(false);}
  }
  function open(mode:'requirement'|'version'|'evidence'|'reject',id=''){
    if (!review || decisionInspectionRequired) {setError('REVIEW_INSPECTION_REQUIRED');return;}
    if(busy)return;
    if(!preview&&hostedCatalog&&!catalogWritesEnabled){setError('CATALOG_QA_WRITES_CLOSED');return;}
    const context=captureEditorContext(review,mode,id);
    if(!context){setError('Select a valid requirement before opening this form.');return;}
    setEditorContext(context);
    setModal(mode);setEditorRevision(review?.revision ?? null);setTarget(id);setTitle('');setLink('');setNote('');setResult('passed');setMandatory(true);setError('');
  }
  async function submit(e:React.FormEvent){e.preventDefault();if(!review || busy)return;
    if (editorRevision !== review.revision || !editorContext || editorContext.mode !== modal || !editorContextMatches(review,editorContext) || (editorContext.target?.id ?? '') !== target) {
      setError('CONFLICT: This form was opened before another tab changed the review, or its target no longer matches. Close it and reopen to verify the latest data.');
      return;
    }
    let ok=false;
    if(modal==='requirement')ok=await change('addRequirement',{title,mandatory});
    if(modal==='version')ok=await change('publishVersion',{requirementId:target,title});
    if(modal==='evidence')ok=await change('addEvidence',{requirementId:target,title,url:link,result});
    if(modal==='reject')ok=await change('reject',{note});
    if(ok)setModal(null);
  }
  function exportReport(){
    if(!review || !reportDiagnostic || !reportPublishable || busy)return;
    try {
      const data=buildJsonReport(review, summary, reportDiagnostic, new Date().toISOString(), 'minimized');
      const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
      try { const a=document.createElement('a');a.href=url;a.download=`scopeproof-minimized-r${review.revision}.json`;a.click(); }
      finally { URL.revokeObjectURL(url); }
    } catch { setError('JSON report could not be exported. Inspect the loaded review and try again.'); }
  }
  return <>
    <AppShell active={active} onNavigate={setActive} projectKey={projectKey} preview={preview}
      sessionUser={localUsername} onLogout={onLogout} loggingOut={loggingOut} sessionError={sessionError}>
      <PageHeader active={active} projectKey={projectKey} actions={<>{review && active==='Requirements'&&<button className="primary" disabled={busy || decisionInspectionRequired} onClick={()=>open('requirement')}><Plus size={17}/> New requirement</button>}{review && active==='Reports'&&<button className="primary" disabled={busy || !reportPublishable} onClick={exportReport}><Download size={17}/> Export JSON (minimized)</button>}</>} />
      {!sessionReviews && preview && <div className="preview-banner">{catalog?'Catalog preview · synthetic data only. Jira authorization and Forge persistence are not active.':'Local preview · sample data only. Jira access and Forge persistence become active after deployment.'}</div>}
      {!preview&&evaluationState==='active'&&<div className="preview-banner">Persistent structured evaluation · synthetic Jira issues only · up to 20 reviews per installation. Operation history is not named user attribution. Do not enter personal or confidential data.</div>}
      {!preview&&hostedCatalog&&evaluationState==='inactive'&&<div className="preview-banner">Catalog staging QA · one synthetic Jira issue only. {catalogWritesEnabled?'Server-gated writes; not a public release.':'Writes closed; read-only.'}</div>}
      {!preview&&evaluationState==='pending'&&<div className="panel"><h2>Enable structured evaluation</h2><p>This evaluation stores issue and project references, structured review history and timestamps in Forge. It does not store named actors or allow free-text evidence. Use a synthetic test project; do not use personal or confidential data.</p>
        {evaluationAdmin?<><label className="check"><input type="checkbox" checked={evaluationConsent} onChange={e=>setEvaluationConsent(e.target.checked)}/>I administer this Jira site and will use synthetic test content only.</label><button className="primary" disabled={busy||!evaluationConsent} onClick={activateEvaluation}>Enable evaluation</button></>:<p>A Jira administrator must enable this evaluation first.</p>}
      </div>}
      {!preview&&(evaluationState==='active'||evaluationState==='closing')&&evaluationCloseAllowed&&<div className="panel"><h2>End evaluation</h2><p>Irreversibly close this installation's structured evaluation and delete its registered review records. This does not delete Jira issues, legacy reviews, downloaded reports or platform backups. Do not proceed if a retention obligation or hold applies.</p><label className="check"><input type="checkbox" checked={evaluationCloseConfirm} onChange={e=>setEvaluationCloseConfirm(e.target.checked)}/>I am authorized to delete these evaluation records and no retention hold applies.</label><button disabled={busy||!evaluationCloseConfirm} onClick={closeEvaluation}>{evaluationState==='closing'?'Continue cleanup':'Close and delete evaluation'}</button></div>}
      {!preview&&evaluationState==='closing'&&<div role="status" className="preview-banner">Evaluation is closed to new reviews. Cleanup is not yet confirmed complete.</div>}
      {!preview&&evaluationState==='closed'&&<div role="status" className="preview-banner">Evaluation closed. Registered review records removed from active app storage. Reopening is not supported.</div>}
      {!preview&&evaluationState==='held'&&<div className="panel" role="alert"><h2>Evaluation not available</h2><p>Installation or stored-state verification is incomplete. Reload after installation finishes or contact support. No review writes are enabled.</p></div>}
      {error&&<div role="alert" className="error"><AlertTriangle size={17}/>{error}<button onClick={()=>setError('')} aria-label="Dismiss error"><X size={15}/></button></div>}
      {notice&&<div role="status" className="notice"><CheckCircle2 size={17}/>{notice}<button onClick={()=>setNotice('')} aria-label="Dismiss notification"><X size={15}/></button></div>}
      {!sessionReviews && <div className="lookup"><label htmlFor="issue-input">Jira issue</label><input id="issue-input" ref={issueInputRef} disabled={initializing} value={inputKey} onChange={e=>setInputKey(e.target.value.toUpperCase())} placeholder="e.g. ACO-142"/><button onClick={()=>fetchReview(inputKey)} disabled={busy || initializing || (evaluationState!=='inactive' && evaluationState!=='active')}>Open review <ArrowRight size={16}/></button>{review&&<span className="lookup-current">{review.issueKey} · {review.summary}</span>}</div>}
      {sessionReviews ? <LocalReviewsPage csrfToken={csrfToken!}/> : read && !read.ok ? <div className="panel" role="alert"><h2>Inspection required</h2><p>This review contains inconsistent records. Coverage, decisions and exports are unavailable. Open another review or contact an administrator.</p></div> : !review ? <div className="empty"><Inbox size={40}/><h2>Open a Jira issue to begin</h2><p>Use an issue you can access in this Jira project.</p></div> : <>
        {active === 'Overview' && <OverviewPage review={review} summary={summary} list={list} onNavigate={setActive} onSelectIssue={fetchReview}
          onNewReview={() => { issueInputRef.current?.focus(); issueInputRef.current?.select(); }}
          onAddEvidence={(id) => open('evidence', id)} actorNames={actorNames} />}
        {active === 'Reviews' && <ReviewsPage review={review} summary={summary} list={list} onNavigate={setActive} onSelectIssue={fetchReview} intelligence={intelligence!}
          onNewReview={() => { issueInputRef.current?.focus(); issueInputRef.current?.select(); }} actorNames={actorNames} />}
        {active === 'Requirements' && <RequirementsPage summary={summary} review={review} openEditor={open} intelligence={intelligence!}/>}
        {active === 'Evidence' && <EvidencePage review={review} summary={summary} openEditor={open} actorNames={actorNames} intelligence={intelligence!}/>}
        {active === 'History' && <HistoryPage review={review} actorNames={actorNames}/>}
        {active === 'Reports' && <ReportsPage review={review} summary={summary} reportDiagnostic={reportDiagnostic!}/>}
        {active === 'Settings' && <SettingsPage preview={preview} catalog={catalog} evaluation={evaluationState==='active'}/>}
        {['Overview','Reviews','Requirements'].includes(active) && <div className="panel approval">
          <div><h2>Review decision</h2><p>{decisionPresentation ? decisionPresentation.message : summary.mandatory === 0 ? 'Add at least one mandatory requirement before approval.' : summary.status === 'revalidation' ? 'A previous approval requires revalidation.' : summary.blockers.length ? `${summary.blockers.length} mandatory requirements still need valid evidence.` : summary.status === 'approved' ? 'This review is approved for the current evidence snapshot.' : 'All mandatory requirements have current passing evidence. An explicit approval is still required.'}</p></div>
          <div className="inline-actions"><button type="button" disabled={busy || decisionInspectionRequired} onClick={() => open('reject')}>Reject with reason</button>
            <button type="button" className="primary" disabled={busy || summary.mandatory === 0 || summary.blockers.length > 0 || summary.status === 'approved' || decisionInspectionRequired} onClick={() => change('approve',{note:catalog?'Current evidence reviewed':'Verified current evidence'})}><CheckCircle2 size={16}/> Approve review</button>
          </div>
        </div>}
      </>}
    </AppShell>
    {modal&&review&&<div className="overlay" role="presentation"><form className="modal" onSubmit={submit} aria-label="Scopeproof editor"><div className="modal-head"><h2>{modal==='requirement'?'Add requirement':modal==='version'?'Publish new version':modal==='evidence'?'Add evidence':'Reject review'}</h2><button type="button" className="icon-btn" aria-label="Close" onClick={()=>setModal(null)}><X size={20}/></button></div>
      {editorContext && <div className="panel" style={{padding:12,marginBottom:12,overflowWrap:'anywhere'}}><p className="muted">Issue: {editorContext.issueKey} · Revision {editorContext.revision}</p>{editorContext.target && <><strong>Target: {editorContext.target.id} v{editorContext.target.version}</strong><p>{editorContext.target.title}</p></>}</div>}
      {modal!=='reject'&&<label className="field">{modal==='evidence'?'Evidence title':'Requirement description'}{catalog?<select aria-label={modal==='evidence'?'Evidence title':'Requirement description'} autoFocus required value={title} onChange={e=>setTitle(e.target.value)}><option value="">Select a catalog item</option>{(modal==='evidence'?CATALOG_EVIDENCE:CATALOG_REQUIREMENTS).filter(item=>modal!=='version'||item!==editorContext?.target?.title).map(item=><option key={item} value={item}>{item}</option>)}</select>:<input autoFocus required minLength={modal==='evidence'?3:5} maxLength={180} value={title} onChange={e=>setTitle(e.target.value)} placeholder={modal==='version'?'Describe the new requirement...':'Enter a clear, verifiable description'}/>}</label>}
      {modal==='requirement'&&<label className="check"><input type="checkbox" checked={mandatory} onChange={e=>setMandatory(e.target.checked)}/>Mandatory requirement</label>}
      {modal==='evidence'&&<><label className="field">Test result<select value={result} onChange={e=>setResult(e.target.value)}><option value="passed">Passed</option><option value="failed">Failed</option></select></label>{!catalog&&<label className="field">Evidence HTTPS URL (optional)<input type="url" value={link} onChange={e=>setLink(e.target.value)} placeholder="https://..."/></label>}</>}
      {modal==='reject'&&<label className="field">Rejection reason{catalog?<select aria-label="Rejection reason" autoFocus required value={note} onChange={e=>setNote(e.target.value)}><option value="">Select a rejection reason</option>{CATALOG_REJECTION_NOTES.map(item=><option key={item} value={item}>{item}</option>)}</select>:<textarea autoFocus required minLength={5} maxLength={500} value={note} onChange={e=>setNote(e.target.value)} />}</label>}
      {catalog&&<p className="muted">Structured entries only. No user identity, custom notes or evidence URLs are recorded in this catalog candidate.</p>}
      {modal==='version'&&<div className="warning"><AlertTriangle size={18}/> Publishing a new version can require revalidation of an existing approval.</div>}
      {error&&<div className="error">{error}</div>}
      <div className="footer-actions"><button type="button" onClick={()=>setModal(null)}>Cancel</button><button type="submit" className="primary" disabled={busy}><Save size={16}/> Save</button></div>
    </form></div>}
  </>;
}
