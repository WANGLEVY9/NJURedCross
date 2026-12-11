'use client';

/**
 * 活动变更申请抽屉 —— 原生 activity-change-editor.js:24-160（切片 B 独占）。
 *
 * §5.4：原生已经是 `openDrawer`（合规），但 `beforeClose:()=>!busy` 只挡「正在保存」。
 * 这里补 `useDrawerDraft`（**在 effect 中安装**，NOTES §11.13），审核通过/提交成功后
 * 只 `markSaved()`；提交成功走 `release()` 再重新读取，与原生一致。
 *
 * §5.2：原生读取失败只留一条 notice + 一个按钮；这里用 `useAsyncRegion` 的
 * `ErrorState` + 重试，抽屉保持打开，已填内容不丢。
 *
 * 变更提交的「核对」是**读**（`GET …?request=<requestId>`），不是重发写请求，
 * 所以不适用 `useUncertainAction`；`requestId` 仍然只在首次生成（§3.2 幂等）。
 *
 * OverlayHost 挂在 root layout，位于 FlashProvider 之外：body 组件不能调
 * `useFlash()`，notify 由页面树里的 hook 捕获后作为 prop 传入（不用模块级中继）。
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { ACTIVITY_FEEDBACK_FORMS } from '@njuredcross/shared/activity-taxonomy';
import { activityChangePatch, isActivityChangeSupported } from '@njuredcross/shared/activity-change';
import { useFlash, type ConsoleFlash } from '@/components/console/flash';
import { useAsyncRegion } from '@/components/ui/async-region';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { SkeletonRows } from '@/components/ui/skeleton';
import { confirmAction, openDrawer, useDrawerDraft, type OverlayController } from '@/components/ui/overlay';
import {
  CHANGE_STATUS_LABELS,
  activityConfig,
  previewChangeRequest,
  readChangeRequest,
  reviewChangeRequest,
  submitChangeRequest,
  type ChangeComparison,
  type ChangeEntry,
  type ChangeRequestPayload,
} from './draft-api';
import type { CatalogEvent } from './workspace-model';

type Notify = (flash: ConsoleFlash) => void;

/**
 * `ACTIVITY_TAG_GROUPS` / `ACTIVITY_FEEDBACK_CHOICES` are not in the shared forward
 * list (§7.1). Both are closed data dictionaries, transcribed verbatim from
 * public/app/shared/activity-taxonomy.js:29-31 and :51; `ACTIVITY_FEEDBACK_FORMS`
 * itself *is* forwarded and stays the single source of the labels.
 */
const TAG_GROUPS: readonly { name: string; tags: readonly string[] }[] = [
  { name: '青年参与', tags: ['同伴教育', '探索人道法', '特殊儿童', '气候防灾'] },
];
const FEEDBACK_CHOICES: readonly string[] = ['simple-rating', 'short-summary'];
const KNOWN_TAGS: readonly string[] = TAG_GROUPS.flatMap((group) => group.tags);

const SCHEDULING_FIELDS: readonly string[] = ['windowStart', 'windowEnd', '报名日期', '报名时段', '服务时长', '培训时长', '交通时长'];

interface ChangeField {
  name: string;
  label: string;
  type: string;
  multiline: boolean;
  rows: number;
  required: boolean;
  min?: number;
  step?: number | 'any';
  options?: { value: string; label: string }[];
}

function displayValue(field: string, value: unknown): string {
  if (field === '活动反馈模板') return ACTIVITY_FEEDBACK_FORMS[String(value)]?.label || '按活动标签默认';
  return String(value ?? '') || '未填写';
}

/** comparison() — activity-change-editor.js:13-22. */
export function ActivityChangeComparison({ changes }: { changes: ChangeComparison[] }): ReactElement {
  return (
    <div className="table-wrap">
      <table className="table activity-change-comparison">
        <caption className="sr-only">活动修改前后对比</caption>
        <thead>
          <tr>
            {['修改项目', '修改前', '修改后'].map((text) => (
              <th key={text} scope="col">
                {text}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {changes.map((change) => (
            <tr key={change.field}>
              <th scope="row">{change.field}</th>
              <td>{displayValue(change.field, change.before)}</td>
              <td>{displayValue(change.field, change.after)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function changeFields(current: CatalogEvent, tagValue: string): ChangeField[] {
  const config = activityConfig(current);
  const window = config.window as { start?: string; end?: string } | undefined;
  const ended = current['状态'] === '已结束';
  const definitions: [string, string, boolean?][] = ended
    ? [
        ['活动标签', 'text'],
        ['活动反馈模板', 'text'],
        ['活动名称', 'text'],
        ['地点', 'text'],
        ['工作内容', 'text', true],
      ]
    : [
        ['活动名称', 'text'],
        ['地点', 'text'],
        ['容量', 'number'],
        ['工作内容', 'text', true],
        ['通知草稿', 'text', true],
        ...(window ? ([['windowStart', 'datetime-local'], ['windowEnd', 'datetime-local']] as [string, string][]) : ([['报名日期', 'date'], ['报名时段', 'text']] as [string, string][])),
        ['服务时长', 'number'],
        ['培训时长', 'number'],
        ['交通时长', 'number'],
      ];

  return definitions.map(([name, type, multiline]) => {
    const field: ChangeField = {
      name,
      label: name === 'windowStart' ? '活动开始时间' : name === 'windowEnd' ? '活动结束时间' : name,
      type,
      multiline: multiline === true,
      rows: name === '通知草稿' ? 5 : 3,
      required: name !== '活动标签' && name !== '活动反馈模板',
    };
    if (type === 'number') {
      field.min = name === '容量' ? 1 : 0;
      field.step = name === '容量' ? 1 : 'any';
    }
    if (type === 'datetime-local') field.step = 1;
    if (name === '活动反馈模板') {
      field.options = [
        { value: '', label: '按活动标签默认' },
        ...FEEDBACK_CHOICES.map((value) => ({ value, label: ACTIVITY_FEEDBACK_FORMS[value].label })),
      ];
    }
    if (name === '活动标签') {
      field.options = [
        { value: '', label: '未分类' },
        ...TAG_GROUPS.flatMap((group) => group.tags.map((tag) => ({ value: tag, label: `${group.name}／${tag}` }))),
        ...(tagValue && !KNOWN_TAGS.includes(tagValue) ? [{ value: tagValue, label: tagValue }] : []),
      ];
    }
    return field;
  });
}

function initialValues(current: CatalogEvent, fields: ChangeField[]): Record<string, string> {
  const config = activityConfig(current);
  const window = config.window as { start?: string; end?: string } | undefined;
  const values: Record<string, string> = {};
  for (const field of fields) {
    const name = field.name;
    if (name === '活动标签') values[name] = String(config.activityTag || '');
    else if (name === '活动反馈模板') values[name] = String(config.feedbackTemplate || '');
    else if (name === 'windowStart') values[name] = String(window?.start ?? '').slice(0, 19);
    else if (name === 'windowEnd') values[name] = String(window?.end ?? '').slice(0, 19);
    else values[name] = String(current[name] ?? '');
  }
  return values;
}

interface BodyProps {
  event: CatalogEvent;
  registrations: Record<string, unknown>[];
  onSaved: () => void | Promise<void>;
  notify: Notify;
  holder: { current: OverlayController | null };
}

function ChangeRequestBody({ event, registrations, onSaved, notify, holder }: BodyProps): ReactElement {
  const [controller, setController] = useState<OverlayController | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState('');
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [patch, setPatch] = useState<Record<string, string> | null>(null);
  const [changes, setChanges] = useState<ChangeComparison[]>([]);
  const [reason, setReason] = useState('');
  const busyRef = useRef(false);
  const valuesRef = useRef(values);
  const seedRef = useRef<string | null>(null);
  const requestIdRef = useRef<string>('');
  const lookupRef = useRef<string | undefined>(undefined);
  const handles = useRef(new Map<string, FieldHandle>());

  const load = useCallback(() => readChangeRequest(event, lookupRef.current), [event]);
  const { data, error, loading, loaded, reload } = useAsyncRegion<ChangeRequestPayload>({ load });

  useEffect(() => {
    valuesRef.current = values;
  }, [values]);

  // 抽屉 body 由 OverlayHost 投影，controller 只能在 effect 里取（渲染期不得读 ref）。
  useEffect(() => {
    setController(holder.current);
  }, [holder]);

  const guard = useDrawerDraft(controller, {
    readExtraState: () => ({ values: valuesRef.current, reason }),
    isBusy: () => busyRef.current,
  });

  const entry: ChangeEntry | null = data?.result ?? null;
  const formEvent = data?.event;
  const expectedDigest = data?.expectedDigest ?? '';
  const canSubmit = data?.canSubmit === true;
  const supported = Boolean(formEvent) && isActivityChangeSupported(formEvent as CatalogEvent);
  const history = useMemo(() => data?.history ?? [], [data]);
  const hasRegistrations = registrations.length > 0;

  const fields = useMemo(
    () => (formEvent && canSubmit && supported && !entry ? changeFields(formEvent, String(activityConfig(formEvent).activityTag || '')) : []),
    [formEvent, canSubmit, supported, entry],
  );

  // 只在首次拿到该 digest 的投影时铺表单；重试/刷新不得覆盖用户已填内容（§5.2）。
  useEffect(() => {
    if (!formEvent || entry || !canSubmit || !supported || !expectedDigest) return;
    if (seedRef.current === expectedDigest) return;
    seedRef.current = expectedDigest;
    requestIdRef.current = crypto.randomUUID();
    setValues(initialValues(formEvent, changeFields(formEvent, String(activityConfig(formEvent).activityTag || ''))));
    setPatch(null);
    setChanges([]);
    setUncertain(false);
    setFeedback('');
  }, [formEvent, entry, canSubmit, supported, expectedDigest]);

  // 播种提交后重设基线，否则未编辑的表单也被判为脏。
  useEffect(() => {
    if (!guard || !seedRef.current) return;
    guard.markSaved();
  }, [guard, expectedDigest, entry]);

  const close = useCallback(() => {
    void controller?.close();
  }, [controller]);

  const changed = useCallback(async () => {
    try {
      await onSaved();
    } catch {
      setFeedback('操作已保存，页面刷新失败，请稍后重新加载活动。');
    }
  }, [onSaved]);

  const setBusyBoth = useCallback((next: boolean) => {
    busyRef.current = next;
    setBusy(next);
  }, []);

  const reloadWith = useCallback(
    async (requestId?: string) => {
      lookupRef.current = requestId;
      await reload();
    },
    [reload],
  );

  /* ---- 审核（pending / applying） ---- */

  const review = useCallback(
    async (decision: 'approve' | 'return', target: ChangeEntry) => {
      if (busyRef.current) return;
      const text = reason.trim();
      if (decision === 'return' && !text) {
        setFeedback('请填写退回原因。');
        return;
      }
      const confirmed = await confirmAction({
        title: decision === 'approve' ? '通过活动变更？' : '退回活动变更？',
        description: decision === 'approve' ? '通过后更新正式活动，保留原活动编号和已有报名记录。' : '正式活动保持不变，申请人可核对后重新申请。',
        confirmLabel: decision === 'approve' ? '确认通过变更' : '确认退回变更',
      });
      if (!confirmed) return;
      setBusyBoth(true);
      try {
        const result = await reviewChangeRequest(event, target.proposal.id, {
          version: target.version,
          decision,
          reason: decision === 'return' ? text : '',
        });
        lookupRef.current = result.proposal.id;
        await reload();
        setReason('');
        setFeedback(decision === 'approve' ? '活动变更已通过。' : '活动变更已退回。');
        guard?.markSaved();
        await changed();
      } catch (failure) {
        setFeedback(failure instanceof Error ? failure.message : '审核结果待核实，请刷新申请状态。');
        notify({ tone: 'error', title: failure instanceof Error ? failure.message : '审核结果待核实' });
      } finally {
        setBusyBoth(false);
      }
    },
    [reason, event, reload, guard, changed, notify, setBusyBoth],
  );

  /** applying：用原 decision/version/reason 重放同一次审核，不产生新申请。 */
  const recheckApplying = useCallback(
    async (target: ChangeEntry) => {
      if (busyRef.current) return;
      setBusyBoth(true);
      try {
        const result = await reviewChangeRequest(event, target.proposal.id, {
          version: target.version,
          decision: target.decision === 'return' ? 'return' : 'approve',
          reason: target.reason || '',
        });
        lookupRef.current = result.proposal.id;
        await reload();
        guard?.markSaved();
        await changed();
      } catch (failure) {
        setFeedback(failure instanceof Error ? failure.message : '应用结果仍待核实。');
      } finally {
        setBusyBoth(false);
      }
    },
    [event, reload, guard, changed, setBusyBoth],
  );

  /* ---- 申请表单 ---- */

  const onFieldInput = useCallback((name: string, value: string) => {
    setValues((previous) => ({ ...previous, [name]: value }));
    setPatch(null);
    setChanges([]);
  }, []);

  const showPreview = useCallback(async () => {
    if (busyRef.current || uncertain || !formEvent) return;
    for (const field of fields) {
      const handle = handles.current.get(field.name);
      const control = handle?.control;
      if (control && !control.disabled && !control.reportValidity()) return;
    }
    setBusyBoth(true);
    setPatch(null);
    try {
      const next = activityChangePatch(formEvent, valuesRef.current);
      if (!Object.keys(next).length) {
        setFeedback('尚未修改任何信息。');
        return;
      }
      const result = await previewChangeRequest(formEvent, { patch: next, expectedDigest });
      setPatch(result.patch);
      setChanges(result.changes);
      setFeedback('请核对修改前后对比，再提交审核。');
    } catch (failure) {
      setFeedback(failure instanceof Error ? failure.message : '变更对比生成失败');
    } finally {
      setBusyBoth(false);
    }
  }, [uncertain, formEvent, fields, expectedDigest, setBusyBoth]);

  const recheckSubmit = useCallback(async () => {
    if (!formEvent) return;
    try {
      const result = await readChangeRequest(formEvent, requestIdRef.current);
      if (result.result) {
        lookupRef.current = requestIdRef.current;
        await reload();
        guard?.markSaved();
        await changed();
      }
    } catch (failure) {
      const status = (failure as { status?: number }).status;
      setFeedback(status === 404 ? '尚未查到申请，请保留当前输入，稍后再次核对。' : '暂时无法核实提交结果，请稍后再试。');
    }
  }, [formEvent, reload, guard, changed]);

  const submit = useCallback(async () => {
    if (busyRef.current || uncertain || !patch || !formEvent) return;
    setBusyBoth(true);
    try {
      await submitChangeRequest(formEvent, { requestId: requestIdRef.current, patch, expectedDigest });
      guard?.release();
      setFeedback('变更申请已提交，正式活动尚未修改。');
      await reloadWith(requestIdRef.current);
      await changed();
    } catch (failure) {
      const status = (failure as { status?: number }).status;
      setFeedback(failure instanceof Error ? failure.message : '提交失败，输入已保留。');
      if (!status || status >= 500 || status === 408) {
        setUncertain(true);
        setFeedback('提交结果待核实，输入已保留，请先核对申请状态。');
      }
    } finally {
      setBusyBoth(false);
    }
  }, [uncertain, patch, formEvent, expectedDigest, guard, reloadWith, changed, setBusyBoth]);

  /* ---- 渲染 ---- */

  if (loading && !loaded) return <SkeletonRows count={5} />;
  if (error) return <ErrorState title="变更申请读取失败" error={error} onRetry={() => void reload()} />;

  const statusLine = feedback ? (
    <p className="t-caption t-muted" role="status" aria-label="活动变更状态" aria-live="polite">
      {feedback}
    </p>
  ) : null;

  if (entry) {
    const proposal = entry.proposal;
    const canReview = entry.canReview === true;
    return (
      <div className="activity-change-editor stack-4">
        <div className="row-2 row-wrap">
          <Badge tone={entry.status === 'approved' ? 'success' : entry.status === 'returned' ? 'warning' : 'info'}>
            {CHANGE_STATUS_LABELS[entry.status] || '状态待核对'}
          </Badge>
          <strong>{String(event['活动名称'] ?? '')}</strong>
        </div>
        <Notice tone="neutral">审核通过前，正式活动和已有报名保持原状。</Notice>
        <ActivityChangeComparison changes={proposal.changes} />
        {entry.reason ? <Notice tone="neutral">{`审核说明：${entry.reason}`}</Notice> : null}
        {entry.status === 'pending' && canReview ? (
          <Field
            name="change-return-reason"
            label="退回原因"
            multiline
            rows={2}
            maxLength={500}
            value={reason}
            disabled={busy}
            onInput={(event_) => setReason(event_.target.value)}
          />
        ) : null}
        {entry.status === 'applying' ? <Notice tone="warning">上一次应用结果尚未确认，请勿重复提交新申请。</Notice> : null}
        {statusLine}
        <div className="row-2 row-wrap">
          {entry.status === 'pending' && canReview ? (
            <>
              <Button variant="primary" disabled={busy} onClick={() => void review('approve', entry)}>
                通过变更
              </Button>
              <Button disabled={busy} onClick={() => void review('return', entry)}>
                退回变更
              </Button>
            </>
          ) : null}
          {entry.status === 'applying' && canReview ? (
            <Button disabled={busy} onClick={() => void recheckApplying(entry)}>
              核对应用结果
            </Button>
          ) : null}
          {entry.status === 'returned' ? (
            <Button
              disabled={busy}
              onClick={() => {
                seedRef.current = null;
                void reloadWith(undefined);
              }}
            >
              重新填写变更申请
            </Button>
          ) : null}
          {feedback && (entry.status === 'pending' || entry.status === 'applying') ? (
            <Button variant="ghost" disabled={busy} onClick={() => void reloadWith(proposal.id)}>
              核对申请状态
            </Button>
          ) : null}
          <Button variant="ghost" disabled={busy} onClick={close}>
            关闭
          </Button>
        </div>
        {history.length ? <ChangeHistory history={history} /> : null}
      </div>
    );
  }

  if (formEvent && canSubmit && supported) {
    return (
      <div className="activity-change-editor stack-4">
        <Notice tone="neutral">这是变更草稿，提交后等待审核。审核通过前，公众端仍使用原活动信息。</Notice>
        {hasRegistrations ? <Notice tone="neutral">已有报名记录，日期、时段和时长规则保持原样。</Notice> : null}
        <div className="activity-change-fields">
          {fields.map((field) => (
            <Field
              key={field.name}
              ref={(handle) => {
                if (handle) handles.current.set(field.name, handle);
                else handles.current.delete(field.name);
              }}
              name={field.name}
              label={field.label}
              type={field.type}
              multiline={field.multiline}
              rows={field.rows}
              required={field.required}
              min={field.min}
              step={field.step}
              options={field.options ?? null}
              value={values[field.name] ?? ''}
              disabled={busy || (hasRegistrations && SCHEDULING_FIELDS.includes(field.name))}
              onInput={(event_) => onFieldInput(field.name, event_.target.value)}
            />
          ))}
        </div>
        {changes.length ? (
          <div className="activity-change-preview">
            <ActivityChangeComparison changes={changes} />
          </div>
        ) : null}
        {statusLine}
        <div className="row-2 row-wrap">
          <Button disabled={busy || uncertain} onClick={() => void showPreview()}>
            预览变更对比
          </Button>
          <Button variant="primary" disabled={busy || uncertain || !patch} onClick={() => void submit()}>
            提交变更审核
          </Button>
          {uncertain ? (
            <Button disabled={busy} onClick={() => void recheckSubmit()}>
              核对提交结果
            </Button>
          ) : null}
          <Button variant="ghost" disabled={busy} onClick={close}>
            取消
          </Button>
        </div>
        {history.length ? <ChangeHistory history={history} /> : null}
      </div>
    );
  }

  return (
    <div className="activity-change-editor stack-4">
      <Notice tone="neutral">当前活动或账号不支持提交变更，请联系活动负责人。</Notice>
      {history.length ? <ChangeHistory history={history} /> : null}
      <div className="row-2 row-wrap">
        <Button variant="ghost" onClick={close}>
          关闭
        </Button>
      </div>
    </div>
  );
}

function ChangeHistory({ history }: { history: NonNullable<ChangeRequestPayload['history']> }): ReactElement {
  return (
    <section className="stack-3">
      <h3 className="t-h3">最近100条已通过的信息修改</h3>
      {history.map((item, index) => (
        <article className="stack-2" key={`${item.proposal.id}-${index}`}>
          <p className="t-caption t-muted">{`修改人：${item.proposal.actor ?? '—'} · 审核人：${item.reviewer || '—'} · ${item.updatedAt ?? ''}`}</p>
          <ActivityChangeComparison changes={item.proposal.changes} />
        </article>
      ))}
    </section>
  );
}

/**
 * 切片 C 通过 `useAdminInformationDrawer({ openChangeRequest })` 注入本入口
 * （§4.4：`状态==='已结束'` 必须走变更申请，不是直接 PATCH）。
 */
export function useActivityChangeDrawer(): {
  open: (event: CatalogEvent, onSaved: () => void | Promise<void>, registrations?: Record<string, unknown>[]) => void;
} {
  const { notify } = useFlash();

  const open = useCallback(
    (event: CatalogEvent, onSaved: () => void | Promise<void>, registrations: Record<string, unknown>[] = []) => {
      const holder: { current: OverlayController | null } = { current: null };
      const controller = openDrawer({
        title: '活动变更申请',
        eyebrow: '活动管理 · 重新审核',
        width: 960,
        body: <ChangeRequestBody event={event} registrations={registrations} onSaved={onSaved} notify={notify} holder={holder} />,
      });
      holder.current = controller;
    },
    [notify],
  );

  return { open };
}