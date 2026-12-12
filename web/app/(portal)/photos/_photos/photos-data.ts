'use client';

/**
 * Data boundary for 影像库 — port of photos.js:161-246 plus the publicApi.media*
 * map (public/app/core/api.js:713-737).
 *
 * Every JSON call goes through `request()` and the zip through `requestBlob()`
 * (lib/api.ts): both already mint the client trace, attach CSRF to mutating
 * verbs, retry a stale token once, clear the session on 401 and report exactly
 * one telemetry phase (`api` / `binary`) in their `finally`. Wrapping any of
 * these in `timeBrowserPhase` would double-report, so none of them is wrapped.
 * The upload helpers report `upload` themselves for the same reason.
 */
import { request, requestBlob, type BlobPayload, type ErrorLike } from '@/lib/api';
import {
  DEFAULT_CONFIG,
  DEFAULT_DELETE_RULES,
  DEFAULT_PICK_RULES,
  EMPTY_PICKS,
  type ActivityOption,
  type DeleteRules,
  type MediaConfig,
  type MediaDictionary,
  type MyPicks,
  type Photo,
  type PhotoFolder,
  type PhotosModel,
  type PickRules,
  type RenameFailure,
  type RenamedPhoto,
  type UploadTicket,
} from './photos-model';

interface ActivitiesPayload {
  activities?: ActivityOption[];
  allActivities?: ActivityOption[];
  centers?: string[];
  center?: string;
  config?: Partial<MediaConfig>;
}

interface PhotosPayload {
  photos?: Photo[];
  folders?: PhotoFolder[];
  showPicked?: boolean;
  pickRules?: Partial<PickRules>;
  deleteRules?: Partial<DeleteRules>;
  config?: Partial<MediaConfig>;
}

interface PicksPayload {
  picks?: MyPicks['picks'];
  stats?: { pending?: number; picked?: number; rejected?: number };
}

interface TicketPayload {
  ticket?: UploadTicket | null;
}

interface ConfirmPayload {
  ok?: boolean;
  duplicate?: boolean;
  photos?: Photo[];
  failed?: { filename: string; reason: string }[];
  config?: Partial<MediaConfig>;
}

interface PickRequestPayload {
  ok?: boolean;
  count?: number;
  message?: string;
}

interface RenamePayload {
  ok?: boolean;
  renamed?: RenamedPhoto[];
  failed?: RenameFailure[];
}

interface LinkPayload {
  ok?: boolean;
  id?: string;
  filename?: string;
  link?: string;
}

/** GET /api/public/media/activities — `center` filters the activity candidates. */
export async function loadActivities(center = ''): Promise<MediaDictionary> {
  const payload = await request<ActivitiesPayload>(
    `/api/public/media/activities${center ? `?center=${encodeURIComponent(center)}` : ''}`,
  );
  const config = { ...DEFAULT_CONFIG, ...(payload.config ?? {}) };
  const centers = payload.centers?.length ? payload.centers : [];
  return {
    activities: payload.activities ?? [],
    centers: config.centers?.length ? config.centers : centers,
    config,
  };
}

/** GET /api/public/media — the caller's own photos, grouped into folders. */
export async function loadPhotos(showPicked: boolean): Promise<PhotosModel> {
  const payload = await request<PhotosPayload>(`/api/public/media${showPicked ? '?showPicked=1' : ''}`);
  return {
    photos: payload.photos ?? [],
    folders: payload.folders ?? [],
    pickRules: { ...DEFAULT_PICK_RULES, ...(payload.pickRules ?? {}) },
    deleteRules: { ...DEFAULT_DELETE_RULES, ...(payload.deleteRules ?? {}) },
    config: { ...DEFAULT_CONFIG, ...(payload.config ?? {}) },
  };
}

/**
 * GET /api/public/media/picks — counts come from `stats`, with a top-level
 * recount as the fallback. A failure here never blocks the library (the table
 * may not exist yet), so this resolves to zeros instead of throwing.
 */
export async function loadMyPicks(onAuthError: (error: ErrorLike) => boolean): Promise<MyPicks> {
  try {
    const payload = await request<PicksPayload>('/api/public/media/picks');
    const picks = payload.picks ?? [];
    const count = (status: string) => picks.filter((item) => item.pickStatus === status).length;
    return {
      picks,
      pending: payload.stats?.pending ?? count('已申请待确认'),
      picked: payload.stats?.picked ?? count('已精选'),
      rejected: payload.stats?.rejected ?? count('已驳回'),
    };
  } catch (error) {
    onAuthError(error as ErrorLike);
    return EMPTY_PICKS;
  }
}

/** POST /api/public/media/upload-ticket — short-lived direct-to-Box credentials. */
export function mediaUploadTicket(body: {
  center: string;
  activity: string;
  filename: string;
  size: number;
  contentType: string;
}): Promise<TicketPayload> {
  return request<TicketPayload>('/api/public/media/upload-ticket', { method: 'POST', body });
}

/** POST /api/public/media/confirm — the server verifies the bytes and writes the row. */
export function mediaConfirm(ticketId: string): Promise<ConfirmPayload> {
  return request<ConfirmPayload>('/api/public/media/confirm', { method: 'POST', body: { ticketId } });
}

/** GET /api/public/media/:id/link — a signed download URL, opened in a new tab. */
export function mediaLink(photoId: string): Promise<LinkPayload> {
  return request<LinkPayload>(`/api/public/media/${encodeURIComponent(photoId)}/link`);
}

/** PATCH /api/public/media/:id — 留用 / 弃用. */
export function mediaKeep(photoId: string, keep: string): Promise<unknown> {
  return request<unknown>(`/api/public/media/${encodeURIComponent(photoId)}`, { method: 'PATCH', body: { keep } });
}

/** POST /api/public/media/batch-rename — sequential 「活动_001」 numbering. */
export function mediaBatchRename(ids: string[]): Promise<RenamePayload> {
  return request<RenamePayload>('/api/public/media/batch-rename', { method: 'POST', body: { ids } });
}

/** POST /api/public/media/picks — 3-5 photos per batch, copied into the pick library. */
export function mediaPickRequest(ids: string[]): Promise<PickRequestPayload> {
  return request<PickRequestPayload>('/api/public/media/picks', { method: 'POST', body: { ids } });
}

/** POST /api/public/media/:id/delete-request — a reason, then administrator review. */
export function mediaDeleteRequest(photoId: string, reason: string): Promise<unknown> {
  return request<unknown>(`/api/public/media/${encodeURIComponent(photoId)}/delete-request`, {
    method: 'POST',
    body: { reason },
  });
}

/** POST /api/public/media/download-zip — server-side packing, one blob back. */
export function mediaDownloadZip(ids: string[]): Promise<BlobPayload> {
  return requestBlob('/api/public/media/download-zip', { method: 'POST', body: { ids } });
}

/** 只拉几十 KB 的预览图；老照片没有缩略图时会 404，卡片露出占位图标。 */
export function mediaThumbUrl(photoId: string): string {
  return `/api/public/media/${encodeURIComponent(photoId)}/thumb`;
}

export function mediaPreviewUrl(photoId: string): string {
  return `/api/public/media/${encodeURIComponent(photoId)}/preview`;
}