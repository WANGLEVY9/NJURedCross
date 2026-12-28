'use client';

/**
 * 支出条目与材料顺序 grid — reimbursement-summary.js:153. Ordering applies to
 * both the printed form and the attachment packet; settlement edits require a
 * reason. Rows are keyed so focus survives reloads (DataTable contract).
 */
import { financeRowKey } from '@njuredcross/shared/reimbursement-finance-contract';
import type { CrossCheckGroup } from '@njuredcross/shared/reimbursement-cross-checks';
import { Button } from '@/components/ui/button';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { Field, type FieldHandle } from '@/components/ui/field';
import { reimbursementAmount } from '../api';
import type { QueueRequest } from '../queue/model';
import { checkText, rowChecks, rowLimit, settlementDraft, type SettlementDraft, type SummaryRow } from './model';

export function OrderTable({
  rows,
  requests,
  crossChecks,
  selected,
  drafts,
  useWorkspace,
  activityReview,
  mayGenerate,
  onToggle,
  onSettlement,
  onMove,
  onMaterials,
  onReturn,
  onEditRequest,
  registerControl,
}: {
  rows: SummaryRow[];
  requests: QueueRequest[];
  crossChecks: Map<string, CrossCheckGroup[]>;
  selected: Set<string>;
  drafts: Record<string, SettlementDraft>;
  useWorkspace: boolean;
  activityReview: boolean;
  mayGenerate: boolean;
  onToggle: (row: SummaryRow, checked: boolean) => void;
  onSettlement: (key: string, patch: Partial<SettlementDraft>) => void;
  onMove: (index: number, direction: -1 | 1) => void;
  onMaterials: (row: SummaryRow) => void;
  onReturn: (row: SummaryRow) => void;
  onEditRequest: (row: SummaryRow) => void;
  registerControl: (name: string, handle: FieldHandle | null) => void;
}) {
  const requestById = new Map(requests.map((request) => [request.id, request]));
  const indexByKey = new Map(rows.map((row, index) => [financeRowKey(row), index]));

  const columns: DataTableColumn<SummaryRow>[] = [
    {
      key: 'choose',
      label: '纳入',
      sortable: false,
      tight: true,
      render: (row) => (
        <input
          type="checkbox"
          className="rb-summary__choose"
          checked={selected.has(financeRowKey(row))}
          aria-label={`纳入${row.label}`}
          onChange={(event) => onToggle(row, event.target.checked)}
        />
      ),
    },
    { key: 'position', label: '顺序', sortable: false, tight: true, value: (row) => (indexByKey.get(financeRowKey(row)) ?? 0) + 1 },
    { key: 'label', label: '支出项目', sortable: false, strong: true, value: (row) => row.label },
    { key: 'applicant', label: '申请人', sortable: false, value: (row) => row.applicant },
    { key: 'amountCents', label: '原申请金额', sortable: false, align: 'right', mono: true, value: (row) => reimbursementAmount(row.amountCents) },
    {
      key: 'settlement',
      label: '核定金额（元）',
      sortable: false,
      className: 'rb-summary__settlement-cell',
      render: (row) => {
        const key = financeRowKey(row);
        const draft = settlementDraft(row, drafts, key);
        return (
          <Field
            ref={(handle) => registerControl(`amount-${key}`, handle)}
            label={`${row.label}核定金额`}
            labelHidden
            name={`summary-amount-${key}`}
            type="number"
            min={0}
            max={rowLimit(row) / 100}
            step=".01"
            value={draft.amount}
            readOnly={!useWorkspace}
            onInput={(event) => onSettlement(key, { amount: event.target.value })}
          />
        );
      },
    },
    {
      key: 'reason',
      label: '核定原因',
      sortable: false,
      className: 'rb-summary__reason-cell',
      render: (row) => {
        const key = financeRowKey(row);
        const draft = settlementDraft(row, drafts, key);
        return (
          <Field
            ref={(handle) => registerControl(`reason-${key}`, handle)}
            label={`${row.label}核定原因`}
            labelHidden
            name={`summary-reason-${key}`}
            maxLength={300}
            placeholder="金额减少时必填原因"
            value={draft.reason}
            disabled={!useWorkspace}
            onInput={(event) => onSettlement(key, { reason: event.target.value })}
          />
        );
      },
    },
    {
      key: 'checks',
      label: '核验提示',
      sortable: false,
      className: 'rb-summary__checks-cell',
      render: (row) => {
        const request = requestById.get(row.requestId);
        const group = crossChecks.get(row.requestId)?.find((entry) => entry.expenseItemId === row.itemId);
        return (
          <div className="rb-summary__checks">
            {rowChecks(row, request, group).map((check) => (
              <span key={check.label} className={`rb-summary__check is-${check.state}`}>
                {checkText(check)}
              </span>
            ))}
          </div>
        );
      },
    },
    {
      key: 'materials',
      label: '材料',
      sortable: false,
      tight: true,
      render: (row) => (
        <Button variant="ghost" size="sm" onClick={() => onMaterials(row)}>
          查看材料
        </Button>
      ),
    },
    {
      key: 'tools',
      label: '条目操作',
      sortable: false,
      render: (row) => {
        const index = indexByKey.get(financeRowKey(row)) ?? 0;
        return (
          <div className="rb-summary__row-tools">
            <div className="row-1">
              <Button variant="ghost" size="sm" aria-label={`上移${row.label}`} disabled={index === 0} onClick={() => onMove(index, -1)}>
                上移
              </Button>
              <Button variant="ghost" size="sm" aria-label={`下移${row.label}`} disabled={index === rows.length - 1} onClick={() => onMove(index, 1)}>
                下移
              </Button>
            </div>
            <div className="row-1">
              {activityReview && mayGenerate ? (
                <Button variant="secondary" size="sm" onClick={() => onReturn(row)}>
                  退回初审
                </Button>
              ) : null}
              {useWorkspace && mayGenerate ? (
                <Button variant="ghost" size="sm" onClick={() => onEditRequest(row)}>
                  修改信息
                </Button>
              ) : null}
            </div>
          </div>
        );
      },
    },
  ];

  return (
    <DataTable
      className="rb-summary__order"
      columns={columns}
      rows={rows}
      getKey={financeRowKey}
      searchable={false}
      countLabel={(count) => `${count} 项支出`}
    />
  );
}