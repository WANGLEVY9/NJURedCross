'use client';

/**
 * 活动信息修改抽屉（切片 C 独占）—— 原生 activity-admin-information.js:9-23
 *
 * §5.4 第三行：原生已经用 openDrawer（合规），但 `setCloseGuard(()=>!busy)` 只挡
 * 「正在保存」，不挡未保存编辑。这里补 `useDrawerDraft`（在 effect 中安装），
 * 保存成功只 `markSaved()`。
 *
 * §5.2 第七行：原生 `catch(error){reportError(...);return;}` 直接放弃，用户看不到
 * 任何可重试入口。这里 GET 失败在抽屉内渲染 `ErrorState` + 重试，抽屉保持打开。
 *
 * §4.4：`状态==='已结束'` 时原生改走变更申请抽屉而不是直接 PATCH。变更申请归切片 B，
 * 所以由调用方注入 `openChangeRequest`；未注入时明确告知并禁用保存，绝不偷偷 PATCH。
 *
 * OverlayHost 挂在 root layout（FlashProvider / ConsoleChromeProvider 之外），
 * 抽屉 body 里的组件不能调 useFlash / useConsoleChrome：notify 与 refreshTodos 由
 * 页面树里的 hook 捕获后作为 prop 传进来（不用模块级中继，§5.5）。
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { scheduledSession } from '@njuredcross/shared/schedule-board-layout';
import { useConsoleChrome } from '@/components/console/chrome';
import { useFlash, type ConsoleFlash } from '@/components/console/flash';
import { useAsyncRegion } from '@/components/ui/async-region';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { openDrawer, useDrawerDraft, type OverlayController } from '@/components/ui/overlay';
import { SkeletonRows } from '@/components/ui/skeleton';
import type { CatalogEvent } from './workspace-model';
import { readAdminInformation, saveAdminInformation, type AdminInformationPayload, type AdminInformationValues } from './roster-api';

type Notify = (flash: ConsoleFlash) => void;

export interface AdminInformationDrawerOptions {
  /** 切片 B 的变更申请抽屉；已结束活动必须走它，不是直接 PATCH（§4.4）。 */
  openChangeRequest?: (event: CatalogEvent, onSaved: () => void) => void;
}

interface TextControl {
  key: keyof AdminInformationValues;
  label: string;
  multiline: boolean;
  maxLength: number;
  required: boolean;
}

interface HourControl {
  key: 'serviceHours' | 'trainingHours' | 'travelHours';
  label: string;
  min: number;
}

const HOUR_CONTROLS: HourControl[] = [
  { key: 'travelHours', label: '默认交通时长', min: 0 },
  { key: 'trainingHours', label: '默认培训时长', min: 0 },
  { key: 'serviceHours', label: '默认服务时长', min: 0.1 },
];

function textControls(event: CatalogEvent): TextControl[] {
  const scheduled = scheduledSession(event);
  return [
    { key: 'name', label: '活动名称', multiline: false, maxLength: 200, required: true },
    { key: 'description', label: '活动介绍', multiline: true, maxLength: 10000, required: false },
    ...(scheduled ? [] : [{ key: 'notice' as const, label: '报名通知', multiline: true, maxLength: 10000, required: false }]),
    { key: 'qqGroup', label: '联系 QQ 群', multiline: false, maxLength: 10000, required: false },
    { key: 'invitation', label: '入群邀请', multiline: true, maxLength: 10000, required: false },
    { key: 'notes', label: '注意事项', multiline: true, maxLength: 10000, required: false },
  ];
}

interface BodyProps {
  event: CatalogEvent;
  onSaved: () => void;
  notify: Notify;
  refreshTodos: () => Promise<void>;
  holder: { current: OverlayController | null };
  changeRequested: boolean;
}

function AdminInformationBody({ event, onSaved, notify, refreshTodos, holder, changeRequested }: BodyProps): ReactElement | null {
  const eventId = event._id;
  const load = useCallback(() => readAdminInformation(eventId), [eventId]);
  const { data, error, loading, loaded, reload } = useAsyncRegion<AdminInformationPayload>({ load });

  const [controller, setController] = useState<OverlayController | null>(null);
  const [values, setValues] = useState<AdminInformationValues>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [seedToken, setSeedToken] = useState<string | null>(null);
  const busyRef = useRef(false);
  const seeded = useRef<string | null>(null);
  const handles = useRef(new Map<string, FieldHandle>());
  const valuesRef = useRef(values);
  const scheduled = scheduledSession(event);
  // setFooter 会触发 OverlayHost 重渲染；controls 必须稳定，否则 save→footer
  // 每帧重建，形成渲染循环。
  const controls = useMemo(() => textControls(event), [event]);
  const token = data?.token;
  const serverValues = data?.values;

  useEffect(() => {
    valuesRef.current = values;
  }, [values]);

  // 抽屉 body 由 OverlayHost 投影，controller 只能在 effect 里取（渲染期不得读 ref）。
  useEffect(() => {
    setController(holder.current);
  }, [holder]);

  // 只在首次拿到该 token 的投影时铺表单；重试/刷新不得覆盖用户已填内容（§5.2）。
  useEffect(() => {
    if (!serverValues || !token || seeded.current === token) return;
    seeded.current = token;
    setValues({ ...serverValues });
    setSeedToken(token);
  }, [serverValues, token]);

  const guard = useDrawerDraft(controller, {
    readExtraState: () => valuesRef.current,
    isBusy: () => busyRef.current,
  });

  // 原生先 GET 再开抽屉，草稿基线天然是服务端值；React 里抽屉先开、数据后到，
  // 播种提交后必须重设基线，否则未编辑的表单也被判为脏。
  useEffect(() => {
    if (!seedToken || !guard) return;
    guard.markSaved();
  }, [guard, seedToken]);

  const hourControls = useMemo(
    () => HOUR_CONTROLS.filter((control) => serverValues?.[control.key] !== undefined),
    [serverValues],
  );
  const canSave = Boolean(token) && !changeRequested && !busy;

  const close = useCallback(() => {
    void controller?.close();
  }, [controller]);

  const save = useCallback(async () => {
    if (busyRef.current || !canSave || !token) return;
    const next: Record<string, string> = {};
    for (const [key, value] of Object.entries(valuesRef.current)) {
      if (value !== undefined) next[key] = String(value);
    }
    const problems: Record<string, string> = {};
    if (!String(next.name ?? '').trim()) problems.name = '请填写活动名称';
    for (const control of hourControls) {
      const raw = String(next[control.key] ?? '').trim();
      const numeric = Number(raw);
      if (!raw || !Number.isFinite(numeric) || numeric < control.min || numeric > 100000) {
        problems[control.key] = `${control.label}须为 ${control.min}–100000 的数字`;
      }
    }
    setErrors(problems);
    const first = Object.keys(problems)[0];
    if (first) {
      setFeedback('请先修正标红的字段。');
      handles.current.get(first)?.focus();
      return;
    }
    setFeedback(null);
    busyRef.current = true;
    setBusy(true);
    try {
      const payload: AdminInformationValues = {};
      for (const control of controls) payload[control.key] = next[control.key] ?? '';
      for (const control of hourControls) payload[control.key] = next[control.key] ?? '';
      await saveAdminInformation(eventId, { token, values: payload });
      guard?.markSaved();
      // 守卫在 isBusy() 为真时直接拒绝关闭（overlay/draft.ts:70，NOTES §11.30），
      // 所以必须先落 busy 再 close()，否则写入已成功、浮层却永远留在屏幕上。
      busyRef.current = false;
      setBusy(false);
      close();
      onSaved();
      void refreshTodos();
      notify({ tone: 'success', title: '活动信息已保存' });
    } catch (caught) {
      busyRef.current = false;
      setBusy(false);
      setFeedback((caught as Error)?.message || '活动信息未保存，填写内容已保留。');
    }
  }, [canSave, close, controls, eventId, guard, hourControls, notify, onSaved, refreshTodos, token]);

  useEffect(() => {
    controller?.setFooter(
      <>
        <Button variant="ghost" disabled={busy} onClick={close}>
          取消
        </Button>
        <span className="flex-1" />
        <Button variant="primary" loading={busy} disabled={!canSave} onClick={() => void save()}>
          保存修改
        </Button>
      </>,
    );
  }, [busy, canSave, close, controller, save]);

  if (loading && !loaded) return <SkeletonRows count={6} />;
  if (error) {
    return <ErrorState title="活动信息加载失败" error={error} onRetry={() => void reload()} />;
  }
  if (!data) return null;

  return (
    <div className="stack-4">
      {changeRequested ? (
        <Notice tone="warning">已结束活动的信息修改须走变更申请，由审批人确认后生效；这里不能直接保存。</Notice>
      ) : null}
      {scheduled ? (
        <Notice tone="neutral">
          常态排班每班名额与报名通知由管理员中心「省红会组宣部值班」统一维护；这里只修改介绍与联系方式。
        </Notice>
      ) : null}
      {feedback ? <Notice tone="warning">{feedback}</Notice> : null}
      {/* 原生 :21 就是单列 stack-4，不引入双栏网格（那是草稿表单的 .activity-draft-grid）。 */}
      {controls.map((control) => (
        <Field
          key={control.key}
          ref={(handle) => {
            if (handle) handles.current.set(control.key, handle);
            else handles.current.delete(control.key);
          }}
          name={control.key}
          label={control.label}
          required={control.required}
          multiline={control.multiline}
          rows={4}
          maxLength={control.maxLength}
          disabled={busy || changeRequested}
          value={String(values[control.key] ?? '')}
          error={errors[control.key] ?? null}
          onInput={(event_) => {
            const { value } = event_.target;
            setValues((previous) => ({ ...previous, [control.key]: value }));
          }}
        />
      ))}
      {hourControls.map((control) => (
        <Field
          key={control.key}
          ref={(handle) => {
            if (handle) handles.current.set(control.key, handle);
            else handles.current.delete(control.key);
          }}
          name={control.key}
          label={control.label}
          type="number"
          required
          min={control.min}
          max={100000}
          step={0.1}
          disabled={busy || changeRequested}
          value={String(values[control.key] ?? '')}
          error={errors[control.key] ?? null}
          onInput={(event_) => {
            const { value } = event_.target;
            setValues((previous) => ({ ...previous, [control.key]: value }));
          }}
        />
      ))}
    </div>
  );
}

/**
 * 冻结签名（§6.4）：`useAdminInformationDrawer(): { open(event, onSaved): void }`。
 * 可选入参只用于注入切片 B 的变更申请入口，零参调用完全兼容。
 */
export function useAdminInformationDrawer(options: AdminInformationDrawerOptions = {}): {
  open: (event: CatalogEvent, onSaved: () => void) => void;
} {
  const { notify } = useFlash();
  const { refreshTodos } = useConsoleChrome();
  const { openChangeRequest } = options;

  const open = useCallback(
    (event: CatalogEvent, onSaved: () => void) => {
      if (event['状态'] === '已结束' && openChangeRequest) {
        openChangeRequest(event, onSaved);
        return;
      }
      const holder: { current: OverlayController | null } = { current: null };
      const controller = openDrawer({
        title: '活动信息修改',
        width: 820,
        body: (
          <AdminInformationBody
            event={event}
            onSaved={onSaved}
            notify={notify}
            refreshTodos={refreshTodos}
            holder={holder}
            changeRequested={event['状态'] === '已结束'}
          />
        ),
      });
      holder.current = controller;
    },
    [notify, openChangeRequest, refreshTodos],
  );

  return { open };
}