import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {clearLegacySelections} from '../src/app/review-selection.mjs';
const prefix='scopeproof:selected-review:v1:';
const app=()=>readFileSync(new URL('../src/app/App.tsx',import.meta.url),'utf8');
function memory(entries=[]){
 const map=new Map(entries);
 const target={get length(){return map.size;},key:i=>[...map.keys()][i]??null,
  removeItem:k=>map.delete(k),
  getItem(){throw Error('MUST_NOT_READ_VALUE');},setItem(){throw Error('MUST_NOT_WRITE');}};
 return {map,provider:()=>target,target};
}
test('Browser minimization: clears only legacy selection keys without reading or writing values',()=>{
 const {map,provider}=memory([[prefix+'site-a-user-a','ACD-1'],['other-app','keep'],[prefix+'site-b-user-b','QA-1'],['scopeproof-preview:demo','keep'],['scopeproof:selected-review:v2:other','keep']]);
 assert.deepEqual(clearLegacySelections(provider),{removed:2,complete:true});
 assert.deepEqual([...map],[['other-app','keep'],['scopeproof-preview:demo','keep'],['scopeproof:selected-review:v2:other','keep']]);
});
test('Browser minimization: adjacent preferences are not skipped and repeat cleanup is inert',()=>{
 const {map,provider}=memory(Array.from({length:8},(_,i)=>[prefix+i,'ACD-1']));
 assert.deepEqual(clearLegacySelections(provider),{removed:8,complete:true});
 assert.equal(map.size,0);assert.deepEqual(clearLegacySelections(provider),{removed:0,complete:true});
});
test('Browser minimization: blocked storage does not prevent normal access',()=>{
 assert.deepEqual(clearLegacySelections(()=>{throw Error('SecurityError');}),{removed:0,complete:false});
});
test('Browser minimization: partial removal is reported without leaking key names or stopping other removals',()=>{
 const {map,target,provider}=memory([[prefix+'a','ACD-1'],[prefix+'b','ACD-2'],['other','keep']]);
 const remove=target.removeItem;target.removeItem=k=>{if(k===prefix+'a')throw Error('sensitive');remove(k);};
 assert.deepEqual(clearLegacySelections(provider),{removed:1,complete:false});
 assert.deepEqual([...map.keys()],[prefix+'a','other']);
});
test('Browser minimization: enumeration failure leaves data untouched and does not claim completion',()=>{
 const {map,target,provider}=memory([[prefix+'a','ACD-1'],[prefix+'b','ACD-2']]);
 const key=target.key;target.key=i=>{if(i===1)throw Error('blocked');return key(i);};
 assert.deepEqual(clearLegacySelections(provider),{removed:0,complete:false});assert.equal(map.size,2);
});
test('Browser minimization: actual Forge UI never restores or persists a project preference',()=>{
 const source=app();
 assert.match(source,/if \(preview\) return;\s*\/\/ Best-effort cleanup[\s\S]*?clearLegacySelections\(\(\) => window\.sessionStorage\)/);
 assert.equal((source.match(/window\.sessionStorage/g)||[]).length,1);
 assert.doesNotMatch(source,/selectionScope|selectionRef|readSelection|rememberSelection|forgetSelection|\.accountId/);
 assert.match(source,/if\(issue\) \{ await fetchReview\(issue\); \}/);
 assert.match(source,/invoke\('getReview',\{issueKey:clean\}\)/);
 assert.match(source,/setIssueKey\(loaded\.issueKey\);setInputKey\(loaded\.issueKey\);setReview\(loaded\)/);
 assert.match(source,/disabled=\{busy \|\| initializing\}/);
});
test('Browser minimization: preview persistence and standalone behavior remain separate',()=>{
 const source=app();
 assert.match(source,/if\(preview && review\)localStorage\.setItem\(previewKey\(localUsername\)/);
 assert.match(source,/sessionReviews \? <LocalReviewsPage csrfToken=\{csrfToken!\}/);
});
test('Browser minimization: settings accurately disclose loss of automatic restoration',()=>{
 const source=readFileSync(new URL('../src/features/settings/SettingsPage.tsx',import.meta.url),'utf8');
 assert.match(source,/In memory only; select again after reload/);
});
