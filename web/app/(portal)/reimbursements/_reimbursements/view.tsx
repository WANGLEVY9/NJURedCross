'use client';

/**
 * 财务报销 (`/reimbursements`) — the read-only half of
 * public/app/portal/pages/reimbursements.js (boot chain :386-422, 我的报销
 * :359-376, deep link :377-384).
 *
 * Boot order is load-bearing and preserved: /config → `available === false`
 * short-circuit → retainedMaterials / typedUploads / supportingFormats →
 * /activities → activityGrouping → activityWarning → empty-window warning →
 * form + 我的报销 → loadMine(). A 404 anywhere in that chain means the module is
 * not enabled in this environment.
 *
 * The application form is a separate slice. This file owns the page-level
 * aria-live status region, the success receipt, the supplement state and every
 * navigation; the form only receives `ReimbursementFormProps` (model.ts) and
 * calls back. The placeholder below marks exactly where it mounts.
 *
 * Telemetry: `request()` in lib/api.ts already reports the single `api` phase,
 * so nothing here wraps a fetch. Only the first paint and the in-page jump to a
 * deep-linked request are timed.
 */
import { Letterhead, ServiceBackLink } from '@/components/portal/service-letterhead';
import { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Button, ButtonLink } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { Notice, type NoticeTone } from '@/components/ui/notice';
import { SkeletonBlock } from '@/components/ui/skeleton';
import { useAsyncRegion } from '@/components/ui/async-region';
import { ShellLink } from '@/components/shell/shell-link';
import { shellIcon } from '@/components/shell/icons';
import { hasPermission } from '@/lib/console-access';
import { onSessionChange } from '@/lib/api';
import { useReducedMotion } from '@/lib/motion';
import { timeBrowserPhase } from '@/lib/telemetry';
import { loadBoot, loadMine, type ReimbursementBootModel } from './data';
import {
  REIMBURSEMENT_LINK_MISSING,
  bootFailureMessage,
  type ReimbursementFormProps,
  type ReimbursementRequest,
} from './model';
import { ReimbursementForm } from './form';
import { DetailList } from './request-detail';
import { RequestTable } from './request-table';

const BoxIcon = shellIcon('box');
const InboxIcon = shellIcon('inbox');
const FileIcon = shellIcon('file');
const PinIcon = shellIcon('pin');
const RefreshIcon = shellIcon('refresh');
const ExternalIcon = shellIcon('external');
const CheckIcon = shellIcon('check');

const INTRO = '整理材料、提交申请，随后在这里查看审核意见。';

/**
 * native materialServices('finance') (shared/material-services.js:6-24), portal
 * branch: all four services keep their href. None of them is a migrated portal
 * route, so ShellLink renders plain anchors and nginx serves the native shell.
 */
const SERVICES: readonly { id: string; label: string; href: string; Icon: typeof BoxIcon }[] = [
  { id: 'loan', label: '物资借用', href: '/materials/borrow', Icon: BoxIcon },
  { id: 'return', label: '物资归还', href: '/materials/return', Icon: InboxIcon },
  { id: 'finance', label: '财务报销', href: '/materials/reimburse', Icon: FileIcon },
  { id: 'venue', label: '场地借用', href: '/materials/rooms', Icon: PinIcon },
];

function ServiceNav() {
  return (
    <nav className="rb-services" aria-label="物资服务">
      {SERVICES.map(({ id, label, href, Icon }) => (
        <ShellLink
          key={id}
          href={href}
          className="rb-services__item"
          data-active={id === 'finance' ? 'true' : undefined}
          aria-current={id === 'finance' ? 'page' : undefined}
        >
          <Icon aria-hidden className="ico ico--sm" />
          <span>{label}</span>
        </ShellLink>
      ))}
    </nav>
  );
}

interface PageStatus {
  tone: NoticeTone;
  title?: string;
  message: string;
}

interface Receipt {
  code: string;
  statusLabel: string;
}

export function ReimbursementsView() {
  const pathname = usePathname();
  const route = pathname || '/reimbursements';
  const reduced = useReducedMotion();

  const [status, setStatus] = useState<PageStatus | null>(null);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [supplement, setSupplement] = useState<ReimbursementRequest | null>(null);
  const [canReview, setCanReview] = useState(false);
  const statusRef = useRef<HTMLDivElement | null>(null);
  const formRef = useRef<HTMLElement | null>(null);
  const tableRef = useRef<HTMLDivElement | null>(null);
  const linkedOpened = useRef(false);

  const boot = useAsyncRegion<ReimbursementBootModel>({ load: loadBoot });
  const pendingReceipt = useRef<ReturnType<typeof loadMine> | null>(null);
  const mine = useAsyncRegion<ReimbursementRequest[]>({
    load: () => pendingReceipt.current ?? loadMine(),
    lazy: true,
  });
  const reloadMine = mine.reload;
  const readAfterSubmit = useCallback(() => {
    // Always read after this attempt. Share only this read with the list,
    // never a request started before the submission or on another page.
    const current = loadMine();
    pendingReceipt.current = current;
    void reloadMine().finally(() => {
      if (pendingReceipt.current === current) pendingReceipt.current = null;
    });
    return current;
  }, [reloadMine]);
  const reloadBoot = boot.reload;
  const model = boot.data;
  const requests = mine.data ?? [];

  // 打开审核管理 is gated on the materials scope, exactly as native :419.
  useEffect(() => {
    const update = () => setCanReview(hasPermission('materials'));
    update();
    return onSessionChange(update);
  }, []);

  useEffect(() => {
    void timeBrowserPhase(
      route,
      'paint',
      () =>
        new Promise<void>((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
        }),
    );
  }, [route]);

  // Step 8: the list only loads once the boot chain settled on an open module.
  useEffect(() => {
    if (!model || model.unavailable) return;
    void reloadMine();
  }, [model, reloadMine]);

  const behavior: ScrollBehavior = reduced ? 'auto' : 'smooth';

  /** Native supplement() tail: scroll to the form and focus 申请人姓名. */
  const focusForm = useCallback(() => {
    const node = formRef.current;
    if (!node) return;
    node.scrollIntoView({ behavior, block: 'start' });
    // The form slice owns the real control; until it lands the region itself
    // takes focus so the jump is never silent for keyboard users.
    const control = node.querySelector<HTMLElement>('[name="reimbursementName"]');
    (control ?? node).focus({ preventScroll: true });
  }, [behavior]);

  const startSupplement = useCallback(
    (item: ReimbursementRequest) => {
      setSupplement(item);
      void timeBrowserPhase(
        route,
        'navigation',
        () =>
          new Promise<void>((resolve) => {
            requestAnimationFrame(() => {
              focusForm();
              resolve();
            });
          }),
      );
    },
    [focusForm, route],
  );

  const cancelSupplement = useCallback(() => setSupplement(null), []);

  /** `onSubmitted` from the frozen contract: receipt + refresh + clear supplement. */
  const handleSubmitted = useCallback(
    (item: ReimbursementRequest) => {
      setReceipt({ code: item.code, statusLabel: item.statusLabel });
      setStatus(null);
      setSupplement(null);
      statusRef.current?.scrollIntoView({ behavior, block: 'nearest' });
      void reloadMine();
    },
    [behavior, reloadMine],
  );

  // Deep link `?request=<id>` — the email landing path (native :377-384).
  // Runs once, after the first successful read of 我的报销.
  useEffect(() => {
    if (!mine.loaded || linkedOpened.current) return;
    const linked = new URLSearchParams(window.location.search).get('request');
    if (!linked) return;
    linkedOpened.current = true;
    const item = (mine.data ?? []).find((row) => row.id === linked);
    if (item?.status === 'returned') {
      startSupplement(item);
      return;
    }
    if (item) {
      void timeBrowserPhase(
        route,
        'navigation',
        () =>
          new Promise<void>((resolve) => {
            requestAnimationFrame(() => {
              const row = tableRef.current?.querySelector<HTMLElement>(`tr[data-row-key="${CSS.escape(item.id)}"]`);
              row?.scrollIntoView({ behavior, block: 'center' });
              resolve();
            });
          }),
      );
      return;
    }
    setStatus({ tone: 'warning', message: REIMBURSEMENT_LINK_MISSING });
  }, [mine.loaded, mine.data, route, behavior, startSupplement]);

  const formProps: ReimbursementFormProps = {
    config: model?.config ?? {},
    activities: model?.activities ?? [],
    supplement,
    onSubmitted: handleSubmitted,
    onCancelSupplement: cancelSupplement,
  };

  const mineFailure = mine.refreshError ?? mine.error;
  const bootFailure = boot.error ?? boot.refreshError;

  return (
    <div className="view rb-page shell-container">
      <ServiceNav />
      <header className="rb-head letter-title">
        <Letterhead service="/materials/reimburse" />
        <ServiceBackLink materials />
        <h1 className="t-h1 rb-head__title">财务报销</h1>
        <p className="rb-prose">{INTRO}</p>
      </header>

      {/* Page-level live region: the form never writes here (spec §1). */}
      <div className="rb-status" ref={statusRef} aria-live="polite">
        {receipt ? (
          <div className="rb-receipt" data-slot="receipt">
            <p className="rb-receipt__title">
              <CheckIcon aria-hidden className="ico ico--sm" />
              <b className="t-title">申请已进入审核队列</b>
            </p>
            <DetailList
              className="rb-receipt__rows"
              rows={[
                ['申请编号', receipt.code],
                ['当前状态', receipt.statusLabel],
              ]}
            />
          </div>
        ) : null}
        {status ? (
          <Notice tone={status.tone} title={status.title}>
            {status.message}
          </Notice>
        ) : null}
      </div>

      {boot.loading && !boot.loaded ? (
        <div className="stack-4" role="status" aria-label="正在读取报销配置">
          <SkeletonBlock className="rb-skeleton" />
          <SkeletonBlock className="rb-skeleton" />
        </div>
      ) : null}

      {bootFailure ? (
        <div className="stack-3">
          <Notice tone="warning">{bootFailureMessage(bootFailure)}</Notice>
          <div>
            <Button variant="ghost" icon={RefreshIcon} onClick={() => void reloadBoot()}>
              重新加载
            </Button>
          </div>
        </div>
      ) : null}

      {/* Step 2: a closed module renders this notice and nothing else. */}
      {model?.unavailable ? <Notice tone="neutral">{model.unavailable}</Notice> : null}

      {model && !model.unavailable ? (
        <div className="stack-5 rb-body">
          {model.boot.warnings.map((warning) => (
            <Notice tone="warning" key={warning}>
              {warning}
            </Notice>
          ))}

          {/* ------------------------------------------------------------------
              FORM MOUNT POINT — owned by the form slice.
              Contract: `ReimbursementFormProps` (./model.ts). The form owns every
              in-panel feedback, upload and submit, and calls onSubmitted /
              onCancelSupplement. The supplement banner and 取消补充 render inside
              the form panel (spec §6.5).
              `onUncertainSubmit` is the one addition: spec §6.4 requires an
              immediate read-back of 我的报销 after an uncertain submit, but the
              frozen props contract carries no refresh hook, so the view hands its
              own reload down here instead of the form reaching into the page.
              ------------------------------------------------------------------ */}
          <section
            className="rb-form-region"
            ref={formRef}
            tabIndex={-1}
            aria-label="报销申请表单"
            data-reimbursement-form
            /* Resolved boot flags (spec §3) advertised on the mount point so the
               form slice and the acceptance probes read one derivation. */
            data-typed-uploads={model.boot.typedUploads ? 'true' : 'false'}
            data-retain-on-server={model.boot.retainOnServer ? 'true' : 'false'}
            data-activity-grouping={model.boot.activityGrouping ? 'true' : 'false'}
            data-supporting-formats={model.boot.supportingFormats.join(',')}
          >
            <ReimbursementForm {...formProps} onUncertainSubmit={readAfterSubmit} />
          </section>

          <section className="rb-mine" aria-label="我的报销申请">
            <div className="rb-mine__head">
              <h2 className="t-h3 rb-mine__title">我的报销申请</h2>
              <div className="rb-mine__actions">
                <Button variant="ghost" icon={RefreshIcon} loading={mine.loading} onClick={() => void reloadMine()}>
                  刷新状态
                </Button>
                {canReview ? (
                  /* Cross-surface entry. `/console/reimbursements` belongs to the
                     console's own migration registry, so this must stay a full
                     document load: ButtonLink consults the *portal* registry,
                     where a console path never appears, and renders a plain
                     anchor. Never portal router.push, and never ConsoleLink
                     (its registry flips to a client transition once the console
                     route is accepted). */
                  <ButtonLink
                    href="/console/reimbursements"
                    variant="ghost"
                    icon={ExternalIcon}
                    className="rb-console-link"
                    data-console-link="/console/reimbursements"
                  >
                    打开审核管理
                  </ButtonLink>
                ) : null}
              </div>
            </div>

            <div ref={tableRef}>
              {mine.loading && !mine.loaded ? (
                <div className="stack-3" role="status" aria-label="正在读取我的报销申请">
                  <SkeletonBlock className="rb-skeleton" />
                  <SkeletonBlock className="rb-skeleton" />
                </div>
              ) : null}
              {mine.data ? (
                <RequestTable
                  requests={requests}
                  activities={model.activities}
                  onSupplement={startSupplement}
                  supplementId={supplement?.id ?? null}
                />
              ) : null}
              {mineFailure ? (
                <ErrorState
                  title={mine.loaded ? '报销状态更新暂未完成，正在显示此前列表' : '我的报销申请加载失败'}
                  error={mineFailure}
                  onRetry={() => void reloadMine()}
                />
              ) : null}
            </div>
          </section>
        </div>
      ) : null}
    </div>
  );
}

/** Re-exported so the form slice can import the contract from one place. */
export type { ReimbursementFormProps };