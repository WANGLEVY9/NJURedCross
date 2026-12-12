/**
 * Hand sorting — port of public/app/games/uno/hand-sort.js.
 * Display order only; plays are always submitted by card.id.
 */
import type { UnoCard, UnoKind } from './engine';

export type HandSort = 'default' | 'color' | 'value';

export const HAND_SORTS: { key: HandSort; label: string }[] = [
  { key: 'default', label: '原序' },
  { key: 'color', label: '按色' },
  { key: 'value', label: '按点' },
];

/** Display order is red/yellow/green/blue, wilds last as the fifth "purple" group. */
export const COLOR_ORDER: Record<string, number> = { r: 0, y: 1, g: 2, b: 3 };
export const WILD_COLOR_ORDER = 4;

export const KIND_ORDER: Record<UnoKind, number> = {
  number: 0,
  reverse: 10,
  skip: 11,
  draw2: 12,
  wild: 13,
  wild4: 14,
};

function colorRank(card: UnoCard): number {
  if (!card.color) return WILD_COLOR_ORDER;
  return COLOR_ORDER[card.color] ?? WILD_COLOR_ORDER;
}

function valueRank(card: UnoCard): number {
  if (card.kind === 'number') {
    const value = Number(card.value);
    return Number.isFinite(value) ? Math.max(0, Math.min(9, value)) : 0;
  }
  return KIND_ORDER[card.kind] ?? 15;
}

export function sortHand(cards: UnoCard[] | null | undefined, mode: HandSort): UnoCard[] {
  const list = (cards || []).slice();
  if (mode === 'default' || list.length < 2) return list;
  list.sort((a, b) => {
    const primary = mode === 'color'
      ? colorRank(a) - colorRank(b) || valueRank(a) - valueRank(b)
      : valueRank(a) - valueRank(b) || colorRank(a) - colorRank(b);
    // id tiebreak keeps duplicates deterministic across browsers.
    return primary || String(a.id).localeCompare(String(b.id));
  });
  return list;
}