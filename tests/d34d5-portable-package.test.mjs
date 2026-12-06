import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createPortableReviewSession} from '../src/portable/review-session.js';
import {buildPortablePdf} from '../src/portable/portable-report.js';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('Portable B4: manifest template has one issue panel, read scope and no registration',()=>{
 const m=read('portable-host/manifest.template.yml');
 assert.match(m,/icon: resource:portable-ui;icons\/scopeproof\.svg/);
 assert.match(read('portable-host/public/icons/scopeproof.svg'),/<svg\b/);
 assert.match(m,/jira:issuePanel:/);assert.match(m,/handler: portable\/resolver\.handler/);
 assert.match(m,/scopes:\s*\n\s*- read:jira-work\s*\napp:/);
 assert.doesNotMatch(m,/storage:|storage:app|report:personal-data|read:jira-user|scheduledTrigger:|\n\s+id:|\bremotes:|\bexternal:/);
 assert.doesNotMatch(read('manifest.yml'),/portable-resolver/);
});
test('Portable B4: hosted entry has no preview selection or original fallback',()=>{
 const entry=read('src/portable/hosted.tsx');
 assert.match(entry,/<PortableGate\/>/);assert.doesNotMatch(entry,/preview=|import\.meta\.env|from .*app\/Entry/);
 assert.match(read('portable-host/index.html'),/src\/portable\/hosted\.tsx/);
});
test('Portable B4: package generator uses fresh directory and limited backend files',()=>{
 const pkg=JSON.parse(read('portable-host/backend.package.json'));
 assert.deepEqual(Object.keys(pkg.dependencies).sort(),['@forge/api','@forge/resolver']);
 assert.deepEqual(pkg.overrides,{glob:'14.0.6',minimatch:'11.0.10'});
 const s=read('scripts/build-portable.mjs');
 assert.match(s,/mkdtemp/);assert.match(s,/configFile:false/);
 assert.match(s,/generateBundle/);assert.match(s,/PORTABLE_UNEXPECTED_MODULE/);
 assert.match(s,/\['admission\.js','resolver\.js'\]/);
 assert.doesNotMatch(s,/execSync|spawnSync|child_process|forge deploy|forge register|forge install/);
});
test('Portable B3.5D: compact empty PDF preserves warning and all sections',()=>{
 const s=createPortableReviewSession({id:'42',key:'PREVIEW-1',projectId:'3',projectKey:'PREVIEW'});
 const pdf=buildPortablePdf(s.read(),true,'2026-12-03T20:00:00.000Z');
 const text=JSON.stringify(pdf.content);
 assert.match(text,/PORTABLE REVIEW REPORT/);assert.doesNotMatch(text,/DELIVERY ASSURANCE REPORT/);
 assert.match(text,/Mandatory coverage: N\/A/);assert.match(text,/07 \/ Scope and confidentiality/);
 assert.match(JSON.stringify(pdf.header),/NOT A JIRA APPROVAL/);
 assert.equal(pdf.defaultStyle.fontSize,9);
});
