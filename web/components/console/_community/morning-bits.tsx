'use client';

/**
 * morning-bits.tsx — domain primitives for「早安晚安管理」(console/pages/morning.js).
 *
 * Only the pieces shared by the view and the drawers live here. Region chrome,
 * failure copy, DefinitionList, CopyableCode, the flash relay and `patchQuery`
 * are already frozen in `community-bits.tsx` and are imported, not re-declared.
 *
 * CSP: no visible `style={{…}}`; dynamic values would go through CSSOM.
 */
import type { ReactElement } from 'react';
import { Badge } from '@/components/ui/badge';
import type { FieldHandle } from '@/components/ui/field';
import { shake } from '@/lib/motion';
import { CARD_STATUS, CARD_STATUS_VALUES, type CardStatus, type MorningDecision } from './morning-api';

/* --------------------------------------------------------------------------
   URL contract — morning.js:568-573
   -------------------------------------------------------------------------- */

export const MORNING_VIEWS = ['review', 'invitations', 'members'] as const;

/** Named `…Key` so it cannot be confused with the `MorningView` component. */
export type MorningViewKey = (typeof MORNING_VIEWS)[number];

/** `?view=` accepts exactly these three; anything else (including null) → review. */
export function normalizeMorningView(value: string | null): MorningViewKey {
  return MORNING_VIEWS.find((item) => item === value) ?? 'review';
}

/** `?status=` must be one of the five card statuses; anything else → 待审核. */
export function normalizeMorningStatus(value: string | null): CardStatus {
  return CARD_STATUS_VALUES.find((item) => item === value) ?? CARD_STATUS.PENDING;
}

/**
 * ASCII slugs for the web-only grid state keys (`<prefix>Query/Sort/Direction`).
 * `?status=` itself keeps the native Chinese value; only the persistence prefix
 * is transliterated so the URL stays readable, as in the birthday sister module.
 */
export const MORNING_STATUS_SLUG: Record<CardStatus, string> = {
  [CARD_STATUS.PENDING]: 'pending',
  [CARD_STATUS.PUBLISHED]: 'published',
  [CARD_STATUS.RETURNED]: 'returned',
  [CARD_STATUS.REJECTED]: 'rejected',
  [CARD_STATUS.WITHDRAWN]: 'withdrawn',
};

/** Native viewControl (:577-591), same order and labels. */
export const MORNING_VIEW_ITEMS = [
  { value: 'review', label: '名片审核' },
  { value: 'invitations', label: '好友邀约' },
  { value: 'members', label: '成员管理' },
] as const;

/** Native tabControl (:593-609) — the five card statuses, verbatim. */
export const CARD_STATUS_ITEMS = CARD_STATUS_VALUES.map((value) => ({ value, label: value }));

/** Native memberViewControl (:783-796). Not URL-addressable in native; kept local. */
export const MEMBER_VIEW_ITEMS = [
  { value: 'members', label: '成员预览' },
  { value: 'blacklist', label: '黑名单' },
] as const;

export type MemberView = (typeof MEMBER_VIEW_ITEMS)[number]['value'];

/* --------------------------------------------------------------------------
   Decision appearance — morning.js:44-48 and :491-495
   -------------------------------------------------------------------------- */

export interface DecisionAppearance {
  label: string;
  variant: 'primary' | 'secondary' | 'danger';
}

/**
 * Native `variant:'success'` has no counterpart in the frozen Button
 * (`buttonVariants` only knows primary/secondary/ghost/danger/accent), so the
 * affirmative decision maps to primary — the same resolution the birthday
 * review drawer uses. Label text is verbatim.
 */
export const REVIEW_APPEARANCE: Record<MorningDecision, DecisionAppearance> = {
  approve: { label: '通过并发布', variant: 'primary' },
  return: { label: '退回修改', variant: 'secondary' },
  reject: { label: '拒绝报名', variant: 'danger' },
};

export const REVISION_APPEARANCE: Record<MorningDecision, DecisionAppearance> = {
  approve: { label: '通过并更新广场', variant: 'primary' },
  return: { label: '退回修改', variant: 'secondary' },
  reject: { label: '拒绝更新', variant: 'danger' },
};

export const REVIEW_DONE_LABEL: Record<MorningDecision, string> = {
  approve: '已通过并发布',
  return: '已退回修改',
  reject: '已拒绝报名',
};

export const REVIEW_TOAST_TITLE: Record<MorningDecision, string> = {
  approve: '名片已通过并发布',
  return: '名片已退回修改',
  reject: '报名已拒绝',
};

/* --------------------------------------------------------------------------
   Tag badges — morning.js:50-58 (first five, then a +N overflow chip)
   -------------------------------------------------------------------------- */

export function TagBadges({ tags }: { tags?: string[] }): ReactElement {
  const list = tags ?? [];
  const visible = list.slice(0, 5);
  return (
    <div className="row-2 row-wrap">
      {visible.map((tag, index) => (
        <Badge key={`${tag}:${index}`} tone="neutral">{tag}</Badge>
      ))}
      {list.length > visible.length ? <Badge tone="neutral">{`+${list.length - visible.length}`}</Badge> : null}
    </div>
  );
}

/** Shake the whole field block, as the native `shake(fieldNode)` does. */
export function shakeMorningField(handle: FieldHandle | null): void {
  const node = handle?.control?.closest('[data-slot="field"]');
  shake(node instanceof HTMLElement ? node : (handle?.control ?? null));
}