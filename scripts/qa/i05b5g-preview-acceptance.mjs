// I05B.5G: isolated, real browser preview acceptance. Not a Forge test.
// Run from the repository after npm ci; playwright-core lives OUTSIDE the repo.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve, relative, isAbsolute, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
import { blankReview, summarize } from '../../src/domain.js';
import { buildReviewIntelligence } from '../../src/shared/review-intelligence.js';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8'}).trim();
const external=process.env.SCOPEPROOF_QA_TOOLS;
assert.ok(external,'Set SCOPEPROOF_QA_TOOLS to the external Playwright directory.');
const toolRoot=resolve(external);
const rel=relative(root,toolRoot);
assert.ok(rel==='..'||rel.startsWith('..'+sep)||isAbsolute(rel),'Tools must be outside repository.');
assert.equal(git('status','--porcelain'),'','Start with a clean working tree.');
const require=createRequire(import.meta.url);
const {chromium}=require(join(toolRoot,'node_modules','playwright-core'));
const pwVersion=require(join(toolRoot,'node_modules','playwright-core','package.json')).version;
assert.equal(pwVersion,'1.65.1','Expected pinned external QA package.');
const out=await mkdtemp(join(tmpdir(),'scopeproof-i05b5g-'));
const report={schema:1,phase:'I05B.5G',environment:'LOCAL_PREVIEW_ONLY',commit:git('rev-parse','HEAD'),node:process.version,playwright:pwVersion,startedAt:new Date().toISOString(),cases:[],hostedAcceptance:'NOT_RUN',releaseReady:false};
let harness, server, browser, page, failed=false;
const pageErrors=[];
const storageKey='scopeproof-preview:anonymous';
const seed=blankReview({id:'142',key:'ACO-142',summary:'Synthetic authentication release',projectId:'1',projectKey:'ACO'});
const expectedTitles=['Users can sign in using SSO','Sessions expire after 30 minutes','All sign-in attempts are audited'];
async function step(id,fn){
 try{const evidence=await fn();report.cases.push({id,status:'PASS',evidence:evidence??null});console.log(id+'=PASS');}
 catch(error){report.cases.push({id,status:'FAIL',error:String(error?.message??error).slice(0,1000)});throw error;}
}
async function snap(name){await page.screenshot({path:join(out,name+'.png'),fullPage:true});}
async function nav(name){
 await page.getByRole('navigation',{name:'Scopeproof navigation'}).getByRole('button',{name,exact:true}).click();
 await page.getByRole('heading',{level:1,name:name==='Overview'?'Project Overview':name,exact:true}).waitFor();
}
async function readRevision(revision){
 await page.waitForFunction(({key,rev})=>{try{return JSON.parse(localStorage.getItem(key)).revision===rev;}catch{return false;}},{key:storageKey,rev:revision});
 const r=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),storageKey);
 assert.equal(r.revision,revision);
 return r;
}
async function status(revision,covered,want,minimum){
 const r=await readRevision(revision),s=summarize(r),i=buildReviewIntelligence(r);
 assert.equal(s.mandatory,3);assert.equal(s.covered,covered);assert.equal(s.status,want);
 assert.equal(i.kind,'available');
 if(minimum!==undefined)assert.equal(i.plan.minimumActions,minimum);
 return r;
}
async function edit(button,title,field='Requirement description'){
 await button.click();
 const form=page.getByRole('form',{name:'Scopeproof editor'});
 await form.getByLabel(field,{exact:true}).fill(title);
 await form.getByRole('button',{name:'Save',exact:true}).click();
 await form.waitFor({state:'detached'});
}
const reqButton=(name)=>page.locator('.rq-table').getByRole('button',{name,exact:true});
const approve=()=>page.getByRole('button',{name:'Approve review',exact:true});
async function download(name,filename){
 const [d]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name,exact:true}).click()]);
 assert.equal(d.suggestedFilename(),filename);
 await d.saveAs(join(out,filename));
 return readFile(join(out,filename));
}
async function exportAt(revision,covered,want,minimum){
 await nav('Reports');
 const body=page.locator('.report-page');
 await body.getByText(covered+' of 3 mandatory requirements satisfied.',{exact:true}).waitFor();
 const raw=await download('Export JSON (minimized)','scopeproof-minimized-r'+revision+'.json');
 const j=JSON.parse(raw.toString('utf8'));
 assert.equal(j.schemaVersion,2);assert.equal(j.reportType,'minimized-verification');
 assert.equal(j.review.revision,revision);assert.equal(j.coverage.covered,covered);
 assert.equal(j.coverage.mandatory,3);assert.equal(j.coverage.status,want);
 assert.equal(j.reportIntelligence.diagnostic.plan.minimumActions,minimum);
 for(const forbidden of ['ACO-142','local-preview','Synthetic authentication release',...expectedTitles,'SSO requires mandatory MFA','Synthetic evidence','Verified current evidence'])
  assert.ok(!raw.toString('utf8').includes(forbidden),'Unexpected raw export content: '+forbidden);
 if(revision===8){
  const c=j.reportIntelligence.comparison;
  assert.equal(c.fullOperations,4);assert.equal(c.minimalOperations,2);assert.equal(c.avoidedOperations,2);assert.equal(c.theoretical,true);
  assert.equal(j.reportIntelligence.diagnostic.plan.retainedEvidence.length,2);
  assert.deepEqual(j.coverage.blockers,['R1']);
  assert.equal(j.review.decisions.length,1);
 }else{
  assert.equal(j.reportIntelligence.comparison,null);assert.equal(j.review.decisions.length,2);
  assert.equal(j.review.evidence.length,4);assert.equal(j.review.evidence.filter(e=>e.applicability==='outdated').length,1);
 }
 const pdf=await download('Export PDF','scopeproof-ACO-142-r'+revision+'.pdf');
 assert.ok(pdf.length>1000&&pdf.subarray(0,5).toString()==='%PDF-','Invalid PDF file');
 await snap('report-r'+revision);
 return {revision,covered,status:want,minimum,jsonBytes:raw.length,pdfBytes:pdf.length,comparison:j.reportIntelligence.comparison};
}
try{
 // Temporary entry uses the actual App component and real styles. No permanent
 // auth bypass; no Forge bridge or Django login test. Removed in finally.
 harness=await mkdtemp(join(root,'scopeproof-qa-tmp-'));
 const folder=relative(root,harness).split(sep).join('/');
 await writeFile(join(harness,'index.html'),'<!doctype html><html><head><meta charset="utf-8"><title>ScopeProof isolated QA</title></head><body><div id="root"></div><script type="module" src="./entry.tsx"></script></body></html>');
 await writeFile(join(harness,'entry.tsx'),"import React from 'react';\nimport {createRoot} from 'react-dom/client';\nimport {App} from '../src/app/App';\nimport '../src/shared/styles/base.css';\nimport '../src/shared/styles/design-system.css';\ncreateRoot(document.getElementById('root')!).render(<App/>);\n");
 process.env.NODE_ENV='development';
 server=await createServer({root,configFile:false,mode:'development',plugins:[react()],cacheDir:join(out,'vite-cache'),server:{host:'127.0.0.1',port:41789,strictPort:true,hmr:false,open:false,proxy:{}}});
 await server.listen();
 const origin='http://127.0.0.1:41789';
 browser=await chromium.launch({channel:process.env.SCOPEPROOF_QA_BROWSER||'msedge',headless:true});
 report.browser=browser.version();
 const ctx=await browser.newContext({viewport:{width:1440,height:1000},acceptDownloads:true,serviceWorkers:'block'});
 await ctx.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
 await ctx.addInitScript(({origin,key,seed})=>{if(location.origin===origin&&localStorage.getItem(key)===null)localStorage.setItem(key,JSON.stringify(seed));},{origin,key:storageKey,seed});
 page=await ctx.newPage();
 page.setDefaultTimeout(30000);page.on('pageerror',e=>pageErrors.push(e.message.slice(0,400)));
 await page.goto(origin+'/'+folder+'/index.html');
 await page.getByText('Local preview · sample data only.',{exact:false}).waitFor();
 await step('G01_EMPTY_AND_APPROVAL',async()=>{
  await nav('Requirements');assert.ok(await approve().isDisabled());
  for(let n=0;n<3;n++){
   await edit(page.getByRole('button',{name:'New requirement',exact:true}),expectedTitles[n]);
   await readRevision(n+1);
  }
  assert.ok(await approve().isDisabled());
  for(let n=0;n<3;n++){
   await edit(reqButton('Add evidence for RQ-0'+(n+1)),'Synthetic evidence '+(n+1),'Evidence title');
   await readRevision(n+4);
  }
  await status(6,3,'ready');assert.ok(await approve().isEnabled());await approve().click();
  const r=await status(7,3,'approved',0);
  assert.equal(r.approvals.length,1);assert.equal(r.events.length,7);
  await snap('approved-r7');return {revision:7,coverage:'3/3',status:'approved',events:7};
 });
 await step('G02_CHANGE_AND_RECOVERY',async()=>{
  await edit(reqButton('New version for RQ-01'),'SSO requires mandatory MFA');
  const r=await status(8,2,'revalidation',2);
  assert.equal(r.requirements[0].version,2);assert.equal(r.evidence.length,3);
  assert.ok(await approve().isDisabled());await snap('revalidation-r8');
  return {revision:8,coverage:'2/3',status:'revalidation',minimum:2};
 });
 await step('G03_EXPORT_REVALIDATION',()=>exportAt(8,2,'revalidation',2));
 await step('G04_EXPLICIT_REAPPROVAL',async()=>{
  await nav('Requirements');
  await edit(reqButton('Add evidence for RQ-01'),'Synthetic evidence MFA','Evidence title');
  await status(9,3,'revalidation',1);assert.ok(await approve().isEnabled());await snap('coverage-restored-r9');
  await approve().click();
  const r=await status(10,3,'approved',0);assert.equal(r.approvals.length,2);assert.equal(r.evidence.length,4);assert.equal(r.events.length,11);
  return {revision:10,coverage:'3/3',status:'approved',decisions:2,events:11};
 });
 await step('G05_EXPORT_FINAL',()=>exportAt(10,3,'approved',0));
 await step('G06_NAVIGATION_AND_RELOAD',async()=>{
  for(const name of ['Overview','Reviews','Requirements','Evidence','History','Reports','Settings']){
   await nav(name);await snap('screen-'+name.toLowerCase());
  }
  await page.reload();await page.getByRole('heading',{level:1,name:'Project Overview',exact:true}).waitFor();
  await status(10,3,'approved',0);
  assert.deepEqual(pageErrors,[]);
  return {screens:7,revision:10,pageErrors:0,storage:'isolated local preview'};
 });
 report.status='PASS_LOCAL_PREVIEW';
}catch(error){
 failed=true;report.status='FAIL_OR_BLOCKED_LOCAL_PREVIEW';report.error=String(error?.message??error).slice(0,1500);
 console.error('I05B5G_ERROR='+report.error);
 if(page)try{await snap('failure');}catch{}
}finally{
 try{await browser?.close();}catch{failed=true;}
 try{await server?.close();}catch{failed=true;}
 if(harness)try{await rm(harness,{recursive:true,force:true});}catch{failed=true;}
 report.cleanWorktree=git('status','--porcelain')==='';
 if(!report.cleanWorktree)failed=true;
 if(failed&&report.status==='PASS_LOCAL_PREVIEW')report.status='FAIL_CLEANUP';
 report.finishedAt=new Date().toISOString();
 await writeFile(join(out,'acceptance.json'),JSON.stringify(report,null,2)+'\n');
 console.log('I05B5G_REPORT='+join(out,'acceptance.json'));
 console.log('I05B5G_STATUS='+report.status);
 console.log('I05B5G_HOSTED_ACCEPTANCE=NOT_RUN');
 console.log('I05B5G_RELEASE_READY=false');
 if(failed)process.exitCode=1;
}
