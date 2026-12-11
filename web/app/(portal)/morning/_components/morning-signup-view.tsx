'use client';

/** Port of morning.js:16-113; only this route redirects on a 401 (auth-gate.js:86-90). */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Badge } from '@/components/ui/badge';
import { Button, ButtonLink } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { Notice } from '@/components/ui/notice';
import { PageHead, Panel } from '@/components/ui/panel';
import { SkeletonBlock } from '@/components/ui/skeleton';
import { useAsyncRegion } from '@/components/ui/async-region';
import { shellIcon } from '@/components/shell/icons';
import type { ErrorLike } from '@/lib/api';
import { isMigrated } from '@/lib/navigation';
import { getMorningCard, type MorningCardPayload, type MorningCardView, type MorningSubmitPayload } from '../_lib/morning-api';
import { MorningCardSummary, MorningReceipt, MorningStatusBadge, useMorningPaint } from './morning-bits';
import { PortalLoginPanel, useAuthRedirect, usePortalSession } from '@/components/portal/session-gate';
import { MorningSignupDrawer } from './morning-signup-drawer';
import { MorningSignupForm } from './morning-signup-form';

const UserIcon = shellIcon('user');
const HandshakeIcon = shellIcon('handshake');
const ArrowRightIcon = shellIcon('arrowRight');

const RETURNED_STATUS = ['需修改', '已拒绝'];

export function MorningSignupView() {
  const { authenticated, ready } = usePortalSession();
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const redirectIfAuthError = useAuthRedirect();
  const inviteIntent = searchParams.get('intent') === 'invite';

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [startEdit, setStartEdit] = useState(false);
  const [receipt, setReceipt] = useState<{ card: MorningCardView; result: MorningSubmitPayload } | null>(null);
  const receiptLinkRef = useRef<HTMLAnchorElement | null>(null);

  const load = useCallback(async () => {
    try {
      return await getMorningCard();
    } catch (error) {
      redirectIfAuthError(error as ErrorLike);
      throw error;
    }
  }, [redirectIfAuthError]);
  const {
    data: payload,
    error: loadError,
    refreshError: refreshFailure,
    loading: isLoading,
    loaded,
    reload,
  } = useAsyncRegion<MorningCardPayload>({ load, lazy: true });

  useMorningPaint();

  useEffect(() => {
    if (ready && authenticated) void reload();
  }, [ready, authenticated, reload]);

  // The form panel is replaced by the receipt, so the submit button that had
  // focus is gone — move it to the receipt's first affordance (§5.2).
  useEffect(() => {
    if (receipt) receiptLinkRef.current?.focus({ preventScroll: true });
  }, [receipt]);

  const openSignup = (editing: boolean) => {
    setStartEdit(editing);
    setDrawerOpen(true);
  };

  const handleDone = useCallback(() => {
    void reload();
    const href = `${pathname}?updated=${Date.now()}`;
    // ?updated= is write-only (spec §2.3): a same-route query write, so it may
    // use the client router only once this route is registered as migrated.
    if (isMigrated(href)) router.replace(href);
    else window.history.replaceState(null, '', href);
  }, [pathname, reload, router]);

  const card = payload?.card ?? null;
  const published = card?.status === '已发布';
  const showStatus = Boolean(card) && !RETURNED_STATUS.includes(card?.status ?? '');
  const pendingReview = receipt?.result.pendingReview === true;
  const loading = isLoading && !loaded;

  let content: ReactNode;
  if (loading) {
    content = (
      <div className="stack-4" role="status" aria-label="正在读取报名信息">
        <SkeletonBlock className="h-24" />
        <SkeletonBlock className="h-55" />
      </div>
    );
  } else if (loadError) {
    content = <ErrorState title="加载失败" error={loadError} onRetry={() => void reload()} />;
  } else if (payload) {
    const missing = payload.profile.missing;
    if (missing.length) {
      content = (
        <>
          <Notice tone="warning" title="账号资料未完整">
            {`报名需要个人资料中的${missing.join('、')}。请先在会员中心补全资料后再回来。`}
          </Notice>
          <div className="row-3 row-wrap">
            <ButtonLink href="/me" variant="primary" icon={UserIcon}>
              去会员中心完善资料
            </ButtonLink>
          </div>
        </>
      );
    } else if (showStatus && card) {
      content = (
        <Panel className="morning-card-status">
          <div className="stack-4">
            <div className="row-3 row-wrap">
              <MorningStatusBadge status={card.status} />
              {/* Native renders an empty badge here; the plaza tile's wording fills it. */}
              <Badge tone="accent">{card.campus || '未填写校区'}</Badge>
            </div>
            <MorningCardSummary card={card} />
            <Notice tone={published ? 'success' : 'info'}>
              {published
                ? '你的名片已经发布到广场。可以直接编辑资料并提交审核，审核期间原名片继续展示。'
                : '你的报名正在等待管理员审核。审核通过后会进入广场。'}
            </Notice>
            <div className="row-3 row-wrap">
              <Button variant="secondary" onClick={() => openSignup(published)}>
                {published ? '编辑资料' : '管理报名'}
              </Button>
              <ButtonLink href="/morning/plaza" variant="primary" icon={HandshakeIcon} iconAfter={ArrowRightIcon}>
                进入广场
              </ButtonLink>
            </div>
          </div>
        </Panel>
      );
    } else if (receipt) {
      content = (
        <Panel className="morning-form-panel">
          <div className="stack-4">
            <MorningReceipt
              title={pendingReview ? '名片更新已提交审核' : '报名已提交'}
              rows={[
                ['名片编号', receipt.card.id],
                ['昵称', receipt.result.revision?.nickname || receipt.card.nickname],
                ['状态', pendingReview ? '待审核' : receipt.card.status],
              ]}
            />
            <Notice tone="info">
              {pendingReview
                ? '审核期间广场继续展示原名片，审核通过后自动更新。'
                : '管理员审核通过后，这张名片才会进入广场。'}
            </Notice>
            <div className="row-3 row-wrap">
              <ButtonLink ref={receiptLinkRef} href="/morning/plaza" variant="primary" icon={HandshakeIcon} iconAfter={ArrowRightIcon}>
                进入广场
              </ButtonLink>
              <ButtonLink href="/me" variant="secondary" icon={UserIcon}>
                返回会员中心
              </ButtonLink>
            </div>
          </div>
        </Panel>
      );
    } else {
      content = (
        <>
          {card ? (
            <Notice tone="warning" title="重新提交">
              这张名片之前被退回或拒绝。修改后会重新进入待审核。
            </Notice>
          ) : null}
          <Panel className="morning-form-panel">
            <MorningSignupForm
              profile={payload.profile}
              card={card && RETURNED_STATUS.includes(card.status) ? card : null}
              onSubmitted={(submitted, result) => setReceipt({ card: submitted, result })}
            />
          </Panel>
        </>
      );
    }
  } else {
    content = null;
  }

  return (
    <div className="view morning-view shell-container">
      <PageHead
        label="早安晚安"
        title="早安晚安，从认识彼此开始"
        description="让同学通过兴趣认识彼此。报名信息经管理员审核后进入广场。"
        actions={
          <div className="morning-head-actions">
            <ButtonLink href="/morning/plaza" variant="secondary">
              浏览同行名片
            </ButtonLink>
          </div>
        }
        meta={
          <>
            <Badge tone="neutral">仅注册用户</Badge>
            <Badge tone="info">好友邀约</Badge>
          </>
        }
      />
      {!ready ? (
        <SkeletonBlock className="h-40" />
      ) : !authenticated ? (
        <PortalLoginPanel what="报名早安晚安" hint="报名后才能创建名片。" />
      ) : (
        <div className="morning-content stack-6">
          {inviteIntent ? (
            <Notice tone="info" title="先准备自己的同行名片">
              发起好友邀约需要一张已通过管理员审核的同行名片。先完成报名，审核通过后再回到广场发起邀约。
            </Notice>
          ) : null}
          {content}
          {refreshFailure ? (
            <ErrorState title="报名信息更新暂未完成" error={refreshFailure} onRetry={() => void reload()} />
          ) : null}
        </div>
      )}
      <MorningSignupDrawer open={drawerOpen} startEdit={startEdit} onOpenChange={setDrawerOpen} onDone={handleDone} />
    </div>
  );
}