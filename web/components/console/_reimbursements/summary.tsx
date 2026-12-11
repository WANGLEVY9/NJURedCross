'use client';

/**
 * 活动终审 / 活动报销汇总 — port of public/app/console/pages/reimbursement-summary.js.
 *
 * Dispatcher parity: with the finance workspace enabled and no ?activity= in
 * the URL the native page renders the workspace's activities tab; here the
 * route replaces to /console/reimbursements?view=activities (approved deviation).
 */
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { FINANCE_TABS, financeRowKey } from '@njuredcross/shared/reimbursement-finance-contract';
import { ConsoleLink } from '@/components/console/console-link';
import { CONSOLE_ICONS } from '@/components/console/icons';
import { useAsyncRegion } from '@/components/ui/async-region';
import { Button, ButtonLink } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/controls';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Notice, type NoticeTone } from '@/components/ui/notice';
import { PageHead, Panel, SectionHead } from '@/components/ui/panel';
import { SkeletonRows } from '@/components/ui/skeleton';
import { Drawer } from '@/components/ui/overlay';
import { type ApiError } from '@/lib/api';
import { observePageResources, timeBrowserPhase } from '@/lib/telemetry';
import {
  may,
  operationKey,
  reimbursementAmount,
  reimbursementsApi,
  type ReimbursementActivityRecord,
  type ReimbursementConfig,
  type SummaryCreateBody,
  type SummaryRecord,
} from './api';
import { localDate, type FinancePayload, type FinanceRequest } from './finance/model';
import { EditRequestDrawer } from './finance/request-drawers';
import { BundleDetails } from './queue/bundle-details';
import { asRequest, type QueueRequest } from './queue/model';
import { ActivityEditDrawer } from './summary/activity-drawer';
import { useSummaryChecks } from './summary/checks';
import {
  activityMissingFields,
  deriveFinanceItems,
  requestCrossChecks,
  settlementCents,
  settlementDraft,
  type SettlementDraft,
  type SummaryRow,
} from './summary/model';
import { OrderTable } from './summary/order-table';
import { PreviewDrawer, RecordDrawer, type PreviewState } from './summary/record-drawer';
import { ReturnToInitialDrawer, type ReturnOutcome } from './summary/return-drawer';

const ROUTE = '/console/reimbursements/summary';
const PlusIcon = CONSOLE_ICONS.plus;
const FileIcon = CONSOLE_ICONS.file;

const EMPTY_ACTIVITIES: ReimbursementActivityRecord[] = [];
const EMPTY_REQUESTS: QueueRequest[] = [];
const EMPTY_HISTORY: SummaryRecord[] = [];
const EMPTY_ROWS: SummaryRow[] = [];

interface SummaryPayload {
  activities: ReimbursementActivityRecord[];
  requests: QueueRequest[];
  history: SummaryRecord[];
  financeItems: SummaryRow[];
  operator: { name?: string; phone?: string };
  mayGenerate: boolean;
  activityReview: boolean;
}

interface Feedback {
  tone: NoticeTone;
  title?: string;
  message: string;
}

function FinanceTabs({ active }: { active: string }) {
  return (
    <nav className="rb-summary__tabs" aria-label="财务报销">
      {FINANCE_TABS.map((tab) => (
        <ConsoleLink
          key={tab.value}
          href={`/console/reimbursements?view=${tab.value}`}
          className={`rb-summary__tab${tab.value === active ? ' is-active' : ''}`}
          aria-current={tab.value === active ? 'page' : undefined}
        >
          {tab.label}
        </ConsoleLink>
      ))}
    </nav>
  );
}

export function SummaryScreen() {
  const params = useSearchParams();
  const router = useRouter();
  const region = useAsyncRegion<ReimbursementConfig>({ load: reimbursementsApi.config });
  const config = region.data;
  const useWorkspace = config?.workflow?.financeWorkspace === true;
  const redirecting = useWorkspace && !params.has('activity');

  useEffect(() => observePageResources(), []);
  useEffect(() => {
    if (!redirecting) return;
    void timeBrowserPhase(ROUTE, 'navigation', () => {
      router.replace('/console/reimbursements?view=activities');
    });
  }, [redirecting, router]);

  const mayReadActivity = !useWorkspace || (config?.workflow?.permissions ?? []).some((permission) => ['final', 'view'].includes(permission));
  const blocked = config !== undefined && (config.available === false || !mayReadActivity);

  return (
    <div className="wspad rb-summary stack-6">
      {blocked ? (
        <PageHead title="活动终审" />
      ) : (
        <PageHead
          label="财务报销"
          title="活动终审"
          description="核定支出并预览报销材料。需要修改的申请可以直接退回初审。"
          actions={
            <ButtonLink variant="secondary" href="/console/reimbursements?view=activities">
              返回活动列表
            </ButtonLink>
          }
        />
      )}
      {useWorkspace && !blocked ? <FinanceTabs active="activities" /> : null}
      {(region.loading && !region.loaded) || redirecting ? <SkeletonRows count={6} /> : null}
      {region.error ? <ErrorState title="活动汇总暂不可用" error={region.error} onRetry={region.reload} /> : null}
      {config && !redirecting ? (
        config.available === false ? (
          <div className="stack-4">
            <Notice tone="neutral">{config.message}</Notice>
            <div>
              <ButtonLink variant="secondary" href="/console/reimbursements">
                返回财务管理
              </ButtonLink>
            </div>
          </div>
        ) : !mayReadActivity ? (
          <div className="stack-4">
            <Notice tone="warning" title="当前账号没有活动终审查看权限">
              活动终审资料面向终审与财务查看账号开放。
            </Notice>
            <div>
              <ButtonLink variant="secondary" href="/console/reimbursements">
                返回财务管理
              </ButtonLink>
            </div>
          </div>
        ) : (
          <SummaryWorkspace config={config} />
        )
      ) : null}
      {region.refreshError ? (
        <div data-slot="region-refresh-error">
          <ErrorState title="活动汇总暂不可用" error={region.refreshError} onRetry={region.reload} />
        </div>
      ) : null}
    </div>
  );
}

function SummaryWorkspace({ config }: { config: ReimbursementConfig }) {
  const params = useSearchParams();
  const useWorkspace = config.workflow?.financeWorkspace === true;
  const checks = useSummaryChecks();

  const load = useCallback(async (): Promise<SummaryPayload> => {
    const [a, r, s, fresh] = await Promise.all([
      reimbursementsApi.activities(),
      reimbursementsApi.list(),
      reimbursementsApi.summaries(),
      reimbursementsApi.config(),
    ]);
    const workflow = fresh.workflow;
    const workspace = workflow?.financeWorkspace === true;
    const mayGenerate = may(workflow, 'final');
    const activityReview = workflow?.activityReview === true;
    let financeItems: SummaryRow[];
    let operator: { name?: string; phone?: string };
    if (workspace) {
      const finance = (await reimbursementsApi.finance()) as unknown as FinancePayload;
      financeItems = finance.items;
      operator = { ...finance.operator };
    } else {
      financeItems = deriveFinanceItems(r.requests);
      operator = {};
    }
    // Native parity: getAccountProfile() fills a missing operator phone. The synthetic
    // preview server does not implement /api/auth/account (404 on every load), so the
    // port keeps the profile-missing outcome: the phone stays an explicit required field.
    return {
      activities: a.activities,
      requests: r.requests.map(asRequest),
      history: s.summaries,
      financeItems,
      operator,
      mayGenerate,
      activityReview,
    };
  }, []);
  const region = useAsyncRegion<SummaryPayload>({ load });
  const payload = region.data;

  const activities = payload?.activities ?? EMPTY_ACTIVITIES;
  const requests = payload?.requests ?? EMPTY_REQUESTS;
  const history = payload?.history ?? EMPTY_HISTORY;
  const financeItems = payload?.financeItems ?? EMPTY_ROWS;
  const mayGenerate = payload?.mayGenerate ?? false;
  const activityReview = payload?.activityReview ?? false;

  const [activityId, setActivityId] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [order, setOrder] = useState<string[]>([]);
  const [drafts, setDrafts] = useState<Record<string, SettlementDraft>>({});
  const [handlerName, setHandlerName] = useState('');
  const [handlerPhone, setHandlerPhone] = useState('');
  const [fillDate, setFillDate] = useState(localDate);
  const [merge, setMerge] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [decisionFeedback, setDecisionFeedback] = useState<Feedback | null>(null);
  const [editHint, setEditHint] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [materialsRow, setMaterialsRow] = useState<SummaryRow | null>(null);
  const [materialsSubject, setMaterialsSubject] = useState<SummaryRow | null>(null);
  const [editingRequest, setEditingRequest] = useState<FinanceRequest | null>(null);
  const [returning, setReturning] = useState<SummaryRow[] | null>(null);
  const [activityEditor, setActivityEditor] = useState<{ open: boolean; item: ReimbursementActivityRecord | null }>({ open: false, item: null });
  const [preview, setPreview] = useState<PreviewState | null>(null);
  const [record, setRecord] = useState<SummaryRecord | null>(null);

  const defaultSelectRef = useRef(true);
  const draftAttemptRef = useRef<{ fingerprint: string; key: string } | null>(null);
  const openedRecordRef = useRef(false);
  const controlsRef = useRef(new Map<string, FieldHandle>());
  const nameRef = useRef<FieldHandle | null>(null);
  const phoneRef = useRef<FieldHandle | null>(null);
  const dateRef = useRef<FieldHandle | null>(null);
  const editButtonRef = useRef<HTMLButtonElement | null>(null);
  const painted = useRef(false);

  useEffect(() => {
    if (painted.current || !region.loaded) return;
    painted.current = true;
    void timeBrowserPhase(
      ROUTE,
      'paint',
      () =>
        new Promise<void>((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
        }),
    );
  }, [region.loaded]);

  const currentActivity = activities.find((item) => item.id === activityId);
  const entries = useMemo(
    () => financeItems.filter((row) => row.activityId === currentActivity?.id && row.canSummarize),
    [financeItems, currentActivity],
  );
  const candidates = useMemo(() => requests.filter((request) => entries.some((row) => row.requestId === request.id)), [requests, entries]);
  const crossChecks = useMemo(() => new Map(candidates.map((request) => [request.id, requestCrossChecks(request)])), [candidates]);
  const itemOrder = useMemo(() => {
    const byKey = new Map(entries.map((entry) => [financeRowKey(entry), entry]));
    return order.map((key) => byKey.get(key)).filter((row): row is SummaryRow => Boolean(row));
  }, [order, entries]);

  /** Activity select: keep the current choice, then the URL, then the first. */
  useEffect(() => {
    if (!payload) return;
    const previous = activityId || params.get('activity') || '';
    const next = activities.some((item) => item.id === previous) ? previous : (activities[0]?.id ?? '');
    if (next !== activityId) {
      defaultSelectRef.current = true;
      setActivityId(next);
    }
  }, [payload, activities, activityId, params]);

  /** Default-select the first 20 candidates' rows once; otherwise prune. */
  useEffect(() => {
    // Wait until the activity choice lands: on first load the activity effect sets
    // activityId in the same commit, so entries are still empty here. Consuming the
    // flag now would select nothing and never retry.
    if (!payload || !currentActivity) return;
    const selectDefault = defaultSelectRef.current;
    defaultSelectRef.current = false;
    if (selectDefault) {
      const first20 = new Set(candidates.slice(0, 20).map((request) => request.id));
      setSelected(new Set(entries.filter((row) => first20.has(row.requestId)).map(financeRowKey)));
      return;
    }
    const allowed = new Set(entries.map(financeRowKey));
    setSelected((previous) => {
      const next = new Set([...previous].filter((key) => allowed.has(key)));
      return next.size === previous.size ? previous : next;
    });
  }, [payload, currentActivity, entries, candidates]);

  /** Order survives reloads: keep valid keys in place, append new rows. */
  useEffect(() => {
    const valid = new Set(entries.map(financeRowKey));
    setOrder((previous) => {
      const kept = previous.filter((key) => valid.has(key));
      const keptSet = new Set(kept);
      const appended = entries.map(financeRowKey).filter((key) => !keptSet.has(key));
      const next = [...kept, ...appended];
      return next.length === previous.length && next.every((key, index) => key === previous[index]) ? previous : next;
    });
  }, [entries]);

  const operatorName = payload?.operator.name;
  const operatorPhone = payload?.operator.phone;
  useEffect(() => {
    if (operatorName) setHandlerName(operatorName);
    if (operatorPhone) setHandlerPhone(operatorPhone);
  }, [operatorName, operatorPhone]);

  useEffect(() => {
    if (openedRecordRef.current || !payload) return;
    const linked = params.get('summary');
    if (!linked) return;
    openedRecordRef.current = true;
    const found = history.find((item) => item.id === linked);
    if (found) setRecord(found);
  }, [payload, history, params]);

  useEffect(() => {
    if (!editHint) return;
    editButtonRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    editButtonRef.current?.focus({ preventScroll: true });
  }, [editHint]);

  useEffect(() => {
    if (materialsRow) setMaterialsSubject(materialsRow);
  }, [materialsRow]);

  const selectActivity = (value: string) => {
    setActivityId(value);
    setFeedback(null);
    setDecisionFeedback(null);
    setEditHint(false);
    defaultSelectRef.current = true;
  };

  const toggleRow = (row: SummaryRow, checked: boolean) => {
    const keys = useWorkspace ? [financeRowKey(row)] : entries.filter((entry) => entry.requestId === row.requestId).map(financeRowKey);
    setSelected((previous) => {
      const next = new Set(previous);
      for (const key of keys) {
        if (checked) next.add(key);
        else next.delete(key);
      }
      return next;
    });
  };

  const patchSettlement = (key: string, patch: Partial<SettlementDraft>) => {
    setDrafts((previous) => {
      const row = entries.find((entry) => financeRowKey(entry) === key);
      const base = row ? settlementDraft(row, previous, key) : { amount: '', reason: '' };
      return { ...previous, [key]: { ...base, ...patch } };
    });
  };

  const moveRow = (index: number, direction: -1 | 1) => {
    const a = itemOrder[index];
    const b = itemOrder[index + direction];
    if (!a || !b) return;
    const ka = financeRowKey(a);
    const kb = financeRowKey(b);
    setOrder((previous) => {
      const ia = previous.indexOf(ka);
      const ib = previous.indexOf(kb);
      if (ia < 0 || ib < 0) return previous;
      const next = [...previous];
      [next[ia], next[ib]] = [next[ib], next[ia]];
      return next;
    });
  };

  const registerControl = (name: string, handle: FieldHandle | null) => {
    if (handle) controlsRef.current.set(name, handle);
    else controlsRef.current.delete(name);
  };

  const promptActivityEdit = (message: string) => {
    setFeedback({ tone: 'error', title: '暂不能生成汇总', message });
    setEditHint(true);
  };

  const chosenEntries = itemOrder.filter((row) => selected.has(financeRowKey(row)));
  const amounts = chosenEntries.map((row) => settlementCents(settlementDraft(row, drafts, financeRowKey(row)).amount, row));
  const total = amounts.includes(null) ? '待校验' : reimbursementAmount(amounts.reduce<number>((sum, amount) => sum + (amount ?? 0), 0));
  const selectionCount = `已选择 ${chosenEntries.length} 项支出 · 核定合计 ${total}`;
  const pending = new Set(chosenEntries.map((row) => row.requestId)).size;

  const generate = async () => {
    if (generating || !currentActivity) return;
    const item = currentActivity;
    const handlers: [RefObject<FieldHandle | null>, string][] = [
      [nameRef, handlerName],
      [phoneRef, handlerPhone],
      [dateRef, fillDate],
    ];
    for (const [ref, value] of handlers) {
      ref.current?.setError(null);
      if (!value.trim()) {
        ref.current?.setError('请填写此项');
        ref.current?.focus();
        return;
      }
    }
    const missing = activityMissingFields(item);
    if (missing.length) {
      promptActivityEdit(`请先补齐：${missing.join('、')}。`);
      return;
    }
    setEditHint(false);
    if (useWorkspace) {
      for (const row of chosenEntries) {
        const key = financeRowKey(row);
        const draft = settlementDraft(row, drafts, key);
        const amount = settlementCents(draft.amount, row);
        const valid = amount !== null;
        const missingReason = amount !== row.amountCents && !draft.reason.trim();
        if (valid && !missingReason) continue;
        controlsRef.current.get(`${valid ? 'reason' : 'amount'}-${key}`)?.focus();
        setFeedback({
          tone: 'error',
          message: `${row.label}：${valid ? '核定金额有调整，请填写原因。' : '请输入有效金额，最多两位小数且不得超过可报销上限。'}`,
        });
        return;
      }
    }
    const body: SummaryCreateBody = {
      itemOrder: chosenEntries.map(({ requestId, itemId }) => ({ requestId, itemId })),
      activityId: item.id,
      activityRevision: item.revision,
      selections: candidates
        .filter((request) => chosenEntries.some((row) => row.requestId === request.id))
        .map((request) => ({
          requestId: request.id,
          revision: request.revision,
          ...(useWorkspace ? { itemIds: chosenEntries.filter((row) => row.requestId === request.id).map((row) => row.itemId) } : {}),
          ...(activityReview ? { stateVersion: request.stateVersion } : {}),
        })),
      ...(useWorkspace
        ? {
            settlements: chosenEntries.map((row) => {
              const draft = settlementDraft(row, drafts, financeRowKey(row));
              return { requestId: row.requestId, itemId: row.itemId, amount: draft.amount, reason: draft.reason };
            }),
          }
        : {}),
      mergeSameItems: activityReview ? false : merge,
      form: { handlerName: handlerName.trim(), handlerPhone: handlerPhone.trim(), fillDate },
      idempotencyKey: operationKey(),
    };
    setGenerating(true);
    setFeedback(null);
    try {
      if (activityReview) {
        const fingerprint = JSON.stringify({ ...body, idempotencyKey: '' });
        if (draftAttemptRef.current?.fingerprint !== fingerprint) draftAttemptRef.current = { fingerprint, key: body.idempotencyKey };
        const result = await reimbursementsApi.createSummary({ ...body, idempotencyKey: draftAttemptRef.current.key, duplicateMaterialsConfirmed: false });
        setRecord(result.summary);
        await region.reload();
        return;
      }
      const result = await reimbursementsApi.previewSummary(body);
      setPreview({ summary: result.summary, body });
    } catch (error) {
      const message = (error as ApiError)?.message || '生成未完成，请重试。';
      if (message.includes('请先补齐活动')) promptActivityEdit(message);
      else setFeedback({ tone: 'error', title: '暂不能生成汇总', message });
    } finally {
      setGenerating(false);
    }
  };

  const onReturnDone = (outcome: ReturnOutcome) => {
    if (outcome.failed.length) {
      void region.reload();
      return;
    }
    setReturning(null);
    setDrafts((previous) => {
      const next = { ...previous };
      const returned = new Set(outcome.groups.map((group) => group.requestId));
      for (const row of financeItems) if (returned.has(row.requestId)) delete next[financeRowKey(row)];
      return next;
    });
    setDecisionFeedback({ tone: 'success', message: `已将 ${outcome.groups.length} 笔申请退回初审。` });
    void region.reload();
  };

  const onActivitySaved = (activity: ReimbursementActivityRecord) => {
    setActivityEditor({ open: false, item: null });
    setActivityId(activity.id);
    setSelected(new Set());
    defaultSelectRef.current = true;
    setEditHint(false);
    setFeedback(null);
    void region.reload();
  };

  const unlinked = requests.filter((request) => !request.activityId || !request.expenseItems?.length).length;
  const unfinished = activityReview
    ? financeItems.filter(
        (row) => row.activityId === currentActivity?.id && !row.separateReimbursement && ['pending', 'initial_returned', 'returned'].includes(row.status),
      )
    : EMPTY_ROWS;
  const separate = activityReview
    ? financeItems.filter((row) => row.activityId === currentActivity?.id && row.separateReimbursement && row.approvedCents === null)
    : EMPTY_ROWS;
  const historyRows = history.filter((item) => !currentActivity || item.activity.id === currentActivity.id);
  const activityOptions = [
    { value: '', label: '请选择活动' },
    ...activities.map((item) => ({ value: item.id, label: `${item.name}${item.date ? ` · ${item.date}` : ''}` })),
  ];
  const materialsRequest = materialsSubject ? requests.find((request) => request.id === materialsSubject.requestId) : undefined;

  return (
    <>
      <div className="stack-6" data-slot="region" aria-busy={region.loading || undefined}>
        {region.loading && !region.loaded ? <SkeletonRows count={6} /> : null}
        {payload ? (
          <>
            <Panel
              className="rb-summary__panel"
              footer={
                mayGenerate ? (
                  <div className="rb-summary__footer">
                    <div className="stack-1">
                      <p className="t-secondary" aria-live="polite">
                        {selectionCount}
                      </p>
                      <p className="t-caption">
                        {activityReview ? '先生成草稿预览，再确认终审通过。退回按整笔申请处理。' : '核对支出及材料顺序后生成报销单。'}
                      </p>
                    </div>
                    <div className="rb-summary__tools">
                      {activityReview && itemOrder.length ? (
                        <Button variant="secondary" disabled={!pending || generating} onClick={() => setReturning(chosenEntries)}>
                          {pending ? `退回本批 ${pending} 笔申请` : '退回所选申请'}
                        </Button>
                      ) : null}
                      <Button variant="primary" disabled={!chosenEntries.length || generating} loading={generating} onClick={generate}>
                        生成报销单和合并材料
                      </Button>
                    </div>
                  </div>
                ) : undefined
              }
            >
              <div className="stack-5">
                <div className="rb-summary__toolbar">
                  <Field
                    className="rb-summary__activity"
                    label="选择活动"
                    name="summaryActivity"
                    searchable
                    options={activityOptions}
                    value={activityId}
                    onInput={(event) => selectActivity(event.target.value)}
                  />
                  {mayGenerate ? (
                    <div className="rb-summary__tools">
                      <Button
                        ref={editButtonRef}
                        variant="primary"
                        className={editHint ? 'is-attention' : undefined}
                        aria-describedby={editHint ? 'summary-activity-edit-hint' : undefined}
                        disabled={!currentActivity}
                        onClick={() => {
                          if (!currentActivity) return;
                          setEditHint(false);
                          setActivityEditor({ open: true, item: currentActivity });
                        }}
                      >
                        编辑活动资料
                      </Button>
                      <Button variant="ghost" icon={PlusIcon} onClick={() => setActivityEditor({ open: true, item: null })}>
                        新建活动资料
                      </Button>
                    </div>
                  ) : null}
                </div>
                {editHint ? (
                  <p id="summary-activity-edit-hint" className="rb-summary__edit-hint" aria-live="polite">
                    从这里补齐活动资料，再预览汇总表。
                  </p>
                ) : null}
                {currentActivity ? (
                  <details className="rb-summary__details rb-summary__activity-info">
                    <summary className="t-h4">{`${currentActivity.name} · ${currentActivity.category || '未分类'} · 活动资料`}</summary>
                    <dl className="rb-summary__dl">
                      <div>
                        <dt>活动名称</dt>
                        <dd>{currentActivity.name}</dd>
                      </div>
                      <div>
                        <dt>举办校区</dt>
                        <dd>{currentActivity.campus || '待补充'}</dd>
                      </div>
                      <div>
                        <dt>日期 / 地点</dt>
                        <dd>{`${currentActivity.date || '待补充'} · ${currentActivity.location || '待补充'}`}</dd>
                      </div>
                      <div>
                        <dt>活动人数</dt>
                        <dd>{currentActivity.participantCount ?? '待补充'}</dd>
                      </div>
                      <div>
                        <dt>目的与内容</dt>
                        <dd>{currentActivity.description || '待补充'}</dd>
                      </div>
                    </dl>
                  </details>
                ) : (
                  <Notice tone="neutral">请先创建活动资料，后续申请使用同一个活动关联。</Notice>
                )}
                {mayGenerate ? (
                  <SectionHead title="支出条目与材料顺序" description="勾选要纳入的支出，排序同时应用于报销表和附件。调整核定金额须填写原因。" />
                ) : null}
                {mayGenerate ? (
                  <div className="stack-3">
                    {!candidates.length ? (
                      <EmptyState
                        icon={FileIcon}
                        title={currentActivity ? '暂无可汇总申请' : '先选择活动'}
                        description={currentActivity ? '本活动尚无审核通过且明细完整、未纳入汇总的申请。' : '创建或选择活动后查看可汇总申请。'}
                      />
                    ) : null}
                    {unlinked ? <Notice tone="neutral">{`${unlinked} 笔申请缺少活动关联或明细，待用户端对接后再参与汇总。`}</Notice> : null}
                    {candidates.length > 20 ? <Notice tone="neutral">可汇总申请超过 20 笔，本次默认勾选前 20 笔。</Notice> : null}
                    {unfinished.length ? (
                      <Notice tone="warning">{`本活动另有 ${unfinished.length} 项尚未完成初审，本批不会纳入，请确认是否等待材料齐全后再生成。`}</Notice>
                    ) : null}
                    {separate.length ? (
                      <Notice tone="warning">{`非南京大学抬头，请按实际渠道另行报销：${separate.map((row) => `${row.applicant} · ${row.label}`).join('、')}`}</Notice>
                    ) : null}
                  </div>
                ) : (
                  <Notice tone="neutral">当前权限可查看活动资料和已生成的汇总。</Notice>
                )}
                {mayGenerate && itemOrder.length ? (
                  <div className="stack-3">
                    <p className="t-caption rb-summary__scroll-hint">横向滑动表格可查看核验、材料与退回操作。</p>
                    <OrderTable
                      rows={itemOrder}
                      requests={candidates}
                      crossChecks={crossChecks}
                      selected={selected}
                      drafts={drafts}
                      useWorkspace={useWorkspace}
                      activityReview={activityReview}
                      mayGenerate={mayGenerate}
                      onToggle={toggleRow}
                      onSettlement={patchSettlement}
                      onMove={moveRow}
                      onMaterials={setMaterialsRow}
                      onReturn={(row) => setReturning([row])}
                      onEditRequest={(row) => setEditingRequest((requests.find((request) => request.id === row.requestId) as FinanceRequest | undefined) ?? null)}
                      registerControl={registerControl}
                    />
                  </div>
                ) : null}
                {mayGenerate ? (
                  <div className="rb-summary__handler">
                    <Field
                      ref={nameRef}
                      label="经办人"
                      name="summaryHandlerName"
                      required
                      maxLength={50}
                      value={handlerName}
                      readOnly={Boolean(operatorName)}
                      onInput={(event) => setHandlerName(event.target.value)}
                    />
                    <Field
                      ref={phoneRef}
                      label="联系电话"
                      name="summaryHandlerPhone"
                      required
                      maxLength={50}
                      hint="自动使用终审账号联系电话；账号未填写时可在此补齐。"
                      value={handlerPhone}
                      readOnly={Boolean(operatorPhone)}
                      onInput={(event) => setHandlerPhone(event.target.value)}
                    />
                    <Field ref={dateRef} label="填报日期" name="summaryFillDate" type="date" required value={fillDate} onInput={(event) => setFillDate(event.target.value)} />
                  </div>
                ) : null}
                {!activityReview ? (
                  <Checkbox label="合并相同项目与备注" description="保留每行对应的原申请；不同备注仍分行。" checked={merge} onCheckedChange={(value) => setMerge(value === true)} />
                ) : null}
                <div aria-live="polite">{feedback ? <Notice tone={feedback.tone} title={feedback.title}>{feedback.message}</Notice> : null}</div>
                <div aria-live="polite">
                  {decisionFeedback ? (
                    <Notice tone={decisionFeedback.tone} title={decisionFeedback.title}>
                      {decisionFeedback.message}
                    </Notice>
                  ) : null}
                </div>
              </div>
            </Panel>
            <section className="stack-4">
              <SectionHead title="已生成的汇总" description="草稿可继续终审，终审通过后进入待打款。" />
              <div className="stack-3">
                {historyRows.length ? (
                  historyRows.map((item) => (
                    <div key={item.id} className="rb-summary__history-row">
                      <div className="rb-summary__history-body">
                        <b>{`${item.activity.name} · ${reimbursementAmount(item.totalCents)}`}</b>
                        <p className="t-caption">{`${item.code} · ${item.selections.length} 笔申请 · ${item.rows.length} 行支出`}</p>
                      </div>
                      <Button variant="secondary" onClick={() => setRecord(item)}>
                        {item.status === 'draft' && mayGenerate ? '预览与终审' : '查看与下载'}
                      </Button>
                    </div>
                  ))
                ) : (
                  <p className="t-secondary">尚未生成汇总表。</p>
                )}
              </div>
            </section>
          </>
        ) : null}
        {region.error ? <ErrorState title="活动汇总暂不可用" error={region.error} onRetry={region.reload} /> : null}
        {region.refreshError ? (
          <div data-slot="region-refresh-error">
            <ErrorState title="活动汇总暂不可用" error={region.refreshError} onRetry={region.reload} />
          </div>
        ) : null}
      </div>

      <Drawer
        open={materialsRow !== null}
        onOpenChange={(open) => {
          if (!open) setMaterialsRow(null);
        }}
        title={materialsSubject?.label ?? '申请材料'}
        eyebrow="财务报销"
        className="rb-summary"
        width={1000}
      >
        {materialsRequest ? <BundleDetails request={materialsRequest} checks={checks} originalsFirst mergedFirst={false} /> : null}
      </Drawer>
      <EditRequestDrawer
        request={editingRequest}
        onOpenChange={(open) => {
          if (!open) setEditingRequest(null);
        }}
        onSaved={() => {
          setEditingRequest(null);
          setDrafts({});
          void region.reload();
        }}
      />
      <ReturnToInitialDrawer
        rows={returning}
        financeItems={financeItems}
        history={history}
        onOpenChange={(open) => {
          if (!open) setReturning(null);
        }}
        onDone={onReturnDone}
      />
      <ActivityEditDrawer
        open={activityEditor.open}
        item={activityEditor.item}
        useWorkspace={useWorkspace}
        onOpenChange={(open) => setActivityEditor((previous) => ({ ...previous, open }))}
        onSaved={onActivitySaved}
      />
      <PreviewDrawer
        preview={preview}
        onOpenChange={(open) => {
          if (!open) setPreview(null);
        }}
        onCreated={() => void region.reload()}
      />
      <RecordDrawer
        record={record}
        mayGenerate={mayGenerate}
        onOpenChange={(open) => {
          if (!open) setRecord(null);
        }}
        onReviewed={() => {
          setRecord(null);
          void region.reload();
        }}
      />
    </>
  );
}