import test from 'node:test';
import assert from 'node:assert/strict';
import {createNamespaceObserver,inspectNamespaces,KNOWN_NAMESPACE_KEYS} from '../src/privacy/namespace-observation.js';
const authority={offline:true,authorize:async()=>true};
function fixture(){
 const stores={kvs:new Map(),ces:new Map(),job:new Map()},reads=[],lists=[];
 const io={async listPage(s,c){lists.push([s,c]);const keys=[...stores[s].keys()].sort(),start=c===undefined?0:Number(c),end=start+2;
 return {keys:keys.slice(start,end),nextCursor:end<keys.length?String(end):undefined};},
 async read(s,k){reads.push([s,k]);return structuredClone(stores[s].get(k));}};
 return {stores,reads,lists,io};
}
const run=f=>inspectNamespaces(f.io,authority);
const held=x=>{assert.equal(x.observationFinished,false);assert.ok(x.holds.includes('NAMESPACE_OBSERVATION_FAILED'));assert.equal(x.releaseReady,false);};
test('D35 D3A: empty indexes and all 20 direct probes never prove completeness',async()=>{
 const f=fixture(),out=await run(f);
 assert.equal(KNOWN_NAMESPACE_KEYS.length,20);assert.equal(out.counts.knownProbes,20);
 assert.equal(out.counts.directReads,40);assert.equal(out.observationFinished,true);
 for(const k of ['completeInstallation','writerExclusionProven','rightsComplete','cleanupAuthorized','reportEligible','releaseReady','writesEnabled'])assert.equal(out[k],false);
 assert.equal(f.lists.length,6);
});
test('D35 D3A: both catalog namespaces, controls, legacy index and ordinary copies counted independently',async()=>{
 const f=fixture();
 for(const [s,k] of [['ces','catalog-qa:review:1'],['ces','catalog-release:review:2'],['ces','review:3'],['kvs','review:3'],['kvs','project:42:issues'],['job','privacy-bootstrap:v1:installation'],['job','catalog-qa:v1:control'],['job','catalog-release:v1:control']])f.stores[s].set(k,{private:'sentinel'});
 const out=await run(f);
 assert.equal(out.observationFinished,true);assert.equal(out.counts['catalog-review'],2);
 assert.equal(out.counts.review,2);assert.equal(out.counts['legacy-index'],1);assert.equal(out.counts.control,3);assert.equal(out.counts.knownPresent,3);
 assert.ok(!JSON.stringify(out).includes('sentinel'));
});
test('D35 D3A: unexpected keys in any namespace held without reading their payload',async()=>{
 const f=fixture();for(const s of ['ces','kvs','job'])f.stores[s].set('PRIVATE-SENTINEL',{});
 const out=await run(f);assert.equal(out.counts.unexpected,3);assert.equal(out.observationFinished,true);
 assert.ok(out.holds.includes('UNEXPECTED_KEYS_PRESENT'));assert.ok(!f.reads.some(([,k])=>k==='PRIVATE-SENTINEL'));assert.ok(!JSON.stringify(out).includes('PRIVATE-SENTINEL'));
});
test('D35 D3A: fixed key hidden by index delay detected by direct read',async()=>{
 const f=fixture();f.stores.job.set('catalog-release:v1:control',{});
 f.io.listPage=async()=>({keys:[]});held(await run(f));
});
test('D35 D3A: listed but missing direct record held',async()=>{
 const f=fixture();f.stores.ces.set('review:1',{});
 const original=f.io.read;f.io.read=async(s,k)=>s==='ces'&&k==='review:1'?undefined:original(s,k);
 held(await run(f));
});
test('D35 D3A: duplicate pages, repeated cursor and overlong pagination held',async()=>{
 for(const listPage of [
  async()=>({keys:['review:1'],nextCursor:'again'}),
  async(_s,c)=>({keys:[c===undefined?'review:1':'review:2'],nextCursor:'again'}),
  async(_s,c)=>({keys:['review:'+(Number(c??0)+1)],nextCursor:String(Number(c??0)+1)})
 ])held(await inspectNamespaces({listPage,read:async()=>null},authority));
});
test('D35 D3A: bounded direct snapshots reject oversized or malformed data',async()=>{
 for(const row of [{text:'x'.repeat(256*1024)}, {bad:Infinity}]){
  const f=fixture();f.stores.ces.set('review:1',row);held(await run(f));
 }
});
test('D35 D3A: direct read changes held without returning partial counts',async()=>{
 const f=fixture();f.stores.ces.set('review:1',{revision:'1'});const original=f.io.read;let n=0;
 f.io.read=async(s,k)=>s==='ces'&&k==='review:1'?{revision:String(++n)}:original(s,k);
 const out=await run(f);held(out);assert.equal(out.counts.review,0);
});
test('D35 D3A: new index key between passes held even when recognized rows stable',async()=>{
 const f=fixture();const original=f.io.listPage;let scans=0;
 f.io.listPage=async(s,c)=>{if(s==='kvs'&&c===undefined&&++scans===2)f.stores.kvs.set('new-key',{});return original(s,c);};
 held(await run(f));
});
test('D35 D3A: authority before access and before result; errors never leak',async()=>{
 const f=fixture();held(await inspectNamespaces(f.io,{offline:false,authorize:async()=>true}));assert.equal(f.lists.length,0);
 held(await inspectNamespaces(f.io,{offline:true,authorize:async stage=>stage!=='result'}));
 const out=await inspectNamespaces({listPage:async()=>{throw Error('PRIVATE-SENTINEL');},read:async()=>null},authority);
 held(out);assert.ok(!JSON.stringify(out).includes('PRIVATE-SENTINEL'));
});
test('D35 D3A: read-only SDK seam uses full indexes with no prefix filter',async()=>{
 const calls=[];
 const store=s=>({query(){calls.push([s,'query']);const q={index(name){calls.push([s,name]);return q;},limit(n){calls.push([s,n]);return q;},cursor(c){calls.push([s,c]);return q;},async getMany(){return {results:[]};}};return q;},async get(){return null;}});
 const kvs={...store('kvs'),entity:n=>store(n)};
 const io=createNamespaceObserver({kvs});assert.deepEqual(Object.keys(io).sort(),['listPage','read']);
 const out=await inspectNamespaces(io,authority);assert.equal(out.observationFinished,true);
 for(const s of ['scopeproof-review','scopeproof-privacy-job'])assert.ok(calls.some(x=>x[0]===s&&x[1]==='by-key'));
 assert.ok(calls.some(x=>x[0]==='kvs'&&x[1]==='query'));
});
