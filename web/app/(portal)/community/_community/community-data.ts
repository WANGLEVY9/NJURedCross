/**
 * Data layer for the warmth side of 内建广场.
 *
 * Region split (§12 Q14):
 *  - public: the capability probe. A failure is *not* an error state — native
 *    `birthdayAvailable()` catches and returns false, which selects the legacy
 *    branch with no banner. That semantics is preserved verbatim.
 *  - private: the member's participation model. 401/403 must clear it, so those
 *    two statuses are re-thrown out of the allSettled orchestration and handled
 *    by useAsyncRegion; every other rejection stays a per-card soft error.
 *
 * Telemetry (§8.1 trap): `request()` already reports the `api` phase with the
 * true outcome, including `network` / `http` / `timeout` on failure
 * (web/lib/api.ts:194-219). Wrapping the capability probe in `timeBrowserPhase`
 * would record a fake success because the catch below swallows the error, so the
 * probe is deliberately NOT wrapped.
 */
import { ApiError, getSessionRevision, getSessionState, request } from '@/lib/api';
import { PUBLIC_CAPABILITIES } from '@/lib/public-reads';
import type { DeliveredBlessing, WrittenBlessing } from '@/components/portal/blessing-letter';
import { WARMTH_SUBMISSION_LIMIT } from './community-copy';

export interface WarmthEnrollment {
  id?: string;
  program?: string;
  status?: string;
  campus?: string;
  nickname?: string;
  birthdayMonthDay?: string;
  birthdayCalendar?: string;
}

export interface MorningCardState {
  card?: { id?: string; status?: string } | null;
}

export interface WarmthState {
  myBirthday: WarmthEnrollment | null;
  morningState: MorningCardState | null;
  myBlessings: WrittenBlessing[];
  deliveredBlessings: DeliveredBlessing[];
  mySubmissionLimit: number;
  /** `/api/portal/me?view=warmth` rejected (non-auth). */
  stateError: boolean;
  /** `/api/morning/card` rejected (non-auth). */
  morningError: boolean;
  /** Either blessing list rejected — native's single `lettersError`. */
  lettersError: boolean;
  /**
   * Only the *delivered* list rejected. Q10 needs this separately: the report
   * banner reads `delivered`, and a failure of the written list alone must not
   * put the banner into its error face.
   */
  deliveredError: boolean;
}

export const EMPTY_WARMTH_STATE: WarmthState = {
  myBirthday: null,
  morningState: null,
  myBlessings: [],
  deliveredBlessings: [],
  mySubmissionLimit: WARMTH_SUBMISSION_LIMIT,
  stateError: false,
  morningError: false,
  lettersError: false,
  deliveredError: false,
};

interface CapabilitiesPayload {
  birthday?: { enabled?: boolean; ready?: boolean };
}

/** warmth-rollout.js — strict `=== true` on both flags; any failure → legacy. */
export async function loadBirthdayCapability({ fresh = false } = {}): Promise<boolean> {
  try {
    const result = await request<CapabilitiesPayload>(PUBLIC_CAPABILITIES, { fresh });
    return result.birthday?.enabled === true && result.birthday?.ready === true;
  } catch {
    return false;
  }
}

function isAuthFailure(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 401 || error.status === 403);
}

/** Membership gates letters. Morning cards are independent, so a slow card
 * must not delay the two authorised letter reads. Never publish a result
 * after this view has changed accounts, including on a successful response. */
export async function loadWarmthState(): Promise<WarmthState> {
  const next: WarmthState = { ...EMPTY_WARMTH_STATE, myBlessings: [], deliveredBlessings: [] };
  const owner = getSessionState();
  if (!owner.authenticated) return next;
  const options = { readSession: getSessionRevision() };
  let blocked = false;
  function assertOwner() {
    const current = getSessionState();
    if (blocked || !current.authenticated || getSessionRevision() !== options.readSession || owner.user?.username !== current.user?.username) {
      throw new ApiError('登录状态已更改，请重新查看。', { status: 401 });
    }
  }

  async function readMorning() {
    try {
      next.morningState = await request<MorningCardState>('/api/morning/card', options);
    } catch (error) {
      if (isAuthFailure(error)) {
        blocked = true;
        throw error;
      }
      next.morningError = true;
    }
  }

  async function readBirthday() {
    try {
      const member = await request<{ enrollments?: WarmthEnrollment[] }>('/api/portal/me?view=warmth', options);
      next.myBirthday = (member.enrollments || []).find(item => item.program === 'birthday' && item.status !== '已退出') || null;
    } catch (error) {
      if (isAuthFailure(error)) throw error;
      next.stateError = true;
      return;
    }
    if (next.myBirthday?.status !== '已确认') return;
    assertOwner();
    const [written, received] = await Promise.allSettled([
      request<{ blessings?: WrittenBlessing[]; stats?: { limit?: number } }>('/api/public/warmth/blessings/mine', options),
      request<{ blessings?: DeliveredBlessing[] }>('/api/public/warmth/blessings/delivered', options),
    ]);
    if (written.status === 'fulfilled') {
      next.myBlessings = written.value.blessings || [];
      next.mySubmissionLimit = Number(written.value.stats?.limit) || WARMTH_SUBMISSION_LIMIT;
    }
    if (received.status === 'fulfilled') next.deliveredBlessings = received.value.blessings || [];
    next.lettersError = written.status === 'rejected' || received.status === 'rejected';
    next.deliveredError = received.status === 'rejected';
    const authFailure = [written, received].find((result) => result.status === 'rejected' && isAuthFailure(result.reason));
    if (authFailure && authFailure.status === 'rejected') throw authFailure.reason;
  }

  await Promise.all([readBirthday(), readMorning()]);
  assertOwner();
  return next;
}

/** warmth-birthday.js — POST body is `{}`; the server is idempotent per reportId. */
export async function acknowledgeReport(reportId: string): Promise<void> {
  await request(`/api/public/warmth/reports/${encodeURIComponent(reportId)}/acknowledge`, { method: 'POST', body: {} });
}

export interface InterestPayload {
  message?: string;
  interest?: { id?: string; status?: string };
}

/** Q4 — the front-end `used` predicate, never `stats.used`. */
export function usedSubmissionCount(blessings: readonly WrittenBlessing[]): number {
  return blessings.filter((item) => item.status !== '已拒绝' && item.deliveryKey !== 'friend' && item.delivery !== '写给挚友').length;
}

/** warmth-birthday.js:330-335 — reported and not yet acknowledged. */
export function pendingReports(delivered: readonly DeliveredBlessing[]): DeliveredBlessing[] {
  return delivered.filter((item) => item.reported && !item.reportAcknowledged);
}
