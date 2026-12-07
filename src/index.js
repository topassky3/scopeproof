import {NATIVE_SELECTOR} from './privacy/d35-staging-authority.js';
import {createD35EntryBarrier,guardD35Resolver,runD35Hosted} from './privacy/d35-entry-barrier.js';
import ResolverModule from '@forge/resolver';
import api, { route, getAppContext } from '@forge/api';
import { kvs, Filter, FilterConditions } from '@forge/kvs';
import { createCesAdapter } from './ces-adapter.js';
import { createReviewStore } from './review-store.js';
import { resolveActorMode, resolvePrivacyWriteMode } from './privacy/actor-mode.js';
import { createAuthorizedCommand } from './privacy/authorized-command.js';
import { assertRuntimeWriteAllowed } from './privacy/runtime-write-gate.js';
import { createCatalogQaHandlers } from './privacy/catalog-qa-runtime.js';
import { releaseQaSelected, createReleaseQaHandlers } from './privacy/catalog-release-runtime.js';
import { judgeModeSelected, createJudgeRuntimeHandlers } from './privacy/judge-runtime.js';
import { admitEvaluation } from './privacy/evaluation-admission.js';

// Forge's ESM bundler can expose the CommonJS resolver as a namespace object.
// Unwrap its default export before constructing it (Node/Forge interop).
const Resolver = ResolverModule.default ?? ResolverModule;
const resolver = new Resolver();
const d35Held=createD35EntryBarrier(()=>process.env);
const d35AtRegistration=d35Held();
const d35Resolve=(name,request)=>runD35Hosted({api,route,kvs,Filter,FilterConditions,asApp:()=>api.asApp()},{entry:'resolver',operation:name,request,getContext:getAppContext,getEnv:()=>process.env});
const register=(name,fn)=>resolver.define(name,guardD35Resolver(d35Held,fn,request=>d35Resolve(name,request)));
const validKey = (key) => /^[A-Z][A-Z0-9_]*-[1-9][0-9]{0,8}$/.test(key);
const actorMode = d35AtRegistration ? 'named' : resolveActorMode(process.env); // live minimal activation explicitly blocked
const writeMode = d35AtRegistration ? 'frozen' : resolvePrivacyWriteMode(process.env);
const store = d35AtRegistration ? null : createReviewStore(createCesAdapter({kvs, Filter, FilterConditions, managed:writeMode==='managed'}), {actorMode,writeMode});

async function jiraIssue(issueKey) {
  const key = String(issueKey ?? '').trim().toUpperCase();
  if (!validKey(key)) throw new Error('INVALID_ISSUE_KEY');
  // Authorize every read and write against Jira using the ACTING USER.
  const response = await api.asUser().requestJira(route`/rest/api/3/issue/${key}?fields=summary,project`);
  if (!response.ok) throw new Error(response.status === 403 || response.status === 404 ? 'ISSUE_NOT_ACCESSIBLE' : `JIRA_ERROR_${response.status}`);
  const data = await response.json();
  return {id:String(data.id), key:data.key, summary:data.fields.summary,
    projectId:String(data.fields.project.id), projectKey:data.fields.project.key};
}

// Only an explicit server-side staging QA configuration selects the catalog.
// No payload, browser flag or actor mode can select the writer.
const catalogQaSelected = process.env.SCOPEPROOF_CATALOG_QA_MODE !== undefined || process.env.SCOPEPROOF_CATALOG_QA_TARGET !== undefined;
if (d35AtRegistration) {
  for (const name of ['getReview','command','listReviews']) register(name,()=>{throw Error('D35_STAGING_ACTIVATION_HELD');});
} else if (judgeModeSelected(process.env)) {
  for (const name of ['getReview','command','listReviews']) {
    register(name, async request => {
      const handlers=createJudgeRuntimeHandlers({api,route,kvs,Filter,FilterConditions},getAppContext(),process.env);
      return handlers[name](request);
    });
  }
} else if (releaseQaSelected(process.env)) {
  for (const name of ['getReview','command','listReviews']) {
    register(name, async request => {
      const handlers=createReleaseQaHandlers({api,route,kvs,Filter,FilterConditions},getAppContext(),process.env);
      return handlers[name](request);
    });
  }
} else if (catalogQaSelected) {
  for (const name of ['getReview','command','listReviews']) {
    register(name, async request => {
      const handlers=createCatalogQaHandlers({api,route,kvs,Filter,FilterConditions},getAppContext(),process.env);
      return handlers[name](request);
    });
  }
} else {
register('getReview', async ({payload}) => {
  const issue = await jiraIssue(payload.issueKey);
  return store.getReview(issue);
});

register('command', createAuthorizedCommand({jiraIssue, store,
  authorizeWrite: issue => assertRuntimeWriteAllowed({context:getAppContext(), env:process.env, issue,
    readReceipt:key=>kvs.entity('scopeproof-privacy-job').get(key)}),
  async hasEditPermission(issue) {
    const perms = await api.asUser().requestJira(route`/rest/api/3/mypermissions?issueKey=${issue.key}&permissions=EDIT_ISSUES`);
    return perms.ok && Boolean((await perms.json()).permissions?.EDIT_ISSUES?.havePermission);
  }
}));

register('listReviews', async ({payload}) => {
  const projectKey = String(payload.projectKey ?? '').trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9_]{0,30}$/.test(projectKey)) throw new Error('INVALID_PROJECT_KEY');
  const res = await api.asUser().requestJira(route`/rest/api/3/project/${projectKey}`);
  if (!res.ok) throw new Error('PROJECT_NOT_ACCESSIBLE');
  const project = await res.json();
  const index = await store.candidateKeys(String(project.id));
  const rows = [];
  for (const issueKey of index.slice(0, 40)) {
    try {
      const issue = await jiraIssue(issueKey);
      if (String(issue.projectId) !== String(project.id)) continue;
      const row = await store.row(issue);
      if (row) rows.push(row);
    } catch (error) {
      if (error?.message !== 'ISSUE_NOT_ACCESSIBLE') throw error;
      // Do not disclose inaccessible issues or silently hide storage failures.
    }
  }
  return rows;
});
}
// Read-only synthetic admission is separate from all historical routes.
register('evaluationAdmission', request => admitEvaluation({api, route, getContext:getAppContext, getEnv:()=>process.env}, request));
if(Object.hasOwn(process.env,NATIVE_SELECTOR))register('nativeAdmin',()=>{throw Error('D35_STAGING_ACTIVATION_HELD');});
export const handler = resolver.getDefinitions();
