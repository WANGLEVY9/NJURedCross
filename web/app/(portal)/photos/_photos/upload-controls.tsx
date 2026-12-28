'use client';

/**
 * Upload controls — port of photos.js:112-157, :500-504 and :650-659.
 *
 * Center first, then the activity dropdown filtered by that center; manual entry
 * is rejected server-side, so the activity field is a choice list and never a
 * text input. `Field` has no file/accept support, so the picker is a plain
 * `<input type="file">` behind the dropzone button, styled here.
 *
 * The progress fill is driven by `--w` through CSSOM (use-css-vars): a visible
 * `style={{ width }}` would be an inline style attribute and the platform CSP
 * blocks those.
 */
import { useRef, useState, type DragEvent } from 'react';
import { Field } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { shellIcon } from '@/components/shell/icons';
import { useCssVars } from '@/lib/use-css-vars';
import { IMAGE_MAX, ARCHIVE_MAX, MAX_BATCH, activityLabel, type ActivityOption } from './photos-model';
import type { UploadPaint } from './upload-engine';

const CameraIcon = shellIcon('camera');
const InfoIcon = shellIcon('info');

const CENTER_HINT = '照片按「/<部门>/<活动名>/<活动名>-照片/」在云盘分文件夹归档。';
const ACTIVITY_HINT = '活动名从该中心已登记的活动中选择；若活动尚未建立，请先在活动项目表中登记。';
const ACCEPT = 'image/*,.zip,.7z,.rar,.tar,.gz,.tgz';

export interface UploadControlsProps {
  centers: string[];
  activities: ActivityOption[];
  center: string;
  activity: string;
  /** The account's real name; empty means it still has to be filled in. */
  photographer: string;
  storageConfigured: boolean;
  upload: UploadPaint | null;
  onCenterChange: (value: string) => void;
  onActivityChange: (value: string) => void;
  onFiles: (files: File[]) => void;
}

export function UploadControls({
  centers,
  activities,
  center,
  activity,
  photographer,
  storageConfigured,
  upload,
  onCenterChange,
  onActivityChange,
  onFiles,
}: UploadControlsProps) {
  const input = useRef<HTMLInputElement | null>(null);
  const [drag, setDrag] = useState(false);
  const fill = useCssVars<HTMLDivElement>({ '--w': `${upload?.progress ?? 0}%` });

  const centerOptions = [{ value: '', label: '（选择归档中心）' }, ...centers.map((name) => ({ value: name, label: name }))];
  // 按当前中心刷新活动下拉（禁手填）。
  const activityOptions = !center
    ? [{ value: '', label: '（请先选择归档中心）' }]
    : !activities.length
      ? [{ value: '', label: '（该中心暂无已登记活动）' }]
      : [{ value: '', label: '（选择活动）' }, ...activities.map((item) => ({ value: item.name, label: activityLabel(item) }))];

  const enter = (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    setDrag(true);
  };
  const leave = (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    setDrag(false);
  };
  const drop = (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    setDrag(false);
    const files = Array.from(event.dataTransfer?.files ?? []);
    if (files.length) onFiles(files);
  };

  const phaseLabel = upload
    ? upload.phase === 'archive'
      ? '已传完，正在归档'
      : `上传中 ${upload.progress}%`
    : '';
  const retryNote = upload?.retrying ? ` · 正在重试 ${upload.retrying} 项` : '';

  return (
    <div className="stack-4 photos-controls">
      <div className="photos-controls__row">
        <Field
          label="归档中心"
          name="media-center"
          options={centerOptions}
          value={center}
          hint={CENTER_HINT}
          onInput={(event) => onCenterChange(event.currentTarget.value)}
        />
        <Field
          label="活动名称"
          name="media-activity"
          options={activityOptions}
          value={activity}
          disabled={!center}
          hint={ACTIVITY_HINT}
          onInput={(event) => onActivityChange(event.currentTarget.value)}
        />
        <p className="photos-controls__hint t-caption t-muted">
          {`摄影师：${photographer || '（账号未绑定实名，需先补全）'}（自动绑定账号实名，不可修改）`}
        </p>
      </div>
      {storageConfigured ? (
        <div className="stack-3">
          <button
            type="button"
            className={drag ? 'dropzone dropzone--drag' : 'dropzone'}
            onClick={() => input.current?.click()}
            onDragEnter={enter}
            onDragOver={enter}
            onDragLeave={leave}
            onDrop={drop}
          >
            <CameraIcon className="ico ico--lg" />
            <span className="dropzone__title">点击选择照片或压缩包，或拖到这里</span>
            <span className="dropzone__hint">
              {`图片单张 ≤${Math.floor(IMAGE_MAX / 1024 / 1024)}MB、压缩包 ≤${Math.floor(ARCHIVE_MAX / 1024 / 1024)}MB，一次最多 ${MAX_BATCH} 项`}
            </span>
          </button>
          {upload ? (
            <>
              <div className="filelist__bar">
                <div className="filelist__fill" ref={fill} />
              </div>
              <p className="t-caption t-faint" role="status">
                {`${phaseLabel} · ${upload.done}/${upload.total} 项${retryNote} · 归档到「${upload.center} / ${upload.activity}」`}
              </p>
            </>
          ) : null}
          <input
            ref={input}
            className="sr-only"
            type="file"
            multiple
            accept={ACCEPT}
            tabIndex={-1}
            aria-label="选择照片或压缩包"
            onChange={(event) => {
              const files = Array.from(event.currentTarget.files ?? []);
              event.currentTarget.value = '';
              onFiles(files);
            }}
          />
        </div>
      ) : (
        <Notice tone="info" icon={InfoIcon}>
          云盘存储尚未配置，照片直传暂未开放。
        </Notice>
      )}
    </div>
  );
}