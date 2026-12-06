import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {admitPortableIssue} from '../src/portable/admission.js';
import {createPortableReviewSession} from '../src/portable/review-session.js';
const app='fd221aba-60e8-4fd4-adcb-60945734e765',installation='22222222-2222-4222-8222-222222222222',environment='24272123-a350-4a18-bf26-d80416888fa8';
const originalApp='74c7ab33-fea7-4061-9ecc-1cd5a1b898dc';
function fixture(){
 const runtime={environmentType:'DEVELOPMENT',moduleKey:'portable-resolver',appAri:{appId:app,toString(){return 'ari:cloud:ecosystem::app/'+this.appId}},installationAri:{installationId:installation,toString(){return 'ari:cloud:ecosystem::installation/'+this.installationId}},environmentAri:{environmentId:environment}};
 const request={payload:{},context:{accountId:'synthetic:actor',accountType:'licensed',environmentType:'DEVELOPMENT',environmentId:environment,extension:{type:'jira:issuePanel',issue:{id:'42',key:'QA-7'},project:{id:'3',key:'QA'}}}};
 const responses=[{ok:true,json:async()=>({id:'42',key:'QA-7',fields:{project:{id:'3',key:'QA'},summary:'private summary'}})},{ok:true,json:async()=>({permissions:{BROWSE_PROJECTS:{havePermission:true},EDIT_ISSUES:{havePermission:true}}})}];
 const calls=[];
 const deps={getContext:()=>runtime,route:(s,...v)=>String.raw({raw:s},...v),api:{asUser:()=>({requestJira:async(path,options)=>{calls.push([path,options]);return responses.shift()}}),asApp:()=>{throw Error('unexpected')}}};
 return {runtime,request,responses,calls,deps,run:()=>admitPortableIssue(deps,request)};
}
const denied=f=>assert.rejects(f.run(),{message:'PORTABLE_ACCESS_DENIED'});
test('Portable B2: exact acting-user read admission composes with arbitrary local review',async()=>{
 const f=fixture(),grant=await f.run();
 assert.deepEqual(f.calls,[['/rest/api/3/issue/42?fields=project',{method:'GET'}],['/rest/api/3/mypermissions?issueId=42&permissions=BROWSE_PROJECTS,EDIT_ISSUES',{method:'GET'}]]);
 assert.deepEqual(grant,{schema:1,mode:'portable-review',issue:{id:'42',key:'QA-7',projectId:'3',projectKey:'QA'},jiraWrites:false,persistence:false});
 const session=createPortableReviewSession(grant.issue);
 assert.equal(session.command({type:'addRequirement',expectedRevision:0,title:'Validate incoming payload'}).issueKey,'QA-7');
});
test('original app, mismatched production binding, foreign module and malformed runtime denied before Jira',async()=>{
 for(const modify of [f=>f.runtime.appAri.appId=originalApp,f=>{f.runtime.environmentType='PRODUCTION';f.request.context.environmentType='PRODUCTION'},f=>f.runtime.moduleKey='main-resolver',f=>f.runtime.installationAri.installationId='bad',f=>f.runtime.appAri.toString=()=> 'wrong',f=>f.runtime.environmentAri.environmentId='bad']){
  const f=fixture();modify(f);await denied(f);assert.equal(f.calls.length,0);
 }
});
test('Portable B2: payload and unauthenticated or mismatched resolver contexts denied',async()=>{
 for(const modify of [f=>f.request.payload={issueId:'42'},f=>f.request.payload={actor:'fake'},f=>f.request.context.accountId='',f=>f.request.context.accountType='anonymous',f=>f.request.context.environmentId='wrong',f=>f.request.context.extension.type='jira:projectPage',f=>f.request.context.extension.issue.id='42/other',f=>f.request.context.extension.issue.key='OTHER-7']){
  const f=fixture();modify(f);await denied(f);assert.equal(f.calls.length,0);
 }
});
test('Portable B2: inaccessible or changed issue identity denies before permission query',async()=>{
 for(const response of [{ok:false,status:404},{ok:true,json:async()=>({id:'43',key:'QA-7',fields:{project:{id:'3',key:'QA'}}})},{ok:true,json:async()=>({id:'42',key:'QA-7',fields:{project:{id:'4',key:'QA'}}})}]){
  const f=fixture();f.responses[0]=response;await denied(f);assert.equal(f.calls.length,1);
 }
});
test('Portable B2: both explicit permissions required; errors sanitized',async()=>{
 for(const response of [{ok:false},{ok:true,json:async()=>({permissions:{BROWSE_PROJECTS:{havePermission:true},EDIT_ISSUES:{havePermission:false}}})},{ok:true,json:async()=>({permissions:{EDIT_ISSUES:{havePermission:true}}})},{ok:true,json:async()=>({permissions:{BROWSE_PROJECTS:{havePermission:true},EDIT_ISSUES:{havePermission:'true'}}})},{ok:true,json:async()=>{throw Error('private identifier')}}]){
  const f=fixture();f.responses[1]=response;await denied(f);assert.equal(f.calls.length,2);
 }
});
test('Portable B2: changed account, issue or installation during awaits cannot grant admission',async()=>{
 for(const [index,modify] of [[0,f=>f.request.context.accountId='other'],[0,f=>f.request.context.extension.issue.id='43'],[1,f=>f.runtime.installationAri.installationId='44444444-4444-4444-8444-444444444444']]){
  const f=fixture(),json=f.responses[index].json;
  f.responses[index].json=async()=>{const data=await json();modify(f);return data};
  await denied(f);assert.equal(f.calls.length,index+1);
 }
});
test('Portable B2: registered development admits another issue; no fixed demo binding',async()=>{
 const f=fixture();
 f.request.context.extension.issue={id:'89',key:'QA-17'};
 f.responses[0].json=async()=>({id:'89',key:'QA-17',fields:{project:{id:'3',key:'QA'}}});
 const out=await f.run();assert.equal(out.issue.id,'89');assert.equal(out.issue.key,'QA-17');
});
test('Portable B2: independent resolver entry not wired into original runtime',()=>{
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
 const entry=read('src/portable/resolver.js'),admission=read('src/portable/admission.js');
 assert.match(entry,/resolver\.define\('portableAdmission'/);
 assert.doesNotMatch(entry+admission,/\bkvs\b|asApp\(|\.set\(|\.delete\(|console\./);
 assert.doesNotMatch(read('manifest.yml')+read('src/index.js'),/portableAdmission|portable\/resolver/);
});

test('Portable B5: other well-formed app, development environment and staging denied before Jira',async()=>{
 for(const modify of [f=>f.runtime.appAri.appId='11111111-1111-4111-8111-111111111111',f=>{f.runtime.environmentAri.environmentId='33333333-3333-4333-8333-333333333333';f.request.context.environmentId=f.runtime.environmentAri.environmentId},f=>{f.runtime.environmentType='STAGING';f.request.context.environmentType='STAGING';f.runtime.environmentAri.environmentId='b0e8bd25-2a61-4a8b-af19-b4cd9c678ede';f.request.context.environmentId=f.runtime.environmentAri.environmentId}]){
  const f=fixture();modify(f);await denied(f);assert.equal(f.calls.length,0);
 }
});


const rr01Production =
 'b5eb00a3-ed77-4512-874a-7ab199eff874';

function rr01SetEnvironment(f, type, id) {
 f.runtime.environmentType = type;
 f.runtime.environmentAri.environmentId = id;
 f.request.context.environmentType = type;
 f.request.context.environmentId = id;
}

test('RR-01: exact production binding permits acting-user admission', async () => {
 const f = fixture();

 rr01SetEnvironment(f, 'PRODUCTION', rr01Production);

 const grant = await f.run();

 assert.deepEqual(grant, {
  schema: 1,
  mode: 'portable-review',
  issue: {
   id: '42',
   key: 'QA-7',
   projectId: '3',
   projectKey: 'QA'
  },
  jiraWrites: false,
  persistence: false
 });

 assert.deepEqual(f.calls, [
  [
   '/rest/api/3/issue/42?fields=project',
   { method: 'GET' }
  ],
  [
   '/rest/api/3/mypermissions?issueId=42&permissions=BROWSE_PROJECTS,EDIT_ISSUES',
   { method: 'GET' }
  ]
 ]);
});

test('RR-01: invalid environment combinations fail before Jira', async () => {
 const cases = [
  ['PRODUCTION', environment],
  ['DEVELOPMENT', rr01Production],
  ['PRODUCTION', '11111111-1111-4111-8111-111111111111'],
  ['STAGING', 'b0e8bd25-2a61-4a8b-af19-b4cd9c678ede'],
  ['STAGING', rr01Production],
  ['UNKNOWN', rr01Production],
  ['production', rr01Production],
  ['constructor', rr01Production],
  [undefined, rr01Production]
 ];

 for (const [type, id] of cases) {
  const f = fixture();

  rr01SetEnvironment(f, type, id);

  await denied(f);
  assert.equal(f.calls.length, 0);
 }
});

test('RR-01: production denies foreign app and mismatched context', async () => {
 const mutations = [
  f => f.runtime.appAri.appId = originalApp,
  f => f.request.context.environmentId = environment,
  f => f.request.context.environmentType = 'DEVELOPMENT',
  f => f.request.context.accountType = 'anonymous',
  f => f.request.payload = { issueId: '42' },
  f => f.runtime.moduleKey = 'foreign-module'
 ];

 for (const mutate of mutations) {
  const f = fixture();

  rr01SetEnvironment(f, 'PRODUCTION', rr01Production);
  mutate(f);

  await denied(f);
  assert.equal(f.calls.length, 0);
 }
});

test('RR-01: production retains strict Jira permission checks', async () => {
 for (const permission of ['BROWSE_PROJECTS', 'EDIT_ISSUES']) {
  const f = fixture();

  rr01SetEnvironment(f, 'PRODUCTION', rr01Production);

  f.responses[1].json = async () => ({
   permissions: {
    BROWSE_PROJECTS: { havePermission: true },
    EDIT_ISSUES: { havePermission: true },
    [permission]: { havePermission: false }
   }
  });

  await denied(f);
  assert.equal(f.calls.length, 2);
 }
});

test('RR-01: environment change during authorization fails closed', async () => {
 for (const index of [0, 1]) {
  const f = fixture();

  rr01SetEnvironment(f, 'PRODUCTION', rr01Production);

  const json = f.responses[index].json;

  f.responses[index].json = async () => {
   const data = await json();

   rr01SetEnvironment(f, 'DEVELOPMENT', environment);

   return data;
  };

  await denied(f);
  assert.equal(f.calls.length, index + 1);
 }
});
