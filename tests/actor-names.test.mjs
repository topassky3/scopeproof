import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { actorLabel, collectActorIds, extractUserNames, userBulkPath } from '../src/shared/actors/actor-names.mjs';

const A = '712020:a4fbbee9-97fc-41b6-b802-ab8d64bf4f83';
const B = '712020:abcd1234-97fc-41b6-b802-ab8d64bf1111';

test('Collects only unique real Jira actors, across audit and evidence', () => {
  const ids = collectActorIds({ events:[{actor:A},{actor:A},{actor:'demo'}],
    evidence:[{actor:B}], approvals:[{actor:A}],
    requirements:[{versions:[{actor:B}]}] });
  assert.deepEqual(ids, [A, B]);
});

test('Builds bounded and URL-encoded Jira user bulk lookups', () => {
  const url = userBulkPath([A,B,A]);
  assert.ok(url.startsWith('/rest/api/3/user/bulk?maxResults=25&'));
  assert.match(url, /accountId=712020%3Aa4fbbee9/);
  assert.equal((url.match(/accountId=/g) ?? []).length, 2);
  assert.equal(userBulkPath(['demo']), null);
});

test('Only displays explicitly returned allowed profile names', () => {
  const actual = extractUserNames({values:[
    {accountId:A,displayName:'  Jane QA  ',emailAddress:'hidden@example.com'},
    {accountId:B,displayName:'Other person'},
    {accountId:'unknown-id',displayName:'Impostor'},
  ]},[A]);
  assert.deepEqual(actual,{[A]:'Jane QA'});
  assert.equal(actorLabel(A,actual),'Jane QA');
});

test('Missing profile falls back to a generic label without an account id suffix', () => {
  const label=actorLabel(A,{});
  assert.equal(label,'Jira user · name unavailable');
  assert.equal(label,actorLabel(B,{}));
  assert.ok(!label.includes(A.slice(-6)));
  assert.ok(!label.includes(A));
  assert.equal(actorLabel('demo',{}),'Demo user');
  assert.equal(actorLabel(null,{}),'Not recorded');
});

test('Display labels are shared between History and Evidence; original audit ids stay stored', () => {
  const app = readFileSync(new URL('../src/app/App.tsx', import.meta.url),'utf8');
  const history = readFileSync(new URL('../src/features/history/HistoryPage.tsx', import.meta.url),'utf8');
  const evidence = readFileSync(new URL('../src/features/evidence/EvidencePage.tsx', import.meta.url),'utf8');
  const manifest = readFileSync(new URL('../manifest.yml', import.meta.url),'utf8');
  assert.match(app,/useActorNames\(review, !preview && !catalog\)/);
  assert.match(app,/HistoryPage review=\{review\} actorNames=\{actorNames\}/);
  assert.match(evidence,/actorLabel\(selected\.actor, actorNames\)/);
  assert.match(history,/actorLabel\(event\.actor, actorNames\)/);
  assert.match(manifest,/read:jira-user/);
});

test('I05B3B actor display never resolves operation or erased markers to names',()=>{
  const marker='operation/12345678-1234-4123-8123-123456789abc';
  const erased='privacy-erased/12345678-1234-4123-8123-123456789abc';
  assert.deepEqual(collectActorIds({events:[{actor:marker},{actor:erased}]}),[]);
  assert.equal(actorLabel(marker,{[marker]:'Forbidden'}),'Authorized operation · identity not recorded');
  assert.equal(actorLabel(erased,{[erased]:'Forbidden'}),'Actor erased');
});
test('I05B3B profile results are scoped to current review and cancellation, without storage',()=>{
  const hook=readFileSync(new URL('../src/shared/actors/useActorNames.ts',import.meta.url),'utf8');
  assert.match(hook,/enabled && resolved && resolved\.review === review/);
  assert.match(hook,/ids.length && !cancelled/);
  assert.match(hook,/if \(cancelled\) return/);
  assert.match(hook,/if \(!cancelled\) setResolved\(\{review,names\}\)/);
  assert.doesNotMatch(hook,/localStorage|sessionStorage/);
});
