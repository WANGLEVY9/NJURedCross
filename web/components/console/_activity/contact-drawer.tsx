'use client';

/**
 * 通知信息编辑抽屉（切片 C 独占）—— 原生 activity-contact.js:6-13
 *
 * §5.4 第一、二行：原生用 `openModal` 承载**可编辑表单**（QQ群号 / 邀请链接 /
 * 注意事项 + 保存），这是覆盖层选型违规——Modal 只用于不可逆确认。这里改成
 * Drawer（窄屏由调用方切 Sheet），并装 `useDrawerDraft`：原生
 * `setCloseGuard(()=>!saving)` 只挡「正在保存」，不挡未保存编辑。
 *
 * §5.2 第八行：原生 `const {result}=await request(path,{fresh:true})` 完全没有
 * try/catch，失败即未处理拒绝。这里 GET 失败在抽屉内渲染 `ErrorState` + 重试，
 * 抽屉保持打开，重试只重取、不重置已填内容。
 *
 * OverlayHost 在 FlashProvider 之外，notify 由页面树里的 hook 捕获后传入。
 */
import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react';
import { useFlash, type ConsoleFlash } from '@/components/console/flash';
import { useAsyncRegion } from '@/components/ui/async-region';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { openDrawer, useDrawerDraft, type OverlayController } from '@/components/ui/overlay';
import { SkeletonRows } from '@/components/ui/skeleton';
import type { CatalogEvent } from './workspace-model';
import { readRegistrationContact, saveRegistrationContact, type RegistrationContactPayload } from './roster-api';

type Notify = (flash: ConsoleFlash) => void;

const QQ_HINT = '填写本活动的QQ群号，将用于后续新生成的报名成功邮件和参与提醒。';

interface ContactValues {
  qqGroup: string;
  invitation: string;
  notes: string;
}

const EMPTY: ContactValues = { qqGroup: '', invitation: '', notes: '' };

interface BodyProps {
  eventId: string;
  onSaved: () => void;
  notify: Notify;
  holder: { current: OverlayController | null };
}

function ContactDrawerBody({ eventId, onSaved, notify, holder }: BodyProps): ReactElement | null {
  const load = useCallback(() => readRegistrationContact(eventId), [eventId]);
  const { data, error, loading, loaded, reload } = useAsyncRegion<RegistrationContactPayload>({ load });

  const [controller, setController] = useState<OverlayController | null>(null);
  const [values, setValues] = useState<ContactValues>(EMPTY);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [seedToken, setSeedToken] = useState<string | null>(null);
  const busyRef = useRef(false);
  const seeded = useRef<string | null>(null);
  const handles = useRef(new Map<string, FieldHandle>());
  const valuesRef = useRef(values);
  const contact = data?.result.contact;
  const canEdit = data?.result.canEdit === true;
  const token = data?.result.token;

  useEffect(() => {
    valuesRef.current = values;
  }, [values]);

  useEffect(() => {
    setController(holder.current);
  }, [holder]);

  useEffect(() => {
    if (!contact || !token || seeded.current === token) return;
    seeded.current = token;
    setValues({
      qqGroup: contact.qqGroup ?? '',
      invitation: contact.invitation ?? '',
      notes: contact.notes ?? '',
    });
    setSeedToken(token);
  }, [contact, token]);

  const guard = useDrawerDraft(controller, {
    readExtraState: () => valuesRef.current,
    isBusy: () => busyRef.current,
  });

  // 原生先 GET 再开覆盖层，草稿基线天然就是服务端值。React 里覆盖层先开、
  // 数据后到，所以播种提交后必须重设基线，否则未编辑的表单也被判为脏。
  useEffect(() => {
    if (!seedToken || !guard) return;
    guard.markSaved();
  }, [guard, seedToken]);

  const close = useCallback(() => {
    void controller?.close();
  }, [controller]);

  const save = useCallback(async () => {
    if (busyRef.current || !canEdit || !token) return;
    // 原生靠 reportValidity()（maxlength + type=url），语义逐字保留。
    for (const handle of handles.current.values()) {
      if (handle.control && !handle.control.reportValidity()) {
        handle.focus();
        return;
      }
    }
    setFeedback(null);
    busyRef.current = true;
    setBusy(true);
    try {
      const current = valuesRef.current;
      await saveRegistrationContact(eventId, { token, ...current });
      guard?.markSaved();
      // NOTES §11.30：守卫在 busy 时拒绝关闭，必须先落 busy 再 close()。
      busyRef.current = false;
      setBusy(false);
      close();
      onSaved();
      notify({ tone: 'success', title: '通知信息编辑已保存' });
    } catch (caught) {
      busyRef.current = false;
      setBusy(false);
      setFeedback((caught as Error)?.message || '保存未完成，填写内容已保留，请核对后重试。');
    }
  }, [canEdit, close, eventId, guard, notify, onSaved, token]);

  useEffect(() => {
    controller?.setFooter(
      <>
        <Button variant="ghost" disabled={busy} onClick={close}>
          取消
        </Button>
        <span className="flex-1" />
        <Button variant="primary" loading={busy} disabled={!canEdit} onClick={() => void save()}>
          保存通知信息
        </Button>
      </>,
    );
  }, [busy, canEdit, close, controller, save]);

  if (loading && !loaded) return <SkeletonRows count={4} />;
  if (error) return <ErrorState title="通知信息加载失败" error={error} onRetry={() => void reload()} />;
  if (!data) return null;

  const disabled = busy || !canEdit;

  return (
    <div className="stack-4">
      {canEdit ? null : <Notice tone="neutral">当前阶段或账号不能修改通知信息编辑。</Notice>}
      {feedback ? <Notice tone="warning">{feedback}</Notice> : null}
      <Field
        ref={(handle) => {
          if (handle) handles.current.set('qqGroup', handle);
          else handles.current.delete('qqGroup');
        }}
        name="qqGroup"
        label="QQ群号"
        inputMode="numeric"
        maxLength={30}
        hint={QQ_HINT}
        disabled={disabled}
        value={values.qqGroup}
        onInput={(event) => {
          const { value } = event.target;
          setValues((previous) => ({ ...previous, qqGroup: value }));
        }}
      />
      <Field
        ref={(handle) => {
          if (handle) handles.current.set('invitation', handle);
          else handles.current.delete('invitation');
        }}
        name="invitation"
        label="邀请链接"
        type="url"
        maxLength={500}
        disabled={disabled}
        value={values.invitation}
        onInput={(event) => {
          const { value } = event.target;
          setValues((previous) => ({ ...previous, invitation: value }));
        }}
      />
      <Field
        ref={(handle) => {
          if (handle) handles.current.set('notes', handle);
          else handles.current.delete('notes');
        }}
        name="notes"
        label="注意事项"
        multiline
        rows={4}
        maxLength={500}
        disabled={disabled}
        value={values.notes}
        onInput={(event) => {
          const { value } = event.target;
          setValues((previous) => ({ ...previous, notes: value }));
        }}
      />
    </div>
  );
}

/**
 * 与 `useAdminInformationDrawer` 同形，方便切片 B 在详情工具条上并列挂载。
 * 窄屏自动 Sheet 由 `useMediaQuery` 决定（首屏不依赖它，NOTES §5.5）。
 */
export function useContactDrawer(): { open: (event: CatalogEvent, onSaved?: () => void) => void } {
  const { notify } = useFlash();

  const open = useCallback(
    (event: CatalogEvent, onSaved?: () => void) => {
      const holder: { current: OverlayController | null } = { current: null };
      const controller = openDrawer({
        title: '通知信息编辑',
        width: 640,
        body: (
          <ContactDrawerBody
            eventId={event._id}
            onSaved={onSaved ?? (() => {})}
            notify={notify}
            holder={holder}
          />
        ),
      });
      holder.current = controller;
    },
    [notify],
  );

  return { open };
}