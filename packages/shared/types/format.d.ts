/**
 * Display formatting. Every calendar function renders in Asia/Shanghai, so a
 * stored UTC instant reads as the same day in the console and the portal.
 *
 * Inputs are `unknown` because these are called straight on SeaTable rows:
 * each one coerces and falls back rather than throwing on a missing field.
 */

/** Accepts Date, ISO text, and SeaTable's 'YYYY-MM-DD HH:mm'. Null when unusable. */
export declare function toDate(value: unknown): Date | null;

export declare function date(value: unknown, fallback?: string): string;
export declare function dateShort(value: unknown, fallback?: string): string;
export declare function dateTime(value: unknown, fallback?: string): string;
export declare function time(value: unknown, fallback?: string): string;
export declare function fullDateTime(value: unknown, fallback?: string): string;

/** Trims stored 'HH:mm:ss' to minute precision without rewriting the value. */
export declare function timeSlot(value: unknown): string;
/** A slot that already carries its own date is not prefixed with the day again. */
export declare function activitySchedule(day: unknown, slot: unknown): string;

/** '--' when unusable, so a date badge never renders an empty cell. */
export declare function dayOfMonth(value: unknown): string;
/** Empty string when unusable. */
export declare function monthLabel(value: unknown): string;
export declare function weekday(value: unknown): string;

/** '刚刚' / 'N 分钟前' / 'N 小时后'; falls back to an absolute date past 30 days. */
export declare function relative(value: unknown): string;
/** Whole days from today in Asia/Shanghai; negative means already past. */
export declare function daysUntil(value: unknown): number | null;

/** '时间待定' when both ends are missing; '截至 …' when only the end is known. */
export declare function dateRange(start: unknown, end: unknown): string;
/** Activity discovery's own convention: '日期待公布', dashes, no slash dates. */
export declare function activityDateRange(start: unknown, end: unknown): string;
/** 'YYYY-MM-DD' for today in Asia/Shanghai. */
export declare function todayISO(): string;

export declare function int(value: unknown, fallback?: string): string;
export declare function dec(value: unknown, fallback?: string): string;
/** Whole percent; falls back when the total is missing or non-positive. */
export declare function percent(part: unknown, total: unknown, fallback?: string): string;
/** Clamped to 0…1, and 0 when the total is non-positive. */
export declare function ratio(part: unknown, total: unknown): number;
/** Explicit '+' / '−' so a delta is never read as an absolute. */
export declare function signed(value: unknown): string;
export declare function bytes(value: unknown): string;

export declare function text(value: unknown, fallback?: string): string;
export declare function truncate(value: unknown, max?: number): string;

/** Client-side courtesy masking. Server-side masking remains authoritative. */
export declare function maskName(value: unknown): string;
export declare function maskEmail(value: unknown): string;
export declare function initials(value: unknown): string;
/** Keeps a prefix and the tail of an opaque id; the full value stays copyable. */
export declare function shortCode(value: unknown, keep?: number): string;
export declare function pluralise(count: unknown, unit?: string): string;

export declare function priorityLabel(priority: unknown): string;