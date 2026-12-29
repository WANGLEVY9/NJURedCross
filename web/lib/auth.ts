import { ApiError, getSessionState, onSessionChange, request, setSession, type SessionUser } from './api';

/**
 * Authentication and self-service identity, ported from public/app/core/api.js:350-445.
 *
 * Which calls adopt a session and which drop it is the contract, not an implementation
 * detail: verifying an e-mail signs the account in, while resetting or changing a
 * password signs every device out. Pages must not call setSession themselves.
 */

export interface AuthPayload {
  user?: SessionUser | null;
  csrfToken?: string | null;
  expiresAt?: string | null;
  [key: string]: unknown;
}

export interface RegistrationConfig {
  enabled: boolean;
  minimumPasswordLength: number;
  maximumPasswordLength: number;
  passwordHint: string;
  emailDomains: string[];
  staffEmailDomains: string[];
  expiresInSeconds: number;
  resendAfterSeconds: number;
  message: string;
}

/**
 * The server runs this through `staffDeclaration` (lib/identity/api.js:331), which
 * accepts only these three strings; anything else collapses to '未确认' and a
 * staff-domain signup is then rejected with `staff_confirmation_required`.
 */
export type StaffAnswer = '是' | '否' | '未确认';

export interface RegisterBody {
  emailDomain: string;
  password: string;
  realName: string;
  studentId: string;
  notificationEmail?: string;
  staffDeclared?: StaffAnswer;
}

export interface AccountPayload {
  account?: Record<string, unknown>;
  profileMapping?: { readonly?: Record<string, unknown> };
  [key: string]: unknown;
}

export type EmailCodePurpose = 'register' | 'reset';

export async function login(username: string, password: string): Promise<AuthPayload> {
  const payload = await request<AuthPayload>('/api/auth/login', { method: 'POST', body: { username, password } });
  setSession(payload);
  return payload;
}

export async function logout(): Promise<void> {
  try {
    await request('/api/auth/logout', { method: 'POST' });
  } finally {
    setSession(null);
  }
}

export async function getRegistrationConfig(): Promise<RegistrationConfig> {
  return request<RegistrationConfig>('/api/auth/registration-config');
}

export async function registerAccount(body: RegisterBody): Promise<AuthPayload> {
  return request<AuthPayload>('/api/auth/register', { method: 'POST', body });
}

export async function resendEmailCode(email: string, purpose: EmailCodePurpose = 'register'): Promise<AuthPayload> {
  return request<AuthPayload>('/api/auth/email-codes', { method: 'POST', body: { email, purpose } });
}

/** Verifying an e-mail signs the account in, so the session is adopted here. */
export async function verifyEmail(email: string, code: string, password: string): Promise<AuthPayload> {
  const payload = await request<AuthPayload>('/api/auth/verify-email', { method: 'POST', body: { email, code, password } });
  setSession(payload);
  return payload;
}

export async function resetPassword(email: string, code: string, password: string): Promise<AuthPayload> {
  const payload = await request<AuthPayload>('/api/auth/reset-password', { method: 'POST', body: { email, code, password } });
  setSession(null);
  return payload;
}

export async function sendPasswordChangeCode(): Promise<AuthPayload> {
  return request<AuthPayload>('/api/auth/change-password/code', { method: 'POST', body: {} });
}

export async function changePassword(code: string, password: string): Promise<AuthPayload> {
  const payload = await request<AuthPayload>('/api/auth/change-password', { method: 'POST', body: { code, password } });
  setSession(null);
  return payload;
}

export async function updateAvatar(form: FormData): Promise<AuthPayload> {
  return request<AuthPayload>('/api/auth/avatar', { method: 'POST', form });
}

/* --------------------------------------------------------------------------
   Account profile — private, short-lived memory only; never browser storage.
   -------------------------------------------------------------------------- */

const PROFILE_CACHE_MS = 60_000;

let profileCache: { payload: AccountPayload; at: number } | null = null;
let profilePending: Promise<AccountPayload> | null = null;
let profileVersion = 0;

function clearProfileCache(): void {
  profileVersion += 1;
  // A new identity or profile edit must not wait on the previous read.
  // Its version check still prevents a late response from filling this cache.
  profilePending = null;
  profileCache = null;
}

function announceProfileUpdate(): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('account-profile-updated'));
}

// A different account must never read the previous account's cached profile.
// Seeded from the live session: Next evaluates this module lazily, so the first
// notification it receives may be the session that was already established
// before it loaded. Starting from '' would read that as an account switch and
// invalidate an in-flight profile read.
let identity = getSessionState().user?.username ?? '';
onSessionChange((session) => {
  const next = session.user?.username ?? '';
  if (next === identity) return;
  identity = next;
  clearProfileCache();
});

export function peekAccountProfile(): AccountPayload | null {
  if (!getSessionState().user || !profileCache || Date.now() - profileCache.at >= PROFILE_CACHE_MS) return null;
  return structuredClone(profileCache.payload);
}

// The shell observes updates. Its own foreground check must not broadcast
// another update to itself. Existing profile editors still announce fresh data.
export async function getAccountProfile({
  fresh = false, announce = true,
}: { fresh?: boolean; announce?: boolean } = {}): Promise<AccountPayload> {
  const cached = fresh ? null : peekAccountProfile();
  if (cached) return cached;
  if (!getSessionState().user) throw new ApiError('请先登录。', { status: 401 });
  if (profilePending) {
    const payload = structuredClone(await profilePending);
    if (fresh && announce) announceProfileUpdate();
    return payload;
  }
  if (fresh) profileCache = null;
  const version = profileVersion;
  const pending = request<AccountPayload>('/api/auth/account')
    .then((payload) => {
      if (version !== profileVersion || !getSessionState().user) {
        throw new ApiError('登录状态已变更，请重新打开个人中心。', { code: 'profile_obsolete' });
      }
      profileCache = { payload, at: Date.now() };
      return payload;
    })
    .finally(() => {
      if (profilePending === pending) profilePending = null;
    });
  profilePending = pending;
  const payload = structuredClone(await pending);
  if (fresh && announce) announceProfileUpdate();
  return payload;
}

export async function updateAccountProfile(body: Record<string, unknown>): Promise<AccountPayload> {
  clearProfileCache();
  const version = profileVersion;
  const payload = await request<AccountPayload>('/api/auth/account', { method: 'PATCH', body });
  if (version !== profileVersion || !getSessionState().user) {
    throw new ApiError('登录状态已变更。', { code: 'profile_obsolete' });
  }
  // A focus check may have started while the edit was in flight. It can
  // still carry the pre-edit data, even if it finishes after this save.
  clearProfileCache();
  // The PATCH already returns the synchronized profile; avoid a second sync GET.
  profileCache = { payload, at: Date.now() };
  announceProfileUpdate();
  return payload;
}
