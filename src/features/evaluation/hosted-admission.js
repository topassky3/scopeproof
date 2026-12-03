// UI admission only: a synthetic session is not a trusted Jira decision.
const capability = Object.freeze({schema:1, mode:'synthetic-evaluation', admitted:true,
  writesEnabled:false, releaseReady:false, rightsComplete:false, reportEligible:false});

export function validEvaluationCapability(value) {
  if (!value || typeof value !== 'object' || Object.getPrototypeOf(value) !== Object.prototype) return false;
  const keys = Reflect.ownKeys(value);
  return keys.length === Object.keys(capability).length &&
    Object.entries(capability).every(([key, expected]) => Object.hasOwn(value, key) && value[key] === expected);
}

// No caller-supplied issue, installation, account or review. Never retry implicitly.
export async function requestEvaluationAdmission(invoke) {
  try { return validEvaluationCapability(await invoke('evaluationAdmission', {})); }
  catch { return false; }
}
