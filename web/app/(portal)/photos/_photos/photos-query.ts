/**
 * URL-addressable view state for 影像库.
 *
 * Native keeps center / activity / open folder / 显示已精选 / selection in memory
 * only (photos.js has no query handling at all). The web page adds the addressable
 * layer the migration requires: a reload, a shared link or Back restores the same
 * folder with the same selection. With no parameters the behaviour is identical
 * to native.
 *
 * Writes go through `history.replaceState`, exactly as events-query.ts does —
 * never pushState and never a Next navigation, so the router keeps its own entry
 * and data arrival never rewrites the URL.
 */
export interface PhotosQuery {
  center: string;
  activity: string;
  /** The open folder's key (`center\u0001activity`); empty means the overview. */
  folder: string;
  picked: boolean;
  selected: string[];
}

export const EMPTY_QUERY: PhotosQuery = { center: '', activity: '', folder: '', picked: false, selected: [] };

export function readPhotosQuery(search: string): PhotosQuery {
  const query = new URLSearchParams(search);
  return {
    center: query.get('center') || '',
    activity: query.get('activity') || '',
    folder: query.get('folder') || '',
    picked: query.get('picked') === '1',
    selected: (query.get('sel') || '').split(',').filter(Boolean),
  };
}

export function writePhotosQuery(state: PhotosQuery): void {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  const patch: Record<string, string> = {
    center: state.center,
    activity: state.activity,
    folder: state.folder,
    picked: state.picked ? '1' : '',
    sel: state.selected.join(','),
  };
  for (const [key, value] of Object.entries(patch)) {
    if (value === '') url.searchParams.delete(key);
    else url.searchParams.set(key, value);
  }
  window.history.replaceState(window.history.state, '', url.pathname + (url.search || ''));
}