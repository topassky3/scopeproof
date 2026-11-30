// Forge selection is now component-local. Do not read or migrate stored issue hints.
// Only remove the obsolete ScopeProof-owned v1 preference namespace, in this tab.
const PREFIX = 'scopeproof:selected-review:v1:';
export function clearLegacySelections(storage) {
  let removed = 0;
  try {
    const s = storage();
    const keys = [];
    for (let i = 0; i < s.length; i++) {
      const key = s.key(i);
      if (typeof key === 'string' && key.startsWith(PREFIX)) keys.push(key);
    }
    for (const key of keys) {
      try { s.removeItem(key); removed++; } catch { /* best effort; no logging */ }
    }
  } catch { /* storage may be unavailable; no logging or blocked review access */ }
  return removed;
}
