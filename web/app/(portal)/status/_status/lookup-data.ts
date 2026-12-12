'use client';

/**
 * Data boundary for 我的状态 — port of status.js:104 (`publicApi.lookup`).
 *
 * One endpoint, user-triggered only: POST /api/public/registrations/lookup
 * (server.js:4575). No polling, no auto-refresh, no retry loop — native fires
 * exactly one request per 查询状态 click / Enter press.
 *
 * Server contract: requirePortalWrite (401 when signed out), enforcePublicLimit
 * 'lookup' 30/min (429), code matched case-insensitively against 报名ID, and the
 * record must either belong to the session account or be proven with the exact
 * registration mailbox. Miss → 404 with a readable message. Success → the
 * registration projection below (waitlist is toFiniteNumber, so 0 not null).
 *
 * `request()` (lib/api.ts) already mints the client trace, attaches CSRF to the
 * POST, retries a stale token once and reports exactly one `api` telemetry
 * phase in its `finally`. Wrapping this in `timeBrowserPhase(..., 'api', …)`
 * would double-report, so it is not wrapped.
 *
 * Timeout: none, matching native. `publicApi.lookup` (core/api.js:693) is a POST,
 * and native's `request()` routes every non-GET straight to the network layer
 * without the 12s read budget — a deadline on a mutating verb could abort a
 * submission the server already accepted. The read budget in lib/api.ts applies
 * to GETs only, so this call is deliberately unbounded on both surfaces.
 */
import { ApiError, request } from '@/lib/api';

const LOOKUP_PATH = '/api/public/registrations/lookup';

export interface RegistrationLookup {
  code: string;
  status: string;
  waitlist: number;
  submittedAt: string | null;
  checkedInAt: string | null;
  cancelledAt: string | null;
  eventName: string;
  eventStatus: string;
  startAt: string | null;
  location: string;
}

export interface LookupPayload {
  ok: boolean;
  registration: RegistrationLookup;
}

/** Native sends the trimmed code and email verbatim; email may be ''. */
export async function lookupRegistration(code: string, email: string): Promise<RegistrationLookup> {
  const payload = await request<LookupPayload>(LOOKUP_PATH, { method: 'POST', body: { code, email } });
  // A 200 without the registration projection would crash the result panel
  // during render, outside the view's try/catch. Fail it here instead so the
  // view's generic failure face (idle + reportError notice) handles it, the
  // same convention request() uses for an incomplete body.
  if (!payload?.registration) {
    throw new ApiError('查询结果未完整接收，请重试。', { status: 0, path: LOOKUP_PATH, code: 'incomplete_response' });
  }
  return payload.registration;
}