'use client';

/**
 * 逐条导入结果 —— `showcase.js:228-257`（链接提取）与 `:190-207`（批量上传）。
 *
 * D21：`showcaseApi.extract/manual/batch` 已在 api 层把 `ok:false` 的部分成功
 * 还原成 payload（`_outreach/api.ts:84-94`），所以这里**只看 imported/failed/skipped**，
 * 绝不判 `payload.ok`。结果留在页面上，不是只发一条 toast。
 *
 * 两个变体的差异照抄原生：提取面板全量回显并带「含封面 / 正文图 N 张」明细与
 * skipped 说明；批量面板 imported/failed 各只列前 12 条，但标题给出总数。
 * 原生失败徽章写 `danger`，`BadgeTone` 没有该值 → `error`（SPEC §6.3）。
 */
import { AlertTriangle, Check, CheckCircle2, Info } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Notice } from '@/components/ui/notice';
import type { ShowcaseImportResult, ShowcaseImportRow } from '../model';
import { SHOWCASE_BATCH_RESULT_LIMIT } from './api-limits';

function importedDetail(row: ShowcaseImportRow, variant: 'extract' | 'batch'): string {
  if (variant === 'batch') return row.group || '';
  return `${row.group || '未分类'}${row.hasCover ? ' · 含封面' : ''}${row.bodyCount ? ` · 正文图 ${row.bodyCount} 张` : ''}`;
}

function ResultGroup({
  heading,
  rows,
  total,
  limit,
  tone,
  render,
}: {
  heading: string;
  rows: ShowcaseImportRow[];
  total: number;
  limit: number;
  tone: 'success' | 'error';
  render: (row: ShowcaseImportRow) => { title: string; detail: string };
}) {
  const shown = limit ? rows.slice(0, limit) : rows;
  const Icon = tone === 'success' ? Check : AlertTriangle;
  return (
    <div className="stack-2">
      <p className="t-label">{`${heading}（${total}）`}</p>
      <div className="stack-1">
        {shown.map((row, index) => {
          const { title, detail } = render(row);
          return (
            <div className="row-3 row-wrap" key={`${title}-${index}`}>
              <Badge tone={tone} icon={Icon}>
                {tone === 'success' ? '成功' : '失败'}
              </Badge>
              <span className={tone === 'success' ? 't-body t-strong' : 't-body'}>{title}</span>
              {detail ? <span className="t-caption t-faint">{detail}</span> : null}
            </div>
          );
        })}
      </div>
      {limit && total > limit ? <p className="t-caption t-faint">{`仅显示前 ${limit} 条。`}</p> : null}
    </div>
  );
}

export function ImportResults({ payload, variant }: { payload: ShowcaseImportResult; variant: 'extract' | 'batch' }) {
  const imported = payload.imported ?? [];
  const failed = payload.failed ?? [];
  const tone = failed.length ? 'warning' : imported.length ? 'success' : 'neutral';
  const Icon = failed.length ? AlertTriangle : imported.length ? CheckCircle2 : Info;
  const limit = variant === 'batch' ? SHOWCASE_BATCH_RESULT_LIMIT : 0;

  return (
    <div className={variant === 'batch' ? 'stack-2' : 'stack-3'} data-slot="showcase-results">
      <Notice tone={tone} icon={Icon}>
        {payload.message || (variant === 'batch' ? '上传完成。' : '导入完成。')}
      </Notice>
      {imported.length ? (
        <ResultGroup
          heading="成功导入"
          rows={imported}
          total={imported.length}
          limit={limit}
          tone="success"
          render={(row) => ({ title: row.title || '', detail: importedDetail(row, variant) })}
        />
      ) : null}
      {failed.length ? (
        <ResultGroup
          heading="失败"
          rows={failed}
          total={failed.length}
          limit={limit}
          tone="error"
          render={(row) => ({ title: row.title || row.url || '(未知)', detail: row.error || '' })}
        />
      ) : null}
      {variant === 'extract' && payload.skipped ? (
        <p className="t-caption t-faint">{`${payload.skipped} 条因重复或缺少标题/链接被跳过。`}</p>
      ) : null}
    </div>
  );
}