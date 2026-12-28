'use client';

/**
 * Data boundary for 任务申领 — port of task-claim.js:59-106.
 *
 * Every call goes through `request()` (lib/api.ts), which already mints the
 * client trace, attaches the session CSRF token to mutating verbs, retries a
 * stale token once and reports exactly one `api` telemetry phase in its
 * `finally`. Wrapping any of these in `timeBrowserPhase(..., 'api', …)` would
 * double-report, so none of them is wrapped.
 */
import { request } from '@/lib/api';
import {
  EMPTY_STATS,
  SKILL_NAME_FALLBACK,
  STAR_LEVELS,
  TASK_TYPES,
  type Claim,
  type ClaimReceipt,
  type ClaimsPayload,
  type StarLevel,
  type Task,
  type TaskStats,
  type TasksPayload,
} from './tasks-model';

export interface TasksModel {
  tasks: Task[];
  stats: TaskStats;
  myStars: number;
  types: string[];
  skillNames: string[];
  levels: StarLevel[];
}

export const EMPTY_TASKS: TasksModel = {
  tasks: [],
  stats: EMPTY_STATS,
  myStars: 0,
  types: TASK_TYPES,
  skillNames: SKILL_NAME_FALLBACK,
  levels: STAR_LEVELS,
};

/** GET /api/public/tasks — 401 when signed out, so the caller gates on session. */
export async function loadTasks(): Promise<TasksModel> {
  const payload = await request<TasksPayload>('/api/public/tasks');
  return {
    tasks: payload.tasks ?? [],
    stats: payload.stats ?? EMPTY_STATS,
    myStars: payload.myStars ?? 0,
    types: payload.types?.length ? payload.types : TASK_TYPES,
    skillNames: payload.skillNames?.length ? payload.skillNames : SKILL_NAME_FALLBACK,
    levels: payload.levels?.length ? payload.levels : STAR_LEVELS,
  };
}

/** GET /api/public/tasks/mine — a claim whose task was deleted carries `task: null`. */
export async function loadClaims(): Promise<Claim[]> {
  const payload = await request<ClaimsPayload>('/api/public/tasks/mine');
  return payload.claims ?? [];
}

/**
 * POST /api/public/tasks/:id/claim. The note is trimmed here as native does
 * (task-claim.js:93); the server trims again. 409 (task_not_open) and 404
 * (task_not_found) surface as ApiError with a readable server message.
 */
export async function claimTask(id: string, note: string): Promise<ClaimReceipt> {
  return request<ClaimReceipt>(`/api/public/tasks/${encodeURIComponent(id)}/claim`, {
    method: 'POST',
    body: { note: note.trim() },
  });
}