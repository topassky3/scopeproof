// Read-only pre-registration inspection. Never invokes Forge, npm or network.
import {readFile,readdir,realpath,lstat} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve,dirname,basename,relative,sep} from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {verifyPortableBackendLock} from './portable-backend-lock.mjs';
const root=await realpath(fileURLToPath(new URL('../',import.meta.url)));
const sha=b=>createHash('sha256').update(b).digest('hex');
const read=p=>readFile(p);
const json=async p=>JSON.parse(await readFile(p,'utf8'));
const sorted=a=>[...a].sort();
const exact=(a,b)=>assert.deepEqual(sorted(a),sorted(b));
const args=process.argv.slice(2);
assert.equal(args.length,1,'Provide the exact generated candidate directory');
const target=await realpath(resolve(root,args[0]));
assert.equal(dirname(target),await realpath(resolve(root,'.forge')));
assert.match(basename(target),/^portable-candidate-[A-Za-z0-9]+$/);
const allowed=['dist','src','BUILD-AUDIT.json','manifest.yml','package.json','package-lock.json','node_modules'];
exact(await readdir(target),allowed);
const hashes={};
async function match(file,source){
 const actual=await read(resolve(target,file));
 assert.deepEqual(actual,await read(resolve(root,source)),'Source mismatch: '+file);
 hashes[file]=sha(actual);
}
await match('manifest.yml','portable-host/manifest.template.yml');
await match('package.json','portable-host/backend.package.json');
await match('package-lock.json','portable-host/backend.package-lock.json');
verifyPortableBackendLock(await read(resolve(target,'package-lock.json')));
for(const file of ['admission.js','resolver.js'])await match('src/portable/'+file,'src/portable/'+file);
exact(await readdir(resolve(target,'src')),['portable']);
exact(await readdir(resolve(target,'src/portable')),['admission.js','resolver.js']);
const audit=await json(resolve(target,'BUILD-AUDIT.json'));
assert.equal(audit.schema,1);assert.equal(audit.registered,false);assert.equal(audit.deployed,false);
assert.deepEqual(audit.declaredScopes,['read:jira-work']);
exact(audit.backendFiles,['src/portable/admission.js','src/portable/resolver.js']);
const observedModules=[
'portable-host/index.html','src/change-impact.js','src/domain.js','src/features/evidence/evidence-model.mjs','src/features/history/history-model.mjs','src/features/overview/overview-intelligence.js','src/features/reports/minimized-json.mjs','src/features/reports/pdf-layout.mjs','src/features/reports/pdf-report.mjs','src/features/reports/report-intelligence.js','src/features/reports/report-model.mjs','src/features/reviews/reviews-intelligence.js','src/portable/PortableWorkspace.tsx','src/portable/client-admission.js','src/portable/hosted.tsx','src/portable/portable-report.js','src/portable/portable.css','src/portable/review-session.js','src/privacy/minimal-operation.js','src/privacy/minimal-schema.js','src/revalidation-planner.js','src/review-integrity.js','src/review-read.js','src/shared/actors/operation-marker.mjs','src/shared/record-equality.js','src/shared/review-intelligence.js'];
exact(audit.frontendModules,observedModules);
hashes['BUILD-AUDIT.json']=sha(await read(resolve(target,'BUILD-AUDIT.json')));
const pkg=await json(resolve(target,'package.json'));
const lock=await json(resolve(target,'package-lock.json'));
assert.equal(lock.lockfileVersion,3);
assert.equal(lock.packages[''].name,pkg.name);
assert.deepEqual(lock.packages[''].dependencies,pkg.dependencies);
const required={...pkg.dependencies,...pkg.overrides};
for(const [name,version] of Object.entries(required)){
 const matches=Object.entries(lock.packages).filter(([p])=>p==='node_modules/'+name||p.endsWith('/node_modules/'+name));
 assert(matches.length>0,'Missing locked package: '+name);
 for(const [p,entry] of matches){
  assert.equal(entry.version,version,'Unexpected locked version: '+name);
  assert.equal((await json(resolve(target,p,'package.json'))).version,version,'Installed version mismatch: '+name);
 }
}
assert(!Object.keys(lock.packages).some(p=>/(^|\/)@forge\/kvs$/.test(p)));
async function inventory(folder){
 for(const name of sorted(await readdir(folder))){
  const file=resolve(folder,name),s=await lstat(file);
  assert(!s.isSymbolicLink(),'Unexpected symbolic link');
  if(s.isDirectory())await inventory(file);
  else{assert(s.isFile());hashes[relative(target,file).split(sep).join('/')]=sha(await read(file));}
 }
}
await inventory(resolve(target,'dist'));
assert(hashes['dist/index.html']);
assert(Object.keys(hashes).some(p=>/^dist\/assets\/.*\.js$/.test(p)));
console.log(JSON.stringify({schema:1,package:basename(target),sourceFilesMatched:true,declaredScopes:audit.declaredScopes,frontendModules:audit.frontendModules.length,backendFiles:audit.backendFiles.length,lockedVersions:required,hashes,limitations:['Local structural comparison only','Bundle hashes identify observed files, not source reproducibility','No live permission, platform logs, privacy certification or release authority']},null,2));
console.log('PORTABLE_PREFLIGHT=PASS');
console.log('PORTABLE_REGISTRATION=PENDING');
