'use client';

/** Port of openInviteFeedbackModal (morning-invitation.js:120-159): a Drawer, since 同意 is not destructive (§5.1). */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { Drawer } from '@/components/ui/overlay';
import type { ErrorLike } from '@/lib/api';
import {
  submitMorningInvitationFeedback,
  type MorningFeedbackInvitation,
  type MorningFeedbackPayload,
  type MorningInviteDecision,
} from '../_lib/morning-api';
import { MorningLiveRegion, MorningReceipt, morningErrorNotice } from './morning-bits';
import { MorningCardDetail } from './morning-card-detail';

export interface MorningFeedbackDrawerProps {
  open: boolean;
  token: string;
  invitation: MorningFeedbackInvitation | null;
  onOpenChange: (open: boolean) => void;
  onDecided: (payload: MorningFeedbackPayload, decision: MorningInviteDecision) => void;
}

export function MorningFeedbackDrawer({ open, token, invitation, onOpenChange, onDecided }: MorningFeedbackDrawerProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ErrorLike | null>(null);
  const busyRef = useRef(false);
  const closeRef = useRef<HTMLButtonElement | null>(null);

  const accepted = invitation?.status === '已反馈';
  const rejected = invitation?.status === '已拒绝';
  const settled = accepted || rejected;

  // The decision replaces the footer, so the button that had focus is gone.
  useEffect(() => {
    if (settled) closeRef.current?.focus({ preventScroll: true });
  }, [settled]);

  const decide = async (decision: MorningInviteDecision) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      const payload = await submitMorningInvitationFeedback(token, decision);
      onDecided(payload, decision);
      if (decision === 'reject') onOpenChange(false);
    } catch (failure) {
      setError(failure as ErrorLike);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const letter = invitation?.card ? (
    <MorningCardDetail card={invitation.card} invitationPreview surface="drawer" />
  ) : (
    <Notice tone="warning">对方名片暂不可用，请稍后重试。</Notice>
  );

  let body: ReactNode;
  if (accepted) {
    body = (
      <>
        {letter}
        <Notice tone="success">已同意邀约，平台已自动记录双方成功结识。你可以通过以下邮箱联系对方。</Notice>
        <MorningReceipt title="对方邮箱" rows={[['邮箱', invitation?.inviterEmail || '暂不可用']]} />
      </>
    );
  } else if (rejected) {
    body = <Notice tone="neutral">你已拒绝这次邀约。</Notice>;
  } else {
    body = (
      <>
        {letter}
        {invitation?.message ? <Notice tone="neutral">{`邀约附言：${invitation.message}`}</Notice> : null}
        <Notice tone="info">同意后才会显示对方邮箱，并自动记录成功结识；同意或拒绝都会邮件通知发起人。</Notice>
      </>
    );
  }

  const reported = morningErrorNotice(error, '邀约处理未完成');

  return (
    <Drawer
      open={open && Boolean(invitation)}
      onOpenChange={onOpenChange}
      eyebrow="南京大学红十字会 · 早安晚安"
      title="新的好友邀约"
      description="查看对方的同行名片，按自己的意愿选择是否认识。"
      width={680}
      className="morning-overlay"
      footer={
        settled ? (
          <Button ref={closeRef} variant="secondary" onClick={() => onOpenChange(false)}>
            关闭
          </Button>
        ) : (
          <>
            <Button variant="secondary" loading={busy} onClick={() => decide('reject')}>
              拒绝邀约
            </Button>
            <Button variant="primary" loading={busy} onClick={() => decide('accept')}>
              同意邀约
            </Button>
          </>
        )
      }
    >
      <div className="stack-4">
        {reported ? (
          <MorningLiveRegion>
            <Notice tone={reported.tone} title={reported.title}>
              {reported.body}
            </Notice>
          </MorningLiveRegion>
        ) : null}
        {body}
      </div>
    </Drawer>
  );
}