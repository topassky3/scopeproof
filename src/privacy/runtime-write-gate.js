import { APP_ID, BOOTSTRAP_KEY } from './fresh-installation.js';
import { resolvePrivacyWriteMode } from './actor-mode.js';

const uuid = x => typeof x === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x);
const projectOK = x => typeof x === 'string' && /^[0-9]{1,48}$/.test(x);
const fail = () => { throw Error('PRIVACY_RUNTIME_WRITE_BLOCKED'); };
export const qaApproval = (id, eid, project) => `staging-managed-qa-v1:${id}:${eid}:${project}:synthetic-only-no-restore-no-bypass`;

// A prospective gate, not proof that historical writers drained or all copies
// were found. No runtime reporting, deletion or release authorization here.
export async function assertRuntimeWriteAllowed({context, env, issue, readReceipt}) {
  const mode = resolvePrivacyWriteMode(env);
  if (mode === 'frozen') return fail();
  try {
    const type = context?.environmentType?.toUpperCase();
    if (context?.appAri?.appId !== APP_ID || context.appAri.toString() !== `ari:cloud:ecosystem::app/${APP_ID}`) return fail();
    const id = context.installationAri.installationId, eid = context.environmentAri.environmentId;
    if (!uuid(id) || !uuid(eid) || context.installationAri.toString() !== `ari:cloud:ecosystem::installation/${id}`) return fail();
    // Preserve ordinary internal development only; the candidate cannot write
    // in production and staging cannot fall back to conventional storage.
    if (type === 'DEVELOPMENT' && mode === 'disabled' &&
        env.SCOPEPROOF_MANAGED_QA_APPROVAL === undefined && env.SCOPEPROOF_MANAGED_QA_PROJECT === undefined &&
        env.SCOPEPROOF_MANAGED_QA_INSTALLATION === undefined &&
        [undefined, 'disabled'].includes(env.SCOPEPROOF_BOOTSTRAP_MODE)) return;
    if (type !== 'STAGING' || mode !== 'managed' ||
        env.SCOPEPROOF_ACTOR_MODE !== 'named' || env.SCOPEPROOF_PRIVACY_MODE !== 'disabled' ||
        env.SCOPEPROOF_BOOTSTRAP_MODE !== 'disabled' ||
        env.SCOPEPROOF_BOOTSTRAP_APPROVAL !== undefined || env.SCOPEPROOF_BOOTSTRAP_INSTALLATION !== undefined ||
        env.SCOPEPROOF_PRIVACY_FIXTURE_INSTALLATION !== undefined) return fail();
    const project = env.SCOPEPROOF_MANAGED_QA_PROJECT;
    if (!projectOK(project) || issue?.projectId !== project ||
        env.SCOPEPROOF_MANAGED_QA_INSTALLATION !== id ||
        env.SCOPEPROOF_MANAGED_QA_APPROVAL !== qaApproval(id,eid,project) ||
        typeof readReceipt !== 'function') return fail();
    const row = await readReceipt(BOOTSTRAP_KEY);
    if (row?.revision !== '0' || !uuid(row.token) || row.payload?.schema !== 1 ||
        row.payload.kind !== 'install-event' || row.payload.installationId !== id ||
        row.payload.environmentId !== eid || row.payload.appId !== APP_ID ||
        Object.keys(row).length !== 3 || Object.keys(row.payload).length !== 5) return fail();
    // Managed adapter separately enforces control existence, open phase,
    // registry membership, exact CAS and atomic fencing at the actual write.
  } catch { return fail(); }
}
