/**
 * 任务申领 model — port of public/app/portal/pages/task-claim.js:23-41, 110-145.
 *
 * Pure derivations only: no DOM, no fetch, no React. The server owns ordering
 * (stars descending, then publishedAt ascending) and the status vocabulary; this
 * module only projects what arrives into labels, tones and the two lists the
 * native page renders.
 *
 * The fallback dictionaries are the native constants, kept because the payload
 * may legitimately omit them (task-claim.js:65-66).
 */

/** Statuses are Chinese strings on the wire, exactly as native. */
export type TaskStatus = '待认领' | '申领审核中' | '已认领' | '已关闭';
export type ClaimStatus = '待审核' | '已通过' | '已驳回';

export interface Task {
  id: string;
  title: string;
  description?: string;
  type?: string;
  stars: number;
  publisher?: string;
  status: TaskStatus | string;
  publishedAt?: string;
  claimedBy?: string;
  claimedAt?: string;
  skillRequirement?: string;
  skillStars?: number;
}

export interface Claim {
  id: string;
  taskId?: string;
  claimant?: string;
  status: ClaimStatus | string;
  at?: string;
  note?: string;
  reviewer?: string;
  reviewedAt?: string;
  reviewNote?: string;
  /** Deleted tasks project to null (task-claim.js:136) — never assume a task. */
  task: Task | null;
}

export interface StarLevel {
  level: number;
  label: string;
  hint: string;
}

export interface TaskStats {
  open: number;
  reviewing: number;
  claimed: number;
}

export interface TasksPayload {
  tasks?: Task[];
  stats?: TaskStats;
  myStars?: number;
  types?: string[];
  skillNames?: string[];
  levels?: StarLevel[];
}

export interface ClaimsPayload {
  claims?: Claim[];
}

export interface ClaimReceipt {
  claim?: { id?: string; status?: string; note?: string };
  message?: string;
}

export const TASK_TYPES = ['文字撰写', '摄影摄像', '平面设计', '推文排版', '现场执行', '其他'];

export const STAR_LEVELS: StarLevel[] = [
  { level: 1, label: '了解', hint: '能看懂、能跟着做' },
  { level: 2, label: '熟练', hint: '能独立完成常规任务' },
  { level: 3, label: '精通', hint: '能独立完成并处理疑难' },
  { level: 4, label: '能手', hint: '能带人、能定标准' },
  { level: 5, label: '专家', hint: '能独立开设培训' },
];

export const SKILL_NAME_FALLBACK = [
  '图片处理',
  '公众号排版',
  '海报设计',
  '绘图与二创',
  '板写与 logo 设计',
  '动画与 live 2D',
  '3D建模',
  '其他',
];

export const EMPTY_STATS: TaskStats = { open: 0, reviewing: 0, claimed: 0 };

export type Tone = 'neutral' | 'success' | 'warning' | 'error' | 'info' | 'accent';

/** starChip (task-claim.js:35-41): the level dictionary is payload-supplied. */
export function starChip(level: number, levels: StarLevel[]): { label: string; tone: Tone } {
  const found = levels.find((item) => item.level === Number(level));
  return {
    label: `${level} 星${found ? ` · ${found.label}` : ''}`,
    tone: level >= 4 ? 'accent' : level >= 3 ? 'info' : 'neutral',
  };
}

export function isOpen(task: Task): boolean {
  return task.status === '待认领';
}

/** taskCard's status badge (task-claim.js:124). */
export function taskStatusTone(status: string): Tone {
  return status === '待认领' ? 'success' : status === '申领审核中' ? 'warning' : 'neutral';
}

/** claimCard's status badge (task-claim.js:133). */
export function claimStatusTone(status: string): Tone {
  return status === '已通过' ? 'success' : status === '已驳回' ? 'error' : 'warning';
}

/** The trailing line of a non-open task card (task-claim.js:129). */
export function taskFootnote(task: Task): string {
  if (task.status === '申领审核中') return '有成员申领，待管理员审核';
  return `已被认领 ${relative(task.claimedAt)}`;
}

/** `技能：X · N 星` — the requirement chip and the claim card's caption. */
export function skillText(task: Task | null | undefined): string {
  if (!task?.skillRequirement) return '';
  return `${task.skillRequirement}${task.skillStars ? ` · ${task.skillStars} 星` : ''}`;
}

/* ---- display formatting -------------------------------------------------
   Port of public/app/core/format.js:6, 10, 27-30, 52-55, 69-83. All calendar
   output is Asia/Shanghai so the portal and the console never disagree. */

const TZ = 'Asia/Shanghai';
const fmtDate = new Intl.DateTimeFormat('zh-CN', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const fmtFull = new Intl.DateTimeFormat('zh-CN', { timeZone: TZ, dateStyle: 'medium', timeStyle: 'short' });

export function toDate(value: unknown): Date | null {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  const text = String(value).trim();
  if (!text) return null;
  const normalised = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/.test(text) ? text.replace(' ', 'T') : text;
  const date = new Date(normalised);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function fullDateTime(value: unknown, fallback = '—'): string {
  const parsed = toDate(value);
  return parsed ? fmtFull.format(parsed) : fallback;
}

export function relative(value: unknown): string {
  const parsed = toDate(value);
  if (!parsed) return '—';
  const diff = Date.now() - parsed.getTime();
  const abs = Math.abs(diff);
  const minute = 60000;
  const hour = 3600000;
  const day = 86400000;
  if (abs < minute) return '刚刚';
  const suffix = diff >= 0 ? '前' : '后';
  if (abs < hour) return `${Math.round(abs / minute)} 分钟${suffix}`;
  if (abs < day) return `${Math.round(abs / hour)} 小时${suffix}`;
  if (abs < day * 30) return `${Math.round(abs / day)} 天${suffix}`;
  return fmtDate.format(parsed);
}