import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {APP_ID} from '../src/privacy/fresh-installation.js';
import {STAGING_AUTHORITY as K,STAGING_CLOSE_AUTHORITY as C,d35StagingSelected,admitD35Staging,d35TargetMatches} from '../src/privacy/d35-staging-authority.js';
const I='11111111-1111-4111-8111-111111111111',E='22222222-2222-4222-8222-222222222222',I2='33333333-3333-4333-8333-333333333333';
const entry={installationId:I,environmentId:E,projectId:'42',projectKey:'QA',issues:[{id:'1',key:'QA-1'},{id:'2',key:'QA-2'}],phase:'evaluate',commit:'a'.repeat(40),buildDigest:'b'.repeat(64),version:'1.2.3',approvalRef:'D35-SYNTHETIC-001'};
const encode=entries=>JSON.stringify({schema:1,entries});
const env=(entries=[entry])=>({SCOPEPROOF_ACTOR_MODE:'named',SCOPEPROOF_BOOTSTRAP_MODE:'disabled',SCOPEPROOF_PRIVACY_MODE:'disabled',SCOPEPROOF_PRIVACY_WRITE_MODE:'frozen',[K]:encode(entries)});
const context=(installationId=I,moduleKey='scopeproof-issue')=>({environmentType:'STAGING',moduleKey,appAri:{appId:APP_ID,toString:()=>`ari:cloud:ecosystem::app/${APP_ID}`},installationAri:{installationId,toString:()=>`ari:cloud:ecosystem::installation/${installationId}`},environmentAri:{environmentId:E}});
const request=(v=env(),c=context(),operation='command',verifyDeployment=async()=>true)=>({env:v,context:c,operation,verifyDeployment});
const denied=r=>assert.rejects(()=>admitD35Staging(r),{message:'D35_STAGING_AUTHORITY_BLOCKED'});
const issue={id:'1',key:'QA-1',projectId:'42',projectKey:'QA'};
test('D35 E1: absence inert; explicit malformed selector still claims exclusive selection',async()=>{
 assert.equal(d35StagingSelected({}),false);assert.equal(d35StagingSelected({[K]:''}),true);assert.equal(d35StagingSelected({[C]:undefined}),true);
 let calls=0;for(const v of [{},{...env(),[K]:''},{...env(),[K]:undefined}])await denied(request(v,context(),'command',async()=>{calls++;return true;}));
 assert.equal(calls,0);
});
test('D35 E1: exact staging admission requires separate deployment verifier and grants no writes',async()=>{
 let calls=0;const a=await admitD35Staging(request(env(),context(),'command',async b=>{calls++;assert.equal(b.buildDigest,entry.buildDigest);assert.equal(b.approvalRef,entry.approvalRef);return true;}));
 assert.equal(calls,1);assert.equal(a.installationId,I);assert.equal(a.version,entry.version);
 for(const k of ['writesEnabled','releaseReady','reportEligible','rightsComplete','completeInstallation'])assert.equal(a[k],false);
 assert.ok(Object.isFrozen(a)&&Object.isFrozen(a.issues)&&Object.isFrozen(a.issues[0]));assert.equal(d35TargetMatches(a,issue),true);
 await denied({...request(),verifyDeployment:undefined});await denied(request(env(),context(),'command',async()=>false));
});
test('D35 E1: production, development, foreign app/environment/installation and ARI rejected before verifier',async()=>{
 let calls=0;const c=context();for(const x of [{...c,environmentType:'PRODUCTION'},{...c,environmentType:'DEVELOPMENT'},context(I2),{...c,environmentAri:{environmentId:I2}},{...c,appAri:{appId:I2,toString:()=>I2}},{...c,installationAri:{installationId:I,toString:()=>I}},null])await denied(request(env(),x,'command',async()=>{calls++;return true;}));assert.equal(calls,0);
});
test('D35 E1: conflicting previous modes and missing safety baseline denied',async()=>{
 for(const k of ['SCOPEPROOF_JUDGE_AUTHORITY','SCOPEPROOF_CATALOG_QA_MODE','SCOPEPROOF_MANAGED_QA_PROJECT','SCOPEPROOF_E1_INSPECT','SCOPEPROOF_OFFLINE_QA'])await denied(request({...env(),[k]:'disabled'}));
 for(const k of ['SCOPEPROOF_ACTOR_MODE','SCOPEPROOF_PRIVACY_MODE','SCOPEPROOF_PRIVACY_WRITE_MODE','SCOPEPROOF_BOOTSTRAP_MODE']){const v=env();delete v[k];await denied(request(v));}
});
test('D35 E1: bounded closed config rejects malformed entries, duplicate keys and ambiguous issue identities',async()=>{
 for(const e of [{...entry,extra:true},{...entry,commit:'a'},{...entry,buildDigest:'z'.repeat(64)},{...entry,version:'latest'},{...entry,approvalRef:''},{...entry,issues:[]},{...entry,issues:[entry.issues[0],entry.issues[0]]},{...entry,issues:[{id:'1',key:'OTHER-1'}]},{...entry,issues:[{id:1,key:'QA-1'}]},{...entry,phase:'close'}])await denied(request(env([e])));
 for(const v of [encode([entry,entry]),' '.concat(encode([entry])),'{"schema":1,"schema":1,"entries":'+JSON.stringify([entry])+'}','x'.repeat(32769)])await denied(request({...env(),[K]:v}));
});
test('D35 E1: phases and actual manifest modules admit only designated operation',async()=>{
 const phases={capture:'scopeproof-install-capture',prepare:'scopeproof-privacy-audit',open:'scopeproof-privacy-audit',observe:'scopeproof-privacy-audit'};
 for(const [phase,module] of Object.entries(phases)){const v=env([{...entry,phase}]);assert.equal((await admitD35Staging(request(v,context(I,module),phase))).phase,phase);await denied(request(v,context(),'command'));await denied(request(v,context(),phase));}
 for(const name of ['getReview','command','listReviews'])assert.equal((await admitD35Staging(request(env(),context(),name))).operation,name);
 await denied(request(env(),context(I,'scopeproof-privacy-audit'),'command'));await denied(request(env(),context(),'unknown'));
});
test('D35 E1: independent close overrides invalid evaluation and never allows ordinary access',async()=>{
 const v={...env(),[K]:'invalid',[C]:encode([{...entry,phase:'close',approvalRef:'D35-CLOSE-001'}])};
 const a=await admitD35Staging(request(v,context(I,'scopeproof-privacy-audit'),'close'));assert.equal(a.phase,'close');assert.equal(a.writesEnabled,false);
 await denied(request(v));await denied(request({...env(),[C]:'invalid'}));await denied(request(v,context(),'close'));assert.equal(d35TargetMatches(a,issue),false);
 const only={...v};delete only[K];assert.equal((await admitD35Staging(request(only,context(I,'scopeproof-privacy-audit'),'close'))).phase,'close');
});
test('D35 E1: same logical issue ids scoped independently by installation and exact target',async()=>{
 const v=env([entry,{...entry,installationId:I2,projectId:'43',projectKey:'SECOND',issues:[{id:'1',key:'SECOND-1'}]}]);
 const a=await admitD35Staging(request(v,context(I2)));
 assert.equal(d35TargetMatches(a,issue),false);assert.equal(d35TargetMatches(a,{...issue,projectId:'43',projectKey:'SECOND',key:'SECOND-1'}),true);
 const b=await admitD35Staging(request());for(const k of ['id','key','projectId','projectKey'])assert.equal(d35TargetMatches(b,{...issue,[k]:'wrong'}),false);
});
test('D35 E1: authority and context rechecked after async verification; error sanitized',async()=>{
 for(const kind of ['close','retarget','context']){const v=env(),c=context();await denied(request(v,c,'command',async()=>{if(kind==='close')v[C]=encode([{...entry,phase:'close'}]);if(kind==='retarget')v[K]=encode([{...entry,buildDigest:'c'.repeat(64)}]);if(kind==='context')c.moduleKey='scopeproof-privacy-audit';return true;}));}
 await denied(request(env(),context(),'command',async()=>{throw Error('PRIVATE-SENTINEL');}));
});
test('D35 E1: live authority and minimal actor activation remain unwired',()=>{
 for(const p of ['src/index.js','src/privacy/forge-audit.js','src/privacy/forge-installation.js'])assert.doesNotMatch(readFileSync(new URL('../'+p,import.meta.url),'utf8'),/d35-staging-authority|SCOPEPROOF_D35_STAGING_/);
 assert.match(readFileSync(new URL('../src/privacy/actor-mode.js',import.meta.url),'utf8'),/MINIMAL_LIVE_ACTIVATION_NOT_APPROVED/);
});
