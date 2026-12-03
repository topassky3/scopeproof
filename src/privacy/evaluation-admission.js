// D2C.1: read-only staging admission for a fictional browser session.
// Not a real approval, a persisted review, an installation receipt, or a release gate.
import { isDeepStrictEqual as equal } from 'node:util';
import { resolveJudgeAuthority } from './judge-authority.js';

const FLAG = 'SCOPEPROOF_EVALUATION_ADMISSION';
const deny = () => { throw Error('EVALUATION_ADMISSION_DENIED'); };
const granted = Object.freeze({schema:1, mode:'synthetic-evaluation', admitted:true,
  writesEnabled:false, releaseReady:false, rightsComplete:false, reportEligible:false});

function binding(runtime, env, request) {
  if (env?.[FLAG] !== 'staging-read-only' || runtime?.environmentType !== 'STAGING' ||
      !['scopeproof-issue','main-resolver'].includes(runtime.moduleKey)) return deny();
  // The extra opt-in is removed ONLY from this read-only binding check.
  // Existing historical handlers still receive the original env and stay denied.
  const { [FLAG]: _optIn, ...closedEnv } = env;
  const a = resolveJudgeAuthority(runtime, closedEnv);
  if (a.phase !== 'close') return deny();
  const { payload, context } = request ?? {};
  if (!payload || Object.getPrototypeOf(payload) !== Object.prototype || Reflect.ownKeys(payload).length !== 0 ||
      typeof context?.accountId !== 'string' || !context.accountId.trim() ||
      context.accountType !== 'licensed' || context.environmentType !== 'STAGING' ||
      context.environmentId !== a.environmentId) return deny();
  // Only resolver context is trusted; no issue key from the browser payload.
  const ext = context.extension;
  if (ext?.type !== 'jira:issuePanel' || ext.issue?.id !== a.issueId || ext.issue?.key !== a.issueKey ||
      ext.project?.id !== a.projectId || ext.project?.key !== a.projectKey) return deny();
  return a;
}

/** Only GETs as the acting user. No storage or session/command dependency. */
export async function admitEvaluation({api, route, getContext, getEnv}, request) {
  try {
    const a = binding(getContext(), getEnv(), request);
    const current = () => {
      if (!equal(a, binding(getContext(), getEnv(), request))) return deny();
    };
    const issue = await api.asUser().requestJira(route`/rest/api/3/issue/${a.issueKey}?fields=project`);
    if (!issue.ok) return deny();
    const data = await issue.json();
    if (data?.id !== a.issueId || data?.key !== a.issueKey ||
        data?.fields?.project?.id !== a.projectId || data?.fields?.project?.key !== a.projectKey) return deny();
    current();
    const permissions = await api.asUser().requestJira(route`/rest/api/3/mypermissions?issueKey=${a.issueKey}&permissions=BROWSE_PROJECTS,EDIT_ISSUES`);
    if (!permissions.ok) return deny();
    const p = (await permissions.json())?.permissions;
    if (p?.BROWSE_PROJECTS?.havePermission !== true || p?.EDIT_ISSUES?.havePermission !== true) return deny();
    current();
    // Do not return account, installation, issue or project identity.
    return {...granted};
  } catch { return deny(); }
}
