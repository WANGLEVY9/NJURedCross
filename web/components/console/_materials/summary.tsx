'use client';

/**
 * 物资中心 · 概览（S1 独占）
 *
 * 逐字对应 materials-preview.js:866-906（renderSummary / syncSummary）。
 * 服务端算术一律读 payload：只有「待出库」没有服务端统计字段，
 * 必须前端按 applicationActions().canCheckout 重算（spec §3.1）。
 */
import { useEffect, useRef, type ReactElement } from 'react';
import { applicationActions } from '@njuredcross/shared/materials-model';
import * as fmt from '@njuredcross/shared/format';
import { CONSOLE_ICONS, FALLBACK_ICON } from '@/components/console/icons';
import { SummaryMetric } from '@/components/ui/async-region';
import { MetricRow } from '@/components/ui/metric';
import { StatusIndicator } from '@/components/ui/status-indicator';
import { cn } from '@/lib/cn';
import type { ApplicationFilter, InventoryHealthFilter, MaterialsSnapshot, MaterialsTab } from './model';

const AlertIcon = CONSOLE_ICONS.alert ?? FALLBACK_ICON;
const ArrowRightIcon = CONSOLE_ICONS.arrowRight ?? FALLBACK_ICON;

export interface MaterialsSummaryProps {
  snapshot: MaterialsSnapshot;
  tab: MaterialsTab;
  applicationFilter: ApplicationFilter;
  inventoryHealth: InventoryHealthFilter;
  navigate: (tab: MaterialsTab, filter?: string) => void;
}

interface CardSpec {
  key: ApplicationFilter;
  label: string;
  count: number;
  alert: boolean;
  hint: string;
}

/**
 * Metric 只接受 MetricProps，不透传 aria-*；而 aria-pressed 是迁移后唯一的
 * 「当前筛选」无障碍信号（spec §3.1 / MP:899-906）。这里保留冻结原语渲染卡片，
 * 由外层容器补写两个 ARIA 属性，不重造 metric  markup。
 */
function ActionCard({
  label,
  count,
  hint,
  alert,
  active,
  onClick,
}: {
  label: string;
  count: number;
  hint: string;
  alert: boolean;
  active: boolean;
  onClick: () => void;
}) {
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const button = wrapRef.current?.querySelector('button');
    if (!button) return;
    button.setAttribute('aria-label', `${label} ${count} 单，${hint}`);
    button.setAttribute('aria-pressed', String(active));
  }, [label, count, hint, active]);

  return (
    <div className="mt-action-card" ref={wrapRef}>
      <SummaryMetric
        label={label}
        value={count}
        unit="单"
        tone={alert ? 'error' : ''}
        className={cn('material-action-card', active && 'is-active')}
        hint={<StatusIndicator label={hint} tone={alert ? 'error' : 'info'} />}
        onClick={onClick}
      />
    </div>
  );
}

export function MaterialsSummary({
  snapshot,
  tab,
  applicationFilter,
  inventoryHealth,
  navigate,
}: MaterialsSummaryProps): ReactElement {
  const { stats } = snapshot;
  const cards: CardSpec[] = [
    { key: 'pending', label: '待审批', count: stats.pendingCount, alert: true, hint: '处理借用审批' },
    {
      key: 'checkout',
      label: '待出库',
      count: snapshot.applications.filter((item) => applicationActions(item).canCheckout).length,
      alert: false,
      hint: '备货并登记出库',
    },
    { key: 'borrowed', label: '借出中', count: stats.borrowedCount, alert: false, hint: '查看归还进度' },
    { key: 'overdue', label: '逾期未还', count: stats.overdueCount, alert: true, hint: '跟进逾期归还' },
  ];
  const lowActive = tab === 'inventory' && inventoryHealth === 'low';
  const meta = `理论总量 ${fmt.int(stats.totalInitialQuantity)} 件 · 差额 ${fmt.signed(stats.totalDifference)} 件${
    stats.disabledQuantity ? ` · 含停用 ${fmt.int(stats.disabledQuantity)} 件` : ''
  }`;

  return (
    <section className="mt-summary material-dashboard-summary" aria-label="物资管理概览">
      <MetricRow columns={4}>
        {cards.map((card) => (
          <ActionCard
            key={card.key}
            label={card.label}
            count={card.count}
            hint={card.hint}
            alert={card.alert}
            active={tab === 'applications' && applicationFilter === card.key}
            onClick={() => navigate('applications', card.key)}
          />
        ))}
      </MetricRow>
      <div className="mt-stock-summary material-stock-summary">
        <dl className="mt-stock-data material-stock-data">
          <div>
            <dt className="t-caption t-muted">库存品类</dt>
            <dd className="t-secondary"><b className="t-data">{fmt.int(stats.categoryCount)}</b> 种</dd>
          </div>
          <div>
            <dt className="t-caption t-muted">台账库存</dt>
            <dd className="t-secondary"><b className="t-data">{fmt.int(stats.totalCurrentQuantity)}</b> 件</dd>
          </div>
        </dl>
        <p className="t-caption t-muted mt-stock-meta material-stock-meta">{meta}</p>
        <button
          type="button"
          className={cn('material-low-stock mt-low-stock', lowActive && 'is-active')}
          data-filter="low"
          aria-pressed={lowActive}
          aria-label={`低库存预警 ${fmt.int(stats.lowStockCount)} 项，查看物资`}
          onClick={() => navigate('inventory', 'low')}
        >
          <span className="row-2">
            <AlertIcon aria-hidden className="size-3.5" />
            <span>低库存预警</span>
          </span>
          <span className="mt-low-stock__value t-data">{`${fmt.int(stats.lowStockCount)} 项`}</span>
          <span className="t-caption t-muted">查看物资</span>
          <ArrowRightIcon aria-hidden className="size-3.5" />
        </button>
      </div>
    </section>
  );
}