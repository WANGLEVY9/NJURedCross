'use client';

/**
 * Read-only data boundary for `/reimbursements`.
 *
 * Every call goes through `lib/api.ts` `request()`, which already mints the
 * client trace, handles CSRF/401/403 and reports the single `api` telemetry phase
 * in its `finally`. Wrapping these in `timeBrowserPhase(..., 'api')` would double
 * report, so nothing here times anything.
 *
 * The endpoints sit at the production root `/api/reimbursements`; there is no
 * `localPreview` flag and no preview-specific root (spec §8).
 */
import { ApiError, request } from '@/lib/api';
import { deriveBoot, type ReimbursementActivity, type ReimbursementBoot, type ReimbursementConfig, type ReimbursementRequest } from './model';

export const REIMBURSEMENTS_ROOT = '/api/reimbursements';

/**
 * Native `core/api.js timedRead` gives every read a 12s overall budget. The
 * shared React `request()` has no deadline (nor the 6s stall timer / single
 * retry) — reported upstream as a shared-layer gap, not patched here. This
 * slice restores the overall budget caller-side and keeps native's exact
 * timeout message; `request()` still classifies the abort as `timeout` for
 * telemetry because it inspects `signal.reason`.
 */
const READ_DEADLINE_MS = 12_000;

async function read<T>(path: string): Promise<T> {
  const signal = AbortSignal.timeout(READ_DEADLINE_MS);
  try {
    return await request<T>(path, { signal });
  } catch (error) {
    if (signal.aborted && (signal.reason as Error | undefined)?.name === 'TimeoutError') {
      throw new ApiError('数据加载超时，请重试。', { status: 408, path });
    }
    throw error;
  }
}

export function loadConfig(): Promise<ReimbursementConfig> {
  return read<ReimbursementConfig>(`${REIMBURSEMENTS_ROOT}/config`);
}

export async function loadActivities(): Promise<ReimbursementActivity[]> {
  const payload = await read<{ activities?: ReimbursementActivity[] }>(`${REIMBURSEMENTS_ROOT}/activities`);
  return payload.activities ?? [];
}

export async function loadMine(): Promise<ReimbursementRequest[]> {
  const payload = await read<{ requests?: ReimbursementRequest[] }>(`${REIMBURSEMENTS_ROOT}/mine`);
  return payload.requests ?? [];
}

export interface ReimbursementBootModel {
  config: ReimbursementConfig;
  activities: ReimbursementActivity[];
  boot: ReimbursementBoot;
  /** Step 2: `available === false` renders one neutral notice and nothing else. */
  unavailable: string | null;
}

/**
 * Boot chain steps 1-7, in native order (:386-415). A closed module stops after
 * `/config`: no activities request, no form, no list.
 */
export async function loadBoot(): Promise<ReimbursementBootModel> {
  const config = await loadConfig();
  if (config.available === false) {
    return {
      config,
      activities: [],
      boot: deriveBoot(config, []),
      unavailable: config.message || '财务报销尚未正式开放，请联系财务负责人。',
    };
  }
  const activities = await loadActivities();
  return { config, activities, boot: deriveBoot(config, activities), unavailable: null };
}