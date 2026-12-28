/**
 * Data layer of `/me` — the endpoints native me-birthday.js / me-legacy.js /
 * me-skills.js read, typed. Every call goes through `request<T>()`, which
 * already reports exactly one `api` timing record (lib/api.ts:206-218); nothing
 * here wraps it in another `timeBrowserPhase(..., 'api')`.
 *
 * `GET /api/morning/favorites` and `GET /api/morning/invitations/mine` live here
 * on purpose: morning/_lib/morning-api.ts:13-14 declares them out of scope
 * because they belong to `/me`.
 */
import { request, type ErrorLike } from '@/lib/api';
import type { AccountPayload } from '@/lib/auth';
import type { DeliveredBlessing, WrittenBlessing } from '@/components/portal/blessing-letter';
import type { PlazaCardView } from '../../morning/_lib/morning-api';

/* --- account ------------------------------------------------------------ */

export interface MemberAccount {
  role?: string;
  email?: string;
  emailVerified?: boolean;
  memberCode?: string;
  accountId?: string;
  username?: string;
  realName?: string;
  studentId?: string;
  phone?: string;
  department?: string;
  grade?: string;
  gender?: string;
  campus?: string;
  notificationEmail?: string;
  wechat?: string;
  qq?: string;
  certificate?: string;
  [key: string]: unknown;
}

/** `lib/identity/volunteer-profile.js` only ever puts these three keys in `readonly`. */
export interface ProfileReadonly {
  division?: string;
  firstAid?: string;
  totalHours?: string | number;
}

export interface ProfileMapping {
  state?: string;
  options?: Record<string, readonly string[]>;
  readonly?: ProfileReadonly;
  conflictFields?: readonly string[];
}

export interface ProfileView {
  account: MemberAccount;
  mapping: ProfileMapping;
}

export function readProfile(payload: AccountPayload): ProfileView {
  return {
    account: (payload.account ?? {}) as MemberAccount,
    mapping: (payload.profileMapping ?? {}) as unknown as ProfileMapping,
  };
}

export function text(value: unknown): string {
  if (value === null || value === undefined) return '';
  return typeof value === 'string' ? value : String(value);
}

/* --- /api/portal/me ------------------------------------------------------ */

export interface RegistrationRow {
  code?: string;
  status?: string;
  waitlist?: boolean;
  eventName?: string;
  eventStatus?: string;
  startAt?: string | null;
  location?: string;
  submittedAt?: string | null;
  checkedInAt?: string | null;
  cancelledAt?: string | null;
  /** server.js:5314-5360 does not project eventId; native keeps the fallback. */
  eventId?: string;
}

export interface SubmissionRow {
  id?: string;
  title?: string;
  category?: string;
  status?: string;
  submittedAt?: string | null;
  reviewNote?: string;
  attachmentCount?: number;
}

export interface EnrollmentRow {
  id: string;
  program?: string;
  frequency?: string;
  status?: string;
  submittedAt?: string | null;
  campus?: string;
  birthdayMonthDay?: string;
  birthdayCalendar?: string;
}

export interface MemberPayload {
  ok?: boolean;
  account?: MemberAccount;
  stats?: { registrations?: number; submissions?: number; enrollments?: number };
  registrations?: RegistrationRow[];
  submissions?: SubmissionRow[];
  enrollments?: EnrollmentRow[];
}

export function loadMemberPayload(): Promise<MemberPayload> {
  return request<MemberPayload>('/api/portal/me');
}

/* --- warmth capability probe -------------------------------------------- */

interface CapabilitiesPayload {
  birthday?: { enabled?: boolean; ready?: boolean };
}

/**
 * Port of `birthdayAvailable()` (public/app/portal/warmth-rollout.js): a public
 * GET, both flags strictly `=== true`, and *any* failure silently selects the
 * legacy UI with no banner. Deliberately not wrapped in `timeBrowserPhase`:
 * the catch would record a fake success (same reasoning as community-data.ts).
 */
export async function loadBirthdayCapability(): Promise<boolean> {
  try {
    const result = await request<CapabilitiesPayload>('/api/public/warmth/capabilities');
    return result.birthday?.enabled === true && result.birthday?.ready === true;
  } catch {
    return false;
  }
}

/* --- workflow feed / hours ---------------------------------------------- */

export interface HoursProgress {
  code?: string;
  label?: string;
  tone?: string;
  summarySynced?: boolean;
  profileSynced?: boolean;
  hours?: {
    serviceHours?: number | null;
    trainingHours?: number | null;
    travelHours?: number | null;
    totalHours?: number | null;
  };
}

export interface WorkflowRegistration {
  code?: string;
  eventId?: string;
  eventName?: string;
  date?: string;
  slot?: string;
  location?: string;
  status?: string;
  entryStatus?: string;
  result?: string;
  hours?: HoursProgress | null;
}

export interface PlatformHours {
  totalHours?: number | null;
  academicYearHours?: number | null;
  rank?: number | null;
}

export interface WorkflowFeed {
  ok?: boolean;
  sync?: { lastRunAt?: string | null; nextAt?: string | null; mode?: string; label?: string };
  registrations?: WorkflowRegistration[];
  ledger?: { status?: string; serviceHours?: number | null }[];
  platformHours?: PlatformHours | null;
  hoursUnavailable?: boolean;
}

export interface WorkflowHoursPayload {
  ok?: boolean;
  participant?: { realName?: string; studentId?: string; department?: string; grade?: string };
  platformHours?: PlatformHours | null;
  hoursUnavailable?: boolean;
}

/**
 * Port of `createWorkflowFeed` (member-hero.js:20-33): one GET per page render,
 * the promise cached so the hero and the hours panel share it. A rejection is
 * *not* cached, so 重新读取 really re-requests; `workflow_disabled` resolves to
 * null (the deployment has no volunteer platform integration).
 */
export function createWorkflowFeed() {
  let pending: Promise<WorkflowFeed | null> | undefined;
  const load = (): Promise<WorkflowFeed | null> => {
    pending ??= request<WorkflowFeed>('/api/portal/workflow/me').catch((error: unknown) => {
      if ((error as { code?: string } | null)?.code === 'workflow_disabled') return null;
      pending = undefined;
      throw error;
    });
    return pending;
  };
  return { load };
}

export function loadWorkflowHours(fresh = false): Promise<WorkflowHoursPayload> {
  // Native appends Date.now() to bypass the platform cache; kept out of render.
  const suffix = fresh ? `?fresh=${Date.now()}` : '';
  return request<WorkflowHoursPayload>(`/api/portal/workflow/hours${suffix}`);
}

/* --- blessings ----------------------------------------------------------- */

export function loadWrittenBlessings(): Promise<{ blessings?: WrittenBlessing[] }> {
  return request<{ blessings?: WrittenBlessing[] }>('/api/public/warmth/blessings/mine');
}

export function loadDeliveredBlessings(): Promise<{ blessings?: DeliveredBlessing[] }> {
  return request<{ blessings?: DeliveredBlessing[] }>('/api/public/warmth/blessings/delivered');
}

export interface WarmthInterestInput {
  birthdayMonthDay: string;
  birthdayCalendar: string;
  campus: string;
}

export function updateWarmthInterest(id: string, body: WarmthInterestInput): Promise<{ message?: string }> {
  return request<{ message?: string }>(`/api/public/warmth/interests/${encodeURIComponent(id)}/update`, {
    method: 'POST',
    body,
  });
}

export function withdrawWarmthInterest(id: string): Promise<{ message?: string }> {
  return request<{ message?: string }>(`/api/public/warmth/interests/${encodeURIComponent(id)}/withdraw`, {
    method: 'POST',
    body: {},
  });
}

/* --- morning favourites / invitations ------------------------------------ */

export function loadMorningFavorites(): Promise<{ favorites?: PlazaCardView[] }> {
  return request<{ favorites?: PlazaCardView[] }>('/api/morning/favorites');
}

/** `lib/morning/invitations.js:405-430` projection — not the full invitation row. */
export interface InvitationRow {
  id: string;
  status?: string;
  message?: string;
  createdAt?: string | null;
  feedbackAt?: string | null;
  expiresAt?: string | null;
  otherNickname?: string;
  /** Only present on received rows once status === '已反馈'. */
  inviterEmail?: string;
  /** Only present on received rows while status === '已发送'. */
  actionToken?: string;
}

export interface InvitationsPayload {
  sent?: InvitationRow[];
  received?: InvitationRow[];
}

export function loadMorningInvitations(): Promise<InvitationsPayload> {
  return request<InvitationsPayload>('/api/morning/invitations/mine');
}

/* --- skills -------------------------------------------------------------- */

export interface SkillRow {
  id?: string;
  name?: string;
  description?: string;
  proof?: string;
  softwares?: string[];
  selfStars?: number;
  status?: string;
  reviewNote?: string;
  submittedAt?: string | null;
}

export interface SkillsPayload {
  ok?: boolean;
  skills?: SkillRow[];
  stars?: number;
  /** Dictionary projections the native panel ignores (see skills-panel.tsx). */
  names?: string[];
  softwares?: string[];
  other?: string;
  portfolioRequiredFor?: string;
}

export interface SkillInput {
  name: string;
  nameOther: string;
  softwares: string[];
  description: string;
  selfStars: number;
  proof: string;
}

export function loadSkills(): Promise<SkillsPayload> {
  return request<SkillsPayload>('/api/portal/skills');
}

export function submitSkill(body: SkillInput): Promise<{ message?: string }> {
  return request<{ message?: string }>('/api/portal/skills', { method: 'POST', body });
}

/* --- the parallel extras of the birthday branch --------------------------- */

export interface WarmthExtras {
  blessings: WrittenBlessing[];
  delivered: DeliveredBlessing[];
  favorites: PlazaCardView[];
  invitations: InvitationsPayload;
  /** Only the invitation read surfaces its failure; the other three fall back to []. */
  invitationsError: ErrorLike | null;
}

/**
 * me-birthday.js:360-365 — four independent services started together, each
 * with its own catch, so a slow blessing inbox never holds up the records.
 */
export async function loadWarmthExtras(): Promise<WarmthExtras> {
  const [written, received, favorites, invitations] = await Promise.all([
    loadWrittenBlessings().catch(() => ({ blessings: [] as WrittenBlessing[] })),
    loadDeliveredBlessings().catch(() => ({ blessings: [] as DeliveredBlessing[] })),
    loadMorningFavorites().catch(() => ({ favorites: [] as PlazaCardView[] })),
    loadMorningInvitations()
      .then((payload) => ({ payload, error: null as ErrorLike | null }))
      .catch((error: ErrorLike) => ({ payload: { sent: [], received: [] } as InvitationsPayload, error })),
  ]);
  return {
    blessings: written.blessings ?? [],
    delivered: received.blessings ?? [],
    favorites: favorites.favorites ?? [],
    invitations: invitations.payload,
    invitationsError: invitations.error,
  };
}

/**
 * me-legacy.js:250 — the legacy branch only reads favourites; the other three
 * services are not called at all, so they stay empty rather than erroring.
 */
export async function loadLegacyExtras(): Promise<WarmthExtras> {
  const favorites = await loadMorningFavorites().catch(() => ({ favorites: [] as PlazaCardView[] }));
  return {
    blessings: [],
    delivered: [],
    favorites: favorites.favorites ?? [],
    invitations: { sent: [], received: [] },
    invitationsError: null,
  };
}