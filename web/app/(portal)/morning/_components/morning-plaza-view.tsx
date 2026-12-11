'use client';

/** Port of morning-plaza.js:104-198; the announcement keeps its wording through empty and error states. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Badge } from '@/components/ui/badge';
import { ButtonLink } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { Notice } from '@/components/ui/notice';
import { PageHead } from '@/components/ui/panel';
import { SkeletonBlock } from '@/components/ui/skeleton';
import { useAsyncRegion } from '@/components/ui/async-region';
import { getOverlaySnapshot, OVERLAY_EXIT_MS } from '@/components/ui/overlay';
import { shellIcon } from '@/components/shell/icons';
import { listMorningPlaza, type MorningPlazaPayload, type MorningPlazaViewer, type PlazaDetailView } from '../_lib/morning-api';
import { MorningLiveRegion, useMorningPaint } from './morning-bits';
import { MorningCardTile } from './morning-card-tile';
import { MorningDetailDrawer } from './morning-detail-drawer';
import { PortalLoginPanel, usePortalSession } from '@/components/portal/session-gate';
import { MorningInviteBlocked, MorningInviteDrawer } from './morning-invite-drawer';

const UserIcon = shellIcon('user');
const MailIcon = shellIcon('mail');
const HeartIcon = shellIcon('heart');
const ChevronLeftIcon = shellIcon('chevronLeft');
const HandshakeIcon = shellIcon('handshake');

export function MorningPlazaView() {
  const { authenticated, ready } = usePortalSession();
  const searchParams = useSearchParams();
  // D5: `?card=` is a one-way deep link. It is read once on arrival, never written
  // back by a tile click and never cleared on close, so a refresh reopens it.
  const [deepLinkCard] = useState(() => searchParams.get('card') || '');
  const [openCardId, setOpenCardId] = useState<string | null>(null);
  const [inviteCard, setInviteCard] = useState<PlazaDetailView | null>(null);
  const [inviteRequest, setInviteRequest] = useState<{ card: PlazaDetailView; viewer: MorningPlazaViewer } | null>(null);
  const [blocked, setBlocked] = useState<MorningPlazaViewer | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const [restoreCardId, setRestoreCardId] = useState<string | null>(null);
  const autoOpenedRef = useRef(false);

  const {
    data: payload,
    error: loadError,
    refreshError: refreshFailure,
    loading: isLoading,
    loaded,
    reload,
  } = useAsyncRegion<MorningPlazaPayload>({ load: listMorningPlaza, lazy: true });

  useMorningPaint();

  useEffect(() => {
    if (ready && authenticated) void reload();
  }, [ready, authenticated, reload]);

  useEffect(() => {
    if (ready && authenticated && deepLinkCard) {
      autoOpenedRef.current = true;
      setOpenCardId(deepLinkCard);
    }
  }, [ready, authenticated, deepLinkCard]);

  useEffect(() => {
    if (payload) setAnnouncement(`今日展示 ${payload.cards.length} 张同行名片。`);
  }, [payload]);

  // 先关再开: the invite drawer mounts only once the detail drawer is closed, so
  // the two never nest and focus is handed back before it is trapped again.
  useEffect(() => {
    if (!inviteRequest || openCardId) return;
    if (inviteRequest.viewer.canInvite === false) setBlocked(inviteRequest.viewer);
    else setInviteCard(inviteRequest.card);
    setInviteRequest(null);
  }, [inviteRequest, openCardId]);

  const openCard = useCallback((cardId: string) => {
    autoOpenedRef.current = false;
    setBlocked(null);
    setOpenCardId(cardId);
  }, []);

  const closeDetail = useCallback(() => {
    if (autoOpenedRef.current) setRestoreCardId(openCardId);
    autoOpenedRef.current = false;
    setOpenCardId(null);
  }, [openCardId]);

  useEffect(() => {
    if (!restoreCardId || inviteCard) return;
    // An auto-opened drawer records <body> as its trigger, so the store's focus
    // restore is a no-op. Focus the tile once the exit has unmounted the drawer.
    const timer = window.setTimeout(() => {
      if (getOverlaySnapshot().some((entry) => entry.kind !== 'menu')) return;
      const active = document.activeElement;
      if (active && active !== document.body && active.isConnected) {
        setRestoreCardId(null);
        return;
      }
      const target =
        document.querySelector<HTMLElement>(`a[href="/morning/plaza/${encodeURIComponent(restoreCardId)}"]`) ??
        document.querySelector<HTMLElement>('.morning-plaza-summary');
      if (!target) return;
      target.focus({ preventScroll: true });
      setRestoreCardId(null);
    }, OVERLAY_EXIT_MS + 80);
    return () => window.clearTimeout(timer);
  }, [restoreCardId, inviteCard, payload]);

  const cards = payload?.cards ?? [];
  const canInvite = Boolean(payload?.viewer.canInvite);
  const loading = isLoading && !loaded;

  return (
    <div className="view morning-view morning-plaza-view shell-container">
      <PageHead
        label="早安晚安"
        title="同行广场"
        description="每天为每位用户更新六张已审核的同行名片；发起好友邀约前，需要先让自己的名片通过审核。"
        actions={
          <div className="morning-head-actions row-2 row-wrap">
            <ButtonLink href="/morning" variant="secondary" icon={UserIcon}>
              我的名片
            </ButtonLink>
            <ButtonLink href="/me?view=warmth&focus=member-warmth-invitations" variant="secondary" icon={MailIcon}>
              我的邀约
            </ButtonLink>
            <ButtonLink href="/me?view=warmth&focus=morning-favorites" variant="secondary" icon={HeartIcon}>
              我的收藏夹
            </ButtonLink>
            <ButtonLink href="/community" variant="secondary" icon={ChevronLeftIcon}>
              返回内建广场
            </ButtonLink>
          </div>
        }
        meta={
          <>
            <Badge tone="neutral">注册用户可浏览</Badge>
            <Badge tone="info">邀约需名片已发布</Badge>
          </>
        }
      />
      {!ready ? (
        <SkeletonBlock className="h-40" />
      ) : !authenticated ? (
        <PortalLoginPanel what="浏览早安晚安广场" hint="登录平台账号后即可浏览已审核的同行名片。" />
      ) : (
        <div className="morning-content stack-6">
          <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">
            {announcement}
          </p>
          {blocked ? (
            <MorningLiveRegion>
              <MorningInviteBlocked viewer={blocked} />
            </MorningLiveRegion>
          ) : null}
          <div className="stack-5">
            {loading ? (
              <div className="stack-5" role="status" aria-label="正在读取同行广场">
                <SkeletonBlock className="h-55" />
                <SkeletonBlock className="h-55" />
                <SkeletonBlock className="h-55" />
              </div>
            ) : null}
            {payload && !cards.length ? (
              <>
                <Notice tone="info">
                  {canInvite
                    ? '你可以浏览全部已审核名片并直接发起好友邀约；名片详情不会显示真实姓名、学号、邮箱或联系方式。'
                    : '你可以浏览全部已审核名片；发起好友邀约前，需要先提交自己的名片并通过管理员审核。'}
                </Notice>
                <EmptyState
                  icon={HandshakeIcon}
                  title="暂时还没有可浏览的名片"
                  description="等更多同学通过审核后，这里会出现他们的同行名片。"
                />
              </>
            ) : null}
            {payload && cards.length ? (
              <>
                <div className="morning-plaza-summary" tabIndex={-1}>
                  <p className="t-secondary">这里每天只展示六张名片，次日重新抽取。珍惜与你同行的伙伴哦～</p>
                  <span className="flex-1" />
                  <Badge tone="accent">今日 {cards.length} 张</Badge>
                  <Badge tone="neutral">更新于 {payload.stats.snapshotDate || '今天'}</Badge>
                  <Badge tone={canInvite ? 'success' : 'warning'}>{canInvite ? '可发起邀约' : '邀约需先审核名片'}</Badge>
                </div>
                <Notice tone="info">
                  {canInvite
                    ? '这里只展示他人已通过审核的名片，不展示真实姓名、学号、邮箱或联系方式。'
                    : '浏览不受报名状态限制；发起好友邀约时，平台会先要求你提交自己的名片并等待管理员审核。'}
                </Notice>
                <section className="morning-plaza-grid" aria-label="早安晚安同行名片列表">
                  {cards.map((card) => (
                    <MorningCardTile key={card.id} card={card} canInvite={canInvite} onOpen={openCard} />
                  ))}
                </section>
              </>
            ) : null}
            {loadError ? (
              <ErrorState title="加载失败" error={loadError} onRetry={() => void reload()} />
            ) : null}
            {refreshFailure ? (
              <ErrorState title="广场更新暂未完成，正在显示此前名片" error={refreshFailure} onRetry={() => void reload()} />
            ) : null}
          </div>
        </div>
      )}
      <MorningDetailDrawer
        cardId={openCardId}
        onOpenChange={(open) => {
          if (!open) closeDetail();
        }}
        onInvite={(card, viewer) => setInviteRequest({ card, viewer })}
      />
      <MorningInviteDrawer
        card={inviteCard}
        onOpenChange={(open) => {
          if (!open) setInviteCard(null);
        }}
        onCardRequired={() => setBlocked(payload?.viewer ?? null)}
      />
    </div>
  );
}