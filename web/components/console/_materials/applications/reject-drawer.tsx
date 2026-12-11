'use client';

/**
 * 借用审批「不通过」抽屉（S2 独占）—— materials-preview.js:325-362
 *
 * 理由必填，是唯一的确认载体：原生此处没有 confirmAction（spec §4-D1），迁移后保持一致。
 * D3：useDrawerDraft 挂在 controller 上，理由文本进 readExtraState；成功只 markSaved()。
 * D14：脏草稿关闭由守卫询问是否放弃。
 * 失败分两类（MP:354-360）：409/400 → warning flash「操作被拒绝」；其余 → 抽屉内 Notice，
 * 已填理由保留（D7 动作级失败不用 ErrorState）。
 */
import { useCallback, useRef, useState, type ReactElement } from 'react';
import { useFlash } from '@/components/console/flash';
import { useMediaQuery } from '@/components/console/use-media';
import { CONSOLE_ICONS, FALLBACK_ICON } from '@/components/console/icons';
import { Button } from '@/components/ui/button';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { Drawer, Sheet, useDrawerDraft, type OverlayController } from '@/components/ui/overlay';
import { ApiError } from '@/lib/api';
import { shake } from '@/lib/motion';
import { reject } from '../api';
import type { MaterialApplication } from '../model';

const CloseIcon = CONSOLE_ICONS.close ?? FALLBACK_ICON;

export interface RejectDrawerProps {
  open: boolean;
  application: MaterialApplication;
  onDone: () => void;
  onOpenChange: (open: boolean) => void;
}

export function RejectDrawer({ open, application, onDone, onOpenChange }: RejectDrawerProps): ReactElement {
  const { notify } = useFlash();
  const narrow = useMediaQuery('(max-width: 720px)');
  const Surface = narrow ? Sheet : Drawer;
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [controller, setController] = useState<OverlayController | null>(null);
  const reasonRef = useRef<FieldHandle | null>(null);

  const guard = useDrawerDraft(controller, {
    readExtraState: () => ({ reason }),
    isBusy: () => busyRef.current,
  });

  const close = useCallback(() => {
    if (controller) void controller.close();
    else onOpenChange(false);
  }, [controller, onOpenChange]);

  const submit = useCallback(async () => {
    setError(null);
    setFailure(null);
    const value = reason.trim();
    if (!value) {
      setError('必须填写不通过理由');
      reasonRef.current?.focus();
      shake(reasonRef.current?.control ?? null);
      return;
    }
    busyRef.current = true;
    setBusy(true);
    try {
      await reject(application.id, value);
      notify({ tone: 'success', title: '已登记不通过', message: application.purpose });
      guard?.markSaved();
      // 守卫在 isBusy() 为真时直接拒绝关闭（overlay/draft.ts:70），所以必须先落 busy
      // 再 close()，否则写入已成功、浮层却永远留在屏幕上。
      busyRef.current = false;
      setBusy(false);
      onDone();
      close();
    } catch (caught) {
      const message = (caught as Error)?.message || '审批未完成，请稍后重试。';
      if (caught instanceof ApiError && (caught.isConflict || caught.status === 400)) {
        notify({ tone: 'warning', title: '操作被拒绝', message });
        return;
      }
      setFailure(message);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [application.id, application.purpose, close, guard, notify, onDone, reason]);

  return (
    <Surface
      open={open}
      eyebrow="借用审批"
      title={`不通过：${application.purpose}`}
      description={`${application.applicant} · ${application.items}`}
      width={460}
      onController={setController}
      onOpenChange={onOpenChange}
      className="mt-app-drawer"
      footer={
        <>
          <span className="flex-1" />
          <Button variant="ghost" onClick={close} disabled={busy}>取消</Button>
          <Button variant="danger" icon={CloseIcon} loading={busy} onClick={() => void submit()}>
            确认不通过
          </Button>
        </>
      }
    >
      <div className="stack-4">
        <Notice tone="warning">
          不通过后申请状态会变为「审批不通过」，理由会写入 SeaTable，申请人可以据此调整后重新申请。
        </Notice>
        <Field
          ref={reasonRef}
          label="不通过理由"
          name="reason"
          required
          multiline
          rows={3}
          placeholder="说明原因，便于申请人调整后重新提交"
          value={reason}
          error={error}
          onInput={(event) => setReason(event.target.value)}
        />
        {failure ? (
          <div aria-live="polite">
            <Notice tone="error" title="审批未完成">{failure}</Notice>
          </div>
        ) : null}
      </div>
    </Surface>
  );
}