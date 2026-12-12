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
import { request } from '@/lib/api';
import { deriveBoot, type ReimbursementActivity, type ReimbursementBoot, type ReimbursementConfig, type ReimbursementRequest } from './model';

export const REIMBURSEMENTS_ROOT = '/api/reimbursements';

export function loadConfig(): Promise<ReimbursementConfig> {
  return request<ReimbursementConfig>(`${REIMBURSEMENTS_ROOT}/config`);
}

export async function loadActivities(): Promise<ReimbursementActivity[]> {
  const payload = await request<{ activities?: ReimbursementActivity[] }>(`${REIMBURSEMENTS_ROOT}/activities`);
  return payload.activities ?? [];
}

export async function loadMine(): Promise<ReimbursementRequest[]> {
  const payload = await request<{ requests?: ReimbursementRequest[] }>(`${REIMBURSEMENTS_ROOT}/mine`);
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