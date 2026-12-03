import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {admitEvaluation} from '../src/privacy/evaluation-admission.js';
import {resolveJudgeAuthority} from '../src/privacy/judge-authority.js';
import {APP_ID} from '../src/privacy/fresh-installation.js';

const installationId='11111111-1111-4111-8111-111111111111';
const environmentId='22222222-2222-4222-8222-222222222222';
const entry={environmentType:'STAGING',installationId,environmentId,projectId:'100',projectKey:'QA',issueId:'200',issueKey:'QA-1',phase:'close',attestation:'terminal-close-only'};
const flag='SCOPEPROOF_EVALUATION_ADMISSION';
function fixture(){
 const runtime={environmentType:'STAGING',moduleKey:'main-resolver',appAri:{appId:APP_ID,toString:()=>`ari:cloud:ecosystem::app/${APP_ID}`},installationAri:{installationId,toString:()=>`ari:cloud:ecosystem::installation/${installationId}`},environmentAri:{environmentId}};
 const env={SCOPEPROOF_ACTOR_MODE:'named',SCOPEPROOF_BOOTSTRAP_MODE:'disabled',SCOPEPROOF_PRIVACY_MODE:'disabled',SCOPEPROOF_PRIVACY_WRITE_MODE:'frozen',SCOPEPROOF_JUDGE_AUTHORITY:JSON.stringify({schema:1,entries:[entry]}),[flag]:'staging-read-only'};
 const request={payload:{},context:{accountId:'synthetic-test-account',accountType:'licensed',environmentId,environmentType:'STAGING',extension:{type:'jira:issuePanel',issue:{id:'200',key:'QA-1'},project:{id:'100',key:'QA'}}}};
 const responses=[{ok:true,json:async()=>({id:'200',key:'QA-1',fields:{project:{id:'100',key:'QA'}}})},{ok:true,json:async()=>({permissions:{BROWSE_PROJECTS:{havePermission:true},EDIT_ISSUES:{havePermission:true}}})}];
 const calls=[];
 const deps={getContext:()=>runtime,getEnv:()=>env,route:(strings,...values)=>String.raw({raw:strings},...values),api:{asUser:()=>({requestJira:async path=>{calls.push(path);return responses.shift();}}),asApp:()=>{throw Error('unexpected asApp');}}};
 return {runtime,env,request,responses,calls,deps,run:()=>admitEvaluation(deps,request)};
}
const denied=f=>assert.rejects(f.run(),{message:'EVALUATION_ADMISSION_DENIED'});
test('D2C1 admits exact closed staging binding after two acting-user GETs; returns only synthetic capability',async()=>{
 const f=fixture(); const result=await f.run();
 assert.deepEqual(result,{schema:1,mode:'synthetic-evaluation',admitted:true,writesEnabled:false,releaseReady:false,rightsComplete:false,reportEligible:false});
 assert.deepEqual(f.calls,['/rest/api/3/issue/QA-1?fields=project','/rest/api/3/mypermissions?issueKey=QA-1&permissions=BROWSE_PROJECTS,EDIT_ISSUES']);
 assert.throws(()=>resolveJudgeAuthority(f.runtime,f.env),/JUDGE_AUTHORITY_BLOCKED/);
});
test('D2C1 missing opt-in, production, foreign app/install/env/module, conflicts and non-close phases deny before Jira',async()=>{
 for(const change of [f=>delete f.env[flag], f=>f.env[flag]='true', f=>f.runtime.environmentType='PRODUCTION',f=>f.runtime.appAri.appId='foreign',f=>f.runtime.installationAri.installationId='foreign',f=>f.runtime.environmentAri.environmentId='foreign',f=>f.runtime.moduleKey='scopeproof-project',f=>f.env.SCOPEPROOF_PRIVACY_WRITE_MODE='managed',f=>f.env.SCOPEPROOF_JUDGE_CAPTURE='enabled',f=>f.env.SCOPEPROOF_JUDGE_AUTHORITY=JSON.stringify({schema:1,entries:[{...entry,phase:'evaluate',attestation:'synthetic-only-no-restore-no-bypass'}]})]){
  const f=fixture();change(f);await denied(f);assert.deepEqual(f.calls,[]);
 }
});
test('D2C1 rejects payload identity, unauthenticated or nonlicensed users and wrong trusted issue/project context',async()=>{
 for(const change of [f=>f.request.payload={issueKey:'QA-1'},f=>f.request.payload={actor:'fake'},f=>delete f.request.context.accountId,f=>f.request.context.accountType='anonymous',f=>f.request.context.environmentId='foreign',f=>f.request.context.extension.type='jira:projectPage',f=>f.request.context.extension.issue.key='QA-2',f=>f.request.context.extension.issue.id='201',f=>f.request.context.extension.project.id='101',f=>f.request.context.extension.project.key='OTHER']){
  const f=fixture();change(f);await denied(f);assert.deepEqual(f.calls,[]);
 }
});
test('D2C1 denies inaccessible and mismatched Jira issue response before permission query',async()=>{
 for(const response of [{ok:false,status:404},{ok:true,json:async()=>({id:'201',key:'QA-1',fields:{project:{id:'100',key:'QA'}}})},{ok:true,json:async()=>({id:'200',key:'QA-1',fields:{project:{id:'101',key:'QA'}}})}]){
  const f=fixture();f.responses[0]=response;await denied(f);assert.equal(f.calls.length,1);
 }
});
test('D2C1 requires explicit true browse and edit permissions and sanitizes errors',async()=>{
 for(const response of [{ok:false,status:403},{ok:true,json:async()=>({permissions:{BROWSE_PROJECTS:{havePermission:true},EDIT_ISSUES:{havePermission:false}}})},{ok:true,json:async()=>({permissions:{EDIT_ISSUES:{havePermission:true}}})},{ok:true,json:async()=>({permissions:{BROWSE_PROJECTS:{havePermission:true},EDIT_ISSUES:{havePermission:'true'}}})},{ok:true,json:async()=>{throw Error('secret raw account');}}]){
  const f=fixture();f.responses[1]=response;await denied(f);assert.equal(f.calls.length,2);
 }
});
test('D2C1 rechecks authority after issue and permission responses',async()=>{
 const a=fixture();const issue=a.responses[0].json;a.responses[0].json=async()=>{delete a.env[flag];return issue();};await denied(a);assert.equal(a.calls.length,1);
 const b=fixture();const perms=b.responses[1].json;b.responses[1].json=async()=>{delete b.env[flag];return perms();};await denied(b);assert.equal(b.calls.length,2);
});
test('D2C1 resolver passes only trusted runtime and read-only dependencies; no storage or commands in admission',()=>{
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
 assert.match(read('src/index.js'),/resolver\.define\('evaluationAdmission', request => admitEvaluation\(\{api, route, getContext:getAppContext, getEnv:\(\)=>process\.env\}, request\)\)/);
 assert.doesNotMatch(read('src/privacy/evaluation-admission.js'),/\bkvs\b|asApp\(|createEvaluationSession|applyCatalogCommand|\.set\(|\.delete\(/);
});
