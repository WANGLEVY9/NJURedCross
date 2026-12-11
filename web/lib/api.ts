/**
 * api.ts — the single network boundary for the Next frontend.
 *
 * Replicates the load-bearing parts of `public/app/core/api.js`:
 *   - the browser never holds a data token; every call goes to this origin's
 *     /api/* surface, which authorises, masks and validates,
 *   - `ApiError` exposes isAuth / isForbidden / isConflict / isRateLimited /
 *     isOffline / status, which ErrorState and asyncRegion branch on,
 *   - a per-request `X-Client-Trace-ID` uuid joins browser spans to server spans,
 *   - the session-bound CSRF token is attached to mutating verbs and refreshed
 *     once when the server rejects a stale token,
 *   - a 401 clears the session,
 *   - every request reports a timing record through lib/telemetry.ts.
 */
import { reportTiming, type ClientOutcome } from './telemetry';

export interface ApiErrorDetail {
  status?: number;
  detail?: unknown;
  path?: string;
  code?: string;
}

export class ApiError extends Error {
  status: number;
  detail: unknown;
  path: string;
  code: string;

  constructor(message: string, { status = 0, detail = null, path = '', code = '' }: ApiErrorDetail = {}) {
    super(message || '请求失败');
    this.name = 'ApiError';
    this.status = status;
    this.detail = detail;
    this.path = path;
    this.code = code;
  }

  get isAuth() {
    return this.status === 401;
  }
  get isForbidden() {
    return this.status === 403;
  }
  get isConflict() {
    return this.status === 409;
  }
  get isRateLimited() {
    return this.status === 429;
  }
  get isOffline() {
    return this.status === 0;
  }
}

/** Structural error shape accepted by ErrorState (ApiError or a plain object). */
export interface ErrorLike {
  message?: string;
  status?: number;
  isOffline?: boolean;
  isAuth?: boolean;
  isForbidden?: boolean;
  isRateLimited?: boolean;
}

export interface SessionUser {
  username?: string;
  consoleAccess?: boolean;
  permissions?: string[];
  financePermissions?: string[];
  localPreview?: boolean;
  [key: string]: unknown;
}

export interface SessionState {
  authenticated: boolean;
  user: SessionUser | null;
  csrfToken: string | null;
  expiresAt: string | null;
}

const state: SessionState = { authenticated: false, user: null, csrfToken: null, expiresAt: null };
const listeners = new Set<(session: SessionState) => void>();

export function getSessionState(): SessionState {
  return { ...state, user: state.user ? { ...state.user } : null };
}

export function setSession(payload: { user?: SessionUser | null; csrfToken?: string | null; expiresAt?: string | null } | null): void {
  state.csrfToken = payload?.csrfToken || null;
  state.user = payload?.user || null;
  state.expiresAt = payload?.expiresAt || null;
  state.authenticated = Boolean(state.user);
  for (const listener of [...listeners]) listener(getSessionState());
}

export function onSessionChange(listener: (session: SessionState) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export interface RequestOptions {
  method?: string;
  body?: unknown;
  form?: FormData;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  retryCsrf?: boolean;
  onProgress?: () => void;
}

async function parse<T>(response: Response, path: string): Promise<T> {
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    let payload: Record<string, unknown> | null;
    try {
      payload = (await response.json()) as Record<string, unknown>;
    } catch (error) {
      if ((error as Error)?.name === 'AbortError') throw error;
      throw new ApiError('响应未完整接收，请重新加载。', { status: 0, path, code: 'incomplete_response' });
    }
    if (!response.ok || payload?.ok === false) {
      throw new ApiError((payload?.message as string) || `请求失败（${response.status}）`, {
        status: response.status,
        detail: payload,
        path,
        code: (payload?.code as string) || '',
      });
    }
    return payload as T;
  }
  if (!response.ok) throw new ApiError(`请求失败（${response.status}）`, { status: response.status, path });
  return response as unknown as T;
}

async function executeRequest<T>(path: string, options: RequestOptions & { clientTrace?: string }, onResponse?: (response: Response) => void): Promise<T> {
  const { method = 'GET', body, form, headers = {}, signal, clientTrace } = options;
  const init: RequestInit = {
    method,
    headers: { Accept: 'application/json', ...headers, ...(clientTrace ? { 'X-Client-Trace-ID': clientTrace } : {}) },
    credentials: 'same-origin',
    signal,
  };
  if (form) {
    init.body = form;
  } else if (body !== undefined) {
    (init.headers as Record<string, string>)['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }
  if (method !== 'GET' && method !== 'HEAD' && state.csrfToken) {
    (init.headers as Record<string, string>)['X-CSRF-Token'] = state.csrfToken;
  }

  let response: Response;
  try {
    response = await fetch(path, init);
  } catch (error) {
    if ((error as Error)?.name === 'AbortError') throw error;
    throw new ApiError('网络连接中断，请检查网络后重试。', { status: 0, path, code: 'offline' });
  }

  onResponse?.(response);

  const csrfRejected =
    response.status === 403 &&
    options.retryCsrf !== false &&
    method !== 'GET' &&
    ((await response.clone().json().catch(() => null)) as { code?: string } | null)?.code === 'csrf_failed';
  if (csrfRejected) {
    const refreshed = await refreshSession().catch(() => null);
    if (refreshed?.authenticated) {
      return request<T>(path, { ...options, retryCsrf: false });
    }
  }
  if (response.status === 401) setSession(null);
  return parse<T>(response, path);
}

/** Core request: trace id, CSRF, telemetry and the shared error boundary. */
export async function request<T = unknown>(path: string, options: RequestOptions = {}): Promise<T> {
  const start = performance.now();
  const clientTrace = globalThis.crypto?.randomUUID?.();
  let status = 0;
  let requestId: string | null = null;
  let headersMs: number | undefined;
  let outcome: ClientOutcome = 'success';
  try {
    return await executeRequest<T>(path, { ...options, clientTrace }, (response) => {
      status = response.status;
      headersMs = performance.now() - start;
      requestId = response.headers.get('x-request-id');
      options.onProgress?.();
    });
  } catch (error) {
    const reason = (options.signal as AbortSignal & { reason?: Error })?.reason;
    outcome = options.signal?.aborted
      ? reason?.name === 'TimeoutError'
        ? 'timeout'
        : 'aborted'
      : (error as ApiError)?.code === 'incomplete_response'
        ? 'incomplete'
        : status
          ? 'http'
          : 'network';
    throw error;
  } finally {
    reportTiming({
      route: path,
      phase: 'api',
      method: options.method || 'GET',
      status,
      requestId,
      clientTrace,
      headersMs,
      durationMs: performance.now() - start,
      outcome: outcome === 'success' && status >= 400 ? 'http' : outcome,
    });
  }
}

export interface BlobPayload {
  blob: Blob;
  disposition: string;
}

async function executeBlob(
  path: string,
  options: RequestOptions & { clientTrace?: string },
  onResponse: (response: Response) => void,
): Promise<BlobPayload> {
  const { method, body, headers = {}, signal, retryCsrf = true, clientTrace } = options;
  const verb = method || (body === undefined ? 'GET' : 'POST');
  const init: RequestInit = {
    method: verb,
    headers: { ...headers, ...(clientTrace ? { 'X-Client-Trace-ID': clientTrace } : {}) },
    credentials: 'same-origin',
    signal,
  };
  if (body !== undefined) {
    (init.headers as Record<string, string>)['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }
  if (verb !== 'GET' && verb !== 'HEAD' && state.csrfToken) {
    (init.headers as Record<string, string>)['X-CSRF-Token'] = state.csrfToken;
  }

  let response: Response;
  try {
    response = await fetch(path, init);
    onResponse(response);
  } catch (error) {
    if (signal?.aborted || (error as Error)?.name === 'AbortError') throw error;
    throw new ApiError('网络连接中断，请检查网络后重试。', { status: 0, path, code: 'offline' });
  }
  if (response.status === 403 && retryCsrf) {
    const payload = (await response.clone().json().catch(() => null)) as { code?: string } | null;
    if (payload?.code === 'csrf_failed') {
      const refreshed = await refreshSession().catch(() => null);
      if (refreshed?.authenticated) return requestBlob(path, { method, body, headers, retryCsrf: false, signal });
    }
  }
  if (response.status === 401) setSession(null);
  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as { message?: string; code?: string } | null;
    throw new ApiError(payload?.message || `请求失败（${response.status}）`, {
      status: response.status,
      path,
      code: payload?.code || 'request_failed',
      detail: payload,
    });
  }
  const blob = await response.blob();
  signal?.throwIfAborted();
  return { blob, disposition: response.headers.get('Content-Disposition') || '' };
}

/**
 * Binary transfer, mirroring `public/app/core/api.js:297`. Reported as `binary`
 * so a slow body is distinguishable from a slow response; headers arriving but
 * the body failing is `incomplete`, not `http`.
 */
export async function requestBlob(path: string, options: RequestOptions = {}): Promise<BlobPayload> {
  const start = performance.now();
  const clientTrace = globalThis.crypto?.randomUUID?.();
  let status = 0;
  let requestId: string | null = null;
  let outcome: ClientOutcome = 'success';
  try {
    return await executeBlob(path, { ...options, clientTrace }, (response) => {
      status = response.status;
      requestId = response.headers.get('x-request-id');
      options.onProgress?.();
    });
  } catch (error) {
    const reason = (options.signal as AbortSignal & { reason?: Error })?.reason;
    outcome = options.signal?.aborted
      ? reason?.name === 'TimeoutError'
        ? 'timeout'
        : 'aborted'
      : status >= 400
        ? 'http'
        : status
          ? 'incomplete'
          : (error as Error)?.name === 'AbortError'
            ? 'aborted'
            : 'network';
    throw error;
  } finally {
    reportTiming({
      route: path,
      phase: 'binary',
      method: options.method || (options.body === undefined ? 'GET' : 'POST'),
      status,
      requestId,
      clientTrace,
      durationMs: performance.now() - start,
      outcome: status >= 400 ? 'http' : outcome,
    });
  }
}

/** Re-reads the session cookie; also the CSRF refresh path. */
export async function refreshSession(): Promise<SessionState> {
  const payload = await request<{ authenticated?: boolean; user?: SessionUser; csrfToken?: string; expiresAt?: string }>('/api/auth/session');
  if (payload.authenticated) setSession(payload);
  else setSession(null);
  return getSessionState();
}

export function clearSession(): void {
  setSession(null);
}