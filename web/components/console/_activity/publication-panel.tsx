'use client';

/**
 * 报名通知工作区 —— 原生 `console/pages/activity-management.js:463-561`
 * （`publicationPanel`）与 `publicationReadiness`（`:451-461`，纯函数，逐字移植）。
 *
 * parity 移植，不是重新设计：文案、判定顺序、`update()` 的禁用矩阵（`:507-520`）
 * 与原生 quirk 全部保留。刻意保留的几处：
 *  - `localTime()`（`:469`）手动 `+8*3600000`：这里把**时刻**换成北京墙钟
 *    `datetime-local` 串，是正确的（§6.6 #1 禁的是周次算术，不是这里）。
 *  - `publicationReadiness.approved` 含 `grouped && positionPlan && 报名中`
 *    （`:456-458`）：分组配置可以关闭报名而旧父记录仍是报名中，重发布是幂等的。
 *  - `onDirty` 收到的是 `dirty || scheduleDirty || busy || conflict`（`:519`），
 *    **含 busy/conflict**，不只是「有未保存编辑」。
 *  - `controlsOnly` 的「复制报名通知」复制的是 **baseline**，不是活字段（`:553`）。
 *  - 「恢复预设模板」只替换正文，**不保存**（`:543-546`）。
 *
 * 主代理裁定 D-1（binding）：原生 `mutate` 是**四参**，第四个 acknowledge 回调
 * 用来重播 `baseline` / `needsApproval` / `config.publishAt`。branch-7 宿主只声明
 * 三参并静默丢弃它，靠「onChanged 重挂整个壳层」掩盖；React 的 `onDirectorySync()`
 * 是增量的，丢回调会让面板永久 dirty、立即发布/定时发布永久禁用。这里 honored 四参。
 * 两处按 React 语义等价改写（见 /tmp/handoff-d2.md）：
 *  1. `config.publishAt = publishAt` 改成**带来源标签的本地 override**，不跨组件
 *     按引用改父级对象（§6.6 #7）；服务端配置串一变，override 自动失效。
 *  2. `event['通知草稿']` 变化且字段不 dirty 时重播 baseline（D-1 第二句）。
 *
 * 刻意不移植：`dispose`（React 卸载承担）、`reconcile`（branch 7 从不调用，
 * 只有 activity-center.js:887 用）。因此 `conflict` 恒 false，矩阵形状照抄。
 * 只读剥离由 `readOnlyControls` prop 表达，不做原生的挂载后 DOM 手术
 * （legacy-activity-workspace.js:470-473）。
 */
import { forwardRef, useEffect, useImperativeHandle, useRef, useState, type ReactElement } from 'react';
import { noticeTemplate, type NoticeTemplateInput } from '@njuredcross/shared/activity-management';
import { activityWindow, positionWithinActivity } from '@njuredcross/shared/activity-window';
import { useFlash } from '@/components/console/flash';
import { Button } from '@/components/ui/button';
import { Field, type FieldHandle } from '@/components/ui/field';
import { confirmAction } from '@/components/ui/overlay';
import { Panel } from '@/components/ui/panel';
import type { ApiError } from '@/lib/api';
import { DateTimeField } from './date-time-field';
import { textOf } from './roster-api';
import type { ServiceEvent } from './service-state';
import type { WorkspaceConfig } from './use-activity-workspace';
import type { PublicationHandle, PublicationPanelProps } from './workspace-legacy-model';

/* ------------------------------------------------------------------ *
 *  publicationReadiness —— 原生 :451-461，纯函数
 * ------------------------------------------------------------------ */

export interface PublicationReadiness {
  positionsReady: boolean;
  scheduled: boolean;
  approved: boolean;
  label: string;
  ready: boolean;
}

/** 计划岗位的最小投影：原生直接读 JSON 袋上的这几个键。 */
interface PublicationPosition {
  name?: string;
  location?: string;
  campus?: string;
  capacity?: string | number;
  start?: string;
  end?: string;
}

interface PublicationPlan {
  deadline?: string;
  complete?: boolean;
  positions?: PublicationPosition[];
}

interface PublicationWindow {
  start?: string;
  end?: string;
}

const CAMPUSES = ['鼓楼', '仙林', '浦口', '苏州'];
const FAILURE_HINT = '请稍后重试，或联系平台管理员。';

/**
 * `reconcile` 刻意不移植（branch 7 从不调用），所以 conflict 永远不可能置真。
 * 保留常量是为了让 `update()` 的禁用矩阵逐字可读。
 */
const CONFLICT = false;

/**
 * 逐字照 `:451-461`。唯一改动：`Date.now()` 提成可选第三参 `now`，因为
 * `react-hooks/purity` 禁渲染期读时钟；默认值保住原生两参签名。
 * 调用方按房屋先例（service-records.tsx:884,903,909）采样时钟后传入。
 */
export function publicationReadiness(
  event: ServiceEvent,
  config: WorkspaceConfig,
  now: number = Date.now(),
): PublicationReadiness {
  const plan = (config.positionDraft || config.positionPlan) as PublicationPlan | undefined;
  const positions = plan?.positions || [];
  const grouped = config.bookingMode === 'grouped';
  const range = config.window as PublicationWindow | undefined;
  const positionsReady =
    !grouped ||
    (positions.length > 0 &&
      Boolean(activityWindow(plan?.deadline, range?.end)) &&
      positions.every(
        (position) =>
          position.name?.trim() &&
          position.location?.trim() &&
          CAMPUSES.includes(position.campus ?? '') &&
          Number.isInteger(Number(position.capacity)) &&
          Number(position.capacity) > 0 &&
          positionWithinActivity(position, range),
      ));
  const scheduled = event['状态'] === '报名中' && Date.parse(textOf(config.publishAt)) > now;
  // Group configuration can close registration while older parent records stay
  // 报名中. Re-publication is idempotent; the API rechecks approval and all children.
  const approved =
    event['状态'] === '可发布' || scheduled || (grouped && Boolean(config.positionPlan) && event['状态'] === '报名中');
  const label = scheduled
    ? '定时发布 · 报名尚未开始'
    : event['状态'] === '可发布' && !positionsReady
      ? '待配置岗位'
      : textOf(event['状态']);
  return { positionsReady, scheduled, approved, label, ready: approved && positionsReady && plan?.complete !== false };
}

/** 原生 :469 —— 手动 UTC+8 位移，把时刻换成北京墙钟 datetime-local 串。 */
function localTime(value: unknown): string {
  const parsed = Date.parse(textOf(value));
  return Number.isFinite(parsed) ? new Date(parsed + 8 * 3600000).toISOString().slice(0, 19) : '';
}

/** 原生 :491,:524 —— 线上格式；空值仍是空串。 */
function wirePublishAt(value: string): string {
  return value ? `${value.length === 16 ? `${value}:00` : value}+08:00` : '';
}

/**
 * `noticeTemplate` 的入参是全可选弱类型（无索引签名），`WorkspaceConfig` 是
 * `[key:string]:unknown` 的 JSON 袋 —— 直接传会触发 TS2559。运行时是同一个对象，
 * 这里只做一次结构断言，不改判定。
 */
function templateOf(config: WorkspaceConfig): string {
  return noticeTemplate(config as NoticeTemplateInput);
}

function failureFlash(error: unknown, title: string) {
  return {
    tone: 'error' as const,
    title: (error as ApiError)?.isOffline ? '网络连接中断' : title,
    message: (error as Error)?.message || FAILURE_HINT,
  };
}

/* ------------------------------------------------------------------ *
 *  面板
 * ------------------------------------------------------------------ */

export const PublicationPanel = forwardRef<PublicationHandle, PublicationPanelProps>(function PublicationPanel(
  { event, config, editable, mutate, onDirty, controlsOnly = false, onConfigure, readOnlyControls = false },
  ref,
): ReactElement {
  const { notify } = useFlash();
  const textRef = useRef<FieldHandle | null>(null);

  const status = textOf(event['状态']);
  const configSource = textOf(event['报名页配置']);
  const serverNotice = textOf(event['通知草稿']);
  const noticeSeed = serverNotice || templateOf(config);

  // 渲染期不能读时钟：挂载采样 + 每分钟一次 + 服务端配置/状态变化时重采
  // （房屋先例 service-records.tsx:884,903,909）。
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
  }, [configSource, status]);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60000);
    return () => window.clearInterval(timer);
  }, []);

  const readiness = publicationReadiness(event, config, now);
  const alreadyOpen = status === '报名中' && !readiness.scheduled;
  const plannedSchedule = Boolean(editable && status === '草稿');

  const [baseline, setBaseline] = useState(noticeSeed);
  const [text, setText] = useState(noticeSeed);
  const [scheduleValue, setScheduleValue] = useState(() => localTime(config.publishAt));
  const [scheduleError, setScheduleError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [needsApproval, setNeedsApproval] = useState(false);
  /**
   * D-1 的 `config.publishAt = publishAt`：带来源标签，服务端配置串一变即失效，
   * 等价于原生「壳层重挂后读到新的 config」，且不按引用改父级对象（§6.6 #7）。
   */
  const [publishAtOverride, setPublishAtOverride] = useState<{ source: string; value: string } | null>(null);
  const publishAt =
    publishAtOverride && publishAtOverride.source === configSource ? publishAtOverride.value : textOf(config.publishAt);

  const dirty = text !== baseline;
  const scheduleBaseline = localTime(publishAt);
  const scheduleDirty = plannedSchedule && scheduleValue !== scheduleBaseline;

  // D-1 第二句：通知草稿变化且字段不 dirty 时重播 baseline（原生靠重挂）。
  const dirtyRef = useRef(dirty);
  useEffect(() => {
    dirtyRef.current = dirty;
  });
  useEffect(() => {
    if (dirtyRef.current) return;
    setBaseline(noticeSeed);
    setText(noticeSeed);
  }, [noticeSeed]);

  // 同一理由：提交审批后服务端状态推进，原生重挂会把 needsApproval 归零。
  useEffect(() => {
    setNeedsApproval(false);
  }, [status]);

  /* ---- update() 的禁用矩阵（原生 :507-520），逐字 ---- */
  const textDisabled = !editable || busy;
  const actionsDisabled = busy || CONFLICT;
  const saveDisabled = (!dirty && !scheduleDirty) || busy || CONFLICT;
  const submitDisabled = busy || CONFLICT || !readiness.positionsReady;
  const immediateDisabled = !readiness.ready || needsApproval || dirty || busy || CONFLICT;
  const scheduledDisabled = immediateDisabled || alreadyOpen;
  const cancelDisabled = dirty || busy || CONFLICT;
  const scheduleDisabled = readOnlyControls || (plannedSchedule ? busy || CONFLICT : scheduledDisabled);

  useEffect(() => {
    onDirty?.(dirty || scheduleDirty || busy || CONFLICT);
  }, [dirty, scheduleDirty, busy, onDirty]);

  // 原生 update() 每次都重设正文的 customValidity；气泡只在 reportValidity() 时出现。
  useEffect(() => {
    textRef.current?.control?.setCustomValidity(text.trim() ? '' : '请填写报名通知正文');
  }, [text]);

  useImperativeHandle(
    ref,
    () => ({
      isSaving: () => busy,
      hasUnsaved: () => dirty || scheduleDirty || busy,
    }),
    [busy, dirty, scheduleDirty],
  );

  const stateText = CONFLICT
    ? '服务器记录已变化。请先复制当前正文，再退出编辑并刷新核对。'
    : busy
      ? '正在保存…'
      : dirty
        ? '有未保存修改 · 保存后需提交审批'
        : needsApproval
          ? '通知已保存为草稿 · 请提交审批'
          : editable
            ? `当前内容已保存 · ${status}`
            : `只读记录 · ${readiness.label}`;

  const publicationStateText = readiness.scheduled
    ? `定时发布 · 报名尚未开始 · ${localTime(publishAt).replace('T', ' ')}（北京时间）`
    : readiness.label;

  const plan = (config.positionDraft || config.positionPlan) as PublicationPlan | undefined;
  const range = config.window as PublicationWindow | undefined;

  /* ---- 写路径 ---- */

  /** 原生 publishRequest :480-486。acknowledge 是第四参（D-1）。 */
  const publishRequest = async (path: string, payload: unknown = {}) => {
    if (busy || dirty || CONFLICT) return;
    setBusy(true);
    try {
      await mutate(`/events/${event._id}${path}`, payload, 'POST', () => {
        setBusy(false);
      });
    } catch (error) {
      notify(failureFlash(error, '发布设置未完成，请核对后重试'));
    } finally {
      setBusy(false);
    }
  };

  /**
   * 原生 :488-495 —— 校验失败用 setCustomValidity + reportValidity 弹原生
   * 气泡；房屋惯例是 `error` prop（同文案、同触发时机），见 leave-review.tsx。
   * 返回 promise 让 Button 自管 busy，等价于原生 runWithLoading(scheduled,…)。
   */
  const runScheduled = async () => {
    if (alreadyOpen) return;
    const value = scheduleValue;
    const next = wirePublishAt(value);
    const deadline = textOf(plan?.deadline) || textOf(config.registrationDeadline) || textOf(range?.start);
    const message = !value
      ? '请选择定时发布时间'
      : !Number.isFinite(Date.parse(next)) || Date.parse(next) <= Date.now()
        ? '请选择未来的时间'
        : deadline && Date.parse(next) >= Date.parse(deadline)
          ? '发布时间须早于报名截止或活动开始'
          : '';
    setScheduleError(message || null);
    if (message) return;
    await publishRequest('/schedule', { publishAt: next });
  };

  /** 原生 saveNotice :522-536。两个 acknowledge 都 honored（D-1）。 */
  const saveNotice = async (wantsSubmit = false) => {
    const control = textRef.current?.control;
    if (busy || (control && !control.reportValidity()) || (wantsSubmit && !readiness.positionsReady)) return;
    const time = scheduleValue;
    const next = wirePublishAt(time);
    if (plannedSchedule && time) {
      // 注意：这里的 deadline **不含** registrationDeadline（原生 :526）。
      const deadline = textOf(plan?.deadline) || textOf(range?.start);
      const message =
        !Number.isFinite(Date.parse(next)) || Date.parse(next) <= Date.now()
          ? '请选择未来的计划时间'
          : deadline && Date.parse(next) >= Date.parse(deadline)
            ? '计划开放须早于报名截止及活动开始'
            : '';
      setScheduleError(message || null);
      if (message) return;
    }
    setBusy(true);
    try {
      if (dirty || scheduleDirty) {
        await mutate(
          `/events/${event._id}/notice`,
          { text, ...(plannedSchedule ? { publishAt: next } : {}) },
          'PATCH',
          () => {
            setBaseline(text);
            if (plannedSchedule) setPublishAtOverride({ source: configSource, value: next });
            setNeedsApproval(true);
            setBusy(false);
          },
        );
      }
      if (wantsSubmit) {
        await mutate(`/events/${event._id}/submit`, {}, 'POST', () => {
          setBusy(false);
        });
      }
    } catch (error) {
      notify(failureFlash(error, wantsSubmit ? '通知已保留，请核对审批提交结果' : '通知未保存，输入已保留'));
    } finally {
      setBusy(false);
    }
  };

  const restoreTemplate = async () => {
    if (
      !(await confirmAction({
        title: '恢复预设模板？',
        description: '当前正文将被活动配置生成的模板替换。恢复后仍需点击保存通知。',
        confirmLabel: '恢复模板',
      }))
    )
      return;
    setText(templateOf(config));
  };

  const copy = async (value: string, title: string) => {
    try {
      await navigator.clipboard.writeText(value);
      notify({ tone: 'success', title });
    } catch (error) {
      notify(failureFlash(error, '复制失败'));
    }
  };

  /* ---- DOM（原生 :502-555 的构造序） ---- */

  const workspace = (
    <section className={controlsOnly ? 'activity-publication notification-panel' : 'activity-publication'} aria-label="发布工作区">
      <div>
        <p className="t-label">{plannedSchedule ? '第三步 · 通知与计划开放时间' : '审批与发布'}</p>
        <h3 className="t-h3 text-ink">{plannedSchedule ? '完成通知后提交一次审批' : '开放活动报名'}</h3>
        <p className="activity-publication__status" role="status">
          {publicationStateText}
        </p>
      </div>
      <ul className="activity-publication__prerequisites">
        <li>{readiness.approved ? '审批已通过' : '待完成审批'}</li>
        <li>
          {plan?.complete === false
            ? '岗位保存未完成，请重试保存岗位安排'
            : readiness.positionsReady
              ? config.bookingMode === 'grouped'
                ? '岗位已配置'
                : '整体活动统一报名'
              : '请先配置有效的报名岗位及统一截止时间'}
        </li>
        <li>发布前请保存通知；修改已批准正文后需要重新审批。</li>
      </ul>
      {onConfigure && !readiness.positionsReady ? (
        <Button variant="primary" onClick={onConfigure}>
          配置报名岗位
        </Button>
      ) : null}
      <div className="activity-publication__controls">
        <DateTimeField
          name="publicationSchedule"
          label="定时发布时间（北京时间）"
          hint={
            alreadyOpen
              ? '报名已开放，不能再改为定时发布，以免隐藏已有报名。'
              : '精确到秒；审批通过且岗位配置完整后可设置。'
          }
          disabled={scheduleDisabled}
          error={scheduleError}
          value={scheduleValue}
          onInput={(input) => {
            // 原生 :497 —— 任何编辑都清掉自定义错误。
            setScheduleError(null);
            setScheduleValue(input.target.value);
          }}
        />
        {readOnlyControls ? null : (
          <div className="activity-publication__actions">
            <Button variant="primary" disabled={immediateDisabled} onClick={() => publishRequest('/publish')}>
              立即发布
            </Button>
            <Button disabled={scheduledDisabled} onClick={runScheduled}>
              {readiness.scheduled ? '更新定时发布' : '定时发布'}
            </Button>
            {readiness.scheduled ? (
              <Button variant="ghost" disabled={cancelDisabled} onClick={() => publishRequest('/schedule', { publishAt: null })}>
                取消定时发布
              </Button>
            ) : null}
          </div>
        )}
      </div>
      <p className="t-caption">
        {plannedSchedule
          ? '可选填计划开放时间。保存通知和岗位后提交审批；审核通过后仍须确认立即发布或定时发布，不会自动开放。'
          : '立即发布将开放报名；定时发布将在指定北京时间开放报名。发布操作不会发送录取结果邮件。'}
      </p>
      {readiness.scheduled ? (
        <p className="t-caption">
          需要修改活动或通知时，先取消定时发布。已有参与记录与已生成岗位仍受保护，不会因取消定时而允许改写。
        </p>
      ) : null}
      {controlsOnly ? (
        <Button
          onClick={() => {
            void copy(baseline, '已复制报名通知');
          }}
        >
          复制报名通知
        </Button>
      ) : null}
    </section>
  );

  const body = (
    <div className="stack-5">
      {workspace}
      <div className="notification-workspace">
        <section className="notification-editor stack-4">
          <div className="row-between">
            <h3 className="t-h3 text-ink">编辑报名公告</h3>
            <span className="t-caption">{`${text.length} / 5000 字`}</span>
          </div>
          <Field
            ref={textRef}
            name="publicationNotice"
            label="报名通知正文"
            multiline
            rows={16}
            maxLength={5000}
            required
            hint="显示在活动广场的报名详情中。按纯文本发布，保留换行。"
            disabled={textDisabled}
            value={text}
            onInput={(input) => setText(input.target.value)}
          />
          <p className="notification-save-state" role="status">
            {stateText}
          </p>
          <div className="row-2 row-wrap">
            {editable && !controlsOnly && status === '草稿' ? (
              <Button
                variant="primary"
                disabled={submitDisabled}
                onClick={() => {
                  void saveNotice(true);
                }}
              >
                保存通知并提交审批
              </Button>
            ) : null}
            {editable && !controlsOnly ? (
              <Button
                variant="secondary"
                disabled={saveDisabled}
                onClick={() => {
                  void saveNotice();
                }}
              >
                保存通知
              </Button>
            ) : null}
            {editable && !controlsOnly ? (
              <Button
                disabled={actionsDisabled}
                onClick={() => {
                  void restoreTemplate();
                }}
              >
                恢复预设模板
              </Button>
            ) : null}
            <Button
              disabled={actionsDisabled}
              onClick={() => {
                void copy(text, '已复制当前正文');
              }}
            >
              复制当前正文
            </Button>
          </div>
        </section>
        <aside className="notification-preview stack-4" aria-label="报名通知实时预览">
          <h3 className="t-h3 text-ink">报名页预览</h3>
          <div className="notification-preview__body">{text || '填写正文后在这里预览'}</div>
          <p className="t-caption">保存草稿 → 编辑并保存通知 → 提交审批 → 审批通过 → 立即发布或定时发布</p>
        </aside>
      </div>
    </div>
  );

  // 原生 :554 —— controlsOnly 直接返回 workspace 本身（不套 panel），
  // 再由 :555 加上 notification-panel。
  if (controlsOnly) return workspace;

  return (
    <Panel
      className="notification-panel"
      title="报名通知工作区"
      description={editable ? '先完善通知，再提交审批。修改已批准正文后需要重新审批。' : '查看通知与发布安排。'}
    >
      {body}
    </Panel>
  );
});