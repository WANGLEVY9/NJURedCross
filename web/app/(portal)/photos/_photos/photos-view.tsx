'use client';

/**
 * 活动影像库 (`/photos`) — port of public/app/portal/pages/photos.js (866 lines).
 *
 * Guard shape: main.js:165 registers the route as a bare `portalPage` with no
 * `guard`, and photos.js:850 renders `loginRequiredPanel` inside the page when the
 * visitor is anonymous. So this is the soft gate (`PortalLoginPanel`), never
 * `PortalGate`: signed out still gets a 200 and the whole page head. The library
 * is the caller's own (`GET /api/public/media`), so it only loads once the session
 * reports an account — there is no public gallery to show, exactly as native.
 *
 * URL: native keeps center / activity / open folder / 显示已精选 / selection in
 * memory only. photos-query.ts adds the addressable layer the migration requires
 * (reload, shared link and Back restore the same folder and selection); with no
 * parameters the behaviour is identical to native. Writes are replaceState, so
 * the router's history entry is never duplicated.
 *
 * Telemetry: `paint` for the first frame, `render` is not used (there is no
 * expensive derivation), `image` belongs to photo-preview.tsx, `upload`/`api`/
 * `binary` to the frozen transport. Nothing here wraps a request in
 * timeBrowserPhase and nothing adds a deadline to a read.
 */
import { Letterhead } from '@/components/portal/service-letterhead';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { ErrorState } from '@/components/ui/error-state';
import { SkeletonRows } from '@/components/ui/skeleton';
import { useAsyncRegion } from '@/components/ui/async-region';
import { confirmAction, requestText, type OverlayController } from '@/components/ui/overlay';
import { ShellLink } from '@/components/shell/shell-link';
import { shellIcon } from '@/components/shell/icons';
import { PortalLoginPanel, useAuthRedirect, usePortalSession } from '@/components/portal/session-gate';
import { ApiError, type ErrorLike } from '@/lib/api';
import { observePageResources, timeBrowserPhase } from '@/lib/telemetry';
import { UPLOAD_AUTO_RETRIES } from '@njuredcross/shared/upload-retry';
import { PhotoCard } from './photo-card';
import { openPhotoPreview } from './photo-preview';
import { PhotosFeedback, errorFeedback, useFeedback } from './photos-feedback';
import { UploadControls } from './upload-controls';
import { runUploadBatch, type UploadBatchResult, type UploadPaint } from './upload-engine';
import {
  loadActivities,
  loadMyPicks,
  loadPhotos,
  mediaBatchRename,
  mediaDeleteRequest,
  mediaDownloadZip,
  mediaKeep,
  mediaLink,
  mediaPickRequest,
} from './photos-data';
import {
  ARCHIVE_MAX,
  DEFAULT_CONFIG,
  DEFAULT_PICK_RULES,
  EMPTY_LIBRARY,
  EMPTY_PICKS,
  IMAGE_MAX,
  MAX_BATCH,
  filenameFromDisposition,
  folderKey,
  isArchivePhoto,
  mediaKind,
  saveBlob,
  type ActivityOption,
  type MyPicks,
  type Photo,
  type PhotoFolder,
  type PhotosModel,
} from './photos-model';
import { readPhotosQuery, writePhotosQuery, type PhotosQuery } from './photos-query';

const ChevronLeftIcon = shellIcon('chevronLeft');
const ChevronRightIcon = shellIcon('chevronRight');
const CameraIcon = shellIcon('camera');
const BoxIcon = shellIcon('box');
const StarIcon = shellIcon('star');
const ClockIcon = shellIcon('clock');
const InfoIcon = shellIcon('info');
const DownloadIcon = shellIcon('download');
const CloseIcon = shellIcon('close');
const EyeIcon = shellIcon('eye');
const EyeOffIcon = shellIcon('eyeOff');
const EditIcon = shellIcon('edit');

const BACK_HREF = '/outreach';
const BACK_LABEL = '返回宣传广场';
const HEAD_LABEL = '宣传广场 · 影像库';
const HEAD_BADGE = '云盘归档';
const HEAD_TITLE = '活动影像库';
const HEAD_PROSE = '按活动上传照片，或打开已有文件夹，查看、整理和下载影像。';
const HEAD_PATH_NOTE = '先选归档中心，再选活动名称，即可上传照片或压缩包。文件按「部门 / 活动名 / 活动名-照片」归档到 NJU Box。';
const HEAD_ARCHIVE_NOTE = '压缩包（ZIP/7Z/RAR/TAR/GZ，单个 ≤500MB）整包归档、点一下即可下载，不参与精选。';
const HEAD_PICK_NOTE = '勾选 3-5 张照片可提交「精选申请」（确认后复制一份进精选库，主库原件保留）；删除需先「申请删除」并等管理员审核。';
const LOGIN_WHAT = '影像库';
const LOGIN_HINT = '照片归档到你的账号下，换设备也能找回。';
const LOADING_LABEL = '正在加载照片列表…';
const LIBRARY_ERROR_TITLE = '照片列表加载失败';
const EMPTY_HINT_PICKED =
  '还没有上传过文件。先选归档中心、再选活动名称，把现场照片或整批素材压缩包拖进上传区即可——文件会按「<部门>/<活动名>/<活动名>-照片/」在云盘分文件夹归档。';
const EMPTY_HINT_HIDDEN =
  '还没有上传过文件（或照片都已被精选确认）——若想看精选后的照片，点右上角「显示已精选」。上传：先选归档中心、再选活动名称，把现场照片或压缩包拖进上传区即可。';
const ERROR_BODY_FALLBACK = '请稍后重试。';

/** photos.js:816-824 — 精选进度（我提交过的申请汇总）；全零时整条不显示。 */
function PickSummary({ picks }: { picks: MyPicks }) {
  const { pending, picked, rejected } = picks;
  if (!pending && !picked && !rejected) return null;
  return (
    <span className="row-3 row-wrap">
      <span className="t-caption t-faint">我的精选申请：</span>
      {pending ? (
        <Badge tone="info" icon={ClockIcon}>{`待确认 ${pending}`}</Badge>
      ) : null}
      {picked ? (
        <Badge tone="accent" icon={StarIcon}>{`已入选 ${picked}`}</Badge>
      ) : null}
      {rejected ? (
        <Badge tone="neutral" icon={InfoIcon}>{`被驳回 ${rejected}`}</Badge>
      ) : null}
    </span>
  );
}

/**
 * photos.js:677-703 — 勾选计数 + 精选申请 + 批量下载 + 显示已精选开关。
 * The count pill is native's `chip chip--static`, i.e. NOT a control: the frozen
 * `Chip` is a button with aria-pressed, so the static pill is a span styled here.
 */
function BatchBar({
  count,
  min,
  max,
  showPicked,
  onPick,
  onDownload,
  onClear,
  onTogglePicked,
}: {
  count: number;
  min: number;
  max: number;
  showPicked: boolean;
  onPick: () => Promise<void>;
  onDownload: () => Promise<void>;
  onClear: () => void;
  onTogglePicked: () => void;
}) {
  const pickReady = count >= min && count <= max;
  const pickHint =
    count === 0
      ? `勾选 ${min}-${max} 张后提交精选申请`
      : pickReady
        ? `已选 ${count} 张 · 可提交精选`
        : `已选 ${count} 张 · 精选需 ${min}-${max} 张`;
  return (
    <div className="row-3 row-wrap photos-batchbar">
      <span className="photos-chip">{`已选 ${count} 张`}</span>
      <Button variant={pickReady ? 'primary' : 'secondary'} icon={StarIcon} onClick={onPick}>
        {`提交精选申请（${min}-${max} 张）`}
      </Button>
      <Button variant="secondary" icon={DownloadIcon} onClick={onDownload}>
        批量下载（zip）
      </Button>
      {count ? (
        <Button variant="ghost" icon={CloseIcon} onClick={onClear}>
          清空选择
        </Button>
      ) : null}
      <span className="spacer" />
      <Button variant="ghost" icon={showPicked ? EyeOffIcon : EyeIcon} onClick={onTogglePicked}>
        {showPicked ? '隐藏已精选' : '显示已精选'}
      </Button>
      <span className="t-caption t-faint">{pickHint}</span>
    </div>
  );
}

export function PhotosView() {
  const pathname = usePathname();
  const route = pathname || '/photos';
  const searchParams = useSearchParams();
  const urlKey = searchParams.toString();
  const { session, authenticated, ready } = usePortalSession();
  const redirectIfAuthError = useAuthRedirect();
  const { items, push, dismiss } = useFeedback();

  // useAuthRedirect returns a fresh closure every render (it closes over the login
  // href). The load effects below must not re-run on every render, so the redirect
  // is mirrored into a ref and exposed as one stable callback.
  const authRef = useRef(redirectIfAuthError);
  useEffect(() => {
    authRef.current = redirectIfAuthError;
  }, [redirectIfAuthError]);
  const onAuthError = useCallback((error: ErrorLike) => authRef.current(error), []);

  /* ---- URL-addressable view state (photos-query.ts) ------------------------ */

  const [query, setQuery] = useState<PhotosQuery>(() => readPhotosQuery(urlKey));
  const [lastUrlKey, setLastUrlKey] = useState(urlKey);
  // Back/forward and any external navigation re-read the address, as events-view does.
  if (lastUrlKey !== urlKey) {
    setLastUrlKey(urlKey);
    setQuery(readPhotosQuery(urlKey));
  }
  const queryRef = useRef(query);
  useEffect(() => {
    queryRef.current = query;
  }, [query]);
  /** One mutation path: state + replaceState, merged over the latest committed query. */
  const patch = useCallback((changes: Partial<PhotosQuery>) => {
    const next = { ...queryRef.current, ...changes };
    queryRef.current = next;
    setQuery(next);
    writePhotosQuery(next);
  }, []);

  const selectedIds = useMemo(() => new Set(query.selected), [query.selected]);
  const picked = query.picked;

  /* ---- dictionary state: photos.js:161-201 --------------------------------- */

  const [centers, setCenters] = useState<string[]>([]);
  const [activities, setActivities] = useState<ActivityOption[]>([]);
  const [activityCenter, setActivityCenter] = useState('');
  const center = query.center;

  /* ---- library: photos.js:203-258 ----------------------------------------- */

  const loadLibrary = useCallback(() => loadPhotos(picked), [picked]);
  const library = useAsyncRegion<PhotosModel>({ load: loadLibrary, lazy: true });
  const reloadLibrary = library.reload;
  const libraryData = library.data;
  const photos = libraryData?.photos ?? EMPTY_LIBRARY.photos;
  const folders = libraryData?.folders ?? EMPTY_LIBRARY.folders;
  const pickRules = libraryData?.pickRules ?? DEFAULT_PICK_RULES;
  const config = libraryData?.config ?? DEFAULT_CONFIG;

  const [myPicks, setMyPicks] = useState<MyPicks>(EMPTY_PICKS);

  /** refresh(): picks start unawaited, the library is awaited, then picks settle. */
  const refresh = useCallback(async () => {
    const picks = loadMyPicks(onAuthError).then(setMyPicks);
    await reloadLibrary();
    await picks;
  }, [onAuthError, reloadLibrary]);

  // Mount, sign-in elsewhere and the 显示已精选 toggle all re-run the same pair.
  useEffect(() => {
    if (!authenticated) return;
    void reloadLibrary();
    void loadMyPicks(onAuthError).then(setMyPicks);
  }, [authenticated, picked, reloadLibrary, onAuthError]);

  // photos.js:212 — the library payload also carries the center list.
  useEffect(() => {
    if (libraryData?.config.centers?.length) setCenters(libraryData.config.centers);
  }, [libraryData]);

  // photos.js:213-217 — prune dead selections; a folder that vanished closes.
  useEffect(() => {
    if (!libraryData) return;
    const alive = new Set(libraryData.photos.map((photo) => photo.id));
    const selected = query.selected.filter((id) => alive.has(id));
    const folder = query.folder && libraryData.folders.some((item) => item.key === query.folder) ? query.folder : '';
    if (selected.length !== query.selected.length || folder !== query.folder) patch({ selected, folder });
  }, [libraryData, query, patch]);

  /* ---- dictionary load: photos.js:161-201 ---------------------------------- */

  useEffect(() => {
    if (!authenticated) return;
    let alive = true;
    void loadActivities(center)
      .then((dictionary) => {
        if (!alive) return;
        setActivities(dictionary.activities);
        setActivityCenter(center);
        // photos.js:166 keeps the previous list when the payload carries none.
        if (dictionary.centers.length) setCenters(dictionary.centers);
      })
      .catch((error) => {
        if (!alive) return;
        // reportError (toast.js:141): an abort is silent, status 0 reads as offline.
        push(errorFeedback(error, '中心/活动名单加载失败'));
      });
    return () => {
      alive = false;
    };
  }, [authenticated, center, push]);

  // A rebuilt native <select> drops a value that is no longer an option; only
  // judge once the candidates for THIS center have arrived.
  useEffect(() => {
    if (!query.activity || !activities.length || activityCenter !== query.center) return;
    if (activities.some((item) => item.name === query.activity)) return;
    patch({ activity: '' });
  }, [activities, activityCenter, query, patch]);

  const onCenterChange = useCallback(
    (value: string) => {
      // photos.js:855 — center change refilters the activity candidates; the old
      // activity belongs to another center, so it clears (native's select resets).
      patch({ center: value, activity: '' });
    },
    [patch],
  );
  const onActivityChange = useCallback((value: string) => patch({ activity: value }), [patch]);

  /* ---- upload: photos.js:260-415 ------------------------------------------ */

  const realName = session.user?.realName;
  const photographer = typeof realName === 'string' ? realName : '';
  const [upload, setUpload] = useState<UploadPaint | null>(null);
  const uploadingRef = useRef(false);
  const uploadRef = useRef<(files: File[]) => Promise<void>>(async () => {});

  const uploadFiles = useCallback(
    async (incoming: File[]) => {
      const target = queryRef.current;
      const uploadCenter = target.center;
      const uploadActivity = target.activity.trim();
      // 名单按接口返回渲染；写死具体中心会指引用户去选一个不存在的选项。
      if (!uploadCenter) {
        const names = centers.join('/');
        push({
          tone: 'warning',
          title: '先选择归档中心',
          message: `请选择照片归入哪个中心${names ? `（${names}）` : ''}。`,
        });
        return;
      }
      if (!uploadActivity) {
        push({ tone: 'warning', title: '先选择活动名称', message: '请从该中心的活动下拉中选择一个已登记活动。' });
        return;
      }
      if (!photographer) {
        push({ tone: 'warning', title: '账号缺少实名', message: '上传照片需绑定摄影师实名，请先联系管理员补全账号实名。' });
        return;
      }
      if (!config.storageConfigured) {
        push({ tone: 'warning', title: '照片直传暂未开放', message: '云盘存储尚未配置，请稍后再试或联系管理员。' });
        return;
      }
      if (uploadingRef.current) return;
      const files: File[] = [];
      for (const file of incoming) {
        const kind = mediaKind(file);
        if (!kind) {
          push({ tone: 'warning', title: '已跳过一个文件', message: `${file.name}：影像库只收图片或压缩包（ZIP/7Z/RAR/TAR/GZ）。` });
          continue;
        }
        const limit = kind === 'archive' ? ARCHIVE_MAX : IMAGE_MAX;
        if (file.size > limit) {
          push({
            tone: 'warning',
            title: '已跳过一个文件',
            message: `${file.name}：超过 ${kind === 'archive' ? '压缩包 500MB' : '单张图片 100MB'} 上限。`,
          });
          continue;
        }
        files.push(file);
      }
      if (!files.length) return;
      if (files.length > MAX_BATCH) {
        push({ tone: 'warning', title: `一次最多上传 ${MAX_BATCH} 项`, message: '超出部分请分批上传。' });
        files.length = MAX_BATCH;
      }
      uploadingRef.current = true;
      setUpload({ progress: 0, phase: 'upload', done: 0, total: files.length, retrying: 0, center: uploadCenter, activity: uploadActivity });
      let result: UploadBatchResult;
      try {
        result = await runUploadBatch({ files, center: uploadCenter, activity: uploadActivity, onPaint: setUpload, onAuthError });
      } catch (error) {
        // The engine only rethrows after onAuthError already left for the sign-in
        // screen; every per-file failure comes back in `failed` instead.
        if (!onAuthError(error as ErrorLike)) push(errorFeedback(error, '上传未完成'));
        return;
      } finally {
        uploadingRef.current = false;
        setUpload(null);
      }
      const { created, failed } = result;
      if (created.length) {
        const archives = created.filter(isArchivePhoto).length;
        const photoCount = created.length - archives;
        const parts = [photoCount ? `${photoCount} 张照片` : '', archives ? `${archives} 个压缩包` : ''].filter(Boolean).join(' + ');
        push({
          tone: 'success',
          title: `已上传 ${parts}`,
          message: `已归档到「${uploadActivity}-${uploadCenter}/${uploadActivity}-照片」文件夹。`,
        });
        // 上传后直接展开对应文件夹。
        patch({ folder: folderKey(uploadCenter, uploadActivity) });
        await refresh();
      }
      if (failed.length) {
        const detail = failed
          .slice(0, 3)
          .map((item) => `${item.filename}：${item.reason}`)
          .join('；');
        // 保留 File 引用：失败项要能「一键重试」，否则用户得回相册重新挑那几张。
        const retryFiles = failed.flatMap((item) => (item.file ? [item.file] : []));
        const autoTried = failed.every((item) => item.autoRetried);
        push({
          tone: 'warning',
          title: `还有 ${failed.length} 项未上传`,
          message: `${detail}${failed.length > 3 ? ' 等' : ''}。${autoTried ? `已自动重试 ${UPLOAD_AUTO_RETRIES} 次仍未成功，` : ''}已成功的文件不会重传。`,
          // 失败原因看完再决定，别让提示自己消失。
          duration: null,
          action: retryFiles.length
            ? { label: `重试这 ${retryFiles.length} 项`, onClick: () => void uploadRef.current(retryFiles) }
            : null,
        });
      }
    },
    [centers, photographer, config, push, onAuthError, patch, refresh],
  );

  useEffect(() => {
    uploadRef.current = uploadFiles;
  }, [uploadFiles]);

  /* ---- per-photo actions: photos.js:506-646, :826-834 ---------------------- */

  const previewRef = useRef<OverlayController | null>(null);
  // dispose (photos.js:864) closes the preview with the page.
  useEffect(
    () => () => {
      void previewRef.current?.close();
      previewRef.current = null;
    },
    [],
  );

  const downloadPhoto = useCallback(
    async (photo: Photo) => {
      try {
        const payload = await mediaLink(photo.id);
        // A missing link must not open a blank tab; native would window.open(undefined).
        if (!payload.link) {
          push({ tone: 'warning', title: '下载链接获取失败', message: ERROR_BODY_FALLBACK });
          return;
        }
        window.open(payload.link, '_blank', 'noopener');
      } catch (error) {
        if (onAuthError(error as ErrorLike)) return;
        push({ tone: 'warning', title: '下载链接获取失败', message: (error as ErrorLike)?.message || ERROR_BODY_FALLBACK });
      }
    },
    [onAuthError, push],
  );

  const openPhoto = useCallback(
    (photo: Photo, trigger: HTMLElement) => {
      void previewRef.current?.close();
      const thumbnail = trigger.querySelector('img');
      previewRef.current = openPhotoPreview({
        photo,
        thumbnail: thumbnail?.complete && thumbnail.naturalWidth ? thumbnail.currentSrc : '',
        onDownload: () => void downloadPhoto(photo),
      });
    },
    [downloadPhoto],
  );

  const toggleKeep = useCallback(
    async (photo: Photo) => {
      const next = photo.keepStatus === '留用' ? '弃用' : '留用';
      try {
        await mediaKeep(photo.id, next);
        // Native mutates the row then refreshes; the refresh IS the server truth here.
        await refresh();
        push({ tone: 'info', title: next === '留用' ? '已标记留用' : '已标记弃用', message: photo.filename });
      } catch (error) {
        if (onAuthError(error as ErrorLike)) return;
        push({ tone: 'warning', title: '操作未生效', message: (error as ErrorLike)?.message || ERROR_BODY_FALLBACK });
      }
    },
    [refresh, onAuthError, push],
  );

  const toggleSelect = useCallback(
    (photo: Photo) => {
      const selected = selectedIds.has(photo.id)
        ? queryRef.current.selected.filter((id) => id !== photo.id)
        : [...queryRef.current.selected, photo.id];
      patch({ selected });
    },
    [patch, selectedIds],
  );

  const chosenPhotos = useMemo(() => photos.filter((photo) => selectedIds.has(photo.id)), [photos, selectedIds]);

  /** 精选申请：强制 min-max 张（与服务端 pickRules 一致，前端先拦一道给即时反馈）。 */
  const requestPick = useCallback(async () => {
    // 压缩包不在精选池里（服务端同样会拒），这里再挡一道，避免勾选状态被误算进 3-5 张。
    const chosen = chosenPhotos.filter((photo) => !isArchivePhoto(photo));
    const { min, max } = pickRules;
    if (chosen.length < min || chosen.length > max) {
      push({ tone: 'warning', title: `每批精选需勾选 ${min}-${max} 张`, message: `当前勾选 ${chosen.length} 张。请调整勾选后重试。` });
      return;
    }
    const bad = chosen.find((photo) => photo.pickStatus === '已精选' || photo.pickStatus === '已申请待确认');
    if (bad) {
      push({ tone: 'warning', title: '有照片不能重复申请', message: `${bad.filename}：当前状态「${bad.pickStatus}」。` });
      return;
    }
    const confirmed = await confirmAction({
      title: '提交精选申请',
      description: `确认提交 ${chosen.length} 张照片？审核通过后会复制到精选库，主库原件和路径不变。`,
    });
    if (!confirmed) return;
    try {
      const payload = await mediaPickRequest(chosen.map((photo) => photo.id));
      push({ tone: 'success', title: '已提交精选申请', message: payload.message || `共 ${chosen.length} 张，等待管理员确认。` });
      patch({ selected: [] });
      await refresh();
    } catch (error) {
      if (onAuthError(error as ErrorLike)) return;
      push({ tone: 'warning', title: '精选申请未提交', message: (error as ErrorLike)?.message || ERROR_BODY_FALLBACK });
    }
  }, [chosenPhotos, pickRules, push, patch, refresh, onAuthError]);

  /** 批量下载：把勾选照片打成 zip（服务端打包，规避 CSP 与逐张弹窗）。 */
  const downloadSelected = useCallback(async () => {
    const chosen = chosenPhotos;
    if (!chosen.length) {
      push({ tone: 'info', title: '先勾选照片', message: '在照片卡片左上角勾选需要下载的照片，再点「批量下载」。' });
      return;
    }
    try {
      push({ tone: 'info', title: `正在打包 ${chosen.length} 张…`, message: '文件较大时请稍等，浏览器会自动开始下载。' });
      const result = await mediaDownloadZip(chosen.map((photo) => photo.id));
      const name = filenameFromDisposition(result.disposition, `影像素材_${chosen.length}张.zip`);
      saveBlob(result.blob, name);
      push({ tone: 'success', title: '打包完成', message: `已下载 ${chosen.length} 张照片。` });
    } catch (error) {
      if (onAuthError(error as ErrorLike)) return;
      push({ tone: 'warning', title: '打包下载未完成', message: (error as ErrorLike)?.message || '请减少勾选数量后重试。' });
    }
  }, [chosenPhotos, push, onAuthError]);

  /** 申请删除：填理由 → 待审核；审核通过前原删接口会拒绝。 */
  const applyDelete = useCallback(
    async (photo: Photo) => {
      if (photo.deleteStatus === '待审核') {
        push({ tone: 'info', title: '删除申请审核中', message: `${photo.filename}：已提交，请等待管理员处理。` });
        return;
      }
      if (photo.deleteStatus === '已通过') {
        push({ tone: 'info', title: '这张照片已删除', message: photo.filename });
        return;
      }
      const reason = await requestText({
        title: `申请删除「${photo.filename}」`,
        label: '删除理由',
        required: true,
        description: '照片不会立即删除，管理员审核通过后才从云盘移除。请说明原因，如重复上传或拍摄模糊。',
      });
      if (reason === null) return; // 取消
      const trimmed = reason.trim();
      if (!trimmed) {
        push({ tone: 'warning', title: '需要填写删除理由', message: '请简单说明为什么删除这张照片，方便管理员审核。' });
        return;
      }
      try {
        await mediaDeleteRequest(photo.id, trimmed);
        push({ tone: 'success', title: '已提交删除申请', message: `${photo.filename}：等待管理员审核。` });
        await refresh();
      } catch (error) {
        if (onAuthError(error as ErrorLike)) return;
        if (error instanceof ApiError && error.status === 409) {
          push({ tone: 'info', title: '无需重复申请', message: error.message || '这张照片已有删除申请或已删除。' });
          await refresh();
          return;
        }
        push({ tone: 'warning', title: '删除申请未提交', message: (error as ErrorLike)?.message || ERROR_BODY_FALLBACK });
      }
    },
    [push, refresh, onAuthError],
  );

  /** 批量更名：只给照片编号，压缩包跳过（否则序号看起来像缺图）。 */
  const batchRename = useCallback(
    async (folder: PhotoFolder | null) => {
      if (!folder || !folder.photos.length) {
        push({ tone: 'info', title: '请先打开一个文件夹', message: '批量更名在文件夹内进行：先点开一个文件夹，再执行批量更名。' });
        return;
      }
      const renameable = folder.photos
        .map((item) => photos.find((photo) => photo.id === item.id))
        .filter((photo): photo is Photo => Boolean(photo) && !isArchivePhoto(photo));
      if (!renameable.length) {
        push({ tone: 'info', title: '文件夹里没有照片', message: '压缩包不参与批量更名；请先上传照片再批量更名。' });
        return;
      }
      const confirmed = await confirmAction({
        title: '批量更名',
        tone: 'danger',
        requirePhrase: '确认更名',
        description: `将「${folder.folderName}」中的 ${renameable.length} 张照片改为「${folder.activity}_001」起的顺序编号。此操作不可撤销。`,
      });
      if (!confirmed) return;
      try {
        const payload = await mediaBatchRename(renameable.map((photo) => photo.id));
        if (payload.renamed?.length) {
          push({
            tone: 'success',
            title: `已更名 ${payload.renamed.length} 张`,
            message: `示例：${payload.renamed[0].oldName} → ${payload.renamed[0].newName}`,
          });
        }
        if (payload.failed?.length) {
          push({ tone: 'warning', title: '部分未更名', message: payload.failed.map((item) => `${item.filename}：${item.reason}`).join('；') });
        }
        await refresh();
      } catch (error) {
        if (onAuthError(error as ErrorLike)) return;
        push({ tone: 'warning', title: '批量更名未完成', message: (error as ErrorLike)?.message || ERROR_BODY_FALLBACK });
      }
    },
    [photos, push, refresh, onAuthError],
  );

  /* ---- folder navigation --------------------------------------------------- */

  const enterFolder = useCallback((folder: PhotoFolder) => patch({ folder: folder.key }), [patch]);
  // photos.js:730 — 返回文件夹 clears the selection with the folder.
  const leaveFolder = useCallback(() => patch({ folder: '', selected: [] }), [patch]);
  const clearSelection = useCallback(() => patch({ selected: [] }), [patch]);
  const togglePicked = useCallback(() => patch({ picked: !queryRef.current.picked }), [patch]);

  /* ---- paint + resource observation ---------------------------------------- */

  useEffect(() => {
    void timeBrowserPhase(
      route,
      'paint',
      () =>
        new Promise<void>((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
        }),
    );
    return observePageResources();
  }, [route]);

  /* ---- render -------------------------------------------------------------- */

  const signedOut = ready && !authenticated;
  const busy = !ready || (authenticated && library.loading && !library.loaded);
  const activeFolder = query.folder ? (folders.find((folder) => folder.key === query.folder) ?? null) : null;

  let libraryBody: ReactNode = null;
  if (libraryData) {
    if (!photos.length) {
      libraryBody = (
        <Notice tone="info" icon={CameraIcon}>
          {query.picked ? EMPTY_HINT_PICKED : EMPTY_HINT_HIDDEN}
        </Notice>
      );
    } else if (activeFolder) {
      libraryBody = (
        <>
          <div className="row-3 row-wrap photos-toolbar">
            <Button variant="ghost" icon={ChevronLeftIcon} onClick={leaveFolder}>
              返回文件夹
            </Button>
            <span className="t-body">{`${activeFolder.center} / ${activeFolder.folderName}`}</span>
            <span className="photos-chip">{`${activeFolder.count} 项`}</span>
            {activeFolder.keepCount ? <span className="photos-chip">{`留用 ${activeFolder.keepCount}`}</span> : null}
            <span className="spacer" />
            <Button variant="secondary" icon={EditIcon} onClick={() => void batchRename(activeFolder)}>
              批量自动更名
            </Button>
          </div>
          <BatchBar
            count={query.selected.length}
            min={pickRules.min}
            max={pickRules.max}
            showPicked={query.picked}
            onPick={requestPick}
            onDownload={downloadSelected}
            onClear={clearSelection}
            onTogglePicked={togglePicked}
          />
          <div className="photogrid">
            {activeFolder.photos.map((photo) => (
              <PhotoCard
                key={photo.id}
                photo={photo}
                selected={selectedIds.has(photo.id)}
                onToggleSelect={toggleSelect}
                onOpen={openPhoto}
                onDownload={(item) => void downloadPhoto(item)}
                onToggleKeep={(item) => void toggleKeep(item)}
                onDelete={(item) => void applyDelete(item)}
              />
            ))}
          </div>
        </>
      );
    } else {
      libraryBody = (
        <>
          <div className="row-3 row-wrap">
            <span className="t-caption t-faint">{`${folders.length} 个文件夹 · 共 ${photos.length} 项`}</span>
            <span className="spacer" />
            <PickSummary picks={myPicks} />
          </div>
          <div className="mediafolder-grid">
            {folders.map((folder) => (
              <button
                key={folder.key}
                type="button"
                className="mediafolder"
                // 文件夹里既有照片也可能有压缩包，所以计数统一叫「项」，不再写「张」。
                aria-label={`打开文件夹 ${folder.folderName}，共 ${folder.count} 项`}
                onClick={() => enterFolder(folder)}
              >
                <span className="mediafolder__icon">
                  <BoxIcon className="ico ico--lg" />
                </span>
                <span className="mediafolder__body">
                  <span className="mediafolder__name">{folder.folderName}</span>
                  <span className="mediafolder__meta t-caption t-faint">
                    {`${folder.center} · ${folder.count} 项${folder.keepCount ? ` · 留用 ${folder.keepCount}` : ''}`}
                  </span>
                </span>
                <ChevronRightIcon className="ico ico--sm" />
              </button>
            ))}
          </div>
        </>
      );
    }
  }

  let body: ReactNode;
  if (!ready) {
    body = (
      <>
        <SkeletonRows count={4} />
        <span className="sr-only" role="status">
          {LOADING_LABEL}
        </span>
      </>
    );
  } else if (signedOut) {
    body = <PortalLoginPanel what={LOGIN_WHAT} hint={LOGIN_HINT} />;
  } else {
    body = (
      <div className="stack-6">
        <UploadControls
          centers={centers}
          activities={activities}
          center={query.center}
          activity={query.activity}
          photographer={photographer}
          storageConfigured={config.storageConfigured}
          upload={upload}
          onCenterChange={onCenterChange}
          onActivityChange={onActivityChange}
          onFiles={(files) => void uploadFiles(files)}
        />
        <div id="photo-archive" tabIndex={-1} className="stack-4 photos-library" data-slot="region" aria-busy={library.loading || undefined}>
          {library.loading && !library.loaded ? (
            <>
              <SkeletonRows count={4} />
              <span className="sr-only" role="status">
                {LOADING_LABEL}
              </span>
            </>
          ) : null}
          {libraryBody}
          {library.error ? <ErrorState title={LIBRARY_ERROR_TITLE} error={library.error} onRetry={() => void refresh()} /> : null}
          {library.refreshError ? (
            <div data-slot="region-refresh-error">
              <ErrorState title={LIBRARY_ERROR_TITLE} error={library.refreshError} onRetry={() => void refresh()} />
            </div>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <div className="view shell-container" data-slot="region" aria-busy={busy || undefined}>
      <div className="photos-page">
        <header className="stack-3 letter-title">
          <Letterhead service="/photos" />
          <ShellLink href={BACK_HREF} className="t-caption t-muted row-2">
            <ChevronLeftIcon className="ico ico--sm" />
            <span>{BACK_LABEL}</span>
          </ShellLink>
          <div className="row-3 row-wrap">
            <p className="t-label">{HEAD_LABEL}</p>
            <Badge tone="accent" icon={CameraIcon}>
              {HEAD_BADGE}
            </Badge>
          </div>
          <h1 className="t-h1">{HEAD_TITLE}</h1>
          <p className="photos-prose">{HEAD_PROSE}</p>
          <div className="photo-actions">
            {ready && !signedOut ? <a className="photo-jump" href="#photo-archive">我的文件夹 ↓</a> : null}
            <details>
              <summary>归档与精选说明</summary>
              <div>
                <p>{HEAD_PATH_NOTE}</p>
                <p>{HEAD_ARCHIVE_NOTE}</p>
                <p>{HEAD_PICK_NOTE}</p>
              </div>
            </details>
          </div>
        </header>
        {body}
      </div>
      <PhotosFeedback items={items} onDismiss={dismiss} />
    </div>
  );
}