'use client';

/**
 * Outreach domain HTTP boundary — frozen by the pipeline slice.
 *
 * `request<T>` / `requestBlob` from `@/lib/api` are the only entry points: they
 * mint the client trace, attach the session CSRF token, retry once on
 * `csrf_failed`, clear the session on 401 and emit exactly one `api` timing
 * record in their own `finally`. Nothing here wraps them in
 * `timeBrowserPhase(..., 'api')` — that would double-count (NOTES §11.19).
 *
 * Paths are verbatim from `public/app/core/api.js:549-569,597-635,944-946`.
 * Every id that enters a path is `encodeURIComponent`-ed.
 *
 * Deliberately NOT implemented: `POST /api/outreach/reviews/:id` (the legacy
 * single-level review). `api.js:552` still exports it but `outreach.js` never
 * calls it; v3 always goes through `/step`, because writing only 「审核状态」
 * without the level/trail desynchronises the board from the review chain
 * (server.js:6723-6726).
 */
import { ApiError, request, requestBlob, type BlobPayload, type RequestOptions } from '@/lib/api';
import { fileRuleFor, uploadTimeoutFor } from '@njuredcross/shared/upload-limits';
import type {
  AssigneePayload,
  ChecklistPayload,
  ClaimsPayload,
  MediaConfirmResult,
  MediaDeletesPayload,
  MediaLinkPayload,
  MediaPicksPayload,
  MediaPhoto,
  MembersPayload,
  OpinionPayload,
  OutreachOverview,
  PublicSubmission,
  PublicSubmissionsPayload,
  ResendResult,
  ResultPayload,
  ReviewChainView,
  ReviewStepPayload,
  ReviewStepResult,
  SchedulePayload,
  SchemaPreviewPayload,
  ShowcaseImportResult,
  ShowcaseListPayload,
  ShowcasePatch,
  SkillsPayload,
  SubmissionAttachmentsPayload,
  TaskPublishPayload,
  WriteResult,
} from './model';

/** Native `timedRead` budget (core/api.js:179-201), same as _ops/ops-api.ts:20. */
const READ_DEADLINE_MS = 12_000;

/**
 * `AbortSignal.timeout` rejects with a TimeoutError DOMException, which the
 * shared boundary would otherwise report as an offline failure. Map it to the
 * native 408 read-timeout vocabulary; telemetry still records `timeout`
 * because lib/api inspects the signal reason before this catch runs.
 */
async function read<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const signal = options.signal ?? AbortSignal.timeout(READ_DEADLINE_MS);
  try {
    return await request<T>(path, { ...options, signal });
  } catch (error) {
    if (signal.aborted && (signal.reason as Error | undefined)?.name === 'TimeoutError') {
      throw new ApiError('数据加载超时，请重试。', { status: 408, path, code: 'read_timeout' });
    }
    throw error;
  }
}

async function write<T>(path: string, body: unknown, method = 'POST'): Promise<T> {
  return request<T>(path, { method, body });
}

/**
 * D21: native XHR resolves `ok:false` partial successes (core/api.js:970-973)
 * while `web/lib/api.ts:122-129` throws on them. Restore the payload here so
 * the page can keep rendering per-row results. Pages must never test
 * `payload.ok` — in web that payload only ever arrives through this unwrap.
 */
async function partial<T extends { ok?: boolean }>(task: () => Promise<T>): Promise<T> {
  try {
    return await task();
  } catch (error) {
    if (error instanceof ApiError) {
      const detail = error.detail as { ok?: boolean } | null;
      if (detail && detail.ok === false) return detail as T;
    }
    throw error;
  }
}

/* --------------------------------------------------------------------------
   Pure helpers (no network, no DOM)
   -------------------------------------------------------------------------- */

/** outreach.js:81-87 — RFC 5987 `filename*=UTF-8''` wins over plain filename. */
export function opinionFilename(disposition: string | null | undefined, fallback: string): string {
  const raw = String(disposition || '');
  const utf8 = raw.match(/filename\*=UTF-8''([^;]+)/i);
  if (utf8) {
    try {
      return decodeURIComponent(utf8[1]);
    } catch {
      /* fall through to the plain filename */
    }
  }
  const plain = raw.match(/filename="?([^";]+)"?/i);
  return plain ? plain[1] : fallback;
}

/**
 * outreach.js:76-78 (D1) — `chain.category` is the only authority for the
 * 推文栏目; the entry value is a fallback. Passing the *content type*
 * (文字稿件/文创设计) here makes the assignee lookup miss every time.
 */
export function resolveReviewCategory(chainCategory: unknown, incomingCategory = ''): string {
  return String(chainCategory || '').trim() || String(incomingCategory || '').trim();
}

/** outreach.js:65-67 — planning:/creative: rows predate the v3 review chain. */
export function isLegacySource(item: { id?: string } | null | undefined): boolean {
  return /^(planning|creative):/.test(String(item?.id || ''));
}

/**
 * outreach.js:34 — archives have no picture to compress, so queuing a backfill
 * for one would pull the whole archive for nothing.
 */
export function isArchiveRow(photo: Pick<MediaPhoto, 'mimeType' | 'filename'> | null | undefined): boolean {
  return fileRuleFor(photo?.mimeType ?? '', photo?.filename ?? '')?.kind === 'archive';
}

/** api.js:617 — same-origin thumbnail proxy, usable directly as an <img src>. */
export function mediaThumbUrl(id: string): string {
  return `/api/console/media/${encodeURIComponent(id)}/thumb`;
}

/** api.js:619 — same-origin raw proxy; canvas needs same-origin pixels. */
export function mediaRawUrl(id: string): string {
  return `/api/console/media/${encodeURIComponent(id)}/raw`;
}

/* --------------------------------------------------------------------------
   outreach
   -------------------------------------------------------------------------- */

export const outreachApi = {
  /**
   * `fresh` is a *client* cache flag in native (core/api.js:214-218); only the
   * notification projection turns it into `?fresh=1`. Overview does not, so the
   * flag is accepted for signature parity and deliberately not sent — same
   * ruling as `_ops/ops-api.ts:12-14`.
   */
  overview(_options: { fresh?: boolean } = {}): Promise<OutreachOverview> {
    return read<OutreachOverview>('/api/outreach/overview');
  },
  schemaPreview(): Promise<SchemaPreviewPayload> {
    return read<SchemaPreviewPayload>('/api/outreach/schema-preview');
  },
  publicSubmissions(): Promise<PublicSubmissionsPayload> {
    return read<PublicSubmissionsPayload>('/api/outreach/public-submissions');
  },
  submissionAttachments(id: string): Promise<SubmissionAttachmentsPayload> {
    return read<SubmissionAttachmentsPayload>(`/api/outreach/public-submissions/${encodeURIComponent(id)}/attachments`);
  },
  assignees(category = ''): Promise<AssigneePayload> {
    const query = category ? `?category=${encodeURIComponent(category)}` : '';
    return read<AssigneePayload>(`/api/outreach/assignees${query}`);
  },
  checklist(): Promise<ChecklistPayload> {
    return read<ChecklistPayload>('/api/outreach/checklist');
  },
  members(query: string): Promise<MembersPayload> {
    return read<MembersPayload>(`/api/outreach/members?q=${encodeURIComponent(String(query || '').trim())}`);
  },
  reviewChain(contentId: string): Promise<{ ok: boolean; chain: ReviewChainView }> {
    return read<{ ok: boolean; chain: ReviewChainView }>(`/api/outreach/reviews/${encodeURIComponent(contentId)}/chain`);
  },
  reviewStep(contentId: string, body: ReviewStepPayload): Promise<ReviewStepResult> {
    return write<ReviewStepResult>(`/api/outreach/reviews/${encodeURIComponent(contentId)}/step`, body);
  },
  /** Binary docx — must be requestBlob so CSRF/403-retry stay single-source (D4). */
  opinion(contentId: string, body: OpinionPayload): Promise<BlobPayload> {
    return requestBlob(`/api/outreach/reviews/${encodeURIComponent(contentId)}/opinion`, { method: 'POST', body });
  },
  resendOpinion(contentId: string, body: { at?: string | null }): Promise<ResendResult> {
    return write<ResendResult>(`/api/outreach/reviews/${encodeURIComponent(contentId)}/opinion/resend`, body);
  },
  schedule(contentId: string, body: SchedulePayload): Promise<WriteResult> {
    return write<WriteResult>(`/api/outreach/publications/${encodeURIComponent(contentId)}/schedule`, body);
  },
  result(contentId: string, body: ResultPayload): Promise<WriteResult> {
    return write<WriteResult>(`/api/outreach/publications/${encodeURIComponent(contentId)}/result`, body);
  },
};

/* --------------------------------------------------------------------------
   tasks / skills
   -------------------------------------------------------------------------- */

export const taskQueueApi = {
  publish(body: TaskPublishPayload): Promise<WriteResult> {
    return write<WriteResult>('/api/console/tasks', body);
  },
  claims(): Promise<ClaimsPayload> {
    return read<ClaimsPayload>('/api/console/tasks/claims');
  },
  reviewClaim(claimId: string, body: { decision: 'approve' | 'reject'; note: string }): Promise<WriteResult> {
    return write<WriteResult>(`/api/console/tasks/claims/${encodeURIComponent(claimId)}/review`, body);
  },
};

export const skillQueueApi = {
  queue(): Promise<SkillsPayload> {
    return read<SkillsPayload>('/api/console/skills');
  },
  review(skillId: string, body: { decision: 'approve'; level: number } | { decision: 'reject'; note: string }): Promise<WriteResult> {
    return write<WriteResult>(`/api/console/skills/${encodeURIComponent(skillId)}/review`, body);
  },
};

/* --------------------------------------------------------------------------
   media
   -------------------------------------------------------------------------- */

export const mediaApi = {
  picksQueue(): Promise<MediaPicksPayload> {
    return read<MediaPicksPayload>('/api/console/media/picks');
  },
  pickConfirm(ids: string[]): Promise<MediaConfirmResult> {
    return write<MediaConfirmResult>('/api/console/media/picks/confirm', { ids });
  },
  deleteQueue(): Promise<MediaDeletesPayload> {
    return read<MediaDeletesPayload>('/api/console/media/deletes');
  },
  /**
   * api.js:614 — `POST /api/console/media/:id/delete-review`.
   * CONSOLE_OUTREACH_SPEC §3.4 quotes a `DELETE /delete-queue/:id` path that
   * does not exist in api.js; §1.3's verbatim table wins.
   */
  deleteReview(photoId: string, decision: 'approve' | 'reject'): Promise<WriteResult> {
    return write<WriteResult>(`/api/console/media/${encodeURIComponent(photoId)}/delete-review`, { decision });
  },
  originalLink(photoId: string): Promise<MediaLinkPayload> {
    return read<MediaLinkPayload>(`/api/console/media/${encodeURIComponent(photoId)}/link`);
  },
  /** D9: the raw proxy goes through requestBlob, never a bare fetch. */
  raw(photoId: string): Promise<BlobPayload> {
    return requestBlob(mediaRawUrl(photoId));
  },
  /** multipart; lib/api deliberately does not set Content-Type for `form`. */
  saveThumbnail(photoId: string, blob: Blob): Promise<WriteResult> {
    const form = new FormData();
    form.append('thumbnail', blob, 'thumb.jpg');
    return request<WriteResult>(`/api/console/media/${encodeURIComponent(photoId)}/thumb`, { method: 'POST', form });
  },
  thumbUrl: mediaThumbUrl,
  rawUrl: mediaRawUrl,
};

/* --------------------------------------------------------------------------
   showcase
   -------------------------------------------------------------------------- */

/**
 * D22: `RequestOptions.onProgress` carries no percentage and `request` has no
 * timeout parameter, so the deadline is an AbortSignal derived from the shared
 * upload-limits budget — no hardcoded milliseconds in this domain.
 */
export function showcaseUploadDeadline(bytes: number): number {
  return uploadTimeoutFor(bytes);
}

export const showcaseApi = {
  items(): Promise<ShowcaseListPayload> {
    return read<ShowcaseListPayload>('/api/console/showcase/items');
  },
  extract(body: { links: string[]; category: string; withBodyImages: boolean }): Promise<ShowcaseImportResult> {
    return partial(() => write<ShowcaseImportResult>('/api/console/showcase/extract', body));
  },
  manual(body: { link: string; title: string; coverUrl: string; category: string }): Promise<WriteResult> {
    return partial(() => write<WriteResult>('/api/console/showcase/manual', body));
  },
  update(itemId: string, patch: ShowcasePatch): Promise<WriteResult> {
    return write<WriteResult>(`/api/console/showcase/items/${encodeURIComponent(itemId)}`, patch, 'PATCH');
  },
  remove(itemId: string): Promise<WriteResult> {
    return write<WriteResult>(`/api/console/showcase/items/${encodeURIComponent(itemId)}`, undefined, 'DELETE');
  },
  /**
   * api.js:944-955 — FormData field `category` (only when non-empty) plus
   * repeated `files`. No percentage progress (D22); the caller passes a signal.
   */
  batch({ category = '', files, signal }: { category?: string; files: File[]; signal?: AbortSignal }): Promise<ShowcaseImportResult> {
    const form = new FormData();
    if (category) form.append('category', category);
    for (const file of files) form.append('files', file, file.name);
    const deadline = signal ?? AbortSignal.timeout(showcaseUploadDeadline(files.reduce((total, file) => total + file.size, 0)));
    return partial(async () => {
      try {
        return await request<ShowcaseImportResult>('/api/console/showcase/batch', { method: 'POST', form, signal: deadline });
      } catch (error) {
        if (deadline.aborted && (deadline.reason as Error | undefined)?.name === 'TimeoutError') {
          throw new ApiError('上传超时，网络太慢或已断开。', { status: 0, path: '/api/console/showcase/batch', code: 'timeout' });
        }
        throw error;
      }
    });
  },
};

/** Convenience for the review drawer: the row shape both entry points share. */
export type ReviewSubject = PublicSubmission | { id: string; title: string };