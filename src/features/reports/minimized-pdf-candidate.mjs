// D3.5D.3B: offline candidate, not wired to UI or live exports.
// Render ONLY from the existing provenance-checked minimized JSON projection.
// No raw issue metadata, titles, notes, URL, actor, timestamp of decisions,
// operation identifiers, or dynamic labels copied from a review.
import {buildJsonReport} from './report-intelligence.js';

const invalid=()=>{throw Error('MINIMIZED_PDF_INSPECTION_REQUIRED');};
const number=n=>Number.isSafeInteger(n)&&n>=0?String(n):invalid();
const ref=(s,prefix)=>typeof s==='string'&&new RegExp('^'+prefix+'[1-9][0-9]*$').test(s)?s:invalid();
const choice=(s,allowed)=>allowed.includes(s)?s:invalid();
const status=s=>choice(s,['approved','revalidation','ready','in-review','pending','rejected']);
const count=n=>n===null?'N/A':number(n);
const line=text=>({text,margin:[0,2,0,3]});
const heading=text=>({text,bold:true,fontSize:13,margin:[0,10,0,4]});
const requirement=s=>ref(s,'R'),evidence=s=>ref(s,'E');
const nullable=(s,f)=>s===null?'None':f(s);
const snapshot=s=>s.map(r=>line(requirement(r.requirementRef)+' v'+number(r.version)+' | '+evidence(r.evidenceRef)));

export function buildMinimizedPdfDefinition(review,summary,generatedAt,diagnostic){
 const p=buildJsonReport(review,summary,diagnostic,generatedAt,'minimized');
 const revision=number(p.review.revision),c=p.coverage,plan=p.reportIntelligence.diagnostic.plan,comparison=p.reportIntelligence.comparison;
 const content=[{text:'ScopeProof',fontSize:24,bold:true},heading('MINIMIZED VERIFICATION REPORT'),
 line('Revision '+revision),line('Status: '+status(c.status)),
 line('Mandatory coverage: '+number(c.covered)+'/'+number(c.mandatory)),
 line('Recorded evidence, not independently verified. Coverage is not approval.'),
 heading('01 / Requirements')];
 for(const r of c.rows)content.push(line(requirement(r.ref)+' v'+number(r.version)+' | '+(r.mandatory?'Mandatory':'Optional')+' | '+choice(r.state,['satisfied','failed','stale','missing'])+' | Latest evidence: '+nullable(r.latestEvidenceRef,evidence)));
 for(const r of p.review.requirements)content.push(line(requirement(r.ref)+' recorded versions: '+r.recordedVersions.map(number).join(', ')));
 content.push(heading('02 / Evidence'));
 for(const e of p.review.evidence)content.push(line(evidence(e.ref)+' | '+requirement(e.requirementRef)+' v'+number(e.version)+' | '+choice(e.result,['passed','failed'])+' | '+choice(e.applicability,['current','outdated','superseded'])));
 content.push(heading('03 / Recorded decisions'));
 for(const d of p.review.decisions)content.push(line(choice(d.type,['approved','rejected'])),...snapshot(d.snapshot));
 content.push(heading('04 / Recovery'),
 line('Minimum operations: '+count(plan.minimumActions)),
 line('Disposition: '+choice(plan.disposition,['no-action','revalidate','initial-approval','human-review','define-mandatory-scope','inspect-records'])));
 for(const a of plan.actions){
  if(a.type==='obtain-passing-evidence')content.push(line('Obtain current passing evidence for '+requirement(a.requirementRef)+' v'+number(a.version)));
  else if(a.type==='request-explicit-approval')content.push(line('Request explicit approval'));
  else invalid();
 }
 content.push(line('Retained evidence: '+number(plan.retainedEvidence.length)));
 for(const e of plan.retainedEvidence)content.push(line(requirement(e.requirementRef)+' v'+number(e.version)+' | '+evidence(e.evidenceRef)));
 if(comparison)content.push(line('Full revalidation: '+number(comparison.fullOperations)+' | Minimal recovery: '+number(comparison.minimalOperations)+' | Avoided operations: '+number(comparison.avoidedOperations)),
 line('Theoretical equal-unit-cost comparison; not measured savings.'));
 content.push(heading('05 / Limitations'),line('Report-local references; no original text or identity. History event count: '+number(p.review.history.length)+'.'),
 line('This is not anonymization or independent verification. Exported copies remain outside app control.'));
 return {pageSize:'A4',pageMargins:[44,44,44,52],info:{title:'ScopeProof minimized verification report',author:'ScopeProof'},
 defaultStyle:{font:'Roboto',fontSize:10},footer:(page,total)=>({text:'ScopeProof | '+number(page)+' / '+number(total),alignment:'center'}),content};
}
