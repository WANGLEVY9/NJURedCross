'use client';

/** Port of morning-invite-feedback.js:7-49; the window auto-opens once, then 查看邀约 is the only way back in. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Badge } from '@/components/ui/badge';
import { Button, ButtonLink } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { Notice } from '@/components/ui/notice';
import { PageHead } from '@/components/ui/panel';
import { SkeletonBlock } from '@/components/ui/skeleton';
import { useAsyncRegion } from '@/components/ui/async-region';
import { shellIcon } from '@/components/shell/icons';
import {
  getMorningInvitationFeedback,
  type MorningFeedbackInvitation,
  type MorningFeedbackPayload,
  type MorningInviteDecision,
} from '../_lib/morning-api';
import { MorningLiveRegion, useMorningPaint } from './morning-bits';
import { MorningFeedbackDrawer } from './morning-feedback-drawer';
import { PortalLoginPanel, usePortalSession } from '@/components/portal/session-gate';

const ChevronLeftIcon = shellIcon('chevronLeft');

export function MorningFeedbackView() {
  const { authenticated, ready } = usePortalSession();
  const searchParams = useSearchParams();
  const token = searchParams.get('token') || '';
  const [open, setOpen] = useState(false);
  const [invitation, setInvitation] = useState<MorningFeedbackInvitation | null>(null);
  const [flash, setFlash] = useState<{ title: string; body: string } | null>(null);
  const openedRef = useRef(false);
  const openButtonRef = useRef<HTMLButtonElement | null>(null);

  const load = useCallback(() => getMorningInvitationFeedback(token), [token]);
  const {
    data: feedback,
    error: loadError,
    refreshError: refreshFailure,
    loading: isLoading,
    loaded,
    reload,
  } = useAsyncRegion<MorningFeedbackPayload>({ load, lazy: true });

  useMorningPaint();

  useEffect(() => {
    if (ready && authenticated && token) void reload();
  }, [ready, authenticated, token, reload]);

  useEffect(() => {
    if (!feedback) return;
    setInvitation(feedback.invitation);
    if (openedRef.current) return;
    openedRef.current = true;
    // §5.6-5: focus the only re-entry button before the window mounts, so the
    // overlay records it as its trigger and closing restores here, not to <body>.
    openButtonRef.current?.focus({ preventScroll: true });
    setOpen(true);
  }, [feedback]);

  const handleDecided = useCallback((payload: MorningFeedbackPayload, decision: MorningInviteDecision) => {
    // The decision projection can omit the letter; keep the one already on screen.
    setInvitation((previous) =>
      previous
        ? { ...previous, ...payload.invitation, card: payload.invitation.card ?? previous.card }
        : payload.invitation,
    );
    setFlash({ title: decision === 'accept' ? '已同意邀约' : '已拒绝邀约', body: payload.message || '' });
  }, []);

  const loading = isLoading && !loaded;

  return (
    <div className="view morning-view shell-container">
      <PageHead
        label="早安晚安 · 好友邀约"
        title="邀约反馈"
        description="查看对方的同行名片，选择同意或拒绝好友邀约。"
        actions={
          <div className="morning-head-actions">
            <ButtonLink href="/morning/plaza" variant="secondary" icon={ChevronLeftIcon}>
              返回同行广场
            </ButtonLink>
          </div>
        }
        meta={
          <>
            <Badge tone="neutral">仅用于活动统计</Badge>
            <Badge tone="info">链接有效期 3 天</Badge>
          </>
        }
      />
      {!ready ? (
        <SkeletonBlock className="h-40" />
      ) : !authenticated ? (
        <PortalLoginPanel what="提交邀约反馈" hint="请使用收到邀约邮件的账号登录，反馈结果只会记录在该账号下。" />
      ) : !token ? (
        <Notice tone="error" title="链接不完整">
          缺少邀约反馈令牌，请从邮件中的完整链接重新打开。
        </Notice>
      ) : (
        <div className="morning-content stack-5">
          {flash ? (
            <MorningLiveRegion>
              <Notice tone="success" title={flash.title}>
                {flash.body}
              </Notice>
            </MorningLiveRegion>
          ) : null}
          {loading ? (
            <>
              <Notice tone="neutral">正在校验邀约链接…</Notice>
              <SkeletonBlock className="h-55" />
            </>
          ) : null}
          {loadError ? (
            <ErrorState title="无法读取邀约" error={loadError} onRetry={() => void reload()} />
          ) : null}
          {feedback ? (
            <>
              <Notice tone="info">这是南大红会「早安晚安」好友邀约，请在窗口查看名片并处理。</Notice>
              <div className="row-3 row-wrap">
                <Button ref={openButtonRef} variant="primary" onClick={() => setOpen(true)}>
                  查看邀约
                </Button>
              </div>
            </>
          ) : null}
          {refreshFailure ? (
            <ErrorState title="邀约状态更新暂未完成" error={refreshFailure} onRetry={() => void reload()} />
          ) : null}
        </div>
      )}
      <MorningFeedbackDrawer
        open={open}
        token={token}
        invitation={invitation}
        onOpenChange={setOpen}
        onDecided={handleDecided}
      />
    </div>
  );
}