'use client';

/**
 * 我的报销申请 — port of native reimbursements.js:359-376.
 *
 * Columns are the native five: 物资名称 / 状态 / 活动名称 / 金额 / 材料与操作.
 * The grid is browse-only (NOTES §3): 查看材料 opens the detail drawer, and
 * 补充后重提 is a write that leaves the grid and switches the page's form
 * region — it never edits a cell in place.
 *
 * Rows are keyed by request id, so a refresh updates incrementally and keeps
 * focus, selection and scroll (the native full rebuild is the gap DataTable
 * closes). `mobileCards` is a deliberate improvement over native's always
 * horizontally-scrolling table: at phone widths the same five fields become a
 * card, so nothing has to be dragged sideways.
 */
import { useMemo } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button, ButtonLink } from '@/components/ui/button';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { EmptyState } from '@/components/ui/empty-state';
import { shellIcon } from '@/components/shell/icons';
import {
  reimbursementAmount,
  requestActivityName,
  requestTitle,
  statusTone,
  supplementRequirement,
  type ReimbursementActivity,
  type ReimbursementRequest,
} from './model';
import { openRequestDetailDrawer } from './request-detail';

const FileIcon = shellIcon('file');
const EyeIcon = shellIcon('eye');
const DownloadIcon = shellIcon('download');
const EditIcon = shellIcon('edit');

export interface RequestTableProps {
  requests: ReimbursementRequest[];
  activities: readonly ReimbursementActivity[];
  onSupplement: (request: ReimbursementRequest) => void;
  /** Set while a supplement is running so the row action reflects the state. */
  supplementId?: string | null;
  submitting: boolean;
}

export function RequestTable({ requests, activities, onSupplement, supplementId = null, submitting }: RequestTableProps) {
  const columns = useMemo<DataTableColumn<ReimbursementRequest>[]>(
    () => [
      {
        key: 'title',
        label: '物资名称',
        strong: true,
        value: (row) => requestTitle(row),
        render: (row) => {
          const requirement = supplementRequirement(row);
          return (
            <span className="rb-row-title">
              <span className="rb-row-title__text">{requestTitle(row)}</span>
              {requirement ? <span className="t-caption rb-row-title__return">{requirement}</span> : null}
            </span>
          );
        },
      },
      {
        key: 'status',
        label: '状态',
        tight: true,
        value: (row) => row.statusLabel,
        render: (row) => <Badge tone={statusTone(row.status)}>{row.statusLabel}</Badge>,
      },
      {
        key: 'activityName',
        label: '活动名称',
        value: (row) => requestActivityName(row, activities),
        render: (row) => requestActivityName(row, activities),
      },
      {
        key: 'amountCents',
        label: '金额',
        align: 'right',
        mono: true,
        value: (row) => row.amountCents,
        render: (row) => reimbursementAmount(row.amountCents),
      },
      {
        key: 'actions',
        label: '材料与操作',
        sortable: false,
        className: 'rb-row-actions-cell',
        render: (row) => (
          <span className="rb-row-actions">
            <Button variant="ghost" size="sm" icon={EyeIcon} onClick={() => openRequestDetailDrawer(row)}>
              查看材料
            </Button>
            {row.bundle?.supportingDocxUrl ? (
              <ButtonLink href={row.bundle.supportingDocxUrl} variant="secondary" size="sm" icon={DownloadIcon}>
                下载 Word 材料
              </ButtonLink>
            ) : null}
            {row.status === 'returned' ? (
              <Button
                variant="secondary"
                size="sm"
                icon={EditIcon}
                aria-pressed={supplementId === row.id}
                disabled={submitting}
                onClick={() => onSupplement(row)}
              >
                补充后重提
              </Button>
            ) : null}
          </span>
        ),
      },
    ],
    [activities, onSupplement, supplementId, submitting],
  );

  return (
    <DataTable<ReimbursementRequest>
      className="rb-table"
      columns={columns}
      rows={requests}
      getKey={(row) => row.id}
      searchable={false}
      mobileCards
      countLabel={(count) => `${count} 条申请`}
      empty={
        <EmptyState
          icon={FileIcon}
          title="暂无报销申请"
          description="提交后可在这里查看审核进度和补充意见。"
        />
      }
    />
  );
}