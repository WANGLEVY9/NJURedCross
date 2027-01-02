'use client';

/**
 * Finance workspace — port of public/app/console/pages/reimbursement-finance.js
 * (see CONSOLE_REIMBURSEMENTS_SPEC.md §3). Reached at the bare
 * `/console/reimbursements` URL for accounts holding final / view / payment;
 * `?view=items|activities|payments|records` selects the tab.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { REIMBURSEMENT_ACTIVITY_CATEGORIES } from '@njuredcross/shared/reimbursement-activities';
import { ConsoleLink } from '@/components/console/console-link';
import { useAsyncRegion } from '@/components/ui/async-region';
import { Button, ButtonLink } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { Field } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { PageHead, Panel } from '@/components/ui/panel';
import { SkeletonRows } from '@/components/ui/skeleton';
import { observePageResources, timeBrowserPhase } from '@/lib/telemetry';
import { may, reimbursementAmount, type ReimbursementConfig } from './api';
import { ActivityDrawer, MoveDrawer } from './finance/activity-drawers';
import { ActivitiesTable, RecordsTable, activityRows } from './finance/activity-tables';
import { financeApi } from './finance/finance-api';
import { closeActivePreview } from './finance/materials';
import { FundingDrawer } from './finance/funding-drawer';
import { ItemsTable, PickBox } from './finance/items-table';
import {
  FINANCE_STAGES,
  FINANCE_TABS,
  GROUP_OPTIONS,
  defaultGroupBy,
  filterItems,
  financeRowKey,
  groupItems,
  itemSelectable,
  resolveView,
  sortItems,
  sumCents,
  type FinanceActivity,
  type FinanceBatch,
  type FinanceFilters,
  type FinanceGroupBy,
  type FinanceItem,
  type FinancePayload,
  type FinanceRequest,
} from './finance/model';
import { PaymentDrawer } from './finance/payment-drawer';
import { EditRequestDrawer, RequestSourceDrawer, ReturnRequestDrawer } from './finance/request-drawers';
import { announceFinanceChange, watchFinanceChanges } from './finance/sync';

const EMPTY_ITEMS: FinanceItem[] = [];
const EMPTY_ACTIVITIES: FinanceActivity[] = [];
const EMPTY_BATCHES: FinanceBatch[] = [];
const EMPTY_PERMISSIONS: FinancePayload['permissions'] = {};
const NO_FILTERS = (view: ReturnType<typeof resolveView>): FinanceFilters => ({
  category: '',
  activity: '',
  state: '',
  search: '',
  groupBy: defaultGroupBy(view),
});

export function FinanceWorkspace({ config }: { config: ReimbursementConfig }) {
  const route = usePathname();
  const router = useRouter();
  const params = useSearchParams();
  const view = resolveView(params.get('view'));
  const payments = view === 'payments';
  const ledger = view === 'activities' || view === 'records';

  const [filters, setFilters] = useState<FinanceFilters>(() => NO_FILTERS(view));
  const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set());
  const [failure, setFailure] = useState<string | null>(null);
  const [sourceId, setSourceId] = useState<string | null>(null);
  const [returning, setReturning] = useState<FinanceRequest | null>(null);
  const [editing, setEditing] = useState<FinanceRequest | null>(null);
  const [paying, setPaying] = useState<FinanceItem[] | null>(null);
  const [funding, setFunding] = useState<FinanceBatch | null>(null);
  const [moving, setMoving] = useState<FinanceItem[] | null>(null);
  const [activity, setActivity] = useState<{ open: boolean; item: FinanceActivity | null }>({ open: false, item: null });

  const load = useCallback(() => financeApi.workspace(), []);
  const { data, error, refreshError, loading, loaded, reload } = useAsyncRegion<FinancePayload>({ load });
  const payload = data;
  const items = payload?.items ?? EMPTY_ITEMS;
  const activities = payload?.activities ?? EMPTY_ACTIVITIES;
  const batches = payload?.batches ?? EMPTY_BATCHES;
  const permissions = payload?.permissions ?? EMPTY_PERMISSIONS;
  const canEdit = permissions.edit === true;
  const canPay = permissions.pay === true;
  const canRead = Boolean(payload);
  const editAccess = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!canRead) {
      setSourceId(null);
      setFailure(null);
      setPicked(new Set());
      setFilters(NO_FILTERS(view));
      closeActivePreview();
    }
    if (!canEdit) {
      setReturning(null);
      setEditing(null);
      setMoving(null);
      setActivity({ open: false, item: null });
    }
    if (!canPay) {
      setPaying(null);
      setFunding(null);
    }
  }, [canRead, canEdit, canPay, view]);

  // A detail request can outlive both revocation and a subsequent retry.
  useEffect(() => {
    if (!canEdit) return;
    const access = new AbortController();
    editAccess.current = access;
    return () => access.abort();
  }, [canEdit]);
  useEffect(() => closeActivePreview, []);

  const painted = useRef(false);
  useEffect(() => observePageResources(), []);
  useEffect(() => {
    if (painted.current || !loaded) return;
    painted.current = true;
    void timeBrowserPhase(
      route,
      'paint',
      () =>
        new Promise<void>((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
        }),
    );
  }, [loaded, route]);

  useEffect(() => watchFinanceChanges(() => void reload()), [reload]);
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') void reload();
    }, 30000);
    return () => clearInterval(timer);
  }, [reload]);

  /** A tab switch is a fresh page in the native shell: filters and selection reset. */
  useEffect(() => {
    setFilters(NO_FILTERS(view));
    setPicked(new Set());
  }, [view]);

  useEffect(() => {
    if (!payload) return;
    setFailure(null);
    const valid = new Set(payload.items.map(financeRowKey));
    setPicked((previous) => {
      const next = new Set([...previous].filter((key) => valid.has(key)));
      return next.size === previous.size ? previous : next;
    });
  }, [payload]);

  const openedLink = useRef(false);
  useEffect(() => {
    if (openedLink.current || !payload) return;
    const linked = params.get('request');
    if (!linked) return;
    openedLink.current = true;
    setSourceId(linked);
  }, [payload, params]);

  const changed = useCallback(() => {
    setPicked(new Set());
    announceFinanceChange();
    void reload();
  }, [reload]);

  const setView = (next: string) => {
    void timeBrowserPhase(route, 'navigation', () => {
      router.replace(`${route}?view=${encodeURIComponent(next)}`, { scroll: false });
    });
  };

  const openTab = (event: MouseEvent<HTMLAnchorElement>, next: string) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    setView(next);
  };

  const patch = (next: Partial<FinanceFilters>) => {
    setFilters((previous) => ({ ...previous, ...next }));
    setPicked(new Set());
  };

  const pick = useCallback((keys: string[], next: boolean) => {
    setPicked((previous) => {
      const updated = new Set(previous);
      for (const key of keys) {
        if (next) updated.add(key);
        else updated.delete(key);
      }
      return updated;
    });
  }, []);

  const canPick = useCallback((row: FinanceItem) => itemSelectable(row, view, permissions), [view, permissions]);

  const filtered = useMemo(() => filterItems(items, filters), [items, filters]);
  const shown = useMemo(
    () => sortItems(payments ? filtered.filter((row) => row.status === 'approved') : filtered, view, filters.groupBy),
    [filtered, payments, view, filters.groupBy],
  );
  const groups = useMemo(() => groupItems(shown, view, filters.groupBy), [shown, view, filters.groupBy]);
  const selected = useMemo(() => shown.filter((row) => picked.has(financeRowKey(row))), [shown, picked]);
  const activityList = useMemo(() => (payload ? activityRows(payload, filters, view === 'records') : []), [payload, filters, view]);

  const totals = ledger
    ? `${activityList.length} 个活动 · ${filtered.length} 项支出 · 申请合计 ${reimbursementAmount(sumCents(filtered))}`
    : payments
      ? `${shown.length} 项待打款 · 核定 ${reimbursementAmount(sumCents(shown, 'approvedCents'))} · 实际应付 ${reimbursementAmount(sumCents(shown, 'payableCents'))}`
      : `${shown.length} 项支出 · 申请合计 ${reimbursementAmount(sumCents(shown))} · 已登记打款 ${reimbursementAmount(sumCents(shown, 'paidCents'))}`;

  const categoryOptions = useMemo(() => {
    const uncategorised = activities.some((entry) => !entry.category || entry.category === '未分类');
    return [
      { value: '', label: '全部类别' },
      ...[...REIMBURSEMENT_ACTIVITY_CATEGORIES, ...(uncategorised ? ['未分类'] : [])].map((value) => ({ value, label: value })),
    ];
  }, [activities]);
  const activityOptions = useMemo(
    () => [{ value: '', label: '全部活动' }, ...activities.map((entry) => ({ value: entry.id, label: entry.name }))],
    [activities],
  );

  const openDetails = async (requestId: string, next: (request: FinanceRequest) => void) => {
    const access = editAccess.current?.signal;
    if (!access || access.aborted) return;
    try {
      const { request } = await financeApi.requestDetails(requestId);
      if (!access.aborted) next(request);
    } catch (caught) {
      if (access.aborted) return;
      setFailure((caught as Error).message || '申请详情暂不可用。');
    }
  };

  const bulk = () => {
    if (payments) setPaying(selected);
    else setMoving(shown.filter((row) => picked.has(financeRowKey(row)) && row.canMove));
  };

  return (
    <div className="wspad rb-finance stack-6">
      <PageHead
        label="财务报销"
        title="终审财务工作台"
        description="按活动查看支出条目，整理报销材料并跟进到账与打款。"
        actions={
          <>
            {may(config.workflow, 'initial') ? (
              <ButtonLink variant="secondary" href="/console/reimbursements?view=initial">
                初审材料审核
              </ButtonLink>
            ) : null}
            <ButtonLink variant="secondary" href="/console/reimbursements/ledger">
              Excel 总表与明细导出
            </ButtonLink>
          </>
        }
      />

      <nav className="rb-finance__tabs" aria-label="终审财务工作台">
        {FINANCE_TABS.map((tab) => (
          <ConsoleLink
            key={tab.value}
            href={`${route}?view=${tab.value}`}
            className="rb-finance__tab"
            aria-current={tab.value === view ? 'page' : undefined}
            data-active={tab.value === view ? 'true' : undefined}
            onClick={(event) => openTab(event, tab.value)}
          >
            {tab.label}
          </ConsoleLink>
        ))}
      </nav>

      <div className="stack-4" data-slot="region" aria-busy={loading || undefined}>
        {loading && !loaded ? <SkeletonRows count={6} /> : null}

        {payload ? (
          <Panel className="rb-finance__panel">
            <div className="stack-4 rb-finance__content">
              <div className="rb-finance__filters">
                <Field
                  label="活动类别"
                  name="financeCategory"
                  options={categoryOptions}
                  value={filters.category}
                  onInput={(event) => patch({ category: event.target.value })}
                />
                <Field
                  label="活动"
                  name="financeActivity"
                  searchable
                  options={activityOptions}
                  value={filters.activity}
                  onInput={(event) => patch({ activity: event.target.value })}
                />
                <Field
                  label="处理状态"
                  name="financeState"
                  options={[{ value: '', label: '全部状态' }, ...FINANCE_STAGES.map(({ value, label }) => ({ value, label }))]}
                  value={filters.state}
                  onInput={(event) => patch({ state: event.target.value })}
                />
                <Field
                  label="搜索"
                  name="financeSearch"
                  placeholder="活动、支出项目、申请人、编号"
                  maxLength={160}
                  value={filters.search}
                  onInput={(event) => patch({ search: event.target.value })}
                />
                {ledger ? null : (
                  <Field
                    label="分组方式"
                    name="financeGroupBy"
                    options={GROUP_OPTIONS.map(({ value, label }) => ({ value, label }))}
                    value={filters.groupBy}
                    onInput={(event) => patch({ groupBy: event.target.value as FinanceGroupBy })}
                  />
                )}
              </div>

              <div className="row-3 row-wrap rb-finance__toolbar">
                <p className="rb-finance__totals t-secondary" role="status" aria-live="polite" aria-atomic="true">
                  {totals}
                </p>
                <Button variant="ghost" loading={loading} onClick={() => void reload()}>
                  刷新
                </Button>
              </div>

              {failure ? (
                <div aria-live="polite">
                  <Notice tone="error">{failure}</Notice>
                </div>
              ) : null}

              {ledger ? null : (
                <div className="row-3 row-wrap rb-finance__actions">
                  <label className="row-2 rb-finance__selectall">
                    <PickBox rows={shown} label="全选当前筛选可操作条目" picked={picked} canPick={canPick} onPick={pick} />
                    <span>全选当前筛选</span>
                  </label>
                  <span className="t-secondary">
                    {`已选 ${selected.length} 项 · ${reimbursementAmount(sumCents(selected, payments ? 'payableCents' : 'amountCents'))}`}
                  </span>
                  <Button variant="primary" disabled={!selected.length || (payments ? !canPay : !canEdit)} onClick={bulk}>
                    {payments ? '批量登记打款' : '调整所属活动'}
                  </Button>
                  {payments ? <span className="t-caption t-muted">先在报销单记录中登记经费到账，再确认打款。</span> : null}
                </div>
              )}

              {view === 'activities' ? (
                <ActivitiesTable
                  rows={activityList}
                  canEdit={canEdit}
                  onEdit={(item) => setActivity({ open: true, item })}
                  onCreate={() => setActivity({ open: true, item: null })}
                />
              ) : view === 'records' ? (
                <RecordsTable rows={activityList} canEdit={canEdit} canPay={canPay} onFunding={setFunding} />
              ) : (
                <ItemsTable
                  view={view}
                  groups={groups}
                  count={shown.length}
                  picked={picked}
                  canPick={canPick}
                  onPick={pick}
                  permissions={permissions}
                  batches={batches}
                  onShowRequest={(id) => setSourceId(id)}
                  onEditRequest={(id) => void openDetails(id, setEditing)}
                  onReturnRequest={(id) => void openDetails(id, setReturning)}
                  onPay={setPaying}
                  onFunding={setFunding}
                />
              )}
            </div>
          </Panel>
        ) : null}

        {error ? <ErrorState title="财务工作台暂不可用" error={error} onRetry={() => void reload()} /> : null}
        {refreshError ? (
          <div data-slot="region-refresh-error">
            <ErrorState title="财务工作台暂不可用" error={refreshError} onRetry={() => void reload()} />
          </div>
        ) : null}
      </div>

      {canRead ? (
        <RequestSourceDrawer
          requestId={sourceId}
          canEdit={canEdit}
          onOpenChange={(open) => !open && setSourceId(null)}
          onReturn={setReturning}
          onEdit={setEditing}
        />
      ) : null}
      {canEdit ? (
        <>
          <ReturnRequestDrawer
            request={returning}
            batches={batches}
            onOpenChange={(open) => !open && setReturning(null)}
            onSaved={() => {
              setReturning(null);
              changed();
            }}
          />
          <EditRequestDrawer
            request={editing}
            onOpenChange={(open) => !open && setEditing(null)}
            onSaved={() => {
              setEditing(null);
              setSourceId(null);
              changed();
            }}
          />
          <MoveDrawer
            entries={moving}
            activities={activities}
            onOpenChange={(open) => !open && setMoving(null)}
            onSaved={() => {
              setMoving(null);
              changed();
            }}
          />
          <ActivityDrawer
            open={activity.open}
            item={activity.item}
            onOpenChange={(open) => setActivity((previous) => ({ ...previous, open }))}
            onSaved={() => {
              setActivity({ open: false, item: null });
              changed();
            }}
          />
        </>
      ) : null}
      {canPay ? (
        <>
          <PaymentDrawer
            rows={paying}
            operator={payload?.operator ?? {}}
            onOpenChange={(open) => !open && setPaying(null)}
            onSaved={() => {
              setPaying(null);
              changed();
            }}
          />
          <FundingDrawer
            batch={funding}
            onOpenChange={(open) => !open && setFunding(null)}
            onSaved={() => {
              setFunding(null);
              changed();
            }}
          />
        </>
      ) : null}
    </div>
  );
}