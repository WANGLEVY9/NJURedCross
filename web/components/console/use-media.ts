'use client';

import { useEffect, useState } from 'react';

/**
 * SSR-safe `matchMedia`. The server renders `false`; the value is corrected on
 * mount. Every consumer here reacts to a user action (opening the inspector,
 * expanding the rail), so the first paint never depends on it.
 */
export function useMediaQuery(query: string): boolean {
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