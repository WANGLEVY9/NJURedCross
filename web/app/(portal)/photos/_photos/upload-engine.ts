'use client';

/**
 * Upload orchestration — port of photos.js:260-478.
 *
 * One request per file, three at a time: a direct-to-Box upload of a large photo
 * never occupies the app server's body limit, and a failure retries that file
 * alone. The frozen helpers in lib/upload.ts own the transport and already report
 * `phase:'upload'`; the ticket and confirm reads go through `request()` and report
 * `api`. Nothing here adds a telemetry layer.
 *
 * Two contracts are load-bearing and must not be "simplified":
 *  - `clientUploadId` is the idempotency key, so a retry after a gateway 504 gets
 *    the previous result instead of uploading the bytes twice;
 *  - a relayed batch resolves even with `ok:false` — `failed[]` is rendered item
 *    by item by the caller, never turned into a whole-batch error.
 */
import { mediaUpload, mediaUploadDirect, type UploadProgress } from '@/lib/upload';
import type { ErrorLike } from '@/lib/api';
import { makeThumbnail } from '@njuredcross/shared/image-thumb';
import { RELAY_UPLOAD_MAX_BYTES, uploadTimeoutFor } from '@njuredcross/shared/upload-limits';
import { UPLOAD_AUTO_RETRIES, isMetadataOnlyFailure, isRetryableUploadError, uploadRetryDelay } from '@njuredcross/shared/upload-retry';
import { mediaConfirm, mediaUploadTicket } from './photos-data';
import { UPLOAD_CONCURRENCY, isArchiveFile, uploadFailureReason, type Photo, type UploadErrorLike, type UploadTicket } from './photos-model';

export interface UploadFailureItem {
  filename: string;
  reason: string;
}

/** A failed item keeps its File so 「重试这 N 项」 can resend exactly those. */
export interface FailedUpload extends UploadFailureItem {
  file?: File;
  autoRetried?: boolean;
}

export interface UploadOneResult {
  ok: boolean;
  photos: Photo[];
  failed: UploadFailureItem[];
}

export interface UploadPaint {
  progress: number;
  /** 'upload' = bytes still moving; 'archive' = bytes sent, waiting on the server. */
  phase: 'upload' | 'archive';
  done: number;
  total: number;
  retrying: number;
  center: string;
  activity: string;
}

export interface UploadBatchResult {
  created: Photo[];
  failed: FailedUpload[];
}

/** 只有「服务端还没这个端点」才退回中转；校验类拒绝（400/413/415）照原样抛。 */
function relayFallbackAllowed(error: unknown): boolean {
  const status = Number((error as UploadErrorLike | null)?.status) || 0;
  return status === 404 || status === 501 || status === 503;
}

/**
 * 缩略图只在本机压一次，重试时复用，不再重复解码。
 * 空文件名让 mediaUpload 拼出 `thumb.jpg`，与原生 multipart 的字段名一致。
 */
async function thumbnailFor(file: File): Promise<File | null> {
  const blob = await makeThumbnail(file).catch(() => null);
  return blob ? new File([blob], '', { type: 'image/jpeg' }) : null;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/**
 * 单张上传：优先「浏览器直传 NJU Box」，端点不可用时退回本机中转。
 * 进度留 10% 给「复核落表」：直传字节到 90% 就算发完了，剩下是服务端在核。
 */
export async function uploadOne({
  file,
  thumbnail,
  center,
  activity,
  clientUploadId,
  onProgress,
}: {
  file: File;
  thumbnail: File | null;
  center: string;
  activity: string;
  clientUploadId: string;
  onProgress: UploadProgress;
}): Promise<UploadOneResult> {
  let ticket: UploadTicket | null = null;
  try {
    const issued = await mediaUploadTicket({
      center,
      activity,
      filename: file.name,
      size: file.size,
      contentType: file.type || (isArchiveFile(file) ? 'application/zip' : 'image/jpeg'),
    });
    ticket = issued?.ticket ?? null;
  } catch (error) {
    // 中转要穿过反向代理，128MB 以上的文件退回中转必然失败，直接如实抛给用户。
    if (!relayFallbackAllowed(error)) throw error;
    if (file.size > RELAY_UPLOAD_MAX_BYTES) throw error;
  }
  if (!ticket) {
    // 兼容路径：服务端还没上线直传端点（或存储未配置）时仍走原来的中转。
    const payload = await mediaUpload<Photo>({
      center,
      activity,
      files: [file],
      thumbnails: thumbnail ? [thumbnail] : [],
      clientUploadId,
      onProgress,
    });
    return { ok: payload.ok !== false, photos: payload.photos ?? [], failed: payload.failed ?? [] };
  }
  await mediaUploadDirect({
    uploadUrl: ticket.uploadUrl,
    parentDir: ticket.dir,
    file,
    timeoutMs: uploadTimeoutFor(file.size),
    onProgress: (value) => onProgress(Math.min(90, Math.round(value * 0.9))),
  });
  if (thumbnail && ticket.thumbUploadUrl) {
    // 缩略图锦上添花：传不上去列表退回图标，不连累主图。
    // 用缩略图目录自己的直链，不复用主图那条（upload-link 按目录签发）。
    await mediaUploadDirect({
      uploadUrl: ticket.thumbUploadUrl,
      parentDir: ticket.thumbDir ?? '',
      file: thumbnail,
      filename: `${ticket.photoId}.jpg`,
    }).catch(() => {});
  }
  onProgress(96);
  const confirmed = await mediaConfirm(ticket.id);
  onProgress(100);
  return { ok: true, photos: confirmed?.photos ?? [], failed: confirmed?.failed ?? [] };
}

/**
 * The concurrency pool plus the per-file retry loop. `onAuthError` is
 * redirectIfAuthError: a 401 leaves for the sign-in screen and aborts the batch.
 */
export async function runUploadBatch({
  files,
  center,
  activity,
  onPaint,
  onAuthError,
}: {
  files: File[];
  center: string;
  activity: string;
  onPaint: (paint: UploadPaint) => void;
  onAuthError: (error: ErrorLike) => boolean;
}): Promise<UploadBatchResult> {
  const progress = new Map<number, number>();
  const created: Photo[] = [];
  const failed: FailedUpload[] = [];
  let retrying = 0;
  let settled = 0;
  // 自动重试期间不改进度条，只在提示里说一声，免得用户以为卡住了。
  const paint = (done: number) => {
    const sum = [...progress.values()].reduce((total, value) => total + value, 0);
    // 未开始的张按 0 计入分母，避免进度条先冲到 100% 再回落。
    const percent = Math.min(100, Math.round((sum / files.length) * 100));
    // 90% 之后字节已经发完，剩下的是「云端复核 + 落表」；这时还写「上传中」就像卡死。
    const phase = percent >= 90 && done < files.length ? 'archive' : 'upload';
    onPaint({ progress: percent, phase, done, total: files.length, retrying, center, activity });
  };
  paint(0);
  let cursor = 0;
  const runners = Array.from({ length: Math.min(UPLOAD_CONCURRENCY, files.length) }, async () => {
    while (cursor < files.length) {
      const index = cursor;
      cursor += 1;
      const file = files[index];
      // 压缩包没有可解码的画面，直接跳过（否则白白解码一个 500MB 的 zip）。
      const thumbnail = isArchiveFile(file) ? null : await thumbnailFor(file);
      let lastError: unknown = null;
      let done = false;
      let autoRetried = false;
      for (let attempt = 0; attempt <= UPLOAD_AUTO_RETRIES && !done; attempt += 1) {
        try {
          const payload = await uploadOne({
            file,
            thumbnail,
            center,
            activity,
            // 同一次选择重试时 key 不变 → 服务端去重，不会传两遍；
            // 若上一条请求其实已经写进库里，这里会拿到 duplicate 回执并直接算成功。
            clientUploadId: `${file.name}|${file.size}|${file.lastModified || 0}`,
            onProgress: (value) => {
              progress.set(index, value / 100);
              paint(settled);
            },
          });
          created.push(...payload.photos);
          // 保留 File 引用：失败项要能「一键重试」，否则用户得回相册重新挑那几张。
          for (const item of payload.failed) failed.push({ ...item, file });
          done = true;
        } catch (error) {
          if (onAuthError(error as ErrorLike)) throw error;
          lastError = error;
          const failure = error as UploadErrorLike;
          // 「字节已存住、只是没落表」重传只会再花几十秒，交给管理员补录。
          const canRetry = attempt < UPLOAD_AUTO_RETRIES && isRetryableUploadError(failure) && !isMetadataOnlyFailure(failure);
          if (!canRetry) break;
          // 弱网断连九成是瞬时的：等两秒再来一次，用户全程不用操作。
          autoRetried = true;
          retrying += 1;
          paint(settled);
          await delay(uploadRetryDelay(attempt));
          retrying -= 1;
          paint(settled);
        }
      }
      if (!done && lastError) {
        failed.push({ filename: file.name, reason: uploadFailureReason(lastError), file, autoRetried });
      }
      progress.set(index, 1);
      settled += 1;
      paint(settled);
    }
  });
  await Promise.all(runners);
  return { created, failed };
}