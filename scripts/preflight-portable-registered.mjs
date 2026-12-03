// B5.2C: read-only check of the specific registered candidate, before any deployment.
import assert from 'node:assert/strict';
import {readFile,readdir,realpath,lstat} from 'node:fs/promises';
import {resolve,dirname,relative,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
const root=await realpath(fileURLToPath(new URL('../',import.meta.url)));
const target=await realpath(resolve(root,'.forge/portable-candidate-TqUSqZ'));
assert.equal(dirname(target),await realpath(resolve(root,'.forge')));
const app='fd221aba-60e8-4fd4-adcb-60945734e765';
const environment='24272123-a350-4a18-bf26-d80416888fa8';
const sha=b=>createHash('sha256').update(b).digest('hex');
const read=p=>readFile(resolve(target,p));
const source=p=>readFile(resolve(root,p));
const exact=(actual,expected)=>assert.deepEqual([...actual].sort(),[...expected].sort());
const normalized=b=>b.toString('utf8').replace(/\r\n/g,'\n').trimEnd();
const hashes={};
async function match(p,s){
 const bytes=await read(p);
 assert.deepEqual(bytes,await source(s),'Source mismatch: '+p);
 hashes[p]=sha(bytes);
}
exact(await readdir(target),['dist','src','BUILD-AUDIT.json','manifest.yml','package.json','package-lock.json','node_modules']);
const manifest=normalized(await read('manifest.yml'));
const expected=normalized(await source('portable-host/manifest.template.yml'))+'\n  id: ari:cloud:ecosystem::app/'+app;
assert.equal(manifest,expected,'Registered manifest must equal template plus exact app ID');
hashes['manifest.yml']=sha(await read('manifest.yml'));
await match('package.json','portable-host/backend.package.json');
await match('src/portable/admission.js','src/portable/admission.js');
await match('src/portable/resolver.js','src/portable/resolver.js');
await match('dist/icons/scopeproof.svg','portable-host/public/icons/scopeproof.svg');
const admission=(await read('src/portable/admission.js')).toString();
assert(admission.includes("const portableApp='"+app+"'"));
assert(admission.includes("const developmentEnvironment='"+environment+"'"));
assert(admission.includes("type!=='DEVELOPMENT'"));
exact(await readdir(resolve(target,'src')),['portable']);
exact(await readdir(resolve(target,'src/portable')),['admission.js','resolver.js']);
const pinned={
 'BUILD-AUDIT.json':'94f591301df9706487b16f7c5a052f24833dd639ca65d94dc53b7577e8d39dc4',
 'package-lock.json':'4400995130f8be6a5ac981346b326694ebfb37b5614cbac71ee33392e21cfc1c',
 'dist/assets/_commonjsHelpers-_d1bhYXs.js':'5f8bdcff81c8777f5d94bc007292b1de751202bcd4d00ed215ca36aaf524598e',
 'dist/assets/index-BHO6gP2n.css':'230366c46ba0cd9131581d6cdbfbdb0d28dfd22acae9eab2e959c1fa941fc6f0',
 'dist/assets/index-BW8EpIhp.js':'efd45d10eb3af3a78889f21a068419cfe1acdf9a1f03b58407145ed40e2e1557',
 'dist/assets/index-Bwtcze9U.js':'70ecd955ccd97be5a0f23204df0dd0933fc09782274d7baf99cb834bcab0bc64',
 'dist/assets/index-SO5ilQUB.js':'50c31c65e6c8e18145e975a2e1eba2b1f29348dc0fdb9691874d4b3f42661b88',
 'dist/assets/pdfmake-CWbGyehn.js':'12ba35fa4eb838481ab0c7d30373c023db8aeea165b7bdf2a51d3f1be1515268',
 'dist/assets/vfs_fonts-CaKiOCYs.js':'8840b44b1ee792a3b21e979c803b0986c1efc0dc88ee53dc98c2e0ffb12bd975',
 'dist/index.html':'f675ec45bc6c6021a76ebdc20606095233606833f3176c232996311622c12470'
};
for(const [p,digest] of Object.entries(pinned)){
 hashes[p]=sha(await read(p));assert.equal(hashes[p],digest,'Previously observed file changed: '+p);
}
const actual=[];
async function walk(dir){
 for(const name of await readdir(dir)){
  const path=resolve(dir,name),s=await lstat(path);
  assert(!s.isSymbolicLink(),'Unexpected link in dist');
  if(s.isDirectory())await walk(path);
  else{assert(s.isFile());actual.push(relative(target,path).split(sep).join('/'));}
 }
}
await walk(resolve(target,'dist'));
exact(actual,[...Object.keys(pinned).filter(p=>p.startsWith('dist/')),'dist/icons/scopeproof.svg']);
const lock=JSON.parse(await read('package-lock.json')),pkg=JSON.parse(await read('package.json'));
assert.deepEqual(lock.packages[''].dependencies,pkg.dependencies);
const versions={...pkg.dependencies,...pkg.overrides};
for(const [name,version] of Object.entries(versions)){
 const entries=Object.entries(lock.packages).filter(([p])=>p==='node_modules/'+name||p.endsWith('/node_modules/'+name));
 assert(entries.length);
 for(const [p,e] of entries){
  assert.equal(e.version,version);
  assert.equal(JSON.parse(await read(p+'/package.json')).version,version);
 }
}
console.log(JSON.stringify({app,environment,package:'portable-candidate-TqUSqZ',versions,hashes,scope:'read:jira-work',limitations:['Observed bundle continuity, not reproducible build proof','Installed critical versions, not all dependency bytes','No live authorization or deployment performed']},null,2));
console.log('PORTABLE_REGISTERED_PREFLIGHT=PASS');
console.log('PORTABLE_DEPLOYMENT=NOT_EXECUTED');
