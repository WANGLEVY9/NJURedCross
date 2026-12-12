'use client';

/**
 * Photo card — port of photos.js:742-798.
 *
 * The selection control stays a native sr-only checkbox inside the label: the
 * frozen `Checkbox` always renders a visible text label and a 18px square, which
 * cannot reproduce the 28px circle pinned over the thumbnail. `:has(:checked)`
 * and `:has(:focus-visible)` in portal-photos.css carry the state, as native.
 *
 * A missing thumbnail (older rows have none) 404s; native removes the <img> so
 * the placeholder icon shows through. The React equivalent is local state — the
 * section is never hidden because a preview is unavailable.
 */
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { IconButton } from '@/components/ui/button';
import { shellIcon } from '@/components/shell/icons';
import { bytes } from '@njuredcross/shared/format';
import { mediaThumbUrl } from './photos-data';
import { isArchivePhoto, type Photo } from './photos-model';

const BoxIcon = shellIcon('box');
const CheckIcon = shellIcon('check');
const ImageIcon = shellIcon('image');
const StarIcon = shellIcon('star');
const ClockIcon = shellIcon('clock');
const InfoIcon = shellIcon('info');
const TrashIcon = shellIcon('trash');
const DownloadIcon = shellIcon('download');
const CloseIcon = shellIcon('close');

/** 精选状态徽章（未申请不显示，避免噪音）。 */
function PickBadge({ photo }: { photo: Photo }) {
  if (photo.pickStatus === '已精选') return <Badge tone="accent" icon={StarIcon}>已精选</Badge>;
  if (photo.pickStatus === '已申请待确认') return <Badge tone="info" icon={ClockIcon}>待确认</Badge>;
  if (photo.pickStatus === '已驳回') return <Badge tone="neutral" icon={InfoIcon}>精选被驳回</Badge>;
  return null;
}

/** 删除状态徽章（仅待审核/已驳回提示，已通过的照片不会出现在列表里）。 */
function DeleteBadge({ photo }: { photo: Photo }) {
  if (photo.deleteStatus === '待审核') return <Badge tone="warning" icon={TrashIcon}>删除审核中</Badge>;
  if (photo.deleteStatus === '已驳回') return <Badge tone="neutral" icon={InfoIcon}>删除已驳回</Badge>;
  return null;
}

export interface PhotoCardProps {
  photo: Photo;
  selected: boolean;
  onToggleSelect: (photo: Photo) => void;
  onOpen: (photo: Photo, trigger: HTMLElement) => void;
  onDownload: (photo: Photo) => void;
  onToggleKeep: (photo: Photo) => void;
  onDelete: (photo: Photo) => void;
}

export function PhotoCard({ photo, selected, onToggleSelect, onOpen, onDownload, onToggleKeep, onDelete }: PhotoCardProps) {
  const [thumbFailed, setThumbFailed] = useState(false);
  const archive = isArchivePhoto(photo);
  const isPicked = photo.pickStatus === '已精选';
  const deleteLocked = photo.deleteStatus === '待审核' || photo.deleteStatus === '已通过';
  const kept = photo.keepStatus === '留用';

  return (
    <figure className={selected ? 'photocard photocard--selected' : 'photocard'}>
      {/* 压缩包不进精选池：精选是「挑照片进图片库」，勾选栏留空但保持对齐。 */}
      {archive ? (
        <span className="photocard__check photocard__check--static" title="压缩包不能申请精选">
          <BoxIcon className="ico ico--sm" />
        </span>
      ) : (
        <label className="photocard__check" title="勾选用于精选申请 / 批量下载">
          <input
            className="sr-only"
            type="checkbox"
            aria-label={`选择 ${photo.filename}`}
            checked={selected}
            onChange={() => onToggleSelect(photo)}
          />
          <CheckIcon className="ico ico--sm" />
        </label>
      )}
      <button
        type="button"
        className={archive ? 'photocard__thumb photocard__thumb--download' : 'photocard__thumb'}
        aria-label={archive ? `下载 ${photo.filename}` : `查看 ${photo.filename}`}
        onClick={(event) => {
          // 压缩包没有画面可看，点一下直接取下载链接。
          if (archive) onDownload(photo);
          else onOpen(photo, event.currentTarget);
        }}
      >
        {archive ? (
          <>
            <BoxIcon className="ico ico--lg" />
            <span className="sr-only">下载压缩包</span>
          </>
        ) : (
          <>
            {/* 只拉几十 KB 的预览图，且进入视口才请求（loading=lazy）。 */}
            {thumbFailed ? null : (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                className="photocard__img"
                src={mediaThumbUrl(photo.id)}
                alt=""
                loading="lazy"
                decoding="async"
                onError={() => setThumbFailed(true)}
              />
            )}
            <ImageIcon className="ico ico--lg" />
            <span className="sr-only">查看大图</span>
          </>
        )}
      </button>
      <figcaption className="photocard__body">
        <span className="photocard__name" title={photo.filename}>
          {photo.filename}
        </span>
        <span className="photocard__meta t-caption t-faint">{`${archive ? '压缩包 · ' : ''}${bytes(photo.size)}`}</span>
      </figcaption>
      <div className="photocard__actions">
        <Badge tone={kept ? 'accent' : photo.keepStatus === '弃用' ? 'neutral' : 'info'} icon={kept ? StarIcon : ClockIcon}>
          {photo.keepStatus}
        </Badge>
        {archive ? (
          <Badge tone="neutral" icon={BoxIcon}>
            压缩包
          </Badge>
        ) : (
          <PickBadge photo={photo} />
        )}
        <DeleteBadge photo={photo} />
        <span className="photocard__buttons">
          <IconButton
            label={kept ? '标记弃用' : '标记留用'}
            icon={kept ? CloseIcon : StarIcon}
            variant="ghost"
            size="sm"
            onClick={() => onToggleKeep(photo)}
          />
          <IconButton label="下载" icon={DownloadIcon} variant="ghost" size="sm" onClick={() => onDownload(photo)} />
          <IconButton
            label={deleteLocked ? (photo.deleteStatus === '待审核' ? '删除申请审核中' : '已删除') : '申请删除'}
            icon={deleteLocked ? ClockIcon : TrashIcon}
            variant="ghost"
            size="sm"
            onClick={() => onDelete(photo)}
          />
        </span>
      </div>
      {isPicked ? <span className="photocard__corner">精选库副本</span> : null}
    </figure>
  );
}