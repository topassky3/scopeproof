import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('D35 R65G: QA manifest differs only in the three handler targets',()=>{
 const base=read('manifest.yml'),candidate=read('competition/manifest.qa.yml');
 assert.equal(candidate,base.replace('handler: privacy/forge-installation.handler','handler: privacy/competition-qa.installation').replace('handler: privacy/forge-audit.handler','handler: privacy/competition-qa.scheduled').replace('handler: index.handler','handler: privacy/competition-qa.handler'));
 const wrapper=read('src/privacy/competition-qa.js');
 assert.match(wrapper,/getEnv:\(\)=>process\.env/);
 assert.match(wrapper,/export const handler=resolver\.getDefinitions\(\)/);
 assert.doesNotMatch(wrapper,/forge-audit|forge-installation|\.\/index|judge-runtime|createReviewStore/);
 assert.match(read('src/privacy/d35-hosted-dispatch.js'),/export function hostedD35Authority\(\)\{return null;\}/);
});
test('D35 R65G: pending review, list and command results are fenced by QA administration epoch',()=>{
 const s=read('src/app/App.tsx'),p=read('src/app/NativeQaAdmin.tsx');
 assert.match(s,/qaEpoch\.current\+\+/);
 assert.match(s,/epoch===qaEpoch\.current\)setList/);
 assert.equal((s.match(/epoch!==qaEpoch\.current/g)||[]).length>=2,true);
 assert.match(p,/finally\{if\(mutating\)onInvalidate\(\)/);
});
