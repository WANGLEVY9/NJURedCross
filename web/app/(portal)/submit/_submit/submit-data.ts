/**
 * Data boundary for 内容投稿 — every read/write goes through `request`, and the
 * pure derivations (archive target, activity cascade, draft) stay testable.
 *
 * Source: public/app/portal/pages/submit.js. Endpoint paths are verbatim from
 * public/app/core/api.js:679-715.
 */
import { ApiError, request } from '@/lib/api';
import {
  ACTIVITY_PLACEHOLDER,
  ACTIVITY_PLACEHOLDER_EMPTY,
  ACTIVITY_PLACEHOLDER_NO_CENTER,
  ARCHIVE_REQUIRED_FALLBACK,
  ARTICLE_CATEGORY_FALLBACK,
  DEFAULT_ARCHIVE_FALLBACK,
  DRAFT_KEY,
  MAX_FILES,
  type SubmitKind,
} from './submit-copy';

/* ---- shapes -------------------------------------------------------------- */

export interface AttachmentRecord {
  id: string;
  filename: string;
  mimeType: string;
  size: number;
  status: string;
  uploadedAt?: string | null;
}

/** The `config` announcement of /api/public/attachments (lib/attachment/api.js:177). */
export interface AttachmentConfig {
  storageConfigured: boolean;
  maxFilesPerSubmission: number;
  maxUnboundPerAccount: number;
  acceptedHint: string;
  directUpload?: boolean;
  directUploadThreshold?: number;
  archiveRequiredCategories?: string[];
  defaultArchive?: { center?: string; activity?: string };
  designWorkgroupDir?: string;
}

/** submit.js:82 — the conservative first paint, before `mine` answers. */
export const INITIAL_ATTACHMENT_CONFIG: AttachmentConfig = {
  storageConfigured: false,
  maxFilesPerSubmission: MAX_FILES,
  maxUnboundPerAccount: 12,
  acceptedHint: '',
};

export interface UploadTicket {
  id: string;
  uploadUrl: string;
  dir: string;
}

export interface ActivityCatalogItem {
  name: string;
  center: string;
  status: string;
}

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SubmissionReceipt {
  id: string;
  title: string;
  status: string;
  attachmentCount?: number;
  submittedAt?: string;
}

export interface SubmissionResult {
  submission: SubmissionReceipt;
  message: string;
}

export interface SlotRequest {
  filename: string;
  mimeType: string;
  size: number;
  track: SubmitKind;
  center: string;
  activity: string;
  articleCategory?: string;
}

/* ---- reads --------------------------------------------------------------- */

export async function loadWritingTypes(): Promise<string[]> {
  const payload = await request<{ articleCategories?: string[] }>('/api/public/writing-types');
  const list = payload?.articleCategories;
  return Array.isArray(list) && list.length ? list : [...ARTICLE_CATEGORY_FALLBACK];
}

export async function loadActivityCatalog(): Promise<ActivityCatalogItem[]> {
  const payload = await request<{ allActivities?: unknown[]; activities?: unknown[] }>('/api/public/media/activities');
  const list = payload?.allActivities?.length ? payload.allActivities : (payload?.activities ?? []);
  return (list as Record<string, unknown>[])
    .map((item) => ({
      name: String(item?.name ?? '').trim(),
      center: String(item?.center ?? '').trim(),
      status: String(item?.status ?? '').trim(),
    }))
    .filter((item) => item.name);
}

export async function loadBoundPenName(): Promise<string> {
  const payload = await request<{ penName?: string }>('/api/portal/pen-name');
  return payload?.penName || '';
}

export async function loadMine(): Promise<{ attachments: AttachmentRecord[]; config: AttachmentConfig }> {
  const payload = await request<{ attachments?: AttachmentRecord[]; config?: Partial<AttachmentConfig> }>(
    '/api/public/attachments/mine',
  );
  return {
    attachments: payload?.attachments ?? [],
    config: { ...INITIAL_ATTACHMENT_CONFIG, ...payload?.config },
  };
}

/* ---- writes -------------------------------------------------------------- */

/**
 * First write binds the pen name to the account; a repeat is a 409 that still
 * carries the bound value (submit.js:866-871). `detail` is web's name for the
 * native `payload` field.
 */
export async function bindPenName(penName: string): Promise<string> {
  try {
    const payload = await request<{ penName?: string }>('/api/portal/pen-name', { method: 'POST', body: { penName } });
    return payload?.penName || '';
  } catch (error) {
    if (error instanceof ApiError && error.status === 409) {
      const detail = error.detail as { penName?: string } | null;
      if (detail?.penName) return detail.penName;
    }
    throw error;
  }
}

export function requestSlot(body: SlotRequest): Promise<{ attachment: AttachmentRecord; config?: AttachmentConfig }> {
  return request('/api/public/attachments', { method: 'POST', body });
}

export function requestTicket(attachmentId: string, file: File): Promise<{ ticket?: UploadTicket }> {
  return request(`/api/public/attachments/${encodeURIComponent(attachmentId)}/upload-ticket`, {
    method: 'POST',
    body: { filename: file.name, mimeType: file.type, size: file.size },
  });
}

export function confirmTicket(attachmentId: string, ticketId: string): Promise<{ attachment: AttachmentRecord }> {
  return request(`/api/public/attachments/${encodeURIComponent(attachmentId)}/confirm`, {
    method: 'POST',
    body: { ticketId },
  });
}

export function deleteAttachment(attachmentId: string): Promise<unknown> {
  return request(`/api/public/attachments/${encodeURIComponent(attachmentId)}`, { method: 'DELETE' });
}

export function submitArticle(body: Record<string, unknown>): Promise<SubmissionResult> {
  return request('/api/public/submissions/article', { method: 'POST', body });
}

export function submitDesign(body: Record<string, unknown>): Promise<SubmissionResult> {
  return request('/api/public/submissions/design', { method: 'POST', body });
}

/* ---- draft (submit.js:60-71, :344-358) ----------------------------------- */

export interface SubmitDraft {
  kind?: string;
  title?: string;
  content?: string;
  designTitle?: string;
  designCategory?: string;
  designContent?: string;
  penName?: string;
  articleCategory?: string;
  center?: string;
  activity?: string;
  savedAt?: number;
}

export function loadDraft(): SubmitDraft | null {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const draft = JSON.parse(raw) as SubmitDraft;
    return draft && typeof draft === 'object' ? draft : null;
  } catch {
    return null;
  }
}

/**
 * The persisted field set is native's, verbatim — `articleCategory` is restored
 * (:215, :254) but never written (:347-357). Kept as-is: the server dictionary
 * decides the column, and widening the draft would change what a returning
 * visitor finds preselected.
 */
export function saveDraft(fields: Omit<SubmitDraft, 'savedAt'>): void {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ ...fields, savedAt: Date.now() }));
  } catch {
    /* storage full or blocked: drafts are best-effort */
  }
}

export function clearDraft(): void {
  try {
    localStorage.removeItem(DRAFT_KEY);
  } catch {
    /* best-effort */
  }
}

/* ---- pure derivations ---------------------------------------------------- */

export interface ArchiveRules {
  list: readonly string[];
  target: { center: string; activity: string };
}

/** submit.js:155-163 — server dictionary wins, the constants are first paint only. */
export function archiveRules(config: AttachmentConfig): ArchiveRules {
  const list =
    Array.isArray(config.archiveRequiredCategories) && config.archiveRequiredCategories.length
      ? config.archiveRequiredCategories
      : ARCHIVE_REQUIRED_FALLBACK;
  const target = config.defaultArchive?.center
    ? { center: config.defaultArchive.center, activity: config.defaultArchive.activity ?? '' }
    : { ...DEFAULT_ARCHIVE_FALLBACK };
  return { list, target };
}

export function archiveRequired(config: AttachmentConfig, articleCategory: string): boolean {
  return archiveRules(config).list.includes(articleCategory);
}

export interface ArchiveTarget {
  center: string;
  activity: string;
  fixed: boolean;
}

/** submit.js:168-173 — hand-picked for the two activity columns, fixed otherwise. */
export function archiveTarget(config: AttachmentConfig, articleCategory: string, center: string, activity: string): ArchiveTarget {
  if (archiveRequired(config, articleCategory)) return { center, activity, fixed: false };
  return { ...archiveRules(config).target, fixed: true };
}

export interface ActivityChoice {
  options: SelectOption[];
  disabled: boolean;
}

/**
 * submit.js:263-291 — a pure dropdown, never free text. Every stage except
 * 已结束 is labelled so an operator can see a warm-up or live activity is
 * submittable too.
 */
export function activityChoice(catalog: readonly ActivityCatalogItem[], center: string): ActivityChoice {
  if (!center) {
    return { options: [{ value: '', label: ACTIVITY_PLACEHOLDER_NO_CENTER, disabled: true }], disabled: true };
  }
  const byName = new Map<string, string>();
  for (const item of catalog) {
    if (item.center && item.center !== center) continue;
    if (!item.name || byName.has(item.name)) continue;
    byName.set(item.name, item.status || '');
  }
  const names = [...byName.keys()];
  const options: SelectOption[] = [
    { value: '', label: names.length ? ACTIVITY_PLACEHOLDER : ACTIVITY_PLACEHOLDER_EMPTY, disabled: true },
    ...names.map((name) => {
      const status = byName.get(name);
      return { value: name, label: status && status !== '已结束' ? `${name}（${status}）` : name };
    }),
  ];
  return { options, disabled: !names.length };
}

/** submit.js:415-417 — pending slots count against the cap, failed ones do not. */
export function isLiveStatus(status: string): boolean {
  return status === 'uploading' || status === 'uploaded' || status === 'pending';
}