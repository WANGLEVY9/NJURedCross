/**
 * community-api.ts — typed endpoint wrappers for the「内建管理」console module.
 *
 * Slice A frozen contract (CONSOLE_COMMUNITY_SPEC.md §3.1). Every call goes
 * through `web/lib/api.ts request<T>()`, which owns the single `api` telemetry
 * record, CSRF, trace id and the shared error boundary. Never wrap these in
 * `timeBrowserPhase(..., 'api')` and never use a bare fetch.
 *
 * Two deliberate dual models are preserved (§3.3): legacy join/withdraw use the
 * management `consent` endpoints (W9/W10); birthday join/withdraw use the public
 * `warmth/interest` endpoints (P1/P2). They are NOT merged.
 *
 * Response shapes were verified against the synthetic preview backend; fields
 * the server may omit are optional so a partial projection never crashes a read.
 */
import { request } from '@/lib/api';

/* --------------------------------------------------------------------------
   G — dispatch gate (public, no login required)
   -------------------------------------------------------------------------- */

export interface WarmthCapabilities {
  ok: boolean;
  birthday: { enabled: boolean; ready: boolean; automaticDelivery: boolean };
  morning: { enabled: boolean; ready: boolean };
}

/** §1.3 gate read — a plain GET, exactly like native `birthdayAvailable()`. */
export function fetchCapabilities(): Promise<WarmthCapabilities> {
  return request<WarmthCapabilities>('/api/public/warmth/capabilities');
}

/* --------------------------------------------------------------------------
   1 / 2 — interests + blacklist (birthday reads both via Promise.all)
   -------------------------------------------------------------------------- */

export interface InterestRow {
  id: string;
  program: string;
  frequency: string;
  nickname: string;
  status: string;
  /** Birthday bucketing key: `displayStatus || status` ∈ {正常,已退出,已拉黑}. */
  displayStatus?: string;
  campus?: string;
  contactEmail?: string;
  email?: string;
  submittedAt?: string;
  note?: string;
  handledBy?: string | null;
  handledAt?: string | null;
  birthdayMonthDay?: string;
  birthdayCalendar?: string;
  realName?: string;
  studentId?: string;
  department?: string;
  grade?: string;
  gender?: string;
  memberCode?: string;
  participantRef?: string;
  blacklisted?: boolean;
  kicked?: boolean;
  blacklistId?: string;
}

export interface InterestStats {
  total: number;
  pending: number;
  accepted: number;
  withdrawn: number;
  normal?: number;
  blacklisted?: number;
}

export interface InterestsPayload {
  ok: boolean;
  interests: InterestRow[];
  stats: InterestStats;
  source?: string;
}

export function fetchInterests(): Promise<InterestsPayload> {
  return request<InterestsPayload>('/api/community/interests');
}

export interface BlacklistEntry {
  id: string;
  reason?: string;
  handledBy?: string;
  createdAt?: string;
}

export interface BlacklistPayload {
  ok: boolean;
  entries: BlacklistEntry[];
}

export function fetchWarmthBlacklist(): Promise<BlacklistPayload> {
  return request<BlacklistPayload>('/api/community/warmth-blacklist');
}

/* --------------------------------------------------------------------------
   3 — submissions (server filters by ?view= for birthday; legacy reads all)
   -------------------------------------------------------------------------- */

export type SubmissionDecision = 'approve' | 'return' | 'reject' | 'reopen';

export interface SubmissionReview {
  decision: string;
  note?: string;
  reviewer?: string;
  reviewedAt?: string | null;
}

export interface SubmissionRow {
  libraryMissing?: boolean;
  libraryUnknown?: boolean;
  id: string;
  program: string;
  content: string;
  status: string;
  tone?: string;
  actor?: string;
  nickname?: string;
  delivery?: string;
  submittedAt?: string;
  review?: SubmissionReview | null;
  reviewNote?: string;
  reviewedAt?: string | null;
  deliveryState?: string;
  friendNickname?: string;
  friendBirthday?: string;
  friendBirthdayCalendar?: string;
  friendEmail?: string;
  scheduledDate?: string;
}

export interface SubmissionStats {
  total: number;
  pending: number;
  returned: number;
  approved: number;
  rejected: number;
}

export interface SubmissionsPayload {
  ok: boolean;
  submissions: SubmissionRow[];
  stats: SubmissionStats;
  view?: string;
  source?: string;
}

/** `view` empty/undefined →全量 (legacy). The React `request` has no read cache,
 *  so the native `{fresh}` cache-bypass flag is a no-op here and is not sent. */
export function fetchSubmissions(view?: string): Promise<SubmissionsPayload> {
  const query = view ? `?view=${encodeURIComponent(view)}` : '';
  return request<SubmissionsPayload>(`/api/community/submissions${query}`);
}

/* --------------------------------------------------------------------------
   4 — matching preview (candidate counts only, never pairings)
   -------------------------------------------------------------------------- */

export interface MatchingByProgram {
  program: string;
  eligible: number;
  weekly: number;
  projected?: number;
  status?: string;
}

export interface MatchingStats {
  candidates?: number;
  projectedDeliveries?: number;
  randomMatched?: number;
  repositoryFallback?: number;
  shortfall?: number;
  randomPool?: number;
  repositoryPool?: number;
  sentPool?: number;
  offlinePool?: number;
  writtenQuota?: number;
  missingBirthday?: number;
}

export interface MatchingPreviewRow {
  id: string;
  displayName?: string;
  campus?: string;
  birthday?: string;
  written?: number;
  projected?: string;
  source?: string;
  status?: string;
}

export interface MatchingPreviewPayload {
  ok: boolean;
  message: string;
  mode: string;
  generatedAt?: string;
  requiresManualApproval?: boolean;
  candidateCount: number;
  byProgram: MatchingByProgram[];
  pairs: unknown[];
  stats?: MatchingStats;
  previewRows?: MatchingPreviewRow[];
}

export function fetchMatchingPreview(): Promise<MatchingPreviewPayload> {
  return request<MatchingPreviewPayload>('/api/community/matching-preview');
}

/* --------------------------------------------------------------------------
   5 — overview (admin pilot)
   -------------------------------------------------------------------------- */

export interface EnrollmentEntry {
  id: string;
  program: string;
  frequency?: string;
  status?: string;
  campus?: string;
  submittedAt?: string;
  updatedAt?: string;
  birthdayMonthDay?: string;
  birthdayCalendar?: string;
}

export interface OverviewPayload {
  ok: boolean;
  stats: { active: number; currentUserActive: number };
  current: EnrollmentEntry[];
  mode?: string;
  programs?: string[];
}

export function fetchOverview(): Promise<OverviewPayload> {
  return request<OverviewPayload>('/api/community/overview');
}

/* --------------------------------------------------------------------------
   6 / 7 — reports + blessing library (birthday only)
   -------------------------------------------------------------------------- */

export interface ReportRow {
  id: string;
  status: string;
  submissionId?: string;
  content?: string;
  reason?: string;
  reporterStudentId?: string;
  submittedAt?: string;
  nickname?: string;
  category?: string;
  author?: string;
  authorRef?: string;
  authorReportCount?: number;
  resolutionNote?: string;
  handledBy?: string | null;
  handledAt?: string | null;
  acknowledgedAt?: string | null;
}

export interface ReportsPayload {
  ok: boolean;
  reports: ReportRow[];
  stats: { total: number; pending: number; handled: number; dismissed: number };
}

export function fetchWarmthReports(): Promise<ReportsPayload> {
  return request<ReportsPayload>('/api/community/warmth-reports');
}

export interface LibraryItem {
  id: string;
  category: string;
  submissionId?: string;
  content?: string;
  nickname?: string;
  status?: string;
  storedAt?: string;
}

export interface LibraryPayload {
  ok: boolean;
  items: LibraryItem[];
}

export function fetchBlessingLibrary(): Promise<LibraryPayload> {
  return request<LibraryPayload>('/api/community/blessing-library');
}

/* --------------------------------------------------------------------------
   8 — member record (birthday member drawer)
   -------------------------------------------------------------------------- */

export interface MemberWarmth {
  enrollmentStatus?: string;
  reported?: boolean;
  blacklisted?: boolean;
  blacklistReason?: string;
  written?: number;
  received?: number;
  joinedAt?: string;
  birthdayMonthDay?: string;
  birthdayCalendar?: string;
}

export interface MemberRecord {
  realName?: string;
  studentId?: string;
  email?: string;
  department?: string;
  grade?: string;
  gender?: string;
  memberCode?: string;
  accountId?: string;
  username?: string;
  warmth?: MemberWarmth;
}

export interface MemberPayload {
  ok: boolean;
  member: MemberRecord;
}

export function fetchWarmthMember(ref: string): Promise<MemberPayload> {
  return request<MemberPayload>(`/api/community/warmth-members/${encodeURIComponent(ref)}`);
}

/* --------------------------------------------------------------------------
   W1–W10 — management writes (legacy + birthday interest actions)
   -------------------------------------------------------------------------- */

export interface WriteResult {
  ok: boolean;
  message?: string;
}

/** W1 — legacy confirm / withdraw an interest. */
export function decideInterest(id: string, action: 'confirm' | 'withdraw'): Promise<WriteResult> {
  return request<WriteResult>(`/api/community/interests/${encodeURIComponent(id)}/${action}`, { method: 'POST', body: {} });
}

/** W2 — birthday kick (routes through the blacklist flow). */
export function kickInterest(id: string): Promise<WriteResult> {
  return request<WriteResult>(`/api/community/interests/${encodeURIComponent(id)}/kick`, { method: 'POST', body: {} });
}

/** W3 — birthday blacklist an interest record. */
export function blacklistInterest(id: string, reason: string): Promise<WriteResult> {
  return request<WriteResult>(`/api/community/interests/${encodeURIComponent(id)}/blacklist`, { method: 'POST', body: { reason } });
}

export interface ReviewResult {
  ok: boolean;
  message?: string;
  submission?: { status: string; review?: SubmissionReview | null };
}

/** W4 — submission review (approve / return / reject / reopen). */
export function reviewSubmission(id: string, body: { decision: SubmissionDecision; note: string; recoverLibrary?: boolean }): Promise<ReviewResult> {
  return request<ReviewResult>(`/api/community/submissions/${encodeURIComponent(id)}/review`, { method: 'POST', body });
}

export interface ReportResult {
  ok: boolean;
  report?: { status: string; resolutionNote?: string; handledBy?: string; handledAt?: string };
}

/** W5 — handle (撤下祝福) / dismiss (驳回) a report. */
export function decideWarmthReport(id: string, action: 'handle' | 'dismiss', body: { note: string }): Promise<ReportResult> {
  return request<ReportResult>(`/api/community/warmth-reports/${encodeURIComponent(id)}/${action}`, { method: 'POST', body });
}

/** W6 — blacklist a participant by account ref. */
export function blacklistParticipant(body: { participantRef: string; reason: string }): Promise<WriteResult> {
  return request<WriteResult>('/api/community/warmth-blacklist', { method: 'POST', body });
}

/** W7 — release a blacklist record by id. */
export function releaseBlacklist(id: string): Promise<WriteResult> {
  return request<WriteResult>(`/api/community/warmth-blacklist/${encodeURIComponent(id)}/release`, { method: 'POST', body: {} });
}

/** W8 — release by student id (only when a kick left no blacklist record). */
export function releaseBlacklistByRef(studentId: string): Promise<WriteResult> {
  return request<WriteResult>('/api/community/warmth-blacklist/release', { method: 'POST', body: { studentId } });
}

export interface ConsentPayload {
  program: string;
  frequency: string;
  contentMode: string;
  consent: boolean;
}

export interface ConsentResult {
  ok: boolean;
  message?: string;
  consent?: unknown;
}

/** W9 — legacy join (management model, contentMode:'reviewed'). */
export function submitConsent(body: ConsentPayload): Promise<ConsentResult> {
  return request<ConsentResult>('/api/community/consent', { method: 'POST', body });
}

/** W10 — legacy pilot withdraw. */
export function withdrawConsent(program: string): Promise<WriteResult> {
  return request<WriteResult>(`/api/community/consent/${encodeURIComponent(program)}/withdraw`, { method: 'POST', body: {} });
}

/* --------------------------------------------------------------------------
   P1 / P2 — public warmth writes (birthday join / withdraw, portal model)
   -------------------------------------------------------------------------- */

export interface WarmthInterestPayload {
  program: string;
  consent: boolean;
  birthdayCalendar?: string;
  birthdayMonthDay?: string;
  campus?: string;
  nickname?: string;
  frequency?: string;
  note?: string;
}

/** P1 — birthday join (same model as the public portal). */
export function submitWarmthInterest(body: WarmthInterestPayload): Promise<ConsentResult> {
  return request<ConsentResult>('/api/public/warmth/interest', { method: 'POST', body });
}

/** P2 — birthday pilot withdraw by enrollment id. */
export function withdrawWarmthInterest(id: string): Promise<WriteResult> {
  return request<WriteResult>(`/api/public/warmth/interests/${encodeURIComponent(id)}/withdraw`, { method: 'POST', body: {} });
}