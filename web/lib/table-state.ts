'use client';

/**
 * URL-persisted grid state — port of public/app/console/table-state.js, shared by
 * every console domain that renders a DataTable.
 *
 * Native writes through `core/router.js patchQuery`, i.e. `history.replaceState`
 * (never pushState): browsing a grid must not add history entries, and the
 * router keeps its own state object. The portal events domain already uses the
 * same technique (`app/(portal)/events/_events/events-query.ts`), so this stays
 * consistent with the migrated surfaces and never triggers a Next navigation
 * (which would remount the outlet and throw away the grid's focus/scroll).
 */
import type { Sort } from '@/components/ui/data-table';

export interface TableStateOptions {
  initialQuery: string;
  initialSort: Sort | null;
  onStateChange: (state: { query: string; sort: Sort | null }) => void;
}

function isKnownSort(sort: Sort | null, sortKeys: readonly string[]): sort is Sort {
  return sort !== null && sortKeys.includes(sort.key) && (sort.direction === 'asc' || sort.direction === 'desc');
}

export function tableStateOptions({
  prefix,
  sortKeys,
  defaultSort = null,
  clearTargets = [],
}: {
  prefix: string;
  sortKeys: readonly string[];
  defaultSort?: Sort | null;
  clearTargets?: readonly string[];
}): TableStateOptions {
  const query = new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search);
  const savedKey = query.get(`${prefix}Sort`);
  const savedDirection = query.get(`${prefix}Direction`);
  const saved: Sort | null =
    savedKey && (savedDirection === 'asc' || savedDirection === 'desc')
      ? { key: savedKey, direction: savedDirection }
      : null;

  return {
    initialQuery: query.get(`${prefix}Query`) || '',
    initialSort: isKnownSort(saved, sortKeys) ? saved : defaultSort,
    onStateChange(state) {
      if (typeof window === 'undefined') return;
      const sort = isKnownSort(state.sort, sortKeys) ? state.sort : null;
      const patch: Record<string, string | null> = {
        [`${prefix}Query`]: state.query || null,
        [`${prefix}Sort`]: sort?.key ?? null,
        [`${prefix}Direction`]: sort?.direction ?? null,
      };
      // A one-shot deep link (?hours=…) is consumed once; browsing clears it.
      for (const key of clearTargets) patch[key] = null;
      const url = new URL(window.location.href);
      for (const [key, value] of Object.entries(patch)) {
        if (value === null || value === '') url.searchParams.delete(key);
        else url.searchParams.set(key, value);
      }
      window.history.replaceState(window.history.state, '', url.pathname + (url.search || '') + url.hash);
    },
  };
}