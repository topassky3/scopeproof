import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {blankReview,applyCommand,summarize} from '../src/domain.js';
import {buildReviewIntelligence} from '../src/shared/review-intelligence.js';
import {buildReportDiagnostic,buildJsonReport} from '../src/features/reports/report-intelligence.js';
import {buildPdfDefinition} from '../src/features/reports/pdf-report.mjs';
import {buildMinimizedPdfDefinition} from '../src/features/reports/minimized-pdf-candidate.mjs';
const at='2026-12-07T00:00:00.000Z',secret='private-sentinel@example.test';
const issue={id:'123',key:'QA-123',summary:secret,projectId:'42',projectKey:'QA'};
function scenario(){
 let r=blankReview(issue);
 const cmd=(type,props)=>{r=applyCommand(r,{type,expectedRevision:r.revision,...props},'synthetic:private-actor');};
 for(let i=1;i<=3;i++)cmd('addRequirement',{title:'Requirement '+i+' '+secret});
 for(let i=1;i<=3;i++)cmd('addEvidence',{requirementId:'RQ-0'+i,title:'Evidence '+secret,result:'passed',url:'https://example.test/private-path'});
 cmd('approve',{note:'Decision '+secret});cmd('publishVersion',{requirementId:'RQ-01',title:'Updated '+secret});
 return r;
}
const report=r=>buildReportDiagnostic(buildReviewIntelligence(r));
const pdf=(r,d=report(r))=>buildMinimizedPdfDefinition(r,summarize(r),at,d);
const allText=p=>JSON.stringify({content:p.content,info:p.info,footer:p.footer(1,2)});
const src=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('D35 D3B: original PDF retains free text while candidate excludes source identity and text',()=>{
 const r=scenario(),d=report(r),original=allText(buildPdfDefinition(r,summarize(r),at,d)),safe=allText(pdf(r,d));
 assert.ok(original.includes(secret));assert.ok(original.includes('QA-123'));
 for(const s of [secret,'QA-123','synthetic:private-actor','private-path','RQ-01','EV-101',at])assert.ok(!safe.includes(s),s);
 assert.ok(safe.includes('not anonymization'));
});
test('D35 D3B: candidate PDF preserves canonical coverage and selective recovery',()=>{
 const r=scenario(),d=report(r),p=pdf(r,d),s=allText(p),j=buildJsonReport(r,summarize(r),d,at,'minimized');
 assert.equal(j.coverage.covered,2);assert.equal(j.coverage.mandatory,3);
 for(const text of ['Mandatory coverage: 2/3','Minimum operations: 2','Obtain current passing evidence for R1 v2','Request explicit approval','Retained evidence: 2','Full revalidation: 4 | Minimal recovery: 2 | Avoided operations: 2'])assert.ok(s.includes(text),text);
});
test('D35 D3B: approval snapshots and historical versions retained without source text',()=>{
 const r=scenario(),before=structuredClone(r),s=allText(pdf(r));
 assert.ok(s.includes('R1 recorded versions: 1, 2'));assert.ok(s.includes('R1 v1 | E1'));
 assert.deepEqual(r,before);
});
test('D35 D3B: candidate rejects stale or forged diagnostic and invalid generated time',()=>{
 const r=scenario(),d=report(r),next=applyCommand(r,{type:'addEvidence',expectedRevision:r.revision,requirementId:'RQ-01',title:'Replacement',result:'passed'},'synthetic:actor');
 assert.throws(()=>pdf(next,d),/REPORT_INSPECTION_REQUIRED/);
 assert.throws(()=>pdf(r,structuredClone(d)),/REPORT_INSPECTION_REQUIRED/);
 assert.throws(()=>buildMinimizedPdfDefinition(r,summarize(r),'invalid',d),/REPORT_INVALID_GENERATED_AT/);
});
test('D35 D3B: empty review is not an approved review and needs scope',()=>{
 const r=blankReview(issue),s=allText(pdf(r));assert.ok(s.includes('Mandatory coverage: 0/0'));assert.ok(s.includes('define-mandatory-scope'));assert.ok(s.includes('Minimum operations: N/A'));
});
test('D35 D3B: installed browser path keeps preview storage and standalone session distinct',()=>{
 const app=src('src/app/App.tsx'),entry=src('src/app/Entry.tsx'),names=src('src/shared/actors/useActorNames.ts');
 assert.match(app,/const preview = import\.meta\.env\.DEV;/);
 assert.match(app,/if\(preview && review\)localStorage\.setItem/);
 assert.match(app,/clearLegacySelections\(\(\) => window\.sessionStorage\)/);
 assert.match(app,/finally \{ URL\.revokeObjectURL\(url\); \}/);
 assert.match(entry,/if \(!standalone\) return <App \/>;/);
 assert.match(entry,/cache: 'no-store'/);
 assert.doesNotMatch(names,/localStorage|sessionStorage|indexedDB/);
 assert.match(names,/resolved\.review === review/);
});
test('D35 D3B: original export remains available and D35 mode selects minimized PDF',()=>{
 const app=src('src/app/App.tsx'),pdf=src('src/features/reports/pdf-report.mjs'),index=src('src/index.js');
 assert.match(app,/buildJsonReport\(review, summary, reportDiagnostic, new Date\(\)\.toISOString\(\), 'minimized'\)/);
 assert.match(app,/minimized=\{d35Mode\}/);assert.match(app,/setD35Mode\(data\?\.d35Mode==='staging-minimized'\)/);
 assert.match(pdf,/mode==='minimized' \? \(await import\('\.\/minimized-pdf-candidate\.mjs'\)\)/);assert.match(pdf,/scopeproof-minimized-r\$\{review\.revision\}\.pdf/);assert.doesNotMatch(index,/minimized-pdf-candidate/);
 const reports=src('src/features/reports/ReportsPage.tsx');assert.match(reports,/if\(minimized\) await downloadReportPdf\(review, summary, reportDiagnostic, 'minimized'\)/);
});
test('D35 D3B: runtime exclusions and manifest boundary remain explicit, not proof of deployed isolation',()=>{
 const index=src('src/index.js'),audit=src('src/privacy/forge-audit.js'),install=src('src/privacy/forge-installation.js'),manifest=src('manifest.yml');
 assert.match(index,/resolveActorMode\(process\.env\)/);
 assert.match(audit,/judgeModeSelected\(process\.env\)/);assert.match(install,/judgeModeSelected\(process\.env\)/);
 for(const s of [index,audit,install])assert.doesNotMatch(s,/minimal-managed-writes|namespace-observation|prospective-residual|VITE_STANDALONE_AUTH|localReviewApi/);
 assert.match(manifest,/path: dist/);assert.doesNotMatch(manifest,/backend\/|\/api\/local/);
});
