import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { APP_ID, BOOTSTRAP_KEY } from '../src/privacy/fresh-installation.js';
import { assertRuntimeWriteAllowed, qaApproval } from '../src/privacy/runtime-write-gate.js';
import { auditAllowedForWriteMode } from '../src/privacy/actor-mode.js';
import { createAuthorizedCommand } from '../src/privacy/authorized-command.js';
const id='11111111-1111-4111-8111-111111111111',eid='22222222-2222-4222-8222-222222222222',project='42';
const context={environmentType:'STAGING',appAri:{appId:APP_ID,toString:()=>`ari:cloud:ecosystem::app/${APP_ID}`},environmentAri:{environmentId:eid},installationAri:{installationId:id,toString:()=>`ari:cloud:ecosystem::installation/${id}`}};
const env={SCOPEPROOF_PRIVACY_WRITE_MODE:'managed',SCOPEPROOF_ACTOR_MODE:'named',SCOPEPROOF_PRIVACY_MODE:'disabled',SCOPEPROOF_BOOTSTRAP_MODE:'disabled',SCOPEPROOF_MANAGED_QA_INSTALLATION:id,SCOPEPROOF_MANAGED_QA_PROJECT:project,SCOPEPROOF_MANAGED_QA_APPROVAL:qaApproval(id,eid,project)};
const receipt={revision:'0',token:id,payload:{schema:1,kind:'install-event',installationId:id,environmentId:eid,appId:APP_ID}};
const issue={projectId:project};
const blocked=/PRIVACY_RUNTIME_WRITE_BLOCKED/;
const input=(extra={})=>({context,env,issue,readReceipt:async key=>{assert.equal(key,BOOTSTRAP_KEY);return structuredClone(receipt)},...extra});
test('D4 exact isolated staging QA configuration and matching receipt permit preflight only',async()=>{await assertRuntimeWriteAllowed(input())});
test('D4 frozen, default staging, production and managed development deny before storage',async()=>{
 let calls=0;for(const [c,e] of [[context,{}],[context,{...env,SCOPEPROOF_PRIVACY_WRITE_MODE:'frozen'}],[{...context,environmentType:'PRODUCTION'},env],[{...context,environmentType:'PRODUCTION'},{}],[{...context,environmentType:'DEVELOPMENT'},env],[null,env]]) await assert.rejects(()=>assertRuntimeWriteAllowed(input({context:c,env:e,readReceipt:async()=>{calls++;return receipt}})),blocked);assert.equal(calls,0);
});
test('D4 staging opt-in is bound to app, installation, environment and Jira project',async()=>{
 let calls=0;for(const extra of [{context:{...context,appAri:{appId:'wrong'}}},{context:{...context,environmentAri:{environmentId:id}}},{context:{...context,installationAri:{installationId:eid,toString:()=>`ari:cloud:ecosystem::installation/${eid}`}}},{issue:{projectId:'43'}},{env:{...env,SCOPEPROOF_MANAGED_QA_APPROVAL:'wrong'}}]) await assert.rejects(()=>assertRuntimeWriteAllowed(input({...extra,readReceipt:async()=>{calls++;return receipt}})),blocked);assert.equal(calls,0);
});
test('D4 active or residual bootstrap, fixture, reporting and non-named mode deny',async()=>{
 for(const [k,v] of Object.entries({SCOPEPROOF_BOOTSTRAP_MODE:'initialize',SCOPEPROOF_BOOTSTRAP_APPROVAL:'old',SCOPEPROOF_BOOTSTRAP_INSTALLATION:id,SCOPEPROOF_PRIVACY_FIXTURE_INSTALLATION:id,SCOPEPROOF_PRIVACY_MODE:'fixture-managed',SCOPEPROOF_ACTOR_MODE:'minimal-candidate'})) await assert.rejects(()=>assertRuntimeWriteAllowed(input({env:{...env,[k]:v}})),blocked);
});
test('D4 receipt missing, mismatched, malformed or read failure denies',async()=>{
 for(const r of [null,{...receipt,token:'bad'},{...receipt,payload:{...receipt.payload,environmentId:id}},{...receipt,extra:true}])await assert.rejects(()=>assertRuntimeWriteAllowed(input({readReceipt:async()=>r})),blocked);
 await assert.rejects(()=>assertRuntimeWriteAllowed(input({readReceipt:async()=>{throw Error('PRIVATE_DATA')}})),e=>e.message==='PRIVACY_RUNTIME_WRITE_BLOCKED');
});
test('D4 ordinary development compatibility, no silent staging fallback',async()=>{
 await assertRuntimeWriteAllowed(input({context:{...context,environmentType:'DEVELOPMENT'},env:{}}));
 await assert.rejects(()=>assertRuntimeWriteAllowed(input({env:{SCOPEPROOF_PRIVACY_WRITE_MODE:'disabled'}})),blocked);
});
test('D4 managed mode excludes all scheduled diagnostic and fixture routes',()=>{
 for(const mode of ['inventory','inventory-candidate','legacy-inspection','residual-inspection','fixture-report','fixture-e2e','fixture-managed','fixture-transport','fixture-transport-classified',undefined])assert.equal(auditAllowedForWriteMode('managed',mode),false);
 assert.equal(auditAllowedForWriteMode('frozen','inventory'),true);assert.equal(auditAllowedForWriteMode('disabled','fixture-managed'),true);
});
test('D4 authorization before gate, gate before storage, payload never selects project',async()=>{
 let gates=0,writes=0; const deps={jiraIssue:async()=>issue,hasEditPermission:async()=>true,store:{command:async()=>{writes++}},authorizeWrite:async actual=>{assert.equal(actual,issue);gates++;throw Error('gate')}};
 const request={payload:{issueKey:'QA-1',projectId:'43',command:{}},context:{accountId:'synthetic:one'}};
 await assert.rejects(()=>createAuthorizedCommand({...deps,hasEditPermission:async()=>false})(request),/EDIT_PERMISSION_REQUIRED/);assert.equal(gates,0);
 await assert.rejects(()=>createAuthorizedCommand(deps)(request),/gate/);assert.equal(gates,1);assert.equal(writes,0);
 await createAuthorizedCommand({...deps,authorizeWrite:async actual=>assert.equal(actual,issue)})(request);assert.equal(writes,1);
});
test('D4 runtime resolver explicitly wires the gate and managed adapter',()=>{
 const src=readFileSync(new URL('../src/index.js',import.meta.url),'utf8');assert.match(src,/authorizeWrite:.*assertRuntimeWriteAllowed/);assert.match(src,/context:getAppContext\(\)/);assert.match(src,/managed:writeMode==='managed'/);assert.match(src,/readReceipt:key=>kvs\.entity/);
});
