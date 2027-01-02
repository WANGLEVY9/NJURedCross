'use client';

/**
 * Reimbursement ledger — port of public/app/console/pages/reimbursement-ledger.js
 * (107 lines). Read-only audit table plus the Excel / ZIP export panel.
 *
 * Native semantics kept: the `workflow.ledger` availability branch, the
 * final/view gate on the export panel, the eight ledger status options, the five
 * server-side filters, the `++sequence` guard (here `useAsyncRegion`), the three
 * totals, the 登记打款 row action and the `reimbursement-created` subscription.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { FINANCE_TABS, financeAccessNotice } from '@njuredcross/shared/reimbursement-finance-contract';
import { CONSOLE_ICONS } from '@/components/console/icons';
import { ConsoleLink } from '@/components/console/console-link';
import { Button, buttonVariants } from '@/components/ui/button';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { Field } from '@/components/ui/field';
import { MetricRow } from '@/components/ui/metric';
import { Notice } from '@/components/ui/notice';
import { PageHead, Panel } from '@/components/ui/panel';
import { SkeletonRows } from '@/components/ui/skeleton';
import { SummaryMetric, useAsyncRegion } from '@/components/ui/async-region';
import { observePageResources, timeBrowserPhase } from '@/lib/telemetry';
import type { ApiError } from '@/lib/api';
import {
  may,
  reimbursementAmount,
  reimbursementsApi,
  type ReimbursementActivityRecord,
  type ReimbursementConfig,
} from './api';
import { asRequest, type QueueRequest } from './queue/model';
import { PaymentDrawer } from './queue/payment-drawer';
import { useMaterialChanges } from './queue/sync';
import { LedgerExportPanel } from './ledger/export-panel';
import {
  LEDGER_STATUS_OPTIONS,
  asLedgerPayload,
  filtersFromParams,
  filtersQuery,
  filtersQueryString,
  rowAmount,
  totalLines,
  type LedgerFilters,
  type LedgerPayload,
  type LedgerRow,
} from './ledger/model';

const RefreshIcon = CONSOLE_ICONS.refresh;
const TableIcon = CONSOLE_ICONS.table;
const ROUTE = '/console/reimbursements/ledger';
const MATERIAL_TYPES = ['reimbursement-created'];
/** Native reloads on the control's `change` event; typing gets a short debounce. */
const SEARCH_DELAY = 400;
const EMPTY_ROWS: LedgerRow[] = [];

interface Bootstrap {
  config: ReimbursementConfig;
  activities: ReimbursementActivityRecord[];
}

const rowKey = (row: LedgerRow): string => row.id;
const messageOf = (error: unknown, fallback: string): string => (error as ApiError | null)?.message || fallback;

export function ReimbursementLedger() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const [filters, setFilters] = useState<LedgerFilters>(() => filtersFromParams(params));
  const [searchDraft, setSearchDraft] = useState(filters.search);
  const [paying, setPaying] = useState<QueueRequest | null>(null);
  const [payError, setPayError] = useState<string | null>(null);
  const filtersRef = useRef(filters);
  const availableRef = useRef(false);
  const painted = useRef(false);

  const loadBootstrap = useCallback(async (): Promise<Bootstrap> => {
    const config = await reimbursementsApi.config();
    if (financeAccessNotice(config, 'ledger')) return { config, activities: [] };
    const payload = await reimbursementsApi.activities();
    return { config, activities: payload.activities ?? [] };
  }, []);
  const bootstrap = useAsyncRegion<Bootstrap>({ load: loadBootstrap });

  const loadLedger = useCallback(async () => {
    const selected = filtersRef.current;
    const payload = asLedgerPayload(await reimbursementsApi.ledger(filtersQuery(selected)));
    return { selected, payload };
  }, []);
  const ledger = useAsyncRegion<{ selected: LedgerFilters; payload: LedgerPayload }>({ load: loadLedger, lazy: true });
  const reloadLedger = ledger.reload;
  const ensureLedger = ledger.ensureLoaded;

  const workflow = bootstrap.data?.config.workflow;
  const accessNotice = bootstrap.data ? financeAccessNotice(bootstrap.data.config, 'ledger') : '';
  const available = Boolean(bootstrap.data && !accessNotice);
  const enabled = may(workflow, 'final') || may(workflow, 'view');

  const applyFilters = useCallback(
    (next: LedgerFilters) => {
      filtersRef.current = next;
      setFilters(next);
      void reloadLedger();
    },
    [reloadLedger],
  );

  useEffect(() => {
    availableRef.current = available;
    if (available) ensureLedger();
  }, [available, ensureLedger]);

  // Filters stay URL-addressable so a filtered ledger survives reload and sharing.
  useEffect(() => {
    const next = filtersQueryString(filters);
    if (next === params.toString()) return;
    router.replace(next ? `${pathname}?${next}` : pathname, { scroll: false });
  }, [filters, params, pathname, router]);

  // Back/forward restores the URL, so the table must follow it. `router.replace`
  // above never fires popstate, which keeps this from racing the write effect.
  useEffect(() => {
    const restore = () => {
      const next = filtersFromParams(new URLSearchParams(window.location.search));
      filtersRef.current = next;
      setFilters(next);
      setSearchDraft(next.search);
      if (availableRef.current) void reloadLedger();
    };
    window.addEventListener('popstate', restore);
    return () => window.removeEventListener('popstate', restore);
  }, [reloadLedger]);

  const commitSearch = useCallback(() => {
    if (searchDraft === filtersRef.current.search) return;
    applyFilters({ ...filtersRef.current, search: searchDraft });
  }, [searchDraft, applyFilters]);

  useEffect(() => {
    if (searchDraft === filtersRef.current.search) return;
    // Enter and blur may have committed this draft before the timer fires.
    const timer = window.setTimeout(commitSearch, SEARCH_DELAY);
    return () => window.clearTimeout(timer);
  }, [searchDraft, commitSearch]);

  const refresh = useCallback(() => {
    if (availableRef.current) void reloadLedger();
  }, [reloadLedger]);
  useMaterialChanges(refresh, MATERIAL_TYPES);

  useEffect(() => observePageResources(), []);
  useEffect(() => {
    if (painted.current || !ledger.loaded) return;
    painted.current = true;
    void timeBrowserPhase(
      ROUTE,
      'paint',
      () =>
        new Promise<void>((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
        }),
    );
  }, [ledger.loaded]);

  const activityOptions = useMemo(
    () => [
      { value: '', label: '全部活动' },
      ...(bootstrap.data?.activities ?? []).map((activity) => ({ value: activity.id, label: activity.name })),
    ],
    [bootstrap.data],
  );

  const openPayment = useCallback(async (row: LedgerRow): Promise<void> => {
    setPayError(null);
    try {
      const details = await reimbursementsApi.requestDetails(row.id);
      setPaying(asRequest(details.request));
    } catch (error) {
      setPayError(messageOf(error, '申请详情读取失败，请稍后重试。'));
    }
  }, []);

  const columns = useMemo<DataTableColumn<LedgerRow>[]>(
    () => [
      { key: 'code', label: '申请编号', mono: true, strong: true },
      { key: 'applicant', label: '申请人' },
      { key: 'activity', label: '活动' },
      { key: 'amount', label: '金额', align: 'right', value: (row) => row.amount, render: (row) => rowAmount(row) },
      { key: 'status', label: '状态' },
      { key: 'expenseDate', label: '活动日期', mono: true },
    ],
    [],
  );

  const buildRowAction = useCallback(
    (row: LedgerRow) => (
      <span className="rb-ledger__action">
        {row.canRegisterPayment ? (
          <Button size="sm" onClick={() => openPayment(row)}>
            登记打款
          </Button>
        ) : row.paidDate ? (
          <span className="t-caption t-muted">{row.paidDate}</span>
        ) : null}
        {row.retainUntil ? (
          <span className="t-caption t-muted rb-ledger__retain">原件至少保留至 {row.retainUntil}</span>
        ) : null}
      </span>
    ),
    [openPayment],
  );

  // A failed refresh may retain the last result, but never under a different filter.
  const current = ledger.data?.selected === filters ? ledger.data.payload : undefined;
  const rows = current?.rows ?? EMPTY_ROWS;
  const totals = current?.totals;

  return (
    <div className="wspad rb-ledger stack-6">
      <PageHead
        label="财务报销"
        title="报销台账与明细导出"
        description="按活动、状态及活动日期查看申请与打款登记。"
        actions={
          <ConsoleLink href="/console/reimbursements" className={buttonVariants({ variant: 'secondary' })}>
            返回工作台
          </ConsoleLink>
        }
      />

      <nav className="rb-ledger__tabs" aria-label="财务报销视图">
        {FINANCE_TABS.map((tab) => (
          <ConsoleLink
            key={tab.value}
            href={`/console/reimbursements?view=${tab.value}`}
            className="rb-ledger__tab"
            aria-current={tab.value === 'records' ? 'page' : undefined}
            data-active={tab.value === 'records' ? 'true' : undefined}
          >
            {tab.label}
          </ConsoleLink>
        ))}
      </nav>

      {bootstrap.loading && !bootstrap.loaded ? <SkeletonRows count={4} /> : null}
      {bootstrap.error ? (
        <ErrorState title="报销台账暂不可用" error={bootstrap.error} onRetry={() => void bootstrap.reload()} />
      ) : null}

      {accessNotice ? <Notice tone="warning">{accessNotice}</Notice> : null}

      {available ? (
        <Panel className="rb-ledger__panel">
          <div className="stack-4">
            <div className="rb-ledger__filters">
              <Field
                label="活动"
                name="ledgerActivity"
                searchable
                options={activityOptions}
                value={filters.activityId}
                onInput={(event) => applyFilters({ ...filtersRef.current, activityId: event.target.value })}
              />
              <Field
                label="处理状态"
                name="ledgerStatus"
                options={[...LEDGER_STATUS_OPTIONS]}
                value={filters.status}
                onInput={(event) => applyFilters({ ...filtersRef.current, status: event.target.value })}
              />
              <Field
                label="活动日期起"
                name="ledgerFrom"
                type="date"
                value={filters.from}
                onInput={(event) => applyFilters({ ...filtersRef.current, from: event.target.value })}
              />
              <Field
                label="活动日期止"
                name="ledgerTo"
                type="date"
                value={filters.to}
                onInput={(event) => applyFilters({ ...filtersRef.current, to: event.target.value })}
              />
              <div
                className="rb-ledger__search"
                onBlur={commitSearch}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    commitSearch();
                  }
                }}
              >
                <Field
                  label="姓名／编号／事由"
                  name="ledgerSearch"
                  maxLength={100}
                  value={searchDraft}
                  onInput={(event) => setSearchDraft(event.target.value)}
                />
              </div>
            </div>

            <div className="rb-ledger__toolbar">
              <Button variant="ghost" icon={RefreshIcon} onClick={() => reloadLedger()}>
                刷新台账
              </Button>
            </div>

            <div aria-live="polite">{payError ? <Notice tone="error">{payError}</Notice> : null}</div>

            <div className="stack-4" data-slot="region" aria-busy={ledger.loading || undefined}>
              {ledger.loading && !current ? <SkeletonRows count={5} /> : null}

              {totals ? (
                <MetricRow columns={3}>
                  {totalLines(totals).map((line) => (
                    <SummaryMetric
                      key={line.label}
                      label={line.label}
                      value={line.count}
                      unit="笔"
                      hint={reimbursementAmount(line.cents)}
                    />
                  ))}
                </MetricRow>
              ) : null}

              {current ? (
                <DataTable
                  className="rb-ledger__table"
                  columns={columns}
                  rows={rows}
                  getKey={rowKey}
                  searchable={false}
                  rowActionLabel="操作"
                  buildRowAction={buildRowAction}
                  countLabel={(count) => `当前 ${count} 笔申请`}
                  empty={
                    <EmptyState
                      icon={TableIcon}
                      title="当前筛选没有申请。"
                      description="可调整活动、处理状态或活动日期后重新查看。"
                    />
                  }
                />
              ) : null}

              {ledger.error ? (
                <ErrorState title="报销台账暂不可用" error={ledger.error} onRetry={() => void reloadLedger()} />
              ) : null}
              {ledger.refreshError ? (
                <div data-slot="region-refresh-error">
                  <ErrorState title="报销台账暂不可用" error={ledger.refreshError} onRetry={() => void reloadLedger()} />
                </div>
              ) : null}
            </div>
          </div>
        </Panel>
      ) : null}

      {available && enabled ? <LedgerExportPanel filters={filters} /> : null}

      <PaymentDrawer
        item={paying}
        onOpenChange={(open) => {
          if (!open) setPaying(null);
        }}
        onSaved={() => {
          setPaying(null);
          void reloadLedger();
        }}
      />
    </div>
  );
}