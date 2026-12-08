import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign,createHash} from 'node:crypto';
import {APP_ID} from '../src/privacy/fresh-installation.js';
import {RECEIPT,CONTROL} from '../src/privacy/judge-release-core.js';
import {createJudgeReleaseEntrypoints} from '../src/privacy/judge-release-entry.js';
import {createJudgeReleaseAuthorityProvider} from '../src/privacy/judge-release-authority.js';
const uid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const digest='a'.repeat(64), clone=x=>structuredClone(x), JOB='scopeproof-privacy-job', REVIEW='scopeproof-review';
function setup(n=1){
 const installationAri={installationId:uid(n),toString:()=> 'ari:cloud:ecosystem::installation/'+uid(n)};
 const context={environmentType:'PRODUCTION',moduleKey:'scopeproof-install-capture',invocationId:uid(50),appVersion:'1.0.0',
  appAri:{appId:APP_ID,toString:()=> 'ari:cloud:ecosystem::app/'+APP_ID},installationAri,
  environmentAri:{environmentId:uid(99),toString:()=> 'ari:cloud:ecosystem::environment/'+APP_ID+'/'+uid(99)},
  installation:{ari:installationAri,contexts:[{resourceOwner:'jira',cloudId:uid(n+100)}]}};
 const stores={[JOB]:new Map(),[REVIEW]:new Map()},ordinary=new Map(),permissions={admin:true,edit:true,browse:true};
 let writes=0,release=true,fresh=true,beforeTx=null,loseResponse=false;
 const calls=[];
 class Filter{conditions=[];and(k,v){this.conditions.push([k,v]);return this;}}
 const FilterConditions={equalTo:v=>({eq:v}),notExists:()=>({missing:true})};
 const query=map=>({index(){return this;},limit(){return this;},async getMany(){return {results:[...map.keys()].map(key=>({key}))};}});
 const kvs={async get(k){return clone(ordinary.get(k));},query:()=>query(ordinary),entity:name=>({get:async k=>{calls.push([name,k]);return clone(stores[name].get(k));},query:()=>query(stores[name])}),transact(){
  const ops=[],tx={check(k,o){ops.push({k,o});return tx;},set(k,v,o){ops.push({k,v,o});return tx;},async execute(){
   if(beforeTx){const fn=beforeTx;beforeTx=null;fn();}
   for(const {k,o} of ops){const r=stores[o.entityName].get(k);if(!o.conditions.conditions.every(([f,p])=>p.missing?r?.[f]===undefined:r?.[f]===p.eq))throw Error('conflict');}
   for(const {k,v,o} of ops)if(v!==undefined){stores[o.entityName].set(k,clone(v));writes++;}
   if(loseResponse){loseResponse=false;throw Error('lost response');}
  }};return tx;
 }};
 const route=(parts,...values)=>parts.reduce((s,p,i)=>s+p+(i<values.length?values[i]:''),'');
 const response=(body,status=200)=>({ok:status===200,status,json:async()=>body});
 const api={asUser:()=>({requestJira:async p=>{
  if(p.includes('mypermissions'))return response({permissions:{ADMINISTER:{havePermission:permissions.admin},BROWSE_PROJECTS:{havePermission:permissions.browse},EDIT_ISSUES:{havePermission:permissions.edit}}});
  if(p.includes('/project/'))return response({id:'10',key:'ABC'});
  if(!permissions.browse)return response({},403);
  const second=p.includes('ABC-2')||p.includes('/124?');
  return response({id:second?'124':'123',key:second?'ABC-2':'ABC-1',fields:{project:{id:'10',key:'ABC'},summary:'never-persist-this-summary'}});
 }})};
 const deps={kvs,Filter,FilterConditions,api,route},opts={deps,getContext:()=>context,authorizeRelease:async()=>release,authorizeFresh:async()=>fresh,policyDigest:digest};
 const authority=Object.freeze({authorizeRelease:opts.authorizeRelease,authorizeFresh:opts.authorizeFresh,policyDigest:digest});
 const env={SCOPEPROOF_ACTOR_MODE:'named',SCOPEPROOF_BOOTSTRAP_MODE:'disabled',SCOPEPROOF_PRIVACY_MODE:'disabled',SCOPEPROOF_PRIVACY_WRITE_MODE:'frozen',SCOPEPROOF_JUDGE_RELEASE:'judge-v1'};
 let provider=authority;
 const core=createJudgeReleaseEntrypoints({deps,getContext:()=>context,getEnv:()=>env,getAuthority:()=>provider});
 const event={id:uid(n),app:{id:APP_ID,version:'1.0.0'},environment:{id:uid(99)},installerAccountId:'never-persist-installer'};
 return {context,stores,ordinary,permissions,opts,core,event,calls,env,authority,useAuthority:v=>{provider=v;},withdraw:()=>{provider=null;},writes:()=>writes,setRelease:v=>release=v,setFresh:v=>fresh=v,
  beforeTx:fn=>beforeTx=fn,lose:()=>loseResponse=true,
  capture:()=>{context.moduleKey='scopeproof-install-capture';return core.installation(event);},
  invoke:(op,p,account='licensed-test-actor')=>{context.moduleKey='scopeproof-project';return core.resolve(op,{payload:p,context:{accountId:account,accountType:'licensed'}});}};
}

const now=Date.UTC(2026,11,8);
const h=x=>createHash('sha256').update(x).digest('hex');
function signedSettings({change=()=>{},sameKey=false}={}){
 const r=generateKeyPairSync('ed25519'),p=sameKey?r:generateKeyPairSync('ed25519');
 const notice='Synthetic test notice, not a real privacy approval. Rights, retention and reporting are mocked in this fixture.';
 const s={schema:1,appId:APP_ID,environmentId:uid(99),version:'1.0.0',commit:'a'.repeat(40),
 artifactDigest:'b'.repeat(64),operationalEvidenceDigest:'c'.repeat(64),privacyEvidenceDigest:'d'.repeat(64),
 policyNotice:notice,policyDigest:h(notice),issuedAt:now-1000,expiresAt:now+60000,
 excludedInstallationIds:[uid(10),uid(11),uid(12),uid(13)],
 provenance:{noPriorProductionInstallations:true,noPendingRecovery:true,noRelinkDuringEvaluation:true,exclusiveProductionWriter:true,rolloutBoundaryVerified:true,freeBudgetReviewed:true},
 disposition:{newAccountReporting:'not-required-reviewed',historicalReporting:'resolved-reviewed',rightsProcedure:'reviewed-approved',retentionPolicy:'reviewed-approved',otherCopies:'reviewed-approved',noticeApproved:'reviewed-approved',budgetReviewed:'reviewed-approved'}};
 change(s);const statement=JSON.stringify(s);
 const env={D35_JUDGE_RELEASE:JSON.stringify({statement,releaseSignature:sign(null,Buffer.from('scopeproof-judge-release-v1\n'+statement),r.privateKey).toString('base64url'),privacySignature:sign(null,Buffer.from('scopeproof-judge-privacy-v1\n'+statement),p.privateKey).toString('base64url')}),
 D35_JUDGE_RELEASE_PUBLIC:r.publicKey.export({type:'spki',format:'pem'}),D35_JUDGE_PRIVACY_PUBLIC:p.publicKey.export({type:'spki',format:'pem'})};
 return {s,env};
}
const id={appId:APP_ID,environmentId:uid(99),installationId:uid(1),cloudId:uid(101)};
test('R65I2: actual signed provider is held without complete dual approval',()=>{
 const {env}=signedSettings();
 const p=createJudgeReleaseAuthorityProvider({getEnv:()=>env,clock:()=>now});
 assert.ok(p());delete env.D35_JUDGE_PRIVACY_PUBLIC;assert.equal(p(),null);
 assert.equal(createJudgeReleaseAuthorityProvider({getEnv:()=>({}),clock:()=>now})(),null);
 const duplicate=signedSettings({sameKey:true});assert.equal(createJudgeReleaseAuthorityProvider({getEnv:()=>duplicate.env,clock:()=>now})(),null);
});
test('R65I2: tampered signature, invalid privacy, recovery and expiry cannot grant authority',()=>{
 for(const change of [s=>s.disposition.historicalReporting='pending',s=>s.disposition.newAccountReporting='required',s=>s.provenance.noPendingRecovery=false,s=>s.policyDigest='0'.repeat(64),s=>s.expiresAt=now,s=>s.issuedAt=now+1]){
  const {env}=signedSettings({change});assert.equal(createJudgeReleaseAuthorityProvider({getEnv:()=>env,clock:()=>now})(),null);
 }
 const {env}=signedSettings();const e=JSON.parse(env.D35_JUDGE_RELEASE);e.statement=e.statement.replace('1.0.0','1.0.1');env.D35_JUDGE_RELEASE=JSON.stringify(e);
 assert.equal(createJudgeReleaseAuthorityProvider({getEnv:()=>env,clock:()=>now})(),null);
});
test('R65I2: signed authority pins version, environment, policy, exclusions and freshness phases',async()=>{
 const {env,s}=signedSettings();const p=createJudgeReleaseAuthorityProvider({getEnv:()=>env,clock:()=>now}),a=p();
 assert.equal(p(),a);assert.equal(await a.authorizeRelease(id,'resolver','1.0.0',s.policyDigest),true);
 for(const bad of [{...id,installationId:uid(10)},{...id,environmentId:uid(88)},{...id,cloudId:'fake'},{...id,extra:true}])assert.equal(await a.authorizeFresh(bad,'capture','1.0.0'),false);
 assert.equal(await a.authorizeFresh(id,'resolver','1.0.0'),false);
 assert.equal(await a.authorizeFresh(id,'capture','1.0.1'),false);
 assert.equal(await a.authorizeRelease(id,'resolver','1.0.0','0'.repeat(64)),false);
 delete env.D35_JUDGE_RELEASE;assert.equal(await a.authorizeFresh(id,'capture','1.0.0'),false);assert.equal(p(),null);
});
test('R65I2: expiration and backward clock hold existing authority',async()=>{
 const {env,s}=signedSettings();let time=now;const p=createJudgeReleaseAuthorityProvider({getEnv:()=>env,clock:()=>time}),a=p();
 time=s.expiresAt;assert.equal(await a.authorizeRelease(id,'resolver','1.0.0',s.policyDigest),false);assert.equal(p(),null);
 time=now;assert.equal(p(),null);
});
test('R65I2: composed signed provider captures unknown installation, displays exact notice and gates activation',async()=>{
 const {env,s}=signedSettings(),m=setup();Object.assign(m.env,env);
 const getAuthority=createJudgeReleaseAuthorityProvider({getEnv:()=>m.env,clock:()=>now});
 const d=createJudgeReleaseEntrypoints({deps:m.opts.deps,getContext:m.opts.getContext,getEnv:()=>m.env,getAuthority});
 const invoke=(op,p)=>{m.context.moduleKey='scopeproof-project';return d.resolve(op,{payload:p,context:{accountId:'licensed-test-actor',accountType:'licensed'}});};
 await d.installation(m.event);
 assert.deepEqual(await invoke('getEvaluationStatus',{}),{state:'pending',canStart:true,policyDigest:s.policyDigest,policyNotice:s.policyNotice});
 await assert.rejects(invoke('startEvaluation',{syntheticOnly:true,policyDigest:'0'.repeat(64)}));
 await invoke('startEvaluation',{syntheticOnly:true,policyDigest:s.policyDigest});
 assert.deepEqual(await invoke('getEvaluationStatus',{}),{state:'active',canStart:false,canClose:true,policyDigest:s.policyDigest,policyNotice:s.policyNotice});
 await invoke('command',{issueKey:'ABC-1',command:{type:'addRequirement',title:'Automated tests pass',mandatory:true,expectedRevision:0}});
 const saved=await invoke('getReview',{issueKey:'ABC-1'});assert.equal(saved.review.revision,1);
 assert.equal(JSON.stringify([...m.stores[JOB]]).includes('licensed-test-actor'),false);
 const before=m.writes();delete m.env.D35_JUDGE_RELEASE;assert.deepEqual(await invoke('getEvaluationStatus',{}),{state:'held',canStart:false});assert.equal(m.writes(),before);
});
