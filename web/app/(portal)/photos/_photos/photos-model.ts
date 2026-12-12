/**
 * 影像库 model — port of public/app/portal/pages/photos.js:34-80.
 *
 * Pure types, constants and predicates: no DOM, no network. File classification
 * is shared with the server through `@njuredcross/shared/upload-limits`, so a
 * phone that reports an empty MIME still lands on the extension rule.
 */
import { fileRuleFor } from '@njuredcross/shared/upload-limits';
import { isMetadataOnlyFailure } from '@njuredcross/shared/upload-retry';

export const MAX_BATCH = 12;
/** 一张一个请求：直传大图也不占服务器体量限制，失败只重试那一张。 */
export const UPLOAD_CONCURRENCY = 3;
export const IMAGE_MAX = fileRuleFor('image/jpeg')?.maxSize ?? 0;
export const ARCHIVE_MAX = fileRuleFor('application/zip')?.maxSize ?? 0;

const MEDIA_KINDS = new Set(['image', 'archive']);

export type MediaKind = 'image' | 'archive' | '';

export interface FileLike {
  type?: string;
  name?: string;
}

export function mediaKind(file: FileLike | null | undefined): MediaKind {
  const rule = fileRuleFor(file?.type ?? '', file?.name);
  return rule && MEDIA_KINDS.has(rule.kind) ? (rule.kind as MediaKind) : '';
}

export function isArchiveFile(file: FileLike | null | undefined): boolean {
  return mediaKind(file) === 'archive';
}

/** 已落表的行：没有 file 对象，只能看 MIME 与扩展名。 */
export function isArchivePhoto(photo: { mimeType?: string; filename?: string } | null | undefined): boolean {
  return fileRuleFor(photo?.mimeType ?? '', photo?.filename)?.kind === 'archive';
}

export interface Photo {
  id: string;
  center: string;
  activity: string;
  photographer: string;
  filename: string;
  mimeType: string;
  size: number;
  keepStatus: string;
  pickStatus: string;
  deleteStatus: string;
  /** mediaPortalView (store.js:851) emits `uploadedAt || null`; older rows have none. */
  uploadedAt: string | null;
}

export interface PhotoFolder {
  key: string;
  center: string;
  activity: string;
  photographer: string;
  folderName: string;
  department: string;
  count: number;
  keepCount: number;
  totalSize: number;
  latestAt: string;
  photos: Photo[];
}

export interface MediaConfig {
  storageConfigured: boolean;
  provider?: string;
  maxPhotosPerBatch: number;
  centers: string[];
  acceptedHint: string;
  maxImageBytes?: number;
  maxArchiveBytes?: number;
  directUpload?: boolean;
}

export interface PickRules {
  min: number;
  max: number;
  statuses: Record<string, string>;
}

export interface DeleteRules {
  statuses: Record<string, string>;
  requiresReview: boolean;
}

export interface ActivityOption {
  name: string;
  status?: string;
  center?: string;
}

export interface MediaDictionary {
  activities: ActivityOption[];
  centers: string[];
  config: MediaConfig;
}

export interface PhotosModel {
  photos: Photo[];
  folders: PhotoFolder[];
  pickRules: PickRules;
  deleteRules: DeleteRules;
  config: MediaConfig;
}

export interface PickEntry extends Photo {
  pickStatus: string;
}

export interface MyPicks {
  pending: number;
  picked: number;
  rejected: number;
  picks: PickEntry[];
}

export interface UploadTicket {
  id: string;
  photoId: string;
  uploadUrl: string;
  thumbUploadUrl?: string;
  dir: string;
  thumbDir?: string;
  filename?: string;
  expiresAt?: string;
}

export interface RenamedPhoto {
  id: string;
  oldName: string;
  newName: string;
}

export interface RenameFailure {
  id?: string;
  filename: string;
  reason: string;
}

export const DEFAULT_PICK_RULES: PickRules = {
  min: 3,
  max: 5,
  statuses: { none: '未申请', pending: '已申请待确认', picked: '已精选', rejected: '已驳回' },
};

export const DEFAULT_DELETE_RULES: DeleteRules = {
  statuses: { none: '未申请', pending: '待审核', approved: '已通过', rejected: '已驳回' },
  requiresReview: true,
};

export const DEFAULT_CONFIG: MediaConfig = {
  storageConfigured: false,
  maxPhotosPerBatch: MAX_BATCH,
  centers: [],
  acceptedHint: '图片（单张 ≤100MB）或压缩包（单个 ≤500MB）',
};

export const EMPTY_LIBRARY: PhotosModel = {
  photos: [],
  folders: [],
  pickRules: DEFAULT_PICK_RULES,
  deleteRules: DEFAULT_DELETE_RULES,
  config: DEFAULT_CONFIG,
};

export const EMPTY_DICTIONARY: MediaDictionary = { activities: [], centers: [], config: DEFAULT_CONFIG };

export const EMPTY_PICKS: MyPicks = { pending: 0, picked: 0, rejected: 0, picks: [] };

/** 文件夹 key 的分隔符与服务端一致（store.js 用 \u0001 拼 center/activity）。 */
export function folderKey(center: string, activity: string): string {
  return [center, activity].join('\u0001');
}

/** 草稿到已结束都能上传；除「已结束」外标出状态，免得运营以为选错了活动。 */
export function activityLabel(item: ActivityOption): string {
  const suffix = item.center ? '' : '（未归类）';
  const status = item.status && item.status !== '已结束' ? `（${item.status}）` : '';
  return `${item.name}${status}${suffix}`;
}

/** The shape the retry predicates and the reason translator actually read. */
export interface UploadErrorLike {
  status?: number;
  code?: string;
  message?: string;
  detail?: { failed?: readonly { code?: string }[] };
}

/** 把网关层的 413/504 翻成人话（它们返回 HTML，前端只能拿到状态码）。 */
export function uploadFailureReason(error: unknown): string {
  const failure = error as UploadErrorLike | null;
  const status = Number(failure?.status) || 0;
  const code = String(failure?.code || '');
  // 字节已经落在云盘、只是没写进相册表：重传没有意义。
  if (isMetadataOnlyFailure(failure)) return '照片已存入云盘，但相册记录没写进去；这张不用重传，请联系管理员补录';
  if (code === 'media_upload_incomplete') return '云盘里还没收到这张，可重试一次';
  if (code === 'media_upload_size_mismatch') return '云盘收到的文件大小不一致，可重试一次';
  if (code === 'media_ticket_expired') return '上传凭据过期，重试即可（会重新发票据）';
  // 超时与断连在浏览器里都是 status 0，靠 code 区分：超时说明「网太慢」，不是「没网」。
  if (code === 'timeout') return '上传超时，网络太慢（可重试这张）';
  if (status === 413) return '这个文件太大，被网关拒绝（图片上限 100MB、压缩包上限 500MB）';
  if (status === 504) return '服务器处理超时，可稍后单独重试这张';
  if (status === 503) return '数据表或云盘一时无响应，稍后重试这张';
  if (status === 500) return '服务端处理失败，可重试这张';
  if (status === 429) return '上传太频繁，等一会儿再试';
  if (status === 0) return typeof navigator !== 'undefined' && navigator.onLine === false ? '手机已离线' : '网络中断';
  return failure?.message || '上传失败';
}

/** `filename*=UTF-8''…` 优先；头部异常时保留可读兜底名（原生同款 try/catch）。 */
export function filenameFromDisposition(disposition: string | null | undefined, fallback: string): string {
  const raw = String(disposition || '');
  const utf8 = /filename\*=UTF-8''([^;]+)/i.exec(raw);
  if (utf8) {
    try {
      return decodeURIComponent(utf8[1]);
    } catch {
      /* Keep the readable fallback for a malformed header. */
    }
  }
  const plain = /filename="?([^";]+)"?/i.exec(raw);
  return plain ? plain[1] : fallback;
}

/**
 * 把 blob 存成下载（规避 CSP：不能用 form 提交或 data: 大文件）。
 * blob 一律来自 `requestBlob`，所以 CSRF / 401 / `binary` 遥测保持单源。
 */
export function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename || 'download';
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}