'use client';

/**
 * 服务记录手机卡列表 —— 原生 `pages/service-records.js`（37 行）。
 *
 * 原生是 `recordTable`（`console/lib.js:109` = `dataTable({pageSize:25, mobileCards:true})`）
 * 的薄包装；React 侧对应冻结原语 `DataTable`，分页 / 键盘行导航 / 手机卡投影都由它承担。
 *
 * 选择态由调用方持有（`selected` / `onSelect`），所以**不开 `selectable`**：
 * DataTable 的内建选择是另一份真相，开了会与批量操作条脱节。行高亮改由
 * `.service-mobile-records tr:has([data-state='checked'])` 表达（见 CSS 交接）。
 */
import { useMemo } from 'react';
import { ChevronRight } from 'lucide-react';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/controls';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import type { ServiceRecordRow, ServiceRecordTableProps } from './service-contract';

/** 原生 badge 只有 success/warning/error/info/accent 变体，pending/waiting 落到中性底。 */
const TONE: Record<ServiceRecordRow['tone'], BadgeTone> = {
  success: 'success',
  error: 'error',
  neutral: 'neutral',
  pending: 'neutral',
  waiting: 'neutral',
};

const COLUMNS: DataTableColumn<ServiceRecordRow>[] = [
  {
    key: 'name',
    label: '志愿者',
    strong: true,
    sortable: false,
    render: (row) => (
      <div className="stack-1">
        <strong>{row.name}</strong>
        <span className="t-caption">{row.studentId}</span>
        {row.context ? <span className="t-caption">{row.context}</span> : null}
      </div>
    ),
  },
  {
    key: 'status',
    label: '状态',
    sortable: false,
    render: (row) => <Badge tone={TONE[row.tone]}>{row.status}</Badge>,
  },
  {
    key: 'hours',
    label: '志愿时长',
    sortable: false,
    render: (row) => (
      <div className="stack-1">
        <span>{`服务 ${row.hours.serviceHours ?? 0} 小时`}</span>
        <span className="t-caption">{`培训 ${row.hours.trainingHours ?? 0} · 交通 ${row.hours.travelHours ?? 0}`}</span>
      </div>
    ),
  },
];

const keyOf = (row: ServiceRecordRow): string => row.id;

export function ServiceRecordTable({ rows, selected, open, onSelect, busy = false }: ServiceRecordTableProps) {
  const list = useMemo(() => [...rows], [rows]);

  return (
    <DataTable<ServiceRecordRow>
      className="service-mobile-records"
      columns={COLUMNS}
      rows={list}
      getKey={keyOf}
      searchable={false}
      pageSize={25}
      mobileCards
      onRowClick={open}
      buildRowAction={(row) => (
        <div className="row-between row-wrap">
          {row.enabled ? (
            <Checkbox
              label="选择"
              checked={selected.has(row.id)}
              disabled={busy}
              aria-label={`选择${row.name}`}
              onCheckedChange={(checked) => onSelect(row.id, checked === true)}
            />
          ) : (
            <span className="t-caption">{row.note || ''}</span>
          )}
          <Button variant="ghost" size="sm" iconAfter={ChevronRight} onClick={() => open(row)}>
            {row.action}
          </Button>
        </div>
      )}
    />
  );
}