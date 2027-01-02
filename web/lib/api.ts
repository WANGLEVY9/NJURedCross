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
 *   - a session-related 401 clears the session that issued the request,
 *   - every request reports a timing record through lib/telemetry.ts,
 *   - GET reads carry native's 12s budget, 6s inactivity timer and one retry on a
 *     transient failure, so a hung read becomes a 408 instead of a forever skeleton.
 *
 * Only an exact list of anonymous, read-only projections is coalesced.
 * Custom requests, private reads, uploads and writes always use the transport.
 */
import { isVerificationInputError } from '@njuredcross/shared/password-policy';
import { combineSignals, downloadBudget } from '@njuredcross/shared/abort-signals';
import { publicReads } from './public-reads';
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
    return this.status === 401 && !isVerificationInputError(this.path, this.code);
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
// A login, logout or replacement cookie invalidates responses still in flight.
// A routine read of the same session must not mask a current 401.
let sessionRevision = 0;

export function getSessionState(): SessionState {
  return { ...state, user: state.user ? { ...state.user } : null };
}

/** Local generation for private reads, including A → B → A account switches. */
export function getSessionRevision(): number {
  return sessionRevision;
}

export function setSession(payload: { user?: SessionUser | null; csrfToken?: string | null; expiresAt?: string | null } | null): void {
  const changed = state.user?.username !== payload?.user?.username || state.csrfToken !== (payload?.csrfToken || null)
    || state.authenticated !== Boolean(payload?.user);
  if (changed) publicReads.clear();
  if (changed || !payload?.user) sessionRevision += 1;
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
  /** Keep a group of private GETs and their retries in the initiating session. Never sent to the server. */
  readSession?: number;
  /** Skip both the previous public snapshot and any older in-flight request. */
  fresh?: boolean;
  method?: string;
  body?: unknown;
  /** Multipart forms or the raw bytes required by a photo endpoint. */
  form?: FormData | Blob;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  retryCsrf?: boolean;
  onProgress?: () => void;
}

async function parse<T>(response: Response, path: string, onProgress?: () => void): Promise<T> {
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    let payload: Record<string, unknown> | null;
    try {
      // Streaming is what lets the stall timer see body chunks: response.json()
      // resolves only at the end, so a trickling body would look like silence.
      if (onProgress && response.body?.getReader) {
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        const chunks: string[] = [];
        try {
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            onProgress();
            chunks.push(decoder.decode(value, { stream: true }));
          }
          chunks.push(decoder.decode());
          payload = JSON.parse(chunks.join('')) as Record<string, unknown>;
        } finally {
          reader.releaseLock();
        }
      } else {
        payload = (await response.json()) as Record<string, unknown>;
      }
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

function assertReadSession(options: RequestOptions) {
  if (options.readSession !== undefined && options.readSession !== sessionRevision) {
    throw new ApiError('登录状态已更改，请重新查看。', { status: 401, code: 'session_changed' });
  }
}

async function executeRequest<T>(path: string, options: RequestOptions & { clientTrace?: string }, onResponse?: (response: Response) => void): Promise<T> {
  const { method = 'GET', body, form, headers = {}, signal, onProgress, clientTrace } = options;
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

  const revision = sessionRevision;
  const username = state.user?.username;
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
  if (csrfRejected && revision === sessionRevision) {
    const refreshed = await refreshSession().catch(() => null);
    if (refreshed?.authenticated && refreshed.user?.username === username) {
      // Re-enters the telemetry layer, not the deadline layer: native does the
      // same, so a CSRF refresh never restarts the read budget.
      return performRequest<T>(path, { method, body, form, headers, signal, retryCsrf: false });
    }
  }
  if (response.status === 401) {
    assertReadSession(options);
    const code = method === 'POST' && path.startsWith('/api/auth/')
      ? ((await response.clone().json().catch(() => null)) as { code?: unknown } | null)?.code
      : undefined;
    if (revision === sessionRevision && !isVerificationInputError(path, code)) setSession(null);
  }
  return parse<T>(response, path, onProgress);
}

/** One network attempt: trace id, CSRF, telemetry and the shared error boundary. */
async function performRequest<T>(path: string, options: RequestOptions): Promise<T> {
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

const READ_DEADLINE_MS = 12_000;
const READ_STALL_MS = 6_000;

/**
 * Read budget, ported from `public/app/core/api.js:179-200`.
 *
 * The outer 12s never moves. The inner 6s measures inactivity, not transfer
 * duration: headers and body chunks reset it, and only on the first attempt —
 * arming it before headers would cancel legitimate cold reads and make the
 * server repeat their database work. A retry is allowed only for a stalled
 * attempt or a transient 0/502/504, and never once the caller has cancelled.
 */
async function timedRead<T>(path: string, options: RequestOptions): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(new DOMException('Read deadline exceeded', 'TimeoutError')),
    READ_DEADLINE_MS,
  );
  try {
    const signal = options.signal ? combineSignals([options.signal, controller.signal]) : controller.signal;
    // The `attempt` guard below is what bounds this to two tries; on the second
    // pass every failure rethrows, so the loop has no normal exit.
    for (let attempt = 0; ; attempt += 1) {
      assertReadSession(options);
      const attemptController = new AbortController();
      let attemptTimer: ReturnType<typeof setTimeout> | undefined;
      const progress = () => {
        if (attempt !== 0) return;
        clearTimeout(attemptTimer);
        attemptTimer = setTimeout(
          () => attemptController.abort(new DOMException('Read attempt stalled', 'TimeoutError')),
          READ_STALL_MS,
        );
      };
      try {
        const result = await performRequest<T>(path, {
          ...options,
          onProgress: progress,
          signal: combineSignals([signal, attemptController.signal]),
        });
        signal.throwIfAborted();
        assertReadSession(options);
        return result;
      } catch (error) {
        const transient = error instanceof ApiError && [0, 502, 504].includes(error.status);
        if (attempt || signal.aborted || (!attemptController.signal.aborted && !transient)) throw error;
      } finally {
        clearTimeout(attemptTimer);
      }
    }
  } catch (error) {
    if (controller.signal.aborted && !options.signal?.aborted) {
      throw new ApiError('数据加载超时，请重试。', { status: 408, path, code: 'read_timeout' });
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Core request. Writes go straight through: a deadline on a mutating verb could
 * abort a submission the server already accepted, and a retry would repeat it.
 */
export async function request<T = unknown>(path: string, options: RequestOptions = {}): Promise<T> {
  const method = options.method || 'GET';
  if (method === 'HEAD') return performRequest<T>(path, options);
  if (method !== 'GET') {
    publicReads.clear();
    try {
      return await performRequest<T>(path, options);
    } finally {
      publicReads.clear();
    }
  }
  if (options.readSession !== undefined || options.headers || options.signal || options.onProgress || options.form || options.body !== undefined) {
    return timedRead<T>(path, options);
  }
  return publicReads.get(path, () => timedRead<T>(path, options), options.fresh);
}

export interface BlobPayload {
  blob: Blob;
  disposition: string;
}

async function executeBlob(
  path: string,
  options: RequestOptions & { clientTrace?: string },
  budget: ReturnType<typeof downloadBudget>,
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

  const revision = sessionRevision;
  const username = state.user?.username;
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
    if (payload?.code === 'csrf_failed' && revision === sessionRevision) {
      const refreshed = await refreshSession().catch(() => null);
      if (refreshed?.authenticated && refreshed.user?.username === username) return requestBlob(path, { method, body, headers, retryCsrf: false, signal, onProgress: budget.progress });
    }
  }
  if (response.status === 401 && revision === sessionRevision) setSession(null);
  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as { message?: string; code?: string } | null;
    throw new ApiError(payload?.message || `请求失败（${response.status}）`, {
      status: response.status,
      path,
      code: payload?.code || 'request_failed',
      detail: payload,
    });
  }
  const blob = await budget.read(response);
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
  const budget = downloadBudget(options.signal, options.onProgress);
  try {
    return await executeBlob(path, { ...options, signal: budget.signal, clientTrace }, budget, (response) => {
      status = response.status;
      requestId = response.headers.get('x-request-id');
      budget.progress();
    });
  } catch (error) {
    const { signal } = budget;
    if (signal.aborted && signal.reason?.name === 'TimeoutError' && !options.signal?.aborted) {
      outcome = 'timeout';
      throw new ApiError('文件下载超时，请检查网络后重试。', { status: 408, path, code: 'download_timeout' });
    }
    const reason = signal.reason;
    outcome = signal.aborted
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
    budget.dispose();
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
  const revision = sessionRevision;
  const payload = await request<{ authenticated?: boolean; user?: SessionUser; csrfToken?: string; expiresAt?: string }>('/api/auth/session');
  if (revision !== sessionRevision) return getSessionState();
  if (payload.authenticated) setSession(payload);
  else setSession(null);
  return getSessionState();
}

export function clearSession(): void {
  setSession(null);
}
