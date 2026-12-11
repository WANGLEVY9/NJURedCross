'use client';

/**
 * blacklist-drawer.tsx — birthday「加入黑名单」(community-birthday.js:111-145).
 *
 * Reason is the only confirmation carrier: the native drawer has no confirmAction
 * here, so the migration keeps that (spec §4.2). Guarded draft (isBusy + reason),
 * write success only `markSaved()` (R3/D5 — never `release()`), and busy is dropped
 * BEFORE `close()` because overlay/draft.ts:70 refuses to close while isBusy().
 *
 * Drawer bodies render outside FlashProvider, so feedback goes through the
 * `notifyCommunity` relay bound by the branch shell.
 */
import { useCallback, useRef, useState, type ReactElement } from 'react';
import { Button } from '@/components/ui/button';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Drawer, useDrawerDraft, type OverlayController } from '@/components/ui/overlay';
import { CONSOLE_ICONS, FALLBACK_ICON } from '@/components/console/icons';
import { shake } from '@/lib/motion';
import { blacklistInterest, type InterestRow } from '../community-api';
import { communityFailure, notifyCommunity } from '../community-bits';

const ShieldIcon = CONSOLE_ICONS.shield ?? FALLBACK_ICON;

export interface BlacklistDrawerProps {
  interest: InterestRow;
  onDone: () => void;
  onOpenChange: (open: boolean) => void;
}

/** Shake the whole field block, as the legacy branch does (control may be null). */
function shakeField(handle: FieldHandle | null): void {
  const node = handle?.control?.closest('[data-slot="field"]');
  shake(node instanceof HTMLElement ? node : (handle?.control ?? null));
}

export function BlacklistDrawer({ interest, onDone, onOpenChange }: BlacklistDrawerProps): ReactElement {
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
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
    if (busyRef.current) return;
    setError(null);
    const value = reason.trim();
    if (!value) {
      setError('请填写拉黑原因');
      shakeField(reasonRef.current);
      return;
    }
    busyRef.current = true;
    setBusy(true);
    try {
      await blacklistInterest(interest.id, value);
      guard?.markSaved();
      notifyCommunity({ tone: 'success', title: '已拉黑并踢出', message: interest.nickname || interest.studentId });
      // The guard refuses close while isBusy(); drop busy before close().
      busyRef.current = false;
      setBusy(false);
      close();
      onDone();
    } catch (caught) {
      notifyCommunity(communityFailure(caught, '操作未完成'));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [reason, interest.id, interest.nickname, interest.studentId, guard, close, onDone]);

  return (
    <Drawer
      open
      eyebrow="温暖连接 · 拉黑"
      title={interest.nickname || interest.studentId || '拉黑成员'}
      description="拉黑会同时把该成员踢出生日祝福计划，并禁止其重新加入或投稿。"
      width={480}
      onController={setController}
      onOpenChange={onOpenChange}
      footer={
        <>
          <span className="flex-1" />
          <Button variant="ghost" onClick={close} disabled={busy}>取消</Button>
          <Button variant="danger" icon={ShieldIcon} loading={busy} onClick={() => void submit()}>拉黑并踢出</Button>
        </>
      }
    >
      <div className="stack-4">
        <Field
          ref={reasonRef}
          label="拉黑原因"
          name="blacklistReason"
          required
          multiline
          rows={3}
          maxLength={500}
          placeholder="例如：多次发布不当内容或骚扰他人。"
          value={reason}
          error={error}
          onInput={(event) => setReason(event.target.value)}
        />
      </div>
    </Drawer>
  );
}