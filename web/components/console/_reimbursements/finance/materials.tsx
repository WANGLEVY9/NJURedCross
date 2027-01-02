'use client';

/**
 * Read-only material surface for the finance workspace — the finance half of
 * public/app/shared/reimbursement-details.js (`requestInfo` + `bundleDetails`
 * with `originalsFirst: true`).
 *
 * Two deliberate deviations, both reported:
 *  - native's pdfjs canvas renderer is fed from `/vendor/pdfjs`, which this app
 *    does not serve; PDF originals open in a new tab and image originals render
 *    inline, exactly like the portal request-detail drawer.
 *  - the invoice-extraction panel (`withPreview` + `checks`) belongs to the
 *    initial-review queue; finance passes no `checks`, so native renders it as
 *    unresolved placeholders. It is not ported here.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  MATERIAL_KINDS,
  materialExtension,
  requestMaterialFilename,
  type MaterialKind,
  type ReimbursementMaterialFile,
} from '@njuredcross/shared/reimbursement-files';
import { DefinitionList } from '@/components/console/_activity/activity-bits';
import { CONSOLE_ICONS } from '@/components/console/icons';
import { Button, ButtonLink } from '@/components/ui/button';
import { DownloadButton } from '@/components/console/download-button';
import { Notice } from '@/components/ui/notice';
import { openModal, type OverlayController } from '@/components/ui/overlay';
import { requestBlob } from '@/lib/api';
import { reimbursementAmount, type ReimbursementBundle } from '../api';
import { HISTORY_ACTIONS, type FinanceRequest } from './model';

const DownloadIcon = CONSOLE_ICONS.download;
const EyeIcon = CONSOLE_ICONS.eye;
const ExternalIcon = CONSOLE_ICONS.external;
const FileIcon = CONSOLE_ICONS.file;

const IMAGE_EXTENSIONS = ['png', 'jpg', 'jpeg'];

/** Originals arrive as `ReimbursementOriginalFile`; the preview/download helpers want the material-file shape plus a url. */
export interface OriginalFile extends ReimbursementMaterialFile {
  url: string;
}

export const originalFiles = (bundle: ReimbursementBundle | undefined): OriginalFile[] =>
  (bundle?.originalUrls ?? []) as unknown as OriginalFile[];

const dateTime = (value: unknown): string => {
  if (!value) return '未记录时间';
  const date = new Date(String(value));
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
};

/* ---- material grouping (public/app/shared/reimbursement-groups.js) -------- */

const PAYMENT_TYPES = ['订单截图', '物流截图', '订单和付款截图', '付款截图', '共用付款账单'];

interface MaterialGroup {
  kind: 'expense' | 'common' | 'unassigned';
  expenseItemId: string;
  label: string;
  amountCents?: number;
  files: Array<OriginalFile & { index: number }>;
}

function priority(file: OriginalFile): number {
  if (file.kind === 'invoice') return 0;
  const index = PAYMENT_TYPES.indexOf(file.materialType ?? '');
  return file.kind === 'supporting' && index >= 0 ? index + 1 : PAYMENT_TYPES.length + 1;
}

export function materialGroups(request: FinanceRequest): MaterialGroup[] {
  const groups: MaterialGroup[] = (request.expenseItems ?? []).map((expense) => ({
    kind: 'expense',
    expenseItemId: expense.id,
    label: expense.label ?? '',
    amountCents: expense.amountCents,
    files: [],
  }));
  const common: MaterialGroup = { kind: 'common', expenseItemId: '', label: '整份申请材料', amountCents: request.amountCents, files: [] };
  const unassigned: MaterialGroup = { kind: 'unassigned', expenseItemId: '', label: '关联信息待核查', files: [] };
  for (const [index, file] of originalFiles(request.bundle).entries()) {
    let group = groups.find((entry) => entry.expenseItemId === file.expenseItemId);
    if (!['invoice', 'supporting'].includes(file.kind)) group = unassigned;
    if (!group) group = file.kind === 'supporting' && !file.expenseItemId ? common : unassigned;
    group.files.push({ ...file, index });
  }
  for (const group of [...groups, common, unassigned]) group.files.sort((a, b) => priority(a) - priority(b) || a.index - b.index);
  return [...groups, ...(common.files.length ? [common] : []), ...(unassigned.files.length ? [unassigned] : [])];
}

/* ---- preview ------------------------------------------------------------ */

let activePreview: OverlayController | null = null;

export function closeActivePreview(): void {
  const controller = activePreview;
  activePreview = null;
  void controller?.close();
}

function PreviewBody({ url, name }: { url: string; name: string }) {
  const extension = materialExtension(name);
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  if (IMAGE_EXTENSIONS.includes(extension)) {
    return (
      <div className="rb-finance__preview">
        {failed ? (
          <Notice tone="warning">图片预览暂不可用，请下载原件核对。</Notice>
        ) : (
          <>
            {loaded ? null : (
              <p className="t-caption t-muted" role="status">
                正在加载图片…
              </p>
            )}
            {/* eslint-disable-next-line @next/next/no-img-element -- authenticated material bytes come from /api, not the asset pipeline */}
            <img src={url} alt={name} className="rb-finance__preview-image" loading="eager" decoding="async" onLoad={() => setLoaded(true)} onError={() => setFailed(true)} />
          </>
        )}
      </div>
    );
  }
  if (extension === 'pdf') {
    return (
      <div className="rb-finance__preview">
        <Notice tone="neutral" icon={FileIcon}>
          PDF 原件在新标签页打开，可用浏览器自带的阅读器查看；需要留档请下载原件。
        </Notice>
        <ButtonLink href={url} variant="secondary" icon={ExternalIcon} target="_blank" rel="noopener">
          在新标签打开原件
        </ButtonLink>
      </div>
    );
  }
  return (
    <div className="rb-finance__preview">
      <Notice tone="neutral" icon={FileIcon}>
        Word 材料请下载原件后核对。
      </Notice>
    </div>
  );
}

/** Transient viewing surface → modal kind (NOTES §11.12); no new primitive. */
export function openMaterialPreview(file: { name: string; url: string }, options: { title: string; downloadName?: string }): void {
  closeActivePreview();
  const name = options.downloadName ?? file.name;
  activePreview = openModal({
    title: options.title,
    eyebrow: '原件预览',
    width: 720,
    className: 'rb-finance rb-finance-preview',
    body: <PreviewBody url={file.url} name={name} />,
    footer: (
      <ButtonLink href={file.url} variant="ghost" size="sm" icon={DownloadIcon} download={name}>
        下载原件
      </ButtonLink>
    ),
    onClose: () => {
      activePreview = null;
    },
  });
}

/* ---- originals ---------------------------------------------------------- */

export function BundleMaterials({ request }: { request: FinanceRequest }) {
  const bundle = request.bundle;
  const files = originalFiles(bundle);
  const sources = (bundle?.sources ?? []) as Array<{ startPage?: number; endPage?: number; kind?: string }>;
  const [failure, setFailure] = useState<string | null>(null);
  const urls = useRef(new Set<string>());
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());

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

  const nameOf = useCallback(
    (file: OriginalFile, index: number) => requestMaterialFilename(request, file, index, files),
    [request, files],
  );

  /** Native downloadLink re-saves under the derived name through a blob URL. */
  const download = useCallback(async (file: OriginalFile, name: string, signal: AbortSignal) => {
    setFailure(null);
    try {
      const { blob } = await requestBlob(file.url, { signal });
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
      if (!signal.aborted) setFailure((error as Error).message || '材料下载失败，请刷新后重试。');
    }
  }, []);

  const row = (file: OriginalFile, index: number) => {
    const name = nameOf(file, index);
    const source = sources[index];
    const pages = !source?.startPage ? ' · Word 原件，请下载核对' : ` · 合并页码 ${source.startPage}–${source.endPage}`;
    return (
      <li key={`${file.url}-${index}`} className="rb-finance__file">
        <span className="rb-finance__file-name" title={name}>
          {`${index + 1}. ${name} · ${MATERIAL_KINDS[file.kind as MaterialKind] || '原材料'}${pages}`}
        </span>
        <span className="row-2 row-wrap">
          <Button
            size="sm"
            variant="ghost"
            icon={EyeIcon}
            onClick={() => openMaterialPreview({ name: file.originalName || file.name, url: file.url }, { title: name, downloadName: name })}
          >
            查看原件
          </Button>
          {name === file.name ? (
            <ButtonLink href={file.url} size="sm" variant="ghost" icon={DownloadIcon} download={name}>
              下载原件
            </ButtonLink>
          ) : (
            <DownloadButton size="sm" variant="ghost" icon={DownloadIcon} onDownload={(signal) => download(file, name, signal)}>
              下载原件
            </DownloadButton>
          )}
        </span>
      </li>
    );
  };

  return (
    <section className="stack-3">
      <h3 className="t-h4">{`原始材料（${files.length} 份）`}</h3>
      {sources.some((source) => !source.startPage) ? (
        <p className="t-caption t-muted">未能提取图片的 Word 材料仅保留原件，不包含在合并 PDF 中，请分别下载核对。</p>
      ) : null}
      <div className="stack-4">
        {materialGroups(request).map((group) => (
          <section className="stack-2" key={`${group.kind}-${group.expenseItemId}-${group.label}`}>
            <h4 className="t-h4">
              {`${group.label}${Number.isInteger(group.amountCents) ? ` · ${reimbursementAmount(group.amountCents ?? 0)}` : ''}`}
            </h4>
            {group.kind === 'common' ? <p className="t-caption t-muted">共用材料单独保留，不重复计入各支出项目。</p> : null}
            {group.kind === 'unassigned' ? <Notice tone="warning">缺少可靠关联，请核查或退回补充。</Notice> : null}
            {group.files.length ? (
              <ul className="rb-finance__files">{group.files.map((file) => row(file, file.index))}</ul>
            ) : (
              <p className="t-caption t-muted">此项目未关联材料，请核对是否需要补充。</p>
            )}
          </section>
        ))}
      </div>
      {bundle?.supportingDocxUrl ? (
        <ButtonLink href={bundle.supportingDocxUrl} variant="secondary" size="sm" icon={DownloadIcon}>
          下载 Word 材料
        </ButtonLink>
      ) : null}
      <div aria-live="polite">{failure ? <Notice tone="error">{failure}</Notice> : null}</div>
    </section>
  );
}

/* ---- requestInfo -------------------------------------------------------- */

export function RequestInfo({ request }: { request: FinanceRequest }) {
  const payment = request.paymentRecord;
  return (
    <div className="stack-4">
      <DefinitionList
        items={[
          ['申请编号', request.code],
          ['申请人', request.name],
          ['报销金额', reimbursementAmount(request.amountCents)],
          ['事由', request.purpose],
          ['状态', request.statusLabel ?? request.status],
          ['材料版本', `第 ${request.revision} 版`],
          request.initialAssignment ? ['活动举办校区', request.initialAssignment.campus ?? '未填写'] : null,
          request.initialAssignment ? ['初审人', request.initialAssignment.name ?? '未记录'] : null,
          ['关联活动', request.activityName || (request.activityId ? '已关联活动' : '未关联')],
          ['活动日期', request.expenseDate || '未填写'],
          ['特殊情况说明', request.voucherNote || '未填写'],
          payment ? ['实际打款日期', payment.paidDate ?? '未填写'] : null,
          payment ? ['登记打款金额', reimbursementAmount(payment.amountCents ?? 0)] : null,
          payment ? ['打款登记人员', payment.actor ?? '未记录'] : null,
          payment ? ['打款凭证编号', payment.reference || '未填写'] : null,
        ]}
      />
      {request.expenseItems?.length ? (
        <section className="stack-2">
          <h3 className="t-h4">逐项支出</h3>
          {request.expenseItems.map((item) => (
            <p className="t-secondary" key={item.id}>
              {`${item.category ? `${item.category} · ` : ''}${item.label ?? ''} · ${reimbursementAmount(item.amountCents ?? 0)}${item.note ? ` · ${item.note}` : ''}`}
            </p>
          ))}
        </section>
      ) : null}
      <details className="rb-finance__history">
        <summary className="t-caption">提交与审核记录</summary>
        <div className="stack-2">
          {(request.history ?? []).map((event, index) => (
            <p className="t-caption t-muted" key={`${event.at}-${event.action}-${index}`}>
              {`${dateTime(event.at)} · ${HISTORY_ACTIONS[event.action] || event.action} · ${event.actor || '未记录操作人'} · 第 ${event.revision} 版${event.note ? ` · ${event.note}` : ''}`}
            </p>
          ))}
        </div>
      </details>
    </div>
  );
}

