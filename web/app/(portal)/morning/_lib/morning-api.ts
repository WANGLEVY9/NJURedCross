/**
 * morning-api — the client API surface of the 早安晚安 family.
 *
 * Every call goes through `request<T>()` (web/lib/api.ts): it mints the client
 * trace, attaches the session CSRF token, clears the session on 401 and reports
 * exactly one `api` timing record per call. Nothing here wraps it in another
 * `timeBrowserPhase(..., 'api')` — that would double the record (spec §9 wants
 * one per call), and `request()` is shared/frozen so its own reporting stands.
 *
 * The endpoint list is native `morningApi` verbatim (public/app/core/api.js:657-672).
 * Deliberately absent (spec §3.7/§3.9/§3.10, §12 D1):
 *   - the three comment endpoints (server-only, client dead code),
 *   - `GET /api/morning/favorites` and `GET /api/morning/invitations/mine` (both
 *     belong to `/me`),
 *   - `/api/community/overview` and `/api/auth/account` (shell / other pages).
 *
 * `addFavorite` / `removeFavorite` / `withdrawCard` keep the explicit empty JSON
 * body: the server's `readJsonObject` branch behaves differently without it.
 */
import { request } from '@/lib/api';

/* --- payloads ----------------------------------------------------------- */

export interface MorningProfile {
  realName: string;
  studentId: string;
  gender: string;
  email: string;
  campus: string;
  department: string;
  grade: string;
  qq: string;
  wechat: string;
  /** Only ever 真实姓名 / 学号 / 性别 (lib/morning/api.js:161-163). */
  missing: string[];
}

/** The owner's own card. realName/studentId/accountId never reach a plaza view. */
export interface MorningCardView {
  id: string;
  accountId: string;
  realName: string;
  studentId: string;
  gender: string;
  department: string;
  grade: string;
  showDepartment: boolean;
  showGrade: boolean;
  campus: string;
  nickname: string;
  note: string;
  status: string;
  reviewNote: string;
  interestTags: string[];
  reviewedAt: string | null;
  submittedAt: string | null;
  publishedAt: string | null;
  updatedAt: string | null;
}

export interface MorningRevisionView {
  id: string;
  version: number;
  cardId: string;
  accountId: string;
  realName: string;
  studentId: string;
  gender: string;
  nickname: string;
  campus: string;
  department: string;
  grade: string;
  showDepartment: boolean;
  showGrade: boolean;
  interestTags: string[];
  note: string;
  status: string;
  reviewNote: string;
  reviewedBy: string;
  reviewedAt: string | null;
  submittedAt: string | null;
  updatedAt: string | null;
}

export interface MorningCardPayload {
  ok: true;
  profile: MorningProfile;
  card: MorningCardView | null;
  revision: MorningRevisionView | null;
}

export interface MorningSubmitInput {
  nickname: string;
  campus: string;
  interestTags: string[];
  note: string;
  showDepartment: boolean;
  showGrade: boolean;
  consent: true;
}

export interface MorningSubmitPayload {
  ok: true;
  card: MorningCardView;
  message: string;
  /** The only switch between the two receipt wordings. HTTP 202 is a success. */
  pendingReview?: boolean;
  revision?: MorningRevisionView | null;
}

export interface MorningWithdrawPayload {
  ok: true;
  card: MorningCardView;
  message: string;
}

export interface MorningPlazaViewer {
  canBrowse: boolean;
  canInvite: boolean;
  cardStatus: string | null;
}

/** Plaza list projection: no note/status/realName/studentId/accountId. */
export interface PlazaCardView {
  id: string;
  nickname: string;
  gender: string;
  campus: string;
  /** '' when the owner chose not to publish it. */
  department: string;
  grade: string;
  interestTags: string[];
  notePreview: string;
  hasMoreNote: boolean;
  publishedAt: string | null;
}

/** Detail projection: the full note replaces notePreview/hasMoreNote. */
export interface PlazaDetailView {
  id: string;
  nickname: string;
  gender: string;
  campus: string;
  department: string;
  grade: string;
  interestTags: string[];
  note: string;
  publishedAt: string | null;
}

export interface MorningPlazaStats {
  published: number;
  total: number;
  snapshotDate: string;
  sort: string;
}

export interface MorningPlazaPayload {
  ok: true;
  source: string;
  viewer: MorningPlazaViewer;
  stats: MorningPlazaStats;
  cards: PlazaCardView[];
}

export interface MorningCardDetailPayload {
  ok: true;
  viewer: MorningPlazaViewer;
  favorite: boolean;
  card: PlazaDetailView;
}

export interface MorningFavoritePayload {
  ok: true;
  /** Discarded by the callers: the local optimistic flag is the return value. */
  favoriteIds: string[];
}

export interface MorningTagsPayload {
  ok: true;
  tags: string[];
}

export interface MorningTagPayload {
  ok: true;
  tag: string;
}

export interface MorningInvitationView {
  id: string;
  cardId: string;
  inviterCampus: string;
  inviterAccountId: string;
  inviterNickname: string;
  /** Masked (ab***@domain) on the send path. */
  inviterEmail: string;
  recipientAccountId: string;
  recipientNickname: string;
  recipientEmail: string;
  message: string;
  status: string;
  mailStatus: string;
  coordinatorNotifyStatus: string;
  expiresAt: string | null;
  feedbackAt: string | null;
  createdAt: string | null;
}

export interface MorningInvitePayload {
  ok: true;
  invitation: MorningInvitationView;
  message: string;
}

/** Feedback projection: `card` is the inviter's published card, `inviterEmail`
 *  is the full address and only present once status === '已反馈'. */
export interface MorningFeedbackInvitation {
  id: string;
  cardId: string;
  inviterNickname: string;
  recipientNickname: string;
  message: string;
  status: string;
  createdAt: string | null;
  expiresAt: string | null;
  feedbackAt: string | null;
  card?: PlazaDetailView;
  inviterEmail?: string;
}

export interface MorningFeedbackPayload {
  ok: true;
  invitation: MorningFeedbackInvitation;
  message?: string;
  alreadyReported?: boolean;
}

export type MorningInviteDecision = 'accept' | 'reject';

/* --- calls -------------------------------------------------------------- */

export function getMorningCard(): Promise<MorningCardPayload> {
  return request<MorningCardPayload>('/api/morning/card');
}

export function submitMorningCard(input: MorningSubmitInput): Promise<MorningSubmitPayload> {
  return request<MorningSubmitPayload>('/api/morning/card', { method: 'POST', body: input });
}

export function withdrawMorningCard(): Promise<MorningWithdrawPayload> {
  return request<MorningWithdrawPayload>('/api/morning/card/withdraw', { method: 'POST', body: {} });
}

/** No query string: the server only matches the bare path (plaza.js:78-84). */
export function listMorningPlaza(): Promise<MorningPlazaPayload> {
  return request<MorningPlazaPayload>('/api/morning/cards');
}

export function getMorningPlazaCard(cardId: string): Promise<MorningCardDetailPayload> {
  return request<MorningCardDetailPayload>(`/api/morning/cards/${encodeURIComponent(cardId)}`);
}

export function addMorningFavorite(cardId: string): Promise<MorningFavoritePayload> {
  return request<MorningFavoritePayload>(`/api/morning/favorites/${encodeURIComponent(cardId)}`, { method: 'POST', body: {} });
}

export function removeMorningFavorite(cardId: string): Promise<MorningFavoritePayload> {
  return request<MorningFavoritePayload>(`/api/morning/favorites/${encodeURIComponent(cardId)}`, { method: 'DELETE', body: {} });
}

export function listMorningTags(): Promise<MorningTagsPayload> {
  return request<MorningTagsPayload>('/api/morning/tags');
}

export function createMorningTag(tag: string): Promise<MorningTagPayload> {
  return request<MorningTagPayload>('/api/morning/tags', { method: 'POST', body: { tag } });
}

export function sendMorningInvitation(cardId: string, message: string): Promise<MorningInvitePayload> {
  return request<MorningInvitePayload>(`/api/morning/cards/${encodeURIComponent(cardId)}/invitations`, {
    method: 'POST',
    body: { message },
  });
}

export function getMorningInvitationFeedback(token: string): Promise<MorningFeedbackPayload> {
  return request<MorningFeedbackPayload>(`/api/morning/invitations/feedback/${encodeURIComponent(token)}`);
}

export function submitMorningInvitationFeedback(token: string, decision: MorningInviteDecision): Promise<MorningFeedbackPayload> {
  return request<MorningFeedbackPayload>(`/api/morning/invitations/feedback/${encodeURIComponent(token)}`, {
    method: 'POST',
    body: { decision },
  });
}