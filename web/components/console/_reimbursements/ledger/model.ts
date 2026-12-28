/**
 * Ledger model — the pure half of `/console/reimbursements/ledger`.
 *
 * Column definitions come only from the shared forward of
 * public/app/shared/reimbursement-ledger-fields.js: 13 request columns and 30
 * item columns whose first 13 are exactly the request list. Neither list carries
 * studentId / idNumber / bankAccount / bankName / phone / email / qq / wechat,
 * and nothing here may add one.
 *
 * The eight status options are the ledger's own vocabulary
 * (reimbursement-ledger.js:14-16). `REVIEW_STATUS_OPTIONS` in ../api.ts is the
 * queue's seven-option list with different labels and no `legacy`, so it cannot
 * be reused here.
 */
import {
  ITEM_LEDGER_COLUMNS,
  LEDGER_COLUMNS,
  type LedgerColumn,
} from '@njuredcross/shared/reimbursement-ledger-fields';

export type LedgerExportMode = 'requests' | 'items';

export interface LedgerFilters {
  activityId: string;
  status: string;
  from: string;
  to: string;
  search: string;
}

/** One projected request row; `amount` is yuan and `status` is the Chinese label. */
export interface LedgerRow {
  id: string;
  code: string;
  applicant: string;
  activity: string;
  purpose: string;
  amount: number;
  status: string;
  expenseDate: string;
  submittedAt: string;
  initialReviewer: string;
  finalReviewer: string;
  paidDate: string;
  paidAmount: number | string;
  paymentReference: string;
  retainUntil: string;
  revision: number;
  stateVersion: number;
  paymentStatus: string;
  canRegisterPayment: boolean;
}

export interface LedgerTotals {
  count: number;
  amountCents: number;
  waitingCount: number;
  waitingCents: number;
  paidCount: number;
  paidCents: number;
}

export interface LedgerPayload {
  rows: LedgerRow[];
  totals: LedgerTotals;
}

export const EMPTY_FILTERS: LedgerFilters = { activityId: '', status: '', from: '', to: '', search: '' };

export const LEDGER_STATUS_OPTIONS: readonly { value: string; label: string }[] = [
  { value: '', label: '全部' },
  { value: 'pending', label: '待初审' },
  { value: 'final_pending', label: '待复审' },
  { value: 'initial_returned', label: '复审退回初审' },
  { value: 'returned', label: '待申请人补充' },
  { value: 'approved', label: '待打款' },
  { value: 'paid', label: '已打款' },
  { value: 'legacy', label: '旧流程待核查' },
];

export const EXPORT_MODE_OPTIONS: readonly { value: LedgerExportMode; label: string }[] = [
  { value: 'requests', label: '报销总表' },
  { value: 'items', label: '项目及发票明细' },
];

/** reimbursement-ledger.js:23 and :32 — the checked columns on first paint. */
export const REQUEST_DEFAULT_COLUMNS: readonly string[] = [
  'code',
  'applicant',
  'activity',
  'amount',
  'status',
  'expenseDate',
  'paidDate',
];

export const ITEM_DEFAULT_COLUMNS: readonly string[] = [
  'code',
  'applicant',
  'activity',
  'status',
  'expenseLabel',
  'expenseAmount',
  'invoiceNumber',
  'invoiceDate',
  'invoiceAmount',
];

export const EXPORT_CAPTION =
  '身份证和银行卡字段不提供导出。明细按项目分行；申请金额和打款金额只在本申请首行列出，避免重复累计。发票识别结果需人工核对。';

export function columnsFor(mode: LedgerExportMode): readonly LedgerColumn[] {
  return mode === 'items' ? ITEM_LEDGER_COLUMNS : LEDGER_COLUMNS;
}

export function defaultColumns(mode: LedgerExportMode): string[] {
  return [...(mode === 'items' ? ITEM_DEFAULT_COLUMNS : REQUEST_DEFAULT_COLUMNS)];
}

/** renderColumns (:27) drops keys that the current mode does not define. */
export function pruneColumns(mode: LedgerExportMode, keys: Iterable<string>): Set<string> {
  const defined = new Set(columnsFor(mode).map((column) => column.key));
  return new Set([...keys].filter((key) => defined.has(key)));
}

/**
 * The export body carries the keys in **definition order**, not click order
 * (:45), so the workbook column order is stable no matter how they were ticked.
 */
export function orderedColumns(mode: LedgerExportMode, selected: ReadonlySet<string>): string[] {
  return columnsFor(mode)
    .filter((column) => selected.has(column.key))
    .map((column) => column.key);
}

export function exportFileName(mode: LedgerExportMode): string {
  return mode === 'items' ? '报销项目及发票明细.xlsx' : '报销总表.xlsx';
}

export function archiveFileName(month: string): string {
  return `${month} 待报销.zip`;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

interface ParamSource {
  get(name: string): string | null;
}

/** Filters are URL-addressable so a filtered ledger can be shared and reloaded. */
export function filtersFromParams(params: ParamSource): LedgerFilters {
  const status = params.get('status') || '';
  const from = params.get('from') || '';
  const to = params.get('to') || '';
  return {
    activityId: (params.get('activityId') || '').slice(0, 160),
    status: LEDGER_STATUS_OPTIONS.some((option) => option.value === status) ? status : '',
    from: DATE.test(from) ? from : '',
    to: DATE.test(to) ? to : '',
    search: (params.get('search') || '').slice(0, 100),
  };
}

/** Exactly the five keys the server whitelists (local-ledger.js:43); search is trimmed (:24). */
export function filtersQuery(filters: LedgerFilters): Record<string, string> {
  return {
    activityId: filters.activityId,
    status: filters.status,
    from: filters.from,
    to: filters.to,
    search: filters.search.trim(),
  };
}

/** Canonical URL form: fixed key order, empty values omitted. */
export function filtersQueryString(filters: LedgerFilters): string {
  const query = new URLSearchParams();
  const entries = filtersQuery(filters);
  for (const key of ['activityId', 'status', 'from', 'to', 'search'] as const) {
    if (entries[key]) query.set(key, entries[key]);
  }
  return query.toString();
}

const text = (value: unknown): string => (typeof value === 'string' ? value : value == null ? '' : String(value));
const count = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) ? value : 0);

function asRow(raw: Record<string, unknown>): LedgerRow {
  return {
    id: text(raw.id),
    code: text(raw.code),
    applicant: text(raw.applicant),
    activity: text(raw.activity),
    purpose: text(raw.purpose),
    amount: count(raw.amount),
    status: text(raw.status),
    expenseDate: text(raw.expenseDate),
    submittedAt: text(raw.submittedAt),
    initialReviewer: text(raw.initialReviewer),
    finalReviewer: text(raw.finalReviewer),
    paidDate: text(raw.paidDate),
    paidAmount: typeof raw.paidAmount === 'number' ? raw.paidAmount : text(raw.paidAmount),
    paymentReference: text(raw.paymentReference),
    retainUntil: text(raw.retainUntil),
    revision: count(raw.revision),
    stateVersion: count(raw.stateVersion),
    paymentStatus: text(raw.paymentStatus),
    canRegisterPayment: raw.canRegisterPayment === true,
  };
}

/** `ledger()` is typed as Record<string, unknown> in the frozen api.ts. */
export function asLedgerPayload(payload: Record<string, unknown>): LedgerPayload {
  const rows = Array.isArray(payload.rows) ? (payload.rows as Record<string, unknown>[]).map(asRow) : [];
  const totals = (payload.totals ?? {}) as Record<string, unknown>;
  return {
    rows,
    totals: {
      count: count(totals.count),
      amountCents: count(totals.amountCents),
      waitingCount: count(totals.waitingCount),
      waitingCents: count(totals.waitingCents),
      paidCount: count(totals.paidCount),
      paidCents: count(totals.paidCents),
    },
  };
}

/** Native renders `¥${item.amount.toFixed(2)}` (:81) — the row amount is already yuan. */
export function rowAmount(row: LedgerRow): string {
  return `¥${row.amount.toFixed(2)}`;
}

export interface TotalLine {
  label: string;
  count: number;
  cents: number;
}

/** totals (:77-78): 申请 / 待打款 / 已登记打款, each `${n} 笔 · ${amount}`. */
export function totalLines(totals: LedgerTotals): TotalLine[] {
  return [
    { label: '申请', count: totals.count, cents: totals.amountCents },
    { label: '待打款', count: totals.waitingCount, cents: totals.waitingCents },
    { label: '已登记打款', count: totals.paidCount, cents: totals.paidCents },
  ];
}