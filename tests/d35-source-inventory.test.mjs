import test from 'node:test';
import assert from 'node:assert/strict';
import { selected,observeSource,inventorySources } from '../scripts/d35-source-inventory.mjs';
import { AUX } from '../src/privacy/residual-inspection.js';
import { BOOTSTRAP_KEY } from '../src/privacy/fresh-installation.js';
import { CATALOG_QA_CONTROL } from '../src/privacy/catalog-qa-runtime.js';
import { CATALOG_RELEASE_CONTROL } from '../src/privacy/catalog-release-gate.js';

test('D35 D1: tracked source selection excludes env files, databases and logs',()=>{
 for(const p of ['manifest.yml','src/index.js','src/app/App.tsx','backend/reviews/views.py','.github/workflows/ci.yml','scripts/verify.ps1','package.json'])assert.equal(selected(p),true,p);
 for(const p of ['backend/.env','backend/db.sqlite3','logs/runtime.log','dist/index.js','node_modules/x/index.js','README.md'])assert.equal(selected(p),false,p);
});
test('D35 D1: lexical hits have line references and digest but no source values',()=>{
 const x=observeSource('src/example.js','const accountId = "PRIVATE_SENTINEL";\nkvs.set(key,value);\nconsole.info(accountId);\nfetch(url);\nlocalStorage.setItem(key,value);');
 assert.deepEqual(x.hits.storage,[2,5]);assert.deepEqual(x.hits.mutation,[2,5]);
 assert.deepEqual(x.hits.logs,[3]);assert.deepEqual(x.hits.external,[4]);
 assert.deepEqual(x.hits.identity,[1,3]);assert.match(x.sha256,/^[0-9a-f]{64}$/);
 assert.ok(!JSON.stringify(x).includes('PRIVATE_SENTINEL'));
});
test('D35 D1: observed source inventory covers runtime and standalone boundaries without claiming completeness',()=>{
 const r=inventorySources(),files=new Map(r.files.map(f=>[f.path,f]));
 for(const p of ['manifest.yml','src/index.js','src/privacy/forge-audit.js','src/privacy/forge-installation.js','src/privacy/minimal-managed-writes.js','src/app/App.tsx','src/features/reports/pdf-report.mjs','backend/reviews/local_views.py'])assert.ok(files.has(p),p);
 assert.ok(files.get('src/privacy/forge-audit.js').hits.logs.length>0);
 assert.ok(files.get('src/app/App.tsx').hits.browser.length>0);
 assert.ok(files.get('backend/reviews/local_views.py').hits.mutation.length>0);
 assert.equal(r.limitations.installationCompleteness,false);assert.equal(r.limitations.releaseReady,false);
});
test('D35 D1: historical residual AUX is bounded and newer control keys require separate inspection',()=>{
 assert.equal(AUX.length,17);
 for(const key of [BOOTSTRAP_KEY,CATALOG_QA_CONTROL,CATALOG_RELEASE_CONTROL])assert.ok(!AUX.some(row=>row[1]===key),key);
 // This documents a known gap at D1; update this assertion when D3 extends
 // the inventory deliberately, not by silently claiming existing completeness.
});
