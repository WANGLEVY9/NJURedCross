'use client';

/**
 * 活动终审 / 报销单记录 (reimbursement-finance.js:169-203). Both are flat
 * browse surfaces — one row per activity — so they use the frozen `DataTable`.
 */
import { useMemo } from 'react';
import { Button, ButtonLink } from '@/components/ui/button';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { EmptyState } from '@/components/ui/empty-state';
import { CONSOLE_ICONS } from '@/components/console/icons';
import { reimbursementAmount } from '../api';
import { batchLabel } from './finance-api';
import { openMaterialPreview } from './materials';
import {
  FINANCE_STAGES,
  batchReceivedCents,
  filterItems,
  sumCents,
  summaryHref,
  type FinanceActivity,
  type FinanceBatch,
  type FinanceFilters,
  type FinanceItem,
  type FinancePayload,
} from './model';

const InboxIcon = CONSOLE_ICONS.inbox;

export interface ActivityRow {
  id: string;
  name: string;
  category: string;
  date: string;
  items: FinanceItem[];
  activity?: FinanceActivity;
  batches: FinanceBatch[];
  totalCents: number;
  initialCount: number;
  finalCount: number;
  progress: string;
  submitted: string;
  receivedCents: number;
  paidCount: number;
  paidCents: number;
}

/** Native builds the map from filtered items, then appends item-less activities. */
export function activityRows(payload: FinancePayload, filters: FinanceFilters, records: boolean): ActivityRow[] {
  const items = filterItems(payload.items, filters);
  const buckets = new Map<string, FinanceItem[]>();
  for (const row of items) {
    const bucket = buckets.get(row.activityId);
    if (bucket) bucket.push(row);
    else buckets.set(row.activityId, [row]);
  }
  if (!records && !filters.state) {
    const needle = filters.search.trim().toLocaleLowerCase();
    for (const activity of payload.activities) {
      if (
        !activity.catalogSource &&
        !buckets.has(activity.id) &&
        (!filters.category || (activity.category || '未分类') === filters.category) &&
        (!filters.activity || activity.id === filters.activity) &&
        (!needle || `${activity.name} ${activity.category || ''}`.toLocaleLowerCase().includes(needle))
      ) {
        buckets.set(activity.id, []);
      }
    }
  }
  return [...buckets].map(([id, rows]) => {
    const activity = payload.activities.find((entry) => entry.id === id);
    const batches = payload.batches.filter((batch) => batch.activity.id === id);
    const approved = batches.filter((batch) => batch.status === 'approved');
    return {
      id,
      name: activity?.name || rows[0]?.activity || '未关联活动',
      category: activity?.category || '未分类',
      date: activity?.date || '—',
      items: rows,
      activity,
      batches,
      totalCents: sumCents(rows),
      initialCount: rows.filter((row) => ['pending', 'initial_returned', 'returned'].includes(row.status)).length,
      finalCount: rows.filter((row) => row.canSummarize).length,
      progress: FINANCE_STAGES.map(({ value, label }) => {
        const count = rows.filter((row) => row.status === value).length;
        return count ? `${label} ${count}` : '';
      })
        .filter(Boolean)
        .join(' · '),
      submitted: approved.length ? `${approved.filter((batch) => batch.funding?.submittedDate).length}/${approved.length} 批已登记` : '尚未终审',
      receivedCents: batchReceivedCents(approved),
      paidCount: rows.filter((row) => row.status === 'paid').length,
      paidCents: sumCents(rows, 'paidCents'),
    };
  });
}

const EMPTY = <EmptyState icon={InboxIcon} title="暂无报销活动记录" description="暂无报销活动记录；申请提交后自动出现。" />;

export function ActivitiesTable({
  rows,
  canEdit,
  onEdit,
  onCreate,
}: {
  rows: ActivityRow[];
  canEdit: boolean;
  onEdit: (activity: FinanceActivity) => void;
  onCreate: () => void;
}) {
  const columns = useMemo<DataTableColumn<ActivityRow>[]>(
    () => [
      {
        key: 'name',
        label: '活动名称',
        strong: true,
        value: (row) => row.name,
        render: (row) => (
          <span className="rb-finance__clamp" title={row.name}>
            {row.name}
          </span>
        ),
      },
      { key: 'category', label: '活动类别', value: (row) => row.category },
      { key: 'date', label: '活动日期', value: (row) => row.date },
      { key: 'count', label: '条目数', align: 'right', value: (row) => row.items.length },
      { key: 'total', label: '申请总额', align: 'right', value: (row) => row.totalCents, render: (row) => reimbursementAmount(row.totalCents) },
      { key: 'initial', label: '待初审', align: 'right', value: (row) => row.initialCount },
      { key: 'final', label: '待终审', align: 'right', value: (row) => row.finalCount },
      {
        key: 'actions',
        label: '操作',
        sortable: false,
        className: 'rb-finance__ops-cell',
        render: (row) => (
          <span className="rb-finance__ops">
            <ButtonLink size="sm" variant="secondary" href={summaryHref(row.id)}>
              进入活动终审
            </ButtonLink>
            {canEdit && row.activity ? (
              <Button size="sm" variant="ghost" onClick={() => onEdit(row.activity as FinanceActivity)}>
                编辑活动
              </Button>
            ) : null}
          </span>
        ),
      },
    ],
    [canEdit, onEdit],
  );

  return (
    <DataTable
      className="rb-finance__grid"
      rows={rows}
      getKey={(row) => row.id}
      columns={columns}
      searchable={false}
      countLabel={(count) => `${count} 个活动`}
      empty={EMPTY}
      actions={
        canEdit ? (
          <Button variant="secondary" onClick={onCreate}>
            新建报销活动
          </Button>
        ) : null
      }
    />
  );
}

export function RecordsTable({ rows, canEdit, canPay, onFunding }: { rows: ActivityRow[]; canEdit: boolean; canPay: boolean; onFunding: (batch: FinanceBatch) => void }) {
  const columns = useMemo<DataTableColumn<ActivityRow>[]>(
    () => [
      {
        key: 'name',
        label: '活动名称',
        strong: true,
        value: (row) => row.name,
        render: (row) => (
          <span className="rb-finance__clamp" title={row.name}>
            {row.name}
          </span>
        ),
      },
      { key: 'category', label: '活动类别', value: (row) => row.category },
      { key: 'count', label: '条目数', align: 'right', value: (row) => row.items.length },
      { key: 'total', label: '申请总额', align: 'right', value: (row) => row.totalCents, render: (row) => reimbursementAmount(row.totalCents) },
      { key: 'progress', label: '进程', value: (row) => row.progress },
      { key: 'submitted', label: '材料提交', value: (row) => row.submitted },
      { key: 'received', label: '经费到账', align: 'right', value: (row) => row.receivedCents, render: (row) => reimbursementAmount(row.receivedCents) },
      {
        key: 'paid',
        label: '打款进度',
        align: 'right',
        value: (row) => row.paidCents,
        render: (row) => `${row.paidCount}/${row.items.length} 项 · ${reimbursementAmount(row.paidCents)}`,
      },
      {
        key: 'batches',
        label: '报销单记录',
        sortable: false,
        render: (row) => (
          <details className="rb-finance__batches">
            <summary className="t-caption">{`${row.batches.length} 份材料记录`}</summary>
            <div className="stack-3 rb-finance__batch-list">
              {row.batches.map((batch) => (
                <div className="stack-2" key={batch.id}>
                  <b className="t-secondary">{`${batch.code} · ${reimbursementAmount(batch.totalCents)} · ${batchLabel(batch)}`}</b>
                  <p className="t-caption t-muted">
                    {`材料提交：${batch.funding?.submittedDate || '待登记'} · 到账：${batch.funding?.receivedDate || '待登记'}${
                      batch.funding?.receivedDate ? ` / ${reimbursementAmount(batch.funding.receivedCents ?? 0)}` : ''
                    }`}
                  </p>
                  <span className="row-2 row-wrap rb-finance__batch-actions">
                    {batch.status === 'draft' && canEdit ? (
                      <ButtonLink size="sm" variant="primary" href={summaryHref(row.id, batch.id)}>
                        继续终审
                      </ButtonLink>
                    ) : null}
                    {batch.status === 'approved' && canPay ? (
                      <Button size="sm" variant="secondary" onClick={() => onFunding(batch)}>
                        材料／到账登记
                      </Button>
                    ) : null}
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => openMaterialPreview({ name: `${batch.code}.pdf`, url: batch.packetUrl ?? '' }, { title: `${batch.activity.name} · ${batch.code}` })}
                    >
                      查看材料
                    </Button>
                    <ButtonLink size="sm" variant="ghost" href={batch.formUrl ?? ''} download>
                      下载报销表
                    </ButtonLink>
                    <ButtonLink size="sm" variant="ghost" href={batch.packetUrl ?? ''} download>
                      下载材料包
                    </ButtonLink>
                  </span>
                </div>
              ))}
            </div>
          </details>
        ),
      },
    ],
    [canEdit, canPay, onFunding],
  );

  return <DataTable className="rb-finance__grid" rows={rows} getKey={(row) => row.id} columns={columns} searchable={false} countLabel={(count) => `${count} 个活动`} empty={EMPTY} />;
}