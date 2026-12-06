// Build-only candidate preparation. Never registers, deploys or installs an app.
import {mkdir,mkdtemp,copyFile,writeFile,readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve,relative,isAbsolute,sep} from 'node:path';
import {build} from 'vite';
import react from '@vitejs/plugin-react';
import {verifyPortableBackendLock} from './portable-backend-lock.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
const host=resolve(root,'portable-host');
const backendLock=await readFile(resolve(host,'backend.package-lock.json'));
verifyPortableBackendLock(backendLock);
const outputRoot=resolve(root,'.forge');
await mkdir(outputRoot,{recursive:true});
const target=await mkdtemp(resolve(outputRoot,'portable-candidate-'));
const seen=new Set();
const localAllowed=p=>/^(src\/(domain\.js|review-integrity\.js|review-read\.js|change-impact\.js|revalidation-planner\.js|shared\/|features\/(reports|history|evidence|overview|reviews)\/|privacy\/(minimal-schema|minimal-operation)\.js|portable\/(hosted\.tsx|PortableWorkspace\.tsx|portable\.css|client-admission\.js|review-session\.js|portable-report\.js))|portable-host\/index\.html)/.test(p);
await build({configFile:false,root:host,base:'./',plugins:[react(),{
 name:'portable-module-audit',
 generateBundle(_options,bundle){
  for(const chunk of Object.values(bundle)){
   if(chunk.type!=='chunk')continue;
   for(const raw of Object.keys(chunk.modules)){
    const id=raw.replace(/^\0/,'').split('?')[0];
    if(!isAbsolute(id))continue;
    const path=relative(root,id).split(sep).join('/');
    if(path.startsWith('node_modules/')){
     if(/(?:^|\/)@forge\/(kvs|api|resolver)(?:\/|$)/.test(path))throw Error('PORTABLE_FORBIDDEN_BROWSER_DEPENDENCY');
     continue;
    }
    if(path.startsWith('../')||!localAllowed(path))throw Error('PORTABLE_UNEXPECTED_MODULE: '+path);
    seen.add(path);
   }
  }
 }
}],build:{outDir:resolve(target,'dist'),emptyOutDir:false}});
if(!seen.has('src/portable/hosted.tsx')||!seen.has('src/portable/PortableWorkspace.tsx'))throw Error('PORTABLE_ENTRY_MISSING');
const html=await readFile(resolve(target,'dist/index.html'),'utf8');
if(!html.includes('./assets/')||html.includes('/src/portable/'))throw Error('PORTABLE_HTML_INVALID');
await mkdir(resolve(target,'src/portable'),{recursive:true});
for(const file of ['admission.js','resolver.js'])await copyFile(resolve(root,'src/portable',file),resolve(target,'src/portable',file));
await copyFile(resolve(host,'manifest.template.yml'),resolve(target,'manifest.yml'));
await copyFile(resolve(host,'backend.package.json'),resolve(target,'package.json'));
await writeFile(resolve(target,'package-lock.json'),backendLock);
await writeFile(resolve(target,'BUILD-AUDIT.json'),JSON.stringify({schema:1,registered:false,deployed:false,frontendModules:[...seen].sort(),backendFiles:['src/portable/admission.js','src/portable/resolver.js'],declaredScopes:['read:jira-work']},null,2)+'\n');
console.log('PORTABLE_BUILD=PASS');
console.log('PORTABLE_PACKAGE='+target);
console.log('PORTABLE_REGISTRATION=PENDING');
