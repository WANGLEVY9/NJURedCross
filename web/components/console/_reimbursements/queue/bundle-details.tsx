'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { currentMaterialName, materialExtension, type MaterialKind } from '@njuredcross/shared/reimbursement-files';
import { invoiceCheckSummary } from '@njuredcross/shared/invoice-checks';
import { reimbursementCrossChecks } from '@njuredcross/shared/reimbursement-cross-checks';
import { CONSOLE_ICONS } from '@/components/console/icons';
import { Button, ButtonLink } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { openModal, type OverlayController } from '@/components/ui/overlay';
import { requestBlob, type ErrorLike } from '@/lib/api';
import { reimbursementAmount } from '../api';
import { useCheckState, type InvoiceChecks } from './checks';
import {
  analysisFeedback,
  amountText,
  invoiceFieldLabels,
  invoicePages,
  materialGroups,
  materialKindLabel,
  originalFileName,
  type BundleSource,
  type FieldReading,
  type MaterialFile,
  type PageAnalysis,
  type QueueBundle,
  type QueueRequest,
  type Verdict,
} from './model';
import { DetailList, Disclosure, VerificationBadge } from './bits';

const DownloadIcon = CONSOLE_ICONS.download;
const EyeIcon = CONSOLE_ICONS.eye;
const ExternalIcon = CONSOLE_ICONS.external;
const FileIcon = CONSOLE_ICONS.file;

const IMAGE_EXTENSIONS = ['png', 'jpg', 'jpeg'];

interface PageEntry {
  source?: BundleSource;
  result: PageAnalysis;
  pageNumber: number;
  sourceName: string;
}

interface AnalysisRow {
  key: string;
  label: string;
  expenseItemId: string;
  amountScope?: 'order' | 'item';
  amount?: Verdict;
  name?: Verdict;
  amountCents?: number;
  invoiceCents?: number | null;
  paymentCents?: number | null;
  referenceCents?: number | null;
  names?: string[];
  evidence?: { name: string; materialType?: string; fields: FieldReading[] }[];
  pages: PageEntry[];
}

let activePreview: OverlayController | null = null;

function closeActivePreview(): void {
  const controller = activePreview;
  activePreview = null;
  void controller?.close();
}

function OriginalSurface({ file, name }: { file: MaterialFile; name: string }) {
  const extension = materialExtension(file.originalName || file.name);
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  if (IMAGE_EXTENSIONS.includes(extension)) {
    return (
      <div className="rb-queue__preview-body">
        {failed ? (
          <Notice tone="warning">图片预览暂不可用，请下载原件核对。</Notice>
        ) : (
          <>
            {loaded ? null : (
              <p className="t-caption t-muted" role="status">
                正在加载图片…
              </p>
            )}
            {/* eslint-disable-next-line @next/next/no-img-element -- private material bytes come from /api, not the asset pipeline; next/image would rewrite the URL and re-optimise an original */}
            <img
              src={file.url}
              alt={name}
              className="rb-queue__preview-image"
              loading="eager"
              decoding="async"
              onLoad={() => setLoaded(true)}
              onError={() => setFailed(true)}
            />
          </>
        )}
      </div>
    );
  }
  if (extension === 'pdf') {
    return (
      <div className="rb-queue__preview-body">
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
    <div className="rb-queue__preview-body">
      <Notice tone="neutral" icon={FileIcon}>
        Word 材料请下载原件后核对。
      </Notice>
    </div>
  );
}

/** Object URLs and preview overlays must not outlive the drawer (native detail.dispose()). */
function usePreviewResources() {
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
  const track = useCallback((url: string) => {
    urls.current.add(url);
    const timer = setTimeout(() => {
      URL.revokeObjectURL(url);
      urls.current.delete(url);
      timers.current.delete(timer);
    }, 1000);
    timers.current.add(timer);
    return url;
  }, []);
  return track;
}

function InvoicePage({ entry }: { entry: PageEntry }) {
  const { result } = entry;
  const fields = result.invoice?.fields;
  return (
    <section className="rb-queue__invoice" aria-label="六项发票信息">
      <h4 className="t-h4 text-ink">{`第 ${entry.pageNumber} 页 · ${entry.sourceName}`}</h4>
      <p className="t-caption t-muted">{result.buyer?.message || '抬头需人工核对'}</p>
      <p className="t-caption t-muted">{result.seal?.message || '红章需人工核对'}</p>
      <DetailList
        rows={Object.entries(invoiceFieldLabels).map(([key, label]) => {
          const field = fields?.[key];
          const value =
            field?.state === 'extracted'
              ? field.value
              : field?.state === 'conflict'
                ? '有多个候选值，请核对原件'
                : result.seal?.state === 'waiting'
                  ? '正在识别，请稍候'
                  : '未可靠识别，请核对原件';
          return [label, value || '未可靠识别，请核对原件'] as [string, string];
        })}
      />
    </section>
  );
}

function PageEvidence({ entry }: { entry: PageEntry }) {
  const fields = Object.values(entry.result.invoice?.fields || {}).filter((field): field is FieldReading => Boolean(field?.evidence));
  if (!fields.length && !entry.result.textSnippet) return null;
  return (
    <div className="stack-2">
      {fields.map((field, index) => (
        <p className="t-caption t-muted" key={`${field.label}-${index}`}>
          {`${field.label} · ${field.method === 'pdf-text' ? 'PDF 文字层' : '本地 OCR'}：${field.evidence}`}
        </p>
      ))}
      {entry.result.textSnippet ? <pre className="rb-queue__ocr">{entry.result.textSnippet}</pre> : null}
    </div>
  );
}

function CrossCheckEvidence({ row }: { row: AnalysisRow }) {
  if (!row.amount) return null;
  return (
    <section className="stack-3">
      <h4 className="t-h4 text-ink">跨材料核对依据</h4>
      <DetailList
        rows={[
          ['填写物资名', row.label],
          ['订单物资名', row.names?.join('；') || '未可靠识别'],
          ['申报金额', amountText(row.amountCents)],
          ['发票合计', amountText(row.invoiceCents)],
          ['实付款金额', amountText(row.paymentCents)],
          ['取较低值', Number.isSafeInteger(row.referenceCents) ? reimbursementAmount(row.referenceCents as number) : '待核对'],
        ]}
      />
      <p className="t-caption t-muted">{row.amount.message}</p>
      <p className="t-caption t-muted">{row.name?.message}</p>
      {(row.evidence || []).map((entry, index) => (
        <section className="stack-2" key={`${entry.name}-${index}`}>
          <b className="t-secondary text-ink">{`${entry.name} · ${entry.materialType || '发票'}`}</b>
          {entry.fields.length ? (
            entry.fields.map((field, position) => (
              <p className="t-caption t-muted" key={`${field.label}-${position}`}>
                {`${field.state === 'extracted' ? field.value : '未可靠识别'} · ${field.evidence || '未定位到明确字段'}`}
              </p>
            ))
          ) : (
            <p className="t-caption t-muted">尚无可靠识别结果，请查看原件。</p>
          )}
        </section>
      ))}
    </section>
  );
}

function AnalysisItem({ row, bundle, state, analyses }: { row: AnalysisRow; bundle: QueueBundle; state: ReturnType<typeof useCheckState>; analyses: PageAnalysis[] }) {
  const invoices = row.pages.map((entry) => entry.result);
  const waiting = invoices.some((result) => result.seal?.state === 'waiting');
  const titleState =
    invoices.length && invoices.every((result) => result.buyer?.state === 'matched')
      ? 'matched'
      : invoices.some((result) => result.buyer?.state === 'different')
        ? 'different'
        : waiting
          ? 'pending'
          : 'unknown';
  const sealState = invoices.length && invoices.every((result) => result.seal?.state === 'candidate') ? 'matched' : waiting ? 'pending' : 'unknown';
  const amountState = row.amount?.state === 'unknown' && !state?.complete ? 'pending' : row.amount?.state || 'unknown';
  const nameState = row.name?.state === 'unknown' && !state?.complete ? 'pending' : row.name?.state || 'unknown';
  const numberCounts = new Map<string, number>();
  for (const source of bundle.sources.filter((entry) => entry.kind !== 'supporting')) {
    const numbers = new Set(
      analyses
        .filter((result) => result.page >= (source.startPage ?? 0) && result.page <= (source.endPage ?? 0))
        .map((result) => result.invoice?.fields?.invoiceNumber)
        .filter((field): field is FieldReading => field?.state === 'extracted')
        .map((field) => field.value || ''),
    );
    for (const number of numbers) numberCounts.set(number, (numberCounts.get(number) || 0) + 1);
  }
  const duplicate = invoices.some((result) => (numberCounts.get(result.invoice?.fields?.invoiceNumber?.value || '') ?? 0) > 1);
  const separate =
    bundle.separateExpenseIds?.includes(row.expenseItemId) ||
    bundle.sources.some(
      (source) =>
        source.kind === 'invoice' &&
        source.expenseItemId === row.expenseItemId &&
        analyses.some((result) => result.page >= (source.startPage ?? 0) && result.page <= (source.endPage ?? 0) && result.buyer?.state === 'different'),
    );
  return (
    <article className="rb-queue__verify-item">
      <b className="rb-queue__verify-name t-secondary text-ink">{row.label}</b>
      <div className="rb-queue__verify-badges">
        <VerificationBadge
          label={titleState === 'matched' ? '抬头正确' : titleState === 'pending' ? '抬头核验中' : '抬头待核对'}
          state={titleState}
          message="购买方抬头应为南京大学"
        />
        <VerificationBadge
          label={sealState === 'matched' ? '疑似红章已检出' : sealState === 'pending' ? '红章核验中' : '红章待核对'}
          state={sealState}
          message="检测结果不能证明印章真实性"
        />
        <VerificationBadge
          label={
            !duplicate && amountState === 'matched'
              ? row.amountScope === 'order'
                ? '订单总额正确'
                : '金额正确'
              : !duplicate && amountState === 'pending'
                ? '金额核验中'
                : '金额待核对'
          }
          state={duplicate ? 'different' : amountState}
          message={row.amount?.message || '缺少可靠关联信息'}
        />
        <VerificationBadge
          label={
            nameState === 'matched'
              ? '物资名正确'
              : nameState === 'not-applicable'
                ? '本类别无需物资名核验'
                : nameState === 'pending'
                  ? '物资名核验中'
                  : '物资名待核对'
          }
          state={nameState}
          message={row.name?.message || '缺少可靠关联信息'}
        />
      </div>
      {row.amountScope === 'order' ? <p className="t-caption t-muted">已按整单合计核验，各物品的金额分摊仍须人工确认。</p> : null}
      {separate ? <Notice tone="warning">非南京大学抬头，不计入学校报销。请按实际渠道另行处理。</Notice> : null}
      {bundle.taxMismatchExpenseIds?.includes(row.expenseItemId) ? <Notice tone="warning">南京大学发票的纳税人识别号不符，请核对原件。</Notice> : null}
      {duplicate ? <Notice tone="error">发票号码重复，请核对是否重复上传。</Notice> : null}
      <Disclosure summary="查看识别详情">
        <CrossCheckEvidence row={row} />
        {row.pages.map((entry, index) => (
          <div className="stack-3" key={`${entry.result.page}-${index}`}>
            <InvoicePage entry={entry} />
            <PageEvidence entry={entry} />
          </div>
        ))}
      </Disclosure>
    </article>
  );
}

export function BundleDetails({
  request,
  checks,
  originalsFirst = true,
  mergedFirst = false,
}: {
  request: QueueRequest;
  checks: InvoiceChecks | null;
  originalsFirst?: boolean;
  mergedFirst?: boolean;
}) {
  const bundle = request.bundle;
  const state = useCheckState(checks, bundle.id);
  const trackUrl = usePreviewResources();
  const [pending, setPending] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const bundleRef = useRef(bundle);
  useEffect(() => {
    bundleRef.current = bundle;
  });
  useEffect(() => {
    checks?.ensure(bundleRef.current);
  }, [checks, bundle.id]);

  const analyses = state?.analyses ?? [];
  const pages: PageEntry[] = invoicePages(bundle).map((page) => {
    const source = bundle.sources.find((entry) => page >= (entry.startPage ?? 0) && page <= (entry.endPage ?? 0));
    const check = source?.checks?.find((entry) => entry.page === page - (source.startPage ?? 0) + 1);
    const result: PageAnalysis =
      analyses.find((entry) => entry.page === page) ||
      ({
        page,
        buyer: check || { state: 'unknown' },
        seal: { state: 'waiting', message: '正在等待图像检查' },
        invoice: check?.invoice,
      } as PageAnalysis);
    return {
      source,
      result,
      pageNumber: originalsFirst ? result.sourcePage || page - (source?.startPage ?? 0) + 1 : page,
      sourceName: currentMaterialName(source?.name || result.sourceName || '发票', (source?.kind || 'invoice') as MaterialKind),
    };
  });
  const groups = reimbursementCrossChecks(request, bundle, analyses);
  const rows: AnalysisRow[] = groups.length
    ? groups.map((group) => ({
        key: group.expenseItemId,
        label: group.label || '',
        expenseItemId: group.expenseItemId,
        amountScope: group.amountScope,
        amount: group.amount,
        name: group.name,
        amountCents: group.amountCents,
        invoiceCents: group.invoiceCents,
        paymentCents: group.paymentCents,
        referenceCents: group.referenceCents,
        names: group.names,
        evidence: group.evidence,
        pages: pages.filter(
          (entry) =>
            (request.materialRulesVersion === 1 && request.singleOrderConfirmed) || entry.source?.expenseItemId === group.expenseItemId,
        ),
      }))
    : pages.map((entry, index) => ({
        key: `page-${index}`,
        label: entry.sourceName,
        expenseItemId: `page-${index}`,
        pages: [entry],
      }));
  const summary = !state || !state.pageCount || !state.complete || state.errors.length ? invoiceCheckSummary(state) : '';
  const feedback = analysisFeedback(bundle, state);

  const openPreview = useCallback(
    (file: MaterialFile, name: string) => {
      closeActivePreview();
      activePreview = openModal({
        title: name,
        eyebrow: '原件预览',
        width: 720,
        className: 'rb-queue rb-queue__preview',
        body: <OriginalSurface file={file} name={name} />,
        footer: (
          <ButtonLink href={file.url} variant="ghost" size="sm" icon={DownloadIcon} download={name}>
            下载原件
          </ButtonLink>
        ),
        onClose: () => {
          activePreview = null;
        },
      });
    },
    [],
  );

  const renameDownload = useCallback(
    async (file: MaterialFile, name: string) => {
      setPending(file.url);
      setFailure(null);
      try {
        const { blob } = await requestBlob(file.url);
        const url = trackUrl(URL.createObjectURL(blob));
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = name;
        document.body.append(anchor);
        anchor.click();
        anchor.remove();
      } catch (error) {
        setFailure((error as ErrorLike)?.message || '材料下载失败，请刷新后重试。');
      } finally {
        setPending(null);
      }
    },
    [trackUrl],
  );

  const originalRow = (file: MaterialFile, index: number) => {
    const source = bundle.sources[index];
    const name = originalFileName(request, bundle, file, index);
    const suffix = !source?.startPage
      ? ' · Word 原件，请下载核对'
      : bundle.refreshMergedLayout
        ? ''
        : ` · 合并页码 ${source.startPage}–${source.endPage}`;
    const renamed = name !== file.name;
    return (
      <li className="rb-queue__file" key={`${file.url}-${index}`}>
        <span className="rb-queue__file-name t-secondary" title={name}>
          {`${index + 1}. ${name} · ${materialKindLabel(file.kind)}${suffix}`}
        </span>
        <span className="rb-queue__file-actions">
          <Button variant="ghost" size="sm" icon={EyeIcon} onClick={() => openPreview(file, name)}>
            查看原件
          </Button>
          {renamed ? (
            <Button variant="ghost" size="sm" icon={DownloadIcon} loading={pending === file.url} onClick={() => void renameDownload(file, name)}>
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
  };

  const originals =
    request && originalsFirst ? (
      <div className="stack-4">
        {materialGroups(request).map((group) => (
          <section className="stack-2" key={`${group.kind}-${group.expenseItemId}-${group.label}`}>
            <h4 className="t-h4 text-ink">
              {`${group.label}${Number.isInteger(group.amountCents) ? ` · ${reimbursementAmount(group.amountCents as number)}` : ''}`}
            </h4>
            {group.kind === 'common' ? <p className="t-caption t-muted">共用材料单独保留，不重复计入各支出项目。</p> : null}
            {group.kind === 'unassigned' ? <Notice tone="warning">缺少可靠关联，请核查或退回补充。</Notice> : null}
            {group.files.length ? (
              <ul className="rb-queue__files">{group.files.map((file) => originalRow(file, file.index))}</ul>
            ) : (
              <p className="t-caption t-muted">此项目未关联材料，请核对是否需要补充。</p>
            )}
          </section>
        ))}
      </div>
    ) : (
      <ul className="rb-queue__files">{bundle.originalUrls.map((file, index) => originalRow(file, index))}</ul>
    );

  const mergedName = bundle.mergedName || '报销材料合并.pdf';
  const mergedFile: MaterialFile = {
    name: mergedName,
    url: bundle.mergedUrl || '',
    kind: (bundle.sources.length === 1 ? bundle.sources[0].kind : 'legacy') as MaterialKind,
  };
  const mergedDownloadName = originalFileName(request, bundle, mergedFile, -1);
  const downloadStatus = (
    <div aria-live="polite">{failure ? <Notice tone="error">{failure}</Notice> : null}</div>
  );

  const header = (
    <div className="rb-queue__bundle-head">
      <p className="t-secondary text-ink-secondary">
        {originalsFirst || bundle.refreshMergedLayout
          ? `${bundle.sources.length} 份原材料 · 第 ${request.revision || 1} 版`
          : `${bundle.sources.length} 份原材料 · 合并后 ${bundle.pageCount} 页`}
      </p>
      {bundle.supportingDocxUrl ? (
        <ButtonLink href={bundle.supportingDocxUrl} variant="secondary" size="sm" icon={DownloadIcon} download={bundle.supportingDocxName || undefined}>
          下载 Word 材料
        </ButtonLink>
      ) : null}
      {(!originalsFirst || mergedFirst) && bundle.mergedUrl ? (
        <ButtonLink href={bundle.mergedUrl} variant="secondary" size="sm" icon={DownloadIcon} download={mergedDownloadName}>
          下载合并 PDF
        </ButtonLink>
      ) : null}
    </div>
  );

  const preview =
    originalsFirst && !mergedFirst ? null : bundle.mergedUrl ? (
      <section className="rb-queue__merged">
        <Notice tone="neutral" icon={FileIcon}>
          {`${mergedName} · 合并后 ${bundle.pageCount} 页。合并 PDF 由服务端以附件形式返回，请在浏览器阅读器中打开核对。`}
        </Notice>
        <ButtonLink href={bundle.mergedUrl} variant="secondary" icon={ExternalIcon} target="_blank" rel="noopener">
          在新标签打开合并 PDF
        </ButtonLink>
      </section>
    ) : (
      <p className="t-secondary text-ink-secondary">本申请只有 Word 材料，请下载原件核对。</p>
    );

  const analysis = (
    <section className="stack-3">
      <h3 className="t-h4 text-ink">报销材料提取</h3>
      {summary ? (
        <p className="t-secondary text-ink-secondary" aria-live="polite">
          {summary}
        </p>
      ) : null}
      <div className="stack-3">
        {rows.map((row) => (
          <AnalysisItem key={row.key} row={row} bundle={bundle} state={state} analyses={analyses} />
        ))}
        {feedback.map((entry) => (
          <Notice tone="error" key={`${entry.type}-${entry.page}`}>
            {entry.message}
          </Notice>
        ))}
      </div>
    </section>
  );

  const originalSection = (
    <section className="stack-3">
      <h3 className="t-h4 text-ink">{`原始材料（${bundle.sources.length} 份）`}</h3>
      {bundle.sources.some((source) => !source.startPage) ? (
        <p className="t-caption t-muted">未能提取图片的 Word 材料仅保留原件，不包含在合并 PDF 中，请分别下载核对。</p>
      ) : null}
      {originals}
      {downloadStatus}
    </section>
  );

  return (
    <div className="stack-4 rb-queue__bundle">
      {header}
      {mergedFirst ? preview : null}
      {analysis}
      {originalSection}
      {!mergedFirst && !originalsFirst ? preview : null}
    </div>
  );
}