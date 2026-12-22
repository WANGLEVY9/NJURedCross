'use client';

/**
 * The grouped expense grid (reimbursement-finance.js:113-168).
 *
 * `DataTable` is the house grid for flat browse surfaces, but it cannot express
 * `scope="rowgroup"` header rows with their own tri-state select box, so this
 * table keeps the same contract by hand: keyed rows (a poll never rebuilds the
 * DOM), writes only through drawers, and horizontal scroll inside its own
 * container rather than the page.
 *
 * Operations column hierarchy (presentation only — the action set, permission
 * gates and handlers are the native contract): the status-driven next step is
 * the emphasized small button (待终审 → 活动终审, payments → 登记打款 / 到账登记,
 * otherwise 查看材料), 退回初审 stays a directly visible row button (the
 * final-return regression clicks it without opening a menu), and the remaining
 * secondary actions live in the house ObjectMenu overflow. The column is
 * right-aligned with a fixed width so polling never shifts the layout.
 */
import { Fragment, useEffect, useRef } from 'react';
import { CONSOLE_ICONS } from '@/components/console/icons';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { Button, ButtonLink } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { ObjectMenu } from '@/components/ui/object-menu';
import type { MenuItem } from '@/components/ui/overlay';
import { reimbursementAmount } from '../api';
import { financeRowKey, sumCents, summaryHref, type FinanceBatch, type FinanceGroup, type FinanceItem, type FinanceView } from './model';
import { openMaterialPreview } from './materials';

const InboxIcon = CONSOLE_ICONS.inbox;
const EyeIcon = CONSOLE_ICONS.eye;
const EditIcon = CONSOLE_ICONS.edit;

const ITEM_LABELS = ['', '活动名称', '支出项目', '申请金额', '活动类别', '状态', '申请人', '活动日期', '操作'];
const PAYMENT_LABELS = ['', '活动', '支出项目', '申请人', '原申请金额', '核定金额', '实际应付', '状态', '操作'];

/** Fixed column widths (table-layout: fixed) keep money/date/ops from jittering. */
const COLUMN_CLASS: Readonly<Record<string, string>> = {
  申请金额: 'rb-finance__money-col',
  原申请金额: 'rb-finance__money-col',
  核定金额: 'rb-finance__money-col',
  实际应付: 'rb-finance__money-col',
  活动类别: 'rb-finance__category-col',
  状态: 'rb-finance__status-col',
  申请人: 'rb-finance__person-col',
  活动日期: 'rb-finance__date-col',
  操作: 'rb-finance__ops-col',
};

interface Cell {
  label: string;
  text?: string;
  money?: boolean;
  status?: boolean;
  clamp?: boolean;
  date?: boolean;
}

const STATUS_TONE: Record<string, BadgeTone> = {
  pending: 'neutral',
  final_pending: 'accent',
  initial_returned: 'warning',
  returned: 'warning',
  approved: 'info',
  paid: 'success',
};

export function PickBox({
  rows,
  label,
  picked,
  canPick,
  onPick,
}: {
  rows: readonly FinanceItem[];
  label: string;
  picked: ReadonlySet<string>;
  canPick: (row: FinanceItem) => boolean;
  onPick: (keys: string[], next: boolean) => void;
}) {
  const ref = useRef<HTMLInputElement | null>(null);
  const eligible = rows.filter(canPick);
  const keys = eligible.map(financeRowKey);
  const checked = keys.length > 0 && keys.every((key) => picked.has(key));
  const partial = keys.some((key) => picked.has(key));

  useEffect(() => {
    if (ref.current) ref.current.indeterminate = !checked && partial;
  }, [checked, partial]);

  return (
    <input
      ref={ref}
      type="checkbox"
      className="rb-finance__pick"
      checked={checked}
      disabled={!eligible.length}
      aria-label={label}
      onChange={(event) => onPick(keys, event.target.checked)}
    />
  );
}

export interface ItemsTableProps {
  view: FinanceView;
  groups: FinanceGroup[];
  count: number;
  picked: ReadonlySet<string>;
  canPick: (row: FinanceItem) => boolean;
  onPick: (keys: string[], next: boolean) => void;
  permissions: { edit?: boolean; pay?: boolean };
  batches: FinanceBatch[];
  onShowRequest: (requestId: string, code: string) => void;
  onEditRequest: (requestId: string) => void;
  onReturnRequest: (requestId: string) => void;
  onPay: (rows: FinanceItem[]) => void;
  onFunding: (batch: FinanceBatch) => void;
}

export function ItemsTable({
  view,
  groups,
  count,
  picked,
  canPick,
  onPick,
  permissions,
  batches,
  onShowRequest,
  onEditRequest,
  onReturnRequest,
  onPay,
  onFunding,
}: ItemsTableProps) {
  const payments = view === 'payments';
  const labels = payments ? PAYMENT_LABELS : ITEM_LABELS;
  const moneyKey = payments ? 'payableCents' : 'amountCents';

  if (!count) {
    return <EmptyState icon={InboxIcon} title="当前筛选没有条目。" description="可以调整活动、处理状态或搜索条件，或刷新获取最新支出条目。" />;
  }

  const operations = (row: FinanceItem) => {
    const archive = batches.find((batch) => batch.id === row.summaryId);
    const showMaterials = () =>
      archive
        ? openMaterialPreview({ name: `${archive.code}.pdf`, url: archive.packetUrl ?? '' }, { title: `${row.label} · 终审归档材料` })
        : onShowRequest(row.requestId, row.code);
    const materials = (variant: 'secondary' | 'ghost') => (
      <Button key="materials" size="sm" variant={variant} onClick={showMaterials}>
        查看材料
      </Button>
    );

    // Same else-if chain as native: pay → funding → final-review actions.
    if (payments && row.canPay && permissions.pay) {
      return [
        <Button key="pay" size="sm" variant="primary" onClick={() => onPay([row])}>
          登记打款
        </Button>,
        materials('ghost'),
      ];
    }
    if (payments && archive && permissions.pay) {
      return [
        <Button key="funding" size="sm" variant="secondary" onClick={() => onFunding(archive)}>
          到账登记
        </Button>,
        materials('ghost'),
      ];
    }
    if (row.canSummarize && permissions.edit) {
      const menuItems: MenuItem[] = [{ label: '查看材料', icon: EyeIcon, onSelect: showMaterials }];
      if (!payments) menuItems.push({ label: '修改信息', icon: EditIcon, onSelect: () => onEditRequest(row.requestId) });
      return [
        <ButtonLink key="summary" size="sm" variant="primary" href={summaryHref(row.activityId)}>
          活动终审
        </ButtonLink>,
        <Button key="return" size="sm" variant="ghost" onClick={() => onReturnRequest(row.requestId)}>
          退回初审
        </Button>,
        <ObjectMenu key="more" items={menuItems} label={`${row.label}的更多操作`} />,
      ];
    }
    // 待申请人补充等其余状态：查看材料就是下一步，作为唯一主操作突出。
    return [materials('secondary')];
  };

  return (
    <div className="rb-finance__table-scroll table-wrap" tabIndex={0} role="region" aria-label="报销条目表，可横向滚动查看">
      <table className="rb-finance__table" data-view={view}>
        <thead>
          <tr>
            {labels.map((label, index) => (
              <th key={label || `select-${index}`} scope="col" className={index === 0 ? 'rb-finance__pick-col' : COLUMN_CLASS[label]}>
                {label ? label : <span className="sr-only">选择</span>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {groups.map((group) => (
            <Fragment key={group.key || 'flat'}>
              {group.key ? (
                <tr className="rb-finance__group">
                  <th colSpan={labels.length} scope="rowgroup">
                    <span className="rb-finance__group-bar">
                      <PickBox rows={group.rows} label={group.selectLabel} picked={picked} canPick={canPick} onPick={onPick} />
                      <span className="rb-finance__group-label" title={group.label}>
                        {group.label}
                      </span>
                      <span className="rb-finance__group-count t-caption t-muted">
                        {`${group.rows.length} 项 · ${reimbursementAmount(sumCents(group.rows, moneyKey))}`}
                      </span>
                    </span>
                  </th>
                </tr>
              ) : null}
              {group.rows.map((row) => {
                const key = financeRowKey(row);
                const cells: Cell[] = payments
                  ? [
                      { label: '活动', text: row.activity, clamp: true },
                      { label: '支出项目', text: row.label, clamp: true },
                      { label: '申请人', text: row.applicant, clamp: true },
                      { label: '原申请金额', text: reimbursementAmount(row.amountCents), money: true },
                      { label: '核定金额', text: reimbursementAmount(row.approvedCents ?? 0), money: true },
                      { label: '实际应付', text: reimbursementAmount(row.payableCents ?? 0), money: true },
                      { label: '状态', status: true },
                    ]
                  : [
                      { label: '活动名称', text: row.activity, clamp: true },
                      { label: '支出项目', text: row.label, clamp: true },
                      { label: '申请金额', text: reimbursementAmount(row.amountCents), money: true },
                      { label: '活动类别', text: row.activityCategory, clamp: true },
                      { label: '状态', status: true },
                      { label: '申请人', text: row.applicant, clamp: true },
                      { label: '活动日期', text: row.expenseDate || '—', date: true },
                    ];
                return (
                  <tr key={key} data-finance-item={row.itemId} data-finance-request={row.requestId} data-selected={picked.has(key) || undefined}>
                    <td className="rb-finance__pick-col">
                      <PickBox rows={[row]} label={`选择${row.label}`} picked={picked} canPick={canPick} onPick={onPick} />
                    </td>
                    {cells.map((cell) =>
                      cell.status ? (
                        <td key={cell.label} className="rb-finance__status" data-status={row.status} data-label={cell.label}>
                          <Badge tone={STATUS_TONE[row.status] ?? 'neutral'}>{row.statusLabel}</Badge>
                        </td>
                      ) : (
                        <td key={cell.label} data-label={cell.label} className={cell.money ? 'rb-finance__money' : cell.date ? 'rb-finance__date' : undefined}>
                          {cell.clamp ? (
                            <span className="rb-finance__clamp" title={cell.text}>
                              {cell.text}
                            </span>
                          ) : (
                            cell.text
                          )}
                        </td>
                      ),
                    )}
                    <td className="rb-finance__ops-col">
                      <span className="rb-finance__ops">{operations(row)}</span>
                    </td>
                  </tr>
                );
              })}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}