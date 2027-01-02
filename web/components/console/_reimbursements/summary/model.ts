/**
 * Pure helpers for the activity reimbursement summary (活动终审).
 * Mirrors public/app/console/pages/reimbursement-summary.js; money stays in
 * integer cents except the settlement input, which is yuan text by contract.
 */
import { reimbursementCrossChecks, type CrossCheckGroup, type CrossCheckState } from '@njuredcross/shared/reimbursement-cross-checks';
import { requestBlob } from '@/lib/api';
import type { ConsoleReimbursementRequest, ReimbursementActivityRecord, SummaryRecord, SummarySelection } from '../api';
import type { QueueRequest } from '../queue/model';

/** One finance row; the workspace payload adds limit/separate fields. */
export interface SummaryRow {
  requestId: string;
  itemId: string;
  label: string;
  amountCents: number;
  applicant: string;
  activityId?: string;
  status: string;
  canSummarize?: boolean;
  revision?: number;
  stateVersion?: number;
  schoolLimitCents?: number;
  separateReimbursement?: boolean;
  approvedCents?: number | null;
}

export interface SettlementDraft {
  amount: string;
  reason: string;
}

/** reimbursement-summary.js:16 — yuan text, ≤2 decimals, within the school limit. */
export function settlementCents(value: string, row: SummaryRow): number | null {
  if (!/^(?:0|[1-9]\d{0,6})(?:\.\d{1,2})?$/.test(value)) return null;
  const cents = Math.round(Number(value) * 100);
  return cents <= (row.schoolLimitCents ?? row.amountCents) ? cents : null;
}

export const rowLimit = (row: SummaryRow): number => row.schoolLimitCents ?? row.amountCents;

export const settlementDraft = (row: SummaryRow, drafts: Record<string, SettlementDraft>, key: string): SettlementDraft =>
  drafts[key] ?? { amount: (rowLimit(row) / 100).toFixed(2), reason: '' };

/** The activity fields the server requires before a form can be generated. */
const REQUIRED_ACTIVITY_FIELDS: ReadonlyArray<[keyof ReimbursementActivityRecord, string]> = [
  ['date', '活动日期'],
  ['location', '活动地点'],
  ['participantCount', '活动人数'],
  ['description', '目的与内容'],
  ['unitName', '单位名称'],
];

export function activityMissingFields(item: ReimbursementActivityRecord): string[] {
  return REQUIRED_ACTIVITY_FIELDS.filter(([key]) => !item[key]).map(([, label]) => label);
}

/** Non-workspace fallback: derive rows from the request list, as native does. */
export function deriveFinanceItems(requests: ConsoleReimbursementRequest[]): SummaryRow[] {
  return requests.flatMap((request) =>
    request.expenseItems.map((item) => ({
      requestId: request.id,
      itemId: item.id,
      label: item.label ?? '',
      amountCents: item.amountCents ?? 0,
      applicant: request.name,
      activityId: request.activityId,
      status: request.status,
      canSummarize: (request.summaryEligibility as { eligible?: boolean } | undefined)?.eligible,
      revision: request.revision,
      stateVersion: request.stateVersion,
    })),
  );
}

export interface ReturnGroup {
  requestId: string;
  applicant: string;
  cents: number;
  labels: string[];
}

/** reimbursement-summary.js:205 — returns cover every row of the chosen requests. */
export function buildReturnGroups(entries: SummaryRow[], financeItems: SummaryRow[]): ReturnGroup[] {
  const chosen = new Set(entries.map((entry) => entry.requestId));
  const byRequest = new Map<string, ReturnGroup>();
  for (const entry of financeItems.filter((row) => chosen.has(row.requestId))) {
    const group = byRequest.get(entry.requestId) ?? { requestId: entry.requestId, applicant: entry.applicant, cents: 0, labels: [] };
    group.cents += entry.amountCents;
    group.labels.push(entry.label);
    byRequest.set(entry.requestId, group);
  }
  return [...byRequest.values()];
}

export type RowCheckState = CrossCheckState;

export interface RowCheck {
  label: string;
  state: RowCheckState;
}

/** The four verification hints, computed from stored analyses exactly as native. */
export function rowChecks(row: SummaryRow, request: QueueRequest | undefined, group: CrossCheckGroup | undefined): RowCheck[] {
  const sharedInvoice = request?.materialRulesVersion === 1 && request?.singleOrderConfirmed === true;
  const sources = request?.bundle.sources ?? [];
  const analyses = request?.bundle.analyses ?? [];
  const invoiceSources = sources.filter((source) => source.kind === 'invoice' && (sharedInvoice || source.expenseItemId === row.itemId));
  const invoices = analyses.filter(
    (analysis) =>
      analysis.materialKind !== 'supporting' &&
      invoiceSources.some((source) => analysis.page >= (source.startPage ?? 0) && analysis.page <= (source.endPage ?? 0)),
  );
  const completeInvoices =
    invoiceSources.length > 0 &&
    invoiceSources.every((source) => {
      const start = source.startPage ?? 0;
      const end = source.endPage ?? 0;
      return Array.from({ length: end - start + 1 }, (_, index) => start + index).every((page) => invoices.some((analysis) => analysis.page === page));
    });
  const buyer: RowCheckState =
    completeInvoices && invoices.every((analysis) => analysis.buyer?.state === 'matched')
      ? 'matched'
      : invoices.some((analysis) => analysis.buyer?.state === 'different')
        ? 'different'
        : 'unknown';
  const seal: RowCheckState = completeInvoices && invoices.every((analysis) => analysis.seal?.state === 'candidate') ? 'matched' : 'unknown';
  return [
    { label: '抬头', state: buyer },
    { label: '疑似红章', state: seal },
    { label: group?.amountScope === 'order' ? '订单总额（分摊需人工确认）' : '金额', state: group?.amount.state ?? 'unknown' },
    { label: '物资名', state: group?.name.state ?? 'unknown' },
  ];
}

export function checkText(check: RowCheck): string {
  const symbol = check.state === 'matched' ? '✓' : check.state === 'different' ? '✕' : '○';
  const suffix = check.state === 'not-applicable' ? '无需核验' : check.state === 'matched' ? '' : check.state === 'different' ? '有异常' : '待核对';
  return `${symbol} ${check.label}${suffix}`;
}

/** Shared cross-checks over the stored bundle analyses; one pass per request. */
export function requestCrossChecks(request: QueueRequest): CrossCheckGroup[] {
  return reimbursementCrossChecks(request, request.bundle, request.bundle.analyses ?? []);
}

/** Server sends selection detail fields the frozen SummarySelection omits. */
export interface SummarySelectionDetail extends SummarySelection {
  code?: string;
  applicant?: string;
  amountCents?: number;
}

export interface SummaryMaterialGroup {
  requestId: string;
  groupIndex?: number;
  label?: string;
  pageCount?: number;
}

export interface SummaryAttachment {
  requestId: string;
  groupIndex?: number;
  startPage?: number;
  endPage?: number;
}

export interface SummaryLineRow {
  label: string;
  category?: string;
  amountCents: number;
  note?: string;
}

export const recordSelections = (record: SummaryRecord): SummarySelectionDetail[] => record.selections as SummarySelectionDetail[];
export const recordGroups = (record: SummaryRecord): SummaryMaterialGroup[] => (record.materialGroups as SummaryMaterialGroup[] | undefined) ?? [];
export const recordAttachments = (record: SummaryRecord): SummaryAttachment[] => (record.attachments as SummaryAttachment[] | undefined) ?? [];
export const recordRows = (record: SummaryRecord): SummaryLineRow[] => record.rows as unknown as SummaryLineRow[];

export function attachmentPagesLabel(attachment: SummaryAttachment | undefined, group: SummaryMaterialGroup): string {
  if (attachment?.startPage) return `材料包第 ${attachment.startPage}–${attachment.endPage} 页`;
  return group.pageCount ? `${group.pageCount} 页` : 'Word 原件另附';
}

/** filename out of Content-Disposition, RFC 5987 first. */
export function dispositionFilename(disposition: string | null, fallback: string): string {
  if (!disposition) return fallback;
  const extended = /filename\*\s*=\s*(?:UTF-8|utf-8)''([^;]+)/.exec(disposition);
  if (extended) {
    try {
      return decodeURIComponent(extended[1].trim().replace(/^"|"$/g, ''));
    } catch {
      /* fall through to the plain filename */
    }
  }
  const plain = /filename\s*=\s*"?([^";]+)"?/.exec(disposition);
  return plain ? plain[1].trim() : fallback;
}

/** Binary download through requestBlob (telemetry `binary` phase, CSRF handled). */
export async function downloadBinary(url: string, fallbackName: string, signal?: AbortSignal): Promise<void> {
  const { blob, disposition } = await requestBlob(url, { signal });
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = dispositionFilename(disposition, fallbackName);
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}