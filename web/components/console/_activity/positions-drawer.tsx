'use client';

/**
 * 配置报名岗位 —— `pages/activity-positions.js`（77 行）的 React 重实现。
 *
 * 原生 `configureProjectPositions(event, onSaved, {onContinue, onBack, steps})` 是一个
 * width:1080 的 workspace Drawer。这里保留同一份业务规则、文案、端点与 payload 键：
 * `POST {eventBase}/configure-positions`，body 只有 `deadline` / `positions` / `token`。
 *
 * 三处原生 DOM 语义的 React 等价：
 *  - `setFormControlsLocked(drawer.body, true)` → 每个控件 `disabled={busy}`（不查 DOM）；
 *  - `protectDrawerDraft(..., {readFields: () => [], readExtraState: read})` → `useDrawerDraft`
 *    同样排除 DOM 快照，否则日历面板里临时的时/分/秒 input 会被算进草稿基线；
 *  - `reportValidity()` 链 → 通过 `FieldHandle.control` 按原生顺序逐个调用。
 *
 * 关闭顺序是硬约束：守卫在 busy 时拒绝关闭，所以先落 busy 再 `close()`。
 *
 * 不接 `useUncertainAction`：本端点没有客户端 requestId，服务端用
 * `inputHash + token` 自行判定 retry（lib/events/project-positions.js:86-88），
 * 失败后原样重发同一份 payload 即为核对，原生也正是「保留输入 + 报错 + 重试」。
 */
import { useCallback, useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { useFlash, type ConsoleFlash } from '@/components/console/flash';
import { Button } from '@/components/ui/button';
import { Field, type FieldHandle } from '@/components/ui/field';
import { confirmAction, openDrawer, useDrawerDraft, type OverlayController } from '@/components/ui/overlay';
import { request } from '@/lib/api';
import { DateTimeField } from './date-time-field';
import { eventBase, textOf } from './roster-api';
import { parseConfig, text } from './service-state';
import type { CatalogEvent } from './workspace-model';

type Notify = (flash: ConsoleFlash) => void;

const HOUR_FIELDS = ['serviceHours', 'trainingHours', 'travelHours'] as const;
type HourKey = (typeof HOUR_FIELDS)[number];

/** 原生 inputs[] 的顺序：校验与 payload 键序都按它。 */
const FIELD_KEYS = ['name', 'capacity', 'location', 'campus', 'start', 'end', ...HOUR_FIELDS, 'work'] as const;
type FieldKey = (typeof FIELD_KEYS)[number];

const CAMPUSES = ['鼓楼', '仙林', '浦口', '苏州'].map((value) => ({ value, label: `${value}校区` }));
const MAX_POSITIONS = 200;
const MAX_TOTAL = 100000;
const WORK_HINT = '填写此岗位的具体任务与要求（选填，最多 500 字）。';
const EDITOR_HINT =
  '可在审批前准备岗位。复制后修改名称、时间或地点；保存不会自动发布。已发布活动修改安排后需重新统一发布，已有报名记录的岗位不能移除或改写。';

const local = (value: unknown) => text(value).slice(0, 19);

let sequence = 0;

type PositionValues = {
  name: string;
  capacity: string;
  location: string;
  campus: string;
  start: string;
  end: string;
  serviceHours: string;
  trainingHours: string;
  travelHours: string;
  work: string;
};

type PositionItem = PositionValues & {
  id: string;
  positionId?: string;
};

/** 服务端只接受这些键；空时长字段必须**缺席**而不是空串（原生 readItem 的过滤）。 */
interface PositionPayload {
  name: string;
  capacity: string;
  location: string;
  campus: string;
  start: string;
  end: string;
  serviceHours?: string;
  trainingHours?: string;
  travelHours?: string;
  work: string;
  positionId?: string;
}

interface PositionsPayload {
  deadline: string;
  positions: PositionPayload[];
}

interface PositionPlan {
  deadline?: string;
  positions?: Record<string, unknown>[];
  eventIds?: string[];
  token?: string;
}

interface PositionsConfig {
  window?: { start?: string; end?: string };
  registrationLimit?: string | number;
  positionDraft?: PositionPlan;
  positionPlan?: PositionPlan;
  service?: unknown;
  training?: unknown;
  travel?: unknown;
}

export interface ConfigurePositionsResult {
  events?: unknown[];
  groupId?: string;
  unchanged?: boolean;
  draft?: boolean;
  previousCapacity?: number;
  capacity?: number;
  capacityAdjusted?: boolean;
  previousRegistrationLimit?: number;
  registrationLimit?: number;
  registrationLimitAdjusted?: boolean;
  noticeUpdated?: boolean;
  noticeReviewRequired?: boolean;
}

export interface PositionsDrawerOptions {
  onContinue?: (result: ConfigurePositionsResult) => void | Promise<void>;
  onBack?: () => void | Promise<void>;
  steps?: ReactNode;
}

export type PositionsSavedHandler = (result: ConfigurePositionsResult) => unknown;

interface PositionsContext {
  plan?: PositionPlan;
  originalCapacity: number;
  originalLimit: number;
  windowStart: string;
  windowEnd: string;
  exclusiveMax: string;
  token: string;
  service: unknown;
  training: unknown;
  travel: unknown;
}

function buildContext(event: CatalogEvent): PositionsContext {
  const config = parseConfig(event) as PositionsConfig;
  const plan = config.positionDraft ?? config.positionPlan;
  const originalCapacity = Number(event['容量']);
  const originalLimit = Math.max(originalCapacity, Number(config.registrationLimit ?? originalCapacity));
  // 原生用**原始** window.end 求时间戳：local() 会丢掉 +08:00，落到浏览器时区就错了。
  const endTimestamp = Date.parse(text(config.window?.end));
  return {
    plan,
    originalCapacity,
    originalLimit,
    windowStart: local(config.window?.start),
    windowEnd: local(config.window?.end),
    exclusiveMax: Number.isFinite(endTimestamp) ? new Date(endTimestamp - 1000 + 8 * 3600000).toISOString().slice(0, 19) : '',
    token: textOf(event.positionToken) || textOf(plan?.token) || textOf(event['批准摘要']),
    service: config.service,
    training: config.training,
    travel: config.travel,
  };
}

function makeItem(seed: Record<string, unknown>): PositionItem {
  const value = (key: string) => {
    const raw = seed[key];
    return raw === null || raw === undefined ? (key === 'campus' ? '鼓楼' : '') : String(raw);
  };
  const positionId = seed.positionId;
  return {
    id: `position-${++sequence}`,
    name: value('name'),
    capacity: value('capacity'),
    location: value('location'),
    campus: value('campus'),
    start: local(seed.start),
    end: local(seed.end),
    serviceHours: value('serviceHours'),
    trainingHours: value('trainingHours'),
    travelHours: value('travelHours'),
    work: seed.work ? String(seed.work) : '',
    positionId: typeof positionId === 'string' && positionId ? positionId : undefined,
  };
}

function seedItems(plan: PositionPlan | undefined): PositionItem[] {
  const rows = plan?.positions || [{}];
  return rows.map((row, index) => makeItem({ ...row, positionId: plan?.eventIds?.[index] || row.positionId }));
}

function itemValues(item: PositionItem): PositionValues {
  return {
    name: item.name,
    capacity: item.capacity,
    location: item.location,
    campus: item.campus,
    start: item.start,
    end: item.end,
    serviceHours: item.serviceHours,
    trainingHours: item.trainingHours,
    travelHours: item.travelHours,
    work: item.work,
  };
}

function positionPayload(item: PositionItem): PositionPayload {
  const head = {
    name: item.name,
    capacity: item.capacity,
    location: item.location,
    campus: item.campus,
    start: item.start,
    end: item.end,
  };
  const hours: Partial<Record<HourKey, string>> = {};
  for (const key of HOUR_FIELDS) if (item[key] !== '') hours[key] = item[key];
  return { ...head, ...hours, work: item.work, ...(item.positionId ? { positionId: item.positionId } : {}) };
}

function payloadOf(items: readonly PositionItem[], deadline: string): PositionsPayload {
  return { deadline, positions: items.map(positionPayload) };
}

function hourHint(key: HourKey, inherited: unknown): string {
  return `选填，留空继承活动${inherited === undefined ? '' : `的 ${String(inherited)} 小时`}。${key === 'serviceHours' ? '填写时须大于 0。' : ''}`;
}

const HOUR_LABELS: Record<HourKey, string> = {
  serviceHours: '服务时长（小时）',
  trainingHours: '培训时长（小时）',
  travelHours: '交通时长（小时）',
};

interface BodyProps {
  event: CatalogEvent;
  onSaved?: PositionsSavedHandler;
  options?: PositionsDrawerOptions;
  notify: Notify;
  holder: { current: OverlayController | null };
}

function PositionsDrawerBody({ event, onSaved, options, notify, holder }: BodyProps): ReactElement {
  const [context] = useState(() => buildContext(event));
  const [items, setItems] = useState<PositionItem[]>(() => seedItems(context.plan));
  const [deadline, setDeadline] = useState(() => local(context.plan?.deadline));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [controller, setController] = useState<OverlayController | null>(null);

  const busyRef = useRef(false);
  const stateRef = useRef({ items, deadline });
  const initialRef = useRef('');
  const handles = useRef(new Map<string, FieldHandle>());
  const pendingFocus = useRef<string | null>(null);
  const errorRef = useRef<HTMLParagraphElement | null>(null);
  const addButtonRef = useRef<HTMLButtonElement | null>(null);

  const onContinue = options?.onContinue;
  const onBack = options?.onBack;
  const steps = options?.steps;

  useEffect(() => {
    stateRef.current = { items, deadline };
  }, [items, deadline]);

  // 原生 initial 在播种完成后立刻取；此 effect 声明在 stateRef 同步之后，挂载时顺序成立。
  useEffect(() => {
    initialRef.current = JSON.stringify(payloadOf(stateRef.current.items, stateRef.current.deadline));
  }, []);

  useEffect(() => {
    setController(holder.current);
  }, [holder]);

  const guard = useDrawerDraft(controller, {
    readFields: () => [],
    readExtraState: () => payloadOf(stateRef.current.items, stateRef.current.deadline),
    isBusy: () => busyRef.current,
  });

  useEffect(() => {
    if (error) errorRef.current?.scrollIntoView({ block: 'nearest' });
  }, [error]);

  useEffect(() => {
    const key = pendingFocus.current;
    if (!key) return;
    pendingFocus.current = null;
    handles.current.get(key)?.focus();
  }, [items]);

  const registerControl = (key: string, handle: FieldHandle | null) => {
    if (handle) handles.current.set(key, handle);
    else handles.current.delete(key);
  };

  const patch = (id: string, key: FieldKey, value: string) => {
    setError(null);
    setItems((previous) => previous.map((item) => (item.id === id ? { ...item, [key]: value } : item)));
  };

  const add = (seed: Record<string, unknown> = {}, focus = false) => {
    if (stateRef.current.items.length >= MAX_POSITIONS) {
      notify({ tone: 'warning', title: '最多配置 200 个岗位' });
      return;
    }
    const item = makeItem(seed);
    setItems((previous) => [...previous, item]);
    if (focus) pendingFocus.current = `${item.id}:name`;
  };

  const remove = (id: string) => {
    setItems((previous) => previous.filter((item) => item.id !== id));
    addButtonRef.current?.focus();
  };

  const save = useCallback(async () => {
    if (busyRef.current) return;
    const deadlineHandle = handles.current.get('deadline');
    if (deadlineHandle?.control && !deadlineHandle.control.reportValidity()) return;
    for (const item of stateRef.current.items) {
      for (const key of FIELD_KEYS) {
        const handle = handles.current.get(`${item.id}:${key}`);
        if (handle?.control && !handle.control.reportValidity()) return;
      }
    }

    const payload = payloadOf(stateRef.current.items, stateRef.current.deadline);
    const total = payload.positions.reduce((sum, position) => sum + Number(position.capacity), 0);
    if (payload.positions.some((position) => position.serviceHours !== undefined && Number(position.serviceHours) <= 0)) {
      setError('岗位服务时长填写时须大于 0，留空则继承活动配置。');
      return;
    }
    const keys = payload.positions.map((position) => JSON.stringify([position.start, position.end, position.location.trim(), position.name.trim()]));
    const message = !payload.positions.length
      ? '请至少添加一个岗位。'
      : total > MAX_TOTAL
        ? '岗位总名额不能超过 100000 人。'
        : new Set(keys).size !== keys.length
          ? '存在重复岗位，请修改复制岗位的名称、时间或地点。'
          : payload.positions.some((position) => position.end <= position.start)
            ? '岗位结束时间必须晚于开始时间。'
            : payload.deadline >= context.windowEnd
              ? '报名截止须早于活动结束。'
              : '';
    setError(message || null);
    if (message) return;

    if (event['状态'] === '报名中' && JSON.stringify(payload) !== initialRef.current) {
      const confirmed = await confirmAction({
        title: '保存并暂停项目报名？',
        description: '新岗位安排保存后，整个项目暂停接受新报名。已有报名保留；请检查后点击“统一发布岗位”重新开放。',
        confirmLabel: '保存岗位安排',
      });
      if (!confirmed) return;
    }

    busyRef.current = true;
    setBusy(true);
    try {
      const saved = await request<{ ok?: boolean; result?: ConfigurePositionsResult }>(`${eventBase(event._id)}/configure-positions`, {
        method: 'POST',
        body: { ...payload, token: context.token },
      });
      const result = saved.result ?? {};
      const changes: string[] = [];
      if (!result.unchanged && result.capacityAdjusted) changes.push(`活动容量已从 ${result.previousCapacity} 提升至 ${result.capacity} 人`);
      if (!result.unchanged && result.registrationLimitAdjusted) {
        changes.push(`报名上限已从 ${result.previousRegistrationLimit} 提升至 ${result.registrationLimit} 人`);
      }
      guard?.markSaved();
      // 守卫在 busy 时拒绝关闭：必须先落 busy 再 close()，否则覆盖层永久卡死。
      busyRef.current = false;
      setBusy(false);
      await controller?.close();
      notify({
        tone: 'success',
        title: [
          result.unchanged ? '岗位安排未变化' : result.draft ? '岗位安排已保存，等待活动审批' : '岗位已保存，请在活动信息中统一发布',
          ...changes,
        ].join('；'),
      });
      if (result.noticeReviewRequired) notify({ tone: 'warning', title: '手工通知已保留，请核对通知中的名额说明后再发布' });
      try {
        if ((await onSaved?.(result)) === false) {
          notify({ tone: 'warning', title: '岗位已保存，请刷新活动列表' });
          return;
        }
        if (onContinue) await onContinue(result);
      } catch {
        notify({ tone: 'warning', title: '岗位已保存，请刷新活动列表' });
      }
    } catch (caught) {
      const failure = caught as Error & { status?: number };
      if (failure?.name !== 'AbortError') {
        notify({
          tone: 'error',
          title: failure?.status === 0 ? '网络连接中断' : '岗位保存未完成，输入已保留；请核对后重试',
          message: failure?.message || '请稍后重试，或联系平台管理员。',
        });
      }
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [context, controller, event, guard, notify, onContinue, onSaved]);

  useEffect(() => {
    controller?.setFooter(
      <>
        <Button
          variant="ghost"
          disabled={busy}
          onClick={async () => {
            if ((await controller?.close()) && onBack) await onBack();
          }}
        >
          {onBack ? '上一步' : '取消'}
        </Button>
        <span className="flex-1" />
        <Button variant="primary" loading={busy} disabled={busy} onClick={() => void save()}>
          {onContinue ? '保存并继续通知' : '保存岗位安排'}
        </Button>
      </>,
    );
  }, [busy, controller, onBack, onContinue, save]);

  const total = items.reduce((sum, item) => sum + (Number(item.capacity) || 0), 0);
  const rises: string[] = [];
  if (total > context.originalCapacity) rises.push(`活动容量将从 ${context.originalCapacity} 提升至 ${total} 人`);
  if (total > context.originalLimit) rises.push(`报名上限将从 ${context.originalLimit} 提升至 ${total} 人`);
  const warning =
    total > MAX_TOTAL
      ? '岗位总名额不能超过 100000 人，请减少名额后保存。'
      : rises.length
        ? `保存后${rises.join('，')}。默认通知名额将同步更新；手工通知不会覆盖，请核对其中的名额说明。`
        : '';
  const summary = `${items.length} 个岗位 · 总名额 ${total} 人 · 活动容量 ${context.originalCapacity} 人 · 报名上限 ${context.originalLimit} 人`;

  return (
    <div className="position-editor stack-5">
      {steps}
      <section className="position-editor__overview grid items-start gap-6 border-b border-line pb-5 sm:grid-cols-2">
        <div className="stack-2">
          <p className="t-label">报名安排</p>
          <strong className="position-editor__summary t-strong" aria-live="polite">
            {summary}
          </strong>
          <p className="position-editor__error t-caption text-error" role="status" aria-live="polite" hidden={!warning}>
            {warning}
          </p>
          <p className="t-caption t-muted">
            {`活动范围：${context.windowStart.replace('T', ' ')} — ${context.windowEnd.replace('T', ' ')}（北京时间）`}
          </p>
        </div>
        <DateTimeField
          ref={(handle) => registerControl('deadline', handle)}
          name="deadline"
          label="统一报名截止（北京时间）"
          required
          max={context.exclusiveMax}
          disabled={busy}
          value={deadline}
          onInput={(input) => {
            setError(null);
            setDeadline(input.target.value);
          }}
        />
      </section>
      <p className="t-caption t-muted">{EDITOR_HINT}</p>
      <p ref={errorRef} className="position-editor__error t-caption text-error" role="alert" hidden={!error}>
        {error}
      </p>
      <div className="position-editor__list stack-6">
        {items.map((item, index) => (
          <section key={item.id} className="position-editor__item min-w-0 rounded-lg border border-line bg-surface p-5">
            <header className="position-editor__item-head row-3 row-wrap row-between mb-5 border-b border-line pb-4">
              <h3 className="t-h3 [overflow-wrap:anywhere]">{`${String(index + 1).padStart(2, '0')} · ${item.name || '新岗位'}`}</h3>
              <div className="position-editor__actions row-2 row-wrap">
                <Button size="sm" disabled={busy} onClick={() => add(itemValues(item), true)}>
                  复制岗位
                </Button>
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => remove(item.id)}>
                  移除此岗位
                </Button>
              </div>
            </header>
            <div className="position-editor__grid grid gap-5 sm:grid-cols-2">
              <Field
                ref={(handle) => registerControl(`${item.id}:name`, handle)}
                name="name"
                label="岗位名称"
                required
                maxLength={500}
                disabled={busy}
                value={item.name}
                onInput={(input) => patch(item.id, 'name', input.target.value)}
              />
              <Field
                ref={(handle) => registerControl(`${item.id}:capacity`, handle)}
                name="capacity"
                label="可报名人数"
                type="number"
                required
                step={1}
                min={1}
                max={MAX_TOTAL}
                disabled={busy}
                value={item.capacity}
                onInput={(input) => patch(item.id, 'capacity', input.target.value)}
              />
              <Field
                ref={(handle) => registerControl(`${item.id}:location`, handle)}
                name="location"
                label="服务地点"
                required
                maxLength={500}
                disabled={busy}
                value={item.location}
                onInput={(input) => patch(item.id, 'location', input.target.value)}
              />
              <Field
                ref={(handle) => registerControl(`${item.id}:campus`, handle)}
                name="campus"
                label="校区"
                required
                options={CAMPUSES}
                disabled={busy}
                value={item.campus}
                onInput={(input) => patch(item.id, 'campus', input.target.value)}
              />
              <DateTimeField
                ref={(handle) => registerControl(`${item.id}:start`, handle)}
                name="start"
                label="岗位开始时间"
                required
                min={context.windowStart}
                max={context.windowEnd}
                disabled={busy}
                value={item.start}
                onInput={(input) => patch(item.id, 'start', input.target.value)}
              />
              <DateTimeField
                ref={(handle) => registerControl(`${item.id}:end`, handle)}
                name="end"
                label="岗位结束时间"
                required
                min={context.windowStart}
                max={context.windowEnd}
                disabled={busy}
                value={item.end}
                onInput={(input) => patch(item.id, 'end', input.target.value)}
              />
              {HOUR_FIELDS.map((key) => (
                <Field
                  key={key}
                  ref={(handle) => registerControl(`${item.id}:${key}`, handle)}
                  name={key}
                  label={HOUR_LABELS[key]}
                  type="number"
                  step="any"
                  min={0}
                  max={MAX_TOTAL}
                  hint={hourHint(key, key === 'serviceHours' ? context.service : key === 'trainingHours' ? context.training : context.travel)}
                  disabled={busy}
                  value={item[key]}
                  onInput={(input) => patch(item.id, key, input.target.value)}
                />
              ))}
              <Field
                ref={(handle) => registerControl(`${item.id}:work`, handle)}
                name="work"
                label="岗位工作内容"
                multiline
                rows={4}
                maxLength={500}
                hint={WORK_HINT}
                className="position-editor__work sm:col-span-2"
                disabled={busy}
                value={item.work}
                onInput={(input) => patch(item.id, 'work', input.target.value)}
              />
            </div>
          </section>
        ))}
      </div>
      <div>
        <Button ref={addButtonRef} disabled={busy} onClick={() => add({}, true)}>
          添加岗位
        </Button>
      </div>
    </div>
  );
}

/** 与 `useContactDrawer` 同形：目录/发布面板在工具条上并列挂载。 */
export function usePositionsDrawer(): {
  open: (event: CatalogEvent, onSaved?: PositionsSavedHandler, options?: PositionsDrawerOptions) => void;
} {
  const { notify } = useFlash();

  const open = useCallback(
    (event: CatalogEvent, onSaved?: PositionsSavedHandler, options?: PositionsDrawerOptions) => {
      const holder: { current: OverlayController | null } = { current: null };
      const controller = openDrawer({
        title: '配置报名岗位',
        description: textOf(event['活动名称']),
        width: 1080,
        workspace: true,
        body: <PositionsDrawerBody event={event} onSaved={onSaved} options={options} notify={notify} holder={holder} />,
      });
      holder.current = controller;
    },
    [notify],
  );

  return { open };
}