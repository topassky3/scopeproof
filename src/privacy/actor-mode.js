// I05B.1: local integration only. No live activation path in this candidate.
export const NAMED = 'named';
export const MINIMAL = 'minimal-candidate';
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
