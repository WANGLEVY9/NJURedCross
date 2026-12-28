import { UPLOAD_TIMEOUT_MS } from '@njuredcross/shared/upload-retry';
import { reportTiming } from './telemetry';
import { ApiError, getSessionState, setSession } from './api';

/**
 * Upload transport, ported from public/app/core/api.js:760-989.
 *
 * XHR rather than fetch for one reason only: upload progress events, which matter
 * once videos (≤200MB) enter the flow. The relay paths still target this origin,
 * so CSP stays locked to connect-src 'self'; only the direct-to-Box path is cross
 * origin, and proxy.ts admits that origin explicitly.
 *
 * The four helpers differ in what counts as success, and that difference is the
 * contract — see `loadVerdict` below. A single generic uploader would either
 * reject a partial batch the caller is supposed to render item by item, or accept
 * a single-attachment response the server marked ok:false.
 */

export type UploadProgress = (percent: number) => void;

export interface UploadOptions {
  onProgress?: UploadProgress | null;
  signal?: AbortSignal | null;
  timeoutMs?: number;
}

export interface UploadFailure {
  filename: string;
  reason: string;
}

/**
 * Batch endpoints resolve on partial success; `failed[]` is the caller's to render.
 * `Row` is the caller's own record shape: the transport is domain-agnostic, but a
 * domain that knows its rows (mediaPortalView) should not have to assert them.
 */
export interface BatchUploadResult<Row = Record<string, unknown>> {
  ok?: boolean;
  duplicate?: boolean;
  photos?: Row[];
  failed?: UploadFailure[];
  config?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface AttachmentUploadResult {
  ok: boolean;
  attachment?: Record<string, unknown>;
  config?: Record<string, unknown>;
  [key: string]: unknown;
}

/**
 * - `ok`      single attachment: 2xx **and** payload.ok.
 * - `payload` batch media / showcase: 2xx and a parseable body, even when ok:false.
 * - `status`  direct-to-Box: 2xx only; seafhttp's body is not JSON we control.
 */
type LoadVerdict = 'ok' | 'payload' | 'status';

interface UploadSpec extends UploadOptions {
  path: string;
  form: FormData;
  verdict: LoadVerdict;
  /** Telemetry route; differs from `path` for the cross-origin direct upload. */
  traceRoute?: string;
  sameOrigin?: boolean;
  offlineMessage?: string;
  timeoutMessage?: string;
  /** Non-2xx code when the response body carries none. */
  failureCode?: string;
  failureMessage?: (status: number) => string;
  /** Sum of file sizes, for the batch progress fallback when length is unknown. */
  fallbackTotal?: number;
}

function traceUpload(xhr: XMLHttpRequest, route: string, sameOrigin: boolean): void {
  const start = performance.now();
  const clientTrace = sameOrigin ? globalThis.crypto?.randomUUID?.() : undefined;
  if (clientTrace) xhr.setRequestHeader('X-Client-Trace-ID', clientTrace);
  const outcomes = { load: 'success', error: 'network', abort: 'aborted', timeout: 'timeout' } as const;
  for (const [event, outcome] of Object.entries(outcomes)) {
    xhr.addEventListener(
      event,
      () =>
        reportTiming({
          route,
          phase: 'upload',
          method: 'POST',
          clientTrace,
          requestId: xhr.getResponseHeader('X-Request-ID'),
          status: xhr.status,
          durationMs: Math.min(30 * 60 * 1000, performance.now() - start),
          outcome: xhr.status >= 400 ? 'http' : outcome,
        }),
      { once: true },
    );
  }
}

function xhrUpload<T>(spec: UploadSpec): Promise<T> {
  const {
    path,
    form,
    verdict,
    traceRoute = path,
    sameOrigin = true,
    onProgress = null,
    signal = null,
    timeoutMs = UPLOAD_TIMEOUT_MS,
    offlineMessage = '网络连接中断，请检查网络后重试。',
    timeoutMessage = '上传超时，网络太慢或已断开。',
    failureCode = '',
    failureMessage,
    fallbackTotal = 0,
  } = spec;

  return new Promise<T>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', path);
    traceUpload(xhr, traceRoute, sameOrigin);
    xhr.withCredentials = sameOrigin;
    xhr.responseType = 'text';
    xhr.timeout = timeoutMs;
    const csrf = getSessionState().csrfToken;
    if (sameOrigin && csrf) xhr.setRequestHeader('X-CSRF-Token', csrf);

    // Native never increments this counter, so the unknown-length fallback reports
    // 0% until the browser can compute a total. Ported as-is, not silently repaired.
    const loaded = 0;
    xhr.upload.addEventListener('progress', (event) => {
      if (typeof onProgress !== 'function') return;
      if (event.lengthComputable) {
        onProgress(Math.min(100, Math.round((event.loaded / event.total) * 100)));
      } else if (fallbackTotal) {
        onProgress(Math.min(100, Math.round((loaded / fallbackTotal) * 100)));
      }
    });

    const onAbort = () => reject(new ApiError('上传已取消。', { status: 0, path, code: 'aborted' }));
    xhr.addEventListener('abort', onAbort);
    xhr.addEventListener('error', () => reject(new ApiError(offlineMessage, { status: 0, path, code: 'offline' })));
    xhr.addEventListener('timeout', () => reject(new ApiError(timeoutMessage, { status: 0, path, code: 'timeout' })));
    xhr.addEventListener('load', () => {
      let payload: Record<string, unknown> | null;
      try {
        payload = JSON.parse(xhr.responseText) as Record<string, unknown>;
      } catch {
        payload = null;
      }
      const ok = xhr.status >= 200 && xhr.status < 300;
      if (verdict === 'status') {
        if (ok) {
          resolve({ ok: true } as T);
          return;
        }
        reject(
          new ApiError(failureMessage?.(xhr.status) ?? `上传失败（${xhr.status}）`, {
            status: xhr.status,
            path,
            code: failureCode,
          }),
        );
        return;
      }
      if (ok && (verdict === 'payload' ? payload : payload?.ok)) {
        resolve(payload as T);
        return;
      }
      if (xhr.status === 401) setSession(null);
      reject(
        new ApiError((payload?.message as string) || `上传失败（${xhr.status}）`, {
          status: xhr.status,
          detail: payload,
          path,
          code: (payload?.code as string) || failureCode,
        }),
      );
    });

    if (signal) {
      if (signal.aborted) {
        onAbort();
        return;
      }
      signal.addEventListener('abort', () => xhr.abort(), { once: true });
    }
    xhr.send(form);
  });
}

/** Single attachment relay: strict — a body with ok:false is a failure. */
export function uploadAttachment(
  attachmentId: string,
  file: File,
  { onProgress = null, signal = null, timeoutMs = UPLOAD_TIMEOUT_MS }: UploadOptions = {},
): Promise<AttachmentUploadResult> {
  const form = new FormData();
  form.append('file', file, file.name);
  return xhrUpload<AttachmentUploadResult>({
    path: `/api/public/attachments/${encodeURIComponent(attachmentId)}`,
    form,
    verdict: 'ok',
    onProgress,
    signal,
    timeoutMs,
    timeoutMessage: '上传超时，请检查网络后重试。',
  });
}

/**
 * Batch media relay (multipart: center + activity + files). The photographer name
 * is taken from the account's real name server-side; the client never sends it.
 */
export function mediaUpload<Row = Record<string, unknown>>({
  center,
  activity,
  files,
  thumbnails = [],
  clientUploadId = '',
  onProgress = null,
  signal = null,
  timeoutMs = UPLOAD_TIMEOUT_MS,
}: {
  center: string;
  activity: string;
  files: File[];
  thumbnails?: (File | null)[];
  /** Idempotency key: a retry after a gateway 504 returns the previous result. */
  clientUploadId?: string;
} & UploadOptions): Promise<BatchUploadResult<Row>> {
  const form = new FormData();
  form.append('center', center);
  form.append('activity', activity);
  if (clientUploadId) form.append('clientUploadId', clientUploadId);
  // 480px JPEG previews (~30KB) ride along with the main files, saving a round trip.
  for (const thumb of thumbnails) {
    if (thumb) form.append('thumbnails', thumb, `${thumb.name || 'thumb'}.jpg`);
  }
  let total = 0;
  for (const file of files) {
    form.append('files', file, file.name);
    total += file.size || 0;
  }
  return xhrUpload<BatchUploadResult<Row>>({
    path: '/api/public/media',
    form,
    verdict: 'payload',
    onProgress,
    signal,
    timeoutMs,
    fallbackTotal: total,
  });
}

/**
 * Direct-to-Box upload: the browser POSTs bytes straight to the campus drive after
 * the server issues a short-lived ticket. The ticket URL carries its own credentials,
 * so this request must send neither cookies nor CSRF, and no custom trace header
 * (a cross-origin custom header would trigger a preflight).
 */
export function mediaUploadDirect({
  uploadUrl,
  parentDir,
  file,
  filename = '',
  onProgress = null,
  signal = null,
  timeoutMs = UPLOAD_TIMEOUT_MS,
}: {
  uploadUrl: string;
  parentDir: string;
  file: File;
  filename?: string;
} & UploadOptions): Promise<{ ok: true }> {
  const form = new FormData();
  form.append('parent_dir', parentDir);
  form.append('replace', '1');
  form.append('file', file, filename || file.name);
  return xhrUpload<{ ok: true }>({
    path: uploadUrl,
    form,
    verdict: 'status',
    traceRoute: '/api/public/media/direct-upload',
    sameOrigin: false,
    onProgress,
    signal,
    timeoutMs,
    offlineMessage: '连接云盘失败，请检查网络后重试。',
    timeoutMessage: '直传云盘超时，请重试这张。',
    failureCode: 'njubox_upload_failed',
    failureMessage: (status) => `云盘拒绝了这次上传（HTTP ${status}）`,
  });
}

/** Batch showcase covers: titles come from the file names, bytes relay server-side. */
export function showcaseBatchUpload({
  category = '',
  files = [],
  onProgress = null,
  signal = null,
  timeoutMs = UPLOAD_TIMEOUT_MS,
}: { category?: string; files?: File[] } & UploadOptions): Promise<BatchUploadResult> {
  const form = new FormData();
  if (category) form.append('category', category);
  for (const file of files) form.append('files', file, file.name);
  return xhrUpload<BatchUploadResult>({
    path: '/api/console/showcase/batch',
    form,
    verdict: 'payload',
    onProgress,
    signal,
    timeoutMs,
  });
}