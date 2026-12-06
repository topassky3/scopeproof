
// RR-01: explicit environment binding, no storage,
// no Jira writes and no user profile lookup.
import { isDeepStrictEqual } from 'node:util';

const portableApp = 'fd221aba-60e8-4fd4-adcb-60945734e765';
const developmentEnvironment = '24272123-a350-4a18-bf26-d80416888fa8';
const productionEnvironment = 'b5eb00a3-ed77-4512-874a-7ab199eff874';

const deny = () => {
 throw Error('PORTABLE_ACCESS_DENIED');
};

const uuid = v =>
 typeof v === 'string' &&
 /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);

const numeric = v =>
 typeof v === 'string' && /^[0-9]{1,48}$/.test(v);

function expectedEnvironment(type) {
 switch (type) {
  case 'DEVELOPMENT':
   return developmentEnvironment;
  case 'PRODUCTION':
   return productionEnvironment;
  default:
   return null;
 }
}

function binding(runtime, request) {
 const type = runtime?.environmentType;
 const app = runtime?.appAri?.appId;
 const installation = runtime?.installationAri?.installationId;
 const environment = runtime?.environmentAri?.environmentId;
 const expected = expectedEnvironment(type);

 if (
  expected === null ||
  environment !== expected ||
  !['portable-issue', 'portable-resolver'].includes(runtime?.moduleKey) ||
  app !== portableApp ||
  runtime.appAri.toString() !== 'ari:cloud:ecosystem::app/' + app ||
  !uuid(installation) ||
  runtime.installationAri.toString() !==
   'ari:cloud:ecosystem::installation/' + installation
 ) deny();

 const { payload, context } = request ?? {};

 if (
  !payload ||
  Object.getPrototypeOf(payload) !== Object.prototype ||
  Reflect.ownKeys(payload).length !== 0 ||
  typeof context?.accountId !== 'string' ||
  !context.accountId.trim() ||
  context.accountType !== 'licensed' ||
  context.environmentType !== type ||
  context.environmentId !== environment
 ) deny();

 const ext = context.extension;

 const issue = {
  id: ext?.issue?.id,
  key: ext?.issue?.key,
  projectId: ext?.project?.id,
  projectKey: ext?.project?.key
 };

 if (
  ext?.type !== 'jira:issuePanel' ||
  !numeric(issue.id) ||
  !numeric(issue.projectId) ||
  typeof issue.projectKey !== 'string' ||
  !/^[A-Z][A-Z0-9_]{0,63}$/.test(issue.projectKey) ||
  typeof issue.key !== 'string' ||
  !issue.key.startsWith(issue.projectKey + '-') ||
  !numeric(issue.key.slice(issue.projectKey.length + 1))
 ) deny();

 return {
  app,
  installation,
  environment,
  type,
  module: runtime.moduleKey,
  account: context.accountId,
  issue
 };
}

export async function admitPortableIssue(
 { api, route, getContext },
 request
) {
 try {
  const initial = binding(getContext(), request);

  const check = () => {
   if (!isDeepStrictEqual(
    initial,
    binding(getContext(), request)
   )) deny();
  };

  const { issue } = initial;

  const response = await api.asUser().requestJira(
   route`/rest/api/3/issue/${issue.id}?fields=project`,
   { method: 'GET' }
  );

  if (!response.ok) deny();

  const data = await response.json();

  if (
   data?.id !== issue.id ||
   data?.key !== issue.key ||
   data?.fields?.project?.id !== issue.projectId ||
   data?.fields?.project?.key !== issue.projectKey
  ) deny();

  check();

  const permission = await api.asUser().requestJira(
   route`/rest/api/3/mypermissions?issueId=${issue.id}&permissions=BROWSE_PROJECTS,EDIT_ISSUES`,
   { method: 'GET' }
  );

  if (!permission.ok) deny();

  const p = (await permission.json())?.permissions;

  if (
   p?.BROWSE_PROJECTS?.havePermission !== true ||
   p?.EDIT_ISSUES?.havePermission !== true
  ) deny();

  check();

  return {
   schema: 1,
   mode: 'portable-review',
   issue: { ...issue },
   jiraWrites: false,
   persistence: false
  };

 } catch {
  return deny();
 }
}
