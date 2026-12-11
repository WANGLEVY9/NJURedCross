/**
 * Row identity and tab vocabulary shared by the finance workspace, the activity
 * summary and the ledger. Kept free of DOM so the three screens cannot drift on
 * how a row is keyed or which tabs exist.
 */
export const FINANCE_TABS = Object.freeze([
  ['items', '全部条目'],
  ['activities', '活动终审'],
  ['payments', '待打款'],
  ['records', '报销单记录'],
].map(([value, label]) => Object.freeze({ value, label })));

export const financeSelection = row => ({ requestId: row.requestId, itemId: row.itemId, revision: row.revision, stateVersion: row.stateVersion });
export const financeRowKey = row => JSON.stringify([row.requestId, row.itemId]);