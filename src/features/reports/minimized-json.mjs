// Export-only projection. No raw review, names, actor identifiers, text or URLs.
// References are report-local positions, not stable identifiers across reports.
import { readReviewForUse } from '../../review-read.js';
import { historyRows, eventDetail } from '../history/history-model.mjs';
import { buildEvidenceRows } from '../evidence/evidence-model.mjs';

// Caller must first verify exact live report provenance via canPublishReport.
export function projectMinimizedJson(review, summary, report, generatedAt) {
  if (!readReviewForUse(review).ok) throw Error('REPORT_INSPECTION_REQUIRED');
  if (typeof generatedAt !== 'string' || !Number.isFinite(Date.parse(generatedAt)) ||
      new Date(generatedAt).toISOString() !== generatedAt) throw Error('REPORT_INVALID_GENERATED_AT');
  const rq = new Map(review.requirements.map((r,i)=>[r.id,`R${i+1}`]));
  const ev = new Map(review.evidence.map((e,i)=>[e.id,`E${i+1}`]));
  const ref = (map,id) => {
    if (id == null) return null;
    if (!map.has(id)) throw Error('REPORT_INSPECTION_REQUIRED');
    return map.get(id);
  };
  const req = id => ref(rq,id), evidence = id => ref(ev,id);
  const snapshot = rows => rows.map(s=>({requirementRef:req(s.requirementId),version:s.version,evidenceRef:evidence(s.evidenceId)}));
  const detail = d => {
    if(d.kind==='decision') return {kind:d.kind,snapshot:snapshot(d.snapshot)};
    if(d.kind==='requirement') return {kind:d.kind,requirementRef:req(d.requirementId),version:d.version};
    if(d.kind==='evidence') return {kind:d.kind,evidenceRef:evidence(d.evidenceId),requirementRef:req(d.requirementId),version:d.version,result:d.result};
    return {kind:d.kind==='event'?'event':'unavailable'};
  };
  const {impact,plan,revision,kind}=report.diagnostic;
  const comparison=report.comparison;
  return {
    schemaVersion:2, reportType:'minimized-verification', generatedAt,
    limitations:{reportLocalReferences:true,omitsTextAndIdentity:true,loadedRevisionOnly:true,notAnonymization:true,notIndependentVerification:true},
    review:{revision:review.revision,
      requirements:review.requirements.map(r=>({ref:req(r.id),mandatory:r.mandatory,version:r.version,recordedVersions:r.versions.map(v=>v.version)})),
      evidence:buildEvidenceRows(review).map(e=>({ref:evidence(e.id),requirementRef:req(e.requirementId),version:e.version,result:e.result,applicability:e.applicability})),
      decisions:review.approvals.map(a=>({type:a.type,snapshot:snapshot(a.snapshot)})),
      history:historyRows(review).map(({event,category,label})=>({category,label,detail:detail(eventDetail(review,event))}))},
    coverage:{status:summary.status,mandatory:summary.mandatory,covered:summary.covered,
      rows:summary.rows.map(r=>({ref:req(r.id),version:r.version,mandatory:r.mandatory,state:r.state,latestEvidenceRef:evidence(r.latestEvidence?.id)})),
      blockers:summary.blockers.map(r=>req(r.id))},
    reportIntelligence:{schemaVersion:2,diagnostic:{kind,revision,
      impact:{status:impact.status,activeRevalidation:impact.activeRevalidation,mandatory:impact.mandatory,covered:impact.covered,coveragePercent:impact.coveragePercent,optionalCount:impact.optionalCount,reviewReasons:[...impact.reviewReasons],
        requirements:impact.requirements.map(r=>({requirementRef:req(r.requirementId),version:r.version,evidenceRef:evidence(r.evidenceId),state:r.state,snapshotRelation:r.snapshotRelation,previousVersion:r.previousVersion,previousEvidenceRef:evidence(r.previousEvidenceId),reasons:[...r.reasons]}))},
      plan:{revision:plan.revision,status:plan.status,disposition:plan.disposition,minimumActions:plan.minimumActions,
        actions:plan.actions.map(a=>a.type==='obtain-passing-evidence'?{type:a.type,requirementRef:req(a.requirementId),version:a.version,reasons:[...a.reasons]}:{type:a.type}),
        retainedEvidence:plan.retainedEvidence.map(r=>({requirementRef:req(r.requirementId),version:r.version,evidenceRef:evidence(r.evidenceId),snapshotRelation:r.snapshotRelation})),issues:[...plan.issues]}},
      comparison:comparison?{baseline:comparison.baseline,fullOperations:comparison.fullOperations,minimalOperations:comparison.minimalOperations,avoidedOperations:comparison.avoidedOperations,theoretical:comparison.theoretical}:null}
  };
}
