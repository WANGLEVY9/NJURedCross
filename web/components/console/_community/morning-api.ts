/**
 * morning-api.ts — typed endpoint wrappers for「温暖连接 · 早安晚安」管理端
 * (`public/app/console/pages/morning.js`, 942 lines).
 *
 * Every call goes through `web/lib/api.ts request<T>()`, which owns the single
 * `api` telemetry record, CSRF, trace id and the shared error boundary. Never
 * wrap these in `timeBrowserPhase(..., 'api')` and never use a bare fetch.
 *
 * Only the eleven methods `morning.js` actually calls are wrapped. The native
 * `consoleApi.morning` surface also carries `reports` / `decideReport`
 * (`core/api.js:471-475`); this page never reads them, so they are not declared
 * here — the comment-review desk is a different module.
 *
 * Response shapes were read from the production handlers (`lib/morning/admin.js`,
 * `lib/morning/revisions.js`, `lib/morning/invitations.js`). Fields the server may
 * omit are optional so a partial projection never crashes a read.
 *
 * Mail: `reviewCard` / `reviewRevision` return a `notification` envelope
 * (`lib/community/author-notifications.js:17-25` — `{ok:false,skipped:true}` or
 * `{ok:false,code:'community_notice_unavailable'}` on failure). Native morning.js
 * ignores it and toasts only `payload.message`; this port does the same. A mail
 * outcome is never inferred from the review result.
 */
import { request } from '@/lib/api';

/* --------------------------------------------------------------------------
   Vocabulary — verbatim from morning.js:24-42
   -------------------------------------------------------------------------- */

export const CARD_STATUS = Object.freeze({
  PENDING: '待审核',
  PUBLISHED: '已发布',
  RETURNED: '需修改',
  REJECTED: '已拒绝',
  WITHDRAWN: '已退出',
} as const);

export type CardStatus = (typeof CARD_STATUS)[keyof typeof CARD_STATUS];

export const CARD_STATUS_VALUES: readonly CardStatus[] = Object.values(CARD_STATUS);

export const REVISION_STATUS = Object.freeze({
  PENDING: '待审核',
  RETURNED: '需修改',
  REJECTED: '已拒绝',
  APPROVED: '已通过',
} as const);

export const BLACKLIST_STATUS = Object.freeze({
  ACTIVE: '生效',
  RELEASED: '已解除',
} as const);

export type MorningDecision = 'approve' | 'return' | 'reject';

/* --------------------------------------------------------------------------
   Cards
   -------------------------------------------------------------------------- */

/** `toMorningAdminCardListItem` (lib/morning/admin.js:108-121) — the list projection.
 *  It deliberately carries no realName/studentId; those only exist on the detail. */
export interface MorningCardRow {
  id: string;
  nickname?: string;
  campus?: string;
  interestTags?: string[];
  status: string;
  submittedAt?: string | null;
  publishedAt?: string | null;
  reviewedBy?: string;
  reviewedAt?: string | null;
}

export interface MorningCardStats {
  pending?: number;
  published?: number;
  returned?: number;
  rejected?: number;
  exited?: number;
}

export interface MorningCardsPayload {
  ok: boolean;
  source?: string;
  stats?: MorningCardStats;
  cards?: MorningCardRow[];
}

/** `toMorningAdminCardView` (admin.js:99-106) = card view + normalized status + reviewer. */
export interface MorningCardDetail {
  id: string;
  accountId?: string;
  realName?: string;
  studentId?: string;
  gender?: string;
  department?: string;
  grade?: string;
  showDepartment?: boolean;
  showGrade?: boolean;
  campus?: string;
  nickname?: string;
  interestTags?: string[];
  note?: string;
  status: string;
  reviewNote?: string;
  reviewedBy?: string;
  reviewedAt?: string | null;
  submittedAt?: string | null;
  publishedAt?: string | null;
  updatedAt?: string | null;
}

export interface MorningCardPayload {
  ok: boolean;
  card: MorningCardDetail;
}

export function fetchMorningCards(status: string): Promise<MorningCardsPayload> {
  return request<MorningCardsPayload>(`/api/community/morning/cards?status=${encodeURIComponent(status)}`);
}

export function fetchMorningCard(id: string): Promise<MorningCardPayload> {
  return request<MorningCardPayload>(`/api/community/morning/cards/${encodeURIComponent(id)}`);
}

export interface MorningReviewResult {
  ok: boolean;
  message?: string;
  card?: MorningCardDetail;
  /** Mail envelope; never read for a delivery claim (see the header note). */
  notification?: unknown;
}

export function reviewMorningCard(id: string, body: { decision: MorningDecision; note: string }): Promise<MorningReviewResult> {
  return request<MorningReviewResult>(`/api/community/morning/cards/${encodeURIComponent(id)}/review`, { method: 'POST', body });
}

/* --------------------------------------------------------------------------
   Revisions (published-card profile updates)
   -------------------------------------------------------------------------- */

/** `toMorningRevisionView` (lib/morning/revisions.js:47-71). */
export interface MorningRevisionRow {
  id: string;
  version: number;
  cardId?: string;
  accountId?: string;
  realName?: string;
  studentId?: string;
  gender?: string;
  nickname?: string;
  campus?: string;
  department?: string;
  grade?: string;
  showDepartment?: boolean;
  showGrade?: boolean;
  interestTags?: string[];
  note?: string;
  status: string;
  reviewNote?: string;
  reviewedBy?: string;
  reviewedAt?: string | null;
  submittedAt?: string | null;
  updatedAt?: string | null;
}

export interface MorningRevisionStats {
  pending?: number;
  returned?: number;
  rejected?: number;
  approved?: number;
}

export interface MorningRevisionsPayload {
  ok: boolean;
  stats?: MorningRevisionStats;
  revisions?: MorningRevisionRow[];
}

export interface MorningRevisionPayload {
  ok: boolean;
  revision: MorningRevisionRow;
}

export interface MorningRevisionReviewResult {
  ok: boolean;
  message?: string;
  revision?: MorningRevisionRow;
  notification?: unknown;
}

/** Empty status → no `?status=` at all (core/api.js:468); the server then returns every revision. */
export function fetchMorningRevisions(status: string): Promise<MorningRevisionsPayload> {
  const query = status ? `?status=${encodeURIComponent(status)}` : '';
  return request<MorningRevisionsPayload>(`/api/community/morning/revisions${query}`);
}

export function fetchMorningRevision(id: string): Promise<MorningRevisionPayload> {
  return request<MorningRevisionPayload>(`/api/community/morning/revisions/${encodeURIComponent(id)}`);
}

/** `expectedVersion` is mandatory: the server 400s without a safe integer ≥1 (revisions.js:147-150). */
export function reviewMorningRevision(
  id: string,
  body: { decision: MorningDecision; note: string; expectedVersion: number },
): Promise<MorningRevisionReviewResult> {
  return request<MorningRevisionReviewResult>(`/api/community/morning/revisions/${encodeURIComponent(id)}/review`, { method: 'POST', body });
}

/* --------------------------------------------------------------------------
   Invitations
   -------------------------------------------------------------------------- */

/** `toMorningInvitationView` (lib/morning/invitations.js:112-131). Emails arrive masked. */
export interface MorningInvitationRow {
  id: string;
  cardId?: string;
  inviterCampus?: string;
  inviterAccountId?: string;
  inviterNickname?: string;
  inviterEmail?: string;
  recipientAccountId?: string;
  recipientNickname?: string;
  recipientEmail?: string;
  message?: string;
  status: string;
  mailStatus?: string;
  expiresAt?: string | null;
  feedbackAt?: string | null;
  coordinatorNotifyStatus?: string;
  createdAt?: string | null;
}

export interface MorningInvitationStats {
  total?: number;
  sent?: number;
  success?: number;
  expired?: number;
  successRate?: number;
}

export interface MorningInvitationsPayload {
  ok: boolean;
  stats?: MorningInvitationStats;
  invitations?: MorningInvitationRow[];
}

export function fetchMorningInvitations(): Promise<MorningInvitationsPayload> {
  return request<MorningInvitationsPayload>('/api/community/morning/invitations');
}

/* --------------------------------------------------------------------------
   Members + blacklist
   -------------------------------------------------------------------------- */

/** `toMorningMemberView` (admin.js:162-187). */
export interface MorningMemberRow {
  accountId?: string;
  cardId?: string;
  realName?: string;
  studentId?: string;
  gender?: string;
  department?: string;
  grade?: string;
  showDepartment?: boolean;
  showGrade?: boolean;
  campus?: string;
  nickname?: string;
  interestTags?: string[];
  status?: string;
  submittedAt?: string | null;
  publishedAt?: string | null;
  reviewedBy?: string;
  reviewedAt?: string | null;
  blacklisted?: boolean;
  blacklistId?: string;
  blacklistReason?: string;
  blacklistedAt?: string | null;
}

export interface MorningMemberStats {
  total?: number;
  published?: number;
  pending?: number;
  blacklisted?: number;
}

export interface MorningMembersPayload {
  ok: boolean;
  stats?: MorningMemberStats;
  members?: MorningMemberRow[];
}

/** `toMorningBlacklistView` (admin.js:215-230). */
export interface MorningBlacklistRow {
  id: string;
  accountId?: string;
  nickname?: string;
  realName?: string;
  studentId?: string;
  reason?: string;
  source?: string;
  status?: string;
  operator?: string;
  createdAt?: string | null;
  releasedAt?: string | null;
}

export interface MorningBlacklistStats {
  total?: number;
  active?: number;
  released?: number;
}

export interface MorningBlacklistPayload {
  ok: boolean;
  stats?: MorningBlacklistStats;
  entries?: MorningBlacklistRow[];
}

export function fetchMorningMembers(): Promise<MorningMembersPayload> {
  return request<MorningMembersPayload>('/api/community/morning/members');
}

export function fetchMorningBlacklist(status: string): Promise<MorningBlacklistPayload> {
  const query = status ? `?status=${encodeURIComponent(status)}` : '';
  return request<MorningBlacklistPayload>(`/api/community/morning/blacklist${query}`);
}

export interface MorningWriteResult {
  ok: boolean;
  message?: string;
  entry?: MorningBlacklistRow;
}

/** `source` is whitelisted server-side (admin.js:475-477); unknown values fall back to 控制台. */
export interface MorningBlacklistInput {
  accountId?: string;
  nickname?: string;
  realName?: string;
  studentId?: string;
  reason: string;
  source: string;
}

export function blacklistMorningAccount(body: MorningBlacklistInput): Promise<MorningWriteResult> {
  return request<MorningWriteResult>('/api/community/morning/blacklist', { method: 'POST', body });
}

/** Native sends an explicit empty object body (core/api.js:482); keep it. */
export function releaseMorningBlacklist(id: string): Promise<MorningWriteResult> {
  return request<MorningWriteResult>(`/api/community/morning/blacklist/${encodeURIComponent(id)}/release`, { method: 'POST', body: {} });
}