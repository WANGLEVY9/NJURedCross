'use client';

import { useEffect, useState } from 'react';

/**
 * SSR-safe `matchMedia`. The server renders `false`; the value is corrected on
 * mount. Only used to pick Drawer vs Sheet for a user-initiated overlay, so the
 * first paint never depends on it (frozen contract: Sheet = narrow screens).
 */
export function useNarrow(query = '(max-width: 720px)'): boolean {
  const [matches, setMatches] = useState(false);
  useEffect(() => {
    const media = window.matchMedia(query);
    const update = () => setMatches(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, [query]);
  return matches;
}