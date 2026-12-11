'use client';

/**
 * 投稿附件区 —— outreach.js:785-854（public 审核抽屉左栏底部）。
 *
 * D10：原生失败只给一句 caption + 重试按钮，这里换 `ErrorState`（带 onRetry）。
 * D17：下载不再 `window.open`，改成真正的 `<a target="_blank" rel="noopener">`
 * （`ButtonLink` 对未迁移地址渲染裸 anchor）。
 * NOTES §11.12：图片预览是 **modal kind** 的灯箱，`.lightbox` 的几何由共享的
 * `console-support.css` 提供；不新增原语、不绕过 overlay store。
 */
import { useState } from 'react';
import { Camera, Download, Eye, File as FileIcon, Image as ImageIcon, Inbox } from 'lucide-react';
import { bytes, fullDateTime } from '@njuredcross/shared/format';
import { AsyncRegion } from '@/components/ui/async-region';
import { Button, ButtonLink } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { Modal } from '@/components/ui/overlay';
import { SkeletonLine } from '@/components/ui/skeleton';
import { outreachApi } from '../api';
import type { SubmissionAttachment, SubmissionAttachmentsPayload } from '../model';

/** Module-level components, looked up by kind so no component is built in render. */
const KIND_ICONS = { image: ImageIcon, video: Camera, file: FileIcon } as const;

function kindOf(mimeType?: string): keyof typeof KIND_ICONS {
  if (/^image\//.test(mimeType || '')) return 'image';
  if (/^video\//.test(mimeType || '')) return 'video';
  return 'file';
}

function Lightbox({ src, caption, open, onOpenChange }: { src: string; caption: string; open: boolean; onOpenChange: (open: boolean) => void }) {
  const [failed, setFailed] = useState(false);
  return (
    <Modal open={open} title={caption} className="lightbox" onOpenChange={onOpenChange} footer={
      <>
        <span className="flex-1" />
        <ButtonLink href={src} target="_blank" rel="noopener" variant="secondary" icon={Download}>
          打开原图
        </ButtonLink>
        <Button variant="ghost" onClick={() => onOpenChange(false)}>
          关闭
        </Button>
      </>
    }>
      <div className="lightbox__stage">
        <figure className="lightbox__figure">
          {failed ? (
            <span className="lightbox__missing">
              <ImageIcon aria-hidden className="lightbox__missing-icon" />
              影像文件缺失，暂时无法放大预览。
            </span>
          ) : (
            // eslint-disable-next-line @next/next/no-img-element -- 附件直链来自对象存储签名 URL，不经资产管线
            <img className="lightbox__img" src={src} alt={caption || '附件预览图'} loading="eager" onError={() => setFailed(true)} />
          )}
        </figure>
      </div>
    </Modal>
  );
}

function AttachmentRow({ record, link }: { record: SubmissionAttachment; link: string }) {
  const [preview, setPreview] = useState(false);
  const Icon = KIND_ICONS[kindOf(record.mimeType)];
  const isImage = /^image\//.test(record.mimeType || '');
  return (
    <div className="attach-list__row">
      <span className="attach-list__icon">
        <Icon aria-hidden className="ico ico--sm" />
      </span>
      <div className="attach-list__body">
        <span className="attach-list__name">{record.filename}</span>
        <span className="attach-list__meta t-caption t-faint">
          {`${record.mimeType || '未知类型'} · ${bytes(record.size)} · 上传于 ${fullDateTime(record.uploadedAt)}`}
        </span>
        {record.checksum ? (
          <span className="attach-list__meta attach-list__meta--mono t-caption t-faint">
            {`SHA-256 ${String(record.checksum).slice(0, 16)}…`}
          </span>
        ) : null}
      </div>
      <div className="row-2">
        {isImage && link ? (
          <Button variant="ghost" size="sm" icon={Eye} onClick={() => setPreview(true)}>
            预览
          </Button>
        ) : null}
        {link ? (
          <ButtonLink href={link} target="_blank" rel="noopener" variant="secondary" size="sm" icon={Download}>
            下载
          </ButtonLink>
        ) : null}
      </div>
      {isImage && link ? <Lightbox src={link} caption={record.filename} open={preview} onOpenChange={setPreview} /> : null}
    </div>
  );
}

export function AttachmentsArea({ submissionId, count }: { submissionId: string; count?: number }) {
  return (
    <div className="stack-3">
      <p className="t-label">{`附件（${count ?? 0}）`}</p>
      <AsyncRegion<SubmissionAttachmentsPayload>
        load={() => outreachApi.submissionAttachments(submissionId)}
        errorTitle="附件无法加载"
        skeleton={
          <div className="stack-2">
            <SkeletonLine width="w-85" />
            <SkeletonLine width="w-55" />
          </div>
        }
      >
        {(payload) => {
          const records = payload.attachments || [];
          if (!records.length) {
            return (
              <Notice tone="neutral" icon={Inbox}>
                这篇投稿没有附件。
              </Notice>
            );
          }
          return (
            <div className="stack-2">
              {payload.storageConfigured === false ? (
                <Notice tone="warning">对象存储未配置，下载链接暂不可用；文件名、校验与上传记录仍可核对。</Notice>
              ) : null}
              <div className="attach-list">
                {records.map((record) => (
                  <AttachmentRow key={record.id} record={record} link={payload.links?.[record.id] || ''} />
                ))}
              </div>
            </div>
          );
        }}
      </AsyncRegion>
    </div>
  );
}