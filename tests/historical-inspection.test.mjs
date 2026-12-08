import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {APP_ID} from '../src/privacy/fresh-installation.js';
import {blankReview,applyCommand} from '../src/domain.js';
import {observeHistoricalInstallation,INSPECTION_SETTING} from '../src/privacy/historical-inspection-core.js';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const now=Date.UTC(2026,11,8),actor='private-account-test-123',clone=x=>structuredClone(x);
function fixture(type='STAGING',n=1){
 const i={installationId:id(n),toString:()=> 'ari:cloud:ecosystem::installation/'+id(n)};
 const c={environmentType:type,moduleKey:'scopeproof-privacy-audit',appVersion:'2.34.0',invocationId:id(90),
 appAri:{appId:APP_ID,toString:()=> 'ari:cloud:ecosystem::app/'+APP_ID},environmentAri:{environmentId:id(99),toString:()=> 'ari:cloud:ecosystem::environment/'+APP_ID+'/'+id(99)},
 installationAri:i,installation:{ari:i,contexts:[{resourceOwner:'jira',cloudId:id(n+10)}]}};
 const cfg={schema:1,environmentType:type,environmentId:id(99),issuedAt:now-1,expiresAt:now+60000,
 entries:Array.from({length:type==='DEVELOPMENT'?1:3},(_,j)=>({label:type==='DEVELOPMENT'?'D1':'S'+(j+1),installationId:id(j+1),cloudId:id(j+11)}))};
 const env={SCOPEPROOF_ACTOR_MODE:'named',SCOPEPROOF_BOOTSTRAP_MODE:'disabled',SCOPEPROOF_PRIVACY_MODE:'disabled',SCOPEPROOF_PRIVACY_WRITE_MODE:'frozen',[INSPECTION_SETTING]:JSON.stringify(cfg)};
 const stores={kvs:new Map(),ces:new Map(),job:new Map()},hidden=new Set(),calls=[];let onRead=()=>{},time=now;
 const store=s=>({async get(k){calls.push(['get',s,k]);onRead(s,k);return clone(stores[s].get(k));},
 query(){const q={index(){return q;},limit(){return q;},cursor(){throw Error('unexpected cursor');},async getMany(){calls.push(['query',s]);return {results:[...stores[s].keys()].filter(k=>!hidden.has(s+':'+k)).map(key=>({key}))};}};return q;}});
 const kvs={...store('kvs'),entity:n=>store(n==='scopeproof-review'?'ces':'job')};
 const run=()=>observeHistoricalInstallation({kvs,getContext:()=>c,getEnv:()=>env,clock:()=>time});
 return {c,cfg,env,stores,hidden,calls,run,onRead:fn=>onRead=fn,time:v=>time=v};
}
function seed(m){
 let r=blankReview({id:'123',key:'ABC-1',summary:'Private test content',projectId:'10',projectKey:'ABC'});
 r=applyCommand(r,{type:'addRequirement',title:'Automated tests pass',mandatory:true,expectedRevision:0},actor);
 m.stores.ces.set('review:123',{review:r,revision:String(r.revision),token:id(51),projectId:r.projectId,issueKey:r.issueKey});
 m.stores.kvs.set('review:123',clone(r));m.hidden.add('ces:review:123');
 m.stores.job.set('privacy-control:v1:reviews',{revision:'1',token:id(52),payload:{schema:1,phase:'open',keys:['review:123']}});
 m.stores.job.set('privacy-schedule:v1:ledger',{revision:'1',token:id(53),payload:{phase:'pending',actions:[{accountId:actor,status:'closed'}]}});
 m.stores.job.set('unclassified-secret-key',{value:'unclassified-private-value'});
}
test('R65I4: stable bounded reads count historical copies and pending observations without disclosure',async()=>{
 const m=fixture();seed(m);const before=clone(m.stores),r=await m.run();
 assert.equal(r.status,'observed');assert.equal(r.label,'S1');assert.equal(r.counts.reviewCopies,2);
 assert.equal(r.counts.namedReviewCopies,2);assert.equal(r.counts.observedDistinctNamedActors,1);
 assert.equal(r.counts.unlistedPresent,1);assert.equal(r.counts.unexpectedKeys,1);assert.equal(r.counts.schedulePhase,'pending');assert.equal(r.counts.scheduleActionEntries,1);
 assert.equal(r.completeInstallation,false);assert.equal(r.reportEligible,false);assert.equal(r.pendingActionsVerified,false);
 assert.deepEqual(m.stores,before);assert.equal(m.calls.some(c=>c[0]==='get'&&c[2]==='unclassified-secret-key'),false);
 for(const s of [actor,'ABC-1','unclassified-secret-key','Private test content','unclassified-private-value'])assert.equal(JSON.stringify(r).includes(s),false);
});
test('R65I4: all four intended scopes isolated; production, foreign identity and expired authority held before storage',async()=>{
 for(const [type,n,label] of [['DEVELOPMENT',1,'D1'],['STAGING',1,'S1'],['STAGING',2,'S2'],['STAGING',3,'S3']]){
  const m=fixture(type,n),r=await m.run();assert.equal(r.label,label);assert.equal(r.completeInstallation,false);
 }
 for(const change of [m=>m.c.environmentType='PRODUCTION',m=>m.c.installation.contexts[0].cloudId=id(88),m=>m.time(now+60000),m=>delete m.env[INSPECTION_SETTING],m=>m.env.SCOPEPROOF_PRIVACY_WRITE_MODE='managed']){
  const m=fixture();change(m);assert.equal((await m.run()).status,'held');assert.equal(m.calls.length,0);
 }
});
test('R65I4: unstable snapshot or changed authority returns no partial counts',async()=>{
 const m=fixture();seed(m);let n=0;m.onRead((s,k)=>{if(s==='ces'&&k==='review:123'&&++n===2)m.stores.ces.get(k).token=id(88);});
 assert.equal((await m.run()).counts,null);
 const p=fixture();p.onRead(()=>{delete p.env[INSPECTION_SETTING];});assert.equal((await p.run()).counts,null);
});
test('R65I4: separate manifest changes only three handlers; no historical writer or API in entrypoint',()=>{
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
 assert.equal(read('competition/manifest.historical-inspection.yml'),read('manifest.yml').replace('handler: privacy/forge-installation.handler','handler: privacy/historical-inspection.installation').replace('handler: privacy/forge-audit.handler','handler: privacy/historical-inspection.scheduled').replace('handler: index.handler','handler: privacy/historical-inspection.handler'));
 const s=read('src/privacy/historical-inspection.js');assert.match(s,/resolver\.define\(name,held\)/);assert.match(s,/export const installation=held/);
 assert.doesNotMatch(s,/forge-audit|forge-installation|asApp|requestJira|\.set\(|\.delete\(|\.transact\(/);
 const core=read('src/privacy/historical-inspection-core.js');assert.doesNotMatch(core,/kvs\.(set|delete|transact)|reportPersonalData|requestJira/);
});
