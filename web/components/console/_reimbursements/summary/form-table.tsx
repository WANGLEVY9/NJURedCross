'use client';

/**
 * The printed-form facsimile and the generated-record body, shared by the
 * preview drawer and the record drawer. PDFs open in a new tab or download
 * through requestBlob; there is no inline canvas renderer (approved deviation).
 */
import { useState } from 'react';
import { REIMBURSEMENT_FORM_FUND_ACCOUNT } from '@njuredcross/shared/reimbursement-form';
import { CONSOLE_ICONS } from '@/components/console/icons';
import { ButtonLink } from '@/components/ui/button';
import { DownloadButton } from '@/components/console/download-button';
import { Notice } from '@/components/ui/notice';
import { reimbursementAmount, type SummaryRecord } from '../api';
import {
  attachmentPagesLabel,
  downloadBinary,
  recordAttachments,
  recordGroups,
  recordRows,
  recordSelections,
} from './model';

const DownloadIcon = CONSOLE_ICONS.download;
const ExternalIcon = CONSOLE_ICONS.external;

export function FormTable({ summary }: { summary: SummaryRecord }) {
  const item = summary.activity;
  const selections = recordSelections(summary);
  const cells = (values: (string | undefined)[], key?: string) => (
    <tr key={key}>
      {values.map((value, index) => (
        <td key={index}>{value ?? ''}</td>
      ))}
    </tr>
  );
  return (
    <div className="rb-summary__form stack-4">
      <h2 className="t-h2">南京大学活动费报销表</h2>
      <p className="t-secondary">{`经办人：${summary.form.handlerName} · 联系电话：${summary.form.handlerPhone} · 填报日期：${summary.form.fillDate}`}</p>
      <table className="rb-summary__meta">
        <tbody>
          {cells(['单位名称', item.unitName, '经费卡号', REIMBURSEMENT_FORM_FUND_ACCOUNT])}
          {cells(['活动名称', item.name, '活动日期', item.date])}
          {cells(['活动人数', String(item.participantCount ?? ''), '活动地点', item.location])}
          <tr>
            <td>开展活动目的及内容</td>
            <td colSpan={3}>{item.description}</td>
          </tr>
        </tbody>
      </table>
      <table className="rb-summary__lines">
        <thead>
          <tr>
            {['支出项目', '金额（元）', '备注'].map((label) => (
              <th key={label} scope="col">
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {recordRows(summary).map((row, index) =>
            cells([row.category ? `${row.category} · ${row.label}` : row.label, (row.amountCents / 100).toFixed(2), row.note], `line-${index}`),
          )}
          {cells(['合计金额', (summary.totalCents / 100).toFixed(2), `大写：${summary.amountUpper}`])}
        </tbody>
      </table>
      <div className="rb-summary__signatures">
        <span>单位负责人审批：</span>
        <span>单位公章：</span>
      </div>
      <details className="rb-summary__details">
        <summary>{`查看 ${selections.length} 笔来源申请`}</summary>
        {selections.map((selection) => (
          <p key={selection.requestId} className="t-secondary">
            {`${selection.code ?? ''} · ${selection.applicant ?? ''} · 第 ${selection.revision} 版 · ${reimbursementAmount(selection.amountCents ?? 0)}`}
          </p>
        ))}
      </details>
    </div>
  );
}

export function MaterialDirectory({ record }: { record: SummaryRecord }) {
  const groups = recordGroups(record);
  if (!groups.length) return null;
  const selections = recordSelections(record);
  const attachments = recordAttachments(record);
  return (
    <section className="stack-3 rb-summary__directory">
      <p className="t-secondary">材料与报销表条目顺序一致；项目内依次为发票、订单及付款、其他材料。共用材料只附一次，Word 原件另附。</p>
      <details className="rb-summary__details">
        <summary>{`查看按项目材料目录（${groups.length} 组）`}</summary>
        {groups.map((group, index) => {
          const selection = selections.find((item) => item.requestId === group.requestId);
          const attachment = attachments.find((item) => item.requestId === group.requestId && item.groupIndex === group.groupIndex);
          return (
            <p key={`${group.requestId}-${group.groupIndex ?? index}`} className="t-secondary">
              {`${selection?.code ?? ''} · ${selection?.applicant ?? ''} · ${group.label ?? ''} · ${attachmentPagesLabel(attachment, group)}`}
            </p>
          );
        })}
      </details>
    </section>
  );
}

export function UnmergedLinks({ record }: { record: SummaryRecord }) {
  const files = record.unmergedAttachments ?? [];
  const [failure, setFailure] = useState<string | null>(null);
  if (!files.length) return null;
  return (
    <section className="stack-3 rb-summary__unmerged">
      <p className="t-secondary">{`另有 ${files.length} 份 Word 原件，不在合并 PDF 内，请分别下载并随汇总材料一同保存。`}</p>
      {files.map((file) => (
        <DownloadButton
          key={file.url}
          variant="ghost"
          icon={DownloadIcon}
          onDownload={async (signal) => {
            setFailure(null);
            try {
              await downloadBinary(file.url, file.name, signal);
            } catch (error) {
              if (!signal.aborted) setFailure((error as Error).message || '原件下载未完成，请重试。');
            }
          }}
        >
          {file.name}
        </DownloadButton>
      ))}
      {failure ? (
        <div aria-live="polite">
          <Notice tone="error">{failure}</Notice>
        </div>
      ) : null}
    </section>
  );
}

export function RecordBody({ record }: { record: SummaryRecord }) {
  const [failure, setFailure] = useState<string | null>(null);
  const statusText =
    record.protocolVersion === 2
      ? record.status === 'approved'
        ? '活动终审已通过，待实际打款。'
        : record.status === 'returned'
          ? '本批材料已退回初审，此文件保留为历史版本。'
          : '完整 PDF 已生成供核对，尚未终审通过。'
      : `汇总已生成：${record.code}，不登记付款。`;
  const download = async (url: string, name: string, signal: AbortSignal) => {
    setFailure(null);
    try {
      await downloadBinary(url, name, signal);
    } catch (error) {
      if (!signal.aborted) setFailure((error as Error).message || '下载未完成，请重试。');
    }
  };
  return (
    <div className="stack-4">
      <Notice tone={record.status === 'draft' ? 'neutral' : 'success'}>{statusText}</Notice>
      <div className="row-3 row-wrap">
        <DownloadButton variant="secondary" icon={DownloadIcon} onDownload={(signal) => download(record.formUrl, `${record.code}-活动报销表.pdf`, signal)}>
          下载活动报销表
        </DownloadButton>
        <DownloadButton variant="primary" icon={DownloadIcon} onDownload={(signal) => download(record.packetUrl, `${record.code}-材料包.pdf`, signal)}>
          {record.unmergedAttachments?.length ? '下载 PDF 材料合集' : '下载完整材料包'}
        </DownloadButton>
      </div>
      {record.outstanding?.length ? (
        <Notice tone="warning">{`本批未纳入：${record.outstanding.map((item) => item.code).join('、')}。请确认这些申请的处理进度。`}</Notice>
      ) : null}
      {record.duplicateMaterials?.length ? (
        <Notice tone="warning">{`存在 ${record.duplicateMaterials.length} 组相同材料，请核对是否重复申报。`}</Notice>
      ) : null}
      <MaterialDirectory record={record} />
      <UnmergedLinks record={record} />
      <div className="row-3 row-wrap">
        <ButtonLink href={record.packetUrl} target="_blank" rel="noopener" variant="ghost" icon={ExternalIcon}>
          在新标签页打开材料包 PDF
        </ButtonLink>
      </div>
      {failure ? (
        <div aria-live="polite">
          <Notice tone="error" title="下载未完成">
            {failure}
          </Notice>
        </div>
      ) : null}
      <details className="rb-summary__details">
        <summary>查看汇总明细与来源</summary>
        <FormTable summary={record} />
        {recordGroups(record).length
          ? null
          : recordAttachments(record).map((source, index) => (
              <p key={`${source.requestId}-${index}`} className="t-secondary">
                {`${recordSelections(record).find((selection) => selection.requestId === source.requestId)?.code ?? ''} · ${
                  source.startPage ? `材料包第 ${source.startPage}–${source.endPage} 页` : '仅有 Word 原件，请分别下载'
                }`}
              </p>
            ))}
      </details>
    </div>
  );
}