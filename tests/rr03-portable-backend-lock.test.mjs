import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {verifyPortableBackendLock,PORTABLE_BACKEND_LOCK_SHA256} from '../scripts/portable-backend-lock.mjs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url));
test('RR-03B: source lock has reviewed byte identity and dependency metadata',()=>{
 const bytes=read('portable-host/backend.package-lock.json');
 assert.equal(verifyPortableBackendLock(bytes),PORTABLE_BACKEND_LOCK_SHA256);
 const lock=JSON.parse(bytes),pkg=JSON.parse(read('portable-host/backend.package.json'));
 assert.equal(lock.lockfileVersion,3);
 assert.equal(lock.packages[''].name,pkg.name);
 assert.deepEqual(lock.packages[''].dependencies,pkg.dependencies);
 const entries=Object.entries(lock.packages).filter(([p])=>p);
 assert.equal(entries.length,55);
 for(const [path,p] of entries){
  const u=new URL(p.resolved);
  assert.equal(u.origin,'https://registry.npmjs.org',path);
  assert(!u.username&&!u.password&&!u.search&&!u.hash,path);
  assert.match(p.integrity,/^sha512-[A-Za-z0-9+/]+={0,2}$/,path);
  assert(!p.link&&!p.hasInstallScript&&!p.inBundle,path);
 }
 for(const [name,version] of Object.entries({...pkg.dependencies,...pkg.overrides})){
  const found=entries.filter(([p])=>p==='node_modules/'+name||p.endsWith('/node_modules/'+name));
  assert(found.length>0,name);
  assert(found.every(([,p])=>p.version===version),name);
 }
});
test('RR-03B: modified and non-buffer lock inputs rejected',()=>{
 assert.throws(()=>verifyPortableBackendLock(Buffer.from('{}')), /PORTABLE_BACKEND_LOCK_CHANGED/);
 assert.throws(()=>verifyPortableBackendLock('{}'), /raw bytes/);
});
test('RR-03B: build and preflight require the versioned lock',()=>{
 const build=read('scripts/build-portable.mjs').toString();
 const preflight=read('scripts/preflight-portable.mjs').toString();
 assert.match(build,/verifyPortableBackendLock\(backendLock\)/);
 assert(build.indexOf('verifyPortableBackendLock(backendLock)')<build.indexOf('await mkdtemp('));
 assert.match(build,/writeFile\(resolve\(target,'package-lock\.json'\),backendLock\)/);
 assert.match(preflight,/match\('package-lock\.json','portable-host\/backend\.package-lock\.json'\)/);
 assert.match(preflight,/verifyPortableBackendLock\(await read\(resolve\(target,'package-lock\.json'\)\)\)/);
});
