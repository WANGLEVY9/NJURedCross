'use client';

/**
 * Invite drawer — port of openMorningInviteDrawer
 * (public/app/portal/morning-invitation.js:24-118).
 *
 * The capability branch (`viewer.canInvite === false`) opens no drawer at all.
 * Native pairs a warning toast with navigate('/morning?intent=invite'); web has
 * no toast primitive yet (§5.0 R2), and navigating would unmount the only surface
 * carrying that warning. So the caller renders MorningInviteBlocked inline and
 * the trip to /morning?intent=invite becomes an explicit affordance inside it —
 * the copy is verbatim and the feedback is never silently dropped.
 *
 * The draft guard reads React state through a ref: useDrawerDraft memoises on the
 * controller, so a closure over `message` would freeze at the first render.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Button, ButtonLink } from '@/components/ui/button';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Notice, type NoticeTone } from '@/components/ui/notice';
import { Drawer, useDrawerDraft, type OverlayController } from '@/components/ui/overlay';
import { shellIcon } from '@/components/shell/icons';
import type { ApiError } from '@/lib/api';
import {
  sendMorningInvitation,
  type MorningInvitePayload,
  type MorningPlazaViewer,
  type PlazaDetailView,
} from '../_lib/morning-api';
import { MorningLiveRegion, MorningReceipt, morningErrorNotice } from './morning-bits';
import { MORNING_INVITE_MESSAGE_MAX_LENGTH } from './morning-format';

const SendIcon = shellIcon('send');
const ArrowRightIcon = shellIcon('arrowRight');
const UserIcon = shellIcon('user');

interface InviteNotice {
  tone: NoticeTone;
  title: string;
  body: string;
}

/** Verbatim warning of redirectToCardSignup (morning-invitation.js:14-22). */
export function morningInviteBlockedBody(viewer: MorningPlazaViewer | null | undefined): string {
  return viewer?.cardStatus === '待审核'
    ? '你的名片正在等待管理员审核，审核通过后即可发起好友邀约。'
    : '提交名片并等待管理员审核通过后，才能发起好友邀约。';
}

export function MorningInviteBlocked({ viewer }: { viewer: MorningPlazaViewer | null | undefined }) {
  return (
    <Notice tone="warning" title="先完善同行名片">
      <div className="stack-3">
        <p>{morningInviteBlockedBody(viewer)}</p>
        <div className="row-3 row-wrap">
          <ButtonLink href="/morning?intent=invite" variant="primary" icon={UserIcon}>
            我的名片
          </ButtonLink>
        </div>
      </div>
    </Notice>
  );
}

export interface MorningInviteDrawerProps {
  card: PlazaDetailView | null;
  onOpenChange: (open: boolean) => void;
  /** `morning_card_required` came back: close and show the capability warning. */
  onCardRequired?: () => void;
  onDone?: (payload: MorningInvitePayload) => void;
}

export function MorningInviteDrawer({ card, onOpenChange, onCardRequired, onDone }: MorningInviteDrawerProps) {
  const [controller, setController] = useState<OverlayController | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<InviteNotice | null>(null);
  const [receipt, setReceipt] = useState<MorningInvitePayload | null>(null);
  const [busy, setBusy] = useState(false);

  const messageRef = useRef<FieldHandle | null>(null);
  const doneRef = useRef<HTMLButtonElement | null>(null);
  const draftRef = useRef({ message: '' });
  const busyRef = useRef(false);

  useLayoutEffect(() => {
    draftRef.current = { message };
    busyRef.current = busy;
  });

  const guard = useDrawerDraft(controller, {
    readExtraState: () => draftRef.current,
    isBusy: () => busyRef.current,
  });

  // Reset on open, not on close: the close guard still has to see the draft.
  useEffect(() => {
    if (!card) return;
    setMessage('');
    setError(null);
    setNotice(null);
    setReceipt(null);
    setBusy(false);
  }, [card]);

  // The compose body is replaced by the receipt, so the submit button that had
  // focus is gone — move focus to 完成 rather than letting it drop to <body>.
  useEffect(() => {
    if (receipt) doneRef.current?.focus({ preventScroll: true });
  }, [receipt]);

  const submit = async () => {
    if (!card) return;
    if (message.length > MORNING_INVITE_MESSAGE_MAX_LENGTH) {
      setError('邀约附言不能超过 200 字');
      messageRef.current?.focus();
      return;
    }
    setError(null);
    setNotice(null);
    busyRef.current = true;
    setBusy(true);
    try {
      const payload = await sendMorningInvitation(card.id, message.trim());
      guard?.markSaved();
      setReceipt(payload);
      setNotice({ tone: 'success', title: '邀约已提交', body: payload.message });
    } catch (failure) {
      const reported = failure as ApiError;
      if (reported.code === 'morning_card_required') {
        guard?.release();
        onOpenChange(false);
        onCardRequired?.();
        return;
      }
      if (reported.status === 400 || reported.status === 409 || reported.status === 429) {
        setNotice({ tone: 'warning', title: '邀约未发送', body: reported.message || '请稍后重试，或联系平台管理员。' });
      } else {
        const fallback = morningErrorNotice(reported, '邀约未发送');
        if (fallback) setNotice(fallback);
      }
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const finish = () => {
    guard?.release();
    onOpenChange(false);
    if (receipt) onDone?.(receipt);
  };

  return (
    <Drawer
      open={Boolean(card)}
      onOpenChange={onOpenChange}
      onController={setController}
      eyebrow="早安晚安 · 好友邀约"
      title={`向${card?.nickname || '这位同学'}发起好友邀约`}
      description="邀请将通过校园邮箱发送给对方，不进入公开广场。"
      width={560}
      className="morning-overlay"
      footer={
        receipt ? (
          <>
            <span className="flex-1" />
            <Button ref={doneRef} variant="primary" onClick={finish}>
              完成
            </Button>
          </>
        ) : (
          <>
            <span className="flex-1" />
            <Button variant="ghost" onClick={() => onOpenChange(false)}>
              取消
            </Button>
            <Button variant="primary" icon={SendIcon} iconAfter={ArrowRightIcon} loading={busy} onClick={submit}>
              发送好友邀约
            </Button>
          </>
        )
      }
    >
      <div className="stack-4">
        {notice ? (
          <MorningLiveRegion>
            <Notice tone={notice.tone} title={notice.title}>
              {notice.body}
            </Notice>
          </MorningLiveRegion>
        ) : null}
        {receipt ? (
          <>
            <MorningReceipt
              title="好友邀约已记录"
              rows={[
                ['邀约编号', receipt.invitation.id],
                ['收件人', card?.nickname || '对方'],
                ['有效期', '3 天'],
              ]}
            />
            <Notice tone={receipt.invitation.mailStatus === '已发送' ? 'success' : 'warning'}>{receipt.message}</Notice>
          </>
        ) : (
          <>
            <Notice tone="info" title="对方会收到什么">
              邮件会邀请对方查看你的同行名片，并选择同意或拒绝；只有对方同意后，平台才会向其展示你的邮箱。
            </Notice>
            <Field
              ref={messageRef}
              label="邀约附言"
              name="morningInviteMessage"
              multiline
              rows={4}
              maxLength={MORNING_INVITE_MESSAGE_MAX_LENGTH}
              value={message}
              placeholder="写一句想对对方说的话，可不填。"
              hint="最多 200 字。附言只会出现在发给对方的邀约邮件中，不会公开。"
              error={error}
              onInput={(event) => setMessage(event.target.value)}
            />
            <Notice tone="neutral">
              每个账号每天最多发出 3 个邀约，北京时间零点重置。邀约处理链接有效期为 3 天。请勿在附言中填写身份证、住址等敏感信息。
            </Notice>
          </>
        )}
      </div>
    </Drawer>
  );
}