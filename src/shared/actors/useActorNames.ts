import { useEffect, useMemo, useState } from 'react';
import type { ReviewData } from '../types/review';
import { collectActorIds, extractUserNames, userBulkPath } from './actor-names.mjs';

/** Display names are ephemeral and bound to the exact currently loaded review. */
export function useActorNames(review: ReviewData | null, enabled: boolean): Record<string, string> {
  const [resolved, setResolved] = useState<{review: ReviewData; names: Record<string, string>} | null>(null);
  const ids = useMemo(() => collectActorIds(review), [review]);
  useEffect(() => {
    setResolved(null);
    if (!enabled || !review || ids.length === 0) return;
    let cancelled = false;
    (async () => {
      try {
        const { requestJira } = await import('@forge/bridge');
        const names: Record<string, string> = {};
        for (let i = 0; i < ids.length && !cancelled; i += 25) {
          const batch = ids.slice(i, i + 25);
          const url = userBulkPath(batch);
          if (!url) continue;
          const response = await requestJira(url, { headers: { Accept: 'application/json' } });
          if (cancelled) return;
          if (!response.ok) continue;
          const data: unknown = await response.json();
          if (cancelled) return;
          Object.assign(names, extractUserNames(data, batch));
        }
        if (!cancelled) setResolved({review,names});
      } catch {
        if (!cancelled) setResolved(null);
      }
    })();
    return () => { cancelled = true; };
  }, [enabled, review, ids]);
  // The first render after a review switch must not show a previous result.
  return enabled && resolved && resolved.review === review ? resolved.names : {};
}
