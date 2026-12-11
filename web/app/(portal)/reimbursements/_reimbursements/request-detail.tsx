'use client';

/**
 * 报销申请详情抽屉 — port of the read-only half of
 * `public/app/shared/reimbursement-details.js` (`requestInfo` + `bundleDetails`
 * with `withPreview: false`), which is what native reimbursements.js:365-368
 * mounts for 查看材料.
 *
 * Deliberate deviations, both documented in the report:
 *  - the drawer is opened imperatively (`openDrawer`, width 820) so the nested
 *    original preview can be torn down in `onClose`, the equivalent of native's
 *    `detail.dispose()`. Object URLs are tracked and revoked on unmount as well,
 *    so a download in flight cannot leak when the drawer closes.
 *  - native's PDF preview is a pdfjs canvas renderer fed from `/vendor/pdfjs`.
 *    There is no React media primitive for it and porting the renderer is not
 *    part of the read-only slice, so PDF originals open in a new tab (the
 *    browser's own viewer) and image originals render inline. No blob URL is
 *    created for either, and no vendor script is loaded.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { MATERIAL_KINDS, currentMaterialName, materialExtension, type MaterialKind } from '@njuredcross/shared/reimbursement-files';
import { Button, ButtonLink } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { openDrawer, openModal, type OverlayController } from '@/components/ui/overlay';
import { shellIcon } from '@/components/shell/icons';
import { cn } from '@/lib/cn';
import { requestBlob, type ErrorLike } from '@/lib/api';
import {
  detailTitle,
  reimbursementAmount,
  type ReimbursementBundle,
  type ReimbursementHistoryEntry,
  type ReimbursementOriginalFile,
  type ReimbursementRequest,
} from './model';

const DownloadIcon = shellIcon('download');
const EyeIcon = shellIcon('eye');
const ExternalIcon = shellIcon('external');
const FileIcon = shellIcon('file');

/* ---- display formatting -------------------------------------------------
   Port of public/app/core/format.js:10, 17-25, 35-38. Asia/Shanghai so the
   portal and the console never disagree about a timestamp. */

const TZ = 'Asia/Shanghai';
const fmtDateTime = new Intl.DateTimeFormat('zh-CN', {
  timeZone: TZ,
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

function toDate(value: unknown): Date | null {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  const text = String(value).trim();
  if (!text) return null;
  const normalised = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/.test(text) ? text.replace(' ', 'T') : text;
  const date = new Date(normalised);
  return Number.isNaN(date.getTime()) ? null : date;
}

function dateTime(value: unknown, fallback = '—'): string {
  const parsed = toDate(value);
  return parsed ? fmtDateTime.format(parsed) : fallback;
}

/** definitionList() — primitives.js:854. Empty pairs are dropped, as in native. */
export function DetailList({ rows, className }: { rows: ([string, ReactNode] | null | undefined)[]; className?: string }) {
  const kept = rows.filter((row): row is [string, ReactNode] => Boolean(row));
  return (
    <dl className={cn('rb-dl', className)}>
      {kept.map(([term, description]) => (
        <div className="rb-dl__row" key={term}>
          <dt className="t-caption t-muted">{term}</dt>
          <dd className="t-secondary">{description}</dd>
        </div>
      ))}
    </dl>
  );
}

/* ---- 申请信息 (native requestInfo) -------------------------------------- */

const HISTORY_ACTIONS: Record<string, string> = {
  submit: '提交申请',
  resubmit: '补充后重新提交',
  approve: '原一级审核通过',
  return: '退回补充',
  'initial-approve': '初审通过并送复审',
  'initial-return': '初审退回申请人补充',
  'final-approve': '复审通过／待打款',
  'final-return': '复审退回初审',
  'payment-recorded': '登记已打款',
  'finance-item-moved': '调整条目所属活动',
  'finance-request-edited': '终审修改申请信息',
  'finance-item-paid': '登记条目已打款',
};

const EDIT_ROWS: [string, string][] = [
  ['activityNameSnapshot', '活动名称'],
  ['activityId', '关联活动'],
  ['amountCents', '报销金额'],
  ['purpose', '事由'],
  ['expenseDate', '活动日期'],
  ['voucherNote', '特殊情况说明'],
  ['initialAssignment', '校区'],
  ['expenseItems', '物品及用途'],
];

function editValue(key: string, value: unknown): string {
  if (key === 'amountCents') return reimbursementAmount(value as number);
  if (key === 'initialAssignment') return (value as { campus?: string } | null)?.campus || '未填写';
  if (key === 'expenseItems') {
    const rows = (value as ReimbursementRequest['expenseItems']) || [];
    return rows
      .map((row) => {
        const rail = row.railJourney;
        return `${row.category ? `${row.category} · ` : ''}${row.label} · ${reimbursementAmount(row.amountCents)}${
          rail ? ` · ${rail.fromStation}-${rail.toStation}（${rail.journey}）` : ''
        }${row.note ? ` · ${row.note}` : ''}`;
      })
      .join('；');
  }
  return (value as string) || '未填写';
}

/** 查看审核修改记录 — only the fields that actually changed (native :181-190). */
function EditsDetail({ changes }: { changes: ReimbursementHistoryEntry['changes'] }) {
  if (!changes) return null;
  const rows = EDIT_ROWS.filter(([key]) => JSON.stringify(changes.before?.[key]) !== JSON.stringify(changes.after?.[key])).map(
    ([key, label]) => [label, `${editValue(key, changes.before?.[key])} → ${editValue(key, changes.after?.[key])}`] as [string, ReactNode],
  );
  if (!rows.length) return null;
  return (
    <details className="rb-disclosure">
      <summary className="t-caption">查看审核修改记录</summary>
      <DetailList rows={rows} />
    </details>
  );
}

export function RequestInfo({ request: item }: { request: ReimbursementRequest }) {
  return (
    <div className="stack-4 rb-detail__info">
      <DetailList
        rows={[
          ['申请编号', item.code],
          ['申请人', item.name],
          ['报销金额', reimbursementAmount(item.amountCents)],
          ['事由', item.purpose],
          ['状态', item.statusLabel],
          ['材料版本', `第 ${item.revision} 版`],
          ...(item.initialAssignment
            ? ([
                ['活动举办校区', item.initialAssignment.campus],
                ['初审人', item.initialAssignment.name],
              ] as [string, ReactNode][])
            : []),
          ['关联活动', item.activityName || (item.activityId ? '已关联活动' : '未关联')],
          ['活动日期', item.expenseDate || '未填写'],
          ['特殊情况说明', item.voucherNote || '未填写'],
          ...(item.paymentRecord
            ? ([
                ['实际打款日期', item.paymentRecord.paidDate],
                ['登记打款金额', reimbursementAmount(item.paymentRecord.amountCents)],
                ['打款登记人员', item.paymentRecord.actor],
                ['打款凭证编号', item.paymentRecord.reference || '未填写'],
              ] as [string, ReactNode][])
            : []),
        ]}
      />
      {item.expenseItems?.length ? (
        <section className="stack-2">
          <h3 className="t-h4 text-ink">逐项支出</h3>
          {item.expenseItems.map((row) => (
            <p className="t-secondary text-ink-secondary" key={row.id}>
              {`${row.category ? `${row.category} · ` : ''}${row.label} · ${reimbursementAmount(row.amountCents)}${row.note ? ` · ${row.note}` : ''}`}
            </p>
          ))}
        </section>
      ) : null}
      <details className="rb-disclosure rb-history">
        <summary className="t-caption">提交与审核记录</summary>
        <div className="stack-3">
          {(item.history ?? []).map((event, index) => (
            <div className="stack-2" key={`${event.at}-${event.action}-${index}`}>
              <p className="t-caption t-muted">
                {`${dateTime(event.at)} · ${HISTORY_ACTIONS[event.action] || event.action} · ${event.actor || '未记录操作人'} · 第 ${event.revision} 版${event.note ? ` · ${event.note}` : ''}`}
              </p>
              <EditsDetail changes={event.changes} />
            </div>
          ))}
        </div>
      </details>
    </div>
  );
}

/* ---- 材料明细 (native bundleDetails, withPreview: false) ----------------- */

const IMAGE_EXTENSIONS = ['png', 'jpg', 'jpeg'];

function originalName(file: ReimbursementOriginalFile, kind: MaterialKind, supportingIndex: number): string {
  return currentMaterialName(file.name, kind, supportingIndex);
}

/**
 * 原件预览. Transient viewing surface → modal kind, per NOTES §11.12 (the same
 * ruling the image lightbox follows); no new overlay primitive.
 */
function MaterialPreview({ file, name }: { file: ReimbursementOriginalFile; name: string }) {
  const extension = materialExtension(file.originalName || file.name);
  const [imageFailed, setImageFailed] = useState(false);
  const [imageLoaded, setImageLoaded] = useState(false);
  if (IMAGE_EXTENSIONS.includes(extension)) {
    return (
      <div className="rb-preview__body">
        {imageFailed ? (
          <Notice tone="warning">图片预览暂不可用，请下载原件核对。</Notice>
        ) : (
          <>
            {imageLoaded ? null : (
              <p className="t-caption t-muted" role="status">
                正在加载图片…
              </p>
            )}
            {/* Same-origin bytes, never a blob: nothing to revoke. */}
            {/* eslint-disable-next-line @next/next/no-img-element -- authenticated material bytes come from /api, not the asset pipeline; next/image would rewrite the URL and re-optimise a private original */}
            <img
              src={file.url}
              alt={name}
              className="rb-preview__image"
              loading="eager"
              decoding="async"
              onLoad={() => setImageLoaded(true)}
              onError={() => setImageFailed(true)}
            />
          </>
        )}
      </div>
    );
  }
  if (extension === 'pdf') {
    return (
      <div className="rb-preview__body">
        <Notice tone="neutral" icon={FileIcon}>
          PDF 原件在新标签页打开，可用浏览器自带的阅读器查看；需要留档请下载原件。
        </Notice>
        <ButtonLink href={file.url} variant="secondary" icon={ExternalIcon} target="_blank" rel="noopener">
          在新标签打开原件
        </ButtonLink>
      </div>
    );
  }
  return (
    <div className="rb-preview__body">
      <Notice tone="neutral" icon={FileIcon}>
        Word 材料请下载原件后核对。
      </Notice>
    </div>
  );
}

/**
 * One active original preview, exactly like native's `activeOriginal`. Module
 * scope lets the drawer's `onClose` tear it down immediately (native
 * `detail.dispose()`), while unmount cleanup stays as a second safety net.
 */
let activePreview: OverlayController | null = null;

function closeActivePreview(): void {
  const controller = activePreview;
  activePreview = null;
  void controller?.close();
}

function BundleMaterials({ bundle }: { bundle: ReimbursementBundle }) {
  const files = bundle.originalUrls ?? [];
  const supportingFiles = files.filter((file) => file.kind === 'supporting');
  const [pending, setPending] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const urls = useRef(new Set<string>());
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());

  // Native revokes after 1000ms and closes the preview in dispose(); unmount
  // does both immediately so a drawer closed mid-download leaks nothing.
  useEffect(
    () => () => {
      for (const timer of timers.current) clearTimeout(timer);
      timers.current.clear();
      for (const url of urls.current) URL.revokeObjectURL(url);
      urls.current.clear();
      closeActivePreview();
    },
    [],
  );

  const openPreview = useCallback((file: ReimbursementOriginalFile, name: string) => {
    closeActivePreview();
    activePreview = openModal({
      title: name,
      eyebrow: '原件预览',
      width: 720,
      className: 'rb-preview',
      body: <MaterialPreview file={file} name={name} />,
      footer: (
        <ButtonLink href={file.url} variant="ghost" size="sm" icon={DownloadIcon} download={name}>
          下载原件
        </ButtonLink>
      ),
      onClose: () => {
        activePreview = null;
      },
    });
  }, []);

  /**
   * Native downloadLink: when the derived name differs from the stored name the
   * bytes are re-saved under the derived name through a blob URL. Binary goes
   * through `requestBlob` so a body that fails after the headers arrived is
   * reported as `incomplete`, not as a successful `api` call.
   */
  const renameDownload = useCallback(async (file: ReimbursementOriginalFile, name: string) => {
    setPending(file.url);
    setFailure(null);
    try {
      const { blob } = await requestBlob(file.url);
      const url = URL.createObjectURL(blob);
      urls.current.add(url);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = name;
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      const timer = setTimeout(() => {
        URL.revokeObjectURL(url);
        urls.current.delete(url);
        timers.current.delete(timer);
      }, 1000);
      timers.current.add(timer);
    } catch (error) {
      setFailure((error as ErrorLike)?.message || '材料下载失败，请刷新后重试。');
    } finally {
      setPending(null);
    }
  }, []);

  return (
    <section className="stack-3 rb-bundle">
      <h3 className="t-h4 text-ink">{`已上传材料（${files.length} 份）`}</h3>
      {files.length ? (
        <ul className="rb-file-list">
          {files.map((file, index) => {
            const kind = (file.kind || 'legacy') as MaterialKind;
            const name = originalName(file, kind, supportingFiles.indexOf(file));
            const renamed = name !== file.name;
            return (
              <li className="rb-file-list__row" key={`${file.url}-${index}`}>
                <span className="rb-file-list__name t-secondary" title={name}>
                  {`${index + 1}. ${name} · ${MATERIAL_KINDS[kind] || '原材料'}`}
                </span>
                <span className="rb-file-list__actions">
                  <Button variant="ghost" size="sm" icon={EyeIcon} onClick={() => openPreview(file, name)}>
                    查看原件
                  </Button>
                  {renamed ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      icon={DownloadIcon}
                      loading={pending === file.url}
                      onClick={() => renameDownload(file, name)}
                    >
                      下载原件
                    </Button>
                  ) : (
                    <ButtonLink href={file.url} variant="ghost" size="sm" icon={DownloadIcon} download={name}>
                      下载原件
                    </ButtonLink>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="t-caption t-muted">这份申请没有保留原件，请联系财务负责人核对。</p>
      )}
      <div aria-live="polite">{failure ? <Notice tone="error">{failure}</Notice> : null}</div>
    </section>
  );
}

export function RequestDetail({ request: item }: { request: ReimbursementRequest }) {
  return (
    <div className="stack-4 rb-detail">
      <RequestInfo request={item} />
      {item.bundle ? <BundleMaterials bundle={item.bundle} /> : null}
    </div>
  );
}

/**
 * 查看材料 → drawer, title `activityName || '报销申请详情'`, width 820
 * (native :367). `onClose` is the equivalent of `detail.dispose()`.
 */
export function openRequestDetailDrawer(item: ReimbursementRequest): OverlayController {
  return openDrawer({
    title: detailTitle(item),
    eyebrow: item.code,
    width: 820,
    className: 'rb-detail-drawer',
    body: <RequestDetail request={item} />,
    onClose: closeActivePreview,
  });
}