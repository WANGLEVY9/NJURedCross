/**
 * Notification projections shared by the shell (rail counts, notification
 * centre) and the overview pilot.
 *
 * Endpoints and cache semantics come from `public/app/core/api.js:485-490` and
 * `public/app/console/shell.js:390-418`: the server caches the overview for 15s,
 * so an explicit refresh must carry `?fresh=1` to bypass it.
 */
import { request } from '@/lib/api';
import type { RailCount } from './console-nav';
import { CONSOLE_VIEW_ROUTES } from './routes';

export interface TodoTarget {
  kind?: string;
  id?: string;
  program?: string;
  mode?: string;
}

export interface TodoItem {
  view: string;
  type?: string;
  title: string;
  detail?: string;
  priority?: 'high' | 'medium' | 'low';
  target?: TodoTarget | null;
}

export interface TodoGroup {
  key: string;
  label: string;
  count: number;
  high?: number;
  types: string[];
  view?: string;
  top?: { title?: string; detail?: string; target?: TodoTarget | null };
}

export interface TodoStats {
  high: number;
  medium: number;
  low: number;
  total?: number;
  hiddenTests?: number;
  groups?: TodoGroup[];
}

export interface TodoPayload {
  items: TodoItem[];
  stats: TodoStats;
  groups?: TodoGroup[];
}

export const NOTIFICATIONS_ENDPOINT = '/api/notifications/overview';

let cache: TodoPayload | null = null;
let inFlight: Promise<TodoPayload> | null = null;

async function fetchNotifications(fresh: boolean): Promise<TodoPayload> {
  const path = `${NOTIFICATIONS_ENDPOINT}${fresh ? '?fresh=1' : ''}`;
  return request<TodoPayload>(path);
}

/**
 * Shared read: concurrent non-fresh callers join one request. Only a `fresh` read
 * settles into `cache`, so a later mount re-reads and the server's 15s projection
 * cache absorbs it — the same reliance native has (core/api.js:487).
 */
export async function readNotifications({ fresh = false }: { fresh?: boolean }): Promise<TodoPayload> {
  if (!fresh && cache) return cache;
  if (!fresh && inFlight) return inFlight;
  const pending = fetchNotifications(fresh);
  if (!fresh) {
    inFlight = pending.finally(() => {
      inFlight = null;
    });
    return inFlight;
  }
  const payload = await pending;
  cache = payload;
  return payload;
}

/** The shell primes the cache after its own chrome read. */
export function primeTodoCache(payload: TodoPayload | null): void {
  cache = payload;
}

/** Native clears the cache whenever the session's permission key changes. */
export function clearTodoCache(): void {
  cache = null;
  inFlight = null;
}

/** Rail badge counts: notification view → owning rail path (native VIEW_ROUTES). */
export function todoCounts(payload: TodoPayload | null): Map<string, RailCount> {
  const counts = new Map<string, RailCount>();
  for (const item of payload?.items ?? []) {
    const route = CONSOLE_VIEW_ROUTES[item.view];
    if (!route) continue;
    const entry = counts.get(route) ?? { count: 0, alert: false };
    entry.count += 1;
    if (item.priority === 'high') entry.alert = true;
    counts.set(route, entry);
  }
  return counts;
}