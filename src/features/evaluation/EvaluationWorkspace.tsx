import { useState } from 'react';
import type { FormEvent } from 'react';
import { createEvaluationSession, SESSION_MAX_REVISIONS } from '../../privacy/evaluation-session.js';
import { CATALOG_REQUIREMENTS, CATALOG_EVIDENCE, CATALOG_REJECTION_NOTES } from '../../privacy/catalog-candidate.js';
import { summarize } from '../../domain.js';
import { buildReviewIntelligence } from '../../shared/review-intelligence.js';
import { AppShell, PageHeader } from '../../shared/layout/AppShell';
import type { PageId } from '../../shared/config/navigation';
import type { EditorMode, ReviewData, ReviewSummary } from '../../shared/types/review';
import { RequirementsPage } from '../requirements/RequirementsPage';
import { EvidencePage } from '../evidence/EvidencePage';
import { HistoryPage } from '../history/HistoryPage';
import { buildEvaluationJson, downloadEvaluationPdf, EVALUATION_NOTICE } from './evaluation-report.js';
import './evaluation.css';

type Editor = { mode: EditorMode; target: string; revision: number };

/** A simulation, not a Jira authorization or persistence boundary. */
export function EvaluationWorkspace({ hosted = false }: { hosted?: boolean } = {}) {
  const [session, setSession] = useState(() => createEvaluationSession());
  const [review, setReview] = useState(() => session.read() as ReviewData);
  const [page, setPage] = useState<PageId>('Overview');
  const [editor, setEditor] = useState<Editor | null>(null);
  const [choice, setChoice] = useState('');
  const [mandatory, setMandatory] = useState(true);
  const [result, setResult] = useState('passed');
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);
  const summary: ReviewSummary = summarize(review);
  const intelligence = buildReviewIntelligence(review);
  const capped = review.revision >= SESSION_MAX_REVISIONS;
  const locked = capped || exporting || intelligence.kind !== 'available';
  const target = review.requirements.find(r => r.id === editor?.target);

  function reset() {
    if (exporting) return;
    const next = createEvaluationSession();
    const blank = next.read() as ReviewData;
    session.dispose();
    setSession(next); setReview(blank); setEditor(null); setError(''); setChoice(''); setResult('passed'); setMandatory(true); setPage('Overview');
  }
  function command(type: string, fields: Record<string, unknown> = {}, expectedRevision = review.revision) {
    if (locked) return false;
    try {
      const next = session.command({ type, expectedRevision, ...fields }) as ReviewData;
      setReview(next); setError(''); return true;
    } catch (e) { setError(e instanceof Error ? e.message : 'Evaluation operation failed.'); return false; }
  }
  function openEditor(mode: EditorMode, id = '') {
    if (locked) return;
    if ((mode === 'version' || mode === 'evidence') && !review.requirements.some(r => r.id === id)) return;
    setEditor({ mode, target: id, revision: review.revision });
    setChoice(''); setMandatory(true); setResult('passed'); setError('');
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editor || !choice || locked) return;
    if (editor.revision !== review.revision) { setError('CONFLICT: Reopen the editor.'); return; }
    const fields = editor.mode === 'requirement' ? { title: choice, mandatory }
      : editor.mode === 'version' ? { requirementId: editor.target, title: choice }
      : editor.mode === 'evidence' ? { requirementId: editor.target, title: choice, result, url: '' }
      : { note: choice };
    const type = { requirement: 'addRequirement', version: 'publishVersion', evidence: 'addEvidence', reject: 'reject' }[editor.mode];
    if (command(type, fields, editor.revision)) setEditor(null);
  }
  function exportJson() {
    if (exporting || intelligence.kind !== 'available') return;
    try {
      const data = buildEvaluationJson(session.read());
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
      try { const a = document.createElement('a'); a.href = url; a.download = `scopeproof-synthetic-DEMO-1-r${review.revision}.json`; a.click(); }
      finally { URL.revokeObjectURL(url); }
      setError('');
    } catch { setError('Synthetic JSON export failed.'); }
  }
  async function exportPdf() {
    if (exporting || intelligence.kind !== 'available') return;
    setExporting(true); setError('');
    try { await downloadEvaluationPdf(session.read()); }
    catch { setError('Synthetic PDF export failed.'); }
    finally { setExporting(false); }
  }
  const plan = intelligence.kind === 'available' ? intelligence.plan : null;
  const choices = editor?.mode === 'reject' ? CATALOG_REJECTION_NOTES : editor?.mode === 'evidence' ? CATALOG_EVIDENCE : CATALOG_REQUIREMENTS;
  return <AppShell active={page} onNavigate={p => { setPage(p); setEditor(null); }} projectKey="DEMO" preview={false}>
    <PageHeader active={page} projectKey="DEMO" actions={<button type="button" disabled={exporting} onClick={reset}>Reset synthetic session</button>}/>
    <div className="sp-evaluation-banner" role="note"><strong>{EVALUATION_NOTICE}</strong><p>{hosted ? 'Jira-hosted synthetic evaluation. Jira issue metadata and permissions were checked for entry only. DEMO-1 is fictional, not linked to that issue. No Jira issue is modified.' : 'Local evaluation preview. DEMO-1 is fictional. No Jira issue is accessed or modified.'} State is held in this view only; reset or reload starts a new session. Downloads remain on your device.</p></div>
    {error && <p role="alert" className="error">{error}</p>}
    <p>DEMO-1 · Revision {review.revision}/{SESSION_MAX_REVISIONS} · <strong>{summary.status}</strong> (simulated)</p>
    {capped && <p role="status">Session limit reached. Export the synthetic result or reset.</p>}
    {(page === 'Overview' || page === 'Reviews') && <section className="panel">
      <h2>Synthetic review</h2><p>Mandatory coverage: {summary.mandatory ? `${summary.covered}/${summary.mandatory}` : 'N/A'}</p>
      <p>Minimum operations: {plan?.minimumActions ?? 'N/A'} · Retained evidence: {plan?.retainedEvidence.length ?? 'N/A'}</p>
      <ul>{plan?.actions.map((a, i) => <li key={i}>{a.type === 'obtain-passing-evidence' ? `Obtain passing synthetic evidence for ${a.requirementId} v${a.version}` : 'Record explicit simulated approval'}</li>)}</ul>
      <button type="button" className="primary" onClick={() => setPage('Requirements')}>Manage requirements</button>
    </section>}
    {page === 'Requirements' && <><button type="button" className="primary" disabled={locked} onClick={() => openEditor('requirement')}>New requirement</button><RequirementsPage review={review} summary={summary} intelligence={intelligence} openEditor={openEditor}/></>}
    {page === 'Evidence' && <EvidencePage review={review} summary={summary} intelligence={intelligence} openEditor={openEditor}/>}
    {page === 'History' && <HistoryPage key={`session-${review.revision}`} review={review}/>}
    {page === 'Reports' && <section className="panel"><h2>Synthetic evaluation reports</h2><p>Recorded simulation results only. No independent test execution or real delivery approval.</p><div className="inline-actions"><button type="button" disabled={exporting || !plan} onClick={exportJson}>Export synthetic JSON</button><button type="button" disabled={exporting || !plan} onClick={() => void exportPdf()}>{exporting ? 'Preparing PDF...' : 'Export synthetic PDF'}</button></div></section>}
    {page === 'Settings' && <section className="panel"><h2>Evaluation limits</h2><p>Closed catalog, no free text or evidence links, no account attribution, no persistent review storage, maximum {SESSION_MAX_REVISIONS} operations. A separate session does not share state.</p></section>}
    {['Overview', 'Reviews', 'Requirements'].includes(page) && <section className="panel"><h2>Simulated decision</h2><p>Passing evidence does not automatically approve a review.</p><div className="inline-actions"><button type="button" disabled={locked} onClick={() => openEditor('reject')}>Simulate rejection</button><button type="button" className="primary" disabled={locked || !summary.mandatory || summary.blockers.length > 0 || summary.status === 'approved'} onClick={() => command('approve', { note: 'Current evidence reviewed' })}>Simulate approval</button></div></section>}
    {editor && <div className="overlay" role="presentation"><form className="modal sp-evaluation-editor" role="dialog" aria-modal="true" aria-label="Synthetic evaluation editor" onSubmit={submit}>
      <h2>{editor.mode === 'requirement' ? 'New requirement' : editor.mode === 'version' ? 'New version' : editor.mode === 'evidence' ? 'Record synthetic evidence' : 'Simulate rejection'}</h2>
      <p>Revision {editor.revision}{target ? ` · ${target.id} v${target.version} · ${target.title}` : ''}</p>
      <label className="field">Catalog item<select autoFocus required value={choice} onChange={e => setChoice(e.target.value)}><option value="">Select a catalog item</option>{choices.filter(item => editor.mode !== 'version' || item !== target?.title).map(item => <option key={item} value={item}>{item}</option>)}</select></label>
      {editor.mode === 'requirement' && <label><input type="checkbox" checked={mandatory} onChange={e => setMandatory(e.target.checked)}/> Mandatory</label>}
      {editor.mode === 'evidence' && <label className="field">Simulated result<select value={result} onChange={e => setResult(e.target.value)}><option value="passed">Passed</option><option value="failed">Failed</option></select></label>}
      <div className="inline-actions"><button type="button" onClick={() => setEditor(null)}>Cancel</button><button type="submit" className="primary" disabled={locked || !choice}>Apply synthetic operation</button></div>
    </form></div>}
  </AppShell>;
}
