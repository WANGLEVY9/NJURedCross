'use client';

/**
 * 排班来源与模板抽屉 —— 原生 `console/pages/activity-schedule-source.js`（124 行）。
 * D1-aux 独占；契约冻结在 `workspace-legacy-model.ts:167`（ScheduleSourceHandle）。
 * 端点全部走本切片独占的 `schedule-source-api.ts`，不自拼路径。
 *
 * 逐字保留的原生语义：
 *  - `:11` 先读 `blood-schedule-source`；`:14` 再读 `blood-week`，**catch 后 automation=null**
 *    （自动化总览需要活动全局权限，没权限时只保留只读说明）。所以自动化区块是**可选**的。
 *  - `:15-21` body 顺序：说明 notice → definitionList(4) → 报名占位 notice →
 *    自动化区块 → 维护 notice → 模板表 / 模板缺失 warning。
 *  - `:23` 刷新排班：`if(busy)return` → 锁按钮 → `await onRefresh()` → `await drawer.close()`；
 *    宿主回调**抛错**（`legacy-activity-workspace.js:386` 忙时 throw）时 reportError('排班刷新失败')，
 *    抽屉**不关**；宿主回调提前 return（用户拒绝放弃未保存时长）时原生照样关抽屉 —— 保留。
 *  - `:39` `reload()` 吞掉刷新失败：「刷新失败不撤销已完成的写入」。写入成功后的刷新与
 *    底部「刷新排班」是**两条不同路径**，不能合并。
 *  - `:38` `p.t-caption[aria-live=polite]` 原生**从未写入**（死占位），保留空节点。
 *  - `:52` 生成按钮禁用条件只有 `Boolean(next.error||next.exists)`。
 *  - `:66` 写入成功后**不重读 blood-week**：周次列表与卡片文案保持旧值，直到重新打开抽屉。
 *  - `:78` 发布时间校验顺序与文案：空 → '请选择开放报名时间'；不晚于现在 → '请选择未来的北京时间'。
 *  - `:83` 取消定时 `disabled:!week.publishAt`，body `publishAt:null`（不是缺省）。
 *  - `:105-107` 时间校验只检查**小时**是否整数：`''.split(':').map(Number)` → `[0]`，
 *    所以清空 time 输入会静默按 00:00 提交（`generateMinute||0`）。这是原生 quirk，不修。
 *  - `:59-60` 概览里的 `clock({hour,minute})` **不带 ?? 缺省**，缺字段时原生渲染
 *    'undefined:undefined'；表单里的 `:99,:102` 才带 `??9 / ??0`。两处分别保留。
 *
 * 既定升级（SPEC :522 / §5.2）：
 *  - 原生这个抽屉**完全没有关闭守卫**（`openDrawer` 不自动装），可编辑字段裸奔；
 *    这里装 `useDrawerDraft`，`isBusy` 读 ref（子组件写入计数 + 底部刷新），保存成功只 `markSaved()`。
 *  - 读取失败原生只 reportError 且抽屉根本不打开；这里抽屉先开，用冻结的 `ErrorState` + 重试。
 *  - 校验反馈用 `Field.setError` + `shake`（房屋先例 `_outreach/pipeline/schedule-drawer.tsx:72`），
 *    文案与判定顺序照原生 `setCustomValidity`。
 *
 * body 由 OverlayHost 投影（ConsoleShell/FlashProvider 之外），所以**不调用 useFlash**：
 * `notify` 由页面树里的 hook 捕获后当 prop 传进来。
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { shanghaiInstant } from '@njuredcross/shared/activity-window';
import { useFlash, type ConsoleFlash } from '@/components/console/flash';
import { useAsyncRegion } from '@/components/ui/async-region';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { confirmAction, openDrawer, useDrawerDraft, type DraftGuard, type OverlayController } from '@/components/ui/overlay';
import { SkeletonRows } from '@/components/ui/skeleton';
import type { ApiError } from '@/lib/api';
import { cn } from '@/lib/cn';
import { shake } from '@/lib/motion';
import { DefinitionList } from './activity-bits';
import {
  generateBloodWeek,
  publishBloodWeek,
  readBloodScheduleSource,
  readBloodWeek,
  saveBloodWeekSettings,
  type BloodScheduleSourcePayload,
  type BloodWeekNext,
  type BloodWeekRow,
  type BloodWeekSettings,
  type BloodWeekStatus,
} from './schedule-source-api';
import type { ScheduleSourceHandle } from './workspace-legacy-model';

type Notify = (flash: ConsoleFlash) => void;

/** openDrawer 同步返回 controller，但 body 元素先构造，所以用持有器回填。 */
interface Holder {
  current: OverlayController | null;
}

/** 原生 :28-32 的四个纯helper，逐字。 */
const WEEKDAYS: [string, string][] = [
  ['1', '周一'],
  ['2', '周二'],
  ['3', '周三'],
  ['4', '周四'],
  ['5', '周五'],
  ['6', '周六'],
  ['7', '周日'],
];
const TOGGLE_OPTIONS = [
  { value: 'true', label: '开启' },
  { value: 'false', label: '关闭' },
];
const TEMPLATE_COLUMNS = ['序号', '点位', '活动时间'];

function weekdayLabel(value: unknown): string {
  return WEEKDAYS.find(([day]) => day === String(value))?.[1] || '—';
}

function pad(value: unknown): string {
  return String(value).padStart(2, '0');
}

/** 原生 clock({hour,minute})：概览处不补缺省，'undefined:undefined' 是原生输出。 */
function clock(hour: unknown, minute: unknown): string {
  return `${pad(hour)}:${pad(minute)}`;
}

function instantText(value: string | null | undefined): string {
  return value ? `${Number(value.slice(5, 7))}月${Number(value.slice(8, 10))}日 ${value.slice(11, 16)}` : '报名已开放';
}

const FAILURE_HINT = '请稍后重试，或联系平台管理员。';

/** core/toast.js:141-147 的 reportError：AbortError 静默，离线换标题。 */
function reportFailure(notify: Notify, error: unknown, fallbackTitle: string): void {
  const failure = error as ApiError;
  if (failure?.name === 'AbortError') return;
  notify({
    tone: 'error',
    title: failure?.isOffline ? '网络连接中断' : fallbackTitle,
    message: (error as Error)?.message || FAILURE_HINT,
  });
}

/* ------------------------------------------------------------------ *
 *  周次卡片（原生 :73-93 weekRow）
 * ------------------------------------------------------------------ */

interface WeekCardProps {
  week: BloodWeekRow;
  notify: Notify;
  /** 原生 onChanged = `async()=>{await reload();}`，reload 吞掉刷新失败。 */
  onChanged: () => Promise<void>;
  onPersisted: () => void;
  trackBusy: (delta: number) => void;
}

function BloodWeekCard({ week, notify, onChanged, onPersisted, trackBusy }: WeekCardProps): ReactElement {
  const [editing, setEditing] = useState(false);
  const time = useRef<FieldHandle | null>(null);

  // 原生 :87 展开编辑区时 focus 时间输入；React 里必须在 commit 之后。
  useEffect(() => {
    if (editing) time.current?.focus();
  }, [editing]);

  const toggle = useCallback(() => setEditing((value) => !value), []);

  const saveTime = useCallback(async () => {
    const handle = time.current;
    const instant = shanghaiInstant(handle?.value ?? '');
    // 原生 :78 的判定顺序与文案，逐字。
    if (!instant) {
      handle?.setError('请选择开放报名时间');
      shake(handle?.control ?? null);
      return;
    }
    if (instant.timestamp <= Date.now()) {
      handle?.setError('请选择未来的北京时间');
      shake(handle?.control ?? null);
      return;
    }
    handle?.setError(null);
    trackBusy(1);
    try {
      await publishBloodWeek(week.monday, instant.canonical);
      notify({ tone: 'success', title: `${week.label} 将于 ${instantText(instant.canonical)} 开放报名` });
      onPersisted();
      await onChanged();
    } catch (error) {
      reportFailure(notify, error, '发布时间未保存');
    } finally {
      trackBusy(-1);
    }
  }, [notify, onChanged, onPersisted, trackBusy, week]);

  const cancelSchedule = useCallback(async () => {
    trackBusy(1);
    try {
      await publishBloodWeek(week.monday, null);
      notify({ tone: 'success', title: `${week.label} 已立即开放报名` });
      onPersisted();
      await onChanged();
    } catch (error) {
      reportFailure(notify, error, '发布时间未撤销');
    } finally {
      trackBusy(-1);
    }
  }, [notify, onChanged, onPersisted, trackBusy, week]);

  return (
    <article className="source-registration-card" aria-label={week.label}>
      <div className="source-registration-card__content">
        <h4>{week.label}</h4>
        <p className="t-caption">{`${week.monday} — ${week.sunday} · ${week.sessions} 个班次 · ${week.capacity} 个名额`}</p>
        <p className="t-caption">{week.publishAt ? `报名开放：${instantText(week.publishAt)}` : '报名开放时间：立即'}</p>
      </div>
      <div className="source-registration-card__action">
        <Button size="sm" onClick={toggle}>
          调整发布时间
        </Button>
      </div>
      {/* 原生 editor 常驻 DOM、只翻 hidden（base.css:327 有全局 [hidden]）。
          web 没有全局 [hidden] 规则，用 Tailwind hidden 工具类表达同一件事：
          输入保持挂载，fieldSnapshot 不会因为展开/收起而判定草稿变脏。 */}
      <div className={cn('row-2 row-wrap', !editing && 'hidden')}>
        <Field
          ref={(node) => {
            time.current = node;
          }}
          label="开放报名时间（北京时间）"
          name={`publish-${week.monday}`}
          type="datetime-local"
          step={60}
          defaultValue={week.publishAt ? week.publishAt.slice(0, 16) : ''}
        />
        <Button onClick={saveTime}>保存时间</Button>
        <Button variant="ghost" disabled={!week.publishAt} onClick={cancelSchedule}>
          取消定时
        </Button>
      </div>
    </article>
  );
}

/* ------------------------------------------------------------------ *
 *  自动化规则表单（原生 :95-124 settingsForm）
 * ------------------------------------------------------------------ */

interface SettingsFormProps {
  settings: BloodWeekSettings;
  notify: Notify;
  onSaved: () => Promise<void>;
  onPersisted: () => void;
  trackBusy: (delta: number) => void;
}

function BloodWeekSettingsForm({ settings, notify, onSaved, onPersisted, trackBusy }: SettingsFormProps): ReactElement {
  // 原生 field 是一次性种值（非受控）；这里用 lazy useState 种同一批初值，
  // 之后只由用户输入改写 —— 原生保存成功后也不回填服务端值。
  const [autoGenerate, setAutoGenerate] = useState(() => (settings.autoGenerate === false ? 'false' : 'true'));
  const [generateWeekday, setGenerateWeekday] = useState(() => String(settings.generateWeekday ?? 3));
  const [generateTime, setGenerateTime] = useState(() => clock(settings.generateHour ?? 9, settings.generateMinute ?? 0));
  const [autoPublish, setAutoPublish] = useState(() => (settings.autoPublish === false ? 'false' : 'true'));
  const [publishWeekday, setPublishWeekday] = useState(() => String(settings.publishWeekday ?? 4));
  const [publishTime, setPublishTime] = useState(() => clock(settings.publishHour ?? 9, settings.publishMinute ?? 0));
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  const save = useCallback(async () => {
    if (busyRef.current) return;
    const [generateHour, generateMinute] = generateTime.split(':').map(Number);
    const [publishHour, publishMinute] = publishTime.split(':').map(Number);
    // 原生 :107 只校验小时；空串 → Number('') === 0 → 通过。quirk 保留。
    if (!Number.isInteger(generateHour) || !Number.isInteger(publishHour)) {
      notify({ tone: 'warning', title: '请填写有效的北京时间' });
      return;
    }
    busyRef.current = true;
    setBusy(true);
    trackBusy(1);
    try {
      await saveBloodWeekSettings({
        autoGenerate: autoGenerate === 'true',
        generateWeekday: Number(generateWeekday),
        generateHour,
        generateMinute: generateMinute || 0,
        autoPublish: autoPublish === 'true',
        publishWeekday: Number(publishWeekday),
        publishHour,
        publishMinute: publishMinute || 0,
      });
      notify({ tone: 'success', title: '自动化规则已保存，下一次生成按新规则执行；已生成的周次可在上方单独调整。' });
      onPersisted();
      await onSaved();
    } catch (error) {
      reportFailure(notify, error, '自动化规则未保存');
    } finally {
      busyRef.current = false;
      setBusy(false);
      trackBusy(-1);
    }
  }, [autoGenerate, autoPublish, generateTime, generateWeekday, notify, onPersisted, onSaved, publishTime, publishWeekday, trackBusy]);

  return (
    <section className="stack-2" aria-label="自动排班规则">
      <h4 className="t-strong">自动排班规则</h4>
      <div className="activity-draft-grid">
        <Field
          label="每周自动生成"
          name="autoGenerate"
          options={TOGGLE_OPTIONS}
          value={autoGenerate}
          onInput={(event) => setAutoGenerate(event.target.value)}
        />
        <Field
          label="生成周几"
          name="generateWeekday"
          options={WEEKDAYS.map(([value, label]) => ({ value, label }))}
          value={generateWeekday}
          onInput={(event) => setGenerateWeekday(event.target.value)}
        />
        <Field label="生成时间（北京时间）" name="generateTime" type="time" value={generateTime} onInput={(event) => setGenerateTime(event.target.value)} />
        <Field
          label="生成后自动定时发布"
          name="autoPublish"
          options={TOGGLE_OPTIONS}
          value={autoPublish}
          onInput={(event) => setAutoPublish(event.target.value)}
        />
        <Field
          label="发布周几"
          name="publishWeekday"
          options={WEEKDAYS.map(([value, label]) => ({ value, label }))}
          value={publishWeekday}
          onInput={(event) => setPublishWeekday(event.target.value)}
        />
        <Field label="发布时间（北京时间）" name="publishTime" type="time" value={publishTime} onInput={(event) => setPublishTime(event.target.value)} />
      </div>
      <Notice tone="info">规则只在配置的时间点由后台执行一次；生成后该周次不会重复写入。修改规则不影响已生成周次的发布时间。</Notice>
      <Button variant="primary" disabled={busy} onClick={save}>
        保存自动化规则
      </Button>
    </section>
  );
}

/* ------------------------------------------------------------------ *
 *  自动化区块（原生 :35-71 bloodWeekAutomation）
 * ------------------------------------------------------------------ */

interface AutomationProps {
  data: BloodWeekStatus;
  notify: Notify;
  /** 宿主的 onRefresh：可能抛错，也可能提前 return。 */
  onRefresh: () => Promise<void>;
  onPersisted: () => void;
  trackBusy: (delta: number) => void;
}

function BloodWeekAutomation({ data, notify, onRefresh, onPersisted, trackBusy }: AutomationProps): ReactElement {
  const settings = data.settings ?? {};
  const weeks = data.weeks ?? [];
  // 原生 `data.next||{}`：缺省时每次渲染都是新对象，会让 generate 的手写 memo 失效
  // （react-hooks/exhaustive-deps）。useMemo 固定同一份空计划，语义不变。
  const next = useMemo<BloodWeekNext>(() => data.next ?? {}, [data.next]);

  // 原生 :39 —— 刷新失败不撤销已完成的写入。
  const reload = useCallback(async () => {
    try {
      await onRefresh();
    } catch {
      /* 刷新失败不撤销已完成的写入 */
    }
  }, [onRefresh]);

  const generate = useCallback(async () => {
    if (!next.monday) return;
    const ok = await confirmAction({
      title: `生成 ${next.label} 的献血车排班？`,
      description: `以底表 ${next.templateLabel || '最新周次'} 为模板，按同样的点位、班次与名额生成 ${next.positionCount || 0} 个岗位，只替换日期。已有报名、签到与时长不受影响；生成后按规则在活动广场开放报名。`,
      confirmLabel: '生成排班',
    });
    if (!ok) return;
    trackBusy(1);
    try {
      const { result } = await generateBloodWeek(next.monday);
      notify({
        tone: 'success',
        title: `已生成 ${result.label}：${result.rows} 个岗位，${result.publishAt ? `将于 ${instantText(result.publishAt)} 开放报名` : '报名已开放'}`,
      });
      onPersisted();
      await reload();
    } catch (error) {
      reportFailure(notify, error, '周次排班生成未完成');
    } finally {
      trackBusy(-1);
    }
  }, [next, notify, onPersisted, reload, trackBusy]);

  return (
    <section className="stack-3" aria-label="献血车周次自动化">
      <div className="stack-2">
        <h3 className="t-title">周次自动生成与发布</h3>
        <DefinitionList
          items={[
            ['下一周次', next.label ? `${next.label}（${next.monday} — ${next.sunday}）` : '—'],
            ['模板周次', next.templateLabel ? `${next.templateLabel} · 第 ${next.templateWeek} 周` : '—'],
            [
              '自动生成',
              settings.autoGenerate === false
                ? '已关闭'
                : `每${weekdayLabel(settings.generateWeekday)} ${clock(settings.generateHour, settings.generateMinute)}`,
            ],
            [
              '自动发布',
              settings.autoPublish === false
                ? '生成后立即开放'
                : `每${weekdayLabel(settings.publishWeekday)} ${clock(settings.publishHour, settings.publishMinute)}`,
            ],
          ]}
        />
        {next.error ? (
          <Notice tone="warning">{next.error}</Notice>
        ) : next.exists ? (
          <Notice tone="info">{`底表已有 ${next.label} 的排班记录，可在活动管理中按周次查看与发布。`}</Notice>
        ) : (
          <Notice>{`下一周次 ${next.label}（${next.monday} — ${next.sunday}），模板为底表 ${next.templateLabel}，将生成 ${next.positionCount} 个岗位。`}</Notice>
        )}
        {/* 原生 :38 的 aria-live 占位从未被写入，保留空节点（不删，也不填）。 */}
        <p className="t-caption" aria-live="polite" />
      </div>
      <Button variant="primary" disabled={Boolean(next.error || next.exists)} onClick={generate}>
        立即生成下一周次
      </Button>
      <div className="stack-2">
        <h4 className="t-strong">已生成的周次</h4>
        <div className="stack-2">
          {weeks.length ? (
            weeks.map((week) => (
              <BloodWeekCard key={week.key} week={week} notify={notify} onChanged={reload} onPersisted={onPersisted} trackBusy={trackBusy} />
            ))
          ) : (
            <Notice tone="info">底表还没有已生成的周次，可先生成下一周次。</Notice>
          )}
        </div>
      </div>
      <BloodWeekSettingsForm settings={settings} notify={notify} onSaved={reload} onPersisted={onPersisted} trackBusy={trackBusy} />
    </section>
  );
}

/* ------------------------------------------------------------------ *
 *  抽屉 body（原生 :9-26 openScheduleSource）
 * ------------------------------------------------------------------ */

interface SourceBodyProps {
  holder: Holder;
  onRefresh: () => Promise<void>;
  notify: Notify;
}

function ScheduleSourceBody({ holder, onRefresh, notify }: SourceBodyProps): ReactElement {
  const [controller, setController] = useState<OverlayController | null>(null);
  const [automation, setAutomation] = useState<BloodWeekStatus | null>(null);
  const [refreshBusy, setRefreshBusy] = useState(false);
  const refreshBusyRef = useRef(false);
  const busyCount = useRef(0);
  const guardRef = useRef<DraftGuard | null>(null);

  // 抽屉 body 由 OverlayHost 投影，controller 只能在 effect 里取（渲染期不得读 ref）。
  useEffect(() => {
    setController(holder.current);
  }, [holder]);

  const load = useCallback(() => readBloodScheduleSource(), []);
  const { data, error, loading, loaded, reload } = useAsyncRegion<BloodScheduleSourcePayload>({ load });

  // 原生 :14 是**串行**的第二读，且失败吞掉 ⇒ 只保留只读说明。
  // 所以它挂在来源读取成功之后，而不是与来源并发。
  useEffect(() => {
    if (!loaded || error) return;
    let alive = true;
    void (async () => {
      try {
        const payload = await readBloodWeek();
        if (alive) setAutomation(payload.result ?? null);
      } catch {
        if (alive) setAutomation(null);
      }
    })();
    return () => {
      alive = false;
    };
  }, [loaded, error]);

  // 子组件的写入计数：isBusy 必须读 ref，不能读 state（draft.ts:119 在关闭管道里同步调用）。
  const trackBusy = useCallback((delta: number) => {
    busyCount.current += delta;
  }, []);

  const guard = useDrawerDraft(controller, { isBusy: () => busyCount.current > 0 || refreshBusyRef.current });

  useEffect(() => {
    guardRef.current = guard;
  }, [guard]);

  /** 保存成功只 markSaved()（SPEC :522），不重读、不重画。 */
  const onPersisted = useCallback(() => {
    guardRef.current?.markSaved();
  }, []);

  // 自动化区块是异步落地的：首帧基线里还没有它的输入，必须在它 commit 之后重新基线，
  // 否则一个从未编辑过的抽屉也会被判为脏。
  useEffect(() => {
    guard?.markSaved();
  }, [automation, guard]);

  const close = useCallback(() => {
    void controller?.close();
  }, [controller]);

  // 原生 :23 —— 与写入后的 reload 不同：这条路径要报错，并且成功后关抽屉。
  const refresh = useCallback(async () => {
    if (refreshBusyRef.current) return;
    refreshBusyRef.current = true;
    setRefreshBusy(true);
    try {
      await onRefresh();
      // 守卫在 busy 为真时直接拒绝关闭，所以必须先落 busy 再 close()（房屋规则，
      // 先例 hours-submission-panel 的说明抽屉）。否则刷新成功后抽屉反而关不掉。
      refreshBusyRef.current = false;
      setRefreshBusy(false);
      await controller?.close();
    } catch (error) {
      reportFailure(notify, error, '排班刷新失败');
    } finally {
      refreshBusyRef.current = false;
      setRefreshBusy(false);
    }
  }, [controller, notify, onRefresh]);

  useEffect(() => {
    controller?.setFooter(
      <>
        <Button onClick={close}>关闭</Button>
        <Button disabled={refreshBusy} onClick={refresh}>
          刷新排班
        </Button>
      </>,
    );
  }, [close, controller, refresh, refreshBusy]);

  if (loading && !loaded) return <SkeletonRows count={6} />;
  if (error) return <ErrorState title="排班来源与模板读取失败" error={error} onRetry={() => void reload()} />;
  if (!data) return <SkeletonRows count={6} />;

  const source = data.result;
  return (
    <div className="stack-4">
      <Notice>献血车属于自动排班活动：模板表 → 底表自动化生成岗位 → 平台读取。无需用“新建活动”或“来源活动纳入”重复导入。</Notice>
      <DefinitionList
        items={[
          ['岗位来源底表', source.sourceTable],
          ['模板表', source.templateTable],
          ['已读取班次', String(source.sessionCount)],
          ['底表有效名额合计', String(source.capacity)],
        ]}
      />
      {source.bookingReady ? (
        <Notice>报名占位关联列已就绪。</Notice>
      ) : (
        <Notice tone="warning">
          {`报名占位尚未就绪：请管理员核对底表文本列 ${source.missingBookingColumns.join('、')}。本入口不会自动增列或修改历史数据。`}
        </Notice>
      )}
      {automation ? (
        <BloodWeekAutomation data={automation} notify={notify} onRefresh={onRefresh} onPersisted={onPersisted} trackBusy={trackBusy} />
      ) : null}
      <Notice>新增日期、班次、名额在底表维护，刷新后读取；「停点」可按日期×点位×时段勾选部分班次，并只通知这些班次的已报名者，可随时恢复。已有报名、签到和时长不迁移；照片证据和时长审核规则保留。</Notice>
      {source.templateAvailable ? (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                {TEMPLATE_COLUMNS.map((text) => (
                  <th key={text} scope="col">
                    {text}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {source.templateRows.map((row, index) => (
                <tr key={`${row['序号'] ?? ''}-${row['点位'] ?? ''}-${index}`}>
                  {TEMPLATE_COLUMNS.map((key) => (
                    <td key={key}>{row[key] || '—'}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Notice tone="warning">未找到模板表；平台仍可读取已生成的底表岗位。请由底表管理员核对模板及自动化规则。</Notice>
      )}
    </div>
  );
}

/** 房屋 hook 形状（先例 `useScheduleTotalDrawer`）；冻结签名 `open(onRefresh): void`。 */
export function useScheduleSourceDrawer(): ScheduleSourceHandle {
  // hook 在页面树里（legacy-detail），可以 useFlash；body 在 OverlayHost 里，只能收 prop。
  const { notify } = useFlash();

  const open = useCallback(
    (onRefresh: () => Promise<void>) => {
      const holder: Holder = { current: null };
      const drawer = openDrawer({
        title: '排班来源与模板',
        width: 850,
        body: <ScheduleSourceBody holder={holder} onRefresh={onRefresh} notify={notify} />,
      });
      holder.current = drawer;
    },
    [notify],
  );

  return { open };
}