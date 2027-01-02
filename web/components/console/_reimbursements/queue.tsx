'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { invoiceCheckSummary } from '@njuredcross/shared/invoice-checks';
import { CONSOLE_ICONS } from '@/components/console/icons';
import { ConsoleLink } from '@/components/console/console-link';
import { buttonVariants, Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { Field } from '@/components/ui/field';
import { PageHead, Panel } from '@/components/ui/panel';
import { SkeletonRows } from '@/components/ui/skeleton';
import { useAsyncRegion } from '@/components/ui/async-region';
import { observePageResources, timeBrowserPhase } from '@/lib/telemetry';
import {
  REVIEW_STATUS_OPTIONS,
  may,
  reimbursementAmount,
  reimbursementsApi,
  type ReimbursementConfig,
  type ReimbursementWorkflow,
} from './api';
import { useCheckState, useInvoiceChecks, type InvoiceChecks } from './queue/checks';
import {
  asRequest,
  defaultStatusFilter,
  filterByStatus,
  groupByActivity,
  mayHandle,
  mayPay,
  queueCount,
  rowAction,
  statusTone,
  type QueueRequest,
} from './queue/model';
import { ReviewDrawer } from './queue/review-drawer';
import { PaymentDrawer } from './queue/payment-drawer';
import { useMaterialChanges } from './queue/sync';

const RefreshIcon = CONSOLE_ICONS.refresh;
const FileIcon = CONSOLE_ICONS.file;
const ROUTE = '/console/reimbursements';
const MATERIAL_TYPES = ['reimbursement-created'];
const EMPTY: QueueRequest[] = [];

interface QueuePayload {
  requests: QueueRequest[];
  workflow: ReimbursementWorkflow | undefined;
}

function QueueRow({
  item,
  workflow,
  checks,
  onReview,
  onPay,
}: {
  item: QueueRequest;
  workflow: ReimbursementWorkflow | undefined;
  checks: InvoiceChecks | null;
  onReview: (item: QueueRequest) => void;
  onPay: (item: QueueRequest) => void;
}) {
  const state = useCheckState(checks, item.bundle.id);
  const action = rowAction(item, workflow);
  return (
    <div className="rb-queue__row" data-slot="row" data-actions="true">
      <div className="rb-queue__row-body">
        <div className="rb-queue__row-head">
          <b className="t-title text-ink">{item.name}</b>
          <Badge tone={statusTone(item.status)}>{item.statusLabel}</Badge>
        </div>
        <p className="t-secondary text-ink-secondary">{item.purpose}</p>
        <p className="t-caption t-muted">{item.code}</p>
        <p className="t-caption t-muted">{invoiceCheckSummary(state)}</p>
        <b className="rb-queue__amount t-data text-ink">{reimbursementAmount(item.amountCents)}</b>
      </div>
      <Button
        variant={action.variant}
        className="rb-queue__row-action"
        data-slot="row-action"
        onClick={() => (action.payment ? onPay(item) : onReview(item))}
      >
        {action.label}
      </Button>
    </div>
  );
}

/** reimbursements.js:25-159 — the initial-review queue. */
export function InitialQueue({ config }: { config: ReimbursementConfig }) {
  const params = useSearchParams();
  const checks = useInvoiceChecks();
  const [filter, setFilter] = useState('pending');
  const [reviewing, setReviewing] = useState<QueueRequest | null>(null);
  const [paying, setPaying] = useState<QueueRequest | null>(null);
  const configured = useRef(false);
  const linkedOpened = useRef(false);
  const painted = useRef(false);

  const load = useCallback(async (): Promise<QueuePayload> => {
    const [payload, fresh] = await Promise.all([reimbursementsApi.list(), reimbursementsApi.config()]);
    return { requests: (payload.requests || []).map(asRequest), workflow: fresh.workflow };
  }, []);
  const { data, error, refreshError, loading, loaded, reload } = useAsyncRegion<QueuePayload>({ load });

  const workflow = data?.workflow ?? config.workflow;
  const requests = data?.requests ?? EMPTY;
  // Refresh errors keep the last authorised data. A denied load clears it,
  // so remove the drawer itself, including any unsent confirmation.
  const reviewVisible = !reviewing || requests.some((row) => row.id === reviewing.id);
  const paymentVisible = !paying || requests.some((row) => row.id === paying.id && mayPay(row, workflow));
  useEffect(() => {
    if (!reviewVisible) setReviewing(null);
    if (!paymentVisible) setPaying(null);
  }, [reviewVisible, paymentVisible]);

  useEffect(() => observePageResources(), []);
  useEffect(() => {
    if (painted.current || !loaded) return;
    painted.current = true;
    void timeBrowserPhase(
      ROUTE,
      'paint',
      () =>
        new Promise<void>((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
        }),
    );
  }, [loaded]);

  useEffect(() => {
    if (!data || configured.current) return;
    configured.current = true;
    setFilter(defaultStatusFilter(data.workflow));
  }, [data]);

  useEffect(() => {
    if (!checks || !data) return;
    for (const item of data.requests) if (mayHandle(item, data.workflow)) checks.ensure(item.bundle);
  }, [checks, data]);

  useEffect(() => {
    if (!data || linkedOpened.current) return;
    const linkedId = params.get('request');
    if (!linkedId) return;
    linkedOpened.current = true;
    const linked = data.requests.find((item) => item.id === linkedId);
    if (linked) setReviewing(linked);
  }, [data, params]);

  useMaterialChanges(reload, MATERIAL_TYPES);

  const shown = useMemo(() => filterByStatus(requests, filter), [requests, filter]);
  const groups = useMemo(() => groupByActivity(shown), [shown]);
  const count = queueCount(requests, shown.length);

  const saved = useCallback(() => {
    setReviewing(null);
    setPaying(null);
    void reload();
  }, [reload]);

  return (
    <div className="wspad rb-queue stack-6">
      <PageHead
        label="物资服务"
        title="报销材料审核"
        description="查看原件与合并材料，记录人工核对结果和审核意见。"
        actions={
          <>
            {workflow?.permissions?.some((permission) => ['final', 'view', 'payment'].includes(permission)) ? (
              <ConsoleLink href="/console/reimbursements" className={buttonVariants({ variant: 'secondary' })}>
                终审财务工作台
              </ConsoleLink>
            ) : null}
            {may(workflow, 'final') || may(workflow, 'view') ? (
              <ConsoleLink href="/console/reimbursements/summary" className={buttonVariants({ variant: 'secondary' })}>
                <FileIcon aria-hidden className="size-4" />
                活动报销汇总
              </ConsoleLink>
            ) : null}
            {workflow?.ledger === true ? (
              <ConsoleLink href="/console/reimbursements/ledger" className={buttonVariants({ variant: 'secondary' })}>
                总表与明细导出
              </ConsoleLink>
            ) : null}
          </>
        }
      />

      <div className="stack-6" data-slot="region" aria-busy={loading || undefined}>
        {loading && !loaded ? <SkeletonRows count={4} /> : null}

        {data ? (
          <Panel className="rb-queue__list">
            <div className="rb-queue__toolbar">
              <Field
                label="审核状态"
                name="reviewStatus"
                className="rb-queue__filter"
                options={[...REVIEW_STATUS_OPTIONS]}
                value={filter}
                onInput={(event) => setFilter(event.target.value)}
              />
              <p className="t-caption t-muted rb-queue__count" role="status" aria-live="polite" aria-atomic="true">
                {count}
              </p>
              <Button variant="ghost" icon={RefreshIcon} onClick={reload}>
                刷新申请
              </Button>
            </div>

            {shown.length ? (
              <div className="stack-4 rb-queue__groups">
                {groups.map((group) => (
                  <section className="stack-3 rb-queue__group" key={group.key || 'none'}>
                    <h2 className="t-h4 text-ink">{group.title}</h2>
                    {group.items.map((item) => (
                      <QueueRow
                        key={item.id}
                        item={item}
                        workflow={workflow}
                        checks={checks}
                        onReview={setReviewing}
                        onPay={setPaying}
                      />
                    ))}
                  </section>
                ))}
              </div>
            ) : (
              <EmptyState
                icon={FileIcon}
                title="当前没有此状态的申请"
                description="可切换为“全部”查看记录，或刷新获取最新审核任务。"
              />
            )}
          </Panel>
        ) : null}

        {error ? <ErrorState title="报销审核尚不可用" error={error} onRetry={() => void reload()} /> : null}
        {refreshError ? (
          <div data-slot="region-refresh-error">
            <ErrorState title="报销审核尚不可用" error={refreshError} onRetry={() => void reload()} />
          </div>
        ) : null}
      </div>

      {reviewVisible ? (
        <ReviewDrawer
          item={reviewing}
          workflow={workflow}
          checks={checks}
          onOpenChange={(open) => {
            if (!open) setReviewing(null);
          }}
          onSaved={saved}
        />
      ) : null}
      {paymentVisible ? (
        <PaymentDrawer
          item={paying}
          onOpenChange={(open) => {
            if (!open) setPaying(null);
          }}
          onSaved={saved}
        />
      ) : null}
    </div>
  );
}