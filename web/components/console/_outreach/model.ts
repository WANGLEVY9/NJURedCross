/**
 * Outreach domain contracts — frozen by the pipeline slice, imported (never
 * redeclared) by queues and showcase.
 *
 * Every constant below is copied verbatim from the native source, in the native
 * order: `public/app/console/pages/outreach.js` and `pages/showcase.js`.
 * `public/app/shared/` has no outreach module, so these dictionaries cannot be
 * forwarded through `packages/shared` (CONSOLE_OUTREACH_SPEC §7.4); the Node
 * parity test against the server dictionaries is the main agent's job.
 *
 * No money in this domain: every amount-free payload uses ISO strings or null
 * for time, and Chinese enum strings for `status`. Only `decision`
 * (approve|return), `channel` (site|email|wechat|qq) and the review `level`
 * are English/numeric.
 */
import { THUMB_MAX_EDGE, THUMB_QUALITY } from '@njuredcross/shared/image-thumb';
import type { BadgeTone } from '@/components/ui/badge';

/* --------------------------------------------------------------------------
   Dictionaries (native order is load-bearing)
   -------------------------------------------------------------------------- */

/** outreach.js:36-41 — publication channels. `value` is the wire enum. */
export const CHANNELS = [
  { value: 'site', label: '平台页面' },
  { value: 'email', label: '校内邮件' },
  { value: 'wechat', label: '微信公众号' },
  { value: 'qq', label: 'QQ 群公告' },
] as const;

export type ChannelValue = (typeof CHANNELS)[number]['value'];

/**
 * outreach.js:43-50 — the six board stages.
 * `match` looks at `chain` first and only falls back to `review`/`status` for
 * legacy rows (planning:/creative:) that predate the v3 review chain.
 */
export interface BoardColumn {
  key: string;
  label: string;
  tone: BadgeTone;
  match: (item: OutreachCampaign) => boolean;
}

export const BOARD_COLUMNS: readonly BoardColumn[] = [
  {
    key: 'collected',
    label: '已收集 · 待初审',
    tone: 'neutral',
    match: (item) =>
      item.chain
        ? item.chain.passed === 0 && !item.chain.done && item.chain.status !== '已退回'
        : !item.review && (item.status === '已收集' || item.status === '有反馈' || item.status === '待补充'),
  },
  {
    key: 'reviewing',
    label: '审核中',
    tone: 'info',
    match: (item) => Boolean(item.chain) && (item.chain?.passed ?? 0) > 0 && !item.chain?.done && item.chain?.status !== '已退回',
  },
  {
    key: 'returned',
    label: '待修改',
    tone: 'warning',
    match: (item) => (item.chain ? item.chain.status === '已退回' : item.review?.decision === 'return'),
  },
  {
    key: 'approved',
    label: '已通过 · 待排期',
    tone: 'success',
    match: (item) => Boolean(item.chain ? item.chain.done : item.review?.decision === 'approve') && !item.publication,
  },
  {
    key: 'scheduled',
    label: '待人工发布',
    tone: 'info',
    match: (item) => item.publication?.status === '待人工发布',
  },
  {
    key: 'published',
    label: '已发布 / 失败',
    tone: 'accent',
    match: (item) => item.publication?.status === '已发布' || item.publication?.status === '发布失败待重试',
  },
];

/** outreach.js:59-62 — 11 推文栏目 + 文创设计. Not the showcase order. */
export const CATEGORY_OPTIONS: readonly { value: string; label: string }[] = [
  '活动总结', '活动预热', '人道法言', '心灵慢车', '南小红月报', '小红帮推',
  '南男女侣', '今日节日', '健康小蓝鲸', '红会新闻', '红会招新', '文创设计',
].map((value) => ({ value, label: value }));

/** outreach.js:865-868 — publishForm is a *Chinese* required enum (D3). */
export const PUBLISH_FORMS = [
  { value: '大推文', label: '大推文' },
  { value: '小绿书', label: '小绿书' },
] as const;

export type PublishForm = (typeof PUBLISH_FORMS)[number]['value'];

/**
 * outreach.js:313-323 — nine mail-delivery outcomes.
 * Native tone `danger` maps to the frozen `BadgeTone` value `error`; the other
 * eight names are identical.
 */
export const DELIVERY_LABELS: Readonly<Record<string, readonly [string, BadgeTone]>> = {
  sent: ['邮件已发送', 'success'],
  partial: ['部分送达（缺投稿人邮箱）', 'warning'],
  failed: ['发送失败（已进重试队列）', 'error'],
  not_configured: ['邮件服务未配置', 'neutral'],
  no_submitter: ['投稿人未留邮箱', 'warning'],
  no_category: ['未登记推文栏目', 'warning'],
  no_liaison: ['栏目无对接人', 'warning'],
  no_recipient: ['无可用收件人', 'warning'],
  digest: ['走每日汇总', 'neutral'],
};

export const DELIVERY_FALLBACK: readonly [string, BadgeTone] = ['投递未记录', 'neutral'];

/** outreach.js:1455 */
export const TASK_TYPES: readonly string[] = ['文字撰写', '摄影摄像', '平面设计', '推文排版', '现场执行', '其他'];

/** outreach.js:1456-1462 */
export const STAR_LEVELS: readonly { level: number; label: string; hint: string }[] = [
  { level: 1, label: '了解', hint: '能看懂、能跟着做' },
  { level: 2, label: '熟练', hint: '能独立完成常规任务' },
  { level: 3, label: '精通', hint: '能独立完成并处理疑难' },
  { level: 4, label: '能手', hint: '能带人、能定标准' },
  { level: 5, label: '专家', hint: '能独立开设培训' },
];

/** outreach.js:1463-1465 */
export const SKILL_NAME_FALLBACK: readonly string[] = [
  '图片处理', '公众号排版', '海报设计', '绘图与二创',
  '板写与 logo 设计', '动画与 live 2D', '3D建模', '其他',
];
export const SKILL_OTHER = '其他';

/**
 * showcase.js:27-28 — the showcase wall's 11 sections. Same dictionary as the
 * 推文栏目 but a **different order**; do not merge with CATEGORY_OPTIONS.
 */
export const SHOWCASE_CATEGORY_FALLBACK: readonly string[] = [
  '小红帮推', '活动预热', '活动总结', '健康小蓝鲸', '今日节日', '心灵慢车',
  '南男女侣', '红会新闻', '南小红月报', '人道法言', '红会招新',
];

/** outreach.js:1799 — three concurrent backfills, never more. */
export const THUMB_BACKFILL_CONCURRENCY = 3;

/** Single source: `@njuredcross/shared/image-thumb` (core/image-thumb.js:13-14). */
export { THUMB_MAX_EDGE, THUMB_QUALITY };

/* --------------------------------------------------------------------------
   Payload types (hand-written; no `any` fallbacks)
   -------------------------------------------------------------------------- */

export interface ManualEditor {
  name: string;
  studentId: string;
  faculty?: string;
  email?: string;
}

export interface OpinionRow {
  position?: string;
  problem?: string;
  requirement?: string;
  fixed?: boolean;
}

export interface ChecklistItem {
  id: string;
  kind?: string;
  category: string;
  item: string;
  standard: string;
  order?: number;
}

/** A checklist row as the two endpoints want it — they differ (D2). */
export interface ChecklistSubmission extends ChecklistItem {
  checked: boolean;
}

export interface DeliveryRecipient {
  to?: string;
  name?: string;
}

export interface DeliveryFailure {
  reason?: string;
  tag?: string;
  to?: string;
}

export interface DeliveryResend {
  attempt?: number;
  at?: string | null;
  status?: string;
  by?: string;
}

export interface DeliveryRecord {
  status?: string;
  at?: string | null;
  recipients?: DeliveryRecipient[];
  failures?: DeliveryFailure[];
  resends?: DeliveryResend[];
}

export interface ReviewTrailEntry {
  level: number;
  name?: string;
  decision?: 'approve' | 'return' | string;
  at?: string | null;
  note?: string;
  reviewer?: string;
  reviewerName?: string;
  checklist?: (string | ChecklistItem)[];
  opinions?: OpinionRow[];
  delivery?: DeliveryRecord | null;
  manualEditor?: ManualEditor | null;
}

export interface ChainStep {
  level: number;
  name: string;
  role?: string;
  done?: boolean;
  returnRounds?: number;
}

export interface ChainAssignee {
  id?: string;
  name?: string;
  email?: string;
  matched?: string;
}

/** server.js:2176-2201 `reviewChainView` — the authoritative shape. */
export interface ReviewChainView {
  kind: 'article' | 'design' | 'brief' | string;
  kindLabel?: string;
  status: string;
  /** 推文栏目 — the only authority for assignee lookup (D1). */
  category?: string;
  categoryMissing?: boolean;
  /** 内容类型 (文字稿件/文创设计) — NOT a 栏目. */
  contentCategory?: string;
  publishForm?: string;
  passed: number;
  total: number;
  done: boolean;
  manualEditor?: ManualEditor | null;
  schedulable: boolean;
  canReturn: boolean;
  steps?: ChainStep[];
  /** Legacy field name, kept only as a fallback (outreach.js:288). */
  chain?: ChainStep[];
  current?: ChainStep | null;
  assignees?: { liaison?: ChainAssignee | null; reviewer?: ChainAssignee | null };
  trail?: ReviewTrailEntry[];
}

export interface ReviewRecord {
  decision: 'approve' | 'return';
  reviewer?: string;
  note?: string;
  reviewedAt?: string | null;
}

export interface Publication {
  taskId?: string;
  contentId?: string;
  channel: string;
  publishForm?: string;
  plannedAt?: string | null;
  status: string;
  note?: string;
  createdBy?: string;
  createdAt?: string | null;
  resultAt?: string | null;
  publishedLink?: string;
  failureReason?: string;
  retryCount?: number;
  resultBy?: string;
}

export interface OutreachCampaign {
  id: string;
  /** 内容类型 (文字稿件 / 文创设计 / 策划案 …), not a 推文栏目 (D1). */
  type: string;
  kind?: string;
  title: string;
  status: string;
  source: string;
  author: string;
  submittedAt?: string | null;
  summary?: string;
  authorization?: string;
  reviewLevel?: string;
  reviewTrail?: string;
  publishForm?: string;
  chain?: ReviewChainView | null;
  review?: ReviewRecord | null;
  publication?: Publication | null;
}

export interface OutreachStats {
  contentCount: number;
  planningCount: number;
  creativeCount: number;
  submissionCount: number;
  noticeCount: number;
  reviewPending: number;
  reviewApproved: number;
  reviewReturned: number;
  publicationPending: number;
}

export interface OutreachNotice {
  type?: string;
  title?: string;
  status?: string;
  group?: string;
}

export interface OutreachOverview {
  ok: boolean;
  stats: OutreachStats;
  campaigns: OutreachCampaign[];
  notices: OutreachNotice[];
  sources: string[];
}

export interface PublicSubmission {
  id: string;
  title: string;
  /** 内容类型 axis. */
  category: string;
  /** 推文栏目 axis — the fallback order is articleCategory || category (D1). */
  articleCategory?: string;
  kind?: string;
  signature: string;
  excerpt?: string;
  content?: string;
  /** Admin projection returns the full contact name; public endpoints stay masked. */
  contact: string;
  /** Full contact mailbox in the admin projection (console-only). */
  contactEmail: string;
  portraitConfirm?: boolean;
  attachmentCount?: number;
  status: string;
  submittedAt?: string | null;
  review?: ReviewRecord | null;
}

export interface PublicSubmissionsPayload {
  ok: boolean;
  stats: { total: number; pending: number; approved: number; returned: number };
  submissions: PublicSubmission[];
}

export interface SubmissionAttachment {
  id: string;
  filename: string;
  mimeType?: string;
  size?: number;
  uploadedAt?: string | null;
  checksum?: string;
}

export interface SubmissionAttachmentsPayload {
  ok: boolean;
  attachments: SubmissionAttachment[];
  links: Record<string, string>;
  storageConfigured: boolean;
}

export interface AssigneePayload {
  ok: boolean;
  category: string;
  liaison?: ChainAssignee | null;
  reviewer?: ChainAssignee | null;
  directory?: Record<string, unknown>[];
  categories?: string[];
}

export interface MemberRow {
  name: string;
  studentId: string;
  faculty?: string;
  email?: string;
}

export interface MembersPayload {
  ok: boolean;
  members: MemberRow[];
  truncated?: boolean;
  query?: string;
}

export interface ChecklistPayload {
  ok: boolean;
  checklist: ChecklistItem[];
}

export interface SchemaTable {
  name: string;
  purpose: string;
  exists: boolean;
  columns: string[];
  matchedColumns: string[];
  missingColumns: string[];
  extraColumns: string[];
}

export interface SchemaPreviewPayload {
  ok: boolean;
  mode: 'dry-run';
  writes: false;
  tables: SchemaTable[];
}

/** POST /reviews/:id/step — checklist carries **only checked rows** (D2). */
export interface ReviewStepPayload {
  decision: 'approve' | 'return';
  note: string;
  expectedLevel?: number;
  manualEditor?: { name: string; studentId: string } | null;
  expectedPublishDate?: string;
  opinions?: (OpinionRow & { fixed: boolean })[];
  checklist?: ChecklistSubmission[];
}

export interface ReviewStepResult {
  ok: boolean;
  step?: number;
  done?: boolean;
  status?: string;
  chain?: ReviewChainView;
  delivered?: string[];
  deliveryStatus?: string;
  templateSync?: unknown;
  message?: string;
}

/** POST /reviews/:id/opinion — checklist carries the **full template** (D2). */
export interface OpinionPayload {
  level: number;
  levelName: string;
  decision: string;
  note: string;
  checklist: ChecklistSubmission[];
  opinions: OpinionRow[];
}

export interface ResendResult {
  ok: boolean;
  delivery?: DeliveryRecord;
  deliveryStatus?: string;
  attempt?: number;
  chain?: ReviewChainView;
  message?: string;
}

export interface SchedulePayload {
  channel: string;
  publishForm: string;
  /** ISO instant — never the raw datetime-local string (D3). */
  plannedAt: string;
  note: string;
}

export interface ResultPayload {
  status: 'published' | 'failed';
  publishedLink: string;
  failureReason: string;
}

export interface WriteResult {
  ok: boolean;
  message?: string;
  [key: string]: unknown;
}

/* ---- tasks / skills (queues slice consumes these) ----------------------- */

export interface TaskPortalView {
  id?: string;
  title?: string;
  status?: string;
  type?: string;
  stars?: number;
  skillRequirement?: string;
  skillStars?: number;
  description?: string;
  [key: string]: unknown;
}

export interface ClaimRow {
  id: string;
  taskId: string;
  claimant: string;
  note?: string;
  at?: string | null;
  status?: string;
  reviewer?: string;
  reviewNote?: string;
  skillRequirement?: string;
  skillStars?: number;
  task?: TaskPortalView | null;
  [key: string]: unknown;
}

export interface ClaimsPayload {
  ok: boolean;
  pending: ClaimRow[];
  reviewed: ClaimRow[];
  statuses?: Record<string, string>;
}

export interface TaskPublishPayload {
  title: string;
  description: string;
  type: string;
  stars: number;
  skillRequirement: string;
  skillRequirementOther: string;
  skillStars: number;
}

export interface SkillRow {
  id: string;
  name: string;
  softwares?: string[] | string;
  selfStars?: number;
  description?: string;
  proof?: string;
  submittedAt?: string | null;
  account?: string;
  submitterName?: string;
  submitterIsRealName?: boolean;
  status?: string;
  reviewNote?: string;
  level?: number;
  [key: string]: unknown;
}

export interface SkillsPayload {
  ok: boolean;
  queue: SkillRow[];
  reviewed: SkillRow[];
  levels?: Record<string, string>;
}

/* ---- media (queues slice consumes these) -------------------------------- */

export interface MediaPhoto {
  id: string;
  filename: string;
  mimeType?: string;
  size?: number;
  uploadedAt?: string | null;
  uploader?: string;
  path?: string;
  center?: string;
  activity?: string;
  pickRequestedAt?: string | null;
  deleteReviewedAt?: string | null;
  deleteReason?: string;
  [key: string]: unknown;
}

export interface MediaPicksPayload {
  ok: boolean;
  queue: MediaPhoto[];
  total?: number;
  libraries?: Record<string, { configured?: boolean; name?: string } | null>;
}

export interface MediaDeletesPayload {
  ok: boolean;
  queue: MediaPhoto[];
}

export interface MediaConfirmResult {
  ok: boolean;
  message?: string;
  confirmed?: string[];
  failed?: { filename: string; reason: string }[];
}

export interface MediaLinkPayload {
  ok: boolean;
  id: string;
  filename: string;
  link: string;
}

/* ---- showcase (showcase slice consumes these) --------------------------- */

export interface ShowcaseItem {
  id: string;
  group?: string;
  showGroup?: string;
  title: string;
  link?: string;
  coverPath?: string;
  repoId?: string;
  order?: number;
  source?: string;
  createdAt?: string | null;
  rowId?: string;
  /**
   * `showcaseFromRow` (store.js:985-998) returns neither field, so both are
   * optional and the edit drawer must treat "absent" as *unknown* (D12).
   */
  visible?: boolean;
  hidden?: boolean;
}

export interface ShowcaseLibrary {
  configured?: boolean;
  name?: string;
  [key: string]: unknown;
}

export interface ShowcaseListPayload {
  ok: boolean;
  items: ShowcaseItem[];
  total?: number;
  groups?: string[];
  categories?: string[];
  libraries?: { main?: ShowcaseLibrary | null; primary?: ShowcaseLibrary | null; [key: string]: ShowcaseLibrary | null | undefined };
}

export interface ShowcaseImportRow {
  title?: string;
  group?: string;
  hasCover?: boolean;
  bodyCount?: number;
  url?: string;
  error?: string;
}

export interface ShowcaseImportResult {
  ok: boolean;
  message?: string;
  imported?: ShowcaseImportRow[];
  failed?: ShowcaseImportRow[];
  skipped?: number;
}

export interface ShowcasePatch {
  showGroup?: string;
  order?: number;
  /** Only sent when the user actually toggled the switch (D12). */
  visible?: boolean;
}