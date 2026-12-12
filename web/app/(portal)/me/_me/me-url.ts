'use client';

/**
 * `?view=` contract of public/app/portal/member-workspace.js:14-30.
 *
 * Four views, `profile` first and the default; an unknown value falls back to
 * `profile`. `?focus=` (or the location hash) additionally forces a view, and
 * `member-records` is deliberately absent from that mapping in native.
 *
 * Writing back uses `history.replaceState`, exactly like native `patchQuery`
 * (core/router.js:213-224) and like the migrated grids (lib/table-state.ts:63,
 * events/_events/events-query.ts:82): switching a tab must not add a history
 * entry and must not trigger a Next navigation, which would remount the panels
 * and throw away unsaved form edits.
 */

export type MeView = 'profile' | 'records' | 'skills' | 'warmth';

export const ME_VIEWS: readonly MeView[] = ['profile', 'records', 'skills', 'warmth'];

export const ME_VIEW_LABELS: Record<MeView, string> = {
  profile: '个人资料',
  records: '参与记录',
  skills: '我的技能',
  warmth: '温暖连接',
};

export function resolveView(value: string | null | undefined): MeView {
  return ME_VIEWS.find((view) => view === value) ?? 'profile';
}

/** `member-warmth*` → warmth, `member-skills*` → skills, `member-profile` → profile. */
export function viewForFocus(target: string): MeView | null {
  if (target.startsWith('member-warmth')) return 'warmth';
  if (target.startsWith('member-skills')) return 'skills';
  if (target === 'member-profile') return 'profile';
  return null;
}

export function patchQuery(patch: Record<string, string | null>): void {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  for (const [key, value] of Object.entries(patch)) {
    if (value === null || value === '') url.searchParams.delete(key);
    else url.searchParams.set(key, value);
  }
  window.history.replaceState(window.history.state, '', url.pathname + (url.search || '') + url.hash);
}