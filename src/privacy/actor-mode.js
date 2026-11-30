// I05B.1: local integration only. No live activation path in this candidate.
export const NAMED = 'named';
export const MINIMAL = 'minimal-candidate';
// Freeze is a prospective write barrier, NOT proof that old invocations drained.
export function resolvePrivacyWriteMode(env = {}) {
  const mode = env.SCOPEPROOF_PRIVACY_WRITE_MODE;
  if (mode === undefined || mode === 'disabled') return 'disabled';
  if (mode === 'frozen' || mode === 'managed') return mode;
  throw Error('PRIVACY_WRITE_MODE_INVALID');
}
export function auditAllowedForWriteMode(mode, auditMode) {
  const checked = resolvePrivacyWriteMode({SCOPEPROOF_PRIVACY_WRITE_MODE:mode});
  if (checked === 'managed') return false; // No diagnostic or fixture writer alongside managed QA.
  if (['legacy-inspection','residual-inspection'].includes(auditMode)) return checked === 'frozen';
  return checked !== 'frozen' || ['inventory','inventory-candidate'].includes(auditMode);
}
export function resolveActorMode(env = {}, {allowOfflineCandidate = false} = {}) {
  const mode = env.SCOPEPROOF_ACTOR_MODE ?? NAMED;
  if (mode !== NAMED && mode !== MINIMAL) throw Error('ACTOR_MODE_INVALID');
  if (mode === MINIMAL) {
    if (![undefined, 'disabled'].includes(env.SCOPEPROOF_PRIVACY_MODE) ||
        ![undefined, 'disabled'].includes(env.SCOPEPROOF_PRIVACY_WRITE_MODE)) {
      throw Error('ACTOR_MODE_INCOMPATIBLE');
    }
    if (!allowOfflineCandidate) throw Error('MINIMAL_LIVE_ACTIVATION_NOT_APPROVED');
  }
  return mode;
}
