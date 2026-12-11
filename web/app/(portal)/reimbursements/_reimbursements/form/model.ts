'use client';

/**
 * Pure state + derivations for the 财务报销 application form
 * (public/app/portal/pages/reimbursements.js:26-357, REIMBURSEMENTS_SPEC §6).
 *
 * Everything here is side-effect free except `buildUploadForm`, which only
 * touches the network through `requestBlob` (the single binary boundary,
 * NOTES §11.19). The reducer keeps the three-level activity cascade atomic:
 * campus → category → activity resolve in one transition, exactly as native's
 * renderActivityCategories() → renderActivityOptions() chain does.
 *
 * Money is cents on the wire; yuan strings only exist inside inputs.
 */
import {
  MATERIAL_KINDS,
  SUPPORTING_MATERIAL_TYPES,
  materialExtension,
  materialFilename,
  type MaterialKind,
  type RailJourney,
} from '@njuredcross/shared/reimbursement-files';
import { MB, UPLOAD_LIMITS } from '@njuredcross/shared/reimbursement-limits';
import {
  reimbursementActivityCategory,
  reimbursementCampus,
  reimbursementCategoryOptions,
} from '@njuredcross/shared/reimbursement-activities';
import {
  REIMBURSEMENT_CATEGORIES,
  reimbursementMaterialHint,
  reimbursementMaterialIssues,
  requiredReimbursementMaterials,
} from '@njuredcross/shared/reimbursement-material-rules';
import { requestBlob } from '@/lib/api';
import {
  recentActivities,
  type ReimbursementActivity,
  type ReimbursementExpenseItem,
  type ReimbursementRequest,
} from '../model';

/* --------------------------------------------------------------------------
   Field names — native's `name` attributes, kept so probes and the view's
   focusForm() (`[name="reimbursementName"]`) address the same controls.
   -------------------------------------------------------------------------- */

export const FIELD = {
  name: 'reimbursementName',
  amount: 'reimbursementAmount',
  activity: 'reimbursementActivity',
  campus: 'reimbursementCampus',
  category: 'reimbursementActivityCategory',
  date: 'expenseDate',
  purpose: 'reimbursementPurpose',
  voucher: 'voucherNote',
  meeting: 'reimbursementMeeting',
  shared: 'sharedPaymentAmount',
} as const;

export const RAIL_CATEGORY = '火车票/高铁票';
export const SHARED_BILL = '共用付款账单';
export const MAX_EXPENSES = 50;

export const HINT_IDLE = '选择材料并填写申请信息后，即可提交审核。';
export const HINT_UPLOADING = '正在上传和整理材料，请保留当前页面。';
export const HINT_REGISTERING = '材料已就绪，正在登记申请。';
export const HINT_RETRY_READY = '材料已就绪。重试会沿用本次已上传的材料。';
export const HINT_RETRY_UPLOAD = '可核对材料后重试上传。';

export const TITLE_UPLOAD_FAILED = '材料上传未完成，原件和表单已保留';
export const TITLE_UNCERTAIN = '提交结果待确认，填写内容已保留';
export const TITLE_REJECTED = '申请未提交，填写内容已保留';

export const UPLOAD_LIMIT_HINT = `最多 ${UPLOAD_LIMITS.files} 份 · 单份 ${UPLOAD_LIMITS.fileMB} MB · 总计 ${UPLOAD_LIMITS.totalMB} MB · 合计不超过 ${UPLOAD_LIMITS.pages} 页`;
export const UPLOAD_INTRO =
  '发票与补充材料分开上传，按报销人、类别、项目自动命名；补充材料提交后自动合成一份 Word，原件内容不变。';
export const UPLOAD_INTRO_LEGACY = '上传本次报销的 PDF 原件，可调整材料顺序。';
export const REQUIREMENTS_FOOTER =
  '订单与付款截图可上传图片、PDF，也可直接上传 Word（平台自动提取其中图片并整理成一份 Word）；发票与行程单请上传 PDF 原件。';

/* --------------------------------------------------------------------------
   Rows
   -------------------------------------------------------------------------- */

export interface RailState {
  fromStation: string;
  toStation: string;
  journey: string;
}

export interface ExpenseRow {
  /** Stable React key and the suffix of every control name in the row. */
  seq: number;
  /** Wire id; server ids are preserved on supplement (native addRow). */
  id: string;
  category: string;
  label: string;
  /** Yuan string, exactly as typed. */
  amount: string;
  note: string;
  rail: RailState;
  /** A returned claim keeps its original journey, so rail may stay empty. */
  originalRailJourney?: RailJourney;
}

/** Retained originals have no File yet: bytes are re-read at upload time. */
export type MaterialSource = File | { name: string; size: number };

export interface MaterialEntry {
  seq: number;
  file: MaterialSource;
  kind: MaterialKind;
  expenseItemId: string;
  materialType: string;
  retained?: boolean;
  originalIndex?: number;
  url?: string;
}

export interface RevisionSource {
  requestId: string;
  revision: number;
  stateVersion?: number;
  bundleId: string;
}

export interface UploadedBundle {
  id: string;
  pageCount?: number;
  [key: string]: unknown;
}

export interface Feedback {
  tone: 'error' | 'warning' | 'info';
  title?: string;
  message: string;
}

export interface ReadBack {
  state: 'pending' | 'done' | 'failed';
  message: string;
}

export interface FormState {
  name: string;
  purpose: string;
  campus: string;
  activityCategory: string;
  activityId: string;
  expenseDate: string;
  dateEdited: boolean;
  voucherNote: string;
  meeting: 'no' | 'yes';
  singleOrder: boolean;
  sharedPayment: string;
  expenses: ExpenseRow[];
  files: MaterialEntry[];
  nextExpenseSeq: number;
  nextFileSeq: number;
  errors: Record<string, string>;
  feedback: Feedback | null;
  /** Upload-limit warning. Native wrote it to the page status; §1 keeps it in-panel. */
  warning: string | null;
  hint: string;
  busy: boolean;
  registering: boolean;
  bundle: UploadedBundle | null;
  idempotencyKey: string;
  supplement: ReimbursementRequest | null;
  revisionSource: RevisionSource | null;
  rulesVersion: 0 | 1;
  readBack: ReadBack | null;
  /** Set when the feedback block must be scrolled into view (native :281/:289). */
  scrollFeedback: boolean;
}

export function expenseName(row: ExpenseRow, part: 'Category' | 'Label' | 'Amount' | 'Note'): string {
  return `expense${part}${row.seq}`;
}

export function railName(row: ExpenseRow, part: 'FromStation' | 'ToStation' | 'Journey'): string {
  return `expenseRail${row.seq}${part}`;
}

export function materialExpenseName(entry: MaterialEntry): string {
  return `materialExpense${entry.seq}`;
}

export function materialTypeName(entry: MaterialEntry): string {
  return `materialType${entry.seq}`;
}

/* --------------------------------------------------------------------------
   Money (native :110-119)
   -------------------------------------------------------------------------- */

const AMOUNT_PATTERN = /^(?:0|[1-9]\d{0,6})(?:\.\d{1,2})?$/;

export function cents(value: string): number | null {
  if (!AMOUNT_PATTERN.test(value)) return null;
  const [yuan, fraction = ''] = value.split('.');
  const total = Number(yuan) * 100 + Number(fraction.padEnd(2, '0'));
  return total > 0 ? total : null;
}

/** Any invalid line blanks the whole total — never a partial sum. */
export function totalAmount(rows: readonly ExpenseRow[]): string {
  const values = rows.map((row) => cents(row.amount.trim()));
  const sum = values.every((value) => value !== null) ? values.reduce((acc, value) => acc + (value ?? 0), 0) : 0;
  return sum > 0 ? (sum / 100).toFixed(2) : '';
}

export function railValue(row: ExpenseRow): RailJourney | undefined {
  const fromStation = row.rail.fromStation.trim();
  const toStation = row.rail.toStation.trim();
  return fromStation || toStation ? { fromStation, toStation, journey: row.rail.journey } : undefined;
}

/* --------------------------------------------------------------------------
   Activity cascade (native :41-78)
   -------------------------------------------------------------------------- */

export interface Cascade {
  available: ReimbursementActivity[];
  categories: string[];
  categoryOptions: { value: string; label: string }[];
  visible: ReimbursementActivity[];
  activityOptions: { value: string; label: string }[];
  activityPlaceholder: string;
  categoryPlaceholder: string;
}

/**
 * The frozen `ActivityLike` (packages/shared/types/activity-taxonomy.d.ts) omits
 * `category`, although `reimbursementActivityCategory` reads it first and the
 * live catalogue returns it. Local widening only — the shared declaration is
 * not ours to edit (reported as a frozen-layer gap).
 */
export type CatalogueActivity = ReimbursementActivity & { category?: string };

function catalogueCategory(activity: ReimbursementActivity | undefined): string {
  return (activity as CatalogueActivity | undefined)?.category || '';
}

/** The original association of a returned claim, even outside the 30-day window. */
export function originalActivityOf(
  supplement: ReimbursementRequest | null,
  activities: readonly ReimbursementActivity[],
): CatalogueActivity | null {
  if (!supplement?.activityId) return null;
  const catalog = activities.find((activity) => activity.id === supplement.activityId);
  return {
    ...catalog,
    id: supplement.activityId,
    name: supplement.activityName || catalog?.name || '原申请活动',
    date: catalog?.date || supplement.expenseDate || '',
    campus: catalog?.campus || supplement.initialAssignment?.campus || '',
    category: catalogueCategory(catalog),
  };
}

export function availableActivities(
  activities: readonly ReimbursementActivity[],
  grouping: boolean,
  original: ReimbursementActivity | null,
): ReimbursementActivity[] {
  const recent = recentActivities(activities, grouping);
  return original && !recent.some((item) => item.id === original.id) ? [...recent, original] : recent;
}

export function activityLabel(activity: ReimbursementActivity, originalId: string | undefined): string {
  // 同一天可能排多个班次（献血车 10:00 / 13:00）：不带时段两条选项文字完全一样。
  return `${activity.name || '未命名活动'} · ${activity.date || '日期未登记'}${activity.timeSlot ? ` ${activity.timeSlot}` : ''}${
    activity.id === originalId ? '（原申请活动）' : ''
  }`;
}

export function cascade(
  state: Pick<FormState, 'campus' | 'activityCategory' | 'supplement'>,
  activities: readonly ReimbursementActivity[],
  grouping: boolean,
): Cascade {
  const original = originalActivityOf(state.supplement, activities);
  const available = availableActivities(activities, grouping, original);
  const inCampus = available.filter((item) => !grouping || reimbursementCampus(item.campus) === state.campus);
  const categories = [...new Set(inCampus.map(reimbursementActivityCategory))].sort((a, b) => a.localeCompare(b, 'zh-CN'));
  const categoryOptions = [
    { value: '', label: !state.campus ? '请先选择活动校区' : '请选择活动类别' },
    ...reimbursementCategoryOptions(state.activityCategory, { unclassified: categories.includes('未分类') }).slice(1),
  ];
  const visible = inCampus.filter((item) => !grouping || reimbursementActivityCategory(item) === state.activityCategory);
  const activityPlaceholder =
    grouping && !state.campus
      ? '请先选择活动校区'
      : grouping && !state.activityCategory
        ? '请先选择活动类别'
        : visible.length
          ? '请选择对应活动'
          : '该校区、该类别近 30 天暂无活动';
  return {
    available,
    categories,
    categoryOptions,
    visible,
    activityOptions: [
      { value: '', label: activityPlaceholder },
      ...visible.map((item) => ({ value: item.id || '', label: activityLabel(item, original?.id) })),
    ],
    activityPlaceholder,
    categoryPlaceholder: categoryOptions[0].label,
  };
}

/**
 * Native renderActivityOptions(): a selection that fell out of the visible list
 * is dropped, and an untouched 活动日期 is cleared with it.
 */
function resolveActivity(
  state: FormState,
  campus: string,
  activityCategory: string,
  activities: readonly ReimbursementActivity[],
  grouping: boolean,
): Pick<FormState, 'campus' | 'activityCategory' | 'activityId' | 'expenseDate' | 'dateEdited'> {
  const view = cascade({ campus, activityCategory, supplement: state.supplement }, activities, grouping);
  const keep = view.visible.some((item) => item.id === state.activityId);
  const activityId = keep ? state.activityId : '';
  const cleared = !keep && state.activityId !== '';
  return {
    campus,
    activityCategory,
    activityId,
    expenseDate: cleared && !state.dateEdited ? '' : state.expenseDate,
    dateEdited: cleared && !state.dateEdited ? false : state.dateEdited,
  };
}

/* --------------------------------------------------------------------------
   Rules, requirements, material derivations (native :88-95, :192-247)
   -------------------------------------------------------------------------- */

export interface MaterialRules {
  materialRulesVersion?: number;
  meetingRelated?: boolean;
  singleOrderConfirmed?: boolean;
}

export function rulesOf(state: Pick<FormState, 'rulesVersion' | 'meeting' | 'singleOrder'>, typedUploads: boolean): MaterialRules {
  return state.rulesVersion === 1 && typedUploads
    ? { materialRulesVersion: 1, meetingRelated: state.meeting === 'yes', singleOrderConfirmed: state.singleOrder }
    : {};
}

export function requirementTypes(rows: readonly ExpenseRow[], meeting: boolean): string[] {
  return [...new Set(rows.flatMap((row) => requiredReimbursementMaterials(row.category, meeting)))];
}

export function requirementHint(type: string): string {
  return reimbursementMaterialHint(type);
}

export function hasSharedBill(files: readonly MaterialEntry[]): boolean {
  return files.some((entry) => entry.materialType === SHARED_BILL);
}

/** legacy originals are listed under 发票, exactly as native renderFiles(). */
export function sectionKind(entry: MaterialEntry): 'invoice' | 'supporting' {
  return entry.kind === 'supporting' ? 'supporting' : 'invoice';
}

export function fileSummary(files: readonly MaterialEntry[], typedUploads: boolean): string {
  if (!files.length) return '尚未选择材料';
  const size = (files.reduce((sum, entry) => sum + entry.file.size, 0) / MB).toFixed(2);
  const count = typedUploads
    ? `发票 ${files.filter((entry) => sectionKind(entry) === 'invoice').length} 份 · 补充材料 ${
        files.filter((entry) => entry.kind === 'supporting').length
      } 份`
    : `已选择 ${files.length} 份`;
  return `${count} · ${size} MB`;
}

export function materialDisplayName(
  entry: MaterialEntry,
  index: number,
  state: FormState,
  typedUploads: boolean,
): string {
  if (!typedUploads) return entry.file.name;
  const expense = state.expenses.find((row) => row.id === entry.expenseItemId);
  const rawAmount = expense?.amount.trim() || '';
  const amountCents = rawAmount ? cents(rawAmount) : null;
  return materialFilename({
    name: state.name,
    category: expense?.category,
    railJourney: expense ? railValue(expense) : undefined,
    purpose: state.purpose,
    label: expense?.label || state.purpose,
    kind: entry.kind,
    index: entry.kind === 'supporting' ? state.files.slice(0, index).filter((file) => file.kind === 'supporting').length : index,
    originalName: entry.file.name,
    materialType: entry.kind === 'supporting' ? entry.materialType : '',
    amount: amountCents !== null ? (amountCents / 100).toFixed(2) : expense ? rawAmount : totalAmount(state.expenses),
  });
}

export function invalidAssociations(
  files: readonly MaterialEntry[],
  expenses: readonly ExpenseRow[],
  typedUploads: boolean,
): boolean {
  return (
    typedUploads &&
    files.some(
      (entry) =>
        ((entry.kind === 'invoice' || entry.expenseItemId) && !expenses.some((row) => row.id === entry.expenseItemId)) ||
        (entry.kind === 'supporting' && !entry.materialType),
    )
  );
}

export function associationMessage(
  files: readonly MaterialEntry[],
  expenses: readonly ExpenseRow[],
  typedUploads: boolean,
): string {
  const missingType = typedUploads && files.some((entry) => entry.kind === 'supporting' && !entry.materialType);
  const missingExpense =
    typedUploads &&
    files.some((entry) => (entry.kind === 'invoice' || entry.expenseItemId) && !expenses.some((row) => row.id === entry.expenseItemId));
  return [
    missingExpense ? '请为每份发票选择对应的支出项目；已移除项目的材料需重新关联。' : '',
    missingType ? '请为每份补充材料选择材料类型。' : '',
  ]
    .filter(Boolean)
    .join(' ');
}

/* --------------------------------------------------------------------------
   Upload limits (native :225-227, :251-253) — all-or-nothing, never partial
   -------------------------------------------------------------------------- */

export function acceptedFormats(kind: MaterialKind, supportingFormats: readonly string[]): string[] {
  return kind === 'invoice' ? ['pdf'] : [...supportingFormats];
}

export function uploadWarning(supportingFormats: readonly string[]): string {
  return `发票请上传 PDF；补充材料支持 ${supportingFormats.join('、').toUpperCase()}。请同时遵守数量和大小限制，原列表已保留。`;
}

export const REPLACE_REJECTED = '替换文件的格式或大小不符合上传要求，原材料已保留。';

function withinLimits(entries: readonly MaterialEntry[], supportingFormats: readonly string[]): boolean {
  if (entries.length > UPLOAD_LIMITS.files) return false;
  if (
    entries.some(
      ({ file, kind, retained }) =>
        !retained &&
        (!acceptedFormats(kind === 'legacy' ? 'invoice' : kind, supportingFormats).includes(materialExtension(file.name)) ||
          !file.size ||
          file.size > UPLOAD_LIMITS.fileMB * MB),
    )
  )
    return false;
  return entries.reduce((sum, entry) => sum + entry.file.size, 0) <= UPLOAD_LIMITS.totalMB * MB;
}

/** Invoices first, supporting after — stable inside each kind (native :250). */
function orderFiles(entries: MaterialEntry[]): MaterialEntry[] {
  return [...entries].sort((a, b) => Number(sectionKind(a) === 'supporting') - Number(sectionKind(b) === 'supporting'));
}

/* --------------------------------------------------------------------------
   Retained originals (portal/reimbursement-retained-materials.js:2-8)
   -------------------------------------------------------------------------- */

export function retainedMaterialEntries(request: ReimbursementRequest): MaterialEntry[] {
  return (request.bundle?.originalUrls || []).map((original, index) => ({
    seq: index,
    file: { name: original.originalName || original.name, size: original.size || 0 },
    kind: (original.kind || 'legacy') as MaterialKind,
    expenseItemId: original.expenseItemId || '',
    materialType: original.materialType || '',
    retained: true,
    originalIndex: index,
    url: original.url,
  }));
}

const ORIGINAL_PATH = /^\/api\/(?:preview\/)?reimbursements\/bundles\//;

/**
 * Multipart body for POST /bundles. Field vocabulary is closed:
 * files / invoices / supporting + manifest + revisionSource.
 */
export async function buildUploadForm(
  files: readonly MaterialEntry[],
  { typedUploads, revisionSource, retainOnServer }: { typedUploads: boolean; revisionSource: RevisionSource | null; retainOnServer: boolean },
): Promise<FormData> {
  const data = new FormData();
  const uploads = files.filter((entry) => !entry.retained);
  const keepOriginals = Boolean(revisionSource && retainOnServer);
  if (revisionSource && keepOriginals) {
    data.append(
      'revisionSource',
      JSON.stringify({
        ...revisionSource,
        entries: files.map((entry) => ({
          ...(entry.retained ? { originalIndex: entry.originalIndex } : { uploadIndex: uploads.indexOf(entry) }),
          expenseItemId: entry.expenseItemId || '',
          materialType: entry.materialType || '',
        })),
      }),
    );
  }
  const toUpload = keepOriginals ? uploads : files;
  for (const entry of toUpload) {
    let file: File;
    if (entry.retained) {
      // Never follow arbitrary caller URLs: same origin, bundle route, own index.
      const url = new URL(entry.url || '', window.location.origin);
      if (
        !revisionSource ||
        url.origin !== window.location.origin ||
        !ORIGINAL_PATH.test(url.pathname) ||
        !url.pathname.endsWith(`/${encodeURIComponent(revisionSource.bundleId)}/original/${entry.originalIndex}`)
      )
        throw new Error('原附件地址不正确，请重新打开申请。');
      let blob: Blob;
      try {
        const payload = await requestBlob(`${url.pathname}${url.search}`);
        blob = payload.blob;
      } catch {
        throw new Error('原附件读取失败，现有材料已保留，请稍后重试。');
      }
      file = new File([blob], entry.file.name, { type: blob.type || 'application/octet-stream' });
    } else {
      file = entry.file as File;
    }
    data.append(typedUploads ? (entry.kind === 'invoice' ? 'invoices' : 'supporting') : 'files', file);
  }
  if (typedUploads)
    data.append('manifest', JSON.stringify(toUpload.map((entry) => ({ expenseItemId: entry.expenseItemId, materialType: entry.materialType || '' }))));
  return data;
}

/* --------------------------------------------------------------------------
   Validation (native :269-290 + shared/reimbursement-rail-journey.js:12-18)
   -------------------------------------------------------------------------- */

export interface Validation {
  errors: Record<string, string>;
  firstInvalid: string | null;
  issues: string[];
  association: string | null;
}

export function validateForm(
  state: FormState,
  { typedUploads, grouping }: { typedUploads: boolean; grouping: boolean },
): Validation {
  const errors: Record<string, string> = {};
  let firstInvalid: string | null = null;
  const require = (name: string, value: string) => {
    if (!value.trim()) {
      errors[name] = '请填写此项';
      firstInvalid ||= name;
    }
  };
  if (grouping) {
    require(FIELD.campus, state.campus);
    require(FIELD.category, state.activityCategory);
  }
  require(FIELD.activity, state.activityId);
  require(FIELD.name, state.name);
  require(FIELD.date, state.expenseDate);
  require(FIELD.amount, totalAmount(state.expenses));
  require(FIELD.purpose, state.purpose);
  for (const row of state.expenses) {
    if (typedUploads) require(expenseName(row, 'Category'), row.category);
    require(expenseName(row, 'Label'), row.label);
    require(expenseName(row, 'Amount'), row.amount);
  }
  for (const row of state.expenses) {
    if (cents(row.amount.trim()) === null) {
      errors[expenseName(row, 'Amount')] = '请填写正数金额，最多两位小数';
      firstInvalid ||= expenseName(row, 'Amount');
    }
  }
  for (const row of state.expenses) {
    if (row.category !== RAIL_CATEGORY) continue;
    const required = !state.supplement || Boolean(row.originalRailJourney);
    const rail = row.rail;
    if (!required && !rail.fromStation.trim() && !rail.toStation.trim()) continue;
    for (const part of ['FromStation', 'ToStation', 'Journey'] as const) {
      const value = part === 'FromStation' ? rail.fromStation : part === 'ToStation' ? rail.toStation : rail.journey;
      if (!value.trim()) {
        errors[railName(row, part)] = '请填写此项';
        firstInvalid ||= railName(row, part);
      }
    }
    if (!errors[railName(row, 'FromStation')] && !errors[railName(row, 'ToStation')] && rail.fromStation.trim() === rail.toStation.trim()) {
      errors[railName(row, 'ToStation')] = '出发站与到达站不能相同';
      firstInvalid ||= railName(row, 'ToStation');
    }
  }
  const sharedPaymentAmount = hasSharedBill(state.files) && typedUploads ? state.sharedPayment.trim() : '';
  const sharedCents = sharedPaymentAmount ? cents(sharedPaymentAmount) : null;
  const issues = reimbursementMaterialIssues(
    {
      ...rulesOf(state, typedUploads),
      // The frozen declaration types this `number | undefined`; native passes
      // null. Both fail Number.isSafeInteger, so the key is simply omitted.
      ...(sharedCents !== null ? { sharedPaymentCents: sharedCents } : {}),
      voucherNote: state.voucherNote,
      expenseItems: state.expenses.map((row) => ({ id: row.id, category: row.category })),
    },
    state.files.map((entry) => ({
      kind: entry.kind,
      name: entry.file.name,
      originalName: entry.file.name,
      materialType: entry.materialType,
      expenseItemId: entry.expenseItemId,
      file: { name: entry.file.name },
    })),
  );
  const association = invalidAssociations(state.files, state.expenses, typedUploads)
    ? associationMessage(state.files, state.expenses, typedUploads)
    : null;
  return { errors, firstInvalid, issues, association };
}

/* --------------------------------------------------------------------------
   Reducer
   -------------------------------------------------------------------------- */

export type FormAction =
  | { type: 'field'; name: string; value: string }
  | { type: 'date'; value: string }
  | { type: 'meeting'; value: string }
  | { type: 'singleOrder'; value: boolean }
  | { type: 'campus'; value: string; activities: readonly ReimbursementActivity[]; grouping: boolean }
  | { type: 'category'; value: string; activities: readonly ReimbursementActivity[]; grouping: boolean }
  | { type: 'activity'; value: string; activities: readonly ReimbursementActivity[]; grouping: boolean }
  | { type: 'expense'; seq: number; part: 'category' | 'label' | 'amount' | 'note'; value: string }
  | { type: 'rail'; seq: number; part: keyof RailState; value: string }
  | { type: 'addExpense' }
  | { type: 'removeExpense'; seq: number }
  | { type: 'addFiles'; files: File[]; kind: MaterialKind; supportingFormats: readonly string[] }
  | { type: 'replaceFile'; seq: number; file: File; supportingFormats: readonly string[] }
  | { type: 'removeFile'; seq: number }
  | { type: 'moveFile'; seq: number; direction: -1 | 1 }
  | { type: 'material'; seq: number; part: 'expenseItemId' | 'materialType'; value: string }
  | { type: 'errors'; errors: Record<string, string> }
  | { type: 'feedback'; feedback: Feedback | null; scroll?: boolean }
  | { type: 'warning'; message: string | null }
  | { type: 'hint'; hint: string }
  | { type: 'busy'; busy: boolean; registering?: boolean }
  | { type: 'bundle'; bundle: UploadedBundle | null }
  | { type: 'readBack'; readBack: ReadBack | null }
  | { type: 'scrolled' }
  | { type: 'reset'; name: string }
  | { type: 'supplement'; request: ReimbursementRequest; activities: readonly ReimbursementActivity[]; grouping: boolean; name: string };

function newExpense(seq: number, row: Partial<Omit<ExpenseRow, 'rail'>> & { rail?: Partial<RailState> } = {}): ExpenseRow {
  return {
    seq,
    id: row.id || String(seq + 1),
    category: row.category || '',
    label: row.label || '',
    amount: row.amount || '',
    note: row.note || '',
    rail: {
      fromStation: row.rail?.fromStation || '',
      toStation: row.rail?.toStation || '',
      journey: row.rail?.journey || '单程',
    },
    ...(row.originalRailJourney ? { originalRailJourney: row.originalRailJourney } : {}),
  };
}

/** Every material mutation drops the uploaded bundle and mints a new key. */
function invalidate(state: FormState): FormState {
  return { ...state, bundle: null, idempotencyKey: newKey(), hint: HINT_IDLE, readBack: null };
}

export function newKey(): string {
  return globalThis.crypto?.randomUUID?.() ?? `rb-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function blankForm(name: string): FormState {
  return {
    name,
    purpose: '',
    campus: '',
    activityCategory: '',
    activityId: '',
    expenseDate: '',
    dateEdited: false,
    voucherNote: '',
    meeting: 'no',
    singleOrder: false,
    sharedPayment: '',
    expenses: [newExpense(0)],
    files: [],
    nextExpenseSeq: 1,
    nextFileSeq: 0,
    errors: {},
    feedback: null,
    warning: null,
    hint: HINT_IDLE,
    busy: false,
    registering: false,
    bundle: null,
    idempotencyKey: newKey(),
    supplement: null,
    revisionSource: null,
    rulesVersion: 1,
    readBack: null,
    scrollFeedback: false,
  };
}

/** native supplement() :340-357 — historical claims keep their own rules version. */
export function supplementForm(
  request: ReimbursementRequest,
  activities: readonly ReimbursementActivity[],
  sessionName: string,
): FormState {
  const base = blankForm(request.name || sessionName);
  const original = originalActivityOf(request, activities);
  const rows: ReimbursementExpenseItem[] = request.expenseItems?.length
    ? request.expenseItems
    : [{ id: '', category: '', label: request.purpose, amountCents: request.amountCents, note: '' }];
  const expenses = rows.map((row, index) =>
    newExpense(index, {
      id: row.id,
      category: row.category,
      label: row.label,
      amount: ((row.amountCents ?? 0) / 100).toFixed(2),
      note: row.note,
      rail: row.railJourney,
      originalRailJourney: row.railJourney,
    }),
  );
  const campus = reimbursementCampus(original?.campus);
  const activityCategory = original ? reimbursementActivityCategory(original) : '';
  return {
    ...base,
    expenses,
    nextExpenseSeq: expenses.length,
    files: retainedMaterialEntries(request),
    nextFileSeq: (request.bundle?.originalUrls || []).length,
    rulesVersion: request.materialRulesVersion === 1 ? 1 : 0,
    meeting: request.meetingRelated ? 'yes' : 'no',
    singleOrder: request.singleOrderConfirmed === true,
    sharedPayment: Number.isSafeInteger(request.sharedPaymentCents) ? ((request.sharedPaymentCents as number) / 100).toFixed(2) : '',
    purpose: request.purpose || '',
    supplement: request,
    revisionSource: request.bundle
      ? { requestId: request.id, revision: request.revision, stateVersion: request.stateVersion, bundleId: request.bundle.id }
      : null,
    campus,
    activityCategory,
    activityId: request.activityId || '',
    expenseDate: request.expenseDate || '',
    dateEdited: Boolean(request.expenseDate),
    voucherNote: request.voucherNote || '',
  };
}

export function formReducer(state: FormState, action: FormAction): FormState {
  switch (action.type) {
    case 'field': {
      const errors = { ...state.errors };
      delete errors[action.name];
      const next = { ...state, errors };
      if (action.name === FIELD.name) return { ...next, name: action.value };
      if (action.name === FIELD.purpose) return { ...next, purpose: action.value };
      if (action.name === FIELD.voucher) return { ...next, voucherNote: action.value };
      if (action.name === FIELD.shared) return { ...next, sharedPayment: action.value };
      return next;
    }
    case 'date':
      return { ...state, expenseDate: action.value, dateEdited: true, errors: omit(state.errors, FIELD.date) };
    case 'meeting':
      return { ...state, meeting: action.value === 'yes' ? 'yes' : 'no' };
    case 'singleOrder':
      return { ...state, singleOrder: action.value };
    case 'campus':
      return {
        ...state,
        ...resolveActivity(state, action.value, '', action.activities, action.grouping),
        errors: omit(state.errors, FIELD.campus, FIELD.category, FIELD.activity),
      };
    case 'category':
      return {
        ...state,
        ...resolveActivity(state, state.campus, action.value, action.activities, action.grouping),
        errors: omit(state.errors, FIELD.category, FIELD.activity),
      };
    case 'activity': {
      const view = cascade(state, action.activities, action.grouping);
      const selected = view.available.find((item) => item.id === action.value);
      const fill = !state.dateEdited || !state.expenseDate;
      return {
        ...state,
        activityId: action.value,
        expenseDate: fill ? selected?.date || '' : state.expenseDate,
        dateEdited: fill ? false : state.dateEdited,
        errors: omit(state.errors, FIELD.activity, FIELD.date),
      };
    }
    case 'expense': {
      const expenses = state.expenses.map((row) => (row.seq === action.seq ? { ...row, [action.part]: action.value } : row));
      const name = `expense${action.part.charAt(0).toUpperCase()}${action.part.slice(1)}${action.seq}`;
      return { ...state, expenses, errors: omit(state.errors, name) };
    }
    case 'rail': {
      const expenses = state.expenses.map((row) =>
        row.seq === action.seq ? { ...row, rail: { ...row.rail, [action.part]: action.value } } : row,
      );
      const part = action.part === 'fromStation' ? 'FromStation' : action.part === 'toStation' ? 'ToStation' : 'Journey';
      return { ...state, expenses, errors: omit(state.errors, `expenseRail${action.seq}${part}`) };
    }
    case 'addExpense': {
      if (state.busy || state.expenses.length >= MAX_EXPENSES) return state;
      return { ...state, expenses: [...state.expenses, newExpense(state.nextExpenseSeq)], nextExpenseSeq: state.nextExpenseSeq + 1 };
    }
    case 'removeExpense': {
      if (state.busy || state.expenses.length === 1) return state;
      return { ...state, expenses: state.expenses.filter((row) => row.seq !== action.seq) };
    }
    case 'addFiles': {
      const added: MaterialEntry[] = action.files.map((file, index) => ({
        seq: state.nextFileSeq + index,
        file,
        kind: action.kind,
        expenseItemId: state.expenses.length === 1 ? state.expenses[0].id : '',
        materialType: '',
      }));
      const next = orderFiles([...state.files, ...added]);
      if (!withinLimits(next, action.supportingFormats))
        return { ...state, warning: uploadWarning(action.supportingFormats), nextFileSeq: state.nextFileSeq + action.files.length };
      return { ...invalidate({ ...state, warning: null }), files: next, nextFileSeq: state.nextFileSeq + action.files.length };
    }
    case 'replaceFile': {
      const index = state.files.findIndex((entry) => entry.seq === action.seq);
      if (index < 0) return state;
      const entry = state.files[index];
      const next = state.files.map((other, position) =>
        position === index ? { ...other, file: action.file, retained: false, url: undefined, originalIndex: undefined } : other,
      );
      const formats = acceptedFormats(entry.kind === 'legacy' ? 'invoice' : entry.kind, action.supportingFormats);
      if (
        !formats.includes(materialExtension(action.file.name)) ||
        !action.file.size ||
        action.file.size > UPLOAD_LIMITS.fileMB * MB ||
        next.reduce((sum, other) => sum + other.file.size, 0) > UPLOAD_LIMITS.totalMB * MB
      )
        return { ...state, feedback: { tone: 'error', message: REPLACE_REJECTED }, scrollFeedback: true };
      return { ...invalidate({ ...state, feedback: null }), files: next };
    }
    case 'removeFile':
      return { ...invalidate(state), files: state.files.filter((entry) => entry.seq !== action.seq) };
    case 'moveFile': {
      const index = state.files.findIndex((entry) => entry.seq === action.seq);
      const target = index + action.direction;
      if (index < 0 || target < 0 || target >= state.files.length) return state;
      if (state.files[target].kind !== state.files[index].kind) return state;
      const files = [...state.files];
      [files[index], files[target]] = [files[target], files[index]];
      return { ...invalidate(state), files };
    }
    case 'material': {
      const files = state.files.map((entry) => (entry.seq === action.seq ? { ...entry, [action.part]: action.value } : entry));
      return { ...invalidate({ ...state, files }), feedback: invalidAssociations(files, state.expenses, true) ? state.feedback : null };
    }
    case 'errors':
      return { ...state, errors: { ...state.errors, ...action.errors } };
    case 'feedback':
      return { ...state, feedback: action.feedback, scrollFeedback: Boolean(action.feedback && action.scroll) };
    case 'warning':
      return { ...state, warning: action.message };
    case 'hint':
      return { ...state, hint: action.hint };
    case 'busy':
      return { ...state, busy: action.busy, registering: action.registering ?? false };
    case 'bundle':
      return { ...state, bundle: action.bundle };
    case 'readBack':
      return { ...state, readBack: action.readBack };
    case 'scrolled':
      return { ...state, scrollFeedback: false };
    case 'reset':
      return blankForm(action.name);
    case 'supplement':
      return supplementForm(action.request, action.activities, action.name);
    default:
      return state;
  }
}

function omit(errors: Record<string, string>, ...names: string[]): Record<string, string> {
  const next = { ...errors };
  for (const name of names) delete next[name];
  return next;
}

/* --------------------------------------------------------------------------
   Submit payload (native :305-310)
   -------------------------------------------------------------------------- */

export function submissionBody(state: FormState, typedUploads: boolean, bundleId: string): Record<string, unknown> {
  const sharedPaymentAmount = hasSharedBill(state.files) && typedUploads ? state.sharedPayment.trim() : '';
  return {
    ...rulesOf(state, typedUploads),
    ...(state.revisionSource ? { revision: state.revisionSource.revision, stateVersion: state.revisionSource.stateVersion } : {}),
    name: state.name.trim(),
    amount: totalAmount(state.expenses),
    purpose: state.purpose.trim(),
    bundleId,
    idempotencyKey: state.idempotencyKey,
    ...(sharedPaymentAmount ? { sharedPaymentAmount } : {}),
    activityId: state.activityId,
    expenseDate: state.expenseDate,
    voucherNote: state.voucherNote.trim(),
    expenseItems: state.expenses.map((row) => ({
      ...(typedUploads
        ? {
            id: row.id,
            category: row.category.trim(),
            ...(row.category === RAIL_CATEGORY && railValue(row) ? { railJourney: railValue(row) } : {}),
          }
        : {}),
      label: row.label.trim(),
      amount: row.amount.trim(),
      note: row.note.trim(),
    })),
  };
}

export const CATEGORY_OPTIONS = [{ value: '', label: '请选择报销类别' }, ...REIMBURSEMENT_CATEGORIES.map((value) => ({ value, label: value }))];
export const MATERIAL_TYPE_OPTIONS = [
  { value: '', label: '请选择材料类型' },
  ...SUPPORTING_MATERIAL_TYPES.map((type) => ({ value: type, label: type })),
];
export const KIND_LABELS = MATERIAL_KINDS;