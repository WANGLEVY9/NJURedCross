/**
 * Display helpers and vocabulary of the 早安晚安 family.
 *
 * Ported from public/app/core/format.js (toDate/relative/fullDateTime/initials)
 * and public/app/portal/morning-form.js:17-36 (campus options, tag presets,
 * STATUS_TONE, parseMorningTags). All calendar output stays on Asia/Shanghai so
 * the portal and the console never disagree about "today".
 *
 * The limits are the server's (lib/morning/shared.js:18-20, api.js:31-32); the
 * client checks them first so the user sees the same wording without a round trip.
 */
import type { BadgeTone } from '@/components/ui/badge';

const TZ = 'Asia/Shanghai';

const fmtDate = new Intl.DateTimeFormat('zh-CN', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const fmtFull = new Intl.DateTimeFormat('zh-CN', { timeZone: TZ, dateStyle: 'medium', timeStyle: 'short' });

export const CAMPUS_OPTIONS = ['鼓楼', '仙林', '苏州', '浦口'] as const;
export const TAG_PRESETS = ['摄影', '跑步', '读书', '音乐', '桌游', '旅行', '电影', '编程', '羽毛球', '公益', '健身', '动漫', '咖啡', '博物馆', '志愿'];

export const MORNING_TAG_LIMIT = 5;
export const MORNING_TAG_MAX_LENGTH = 5;
export const MORNING_NICKNAME_MAX_LENGTH = 40;
export const MORNING_NOTE_MAX_LENGTH = 100;
export const MORNING_INVITE_MESSAGE_MAX_LENGTH = 200;

/** SeaTable frequently stores "2026-09-15" or "2026-09-15 14:30". */
export function toDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const text = String(value).trim();
  if (!text) return null;
  const normalised = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/.test(text) ? text.replace(' ', 'T') : text;
  const parsed = new Date(normalised);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function fullDateTime(value: string | null | undefined, fallback = '—'): string {
  const parsed = toDate(value);
  return parsed ? fmtFull.format(parsed) : fallback;
}

export function relative(value: string | null | undefined): string {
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

export function initials(value: string | null | undefined): string {
  const name = String(value ?? '').trim();
  if (!name) return '·';
  const ascii = name.match(/[A-Za-z]/g);
  if (ascii && ascii.length >= 2 && /^[\p{ASCII}]+$/u.test(name)) {
    return name
      .split(/\s+/)
      .map((part) => part[0])
      .slice(0, 2)
      .join('')
      .toUpperCase();
  }
  return name.slice(0, 1);
}

const STATUS_TONE: Record<string, BadgeTone> = {
  待审核: 'warning',
  需修改: 'warning',
  已发布: 'success',
  已拒绝: 'error',
  已下架: 'neutral',
};

/** 已退出 (the normalized form of legacy 已下架) falls through to neutral. */
export function morningStatusTone(status: string | null | undefined): BadgeTone {
  return STATUS_TONE[status ?? ''] ?? 'neutral';
}

export function morningStatusLabel(status: string | null | undefined): string {
  return status || '待审核';
}

export function parseMorningTags(value: string | null | undefined): string[] {
  return [...new Set(String(value || '').split(/[,，、\n]+/).map((item) => item.trim()).filter(Boolean))];
}

/** Initial selection: trim, drop empties, dedupe case-sensitively, cap at five. */
export function normalizeSelectedTags(tags: string[] | null | undefined): string[] {
  return [...new Set((tags ?? []).map((tag) => String(tag).trim()).filter(Boolean))].slice(0, MORNING_TAG_LIMIT);
}

export function splitTagInput(raw: string): string[] {
  return String(raw || '').split(/[,，、\n]+/).map((item) => item.trim()).filter(Boolean);
}