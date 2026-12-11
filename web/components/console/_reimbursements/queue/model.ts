import {
  INVOICE_FIELD_LABELS,
  MATERIAL_KINDS,
  currentMaterialName,
  invoicePages,
  requestMaterialFilename,
  type MaterialKind,
} from '@njuredcross/shared/reimbursement-files';
import type {
  InvoiceCheckState as SharedInvoiceCheckState,
  PageAnalysis as SharedPageAnalysis,
  RecognizedField,
} from '@njuredcross/shared/invoice-checks';
import type {
  CrossCheckGroup as SharedCrossCheckGroup,
  CrossCheckVerdict,
} from '@njuredcross/shared/reimbursement-cross-checks';
import type { BadgeTone } from '@/components/ui/badge';
import {
  initialStage,
  may,
  reimbursementAmount,
  type ConsoleReimbursementRequest,
  type ReimbursementBundle,
  type ReimbursementWorkflow,
} from '../api';

export interface MaterialFile {
  kind: MaterialKind;
  name: string;
  originalName?: string;
  materialType?: string;
  expenseItemId?: string;
  url: string;
  size?: number;
}

export interface SourceCheck {
  page: number;
  state?: string;
  name?: string;
  method?: string;
  message?: string;
  invoice?: { fields?: Record<string, FieldReading> };
}

export interface BundleSource {
  name?: string;
  originalName?: string;
  kind?: string;
  materialType?: string;
  startPage?: number;
  endPage?: number;
  pages?: number;
  expenseItemId?: string;
  checks?: SourceCheck[];
}

/** invoice-fields.js:165 always emits a state; the shared shape is the single source. */
export type FieldReading = RecognizedField;

export type PageAnalysis = SharedPageAnalysis;

/**
 * The frozen api.ts declares `originalUrls` as a string map, but every payload
 * (and the native renderer) carries an array of file records. The structural
 * shape below is what the endpoints actually return.
 */
export interface QueueBundle extends Omit<ReimbursementBundle, 'originalUrls' | 'sources' | 'analyses'> {
  originalUrls: MaterialFile[];
  sources: BundleSource[];
  analyses?: PageAnalysis[];
  separateExpenseIds?: string[];
  taxMismatchExpenseIds?: string[];
  refreshMergedLayout?: boolean;
}

export interface QueueRequest extends ConsoleReimbursementRequest {
  bundle: QueueBundle;
  materialRulesVersion?: number;
  singleOrderConfirmed?: boolean;
  meetingRelated?: boolean;
  sharedPaymentCents?: number;
  initialAssignment?: { campus?: string; name?: string };
  paymentRecord?: { paidDate?: string; amountCents?: number; actor?: string; reference?: string };
  financeItems?: Record<string, { finalReview?: unknown }>;
}

export type CheckState = SharedInvoiceCheckState;

export interface GroupedFile extends MaterialFile {
  index: number;
}

export interface MaterialGroup {
  kind: 'expense' | 'common' | 'unassigned';
  expenseItemId: string;
  label: string;
  category?: string;
  amountCents?: number;
  files: GroupedFile[];
}

export type Verdict = CrossCheckVerdict;

export type CrossCheckGroup = SharedCrossCheckGroup;

export interface AnalysisNotice {
  page: number;
  type: string;
  message: string;
}

export const asRequest = (item: ConsoleReimbursementRequest): QueueRequest => item as QueueRequest;

export const materialKindLabel = (kind: string | undefined): string =>
  MATERIAL_KINDS[(kind || 'legacy') as MaterialKind] || '原材料';

export const invoiceFieldLabels = INVOICE_FIELD_LABELS;

const PAYMENT_TYPES = ['订单截图', '物流截图', '订单和付款截图', '付款截图', '共用付款账单'];

function filePriority(file: MaterialFile): number {
  if (file.kind === 'invoice') return 0;
  const index = PAYMENT_TYPES.indexOf(file.materialType || '');
  return file.kind === 'supporting' && index >= 0 ? index + 1 : PAYMENT_TYPES.length + 1;
}

/** reimbursement-groups.js — stable expense IDs only; common files are never copied per expense. */
export function materialGroups(item: QueueRequest): MaterialGroup[] {
  const groups: MaterialGroup[] = (item.expenseItems || []).map((expense) => ({
    kind: 'expense',
    expenseItemId: expense.id,
    label: expense.label || '',
    category: expense.category || '',
    amountCents: expense.amountCents,
    files: [],
  }));
  const common: MaterialGroup = { kind: 'common', expenseItemId: '', label: '整份申请材料', amountCents: item.amountCents, files: [] };
  const unassigned: MaterialGroup = { kind: 'unassigned', expenseItemId: '', label: '关联信息待核查', files: [] };
  for (const [index, file] of (item.bundle.originalUrls || []).entries()) {
    let group = groups.find((entry) => entry.expenseItemId === file.expenseItemId);
    if (!['invoice', 'supporting'].includes(file.kind)) group = unassigned;
    if (!group) group = file.kind === 'supporting' && !file.expenseItemId ? common : unassigned;
    group.files.push({ ...file, index });
  }
  for (const group of [...groups, common, unassigned]) {
    group.files.sort((a, b) => filePriority(a) - filePriority(b) || a.index - b.index);
  }
  return [...groups, ...(common.files.length ? [common] : []), ...(unassigned.files.length ? [unassigned] : [])];
}

export function originalFileName(request: QueueRequest | null, bundle: QueueBundle, file: MaterialFile, index: number): string {
  const supporting = bundle.originalUrls.filter((entry) => entry.kind === 'supporting');
  return request
    ? requestMaterialFilename(request, file, index, bundle.originalUrls)
    : currentMaterialName(file.name, file.kind, supporting.indexOf(file));
}

const FEEDBACK_SUPPORTING = ['订单截图', '付款截图', '订单和付款截图'];

/** material-analysis-feedback.js — evidence gaps are described separately from service errors. */
export function analysisFeedback(bundle: QueueBundle, state: CheckState | null): AnalysisNotice[] {
  const sourceFor = (page: number) => bundle.sources?.find((source) => (source.startPage ?? 0) > 0 && page >= (source.startPage ?? 0) && page <= (source.endPage ?? 0));
  const labelFor = (source: BundleSource | undefined) => (source?.kind === 'supporting' ? source.materialType || '补充材料' : '发票 PDF');
  const notices: AnalysisNotice[] = (state?.errors || []).map((error) => {
    const source = sourceFor(error.page);
    const prefix = `第 ${error.page} 页（${labelFor(source)}）`;
    const unsupported = /补充材料不进行发票识别|此类补充材料请查看原件，暂不进行自动核验/.test(error.message);
    return {
      page: error.page,
      type: 'service',
      message: unsupported
        ? `${prefix}：当前识别服务尚未支持该材料的自动核验，请先查看原件。`
        : `${prefix}：识别未完成。${error.message || '请稍后重试或人工核对原件。'}`,
    };
  });
  const failed = new Set(notices.map((notice) => notice.page));
  for (const result of state?.analyses || []) {
    const source = sourceFor(result.page);
    if (failed.has(result.page) || source?.kind !== 'supporting' || !FEEDBACK_SUPPORTING.includes(source.materialType || '')) continue;
    const prefix = `第 ${result.page} 页（${source.materialType}）`;
    if (!result.supporting) {
      notices.push({ page: result.page, type: 'unavailable', message: `${prefix}：尚无有效的材料提取结果，请查看原件并核对材料类型。` });
      continue;
    }
    const needed: [string, string][] =
      source.materialType === '订单截图'
        ? [['productName', '物资名']]
        : source.materialType === '付款截图'
          ? [['paidAmount', '付款金额']]
          : [['productName', '物资名'], ['paidAmount', '付款金额']];
    const conflicting = needed.filter(([key]) => result.supporting?.[key]?.state === 'conflict');
    if (conflicting.length) {
      notices.push({
        page: result.page,
        type: 'conflict',
        message: `${prefix}：${conflicting.map(([, name]) => name).join('和')}信息存在冲突，请展开识别详情并核对原件${conflicting.some(([key]) => key === 'paidAmount') ? '及交易、退款情况' : ''}。`,
      });
      continue;
    }
    const missing = needed.filter(([key]) => result.supporting?.[key]?.state !== 'extracted');
    if (missing.length) {
      notices.push({
        page: result.page,
        type: 'unrecognized',
        message: `${prefix}：未提取到有效${missing.map(([, name]) => name).join('和')}，请确认该页是否为清晰、完整的${source.materialType}，并核对原件。`,
      });
    }
  }
  return notices.sort((a, b) => a.page - b.page);
}

export function statusTone(status: string): BadgeTone {
  return status === 'approved' ? 'success' : ['returned', 'initial_returned'].includes(status) ? 'warning' : 'info';
}

export const mayHandle = (item: QueueRequest, workflow: ReimbursementWorkflow | undefined): boolean =>
  (initialStage(item) && may(workflow, 'initial')) || (item.status === 'final_pending' && may(workflow, 'final'));

export const mayPay = (item: QueueRequest, workflow: ReimbursementWorkflow | undefined): boolean =>
  workflow?.paymentRegistration === true && may(workflow, 'payment') && item.paymentEligibility?.eligible === true;

export interface RowAction {
  label: string;
  variant: 'secondary' | 'ghost';
  payment: boolean;
}

export function rowAction(item: QueueRequest, workflow: ReimbursementWorkflow | undefined): RowAction {
  if (mayHandle(item, workflow)) return { label: item.status === 'final_pending' ? '复审材料' : '初审材料', variant: 'secondary', payment: false };
  if (mayPay(item, workflow)) return { label: '登记打款', variant: 'secondary', payment: true };
  return { label: '查看记录', variant: 'ghost', payment: false };
}

export function filterByStatus(requests: QueueRequest[], filter: string): QueueRequest[] {
  return requests.filter((item) => {
    if (!filter) return true;
    if (filter === 'paid') return item.paymentStatus === 'paid';
    return item.status === filter && item.paymentStatus !== 'paid';
  });
}

export interface ActivityGroup {
  key: string;
  title: string;
  items: QueueRequest[];
}

export function groupByActivity(items: QueueRequest[]): ActivityGroup[] {
  const groups = new Map<string, QueueRequest[]>();
  for (const item of items) {
    const key = item.activityId || '';
    const bucket = groups.get(key);
    if (bucket) bucket.push(item);
    else groups.set(key, [item]);
  }
  return [...groups.entries()].map(([key, group]) => ({
    key,
    title: `${group[0].activityName || '未关联活动'} · ${group.length} 份申请`,
    items: group,
  }));
}

export function queueCount(requests: QueueRequest[], shown: number): string {
  const initial = requests.filter((item) => initialStage(item)).length;
  const final = requests.filter((item) => item.status === 'final_pending').length;
  return `当前 ${shown} 份申请 · 初审 ${initial} 份 · 复审 ${final} 份`;
}

export function defaultStatusFilter(workflow: ReimbursementWorkflow | undefined): string {
  if (may(workflow, 'initial')) return 'pending';
  if (may(workflow, 'final')) return 'final_pending';
  if (may(workflow, 'payment')) return 'approved';
  return '';
}

export function finalReturnNote(item: QueueRequest): string {
  const events = item.history || [];
  for (let index = events.length - 1; index >= 0; index -= 1) {
    if (events[index].action === 'final-return') return events[index].note || '请核查审核记录。';
  }
  return '请核查审核记录。';
}

export const amountText = (cents: number | null | undefined): string =>
  Number.isSafeInteger(cents) ? reimbursementAmount(cents as number) : '未可靠识别';

export { invoicePages };

const TZ = 'Asia/Shanghai';
const dateTimeFormat = new Intl.DateTimeFormat('zh-CN', {
  timeZone: TZ,
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

export function dateTime(value: unknown, fallback = '—'): string {
  if (!value) return fallback;
  const text = String(value).trim();
  if (!text) return fallback;
  const parsed = new Date(/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/.test(text) ? text.replace(' ', 'T') : text);
  return Number.isNaN(parsed.getTime()) ? fallback : dateTimeFormat.format(parsed);
}

export const yuanInput = (cents: number | null | undefined): string => ((cents ?? 0) / 100).toFixed(2);