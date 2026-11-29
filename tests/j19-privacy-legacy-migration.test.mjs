import test from 'node:test';
import assert from 'node:assert/strict';
import { blankReview,applyCommand,summarize } from '../src/domain.js';
import { createLegacyMigrationAdapter,inspectLegacyMigration,legacyContainedInCes,migrateLegacyRecord } from '../src/privacy/legacy-migration.js';
const key='review:1',A='synthetic:alpha',B='synthetic:beta';
const run=(r,type,props={},actor=A)=>applyCommand(r,{type,expectedRevision:r.revision,...props},actor);
function make(){
 let r=blankReview({id:'1',key:'QA-1',summary:'Synthetic',projectId:'1',projectKey:'QA'});
 r=run(r,'addRequirement',{title:'Mandatory requirement'});
 r=run(r,'addEvidence',{title:'Passing evidence',requirementId:'RQ-01',result:'passed'},B);
 return run(r,'approve');
}
const wrap=r=>({projectId:r.projectId,issueKey:r.issueKey,revision:String(r.revision),token:'existing-token',review:r});
function mock({legacy=make(),ces,maintenance=true,create='ok',remove='ok'}={}){
 let old=structuredClone(legacy),current=structuredClone(ces),created=0,deleted=0,checks=0;
 const kvs={
  async get(k){assert.equal(k,key);return structuredClone(old);},
  async delete(k){assert.equal(k,key);if(remove==='before')throw Error('lost before');old=undefined;deleted++;if(remove==='after')throw Error('lost after');},
  entity(name){assert.equal(name,'scopeproof-review');return {
   async get(k){assert.equal(k,key);return structuredClone(current);},
   async set(k,v,o){assert.equal(k,key);assert.deepEqual(o,{keyPolicy:'FAIL_IF_EXISTS'});
     if(create==='competing'){current=wrap(run(old,'approve',{},B));throw Error('competing write');}
     if(current||create==='before')throw Error('failed create');
     current=structuredClone(v);created++;if(create==='after')throw Error('lost after');
   }
  };}
 };
 const io=createLegacyMigrationAdapter({kvs,assertMaintenance:async()=>{checks++;return typeof maintenance==='function'?maintenance(checks):maintenance;}});
 return {io,get old(){return old},get current(){return current},get created(){return created},get deleted(){return deleted},
   changeLegacy(){old=run(old,'approve',{note:'Concurrent legacy write'},B);},
   changeCes(){current=wrap(run(current.review,'approve',{note:'Concurrent CES write'},B));}};
}
test('Legacy migration: dry inspection detects copy, exact containment and divergence without writes',async()=>{
 const a=mock();assert.deepEqual(await inspectLegacyMigration(a.io,key),{status:'copy-required'});
 const r=make(),b=mock({legacy:r,ces:wrap(r)});assert.deepEqual(await inspectLegacyMigration(b.io,key),{status:'contained'});
 const c=mock({legacy:r,ces:wrap({...r,summary:'Different summary'})});assert.deepEqual(await inspectLegacyMigration(c.io,key),{status:'divergent'});
 for(const m of [a,b,c]){assert.equal(m.created,0);assert.equal(m.deleted,0);}
});
test('Legacy migration: exact history prefix recognizes later version, evidence, approval and scope',()=>{
 const old=make();let next=run(old,'publishVersion',{requirementId:'RQ-01',title:'Updated mandatory requirement'});
 next=run(next,'addEvidence',{requirementId:'RQ-01',title:'New passing evidence',result:'passed'},B);
 next=run(next,'approve');next=run(next,'addRequirement',{title:'Optional requirement',mandatory:false});
 assert.equal(legacyContainedInCes(old,next),true);
 assert.equal(legacyContainedInCes(next,old),false);
 const changed=structuredClone(next);changed.approvals[0].note='Changed historical note';assert.equal(legacyContainedInCes(old,changed),false);
 const wrong=structuredClone(next);wrong.requirements[0].mandatory=false;assert.equal(legacyContainedInCes(old,wrong),false);
});
test('Legacy migration: copy-only increments revision and keeps entire original history',async()=>{
 const m=mock(),old=structuredClone(m.old);
 assert.deepEqual(await migrateLegacyRecord(m.io,key),{status:'copied',legacyRetained:true});
 assert.deepEqual(m.old,old);assert.equal(m.current.review.revision,old.revision+1);
 assert.deepEqual({...m.current.review,revision:old.revision},old);
 assert.equal(summarize(m.current.review).status,'approved');assert.equal(m.created,1);assert.equal(m.deleted,0);
});
test('Legacy migration: retire verified contained copy and idempotent replay',async()=>{
 const m=mock(),old=structuredClone(m.old);
 assert.deepEqual(await migrateLegacyRecord(m.io,key,{cleanup:true}),{status:'legacy-retired',copied:true});
 assert.equal(m.old,undefined);assert.deepEqual({...m.current.review,revision:old.revision},old);
 assert.deepEqual(await migrateLegacyRecord(m.io,key,{cleanup:true}),{status:'legacy-absent'});
 assert.equal(m.created,1);assert.equal(m.deleted,1);
});
test('Legacy migration: retire historical prefix without overwriting authoritative CES',async()=>{
 const old=make(),next=run(old,'approve',{note:'New decision'},B),m=mock({legacy:old,ces:wrap(next)});
 assert.deepEqual(await migrateLegacyRecord(m.io,key,{cleanup:true}),{status:'legacy-retired',copied:false});
 assert.deepEqual(m.current,wrap(next));assert.equal(m.created,0);assert.equal(m.deleted,1);
});
test('Legacy migration: no exclusive maintenance means no copy or cleanup',async()=>{
 const m=mock({maintenance:false});await assert.rejects(migrateLegacyRecord(m.io,key,{cleanup:true}),/MAINTENANCE_REQUIRED/);
 assert.equal(m.created,0);assert.equal(m.deleted,0);
 const r=make(),n=mock({legacy:r,ces:wrap(r),maintenance:count=>count===1});
 await assert.rejects(migrateLegacyRecord(n.io,key,{cleanup:true}),/MAINTENANCE_REQUIRED/);assert.equal(n.deleted,0);
});
test('Legacy migration: divergent, older or redacted authoritative history is held',async()=>{
 const r=make();
 for(const next of [{...r,summary:'Other summary'},{...r,revision:r.revision-1}]){
  const m=mock({legacy:r,ces:wrap(next)});assert.deepEqual(await migrateLegacyRecord(m.io,key,{cleanup:true}),{status:'divergent'});assert.equal(m.deleted,0);
 }
 const next=run(r,'approve'),altered=structuredClone(next);altered.events[0].actor='privacy-erased';
 const m=mock({legacy:r,ces:wrap(altered)});assert.deepEqual(await migrateLegacyRecord(m.io,key,{cleanup:true}),{status:'divergent'});assert.equal(m.deleted,0);
});
test('Legacy migration: conditional create conflict or lost before never deletes legacy',async()=>{
 for(const create of ['competing','before']){
  const m=mock({create});assert.deepEqual(await migrateLegacyRecord(m.io,key,{cleanup:true}),{status:'copy-unconfirmed'});
  assert.ok(m.old);assert.equal(m.deleted,0);
 }
});
test('Legacy migration: lost create and delete responses require exact direct readback',async()=>{
 const a=mock({create:'after',remove:'after'});assert.deepEqual(await migrateLegacyRecord(a.io,key,{cleanup:true}),{status:'legacy-retired',copied:true});
 const b=mock({remove:'before'});assert.deepEqual(await migrateLegacyRecord(b.io,key,{cleanup:true}),{status:'cleanup-unconfirmed'});
 assert.ok(b.old);assert.ok(b.current);
});
test('Legacy migration: changed copy before cleanup is not removed',async()=>{
 const r=make(),m=mock({legacy:r,ces:wrap(r)});
 let checks=0;const io={...m.io,assertMaintenance:async()=>{if(++checks===2)m.changeLegacy();return true;}};
 assert.deepEqual(await migrateLegacyRecord(io,key,{cleanup:true}),{status:'legacy-changed'});assert.equal(m.deleted,0);
});
test('Legacy migration: changed CES receipt before cleanup is not overwritten',async()=>{
 const r=make(),m=mock({legacy:r,ces:wrap(r)});
 let checks=0;const io={...m.io,assertMaintenance:async()=>{if(++checks===2)m.changeCes();return true;}};
 assert.deepEqual(await migrateLegacyRecord(io,key,{cleanup:true}),{status:'ces-changed'});assert.equal(m.deleted,0);
 assert.equal(m.current.review.approvals.at(-1).note,'Concurrent CES write');
});
test('Legacy migration: malformed identities and wrong keys block all mutations',async()=>{
 const m=mock();await assert.rejects(migrateLegacyRecord(m.io,'foreign',{cleanup:true}),/MIGRATION_KEY/);
 await assert.rejects(inspectLegacyMigration(m.io,'foreign'),/MIGRATION_KEY/);
 const r=make(),n=mock({legacy:{...r,issueId:'2'}});
 await assert.rejects(migrateLegacyRecord(n.io,key,{cleanup:true}),/MIGRATION_IDENTITY/);
 assert.equal(n.created,0);assert.equal(n.deleted,0);
});
