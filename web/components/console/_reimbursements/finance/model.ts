import {
  FINANCE_TABS,
  financeRowKey,
  financeSelection,
} from '@njuredcross/shared/reimbursement-finance-contract';
import type { ConsoleReimbursementRequest } from '../api';

export type FinanceView = 'items' | 'activities' | 'payments' | 'records';
export type FinanceGroupBy = 'activity' | 'person' | 'owner' | 'flat';

export { FINANCE_TABS, financeRowKey, financeSelection };

export const FINANCE_VIEWS: readonly FinanceView[] = FINANCE_TABS.map((tab) => tab.value);

/** reimbursement-finance.js:17 — `final_pending` reads 待终审 here, not 待复审. */
export const FINANCE_STAGES: ReadonlyArray<{ value: string; label: string }> = [
  { value: 'pending', label: '待初审' },
  { value: 'final_pending', label: '待终审' },
  { value: 'initial_returned', label: '退回初审' },
  { value: 'returned', label: '待申请人补充' },
  { value: 'approved', label: '待打款' },
  { value: 'paid', label: '已打款' },
];

export const GROUP_OPTIONS: ReadonlyArray<{ value: FinanceGroupBy; label: string }> = [
  { value: 'activity', label: '活动类别 → 活动' },
  { value: 'person', label: '活动 → 申请人' },
  { value: 'owner', label: '申请人（跨活动汇总）' },
  { value: 'flat', label: '平铺列表' },
];

export const defaultGroupBy = (view: FinanceView): FinanceGroupBy => (view === 'payments' ? 'person' : 'activity');

export const resolveView = (raw: string | null): FinanceView =>
  FINANCE_VIEWS.includes(raw as FinanceView) ? (raw as FinanceView) : 'items';

export interface FinanceItem {
  requestId: string;
  itemId: string;
  revision: number;
  stateVersion?: number;
  code: string;
  owner: string;
  applicant: string;
  label: string;
  note?: string;
  activityId: string;
  activity: string;
  activityCategory: string;
  sourceActivityId?: string;
  sourceActivity?: string;
  amountCents: number;
  approvedCents?: number | null;
  payableCents?: number | null;
  paidCents?: number | null;
  paidDate?: string;
  paidBy?: string;
  expenseDate?: string;
  summaryId?: string;
  status: string;
  statusLabel: string;
  canMove: boolean;
  canSummarize: boolean;
  canPay: boolean;
  fundingRegistered?: boolean;
}

export interface FinanceActivity {
  id: string;
  name: string;
  category?: string;
  date?: string;
  timeSlot?: string;
  campus?: string;
  location?: string;
  description?: string;
  participantCount?: number | null;
  revision?: number;
  unitName?: string;
  fundAccount?: string;
  catalogSource?: string;
}

export interface FinanceOrigin {
  requestId: string;
  itemId: string;
  code?: string;
  revision?: number;
  amountCents: number;
}

export interface FinanceBatch {
  id: string;
  code: string;
  status: string;
  stateVersion?: number;
  totalCents: number;
  activity: FinanceActivity;
  selections: Array<{ requestId: string; applicant?: string; amountCents?: number; itemIds?: string[] }>;
  rows: Array<{ label: string; category?: string; amountCents: number; origins: FinanceOrigin[] }>;
  funding?: {
    submittedDate?: string;
    receivedDate?: string;
    receivedCents?: number;
    note?: string;
    allocations?: Array<{ requestId: string; itemId: string; amountCents?: number; reason?: string }>;
  };
  paymentProgress?: { count?: number };
  formUrl?: string;
  packetUrl?: string;
}

export interface FinancePayload {
  ok: boolean;
  items: FinanceItem[];
  activities: FinanceActivity[];
  batches: FinanceBatch[];
  operator: { name?: string; phone?: string };
  permissions: { edit?: boolean; pay?: boolean };
}

export interface FinanceSelection {
  requestId: string;
  itemId: string;
  revision: number;
  stateVersion?: number;
}

/** Money is summed in integer cents only; null projections contribute nothing. */
export const sumCents = (rows: readonly FinanceItem[], key: keyof FinanceItem = 'amountCents'): number =>
  rows.reduce((total, row) => {
    const value = row[key];
    return total + (typeof value === 'number' ? value : 0);
  }, 0);

export const batchReceivedCents = (batches: readonly FinanceBatch[]): number =>
  batches.reduce((total, batch) => total + (batch.funding?.receivedCents ?? 0), 0);

export const yuanToCents = (value: string): number | null => {
  const match = String(value ?? '').trim().match(/^(0|[1-9]\d{0,8})(?:\.(\d{1,2}))?$/);
  return match ? Number(match[1]) * 100 + Number((match[2] || '').padEnd(2, '0')) : null;
};

export const centsToInput = (cents: number | null | undefined): string =>
  cents === null || cents === undefined ? '' : (cents / 100).toFixed(2);

export const localDate = (): string => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' });

export const HISTORY_ACTIONS: Readonly<Record<string, string>> = {
  submit: '提交申请',
  resubmit: '补充后重新提交',
  approve: '原一级审核通过',
  return: '退回补充',
  'initial-approve': '初审通过并送复审',
  'initial-return': '初审退回申请人补充',
  'final-approve': '复审通过／待打款',
  'final-return': '复审退回初审',
  'payment-recorded': '登记已打款',
  'finance-item-moved': '调整条目所属活动',
  'finance-request-edited': '终审修改申请信息',
  'finance-item-paid': '登记条目已打款',
};

export type FinanceRequest = ConsoleReimbursementRequest & {
  materialRulesVersion?: number;
  initialAssignment?: { key?: string; name?: string; campus?: string };
  financeItems?: Record<string, { finalReview?: unknown }>;
  paymentRecord?: { paidDate?: string; amountCents?: number; actor?: string; reference?: string };
};

export interface FinanceFilters {
  category: string;
  activity: string;
  state: string;
  search: string;
  groupBy: FinanceGroupBy;
}

/** reimbursement-finance.js:88-93. */
export function filterItems(items: readonly FinanceItem[], filters: FinanceFilters): FinanceItem[] {
  const needle = filters.search.trim().toLocaleLowerCase();
  return items.filter(
    (row) =>
      (!filters.category || row.activityCategory === filters.category) &&
      (!filters.activity || row.activityId === filters.activity) &&
      (!filters.state || row.status === filters.state) &&
      (!needle ||
        [row.activity, row.activityCategory, row.label, row.applicant, row.code].some((value) =>
          String(value ?? '').toLocaleLowerCase().includes(needle),
        )),
  );
}

/** reimbursement-finance.js:115-117 — the comparator chain is order-sensitive. */
export function sortItems(rows: readonly FinanceItem[], view: FinanceView, groupBy: FinanceGroupBy): FinanceItem[] {
  const byPerson = (a: FinanceItem, b: FinanceItem) => a.applicant.localeCompare(b.applicant, 'zh-CN') || a.owner.localeCompare(b.owner);
  return [...rows].sort(
    (a, b) =>
      (groupBy === 'owner' ? byPerson(a, b) : 0) ||
      a.activityCategory.localeCompare(b.activityCategory, 'zh-CN') ||
      a.activity.localeCompare(b.activity, 'zh-CN') ||
      (view === 'payments' || groupBy === 'person' ? byPerson(a, b) : 0) ||
      a.code.localeCompare(b.code),
  );
}

export interface FinanceGroup {
  key: string;
  rows: FinanceItem[];
  label: string;
  selectLabel: string;
}

/** reimbursement-finance.js:127-141 — insertion order is the display order. */
export function groupItems(rows: readonly FinanceItem[], view: FinanceView, groupBy: FinanceGroupBy): FinanceGroup[] {
  const buckets = new Map<string, FinanceItem[]>();
  for (const row of rows) {
    const key =
      groupBy === 'flat'
        ? ''
        : groupBy === 'owner'
          ? JSON.stringify([row.owner])
          : JSON.stringify([row.activityCategory, row.activityId, ...(groupBy === 'person' ? [row.owner] : [])]);
    const bucket = buckets.get(key);
    if (bucket) bucket.push(row);
    else buckets.set(key, [row]);
  }
  return [...buckets].map(([key, groupRows]) => {
    const first = groupRows[0];
    return {
      key,
      rows: groupRows,
      label:
        groupBy === 'owner'
          ? `${first.applicant} / 跨活动汇总`
          : `${first.activityCategory} / ${first.activity}${groupBy === 'person' ? ` / ${first.applicant}` : ''}`,
      selectLabel: `全选${groupBy === 'owner' ? first.applicant : first.activity}${groupBy === 'person' ? first.applicant : ''}`,
    };
  });
}

export const itemSelectable = (row: FinanceItem, view: FinanceView, permissions: FinancePayload['permissions']): boolean =>
  view === 'payments' ? row.canPay && permissions.pay === true : row.canMove && permissions.edit === true;

export const summaryHref = (activityId: string, summaryId?: string): string =>
  `/console/reimbursements/summary?activity=${encodeURIComponent(activityId)}${summaryId ? `&summary=${encodeURIComponent(summaryId)}` : ''}`;